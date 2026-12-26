package com.babytracker.milk.ui

import android.graphics.Color.TRANSPARENT
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import java.time.LocalTime

enum class ThemeChoice {
    LIGHT, DARK,
    /** Dark from 18:00 to 6:00, light during the day. */
    NIGHT,
}

/** True from 18:00 up to, but not including, 6:00. */
fun isNight(time: LocalTime): Boolean = time.hour >= 18 || time.hour < 6

val PeeColor = Color(0xFFE0A800)
val PrepColor = Color(0xFF26A69A)
val AwakeColor = Color(0xFFF2B630)

private val LocalDark = staticCompositionLocalOf { false }

// These two are too dim on a dark card, so the dark theme has lighter ones.
val PoopColor: Color @Composable get() = if (LocalDark.current) Color(0xFFBCA49B) else Color(0xFF8D6E63)
val SleepColor: Color @Composable get() = if (LocalDark.current) Color(0xFFB39DDB) else Color(0xFF7E57C2)
val ChaoColor: Color @Composable get() = if (LocalDark.current) Color(0xFF9CCC65) else Color(0xFF5B9A3C)
val BotColor: Color @Composable get() = if (LocalDark.current) Color(0xFFF0B35E) else Color(0xFFDB8F2E)

/** App colors. [choice] is null until the user picks a theme; the phone's own setting is used until then. */
@Composable
fun BoSipTheme(choice: ThemeChoice?, content: @Composable () -> Unit) {
    val dark = when (choice) {
        ThemeChoice.LIGHT -> false
        ThemeChoice.DARK -> true
        ThemeChoice.NIGHT -> isNightNow()
        null -> isSystemInDarkTheme()
    }
    // The clock and battery icons follow the app's theme, not the phone's.
    val activity = LocalContext.current as? ComponentActivity
    LaunchedEffect(activity, dark) {
        val style = SystemBarStyle.auto(TRANSPARENT, TRANSPARENT) { dark }
        activity?.enableEdgeToEdge(style, style)
    }
    val colors = if (dark) {
        darkColorScheme(primary = Color(0xFF9EC2FF), secondary = Color(0xFFFFB4A1))
    } else {
        lightColorScheme(primary = Color(0xFF3A6FC4), secondary = Color(0xFFD9694E))
    }
    CompositionLocalProvider(LocalDark provides dark) { MaterialTheme(colorScheme = colors, content = content) }
}

/** Checked when the app comes to the front and every 30 seconds while it is open. */
@Composable
private fun isNightNow(): Boolean {
    var night by remember { mutableStateOf(isNight(LocalTime.now())) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) { night = isNight(LocalTime.now()); delay(30_000) }
        }
    }
    return night
}
