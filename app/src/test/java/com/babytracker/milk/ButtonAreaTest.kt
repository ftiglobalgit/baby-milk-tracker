package com.babytracker.milk

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.unit.IntSize
import com.babytracker.milk.ui.ButtonArea
import com.babytracker.milk.ui.ButtonSpot
import org.junit.Assert.assertEquals
import org.junit.Test

/** Placing the movable Add feeding button. Free area here: x 10..810, y 10..1590 (bar shown: ..1490). */
class ButtonAreaTest {
    private fun area(lift: Float) = ButtonArea(IntSize(1020, 1820), IntSize(200, 200), margin = 10f, bottomInset = 20f, lift = lift)
    private val shown = area(100f)
    private val hidden = area(0f)

    @Test fun startsAtTheBottomRightAndFollowsTheBar() {
        assertEquals(Offset(810f, 1490f), shown.offsetOf(ButtonSpot()))
        assertEquals(Offset(810f, 1590f), hidden.offsetOf(ButtonSpot()))
    }

    @Test fun staysWhereItWasPinnedWhenTheBarMoves() {
        val spot = shown.spotAt(Offset(300f, 700f))
        assertEquals(700f, shown.offsetOf(spot).y, 0.01f)
        assertEquals(700f, hidden.offsetOf(spot).y, 0.01f)
        assertEquals(300f, hidden.offsetOf(spot).x, 0.01f)
    }

    @Test fun neverLeavesTheScreen() {
        assertEquals(ButtonSpot(0f, 0f), shown.spotAt(Offset(-500f, -500f)))
        assertEquals(ButtonSpot(1f, 1f), shown.spotAt(Offset(5000f, 5000f)))
    }

    @Test fun pinnedBehindTheBarIsPushedAboveIt() {
        val spot = hidden.spotAt(Offset(10f, 1550f))
        assertEquals(1550f, hidden.offsetOf(spot).y, 0.01f)
        assertEquals(1490f, shown.offsetOf(spot).y, 0.01f)
    }

    @Test fun savedTextRoundTripsAndBadTextFallsBack() {
        assertEquals(ButtonSpot(0.25f, 0.5f), ButtonSpot.decode(ButtonSpot(0.25f, 0.5f).encode()))
        assertEquals(ButtonSpot(), ButtonSpot.decode(null))
        assertEquals(ButtonSpot(), ButtonSpot.decode("7,x"))
    }
}
