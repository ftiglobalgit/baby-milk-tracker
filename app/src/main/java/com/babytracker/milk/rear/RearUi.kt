package com.babytracker.milk.rear

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.BabyChangingStation
import androidx.compose.material.icons.filled.Bedtime
import androidx.compose.material.icons.filled.Blender
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Grain
import androidx.compose.material.icons.filled.LocalDrink
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.WaterDrop
import androidx.compose.material.icons.filled.WbSunny
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.babytracker.milk.R
import com.babytracker.milk.data.BreastSide
import com.babytracker.milk.data.DiaperType
import com.babytracker.milk.ui.LocalStrings
import com.babytracker.milk.ui.SLIDE_MS
import com.babytracker.milk.ui.Strings
import com.babytracker.milk.ui.durationText
import com.babytracker.milk.ui.formatTime
import com.babytracker.milk.ui.popOnChange
import com.babytracker.milk.ui.pressShrink
import com.babytracker.milk.ui.stringsFor
import kotlinx.coroutines.delay

// The back screen is laid out in pixels of the 18 Pro Max panel (976 x 596): RearApp sets a density
// where 1.dp and 1.sp are one such pixel, so the same layout scales to the 17 Pro.
private const val PANEL_W = 976
private const val PANEL_H = 596

// Fixed colors on pure black, which costs no power on this screen. It does not follow the app theme.
private val Ink = Color(0xFFF1F2F5)
private val Muted = Color(0xFFB4B7C0)
private val Neutral = Color(0xFF26272E)
private val Milk = Color(0xFF9EC2FF); private val MilkDim = Color(0xFF1B2A44); private val OnMilk = Color(0xFF0D1F3C)
private val Prep = Color(0xFF5FD0C3); private val PrepDim = Color(0xFF12312F); private val OnPrep = Color(0xFF062A26)
private val PrepOn = Color(0xFF1F5C55); private val PrepTrack = Color(0xFF1C3A37)
private val Late = Color(0xFFFF8A80)
private val Doze = Color(0xFFB79BF0); private val DozeDim = Color(0xFF2A2042); private val OnDoze = Color(0xFF1E1238)
private val DozeKnob = Color(0xFFE9DFFF); private val DozeTrack = Color(0xFF5A4785); private val DozeTrackOn = Color(0xFF3A2468)
private val Pee = Color(0xFFF2C230); private val PeeDim = Color(0xFF332A12)
private val Poop = Color(0xFFC9A394); private val PoopDim = Color(0xFF33241E)
private val Breast = Color(0xFFFFB4A1); private val BreastDim = Color(0xFF43271F)

@Composable
fun RearApp(vm: RearViewModel) {
    val lang by vm.lang.collectAsStateWithLifecycle()
    val state by vm.state.collectAsStateWithLifecycle()
    val now by vm.now.collectAsStateWithLifecycle()
    val page by vm.page.collectAsStateWithLifecycle()
    // Going back from the home page would close BoSip here, so it does nothing.
    BackHandler { vm.back() }

    CompositionLocalProvider(LocalStrings provides stringsFor(lang)) {
        Panel { left, exact ->
            if (exact) BottleRing(state.bottle(now)?.fractionLeft(now))
            AnimatedContent(
                page,
                Modifier.padding(start = left).fillMaxSize(),
                transitionSpec = {
                    val enter = when {
                        targetState == RearPage.SAVED -> slideInVertically(tween(280)) { 36.dp.toPxIn(it, PANEL_H) }
                        targetState == RearPage.HOME || initialState == RearPage.BREAST ->
                            slideInHorizontally(tween(SLIDE_MS)) { -56.dp.toPxIn(it, PANEL_W) }
                        else -> slideInHorizontally(tween(SLIDE_MS)) { 56.dp.toPxIn(it, PANEL_W) }
                    }
                    enter + fadeIn(tween(SLIDE_MS)) togetherWith fadeOut(tween(80))
                },
                label = "page",
            ) { shown ->
                when (shown) {
                    RearPage.HOME -> HomePage(vm, state, now)
                    RearPage.FEED -> FeedPage(vm, state, now)
                    RearPage.BREAST -> BreastPage(vm)
                    RearPage.PREP -> PrepPage(vm, state, now)
                    RearPage.DIAPER -> DiaperPage(vm, state)
                    RearPage.SAVED -> SavedPage(vm)
                }
            }
        }
    }
}

/** [this] design pixels, as a share of the real [size] of something that is [design] pixels big. */
private fun Dp.toPxIn(size: Int, design: Int): Int = (value * size / design).toInt()

/** Black panel in design pixels. [content] gets the space to leave for the lenses, and whether this is the measured 18 Pro Max panel. */
@Composable
private fun Panel(content: @Composable BoxScope.(left: Dp, exact: Boolean) -> Unit) {
    BoxWithConstraints(Modifier.fillMaxSize().background(Color.Black)) {
        val w = constraints.maxWidth; val h = constraints.maxHeight
        val scale = minOf(w / PANEL_W.toFloat(), h / PANEL_H.toFloat())
        val cutout = WindowInsets.displayCutout.getLeft(LocalDensity.current, LocalLayoutDirection.current)
        CompositionLocalProvider(
            LocalDensity provides Density(scale, 1f),
            LocalContentColor provides Ink,
            LocalTextStyle provides TextStyle(fontSize = 38.sp, color = Ink),
        ) {
            Box(Modifier.fillMaxSize()) {
                content(maxOf(308f, cutout / scale + 12f).dp, w == PANEL_W && h == PANEL_H)
            }
        }
    }
}

/** How long the prepared bottle stays good, as a ring around the top lens. */
@Composable
private fun BottleRing(fraction: Float?) {
    if (fraction == null) return
    Canvas(Modifier.fillMaxSize()) {
        val r = 138.dp.toPx(); val at = Offset(145.dp.toPx() - r, 143.dp.toPx() - r)
        val stroke = Stroke(7.dp.toPx(), cap = StrokeCap.Round)
        drawArc(if (fraction > 0f) PrepTrack else Late, 0f, 360f, false, at, Size(2 * r, 2 * r), style = stroke)
        if (fraction > 0f) drawArc(Prep, -90f, 360f * fraction, false, at, Size(2 * r, 2 * r), style = stroke)
    }
}

/** A page: [body] stays above the strip HyperOS keeps for its swipes, [note] sits inside it. */
@Composable
private fun Page(note: String, body: @Composable ColumnScope.() -> Unit) {
    Box(Modifier.fillMaxSize()) {
        Column(Modifier.padding(top = 22.dp, end = 32.dp).fillMaxWidth().height(478.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp), content = body)
        // Narrower than the page, to stay clear of the round corner.
        Box(Modifier.padding(top = 514.dp, end = 108.dp).fillMaxWidth().height(56.dp), Alignment.Center) {
            FitText(note, 32, Muted)
        }
    }
}

@Composable
private fun HomePage(vm: RearViewModel, state: RearState, now: Long) {
    val t = LocalStrings.current
    val baby by vm.showBaby.collectAsStateWithLifecycle()
    val flip by vm.flip.collectAsStateWithLifecycle()
    val bottle = state.bottle(now)
    Page(flip?.let { t.rearFlipped(it.asleep, formatTime(it.at)) } ?: t.rearToday(state.totalMl, state.feedings.size)) {
        Row(Modifier.fillMaxWidth().height(158.dp).padding(start = 14.dp, end = 30.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(t.rearLastFeed, fontSize = 34.sp, color = Muted)
                val fedAt = state.fedAt
                if (fedAt == null) FitText(t.rearNoFeed, 60, Milk, bold = true)
                else durationText(minutesSince(fedAt, now)).let { FitText(bigPart(t.rearAgo(it), it), 84, Milk, bold = true) }
            }
            Box(
                Modifier.size(184.dp, 158.dp)
                    .clickable(remember { MutableInteractionSource() }, null, onClickLabel = t.rearSwap) { vm.showBaby.value = !baby }
                    .popOnChange(baby),
                Alignment.Center,
            ) {
                // The baby is turned around to look at the last feeding.
                if (baby) Image(painterResource(R.drawable.baby_bottle), t.rearSwap,
                    Modifier.size(112.dp, 132.dp).graphicsLayer { scaleX = -1f })
                else Image(painterResource(R.drawable.horse_running), t.rearSwap, Modifier.size(176.dp, 132.dp))
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Tile(Icons.Filled.LocalDrink, t.rearFeed, state.lastMl?.let { "$it ml" } ?: "– ml", Milk, MilkDim) { vm.open(RearPage.FEED) }
            Tile(Icons.Filled.Blender, t.rearPrep, when {
                bottle == null -> t.rearNoPrep
                bottle.good(now) -> t.rearLeft(durationText(bottle.minutesLeft(now)))
                else -> t.rearExpired
            }, if (bottle != null && !bottle.good(now)) Late else Prep, PrepDim) { vm.open(RearPage.PREP) }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            SleepTile(state.asleep, state.sleepSince?.let { durationText(minutesSince(it, now)) }, vm::toggleSleep)
            Tile(Icons.Filled.BabyChangingStation, t.diapers, t.rearDiaperCount(state.pee, state.poop), Pee, PeeDim) { vm.open(RearPage.DIAPER) }
        }
    }
}

@Composable
private fun RowScope.Tile(icon: ImageVector, title: String, value: String, color: Color, dim: Color, onClick: () -> Unit) {
    Press(onClick, dim, Modifier.weight(1f).height(146.dp), radius = 36) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 22.dp), Arrangement.spacedBy(18.dp), Alignment.CenterVertically) {
            Icon(icon, null, Modifier.size(60.dp), tint = color)
            Column {
                FitText(title, 38, Ink, bold = true)
                FitText(value, 32, color)
            }
        }
    }
}

/** A switch that fills the tile: one tap logs falling asleep or waking up. */
@Composable
private fun RowScope.SleepTile(asleep: Boolean, since: String?, onToggle: () -> Unit) {
    val t = LocalStrings.current
    val knob by animateDpAsState(if (asleep) 37.dp else 5.dp, tween(200), label = "knob")
    Press(onToggle, if (asleep) Doze else DozeDim, Modifier.weight(1f).height(146.dp).semantics {
        contentDescription = t.rearAsleep
        toggleableState = ToggleableState(asleep)
    }, radius = 36, role = Role.Switch) {
        Row(Modifier.fillMaxWidth().padding(start = 18.dp, end = 16.dp), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
            Box(Modifier.size(84.dp, 52.dp).background(if (asleep) DozeTrackOn else DozeTrack, CircleShape), Alignment.CenterStart) {
                Box(Modifier.offset(x = knob).size(42.dp).background(DozeKnob, CircleShape), Alignment.Center) {
                    Icon(if (asleep) Icons.Filled.Bedtime else Icons.Filled.WbSunny, null, Modifier.size(30.dp),
                        tint = if (asleep) DozeTrackOn else DozeTrack)
                }
            }
            Column {
                FitText(if (asleep) t.rearAsleep else t.rearAwake, 36, if (asleep) OnDoze else Ink, bold = true)
                FitText(since ?: t.rearNoSleep, 32, if (asleep) DozeTrackOn else Doze)
            }
        }
    }
}

@Composable
private fun FeedPage(vm: RearViewModel, state: RearState, now: Long) {
    val t = LocalStrings.current
    val ml by vm.ml.collectAsStateWithLifecycle()
    Page(t.rearFeedNote(formatTime(now), state.lastMl)) {
        Header(vm, t.rearFeed) {
            Press({ vm.open(RearPage.BREAST) }, BreastDim, Modifier.height(104.dp), radius = 52) {
                Text(t.breast, Modifier.padding(horizontal = 36.dp), color = Breast, fontWeight = FontWeight.Bold)
            }
        }
        Row(Modifier.fillMaxWidth().height(196.dp), verticalAlignment = Alignment.CenterVertically) {
            StepButton(Icons.Filled.Remove, t.rearLess) { vm.changeMl(-ML_STEP) }
            Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                Text("$ml", Modifier.popOnChange(ml), fontSize = 128.sp, lineHeight = 128.sp, fontWeight = FontWeight.Bold)
                Text("ml", color = Muted)
            }
            StepButton(Icons.Filled.Add, t.rearMore) { vm.changeMl(ML_STEP) }
        }
        Row { BigButton(t.save, Milk, OnMilk, 140, Icons.Filled.Check, vm::logMilk) }
    }
}

@Composable
private fun StepButton(icon: ImageVector, label: String, onClick: () -> Unit) {
    Press(onClick, MilkDim, Modifier.size(156.dp, 176.dp)) { Icon(icon, label, Modifier.size(84.dp), tint = Milk) }
}

@Composable
private fun BreastPage(vm: RearViewModel) {
    val t = LocalStrings.current
    Page(t.rearOneTap) {
        Header(vm, t.breast)
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            BigButton(t.left, BreastDim, Breast, 206) { vm.logBreast(BreastSide.LEFT) }
            BigButton(t.right, BreastDim, Breast, 206) { vm.logBreast(BreastSide.RIGHT) }
        }
        Row { BigButton(t.both, BreastDim, Breast, 126) { vm.logBreast(BreastSide.BOTH) } }
    }
}

@Composable
private fun DiaperPage(vm: RearViewModel, state: RearState) {
    val t = LocalStrings.current
    Page("${t.today} ${t.rearDiaperCount(state.pee, state.poop)}") {
        Header(vm, t.diapers)
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            DiaperButton(Icons.Filled.WaterDrop, t.pee, PeeDim, Pee) { vm.logDiaper(DiaperType.PEE) }
            DiaperButton(Icons.Filled.Grain, t.poop, PoopDim, Poop) { vm.logDiaper(DiaperType.POOP) }
        }
        Row { BigButton(t.both, Neutral, Ink, 126) { vm.logDiaper(DiaperType.BOTH) } }
    }
}

@Composable
private fun RowScope.DiaperButton(icon: ImageVector, label: String, back: Color, color: Color, onClick: () -> Unit) {
    Press(onClick, back, Modifier.weight(1f).height(206.dp)) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Icon(icon, null, Modifier.size(76.dp), tint = color)
            Text(label, fontSize = 44.sp, color = color, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun PrepPage(vm: RearViewModel, state: RearState, now: Long) {
    val t = LocalStrings.current
    val bottle = state.bottle(now)
    val touchedAt = bottle?.prep?.touchedAt
    Page(when {
        bottle == null -> t.noPrep
        touchedAt != null -> t.rearTouchedNote(formatTime(touchedAt))
        else -> t.rearTouchHint
    }) {
        Header(vm, t.rearPrep)
        Column(Modifier.fillMaxWidth().height(196.dp).padding(horizontal = 22.dp), Arrangement.spacedBy(12.dp, Alignment.CenterVertically)) {
            val good = bottle != null && bottle.good(now)
            FitText(when {
                bottle == null -> t.rearNoPrep
                good -> t.rearLeft(durationText(bottle.minutesLeft(now)))
                else -> t.rearExpired
            }, 88, if (bottle != null && !good) Late else Prep, bold = true)
            if (bottle != null) {
                FitText(t.rearMadeAt(formatTime(bottle.prep.timestamp), formatTime(bottle.expiresAt)), 34, Muted)
                Box(Modifier.fillMaxWidth().height(14.dp).background(PrepTrack, CircleShape)) {
                    Box(Modifier.fillMaxWidth(bottle.fractionLeft(now)).fillMaxHeight().background(Prep, CircleShape))
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            BigButton(t.preparedNow, Prep, OnPrep, 140, onClick = vm::logPrep)
            if (bottle != null) TouchedButton(touchedAt != null) { vm.setTouched(touchedAt == null) }
        }
    }
}

@Composable
private fun RowScope.TouchedButton(on: Boolean, onToggle: () -> Unit) {
    val t = LocalStrings.current
    Press(onToggle, if (on) PrepOn else PrepDim, Modifier.weight(1f).height(140.dp).semantics {
        toggleableState = ToggleableState(on)
    }, role = Role.Checkbox) {
        Row(Modifier.padding(horizontal = 14.dp), Arrangement.spacedBy(14.dp), Alignment.CenterVertically) {
            val box = RoundedCornerShape(12.dp)
            Box(Modifier.size(48.dp).popOnChange(on).then(if (on) Modifier.background(Prep, box) else Modifier.border(5.dp, Prep, box)),
                Alignment.Center) {
                if (on) Icon(Icons.Filled.Check, null, Modifier.size(40.dp), tint = OnPrep)
            }
            FitText(t.rearTouched, 38, if (on) Color.White else Prep, bold = true)
        }
    }
}

@Composable
private fun SavedPage(vm: RearViewModel) {
    val t = LocalStrings.current
    val saved by vm.saved.collectAsStateWithLifecycle()
    // Kept while this page fades out after an undo, which clears it.
    val entry = remember { saved } ?: return
    LaunchedEffect(Unit) {
        delay(RearViewModel.UNDO_MS)
        if (vm.page.value == RearPage.SAVED) vm.open(RearPage.HOME)
    }
    Page(t.rearGoesHome) {
        Column(Modifier.fillMaxWidth().height(324.dp), Arrangement.spacedBy(10.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
            Image(painterResource(R.drawable.baby_horse_hug), null, Modifier.height(174.dp))
            FitText(savedText(t, entry), 60, Ink, bold = true)
            FitText(t.rearSavedAt(formatTime(entry.at)), 34, Muted)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            BigButton(t.undo, Neutral, Ink, 140, onClick = vm::undo)
            BigButton(t.done, Milk, OnMilk, 140, Icons.Filled.Check) { vm.open(RearPage.HOME) }
        }
    }
}

private fun savedText(t: Strings, entry: RearViewModel.Saved): String = when (entry) {
    is RearViewModel.Saved.Milk -> t.mlMilk(entry.ml)
    is RearViewModel.Saved.Breast -> t.breastfeed(entry.side)
    is RearViewModel.Saved.Nappy -> t.diaperEntry(entry.type)
    is RearViewModel.Saved.Prep -> t.prepEntry
}

// ---- Parts ----

@Composable
private fun Header(vm: RearViewModel, title: String, end: @Composable () -> Unit = {}) {
    val t = LocalStrings.current
    Row(Modifier.fillMaxWidth().height(104.dp).padding(end = 26.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
        Press(vm::back, Color.Transparent, Modifier.size(104.dp)) {
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, t.rearBack, Modifier.size(72.dp))
        }
        Box(Modifier.weight(1f)) { FitText(title, 44, Ink, bold = true) }
        end()
    }
}

@Composable
private fun RowScope.BigButton(
    label: String, back: Color, color: Color, height: Int, icon: ImageVector? = null, onClick: () -> Unit,
) {
    Press(onClick, back, Modifier.weight(1f).height(height.dp)) {
        Row(Modifier.padding(horizontal = 14.dp), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
            if (icon != null) Icon(icon, null, Modifier.size(56.dp), tint = color)
            FitText(label, 44, color, bold = true)
        }
    }
}

/** A filled button that shrinks a little while pressed. */
@Composable
private fun Press(
    onClick: () -> Unit, back: Color, modifier: Modifier, radius: Int = 40, role: Role = Role.Button,
    content: @Composable BoxScope.() -> Unit,
) {
    val source = remember { MutableInteractionSource() }
    Box(
        modifier.pressShrink(source).clip(RoundedCornerShape(radius.dp)).background(back)
            .clickable(source, null, role = role, onClick = onClick),
        Alignment.Center, content = content,
    )
}

/** [text] with everything around [big] at half its size. */
private fun bigPart(text: String, big: String): AnnotatedString = buildAnnotatedString {
    val small = SpanStyle(fontSize = 0.52.em, fontWeight = FontWeight.Medium)
    withStyle(small) { append(text.substringBefore(big)) }
    append(big)
    withStyle(small) { append(text.substringAfter(big)) }
}

@Composable
private fun FitText(text: String, size: Int, color: Color, bold: Boolean = false) =
    FitText(AnnotatedString(text), size, color, bold)

/** One line that gets smaller until it fits: English is often longer than Vietnamese. */
@Composable
private fun FitText(text: AnnotatedString, size: Int, color: Color, bold: Boolean = false) {
    var fitted by remember(text, size) { mutableFloatStateOf(size.toFloat()) }
    Text(text, color = color, fontSize = fitted.sp, lineHeight = (fitted * 1.2f).sp, maxLines = 1, softWrap = false,
        fontWeight = if (bold) FontWeight.Bold else FontWeight.Normal, textAlign = TextAlign.Center,
        onTextLayout = { if (it.didOverflowWidth && fitted > size / 2f) fitted *= 0.93f })
}
