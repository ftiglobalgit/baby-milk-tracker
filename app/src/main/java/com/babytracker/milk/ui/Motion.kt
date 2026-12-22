package com.babytracker.milk.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector1D
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.tween
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.unit.dp

// Light animations. Compose turns them all off when "Remove animations" is set on the phone.

/** How long screens and the bottom bar take to slide. */
const val SLIDE_MS = 240

/** Hides the bottom bar while scrolling down and shows it again while scrolling up. */
class BottomBarState(private val thresholdPx: Float) : NestedScrollConnection {
    var visible by mutableStateOf(true)
        private set
    private var travelled = 0f

    fun show() { visible = true; travelled = 0f }

    override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
        // Pulling down on a list already at its top scrolls nothing but should still bring the bar back.
        val dy = if (consumed.y != 0f) consumed.y else available.y.coerceAtLeast(0f)
        if (dy * travelled < 0f) travelled = 0f
        travelled += dy
        if (travelled < -thresholdPx) visible = false else if (travelled > thresholdPx) visible = true
        return Offset.Zero
    }
}

/** A quick grow-and-settle when [value] changes. A new [scope] (another day) resets it without playing. */
@Composable
fun Modifier.popOnChange(value: Any?, scope: Any? = Unit): Modifier {
    val scale = playOnChange(value, scope) { a ->
        a.animateTo(1f, keyframes { durationMillis = 340; 1f at 0; 0.85f at 80; 1.12f at 200 })
    }
    return graphicsLayer { scaleX = scale.value; scaleY = scale.value }
}

/** A small hop when [value] changes, for the baby and the horse. */
@Composable
fun Modifier.hopOnChange(value: Any?, scope: Any? = Unit): Modifier {
    val lift = playOnChange(value, scope) { a ->
        a.animateTo(1f, keyframes { durationMillis = 500; 1f at 0; 10f at 175; 1f at 350; 4f at 425 })
    }
    return graphicsLayer { translationY = -(lift.value - 1f).dp.toPx() }
}

@Composable
private fun playOnChange(
    value: Any?, scope: Any?, play: suspend (Animatable<Float, AnimationVector1D>) -> Unit,
): Animatable<Float, AnimationVector1D> {
    val anim = remember(scope) { Animatable(1f) }
    val seen = remember(scope) { arrayOf(value) }
    LaunchedEffect(scope, value) {
        if (seen[0] != value) { seen[0] = value; play(anim) }
    }
    return anim
}

/** Shrinks slightly while pressed. */
@Composable
fun Modifier.pressShrink(source: InteractionSource): Modifier {
    val pressed by source.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed) 0.95f else 1f, tween(120), label = "press")
    return graphicsLayer { scaleX = scale; scaleY = scale }
}

/** Slides the content in from the right for a later [position], from the left for an earlier one. */
@Composable
fun Modifier.slideOnChange(position: Long): Modifier {
    val last = remember { longArrayOf(position) }
    // Created during composition, so the new content never shows for one frame before it slides.
    val anim = remember(position) {
        val from = position.compareTo(last[0])
        last[0] = position
        Animatable(if (from > 0) 1f else if (from < 0) -1f else 0f)
    }
    LaunchedEffect(anim) { anim.animateTo(0f, tween(SLIDE_MS, easing = FastOutSlowInEasing)) }
    return graphicsLayer {
        translationX = anim.value * 28.dp.toPx()
        alpha = 1f - kotlin.math.abs(anim.value)
    }
}
