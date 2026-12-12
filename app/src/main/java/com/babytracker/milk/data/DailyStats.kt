package com.babytracker.milk.data

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

data class DayStat(
    val date: LocalDate,
    val totalMl: Int,
    val feedings: Int,
    val pee: Int,
    val poop: Int,
)

/** Epoch millis of 00:00 on [date] in [zone]. */
fun startOfDay(date: LocalDate, zone: ZoneId): Long =
    date.atStartOfDay(zone).toInstant().toEpochMilli()

fun Long.toLocalDate(zone: ZoneId): LocalDate =
    Instant.ofEpochMilli(this).atZone(zone).toLocalDate()

/**
 * Groups entries into calendar days (00:00 to 24:00 local time) for every day
 * from [from] to [to] inclusive. Days with no entries are included with zeros
 * so the chart shows gaps honestly.
 */
fun dailyStats(
    feedings: List<Feeding>,
    diapers: List<Diaper>,
    from: LocalDate,
    to: LocalDate,
    zone: ZoneId,
): List<DayStat> {
    val feedByDay = feedings.groupBy { it.timestamp.toLocalDate(zone) }
    val diaperByDay = diapers.groupBy { it.timestamp.toLocalDate(zone) }
    val out = mutableListOf<DayStat>()
    var d = from
    while (!d.isAfter(to)) {
        val f = feedByDay[d].orEmpty()
        val dp = diaperByDay[d].orEmpty()
        out += DayStat(
            date = d,
            totalMl = f.sumOf { it.amountMl },
            feedings = f.size,
            pee = dp.count { it.type == DiaperType.PEE || it.type == DiaperType.BOTH },
            poop = dp.count { it.type == DiaperType.POOP || it.type == DiaperType.BOTH },
        )
        d = d.plusDays(1)
    }
    return out
}
