package com.babytracker.milk

import com.babytracker.milk.data.DayStat
import com.babytracker.milk.data.monthlyAverages
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate
import java.time.YearMonth

class MonthlyTest {
    @Test
    fun averagesOnlyLoggedDaysAndDropsEmptyLeadingMonths() {
        val days = listOf(
            DayStat(LocalDate.of(2026, 10, 5), 0, 0, 0, 0),
            DayStat(LocalDate.of(2026, 11, 1), 600, 6, 7, 2, sleepMinutes = 600),
            DayStat(LocalDate.of(2026, 11, 2), 700, 7, 8, 3, sleepMinutes = 0),
            DayStat(LocalDate.of(2026, 11, 3), 0, 0, 0, 0),
            DayStat(LocalDate.of(2026, 12, 1), 800, 8, 6, 1, sleepMinutes = 720),
        )
        val m = monthlyAverages(days)
        assertEquals(listOf(YearMonth.of(2026, 11), YearMonth.of(2026, 12)), m.map { it.month })
        assertEquals(650, m[0].avgMl); assertEquals(2, m[0].mlDays)
        assertEquals(75, m[0].avgPee10); assertEquals(25, m[0].avgPoop10)
        assertEquals(600, m[0].avgSleep); assertEquals(1, m[0].sleepDays)
        assertEquals(800, m[1].avgMl)
    }
}
