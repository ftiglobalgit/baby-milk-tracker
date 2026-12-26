package com.babytracker.milk.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.babytracker.milk.data.AppDatabase
import com.babytracker.milk.data.ChartData
import com.babytracker.milk.data.DayStat
import com.babytracker.milk.data.Diaper
import com.babytracker.milk.data.DiaperType
import com.babytracker.milk.data.Feeding
import com.babytracker.milk.data.KeepParser
import com.babytracker.milk.data.MilkPrep
import com.babytracker.milk.data.MilkRules
import com.babytracker.milk.data.SheetSync
import com.babytracker.milk.data.SolidBase
import com.babytracker.milk.data.SolidChart
import com.babytracker.milk.data.SolidFood
import com.babytracker.milk.data.SolidItem
import com.babytracker.milk.data.SolidMeal
import com.babytracker.milk.data.SolidTip
import com.babytracker.milk.data.Sleep
import com.babytracker.milk.data.SyncSettings
import com.babytracker.milk.data.dailyStats
import com.babytracker.milk.data.sleepMinutesOn
import com.babytracker.milk.data.startOfDay
import com.babytracker.milk.data.toLocalDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.ZoneId

data class DayState(
    val date: LocalDate,
    val feedings: List<Feeding> = emptyList(),
    val diapers: List<Diaper> = emptyList(),
    val sleeps: List<Sleep> = emptyList(),
    val preps: List<MilkPrep> = emptyList(),
    val solids: List<SolidMeal> = emptyList(),
) {
    val anyApprox get() = feedings.any { it.approx && !it.breast }
    fun sleepMinutes(zone: ZoneId) = sleepMinutesOn(sleeps, date, zone)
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
    private val sleepDao = db.sleepDao()
    private val prepDao = db.prepDao()
    private val solidDao = db.solidDao()
    private val zone: ZoneId get() = ZoneId.systemDefault()
    val settings = SyncSettings(app)
    private val sheetSync = SheetSync(db, settings)
    private var chartLoadGeneration = 0

    val selectedDate = MutableStateFlow(LocalDate.now())
    val chartDays = MutableStateFlow(7)
    val chartHistory = MutableStateFlow<List<DayStat>?>(null)
    /** Solid food from the Sheet for the Progress screen; null = use what is on this phone. */
    val chartSolids = MutableStateFlow<SolidChart?>(null)
    companion object { const val YEAR = 0; const val TWO_YEARS = -1 }
    init {
        viewModelScope.launch { selectedDate.drop(1).distinctUntilChanged().collect { syncNow(it) } }
        viewModelScope.launch { chartDays.collect { loadChartHistory(it) } }
    }
    val sync = MutableStateFlow(SyncState(settings.configured, lastSync = settings.lastSync))

    /** False while the splash screen shows: until the first sync and chart load finish, at most 3 seconds. */
    val ready = MutableStateFlow(false)
    private val firstSyncDone = MutableStateFlow(false)
    /** Text shared from Google Keep into the app, waiting on the import screen. */
    val sharedText = MutableStateFlow<String?>(null)

    private val prefs = app.getSharedPreferences("ui", android.content.Context.MODE_PRIVATE)
    val lang = MutableStateFlow(
        prefs.getString("lang", null)?.let { runCatching { Lang.valueOf(it) }.getOrNull() }
            ?: if (java.util.Locale.getDefault().language == "vi") Lang.VI else Lang.EN
    )
    fun setLang(l: Lang) { lang.value = l; prefs.edit().putString("lang", l.name).apply() }

    /** Null until the user picks one: the app then follows the phone's own light or dark setting. */
    val theme = MutableStateFlow(
        prefs.getString("theme", null)?.let { runCatching { ThemeChoice.valueOf(it) }.getOrNull() }
    )
    fun setTheme(choice: ThemeChoice) { theme.value = choice; prefs.edit().putString("theme", choice.name).apply() }

    /** The user's own quick amounts (ml) in the feeding dialog, kept on this phone. */
    val customAmounts = MutableStateFlow(
        prefs.getString("custom_amounts", null).orEmpty().split(',').mapNotNull { it.toIntOrNull() }
    )
    fun addCustomAmount(ml: Int) = setCustomAmounts((customAmounts.value + ml).distinct())
    fun removeCustomAmount(ml: Int) = setCustomAmounts(customAmounts.value - ml)
    private fun setCustomAmounts(amounts: List<Int>) {
        customAmounts.value = amounts
        prefs.edit().putString("custom_amounts", amounts.joinToString(",")).apply()
    }

    /** Where the Add feeding button is pinned, kept on this phone. */
    val addButtonSpot = MutableStateFlow(ButtonSpot.decode(prefs.getString("add_button_spot", null)))
    fun pinAddButton(spot: ButtonSpot) {
        addButtonSpot.value = spot
        prefs.edit().putString("add_button_spot", spot.encode()).apply()
    }

    /** Latest prepared bottle and when it must be thrown away. */
    data class PrepStatus(val prep: MilkPrep, val expiresAt: Long)

    // Only the "touched the bottle" tick counts: logged feeding times are estimates.
    val prepStatus: StateFlow<PrepStatus?> = prepDao.latest().map { prep ->
        prep?.let { PrepStatus(it, MilkRules.expiry(it.timestamp, it.touchedAt)) }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    val lastSleep: StateFlow<Sleep?> = sleepDao.latest()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    val ongoingSleep: StateFlow<Sleep?> = sleepDao.ongoing()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    val day: StateFlow<DayState> = selectedDate.flatMapLatest { date ->
        val from = startOfDay(date, zone)
        val to = startOfDay(date.plusDays(1), zone)
        combine(feedingDao.between(from, to), diaperDao.between(from, to), sleepDao.overlapping(from, to),
            prepDao.between(from, to), solidDao.between(from, to)) { f, d, s, p, m ->
            DayState(date, f, d, s, p, m)
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), DayState(LocalDate.now()))

    private val sheetTips = MutableStateFlow(settings.solidTips)
    /** Latest meals plus the Sheet's own suggestions; see [solidTips]. */
    val tipSource: StateFlow<Pair<String, List<SolidMeal>>> = combine(sheetTips, solidDao.recent()) { s, m -> s to m }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), settings.solidTips to emptyList())
    fun solidTips(source: Pair<String, List<SolidMeal>>, base: SolidBase, item: SolidItem): List<SolidTip> =
        SolidFood.tips(source.first, source.second, base, item, zone)

    /**
     * First day of a Progress range ending [today]. 7 and 14 = rolling days; 30 = current calendar month;
     * 90 = current and previous two months; YEAR = current calendar year; TWO_YEARS = current and previous year.
     */
    private fun rangeStart(days: Int, today: LocalDate): LocalDate = when (days) {
        TWO_YEARS -> today.withDayOfYear(1).minusYears(1)
        YEAR -> today.withDayOfYear(1)
        90 -> today.withDayOfMonth(1).minusMonths(2)
        30 -> today.withDayOfMonth(1)
        else -> today.minusDays(if (days == 7) 6L else 14L)
    }

    val history: StateFlow<List<DayStat>> = chartDays.flatMapLatest { days ->
        val toDate = LocalDate.now()
        val fromDate = rangeStart(days, toDate)
        val from = startOfDay(fromDate, zone)
        val to = startOfDay(toDate.plusDays(1), zone)
        combine(feedingDao.between(from, to), diaperDao.between(from, to), sleepDao.overlapping(from, to)) { f, d, s ->
            dailyStats(f, d, s, fromDate, toDate, zone)
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    /** Solid food of the Progress range from this phone, used until (or without) the Sheet's. */
    val solidHistory: StateFlow<SolidChart> = chartDays.flatMapLatest { days ->
        val today = LocalDate.now()
        solidDao.between(startOfDay(rangeStart(days, today), zone), startOfDay(today.plusDays(1), zone))
            .map { SolidChart(it, SolidFood.monthsOf(it, zone)) }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), SolidChart(emptyList(), emptyList()))

    private fun loadChartHistory(days: Int) {
        val generation = ++chartLoadGeneration
        chartHistory.value = null
        chartSolids.value = null
        if (!settings.configured) return
        val today = LocalDate.now()
        val monthlyMode = days == 90 || days == YEAR || days == TWO_YEARS
        val from = rangeStart(days, today)
        fun selected(data: ChartData) =
            if (monthlyMode) data.monthly.filter { !it.date.isBefore(from) && !it.date.isAfter(today) } else data.daily
        sheetSync.cachedChartData(from, today, zone, monthlyMode)?.let { chartHistory.value = selected(it); chartSolids.value = it.solid }
        viewModelScope.launch {
            runCatching { sheetSync.chartData(from, today, zone, monthlyMode) }
                .onSuccess { if (generation == chartLoadGeneration) { chartHistory.value = selected(it); chartSolids.value = it.solid } }
        }
    }

    fun previousDay() { selectedDate.value = selectedDate.value.minusDays(1) }
    fun nextDay() {
        if (selectedDate.value < LocalDate.now()) selectedDate.value = selectedDate.value.plusDays(1)
    }
    fun goToToday() { selectedDate.value = LocalDate.now() }

    private fun Long.toMinute() = this - this % 60_000
    private fun dateOf(timestamp: Long): LocalDate = timestamp.toLocalDate(zone)

    fun saveFeeding(feeding: Feeding) = viewModelScope.launch {
        feedingDao.upsert(feeding.copy(timestamp = feeding.timestamp.toMinute(),
            updatedAt = System.currentTimeMillis(), dirty = true))
        syncSoon(dateOf(feeding.timestamp))
    }
    fun deleteFeeding(feeding: Feeding) = viewModelScope.launch {
        if (settings.configured) feedingDao.update(feeding.copy(deleted = true, dirty = true, updatedAt = System.currentTimeMillis()))
        else feedingDao.hardDelete(feeding.id)
        syncSoon(dateOf(feeding.timestamp))
    }
    fun saveSolid(meal: SolidMeal) = viewModelScope.launch {
        solidDao.upsert(meal.copy(timestamp = meal.timestamp.toMinute(), updatedAt = System.currentTimeMillis(), dirty = true))
        syncSoon(dateOf(meal.timestamp))
    }
    fun deleteSolid(meal: SolidMeal) = viewModelScope.launch {
        if (settings.configured) solidDao.update(meal.copy(deleted = true, dirty = true, updatedAt = System.currentTimeMillis()))
        else solidDao.hardDelete(meal.id)
        syncSoon(dateOf(meal.timestamp))
    }
    fun saveDiaper(diaper: Diaper) = viewModelScope.launch {
        diaperDao.upsert(diaper.copy(timestamp = diaper.timestamp.toMinute(),
            updatedAt = System.currentTimeMillis(), dirty = true))
        syncSoon(dateOf(diaper.timestamp))
    }
    fun deleteDiaper(diaper: Diaper) = viewModelScope.launch {
        if (settings.configured) diaperDao.update(diaper.copy(deleted = true, dirty = true, updatedAt = System.currentTimeMillis()))
        else diaperDao.hardDelete(diaper.id)
        syncSoon(dateOf(diaper.timestamp))
    }

    fun saveSleep(sleep: Sleep) = viewModelScope.launch {
        sleepDao.upsert(sleep.copy(start = sleep.start.toMinute(), end = sleep.end?.toMinute(),
            updatedAt = System.currentTimeMillis(), dirty = true))
        syncSoon(dateOf(sleep.start))
    }
    fun deleteSleep(sleep: Sleep) = viewModelScope.launch {
        if (settings.configured) sleepDao.update(sleep.copy(deleted = true, dirty = true, updatedAt = System.currentTimeMillis()))
        else sleepDao.hardDelete(sleep.id)
        syncSoon(dateOf(sleep.start))
    }
    fun savePrep(prep: MilkPrep) = viewModelScope.launch {
        prepDao.upsert(prep.copy(timestamp = prep.timestamp.toMinute(), updatedAt = System.currentTimeMillis(), dirty = true))
        syncSoon(dateOf(prep.timestamp))
    }
    fun deletePrep(prep: MilkPrep) = viewModelScope.launch {
        if (settings.configured) prepDao.update(prep.copy(deleted = true, dirty = true, updatedAt = System.currentTimeMillis()))
        else prepDao.hardDelete(prep.id)
        syncSoon(dateOf(prep.timestamp))
    }
    fun preparedNow() = savePrep(MilkPrep(timestamp = System.currentTimeMillis()))
    fun setTouched(prep: MilkPrep, touched: Boolean) =
        savePrep(prep.copy(touchedAt = if (touched) System.currentTimeMillis() else null))

    fun fellAsleepNow() = saveSleep(Sleep(start = System.currentTimeMillis()))
    fun wokeUpNow() { lastSleep.value?.takeIf { it.end == null }?.let { saveSleep(it.copy(end = System.currentTimeMillis())) } }

    // ---- Google Sheet sync ----

    private var syncJob: Job? = null
    private val pendingSyncDates = linkedSetOf<LocalDate>()

    /** Debounce edits, but retain every affected date so date edits/imports are not skipped. */
    private fun syncSoon(date: LocalDate = selectedDate.value) {
        if (!settings.configured) return
        pendingSyncDates += date
        if (sync.value.running || syncJob?.isActive == true) return
        syncJob = viewModelScope.launch { delay(1_500); runPendingSyncs() }
    }

    fun syncNow() = syncNow(selectedDate.value)

    fun syncNow(date: LocalDate) {
        if (!settings.configured) return
        pendingSyncDates += date
        if (sync.value.running) return
        syncJob?.cancel()
        syncJob = viewModelScope.launch { runPendingSyncs() }
    }

    private suspend fun runPendingSyncs() {
        var lastError: String? = null
        while (pendingSyncDates.isNotEmpty()) {
            val date = pendingSyncDates.first()
            pendingSyncDates.remove(date)
            sync.value = sync.value.copy(running = true, error = null)
            lastError = try { sheetSync.sync(date, zone); lastError }
                catch (e: CancellationException) { sync.value = sync.value.copy(running = false); throw e }
                catch (e: Exception) { e.message ?: e.toString() }
            sheetTips.value = settings.solidTips
            sync.value = SyncState(settings.configured, running = false, lastSync = settings.lastSync, error = lastError)
        }
        if (lastError == null) loadChartHistory(chartDays.value)
        firstSyncDone.value = true
    }

    fun saveSyncSettings(url: String, key: String) {
        settings.url = url
        settings.rev = ""
        settings.key = key
        sync.value = sync.value.copy(configured = settings.configured, error = null)
        syncNow()
    }

    fun disconnectSync() {
        settings.url = ""
        settings.rev = ""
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
        val existingS = sleepDao.all().filter { !it.deleted }.map { it.start }.toHashSet()
        val newS = result.sleeps.filter { existingS.add(it.start) }
        feedingDao.insertAll(newF)
        diaperDao.insertAll(newD)
        sleepDao.insertAll(newS)
        val existingP = prepDao.all().filter { !it.deleted }.map { it.timestamp }.toHashSet()
        val newP = result.preps.filter { existingP.add(it.timestamp) }
        prepDao.insertAll(newP)
        val added = newF.size + newD.size + newS.size + newP.size
        onDone(added, result.feedings.size + result.diapers.size + result.sleeps.size + result.preps.size - added)
        val changedDates = (newF.map { dateOf(it.timestamp) } + newD.map { dateOf(it.timestamp) } +
            newS.map { dateOf(it.start) } + newP.map { dateOf(it.timestamp) }).distinct()
        changedDates.forEach { syncSoon(it) }
    }

    // Kept last: launch runs at once on the main thread, so all fields above must be initialised.
    init {
        viewModelScope.launch {
            withTimeoutOrNull(3_000) {
                if (settings.configured) {
                    syncNow(LocalDate.now())
                    firstSyncDone.first { it }
                    if (sync.value.error == null) chartHistory.first { it != null }
                }
            }
            ready.value = true
        }
    }
}
