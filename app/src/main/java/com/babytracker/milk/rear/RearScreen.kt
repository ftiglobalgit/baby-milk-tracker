package com.babytracker.milk.rear

import android.app.ActivityOptions
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.hardware.display.DisplayManager
import android.os.Build
import android.os.PowerManager
import android.util.Log
import android.view.Display
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * The small screen next to the cameras of Xiaomi 17 / 18 Pro phones. To Android it is a second
 * display, and HyperOS lets an ordinary app open an activity there while the phone is unlocked.
 * Xiaomi has not documented this, so every call may be refused and none may crash the app.
 */
object RearScreen {
    const val DISPLAY_ID = 1
    private const val TAG = "BoSipRear"
    private const val WAKE_MS = 1_000L

    private var enabled: MutableStateFlow<Boolean>? = null

    /** Set by [RearActivity] while it is showing. */
    @Volatile var showing = false

    private fun prefs(context: Context) = context.getSharedPreferences("ui", Context.MODE_PRIVATE)

    private fun enabledState(context: Context): MutableStateFlow<Boolean> = synchronized(this) {
        enabled ?: MutableStateFlow(prefs(context).getBoolean("back_screen", false)).also { enabled = it }
    }

    /** The "Show on back screen" switch. [RearActivity] closes itself when it turns off. */
    fun enabled(context: Context): StateFlow<Boolean> = enabledState(context).asStateFlow()

    /** Turns the switch. Returns false, and leaves it off, when the phone refuses the back screen. */
    fun setEnabled(context: Context, on: Boolean): Boolean {
        val ok = !on || place(context)
        if (ok && on) light(context)
        val value = on && ok
        prefs(context).edit().putBoolean("back_screen", value).apply()
        enabledState(context).value = value
        return ok
    }

    fun available(context: Context): Boolean = display(context) != null

    /** Puts BoSip back on the back screen if it should be there and is not. */
    fun restore(context: Context) {
        if (!enabledState(context).value || showing) return
        // HyperOS refuses new windows there while the phone is locked.
        if (context.getSystemService(KeyguardManager::class.java).isKeyguardLocked) return
        place(context)
    }

    private fun display(context: Context): Display? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return null
        val display = context.getSystemService(DisplayManager::class.java).getDisplay(DISPLAY_ID) ?: return null
        return display.takeIf { isRearPanel(Build.MANUFACTURER, it.mode.physicalWidth, it.mode.physicalHeight) }
    }

    private fun place(context: Context): Boolean {
        val display = display(context) ?: return false
        return try {
            context.startActivity(
                Intent(context, RearActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                ActivityOptions.makeBasic().setLaunchDisplayId(display.displayId).toBundle(),
            )
            true
        } catch (e: Exception) {
            Log.w(TAG, "BoSip was refused on the back screen", e)
            false
        }
    }

    /** Lights only the back screen, for a moment. After that HyperOS's own timeout decides. */
    @Suppress("DEPRECATION") // No other way to light one display.
    private fun light(context: Context) {
        val display = display(context) ?: return
        try {
            context.createDisplayContext(display).getSystemService(PowerManager::class.java)
                .newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP, "bosip:rear")
                .acquire(WAKE_MS)
        } catch (e: Exception) {
            Log.w(TAG, "Could not light the back screen", e)
        }
    }
}

/**
 * True for the 17 / 18 Pro back screens (904 x 572 and 976 x 596). Display 1 can also be a TV, the
 * outside of a folding phone, or the tiny back screen of a Mi 11 Ultra, where this layout does not fit.
 */
fun isRearPanel(manufacturer: String, widthPx: Int, heightPx: Int): Boolean {
    val long = maxOf(widthPx, heightPx); val short = minOf(widthPx, heightPx)
    if (!manufacturer.equals("Xiaomi", ignoreCase = true) || short == 0) return false
    return long in 700..1300 && long.toFloat() / short in 1.3f..2f
}
