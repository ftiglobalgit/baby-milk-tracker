package com.babytracker.milk.data

import java.text.Normalizer
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/**
 * Parses baby-log notes written in Google Keep style, for example:
 *
 * ```
 * 1/12
 * 2h40 20ml + bỉm tè
 * 6h30-7h30 80ml + bỉm tè + bỉm ị
 * 20h30 40ml + ti mẹ
 * ```
 *
 * - A line like `1/12` or `20/08/2026` starts a new day.
 * - A line starting with a time (`2h40`, `3h`, `00h:`, `6h30-7h30`) is an entry at that time.
 * - The first number after the time is the bottle amount in ml (`ml` is optional).
 * - "ti mẹ" = breastfeeding, "tè" = pee diaper, "ị"/"cứt"/"phân" = poop diaper.
 * - A line that is just a number (`130`) is a bottle feeding with no time; it is placed at 12:00.
 * - Anything else is reported as skipped so the parent can check it.
 */
object KeepParser {

    data class Result(
        val feedings: List<Feeding>,
        val diapers: List<Diaper>,
        val sleeps: List<Sleep>,
        val preps: List<MilkPrep>,
        val skipped: List<String>,
        val untimed: Int,
    )

    private val dateRe = Regex("""^(\d{1,2})\s*/\s*(\d{1,2})(?:\s*/\s*(\d{2,4}))?$""")
    // "2h40", "3h", "00h:", "6h30-7h30", "19h-20h", and "15-16h" (range with the h only at the end)
    private val timeRe = Regex("""^(\d{1,2})(?:\s*h(\d{1,2})?|(?=\s*-\s*\d{1,2}\s*h))(?:\s*-\s*(\d{1,2})\s*h(\d{1,2})?)?\s*:?\s*(.*)$""")
    // "~" or "khoảng" before a number = estimate. Prefer a number at the start ("3h 80", "6h30 70 (… 10ml)"),
    // otherwise a number followed by "ml" anywhere ("bỉm tắm + 80ml").
    private val mlAnywhereRe = Regex("""(~|khoảng\s*|khoang\s*)?\s*(\d{1,4})\s*ml\b""", RegexOption.IGNORE_CASE)
    private val amountStartRe = Regex("""^(~|khoảng\s*|khoang\s*)?\s*(\d{1,4})\b""", RegexOption.IGNORE_CASE)
    private val bareNumberRe = Regex("""^(~)?\s*(\d{1,4})\s*(ml)?$""")
    private val prepRe = Regex("""\bpha\b""")

    private val peeRe = Regex("""\bte\b""")
    private val poopRe = Regex("""\b(i|ia|cut|phan|phot)\b""")
    private val breastRe = Regex("""\bti\s*me\b""")
    private val solidRe = Regex("""\ban dam\b""")
    private val sleepRe = Regex("""\bngu\b""")

    /** Lowercase, remove Vietnamese accents (đ -> d) so "bỉm tè" and "bim te" both match. */
    fun simplify(s: String): String =
        Normalizer.normalize(s.lowercase(), Normalizer.Form.NFD)
            .replace(Regex("\\p{M}+"), "")
            .replace('đ', 'd')

    fun parse(text: String, zone: ZoneId, today: LocalDate = LocalDate.now(zone)): Result {
        val feedings = mutableListOf<Feeding>()
        val diapers = mutableListOf<Diaper>()
        val sleeps = mutableListOf<Sleep>()
        val preps = mutableListOf<MilkPrep>()
        val skipped = mutableListOf<String>()
        var untimed = 0
        var day: LocalDate? = null
        var untimedInDay = 0

        fun ts(date: LocalDate, time: LocalTime) = date.atTime(time).atZone(zone).toInstant().toEpochMilli()

        /** End of a range like "6h30-7h30"; an end before the start is the next morning. Null if absent or invalid. */
        fun rangeEnd(date: LocalDate, start: LocalTime, endH: Int?, endMin: Int): Long? {
            if (endH == null || endH > 23 || endMin > 59) return null
            val t = LocalTime.of(endH, endMin)
            return ts(if (t < start) date.plusDays(1) else date, t)
        }

        for (raw in text.lines()) {
            val line = Normalizer.normalize(raw, Normalizer.Form.NFC).trim().trimEnd('.', '…').trim()
            if (line.isEmpty()) continue

            val dm = dateRe.matchEntire(line)
            if (dm != null) {
                val d = dm.groupValues[1].toInt()
                val mo = dm.groupValues[2].toInt()
                val yText = dm.groupValues[3]
                val parsed = runCatching {
                    if (yText.isNotEmpty()) {
                        val y = yText.toInt().let { if (it < 100) 2000 + it else it }
                        LocalDate.of(y, mo, d)
                    } else {
                        // No year: use this year, or last year if that would be in the future.
                        val thisYear = LocalDate.of(today.year, mo, d)
                        if (thisYear.isAfter(today)) thisYear.minusYears(1) else thisYear
                    }
                }.getOrNull()
                if (parsed != null) {
                    day = parsed
                    untimedInDay = 0
                } else {
                    skipped += raw.trim()
                }
                continue
            }

            val currentDay = day
            if (currentDay == null) {
                // Title lines such as "Bo ăn tháng 12" before the first date.
                skipped += raw.trim()
                continue
            }

            val tm = timeRe.matchEntire(line)
            if (tm != null) {
                val h = tm.groupValues[1].toInt()
                val min = tm.groupValues[2].ifEmpty { "0" }.toInt()
                if (h > 23 || min > 59) { skipped += raw.trim(); continue }
                val rest = tm.groupValues[5]
                val endH = tm.groupValues[3].toIntOrNull()
                val endMin = tm.groupValues[4].ifEmpty { "0" }.toInt()
                val simple = simplify(rest)
                // Solid food is not milk, and is only logged in the app: list the line as not imported.
                if (solidRe.containsMatchIn(simple)) { skipped += raw.trim(); continue }
                val startTime = LocalTime.of(h, min)
                val at = ts(currentDay, startTime)

                if (prepRe.containsMatchIn(simple)) {
                    // "22h28 pha sữa" = time the bottle was prepared
                    preps += MilkPrep(timestamp = at)
                    continue
                }
                if (sleepRe.containsMatchIn(simple)) {
                    // "13h-15h30 ngủ" = sleep from 13:00 to 15:30 (end before start = next morning)
                    sleeps += Sleep(start = at, end = rangeEnd(currentDay, startTime, endH, endMin))
                    continue
                }
                val am = amountStartRe.find(rest.trim()) ?: mlAnywhereRe.find(rest)
                val amount = am?.groupValues?.get(2)?.toInt()
                val approx = am?.groupValues?.get(1)?.isNotBlank() == true
                val breast = breastRe.containsMatchIn(simple)
                val pee = peeRe.containsMatchIn(simple)
                val poop = poopRe.containsMatchIn(simple)

                var used = false
                if (amount != null && amount > 0) {
                    // "15-16h 130ml" = 130 ml drunk between 15:00 and 16:00
                    val feedEnd = rangeEnd(currentDay, startTime, endH, endMin)
                    feedings += Feeding(timestamp = at, amountMl = amount, approx = approx, endTime = feedEnd); used = true
                }
                if (breast) {
                    feedings += Feeding(timestamp = at, amountMl = 0, breast = true, side = SheetMapper.sideOf(simple)); used = true
                }
                if (pee || poop) {
                    val type = when {
                        pee && poop -> DiaperType.BOTH
                        poop -> DiaperType.POOP
                        else -> DiaperType.PEE
                    }
                    diapers += Diaper(timestamp = at, type = type); used = true
                }
                if (!used) skipped += raw.trim()
                continue
            }

            val bare = bareNumberRe.matchEntire(line)
            if (bare != null) {
                val amount = bare.groupValues[2].toInt()
                if (amount > 0) {
                    // Keep the order of untimed feedings: 12:00, 12:01, ...
                    val at = ts(currentDay, LocalTime.NOON.plusMinutes(untimedInDay.toLong()))
                    feedings += Feeding(timestamp = at, amountMl = amount, approx = bare.groupValues[1].isNotEmpty())
                    untimedInDay++
                    untimed++
                }
                continue
            }

            skipped += raw.trim()
        }
        return Result(feedings, diapers, sleeps, preps, skipped, untimed)
    }
}
