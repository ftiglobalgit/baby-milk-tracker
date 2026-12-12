package com.babytracker.milk.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.lifecycle.viewmodel.compose.viewModel

val PeeColor = Color(0xFFE0A800)
val PoopColor = Color(0xFF8D6E63)

@Composable
fun App(vm: TrackerViewModel = viewModel()) {
    val colors = if (isSystemInDarkTheme()) {
        darkColorScheme(primary = Color(0xFF9EC2FF), secondary = Color(0xFFFFB4A1))
    } else {
        lightColorScheme(primary = Color(0xFF3A6FC4), secondary = Color(0xFFD9694E))
    }
    MaterialTheme(colorScheme = colors) {
        var tab by rememberSaveable { mutableIntStateOf(0) }
        Scaffold(
            bottomBar = {
                NavigationBar {
                    NavigationBarItem(
                        selected = tab == 0, onClick = { tab = 0 },
                        icon = { Icon(Icons.Filled.Today, null) }, label = { Text("Day") },
                    )
                    NavigationBarItem(
                        selected = tab == 1, onClick = { tab = 1 },
                        icon = { Icon(Icons.Filled.ShowChart, null) }, label = { Text("Progress") },
                    )
                }
            },
        ) { padding ->
            val m = Modifier.padding(padding)
            when (tab) {
                0 -> DayScreen(vm, m)
                else -> ProgressScreen(vm, m)
            }
        }
    }
}
