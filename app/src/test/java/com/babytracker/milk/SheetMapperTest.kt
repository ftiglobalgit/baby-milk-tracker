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
        assertNull(SheetMapper.parse(SheetRow("z", "2026-12-03", "7:30", "pha sữa", 0, 0), zone))
    }
}
