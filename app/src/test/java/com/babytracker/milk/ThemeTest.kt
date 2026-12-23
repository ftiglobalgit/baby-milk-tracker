package com.babytracker.milk

import com.babytracker.milk.ui.isNight
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalTime

class ThemeTest {
    @Test fun nightIsFromSixPmToSixAm() {
        listOf("18:00", "23:59", "00:00", "05:59").forEach { assertTrue(it, isNight(LocalTime.parse(it))) }
        listOf("06:00", "12:00", "17:59").forEach { assertFalse(it, isNight(LocalTime.parse(it))) }
    }
}
