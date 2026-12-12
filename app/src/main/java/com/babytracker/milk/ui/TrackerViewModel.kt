package com.babytracker.milk.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.babytracker.milk.data.AppDatabase
import com.babytracker.milk.data.DayStat
import com.babytracker.milk.data.Diaper
import com.babytracker.milk.data.DiaperType
import com.babytracker.milk.data.Feeding
import com.babytracker.milk.data.dailyStats
import com.babytracker.milk.data.startOfDay
import kotlinx.coroutines.ExperimentalCoroutinesApi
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
    val pee get() = diapers.count { it.type != DiaperType.POOP }
    val poop get() = diapers.count { it.type != DiaperType.PEE }
}

@OptIn(ExperimentalCoroutinesApi::class)
class TrackerViewModel(app: Application) : AndroidViewModel(app) {
    private val db = AppDatabase.get(app)
    private val feedingDao = db.feedingDao()
    private val diaperDao = db.diaperDao()
    private val zone: ZoneId get() = ZoneId.systemDefault()

    val selectedDate = MutableStateFlow(LocalDate.now())
    val chartDays = MutableStateFlow(7)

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

    fun saveFeeding(feeding: Feeding) = viewModelScope.launch {
        if (feeding.id == 0L) feedingDao.insert(feeding) else feedingDao.update(feeding)
    }
    fun deleteFeeding(feeding: Feeding) = viewModelScope.launch { feedingDao.delete(feeding) }

    fun saveDiaper(diaper: Diaper) = viewModelScope.launch {
        if (diaper.id == 0L) diaperDao.insert(diaper) else diaperDao.update(diaper)
    }
    fun deleteDiaper(diaper: Diaper) = viewModelScope.launch { diaperDao.delete(diaper) }
}
