package com.babytracker.milk.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Latest version published in the repo's dist/version.json. */
data class UpdateInfo(val versionCode: Long, val versionName: String, val apkUrl: String, val notes: String)

object UpdateChecker {
    // GitHub Contents API with raw media type avoids stale raw.githubusercontent.com CDN responses.
    const val VERSION_URL =
        "https://api.github.com/repos/ftiglobalgit/baby-milk-tracker/contents/dist/version.json?ref=main"

    fun parse(json: String): UpdateInfo {
        val o = JSONObject(json)
        return UpdateInfo(o.getLong("versionCode"), o.getString("versionName"), o.getString("apk"), o.optString("notes"))
    }

    suspend fun latest(): UpdateInfo = withContext(Dispatchers.IO) {
        // Cache-buster and no-cache headers prevent stale version metadata.
        val conn = (URL("$VERSION_URL&t=${System.currentTimeMillis()}").openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 15_000
            setRequestProperty("Accept", "application/vnd.github.raw+json")
            setRequestProperty("X-GitHub-Api-Version", "2022-11-28")
            setRequestProperty("Cache-Control", "no-cache")
            setRequestProperty("Pragma", "no-cache")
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
