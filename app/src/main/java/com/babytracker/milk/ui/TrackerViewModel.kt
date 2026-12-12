package com.babytracker.milk.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.babytracker.milk.data.AppDatabase
import com.babytracker.milk.data.DayStat
import com.babytracker.milk.data.Diaper
import com.babytracker.milk.data.DiaperType
import com.babytracker.milk.data.Feeding
import com.babytracker.milk.data.KeepParser
import com.babytracker.milk.data.SheetSync
import com.babytracker.milk.data.SyncSettings
import com.babytracker.milk.data.dailyStats
import com.babytracker.milk.data.startOfDay
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.ZoneId

data class DayState(
    val date: LocalDate,
    val feedings: List<Feeding> = emptyList(),
    val diapers: List<Diaper> = emptyList(),
) {
    val totalMl get() = feedings.sumOf { it.amountMl }
    val bottles get() = feedings.count { !it.breast }
    val breastfeeds get() = feedings.count { it.breast }
    val pee get() = diapers.count { it.type != DiaperType.POOP }
    val poop get() = diapers.count { it.type != DiaperType.PEE }
}

data class SyncState(
    val configured: Boolean = false,
    val running: Boolean = false,
    val lastSync: Long = 0,
    val error: String? = null,
)

@OptIn(ExperimentalCoroutinesApi::class)
class TrackerViewModel(app: Application) : AndroidViewModel(app) {
    private val db = AppDatabase.get(app)
    private val feedingDao = db.feedingDao()
    private val diaperDao = db.diaperDao()
    private val zone: ZoneId get() = ZoneId.systemDefault()
    val settings = SyncSettings(app)
    private val sheetSync = SheetSync(db, settings)

    val selectedDate = MutableStateFlow(LocalDate.now())
    val chartDays = MutableStateFlow(7)
    val sync = MutableStateFlow(SyncState(settings.configured, lastSync = settings.lastSync))
    /** Text shared from Google Keep into the app, waiting on the import screen. */
    val sharedText = MutableStateFlow<String?>(null)

    val day: StateFlow<DayState> = selectedDate.flatMapLatest { date ->
        val from = startOfDay(date, zone)
        val to = startOfDay(date.plusDays(1), zone)
        combine(feedingDao.between(from, to), diaperDao.between(from, to)) { f, d ->
            DayState(date, f, d)
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), DayState(LocalDate.now()))

    val history: StateFlow<List<DayStat>> = chartDays.flatMapLatest { days ->
        val toDate = LocalDate.now()
        val fromDate = toDate.minusDays(days - 1L)
        val from = startOfDay(fromDate, zone)
        val to = startOfDay(toDate.plusDays(1), zone)
        combine(feedingDao.between(from, to), diaperDao.between(from, to)) { f, d ->
            dailyStats(f, d, fromDate, toDate, zone)
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    fun previousDay() { selectedDate.value = selectedDate.value.minusDays(1) }
    fun nextDay() {
        if (selectedDate.value < LocalDate.now()) selectedDate.value = selectedDate.value.plusDays(1)
    }
    fun goToToday() { selectedDate.value = LocalDate.now() }

    private fun Long.toMinute() = this - this % 60_000

    fun saveFeeding(feeding: Feeding) = viewModelScope.launch {
        feedingDao.upsert(feeding.copy(timestamp = feeding.timestamp.toMinute(),
            updatedAt = System.currentTimeMillis(), dirty = true))
        syncSoon()
    }
    fun deleteFeeding(feeding: Feeding) = viewModelScope.launch {
        if (settings.configured) feedingDao.update(feeding.copy(deleted = true, dirty = true, updatedAt = System.currentTimeMillis()))
        else feedingDao.hardDelete(feeding.id)
        syncSoon()
    }
    fun saveDiaper(diaper: Diaper) = viewModelScope.launch {
        diaperDao.upsert(diaper.copy(timestamp = diaper.timestamp.toMinute(),
            updatedAt = System.currentTimeMillis(), dirty = true))
        syncSoon()
    }
    fun deleteDiaper(diaper: Diaper) = viewModelScope.launch {
        if (settings.configured) diaperDao.update(diaper.copy(deleted = true, dirty = true, updatedAt = System.currentTimeMillis()))
        else diaperDao.hardDelete(diaper.id)
        syncSoon()
    }

    // ---- Google Sheet sync ----

    private var syncJob: Job? = null

    /** Waits a moment so several quick edits go out in one request. */
    private fun syncSoon() {
        if (!settings.configured) return
        syncJob?.cancel()
        syncJob = viewModelScope.launch { delay(1_500); runSync() }
    }

    fun syncNow() {
        if (!settings.configured || sync.value.running) return
        syncJob?.cancel()
        syncJob = viewModelScope.launch { runSync() }
    }

    private suspend fun runSync() {
        sync.value = sync.value.copy(running = true, error = null)
        val err = try { sheetSync.sync(); null } catch (e: Exception) { e.message ?: e.toString() }
        sync.value = SyncState(settings.configured, running = false, lastSync = settings.lastSync, error = err)
    }

    fun saveSyncSettings(url: String, key: String) {
        settings.url = url
        settings.key = key
        sync.value = sync.value.copy(configured = settings.configured, error = null)
        syncNow()
    }

    fun disconnectSync() {
        settings.url = ""
        settings.key = ""
        sync.value = SyncState(false, lastSync = settings.lastSync)
    }

    // ---- Import from Google Keep ----

    fun parseKeep(text: String): KeepParser.Result = KeepParser.parse(text, zone)

    /** Adds the parsed entries, skipping ones already in the app (same time and amount/type). */
    fun importKeep(result: KeepParser.Result, onDone: (added: Int, duplicates: Int) -> Unit) = viewModelScope.launch {
        val existingF = feedingDao.all().filter { !it.deleted }.map { Triple(it.timestamp, it.amountMl, it.breast) }.toHashSet()
        val existingD = diaperDao.all().filter { !it.deleted }.map { it.timestamp to it.type }.toHashSet()
        val newF = result.feedings.filter { existingF.add(Triple(it.timestamp, it.amountMl, it.breast)) }
        val newD = result.diapers.filter { existingD.add(it.timestamp to it.type) }
        feedingDao.insertAll(newF)
        diaperDao.insertAll(newD)
        val added = newF.size + newD.size
        onDone(added, result.feedings.size + result.diapers.size - added)
        syncSoon()
    }
}
