package com.babytracker.milk

import com.babytracker.milk.data.MilkPrep
import com.babytracker.milk.data.MilkRules
import com.babytracker.milk.data.SheetMapper
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDateTime
import java.time.ZoneId

class PrepTouchTest {
    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")
    private fun at(h: Int, m: Int = 0, day: Int = 12) = LocalDateTime.of(2026, 12, day, h, m).atZone(zone).toInstant().toEpochMilli()

    @Test fun touchedTimeGoesToEndColumnAndBack() {
        val p = MilkPrep(timestamp = at(23, 30), touchedAt = at(0, 10, 13), uid = "p1")
        val row = SheetMapper.row(p, zone)
        assertEquals("23:30", row.time); assertEquals("00:10", row.end)
        val back = (SheetMapper.parse(row, zone) as SheetMapper.AsPrep).p
        assertEquals(at(0, 10, 13), back.touchedAt)
        val plain = (SheetMapper.parse(SheetMapper.row(MilkPrep(timestamp = at(9), uid = "p2"), zone), zone) as SheetMapper.AsPrep).p
        assertNull(plain.touchedAt)
    }

    @Test fun tickCutsCountdownToOneHour() {
        assertEquals(at(12), MilkRules.expiry(at(10), null))
        assertEquals(at(11, 20), MilkRules.expiry(at(10), at(10, 20)))
        assertEquals(at(12), MilkRules.expiry(at(10), at(11, 30)))
    }
}
