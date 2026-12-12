package com.babytracker.milk

import com.babytracker.milk.data.Diaper
import com.babytracker.milk.data.DiaperType
import com.babytracker.milk.data.Feeding
import com.babytracker.milk.data.SheetMapper
import com.babytracker.milk.data.SheetRow
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime
import java.time.ZoneId

class SheetMapperTest {
    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")
    private val ts = LocalDateTime.of(2026, 12, 1, 2, 40).atZone(zone).toInstant().toEpochMilli()

    @Test
    fun roundTripsEntries() {
        val f = Feeding(timestamp = ts, amountMl = 20, uid = "a", updatedAt = 5)
        val row = SheetMapper.row(f, zone)
        assertEquals(SheetRow("a", "2026-12-01", "02:40", "sữa", 20, 5), row)
        val back = (SheetMapper.parse(row, zone) as SheetMapper.AsFeeding).f
        assertEquals(ts, back.timestamp); assertEquals(20, back.amountMl); assertEquals(false, back.dirty)

        val d = Diaper(timestamp = ts, type = DiaperType.BOTH, uid = "b")
        val drow = SheetMapper.row(d, zone)
        assertEquals("bỉm tè + ị", drow.type)
        assertEquals(DiaperType.BOTH, (SheetMapper.parse(drow, zone) as SheetMapper.AsDiaper).d.type)

        val b = SheetMapper.row(Feeding(timestamp = ts, amountMl = 0, breast = true, uid = "c"), zone)
        assertTrue((SheetMapper.parse(b, zone) as SheetMapper.AsFeeding).f.breast)
    }

    @Test
    fun readsHandTypedRows() {
        val p = SheetMapper.parse(SheetRow("x", "2026-12-03", "0h25", "Sữa", 30, 0), zone) as SheetMapper.AsFeeding
        assertEquals(LocalDateTime.of(2026, 12, 3, 0, 25).atZone(zone).toInstant().toEpochMilli(), p.f.timestamp)
        val poop = SheetMapper.parse(SheetRow("y", "2026-12-03", "7:30", "ị", 0, 0), zone) as SheetMapper.AsDiaper
        assertEquals(DiaperType.POOP, poop.d.type)
        assertTrue(SheetMapper.parse(SheetRow("z", "2026-12-03", "7:30", "pha sữa", 0, 0), zone) is SheetMapper.AsPrep)
        assertNull(SheetMapper.parse(SheetRow("z", "2026-12-03", "7:30", "ghi chú", 0, 0), zone))
    }
}

class SleepAndSideTest {
    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")
    private fun at(d: Int, h: Int, m: Int = 0) = LocalDateTime.of(2026, 12, d, h, m).atZone(zone).toInstant().toEpochMilli()

    @Test
    fun breastSideRoundTrips() {
        val f = Feeding(timestamp = at(1, 3), amountMl = 0, breast = true, side = com.babytracker.milk.data.BreastSide.LEFT, uid = "a")
        val row = SheetMapper.row(f, zone)
        assertEquals("ti mẹ trái", row.type)
        assertEquals(com.babytracker.milk.data.BreastSide.LEFT, (SheetMapper.parse(row, zone) as SheetMapper.AsFeeding).f.side)
        val old = SheetMapper.parse(SheetRow("b", "2026-12-01", "03:00", "ti mẹ", 0, 0), zone) as SheetMapper.AsFeeding
        assertNull(old.f.side)
    }

    @Test
    fun sleepPastMidnight() {
        val s = com.babytracker.milk.data.Sleep(start = at(2, 22), end = at(3, 1), uid = "s")
        val row = SheetMapper.row(s, zone)
        assertEquals(SheetRow("s", "2026-12-02", "22:00", "ngủ", 0, s.updatedAt, "01:00"), row)
        val back = (SheetMapper.parse(row, zone) as SheetMapper.AsSleep).s
        assertEquals(at(3, 1), back.end)
        val stats = com.babytracker.milk.data.dailyStats(emptyList(), emptyList(), listOf(back),
            java.time.LocalDate.of(2026, 12, 2), java.time.LocalDate.of(2026, 12, 3), zone)
        assertEquals(listOf(120, 60), stats.map { it.sleepMinutes })
    }

    @Test
    fun keepSleepAndSides() {
        val r = com.babytracker.milk.data.KeepParser.parse("2/12\n13h-15h30 ngủ\n22h-1h ngủ\n3h ti mẹ trái", zone,
            java.time.LocalDate.of(2026, 12, 12))
        assertEquals(listOf(at(2, 15, 30), at(3, 1)), r.sleeps.map { it.end })
        assertEquals(com.babytracker.milk.data.BreastSide.LEFT, r.feedings.single().side)
    }
}

class UpdateCheckerTest {
    @Test
    fun parsesVersionJson() {
        val u = com.babytracker.milk.data.UpdateChecker.parse(
            java.io.File("../dist/version.json").readText())
        assertTrue(u.versionCode >= 5)
        assertTrue(u.apkUrl.startsWith("https://"))
    }
}

class NovemberLinesTest {
    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")
    private fun at(d: Int, h: Int, m: Int = 0) = LocalDateTime.of(2026, 11, d, h, m).atZone(zone).toInstant().toEpochMilli()

    @Test
    fun parsesLinesThatWereSkipped() {
        val text = """
            Bo ăn tháng 11
            4/11
            22h28 pha sữa
            3h53 ~110ml
            15-16h 130ml
            16h5 bỉm tắm + 80ml
            19h-20h ~70ml
            13h30 phọt
            21h20
        """.trimIndent()
        val r = com.babytracker.milk.data.KeepParser.parse(text, zone, java.time.LocalDate.of(2026, 12, 12))
        assertEquals(listOf(at(4, 22, 28)), r.preps.map { it.timestamp })
        assertEquals(listOf(110, 130, 80, 70), r.feedings.map { it.amountMl })
        assertEquals(listOf(true, false, false, true), r.feedings.map { it.approx })
        assertEquals(at(4, 15), r.feedings[1].timestamp)
        assertEquals(at(4, 16), r.feedings[1].endTime)
        assertEquals(at(4, 16, 5), r.feedings[2].timestamp)
        assertEquals(at(4, 20), r.feedings[3].endTime)
        assertEquals(DiaperType.POOP, r.diapers.single().type)
        assertEquals(listOf("Bo ăn tháng 11", "21h20"), r.skipped)
    }

    @Test
    fun approxAndRangeRoundTripThroughSheet() {
        val f = Feeding(timestamp = at(4, 15), endTime = at(4, 16), amountMl = 130, approx = true, uid = "x")
        val row = SheetMapper.row(f, zone)
        assertEquals("16:00", row.end); assertTrue(row.approx)
        val back = (SheetMapper.parse(row, zone) as SheetMapper.AsFeeding).f
        assertEquals(at(4, 16), back.endTime); assertTrue(back.approx)
        val prep = SheetMapper.parse(SheetRow("p", "2026-11-04", "22:28", "pha sữa", 0, 0), zone)
        assertTrue(prep is SheetMapper.AsPrep)
    }

    @Test
    fun milkExpiry() {
        val rules = com.babytracker.milk.data.MilkRules
        val prep = at(4, 10)
        assertEquals(at(4, 12), rules.expiry(prep, null))
        assertEquals(at(4, 11, 30), rules.expiry(prep, at(4, 10, 30)))
        assertEquals(at(4, 12), rules.expiry(prep, at(4, 11, 30))) // 1h after touch would pass the 2h limit
    }
}

class SleepOverlapTest {
    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")
    private fun at(d: Int, h: Int, m: Int = 0) = LocalDateTime.of(2026, 12, d, h, m).atZone(zone).toInstant().toEpochMilli()

    @Test
    fun overlappingAndOngoingSleepsNeverExceedTheDay() {
        val day = java.time.LocalDate.of(2026, 12, 12)
        val sleeps = listOf(
            com.babytracker.milk.data.Sleep(start = at(11, 20), end = null, uid = "a"),     // forgotten, still "asleep"
            com.babytracker.milk.data.Sleep(start = at(12, 14, 28), end = null, uid = "b"), // current
            com.babytracker.milk.data.Sleep(start = at(12, 13), end = at(12, 14), uid = "c"),
        )
        val m = com.babytracker.milk.data.sleepMinutesOn(sleeps, day, zone, now = at(12, 14, 47))
        assertEquals(14 * 60 + 47, m) // 00:00-14:47 once, not 44h
        val two = listOf(
            com.babytracker.milk.data.Sleep(start = at(12, 13), end = at(12, 15), uid = "c"),
            com.babytracker.milk.data.Sleep(start = at(12, 14), end = at(12, 16), uid = "d"),
        )
        assertEquals(180, com.babytracker.milk.data.sleepMinutesOn(two, day, zone, now = at(12, 20)))
    }
}
