package com.babytracker.milk.data

import android.content.Context
import androidx.room.withTransaction
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** One row of the "Data" sheet, as sent to and returned by the Apps Script. */
data class SheetRow(
    val uid: String,
    val date: String, // yyyy-MM-dd
    val time: String, // HH:mm
    val type: String, // sữa / ti mẹ / bỉm tè / bỉm ị / bỉm tè + ị
    val ml: Int,
    val updated: Long,
    val end: String = "", // HH:mm, only for sleep; earlier than time = next day
    val approx: Boolean = false, // ml is an estimate, shown as ~110 in the Sheet
) {
    fun toJson() = JSONObject()
        .put("uid", uid).put("date", date).put("time", time)
        .put("type", type).put("ml", ml).put("updated", updated).put("end", end).put("approx", approx)

    companion object {
        fun fromJson(o: JSONObject) = SheetRow(
            uid = o.optString("uid"),
            date = o.optString("date"),
            time = o.optString("time", "12:00"),
            type = o.optString("type"),
            ml = o.optInt("ml", 0),
            updated = o.optLong("updated", 0),
            end = o.optString("end", ""),
            approx = o.optBoolean("approx", false),
        )
    }
}

/** Converts between app entries and sheet rows. Pure, so it is unit tested. */
object SheetMapper {
    const val BOTTLE = "sữa"
    const val BREAST = "ti mẹ"
    const val PEE = "bỉm tè"
    const val POOP = "bỉm ị"
    const val BOTH = "bỉm tè + ị"
    const val SLEEP = "ngủ"
    const val PREP = "pha sữa"

    fun breastType(side: BreastSide?) = when (side) {
        BreastSide.LEFT -> "$BREAST trái"
        BreastSide.RIGHT -> "$BREAST phải"
        BreastSide.BOTH -> "$BREAST trái + phải"
        null -> BREAST
    }

    /** Which breast, from accent-free text ("trai" / "phai", or "left" / "right"). */
    fun sideOf(simplified: String): BreastSide? {
        val l = Regex("""\btrai\b|\bleft\b""").containsMatchIn(simplified)
        val r = Regex("""\bphai\b|\bright\b""").containsMatchIn(simplified)
        return if (l && r) BreastSide.BOTH else if (l) BreastSide.LEFT else if (r) BreastSide.RIGHT else null
    }

    private val hhmm = DateTimeFormatter.ofPattern("HH:mm")

    private fun dateTime(ts: Long, zone: ZoneId) = Instant.ofEpochMilli(ts).atZone(zone)

    fun row(f: Feeding, zone: ZoneId): SheetRow {
        val dt = dateTime(f.timestamp, zone)
        return SheetRow(f.uid, dt.toLocalDate().toString(), dt.format(hhmm),
            if (f.breast) breastType(f.side) else BOTTLE, if (f.breast) 0 else f.amountMl, f.updatedAt,
            end = f.endTime?.let { dateTime(it, zone).format(hhmm) } ?: "",
            approx = !f.breast && f.approx)
    }

    fun row(d: Diaper, zone: ZoneId): SheetRow {
        val dt = dateTime(d.timestamp, zone)
        val type = when (d.type) { DiaperType.PEE -> PEE; DiaperType.POOP -> POOP; DiaperType.BOTH -> BOTH }
        return SheetRow(d.uid, dt.toLocalDate().toString(), dt.format(hhmm), type, 0, d.updatedAt)
    }

    fun row(s: Sleep, zone: ZoneId): SheetRow {
        val dt = dateTime(s.start, zone)
        return SheetRow(s.uid, dt.toLocalDate().toString(), dt.format(hhmm), SLEEP, 0, s.updatedAt,
            s.end?.let { dateTime(it, zone).format(hhmm) } ?: "")
    }

    fun row(p: MilkPrep, zone: ZoneId): SheetRow {
        val dt = dateTime(p.timestamp, zone)
        // End column = when the baby touched the bottle.
        return SheetRow(p.uid, dt.toLocalDate().toString(), dt.format(hhmm), PREP, 0, p.updatedAt,
            p.touchedAt?.let { dateTime(it, zone).format(hhmm) } ?: "")
    }

    sealed interface Parsed
    data class AsFeeding(val f: Feeding) : Parsed
    data class AsDiaper(val d: Diaper) : Parsed
    data class AsSleep(val s: Sleep) : Parsed
    data class AsPrep(val p: MilkPrep) : Parsed

    /** Reads a sheet row (possibly typed by hand). Returns null if it can't be understood. */
    fun parse(r: SheetRow, zone: ZoneId): Parsed? {
        val date = runCatching { LocalDate.parse(r.date) }.getOrNull() ?: return null
        val time = parseTime(r.time) ?: LocalTime.NOON
        val ts = date.atTime(time).atZone(zone).toInstant().toEpochMilli()
        val s = KeepParser.simplify(r.type)
        if (Regex("""\bpha\b""").containsMatchIn(s)) {
            val touched = parseTime(r.end)?.let {
                val d = if (it < time) date.plusDays(1) else date
                d.atTime(it).atZone(zone).toInstant().toEpochMilli()
            }
            return AsPrep(MilkPrep(timestamp = ts, uid = r.uid, updatedAt = r.updated, dirty = false, touchedAt = touched))
        }
        if (Regex("""\bngu\b|\bsleep\b""").containsMatchIn(s)) {
            val end = parseTime(r.end)?.let {
                val endDate = if (it < time) date.plusDays(1) else date
                endDate.atTime(it).atZone(zone).toInstant().toEpochMilli()
            }
            return AsSleep(Sleep(start = ts, end = end, uid = r.uid, updatedAt = r.updated, dirty = false))
        }
        val feedEnd = parseTime(r.end)?.let {
            val endDate = if (it < time) date.plusDays(1) else date
            endDate.atTime(it).atZone(zone).toInstant().toEpochMilli()
        }
        val breast = Regex("""\bti\s*me\b""").containsMatchIn(s)
        val pee = Regex("""\bte\b""").containsMatchIn(s)
        val poop = Regex("""\b(i|ia|cut|phan|phot)\b""").containsMatchIn(s)
        return when {
            breast -> AsFeeding(Feeding(timestamp = ts, amountMl = 0, breast = true, side = sideOf(s), uid = r.uid, updatedAt = r.updated, dirty = false))
            pee || poop -> AsDiaper(Diaper(timestamp = ts,
                type = if (pee && poop) DiaperType.BOTH else if (poop) DiaperType.POOP else DiaperType.PEE,
                uid = r.uid, updatedAt = r.updated, dirty = false))
            r.ml > 0 -> AsFeeding(Feeding(timestamp = ts, amountMl = r.ml, approx = r.approx, endTime = feedEnd, uid = r.uid, updatedAt = r.updated, dirty = false))
            else -> null
        }
    }

    fun parseTime(s: String): LocalTime? {
        val m = Regex("""^(\d{1,2})\s*[:h]\s*(\d{0,2})""").find(s.trim().lowercase()) ?: return null
        val h = m.groupValues[1].toInt(); val min = m.groupValues[2].ifEmpty { "0" }.toInt()
        return if (h in 0..23 && min in 0..59) LocalTime.of(h, min) else null
    }
}

class SyncSettings(context: Context) {
    private val prefs = context.getSharedPreferences("sync", Context.MODE_PRIVATE)
    var url: String
        get() = prefs.getString("url", "") ?: ""
        set(v) = prefs.edit().putString("url", v.trim()).apply()
    var key: String
        get() = prefs.getString("key", "") ?: ""
        set(v) = prefs.edit().putString("key", v.trim()).apply()
    /** Sheet revision seen at the last sync; lets the script answer "unchanged" quickly. */
    var rev: String
        get() = prefs.getString("rev", "") ?: ""
        set(v) = prefs.edit().putString("rev", v).apply()
    fun revFor(date: LocalDate): String = prefs.getString("rev_${date}", "") ?: ""
    fun setRevFor(date: LocalDate, value: String) { prefs.edit().putString("rev_${date}", value).apply() }
    var lastSync: Long
        get() = prefs.getLong("lastSync", 0)
        set(v) = prefs.edit().putLong("lastSync", v).apply()
    fun chartCache(key: String): String? = prefs.getString("chart_$key", null)
    fun setChartCache(key: String, value: String) { prefs.edit().putString("chart_$key", value).apply() }
    val configured get() = url.startsWith("https://") && key.isNotEmpty()
}

data class ChartData(val daily: List<DayStat>, val monthly: List<DayStat>)

/** A last sync in the future (the phone's clock was changed) counts as stale. */
fun isStale(lastSync: Long, now: Long, maxAgeMs: Long): Boolean = now - lastSync !in 0..maxAgeMs

class SyncException(message: String) : Exception(message)

/**
 * Two-way sync with the Google Sheet:
 * 1. send local changes (new, edited, deleted entries),
 * 2. the script returns every row in the sheet,
 * 3. the phone mirrors that list (keeping any change made while the request was running).
 */
class SheetSync(private val db: AppDatabase, private val settings: SyncSettings) {
    private fun chartCacheKey(from: LocalDate, to: LocalDate, includeMonthly: Boolean) =
        "${from}_${to}_${if (includeMonthly) "monthly" else "daily"}"

    fun cachedChartData(from: LocalDate, to: LocalDate, zone: ZoneId = ZoneId.systemDefault(),
                        includeMonthly: Boolean): ChartData? =
        settings.chartCache(chartCacheKey(from, to, includeMonthly))
            ?.let { runCatching { parseChartData(it, zone) }.getOrNull() }

    suspend fun chartData(from: LocalDate, to: LocalDate, zone: ZoneId = ZoneId.systemDefault(),
                          includeMonthly: Boolean): ChartData = withContext(Dispatchers.IO) {
        if (!settings.configured) throw SyncException("Google Sheet is not set up")
        val cacheKey = chartCacheKey(from, to, includeMonthly)
        val cached = cachedChartData(from, to, zone, includeMonthly)
        try {
            val body = JSONObject().put("key", settings.key).put("action", "chart")
                .put("startDate", from.toString()).put("endDate", to.toString())
                .put("includeMonthly", includeMonthly)
            val response = JSONObject(post(settings.url, body.toString()))
            if (!response.optBoolean("ok")) throw SyncException(response.optString("error", "Chart request failed"))
            val parsed = parseChartData(response.toString(), zone)
            settings.setChartCache(cacheKey, response.toString())
            parsed
        } catch (e: Exception) {
            cached ?: throw e
        }
    }

    private fun parseChartData(raw: String, zone: ZoneId): ChartData {
        val json = JSONObject(raw)
        val dailyArray = json.optJSONArray("daily")
        val monthlyArray = json.optJSONArray("monthly")
        if (dailyArray == null && monthlyArray == null) throw SyncException("Chart response contains no chart data.")
        val daily = (0 until (dailyArray?.length() ?: 0)).map { i ->
            val o = dailyArray!!.getJSONObject(i)
            DayStat(LocalDate.parse(o.getString("date")), o.optInt("ml"), o.optInt("bottles"), o.optInt("pee"), o.optInt("poop"), o.optInt("sleep"))
        }
        val monthly = (0 until (monthlyArray?.length() ?: 0)).map { i ->
            val o = monthlyArray!!.getJSONObject(i)
            val date = LocalDate.parse(o.getString("month") + "-01")
            DayStat(date, o.optInt("ml"), o.optInt("mlN"), o.optInt("pee"), o.optInt("poop"), o.optInt("sleep"))
        }
        return ChartData(daily, monthly)
    }

    companion object {
        /** One request at a time: the front screen, the back screen and the background job all sync. */
        private val oneAtATime = Mutex()
    }

    suspend fun sync(date: LocalDate = LocalDate.now(), zone: ZoneId = ZoneId.systemDefault()): Int =
        oneAtATime.withLock { syncLocked(date, zone) }

    /** Syncs [date] only when nothing on this phone has synced in the last [maxAgeMs]. */
    suspend fun syncIfStale(maxAgeMs: Long, date: LocalDate, zone: ZoneId) = oneAtATime.withLock {
        if (isStale(settings.lastSync, System.currentTimeMillis(), maxAgeMs)) syncLocked(date, zone)
    }

    private suspend fun syncLocked(date: LocalDate, zone: ZoneId): Int = withContext(Dispatchers.IO) {
        if (!settings.configured) throw SyncException("Google Sheet is not set up")
        val fDao = db.feedingDao(); val dDao = db.diaperDao(); val sDao = db.sleepDao(); val pDao = db.prepDao()
        fun dateOf(ts: Long) = ts.toLocalDate(zone)
        fun inDate(ts: Long) = dateOf(ts) == date
        fun inDayContext(ts: Long) = dateOf(ts) == date || dateOf(ts) == date.minusDays(1)
        val dirtyF = fDao.dirty().filter { inDate(it.timestamp) }
        val dirtyD = dDao.dirty().filter { inDate(it.timestamp) }
        val dirtyS = sDao.dirty().filter { inDayContext(it.start) }
        val dirtyP = pDao.dirty().filter { inDayContext(it.timestamp) }
        val upserts = JSONArray(); val deletes = JSONArray()
        /** A deleted entry is sent as a delete (uid + time), anything else as a full row. */
        fun send(uid: String, updatedAt: Long, deleted: Boolean, row: () -> SheetRow) {
            if (deleted) deletes.put(JSONObject().put("uid", uid).put("updated", updatedAt)) else upserts.put(row().toJson())
        }
        dirtyF.forEach { send(it.uid, it.updatedAt, it.deleted) { SheetMapper.row(it, zone) } }
        dirtyD.forEach { send(it.uid, it.updatedAt, it.deleted) { SheetMapper.row(it, zone) } }
        dirtyS.forEach { send(it.uid, it.updatedAt, it.deleted) { SheetMapper.row(it, zone) } }
        dirtyP.forEach { send(it.uid, it.updatedAt, it.deleted) { SheetMapper.row(it, zone) } }
        val body = JSONObject().put("key", settings.key).put("upserts", upserts).put("deletes", deletes)
            .put("rev", settings.revFor(date)).put("date", date.toString())
        val response = post(settings.url, body.toString())
        val json = runCatching { JSONObject(response) }.getOrElse {
            throw SyncException("Unexpected reply. Check the URL and that the script is deployed with access \"Anyone\".")
        }
        if (!json.optBoolean("ok")) throw SyncException("Sheet said: " + json.optString("error", "error"))
        if (json.optBoolean("unchanged") && upserts.length() == 0 && deletes.length() == 0) {
            settings.lastSync = System.currentTimeMillis()
            return@withContext -1
        }
        val rows = json.getJSONArray("rows").let { a -> (0 until a.length()).map { SheetRow.fromJson(a.getJSONObject(it)) } }
        db.withTransaction {
            val sentF = dirtyF.associateBy { it.uid }; val sentD = dirtyD.associateBy { it.uid }
            val sentS = dirtyS.associateBy { it.uid }; val sentP = dirtyP.associateBy { it.uid }
            val localF = fDao.all().associateBy { it.uid }; val localD = dDao.all().associateBy { it.uid }
            val localS = sDao.all().associateBy { it.uid }; val localP = pDao.all().associateBy { it.uid }
            fun keepF(x: Feeding?) = x != null && x.dirty && sentF[x.uid]?.updatedAt != x.updatedAt
            fun keepD(x: Diaper?) = x != null && x.dirty && sentD[x.uid]?.updatedAt != x.updatedAt
            fun keepS(x: Sleep?) = x != null && x.dirty && sentS[x.uid]?.updatedAt != x.updatedAt
            fun keepP(x: MilkPrep?) = x != null && x.dirty && sentP[x.uid]?.updatedAt != x.updatedAt
            val serverUids = HashSet<String>()
            for (r in rows) {
                serverUids += r.uid
                when (val parsed = SheetMapper.parse(r, zone)) {
                    is SheetMapper.AsFeeding -> {
                        val local = localF[r.uid]
                        if (!keepF(local)) fDao.upsert(parsed.f.copy(id = local?.id ?: 0))
                    }
                    is SheetMapper.AsDiaper -> {
                        val local = localD[r.uid]
                        if (!keepD(local)) dDao.upsert(parsed.d.copy(id = local?.id ?: 0))
                    }
                    is SheetMapper.AsSleep -> {
                        val local = localS[r.uid]
                        if (!keepS(local)) sDao.upsert(parsed.s.copy(id = local?.id ?: 0))
                    }
                    is SheetMapper.AsPrep -> {
                        val local = localP[r.uid]
                        if (!keepP(local)) pDao.upsert(parsed.p.copy(id = local?.id ?: 0))
                    }
                    null -> Unit
                }
            }
            localF.values.filter { inDate(it.timestamp) && it.uid !in serverUids && !keepF(it) && (it.uid in sentF || !it.dirty) }
                .forEach { fDao.hardDelete(it.id) }
            localD.values.filter { inDate(it.timestamp) && it.uid !in serverUids && !keepD(it) && (it.uid in sentD || !it.dirty) }
                .forEach { dDao.hardDelete(it.id) }
            localS.values.filter { inDayContext(it.start) && it.uid !in serverUids && !keepS(it) && (it.uid in sentS || !it.dirty) }
                .forEach { sDao.hardDelete(it.id) }
            localP.values.filter { inDayContext(it.timestamp) && it.uid !in serverUids && !keepP(it) && (it.uid in sentP || !it.dirty) }
                .forEach { pDao.hardDelete(it.id) }
        }
        settings.setRevFor(date, json.optString("rev", ""))
        settings.lastSync = System.currentTimeMillis()
        rows.size
    }

    private fun post(url: String, body: String): String {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            instanceFollowRedirects = true // Apps Script answers with a redirect to the result
            connectTimeout = 20_000
            readTimeout = 60_000
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
        }
        try {
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            if (code == 401 || code == 403) throw SyncException(
                "Google asked to sign in (HTTP $code). In Apps Script, set the deployment's access to \"Anyone\" and deploy a new version.")
            if (code !in 200..299) throw SyncException("Sheet returned HTTP $code")
            return text
        } catch (e: java.io.IOException) {
            throw SyncException("No connection to Google (${e.javaClass.simpleName})")
        } finally {
            conn.disconnect()
        }
    }
}
