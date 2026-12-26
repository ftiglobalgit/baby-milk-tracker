package com.babytracker.milk

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/**
 * What every launcher icon opens. It shows nothing and hands over to [TrackerActivity] in its own task.
 * That way the app switcher shows the original icon whatever icon is picked, and turning off the old
 * launcher entry does not close the open app.
 */
class LaunchActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        startActivity(
            Intent(this, TrackerActivity::class.java).setAction(Intent.ACTION_MAIN).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        finish()
    }
}
