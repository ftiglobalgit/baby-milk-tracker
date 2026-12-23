package com.babytracker.milk.rear

import android.app.Application
import android.content.Context
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.babytracker.milk.data.AppDatabase
import com.babytracker.milk.data.BreastSide
import com.babytracker.milk.data.Diaper
import com.babytracker.milk.data.DiaperType
import com.babytracker.milk.data.Feeding
import com.babytracker.milk.data.MilkPrep
import com.babytracker.milk.data.SheetSync
import com.babytracker.milk.data.Sleep
import com.babytracker.milk.data.SyncSettings
import com.babytracker.milk.data.startOfDay
import com.babytracker.milk.data.toLocalDate
import com.babytracker.milk.ui.Lang
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale

/**
 * Logging from the back screen. Entries go into the same database as the front app, so each screen
 * shows what the other one logged. Syncing is kept light: once shortly after an entry, and once when
 * the back screen lights up if nothing has synced for a while.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class RearViewModel(app: Application) : AndroidViewModel(app) {
    private val db = AppDatabase.get(app)
    private val settings = SyncSettings(app)
    private val sheetSync = SheetSync(db, settings)
    private val prefs = app.getSharedPreferences("ui", Context.MODE_PRIVATE)
    private val zone: ZoneId get() = ZoneId.systemDefault()

    /** What was just logged, and how to take it back. */
    sealed interface Saved {
        val at: Long
        data class Milk(val ml: Int, override val at: Long, val uid: String) : Saved
        data class Breast(val side: BreastSide, override val at: Long, val uid: String) : Saved
        data class Nappy(val type: DiaperType, override val at: Long, val uid: String) : Saved
        data class Prep(override val at: Long, val uid: String) : Saved
    }

    /** A sleep/awake tap that can still be taken back by tapping again. */
    data class Flip(val uid: String, val asleep: Boolean, val at: Long)

    val page = MutableStateFlow(RearPage.HOME)
    val saved = MutableStateFlow<Saved?>(null)
    val flip = MutableStateFlow<Flip?>(null)
    val ml = MutableStateFlow(startMl(null))
    val showBaby = MutableStateFlow(false)
    val now = MutableStateFlow(System.currentTimeMillis())
    val lang = MutableStateFlow(savedLang())

    val state: StateFlow<RearState> = now.map { it.toLocalDate(zone) }.distinctUntilChanged().flatMapLatest { today ->
        val from = startOfDay(today, zone)
        val to = startOfDay(today.plusDays(1), zone)
        val feeds = combine(db.feedingDao().latest(), db.feedingDao().latestBottle(), db.feedingDao().between(from, to)) {
            last, bottle, all -> RearState(lastFeeding = last, lastMl = bottle?.amountMl, feedings = all)
        }
        combine(feeds, db.diaperDao().between(from, to), db.sleepDao().latest(), db.prepDao().latest()) { s, d, sleep, prep ->
            s.copy(diapers = d, lastSleep = sleep, prep = prep)
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), RearState())

    private fun savedLang(): Lang =
        prefs.getString("lang", null)?.let { runCatching { Lang.valueOf(it) }.getOrNull() }
            ?: if (Locale.getDefault().language == "vi") Lang.VI else Lang.EN

    // ---- Pages ----

    fun open(target: RearPage) {
        if (target == RearPage.FEED && page.value == RearPage.HOME) ml.value = startMl(state.value.lastMl)
        now.value = System.currentTimeMillis()
        page.value = target
    }

    fun back() = open(if (page.value == RearPage.BREAST) RearPage.FEED else RearPage.HOME)

    fun changeMl(step: Int) { ml.value = stepMl(ml.value, step, state.value.lastMl) }

    /** The back screen went dark or was covered: the next look at it starts from the home page. */
    fun onHidden() { page.value = RearPage.HOME }

    /** Runs while the back screen is lit; cancelled when it goes dark. */
    suspend fun whileVisible() {
        lang.value = savedLang()
        now.value = System.currentTimeMillis()
        syncIfStale()
        while (true) {
            delay(untilNextMinute(System.currentTimeMillis()))
            now.value = System.currentTimeMillis()
        }
    }

    // ---- Logging ----

    private fun minute() = System.currentTimeMillis().let { it - it % 60_000 }

    fun logMilk() {
        val feeding = Feeding(timestamp = minute(), amountMl = ml.value)
        log(Saved.Milk(feeding.amountMl, feeding.timestamp, feeding.uid)) { db.feedingDao().upsert(feeding) }
    }

    fun logBreast(side: BreastSide) {
        val feeding = Feeding(timestamp = minute(), amountMl = 0, breast = true, side = side)
        log(Saved.Breast(side, feeding.timestamp, feeding.uid)) { db.feedingDao().upsert(feeding) }
    }

    fun logDiaper(type: DiaperType) {
        val diaper = Diaper(timestamp = minute(), type = type)
        log(Saved.Nappy(type, diaper.timestamp, diaper.uid)) { db.diaperDao().upsert(diaper) }
    }

    fun logPrep() {
        val prep = MilkPrep(timestamp = minute())
        log(Saved.Prep(prep.timestamp, prep.uid)) { db.prepDao().upsert(prep) }
    }

    /** Taps come faster than pages slide away, so a second tap on the leaving page logs nothing. */
    private fun log(entry: Saved, insert: suspend () -> Unit) {
        if (page.value == RearPage.SAVED) return
        flip.value = null
        saved.value = entry
        open(RearPage.SAVED)
        change(entry.at) { insert() }
    }

    fun undo() {
        val entry = saved.value.takeIf { page.value == RearPage.SAVED } ?: return
        saved.value = null
        open(RearPage.HOME)
        change(entry.at) {
            when (entry) {
                is Saved.Milk -> deleteFeeding(entry.uid)
                is Saved.Breast -> deleteFeeding(entry.uid)
                is Saved.Nappy -> db.diaperDao().run {
                    byUid(entry.uid)?.let {
                        if (settings.configured) update(it.copy(deleted = true, dirty = true, updatedAt = stamp())) else hardDelete(it.id)
                    }
                }
                is Saved.Prep -> db.prepDao().run {
                    byUid(entry.uid)?.let {
                        if (settings.configured) update(it.copy(deleted = true, dirty = true, updatedAt = stamp())) else hardDelete(it.id)
                    }
                }
            }
        }
    }

    private suspend fun deleteFeeding(uid: String) = db.feedingDao().run {
        byUid(uid)?.let {
            if (settings.configured) update(it.copy(deleted = true, dirty = true, updatedAt = stamp())) else hardDelete(it.id)
        }
    }

    fun setTouched(touched: Boolean) {
        val uid = state.value.prep?.uid ?: return
        viewModelScope.launch {
            val prep = writes.withLock {
                db.prepDao().byUid(uid)?.takeIf { !it.deleted }?.also {
                    db.prepDao().update(it.copy(touchedAt = if (touched) stamp() else null, dirty = true, updatedAt = stamp()))
                }
            }
            prep?.let { syncSoon(it.timestamp) }
        }
    }

    /** Asleep to awake or back. A second tap within 5 seconds takes the first one back. */
    fun toggleSleep() {
        val undoing = flip.value
        flip.value = null
        viewModelScope.launch {
            val start = writes.withLock {
                val dao = db.sleepDao()
                if (undoing != null) {
                    val sleep = dao.byUid(undoing.uid) ?: return@withLock null
                    when {
                        !undoing.asleep -> dao.update(sleep.copy(end = null, dirty = true, updatedAt = stamp()))
                        settings.configured -> dao.update(sleep.copy(deleted = true, dirty = true, updatedAt = stamp()))
                        else -> dao.hardDelete(sleep.id)
                    }
                    sleep.start
                } else {
                    val at = minute()
                    val open = dao.latest().first()?.takeIf { it.end == null }
                    val sleep = open?.copy(end = maxOf(at, open.start), dirty = true, updatedAt = stamp()) ?: Sleep(start = at)
                    dao.upsert(sleep)
                    showFlip(Flip(sleep.uid, asleep = open == null, at = at))
                    sleep.start
                }
            }
            now.value = System.currentTimeMillis()
            start?.let { syncSoon(it) }
        }
    }

    private var flipTimer: Job? = null
    private fun showFlip(f: Flip) {
        flip.value = f
        flipTimer?.cancel()
        flipTimer = viewModelScope.launch { delay(UNDO_MS); flip.compareAndSet(f, null) }
    }

    /** Writes run in the order they were tapped, so an undo always finds its entry. */
    private val writes = Mutex()
    private fun stamp() = System.currentTimeMillis()

    private fun change(timestamp: Long, write: suspend () -> Unit) {
        viewModelScope.launch {
            writes.withLock { write() }
            syncSoon(timestamp)
        }
    }

    // ---- Google Sheet sync ----

    private val pendingDates = linkedSetOf<LocalDate>()
    private var syncJob: Job? = null

    /** Entries are already saved; if this fails, the front app or the background job sends them later. */
    private fun syncSoon(timestamp: Long) {
        if (!settings.configured) return
        pendingDates += timestamp.toLocalDate(zone)
        if (syncJob?.isActive == true) return
        syncJob = viewModelScope.launch {
            while (pendingDates.isNotEmpty()) {
                delay(1_500)
                val dates = pendingDates.toList()
                pendingDates.clear()
                dates.forEach { quietly { sheetSync.sync(it, zone) } }
            }
        }
    }

    private fun syncIfStale() {
        if (!settings.configured) return
        viewModelScope.launch { quietly { sheetSync.syncIfStale(WAKE_SYNC_MS, LocalDate.now(), zone) } }
    }

    private suspend fun quietly(block: suspend () -> Unit) {
        try { block() } catch (e: CancellationException) { throw e } catch (_: Exception) { }
    }

    companion object {
        const val UNDO_MS = 5_000L
        private const val WAKE_SYNC_MS = 2 * 60_000L
    }
}
