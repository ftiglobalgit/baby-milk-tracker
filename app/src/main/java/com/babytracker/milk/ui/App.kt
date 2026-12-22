package com.babytracker.milk.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Today
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Brush
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.babytracker.milk.R

val PeeColor = Color(0xFFE0A800)
val PoopColor = Color(0xFF8D6E63)

@Composable
fun App(vm: TrackerViewModel) {
    val colors = if (isSystemInDarkTheme()) {
        darkColorScheme(primary = Color(0xFF9EC2FF), secondary = Color(0xFFFFB4A1))
    } else {
        lightColorScheme(primary = Color(0xFF3A6FC4), secondary = Color(0xFFD9694E))
    }
    // Pull the latest data from the Sheet every time the app comes to the front.
    LifecycleEventEffect(Lifecycle.Event.ON_START) { vm.syncNow() }

    val lang by vm.lang.collectAsStateWithLifecycle()
    val t = stringsFor(lang)
    MaterialTheme(colorScheme = colors) { CompositionLocalProvider(LocalStrings provides t) {
        var tab by rememberSaveable { mutableIntStateOf(0) }
        val shared by vm.sharedText.collectAsStateWithLifecycle()
        LaunchedEffect(shared) { if (shared != null) tab = 2 }

        val ready by vm.ready.collectAsStateWithLifecycle()
        val density = LocalDensity.current
        val bar = remember(density) { BottomBarState(with(density) { 12.dp.toPx() }) }
        val barShown = animateFloatAsState(if (bar.visible) 1f else 0f, tween(SLIDE_MS), label = "bar")
        val date by vm.selectedDate.collectAsStateWithLifecycle()
        LaunchedEffect(tab, date) { bar.show() } // the new content may be too short to scroll it back
        // The app is composed under the splash, so the Day screen and charts load while it shows.
        Box(Modifier.fillMaxSize()) {
        Scaffold(
            modifier = Modifier.nestedScroll(bar),
            bottomBar = {
                NavigationBar(Modifier.graphicsLayer { translationY = size.height * (1f - barShown.value) }) {
                    NavigationBarItem(
                        selected = tab == 0, onClick = { tab = 0 },
                        icon = { Icon(Icons.Filled.Today, null, Modifier.popOnChange(tab == 0)) }, label = { Text(t.tabDay) },
                    )
                    NavigationBarItem(
                        selected = tab == 1, onClick = { tab = 1 },
                        icon = { Icon(painterResource(R.drawable.ic_horse), null, Modifier.popOnChange(tab == 1)) }, label = { Text(t.tabProgress) },
                    )
                    NavigationBarItem(
                        selected = tab == 2, onClick = { tab = 2 },
                        icon = { Icon(Icons.Filled.Settings, null, Modifier.popOnChange(tab == 2)) }, label = { Text(t.tabSettings) },
                    )
                }
            },
        ) { padding ->
            // Screens reach under the bottom bar, so nothing jumps when it slides away.
            val m = Modifier.padding(top = padding.calculateTopPadding())
            val barHeight = padding.calculateBottomPadding()
            AnimatedContent(
                targetState = tab,
                transitionSpec = {
                    val dir = if (targetState > initialState) 1 else -1
                    (slideInHorizontally(tween(SLIDE_MS)) { dir * it / 8 } + fadeIn(tween(SLIDE_MS))) togetherWith
                        (slideOutHorizontally(tween(SLIDE_MS)) { -dir * it / 8 } + fadeOut(tween(SLIDE_MS / 2)))
                },
                label = "tab",
            ) { shown ->
                when (shown) {
                    0 -> DayScreen(vm, m, barHeight) { barShown.value }
                    1 -> ProgressScreen(vm, m, barHeight)
                    else -> SettingsScreen(vm, m, barHeight)
                }
            }
        }
        AnimatedVisibility(visible = !ready, exit = fadeOut()) { Splash(t.starting) }
        }
    } }
}

/** Opening screen: baby hugging the horse on a night-purple sky, app name, and a loading bar. */
@Composable
private fun Splash(label: String) {
    Column(
        // pointerInput keeps taps from reaching the screen underneath.
        Modifier.fillMaxSize()
            .background(Brush.radialGradient(listOf(Color(0xFF5E4399), Color(0xFF2B1B5E))))
            .pointerInput(Unit) {},
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Image(painterResource(R.drawable.baby_horse_splash), null, Modifier.width(280.dp))
        Text("BoSip", style = MaterialTheme.typography.displayMedium, fontWeight = FontWeight.ExtraBold,
            color = Color.White, modifier = Modifier.padding(top = 8.dp))
        Spacer(Modifier.height(20.dp))
        LinearProgressIndicator(Modifier.width(160.dp).height(6.dp).clip(CircleShape),
            color = Color(0xFFB9A6F0), trackColor = Color.White.copy(alpha = 0.18f))
        Spacer(Modifier.height(12.dp))
        Text(label, style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.8f))
    }
}
