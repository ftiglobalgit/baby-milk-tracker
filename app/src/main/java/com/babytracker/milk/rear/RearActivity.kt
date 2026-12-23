package com.babytracker.milk.rear

import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.annotation.RequiresApi
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/** BoSip on the back screen. Opened by [RearScreen], and only on phones that have one. */
@RequiresApi(Build.VERSION_CODES.R)
class RearActivity : ComponentActivity() {
    private val vm: RearViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setShowWhenLocked(true)
        // The panel is lit around the lenses, inside what it reports as a cutout.
        window.attributes = window.attributes.apply {
            layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
        }
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowCompat.getInsetsController(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
        setContent { RearApp(vm) }

        lifecycleScope.launch {
            RearScreen.enabled(this@RearActivity).first { !it }
            finishAndRemoveTask()
        }
        // Runs only while the back screen is lit, so a dark one costs nothing.
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) { vm.whileVisible() }
        }
    }

    override fun onStart() {
        super.onStart()
        RearScreen.showing = true
        closeIfOnFront()
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        closeIfOnFront()
    }

    /** The system can move this window to the front screen, or have it pass by there while it is being placed. */
    private fun closeIfOnFront() {
        lifecycleScope.launch {
            delay(1_500)
            val shownOn = window.decorView.display ?: return@launch
            if (shownOn.displayId != RearScreen.DISPLAY_ID) finishAndRemoveTask()
        }
    }

    override fun onStop() {
        super.onStop()
        RearScreen.showing = false
        vm.onHidden()
    }
}
