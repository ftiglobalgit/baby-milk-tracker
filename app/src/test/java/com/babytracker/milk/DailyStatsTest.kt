package com.babytracker.milk

import com.babytracker.milk.data.Diaper
import com.babytracker.milk.data.DiaperType
import com.babytracker.milk.data.Feeding
import com.babytracker.milk.data.dailyStats
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId

class DailyStatsTest {
    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")
    private fun at(date: String, time: String) =
        LocalDate.parse(date).atTime(java.time.LocalTime.parse(time)).atZone(zone).toInstant().toEpochMilli()

    @Test
    fun splitsDaysAtMidnight() {
        val feedings = listOf(
            Feeding(timestamp = at("2026-12-10", "00:00"), amountMl = 100),
            Feeding(timestamp = at("2026-12-10", "23:59"), amountMl = 50),
            Feeding(timestamp = at("2026-12-11", "00:00"), amountMl = 80),
        )
        val stats = dailyStats(feedings, emptyList(), emptyList(), LocalDate.parse("2026-12-09"), LocalDate.parse("2026-12-11"), zone)
        assertEquals(listOf(0, 150, 80), stats.map { it.totalMl })
        assertEquals(listOf(0, 2, 1), stats.map { it.feedings })
    }

    @Test
    fun countsDiapersByType() {
        val d = "2026-12-11"
        val diapers = listOf(
            Diaper(timestamp = at(d, "08:00"), type = DiaperType.PEE),
            Diaper(timestamp = at(d, "09:00"), type = DiaperType.POOP),
            Diaper(timestamp = at(d, "10:00"), type = DiaperType.BOTH),
        )
        val s = dailyStats(emptyList(), diapers, emptyList(), LocalDate.parse(d), LocalDate.parse(d), zone).single()
        assertEquals(2, s.pee)
        assertEquals(2, s.poop)
    }
}
