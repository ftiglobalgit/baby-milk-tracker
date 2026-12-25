package com.babytracker.milk.data

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_DISABLED
import android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED
import android.graphics.drawable.Drawable
import android.os.Build

enum class IconStyle { DEFAULT, OUTLINE }

/** A launcher icon: a style and its size in percent. Each one is an activity-alias in the manifest. */
data class AppIcon(val style: IconStyle, val size: Int) {
    /** The original icon keeps the name it had before icons could be changed, so launchers keep it in place. */
    val alias: String
        get() = when {
            this == ORIGINAL -> "MainActivity"
            style == IconStyle.DEFAULT -> "IconDefault$size"
            else -> "IconOutline$size"
        }

    companion object {
        val SIZES = listOf(60, 70, 80, 90, 100)
        val ORIGINAL = AppIcon(IconStyle.DEFAULT, 100)
        val ALL = IconStyle.entries.flatMap { style -> SIZES.map { AppIcon(style, it) } }
    }
}

/** Reads and changes which launcher icon is on. Android itself remembers the choice, also across updates. */
class AppIconSwitcher(private val context: Context) {
    private val pm = context.packageManager

    private fun component(icon: AppIcon) = ComponentName(context.packageName, "com.babytracker.milk.${icon.alias}")

    private fun isOn(icon: AppIcon) = when (pm.getComponentEnabledSetting(component(icon))) {
        COMPONENT_ENABLED_STATE_ENABLED -> true
        PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> icon == AppIcon.ORIGINAL
        else -> false
    }

    fun current(): AppIcon = AppIcon.ALL.firstOrNull { it != AppIcon.ORIGINAL && isOn(it) } ?: AppIcon.ORIGINAL

    fun set(icon: AppIcon) {
        // The new icon goes on first, so the app is never without one.
        val changes = listOf(icon to COMPONENT_ENABLED_STATE_ENABLED) +
            AppIcon.ALL.filter { it != icon && isOn(it) }.map { it to COMPONENT_ENABLED_STATE_DISABLED }
        if (Build.VERSION.SDK_INT >= 33) {
            pm.setComponentEnabledSettings(changes.map { (i, state) ->
                PackageManager.ComponentEnabledSetting(component(i), state, PackageManager.DONT_KILL_APP)
            })
        } else {
            changes.forEach { (i, state) -> pm.setComponentEnabledSetting(component(i), state, PackageManager.DONT_KILL_APP) }
        }
    }

    fun drawable(icon: AppIcon): Drawable? {
        val info = pm.getActivityInfo(component(icon), PackageManager.MATCH_DISABLED_COMPONENTS)
        return context.getDrawable(info.iconResource)
    }
}
