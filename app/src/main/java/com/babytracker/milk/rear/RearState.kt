package com.babytracker.milk.rear

import com.babytracker.milk.data.Diaper
import com.babytracker.milk.data.DiaperType
import com.babytracker.milk.data.Feeding
import com.babytracker.milk.data.MilkPrep
import com.babytracker.milk.data.MilkRules
import com.babytracker.milk.data.Sleep

enum class RearPage { HOME, FEED, BREAST, PREP, DIAPER, SAVED }

/** Everything the back screen shows. The "ago" and "left" texts also need the current time. */
data class RearState(
    val lastFeeding: Feeding? = null,
    /** Amount of the last bottle; breastfeeds have none. */
    val lastMl: Int? = null,
    val feedings: List<Feeding> = emptyList(),
    val diapers: List<Diaper> = emptyList(),
    val lastSleep: Sleep? = null,
    val prep: MilkPrep? = null,
) {
    val totalMl get() = feedings.sumOf { it.amountMl }
    val pee get() = diapers.count { it.type != DiaperType.POOP }
    val poop get() = diapers.count { it.type != DiaperType.PEE }
    val asleep get() = lastSleep != null && lastSleep.end == null
    /** When the baby last fell asleep or woke up. */
    val sleepSince: Long? get() = lastSleep?.let { it.end ?: it.start }
    val fedAt: Long? get() = lastFeeding?.let { it.endTime ?: it.timestamp }

    /** The prepared bottle, forgotten 6 hours after it expires, as on the Day tab. */
    fun bottle(now: Long): Bottle? = prep?.let { Bottle(it, MilkRules.expiry(it.timestamp, it.touchedAt)) }
        ?.takeIf { now - it.expiresAt < FORGET_MS }

    private companion object { const val FORGET_MS = 6 * 60 * 60_000L }
}

data class Bottle(val prep: MilkPrep, val expiresAt: Long) {
    fun good(now: Long) = now < expiresAt
    fun minutesLeft(now: Long) = ((expiresAt - now) / 60_000).toInt() + 1
    /** From 1 (just made) to 0 (throw away). */
    fun fractionLeft(now: Long): Float =
        ((expiresAt - now).toFloat() / (expiresAt - prep.timestamp)).coerceIn(0f, 1f)
}

fun minutesSince(time: Long, now: Long): Int = ((now - time) / 60_000).coerceAtLeast(0).toInt()

const val ML_STEP = 10
private const val ML_MIN = 10
private const val ML_MAX = 300
private const val ML_FIRST = 120

/** The amount shown when the feeding page opens: the same as last time. */
fun startMl(lastMl: Int?): Int = lastMl ?: ML_FIRST

/** 10 to 300 ml, or up to the last amount if that was more. */
fun stepMl(ml: Int, step: Int, lastMl: Int?): Int = (ml + step).coerceIn(ML_MIN, maxOf(ML_MAX, lastMl ?: 0))

/** Milliseconds until the clock shows the next minute. */
fun untilNextMinute(now: Long): Long = 60_000 - now % 60_000
