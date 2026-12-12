package com.babytracker.milk.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.ShowChart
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
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.runtime.CompositionLocalProvider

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

        Scaffold(
            bottomBar = {
                NavigationBar {
                    NavigationBarItem(
                        selected = tab == 0, onClick = { tab = 0 },
                        icon = { Icon(Icons.Filled.Today, null) }, label = { Text(t.tabDay) },
                    )
                    NavigationBarItem(
                        selected = tab == 1, onClick = { tab = 1 },
                        icon = { Icon(Icons.Filled.ShowChart, null) }, label = { Text(t.tabProgress) },
                    )
                    NavigationBarItem(
                        selected = tab == 2, onClick = { tab = 2 },
                        icon = { Icon(Icons.Filled.Settings, null) }, label = { Text(t.tabSettings) },
                    )
                }
            },
        ) { padding ->
            val m = Modifier.padding(padding)
            when (tab) {
                0 -> DayScreen(vm, m)
                1 -> ProgressScreen(vm, m)
                else -> SettingsScreen(vm, m)
            }
        }
    } }
}
