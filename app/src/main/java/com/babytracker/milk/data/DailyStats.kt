package com.babytracker.milk.data

import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import kotlin.math.roundToInt

data class DayStat(
    val date: LocalDate,
    val totalMl: Int,
    val feedings: Int,
    val pee: Int,
    val poop: Int,
    val sleepMinutes: Int = 0,
    val breastfeeds: Int = 0,
    /** Solid food, ml. */
    val chao: Int = 0,
    val bot: Int = 0,
)

/** Minutes of [sleeps] that fall inside [date] (00:00 to 24:00). Ongoing sleeps count up to [now]. */
fun sleepMinutesOn(sleeps: List<Sleep>, date: LocalDate, zone: ZoneId, now: Long = System.currentTimeMillis()): Int {
    val from = startOfDay(date, zone)
    val to = startOfDay(date.plusDays(1), zone)
    // Clip each sleep to the day, then merge overlaps so the same minute is never counted twice
    // (e.g. two "still asleep" entries) and a day can never exceed 24h.
    val parts = sleeps.mapNotNull { s ->
        val a = maxOf(s.start, from); val b = minOf(s.end ?: maxOf(now, s.start), to)
        if (b > a) a to b else null
    }.sortedBy { it.first }
    var total = 0L; var curA = -1L; var curB = -1L
    for ((a, b) in parts) {
        if (a > curB) { if (curB > curA) total += curB - curA; curA = a; curB = b }
        else if (b > curB) curB = b
    }
    if (curB > curA) total += curB - curA
    return (total / 60_000).toInt()
}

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
    sleeps: List<Sleep> = emptyList(),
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
            breastfeeds = f.count { it.breast },
            sleepMinutes = sleepMinutesOn(sleeps, d, zone),
            feedings = f.count { !it.breast },
            pee = dp.count { it.type == DiaperType.PEE || it.type == DiaperType.BOTH },
            poop = dp.count { it.type == DiaperType.POOP || it.type == DiaperType.BOTH },
        )
        d = d.plusDays(1)
    }
    return out
}

/**
 * Per-month daily averages. Each average only counts the days of that month that have
 * entries of that kind, so a month with a few unlogged days is not dragged down.
 * Diaper averages are in tenths (72 = 7.2 a day). Leading months with no data are dropped.
 */
data class MonthStat(
    val month: YearMonth,
    val avgMl: Int, val mlDays: Int,
    val avgPee10: Int, val avgPoop10: Int, val diaperDays: Int,
    val avgSleep: Int, val sleepDays: Int,
)

fun monthlyAverages(days: List<DayStat>): List<MonthStat> {
    val months = days.groupBy { YearMonth.from(it.date) }.toSortedMap().map { (m, ds) ->
        val fed = ds.filter { it.feedings > 0 }
        val dia = ds.filter { it.pee + it.poop > 0 }
        val slept = ds.filter { it.sleepMinutes > 0 }
        fun avg(list: List<DayStat>, scale: Int, f: (DayStat) -> Int) =
            if (list.isEmpty()) 0 else (list.sumOf(f) * scale.toDouble() / list.size).roundToInt()
        MonthStat(
            m, avg(fed, 1) { it.totalMl }, fed.size,
            avg(dia, 10) { it.pee }, avg(dia, 10) { it.poop }, dia.size,
            avg(slept, 1) { it.sleepMinutes }, slept.size,
        )
    }
    return months.dropWhile { it.mlDays == 0 && it.diaperDays == 0 && it.sleepDays == 0 }
}
