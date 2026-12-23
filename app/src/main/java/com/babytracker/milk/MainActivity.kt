package com.babytracker.milk

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.babytracker.milk.data.BackgroundSyncWorker
import com.babytracker.milk.rear.RearScreen
import com.babytracker.milk.ui.App
import com.babytracker.milk.ui.TrackerViewModel
import java.util.concurrent.TimeUnit

class MainActivity : ComponentActivity() {
    private val vm: TrackerViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        val request = PeriodicWorkRequestBuilder<BackgroundSyncWorker>(15, TimeUnit.MINUTES)
            .setConstraints(constraints).build()
        WorkManager.getInstance(this).enqueueUniquePeriodicWork(
            "bosip-today-sync", ExistingPeriodicWorkPolicy.KEEP, request,
        )
        if (savedInstanceState == null) handleShare(intent)
        setContent { App(vm) }
    }

    override fun onStart() {
        super.onStart()
        // A restart or the system may have taken BoSip off the back screen: opening the app puts it back.
        RearScreen.restore(this)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleShare(intent)
    }

    /** A note sent from Google Keep (Send > BoSip) opens the import screen. */
    private fun handleShare(intent: Intent?) {
        if (intent?.action == Intent.ACTION_SEND && intent.type?.startsWith("text/") == true) {
            val title = intent.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty()
            val text = intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
            if (text.isNotBlank()) vm.sharedText.value = if (title.isNotBlank()) "$title\n$text" else text
        }
    }
}
