package com.babytracker.milk.data

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlin.math.roundToInt

/** The parts of a meal that have a name to type and to suggest. */
enum class SolidItem(val code: String) { VEG("veg"), MEAT("meat"), OIL("dau"), LARD("mo") }

fun SolidMeal.nameOf(item: SolidItem): String = when (item) {
    SolidItem.VEG -> vegName
    SolidItem.MEAT -> meatName
    SolidItem.OIL -> if (fat == SolidFat.OIL) fatName else ""
    SolidItem.LARD -> if (fat == SolidFat.LARD) fatName else ""
}

data class SolidTip(val date: LocalDate, val name: String)

/** Average ml a day in one month, over the days that have a meal. */
data class SolidMonth(val month: YearMonth, val chao: Int, val bot: Int, val days: Int)

/** Solid food for the Progress screen: every meal of a daily range, or the averages of a monthly one. */
data class SolidChart(val meals: List<SolidMeal>, val months: List<SolidMonth>)

/** Solid meals to and from the Google Sheet script, and the numbers and suggestions made from them. Pure, so it is unit tested. */
object SolidFood {
    const val TYPE = "ăn dặm"
    const val MAX_NAME = 100
    const val TIPS = 5
    /** First script version that has the Ăn dặm tab. Older ones would drop the amounts, so meals wait on the phone. */
    const val API = 7

    private val hhmm = DateTimeFormatter.ofPattern("HH:mm")

    fun toJson(m: SolidMeal, zone: ZoneId): JSONObject {
        val dt = Instant.ofEpochMilli(m.timestamp).atZone(zone)
        return JSONObject().put("uid", m.uid).put("date", dt.toLocalDate().toString()).put("time", dt.format(hhmm))
            .put("type", TYPE).put("ml", 0).put("updated", m.updatedAt)
            .put("solid", JSONObject().put("base", m.base.code).put("ml", m.amountMl)
                .put("veg", m.vegG).put("vegName", m.vegName).put("meat", m.meatG).put("meatName", m.meatName)
                .put("fat", m.fat?.code ?: "").put("fatName", m.fatName))
    }

    fun fromJson(o: JSONObject, zone: ZoneId): SolidMeal? {
        val date = runCatching { LocalDate.parse(o.optString("date")) }.getOrNull() ?: return null
        val s = o.optJSONObject("solid") ?: return null
        val time = SheetMapper.parseTime(o.optString("time")) ?: LocalTime.NOON
        return SolidMeal(
            timestamp = date.atTime(time).atZone(zone).toInstant().toEpochMilli(),
            base = SolidBase.entries.firstOrNull { it.code == s.optString("base") } ?: SolidBase.CHAO,
            amountMl = s.optInt("ml"),
            vegG = s.optInt("veg"), vegName = s.optString("vegName"),
            meatG = s.optInt("meat"), meatName = s.optString("meatName"),
            fat = SolidFat.entries.firstOrNull { it.code == s.optString("fat") }, fatName = s.optString("fatName"),
            uid = o.optString("uid"), updatedAt = o.optLong("updated"), dirty = false,
        )
    }

    fun list(a: JSONArray?, zone: ZoneId): List<SolidMeal> =
        (0 until (a?.length() ?: 0)).mapNotNull { fromJson(a!!.getJSONObject(it), zone) }

    fun months(a: JSONArray?): List<SolidMonth> = (0 until (a?.length() ?: 0)).map { i ->
        val o = a!!.getJSONObject(i)
        SolidMonth(YearMonth.parse(o.getString("month")), o.optInt("chao"), o.optInt("bot"), o.optInt("days"))
    }

    fun monthsOf(meals: List<SolidMeal>, zone: ZoneId): List<SolidMonth> =
        meals.groupBy { YearMonth.from(it.timestamp.toLocalDate(zone)) }.toSortedMap().map { (month, ms) ->
            val days = ms.map { it.timestamp.toLocalDate(zone) }.distinct().size
            fun avg(b: SolidBase) = (ms.filter { it.base == b }.sumOf { it.amountMl }.toDouble() / days).roundToInt()
            SolidMonth(month, avg(SolidBase.CHAO), avg(SolidBase.BOT), days)
        }

    /**
     * Names for [item] from the 5 most recent days that have one, only from meals with the same [base].
     * [sheet] is the script's own list (it knows days this phone never opened); [local] meals can be newer.
     */
    fun tips(sheet: String, local: List<SolidMeal>, base: SolidBase, item: SolidItem, zone: ZoneId): List<SolidTip> {
        val byDate = HashMap<LocalDate, String>()
        runCatching { JSONObject(sheet) }.getOrNull()?.optJSONObject(base.code)?.optJSONArray(item.code)?.let { a ->
            for (i in 0 until a.length()) runCatching {
                val pair = a.getJSONArray(i)
                byDate[LocalDate.parse(pair.getString(0))] = pair.getString(1)
            }
        }
        // Oldest first, so the day's last meal wins.
        local.filter { it.base == base && it.nameOf(item).isNotBlank() }.sortedBy { it.timestamp }
            .forEach { byDate[it.timestamp.toLocalDate(zone)] = it.nameOf(item) }
        return byDate.entries.sortedByDescending { it.key }.take(TIPS).map { SolidTip(it.key, it.value) }
    }

    private val sharedWord = Regex("""^(thịt|rau|dầu|mỡ)\s+""", RegexOption.IGNORE_CASE)

    /** The first 5 letters for a suggestion box, without the leading "thịt", "rau", "dầu" or "mỡ" that every name could share. */
    fun shortName(name: String): String {
        val x = name.replace(sharedWord, "").ifBlank { name }.replaceFirstChar { it.uppercase() }
        return if (x.length > 5) x.take(5).trim() + "…" else x
    }

    /** One line, at most [MAX_NAME] characters. */
    fun cleanName(name: String): String = name.replace(Regex("""\s+"""), " ").trim().take(MAX_NAME).trim()
}
