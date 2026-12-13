package com.babytracker.milk.data

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import java.time.LocalDate

class BackgroundSyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val settings = SyncSettings(applicationContext)
        if (!settings.configured) return Result.success()
        return try {
            SheetSync(AppDatabase.get(applicationContext), settings).sync(LocalDate.now())
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }
}
