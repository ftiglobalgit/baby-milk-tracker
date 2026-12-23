package com.babytracker.milk

import com.babytracker.milk.data.Diaper
import com.babytracker.milk.data.DiaperType
import com.babytracker.milk.data.Feeding
import com.babytracker.milk.data.MilkPrep
import com.babytracker.milk.data.Sleep
import com.babytracker.milk.data.isStale
import com.babytracker.milk.rear.RearState
import com.babytracker.milk.rear.isRearPanel
import com.babytracker.milk.rear.minutesSince
import com.babytracker.milk.rear.startMl
import com.babytracker.milk.rear.stepMl
import com.babytracker.milk.rear.untilNextMinute
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RearTest {
    private val min = 60_000L
    private val noon = 1_797_000_000_000L / min * min

    @Test fun onlyXiaomiProBackScreensCount() {
        assertTrue(isRearPanel("Xiaomi", 976, 596))
        assertTrue(isRearPanel("Xiaomi", 596, 976))
        assertTrue(isRearPanel("Xiaomi", 904, 572))
        assertFalse("another brand", isRearPanel("samsung", 976, 596))
        assertFalse("a TV", isRearPanel("Xiaomi", 1920, 1080))
        assertFalse("outside of a Mix Flip", isRearPanel("Xiaomi", 1392, 1208))
        assertFalse("Mi 11 Ultra", isRearPanel("Xiaomi", 294, 126))
        assertFalse(isRearPanel("Xiaomi", 0, 0))
    }

    @Test fun amountStartsAtLastBottleAndStaysInRange() {
        assertEquals(120, startMl(null)); assertEquals(95, startMl(95))
        assertEquals(10, stepMl(10, -10, null))
        assertEquals(300, stepMl(300, 10, 120))
        assertEquals("a bigger last bottle is kept", 350, stepMl(350, 10, 350))
        assertEquals(340, stepMl(350, -10, 350))
    }

    @Test fun bottleCountsDownAndIsForgotten() {
        val s = RearState(prep = MilkPrep(timestamp = noon))
        val b = s.bottle(noon + 30 * min)!!
        assertTrue(b.good(noon + 30 * min))
        assertEquals(91, b.minutesLeft(noon + 30 * min)) // same rounding as the Day tab
        assertEquals(0.75f, b.fractionLeft(noon + 30 * min), 0.001f)
        assertFalse(b.good(noon + 120 * min)); assertEquals(0f, b.fractionLeft(noon + 200 * min), 0f)
        assertNull(s.bottle(noon + 8 * 60 * min))
        val touched = RearState(prep = MilkPrep(timestamp = noon, touchedAt = noon + 10 * min)).bottle(noon + 30 * min)!!
        assertEquals(0.5f, touched.fractionLeft(noon + 30 * min), 0.001f)
    }

    @Test fun totalsAndSleep() {
        val s = RearState(
            lastFeeding = Feeding(timestamp = noon, amountMl = 100, endTime = noon + 20 * min),
            feedings = listOf(Feeding(timestamp = noon, amountMl = 100), Feeding(timestamp = noon, amountMl = 0, breast = true)),
            diapers = listOf(Diaper(timestamp = noon, type = DiaperType.BOTH), Diaper(timestamp = noon, type = DiaperType.PEE)),
            lastSleep = Sleep(start = noon),
        )
        assertEquals(100, s.totalMl); assertEquals(2, s.pee); assertEquals(1, s.poop)
        assertEquals("counted from the end of the feeding", noon + 20 * min, s.fedAt)
        assertTrue(s.asleep); assertEquals(noon, s.sleepSince)
        val up = s.copy(lastSleep = Sleep(start = noon, end = noon + min))
        assertFalse(up.asleep); assertEquals(noon + min, up.sleepSince)
        assertFalse(RearState().asleep)
    }

    @Test fun clock() {
        assertEquals(5, minutesSince(noon, noon + 5 * min + 59_000))
        assertEquals("an entry in the future", 0, minutesSince(noon + min, noon))
        assertEquals(min, untilNextMinute(noon)); assertEquals(1_000L, untilNextMinute(noon + 59_000))
    }

    @Test fun wakingSyncsOnlyWhenStale() {
        assertFalse(isStale(noon, noon + min, 2 * min))
        assertTrue(isStale(noon, noon + 3 * min, 2 * min))
        assertTrue("never synced", isStale(0, noon, 2 * min))
        assertTrue("clock was turned back", isStale(noon + 10 * min, noon, 2 * min))
    }
}
