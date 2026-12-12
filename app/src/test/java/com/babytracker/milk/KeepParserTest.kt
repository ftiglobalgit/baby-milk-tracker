package com.babytracker.milk

import com.babytracker.milk.data.DiaperType
import com.babytracker.milk.data.KeepParser
import com.babytracker.milk.data.dailyStats
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

class KeepParserTest {
    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")
    private val today = LocalDate.of(2026, 12, 12)
    private fun timeOf(ts: Long) = Instant.ofEpochMilli(ts).atZone(zone).toLocalTime()
    private fun dateOf(ts: Long) = Instant.ofEpochMilli(ts).atZone(zone).toLocalDate()

    private val december = """
        Bo ăn tháng 12

        1/12
        2h40 20ml + bỉm tè
        3h15 70ml
        3h38 20ml
        7h40 80ml
        11h30 70ml
        16h40 110ml
        18h30 70ml
        21h47 60ml + bỉm tè

        2/12
        2h48 70ml + bỉm tè
        6h30-7h30 80ml + bỉm tè + bỉm ị
        10h30 140ml
        13h30 70ml
        16h30 120ml + bỉm tè
        20h30 40ml + ti mẹ
    """.trimIndent()

    @Test
    fun parsesDecemberNote() {
        val r = KeepParser.parse(december, zone, today)
        val stats = dailyStats(r.feedings, r.diapers, emptyList(), LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 2), zone)
        assertEquals(500, stats[0].totalMl)
        assertEquals(520, stats[1].totalMl)
        assertEquals(2, stats[0].pee)
        assertEquals(3, stats[1].pee)
        assertEquals(1, stats[1].poop)
        assertEquals(1, r.feedings.count { it.breast })
        assertEquals(listOf("Bo ăn tháng 12"), r.skipped)
        val both = r.diapers.single { it.type == DiaperType.BOTH }
        assertEquals(LocalTime.of(6, 30), timeOf(both.timestamp))
    }

    @Test
    fun handlesOctoberStyle() {
        val text = """
            01/10
            00h15 100ml + bỉm tè
            3h ti mẹ
            6h30 70 ( trở ra chắc phải 10ml ) + bỉm tè + phọt cứt
            22h28 pha sữa
        """.trimIndent()
        val r = KeepParser.parse(text, zone, today)
        assertEquals(listOf(100, 0, 70), r.feedings.map { it.amountMl })
        assertTrue(r.feedings[1].breast)
        assertEquals(listOf(DiaperType.PEE, DiaperType.BOTH), r.diapers.map { it.type })
        assertTrue(r.skipped.isEmpty())
        assertEquals(1, r.preps.size)
        assertEquals(LocalDate.of(2026, 10, 1), dateOf(r.feedings[0].timestamp))
    }

    @Test
    fun handlesYearsColonsAndBareNumbers() {
        val text = """
            20/08/2026
            50
            130
            còn 280

            21/08/2026
            00h: 100
            04h: 100
        """.trimIndent()
        val r = KeepParser.parse(text, zone, today)
        assertEquals(listOf(50, 130, 100, 100), r.feedings.map { it.amountMl })
        assertEquals(2, r.untimed)
        assertEquals(listOf("còn 280"), r.skipped)
        assertEquals(LocalTime.of(4, 0), timeOf(r.feedings[3].timestamp))
    }

    @Test
    fun dateWithoutYearInFutureMeansLastYear() {
        val r = KeepParser.parse("25/12\n1h 50ml\n3h 80\n4h 60 + ti mẹ", zone, today)
        assertEquals(LocalDate.of(2025, 12, 25), dateOf(r.feedings.first().timestamp))
        assertEquals(listOf(50, 80, 60, 0), r.feedings.map { it.amountMl })
        assertEquals(listOf(1, 3, 4, 4), r.feedings.map { timeOf(it.timestamp).hour })
        assertTrue(r.feedings.all { timeOf(it.timestamp).minute == 0 })
    }
}
