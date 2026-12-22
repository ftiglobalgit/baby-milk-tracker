package com.babytracker.milk.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.changedToUp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlin.math.abs

class BarTab(val icon: Painter, val name: String)

/** The bottom bar has icons only, so it is lower than the standard 80 dp. */
private val BAR_HEIGHT = 60.dp

/** Tabs have a fixed width, so they sit close together in the middle instead of spreading across the bar. */
private val TAB_WIDTH = 76.dp

/** Holding this long shows the tab's name. A shorter touch is a tap. */
private const val HOLD_MS = 250L

private enum class Press { Tap, Slide, Ignore }

/**
 * Bottom bar. Tap an icon to open its tab. Hold to see its name, then slide sideways to another
 * icon and let go to open that one. Letting go well above the bar opens nothing.
 */
@Composable
fun BottomTabs(tabs: List<BarTab>, selected: Int, onOpen: (Int) -> Unit, modifier: Modifier = Modifier) {
    val colors = MaterialTheme.colorScheme
    val haptics = LocalHapticFeedback.current
    val open by rememberUpdatedState(onOpen)
    var held by remember { mutableStateOf<Int?>(null) }
    // Where the finger's highlight sits, from the middle of the bar. Kept after letting go, while it fades.
    var heldX by remember { mutableFloatStateOf(0f) }
    var heldName by remember { mutableStateOf("") }
    val show = animateFloatAsState(if (held != null) 1f else 0f, tween(140), label = "held")

    Box(modifier) {
        NavigationBar(Modifier.height(BAR_HEIGHT + WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding())) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Box(
                    Modifier.width(TAB_WIDTH * tabs.size).fillMaxHeight().pointerInput(tabs.size) {
                        val tabPx = TAB_WIDTH.toPx()
                        fun tabAt(x: Float) = (x / tabPx).toInt().coerceIn(0, tabs.lastIndex)
                        awaitEachGesture {
                            val down = awaitFirstDown()
                            down.consume()
                            when (withTimeoutOrNull(HOLD_MS) { awaitPress(down) }) {
                                Press.Tap -> { open(tabAt(down.position.x)); return@awaitEachGesture }
                                Press.Ignore -> return@awaitEachGesture
                                Press.Slide, null -> Unit
                            }
                            try {
                                var at = down
                                while (true) {
                                    val away = at.position.y < -size.height
                                    val tab = if (away) null else tabAt(at.position.x)
                                    if (at.changedToUp()) { at.consume(); tab?.let(open); break }
                                    heldX = at.position.x.coerceIn(tabPx / 2, size.width - tabPx / 2) - size.width / 2f
                                    if (tab != held && tab != null) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    held = tab
                                    at.consume()
                                    at = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
                                }
                            } finally {
                                held = null
                            }
                        }
                    },
                    contentAlignment = Alignment.Center,
                ) {
                    Row(Modifier.fillMaxSize()) {
                        tabs.indices.forEach { Pill(selected == it) }
                    }
                    Box(
                        Modifier.size(width = 66.dp, height = 48.dp)
                            .graphicsLayer {
                                translationX = heldX; alpha = show.value
                                scaleX = 0.8f + 0.2f * show.value; scaleY = scaleX
                            }
                            .clip(CircleShape).background(colors.surfaceContainerHighest),
                    )
                    Row(Modifier.fillMaxSize().selectableGroup()) {
                        tabs.forEachIndexed { i, tab -> TabIcon(tab, selected == i, held?.let { it == i }) { open(i) } }
                    }
                }
            }
        }
        // The name floats above the bar, over the finger. Screen readers already get it from the icon.
        held?.let { heldName = tabs[it].name }
        Box(
            Modifier.fillMaxWidth().height(0.dp).wrapContentSize(Alignment.BottomCenter, unbounded = true)
                .graphicsLayer {
                    translationX = heldX; alpha = show.value
                    translationY = -8.dp.toPx() * show.value
                }
                .clearAndSetSemantics {}
                .clip(CircleShape).background(colors.inverseSurface).padding(horizontal = 16.dp, vertical = 8.dp),
        ) {
            Text(heldName, style = MaterialTheme.typography.labelLarge, color = colors.inverseOnSurface, maxLines = 1)
        }
    }
}

/** Waits to see what a touch is. Cancelled by the caller once it has lasted long enough to be a hold. */
private suspend fun AwaitPointerEventScope.awaitPress(down: PointerInputChange): Press {
    while (true) {
        val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: return Press.Ignore
        if (change.changedToUp()) { change.consume(); return Press.Tap }
        val moved = change.position - down.position
        if (abs(moved.x) > viewConfiguration.touchSlop) return Press.Slide
        if (abs(moved.y) > viewConfiguration.touchSlop) return Press.Ignore
    }
}

/** Highlight behind the open tab's icon. */
@Composable
private fun Pill(selected: Boolean) {
    val color = MaterialTheme.colorScheme.secondaryContainer
    val pill by animateColorAsState(if (selected) color else color.copy(alpha = 0f), tween(SLIDE_MS), label = "pill")
    Box(Modifier.width(TAB_WIDTH).fillMaxHeight(), contentAlignment = Alignment.Center) {
        Box(Modifier.size(width = 60.dp, height = 44.dp).clip(CircleShape).background(pill))
    }
}

/** [held] is null while no icon is being held, otherwise whether it is this one. */
@Composable
private fun TabIcon(tab: BarTab, selected: Boolean, held: Boolean?, onOpen: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    val tint by animateColorAsState(
        if (held ?: selected) colors.onSecondaryContainer else colors.onSurfaceVariant, tween(140), label = "tint")
    Box(
        Modifier.width(TAB_WIDTH).fillMaxHeight().semantics(mergeDescendants = true) {
            this.selected = selected
            role = Role.Tab
            onClick { onOpen(); true }
        },
        contentAlignment = Alignment.Center,
    ) {
        Icon(tab.icon, tab.name, Modifier.popOnChange(selected), tint = tint)
    }
}
