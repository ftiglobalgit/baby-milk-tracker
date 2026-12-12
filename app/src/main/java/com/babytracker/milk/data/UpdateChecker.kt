package com.babytracker.milk.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Latest version published in the repo's dist/version.json. */
data class UpdateInfo(val versionCode: Long, val versionName: String, val apkUrl: String, val notes: String)

object UpdateChecker {
    const val VERSION_URL =
        "https://raw.githubusercontent.com/ftiglobalgit/baby-milk-tracker/main/dist/version.json"

    fun parse(json: String): UpdateInfo {
        val o = JSONObject(json)
        return UpdateInfo(o.getLong("versionCode"), o.getString("versionName"), o.getString("apk"), o.optString("notes"))
    }

    suspend fun latest(): UpdateInfo = withContext(Dispatchers.IO) {
        // Cache-buster so a just-published version shows up right away.
        val conn = (URL("$VERSION_URL?t=${System.currentTimeMillis() / 60_000}").openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000; readTimeout = 15_000
        }
        try {
            if (conn.responseCode != 200) throw SyncException("HTTP ${conn.responseCode}")
            parse(conn.inputStream.bufferedReader().use { it.readText() })
        } catch (e: java.io.IOException) {
            throw SyncException("No connection (${e.javaClass.simpleName})")
        } finally {
            conn.disconnect()
        }
    }
}
