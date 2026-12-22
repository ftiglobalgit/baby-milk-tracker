package com.babytracker.milk.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.offset
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import kotlin.math.roundToInt

/**
 * Where the button is pinned, as fractions of the free area: (0,0) = top left, (1,1) = bottom right.
 * Fractions keep it on screen after a rotation.
 */
data class ButtonSpot(val x: Float = 1f, val y: Float = 1f) {
    fun encode() = "$x,$y"

    companion object {
        fun decode(text: String?): ButtonSpot {
            val p = text.orEmpty().split(',').mapNotNull { it.toFloatOrNull() }
            return if (p.size == 2 && p.all { it in 0f..1f }) ButtonSpot(p[0], p[1]) else ButtonSpot()
        }
    }
}

/** The area the button moves in, in px. [lift] is how far the visible bottom bar pushes the lowest position up. */
data class ButtonArea(val area: IntSize, val button: IntSize, val margin: Float, val bottomInset: Float, val lift: Float) {
    private val roomX get() = (area.width - button.width - 2 * margin).coerceAtLeast(0f)
    private val roomY get() = (area.height - button.height - 2 * margin - bottomInset).coerceAtLeast(0f)
    private val lowest get() = margin + (roomY - lift).coerceAtLeast(0f)

    fun clamp(p: Offset) = Offset(p.x.coerceIn(margin, margin + roomX), p.y.coerceIn(margin, lowest))

    fun offsetOf(spot: ButtonSpot) = clamp(Offset(margin + spot.x * roomX, margin + spot.y * roomY))

    /** Resting on the lowest position means "at the bottom": the button then follows the bar up and down. */
    fun spotAt(p: Offset): ButtonSpot {
        val c = clamp(p)
        return ButtonSpot(
            x = if (roomX > 0f) ((c.x - margin) / roomX).coerceIn(0f, 1f) else 1f,
            y = if (roomY > 0f && c.y < lowest - 1f) ((c.y - margin) / roomY).coerceIn(0f, 1f) else 1f,
        )
    }
}

/**
 * Holds [content] (a button) at [spot]. Hold it to pick it up, drag it anywhere, let go to pin it there.
 * [content] gets a function that tells whether the button is being held, so letting go is not read as a tap.
 * [area] is read while placing and drawing only, so sliding the bottom bar does not recompose anything.
 */
@Composable
fun MovableButton(
    spot: ButtonSpot,
    onPin: (ButtonSpot) -> Unit,
    area: (button: IntSize) -> ButtonArea,
    content: @Composable BoxScope.(isHeld: () -> Boolean) -> Unit,
) {
    var size by remember { mutableStateOf(IntSize.Zero) }
    var dragged by remember { mutableStateOf<Offset?>(null) }
    val haptics = LocalHapticFeedback.current
    val currentSpot by rememberUpdatedState(spot)
    val currentArea by rememberUpdatedState(area)
    val currentOnPin by rememberUpdatedState(onPin)
    val scale by animateFloatAsState(if (dragged != null) 1.08f else 1f, tween(160), label = "held")

    Box(
        Modifier
            .offset {
                val a = area(size)
                val p = dragged?.let(a::clamp) ?: a.offsetOf(spot)
                IntOffset(p.x.roundToInt(), p.y.roundToInt())
            }
            .onSizeChanged { size = it }
            .pointerInput(Unit) {
                fun pin() {
                    dragged?.let { currentOnPin(currentArea(size).spotAt(it)) }
                    dragged = null
                }
                detectDragGesturesAfterLongPress(
                    onDragStart = {
                        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                        dragged = currentArea(size).offsetOf(currentSpot)
                    },
                    onDragEnd = ::pin,
                    onDragCancel = ::pin,
                ) { change, amount ->
                    change.consume()
                    dragged = dragged?.plus(amount)
                }
            }
            // After pointerInput, so drag distances are not divided by the scale.
            .graphicsLayer { scaleX = scale; scaleY = scale; alpha = if (size == IntSize.Zero) 0f else 1f },
    ) { content { dragged != null } }
}
