package com.babytracker.milk.data

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import java.util.UUID

fun newUid(): String = UUID.randomUUID().toString()

/**
 * One feeding: when it happened (epoch millis) and how much milk in ml.
 * [breast] = breastfeeding ("ti mẹ"), which has no ml amount. [side] says which breast;
 * it is null for old entries imported from Keep.
 *
 * Sync fields: [uid] identifies the row in the Google Sheet, [dirty] means it
 * still has to be sent, [deleted] is a delete waiting to be sent.
 */
@Entity(tableName = "feedings", indices = [Index(value = ["uid"], unique = true)])
data class Feeding(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val timestamp: Long,
    val amountMl: Int,
    val breast: Boolean = false,
    val side: BreastSide? = null,
    /** The amount is an estimate ("~110ml"). */
    val approx: Boolean = false,
    /** End of a feeding given as a range ("15-16h 130ml"); null for a single time. */
    val endTime: Long? = null,
    val uid: String = newUid(),
    val updatedAt: Long = System.currentTimeMillis(),
    val dirty: Boolean = true,
    val deleted: Boolean = false,
)

enum class BreastSide { LEFT, RIGHT, BOTH }

enum class DiaperType { PEE, POOP, BOTH }

/** One diaper change. BOTH counts as one pee and one poop. */
@Entity(tableName = "diapers", indices = [Index(value = ["uid"], unique = true)])
data class Diaper(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val timestamp: Long,
    val type: DiaperType,
    val uid: String = newUid(),
    val updatedAt: Long = System.currentTimeMillis(),
    val dirty: Boolean = true,
    val deleted: Boolean = false,
)

/** A sleep: from [start] to [end] (epoch millis). [end] is null while the baby is still asleep. */
@Entity(tableName = "sleeps", indices = [Index(value = ["uid"], unique = true)])
data class Sleep(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val start: Long,
    val end: Long? = null,
    val uid: String = newUid(),
    val updatedAt: Long = System.currentTimeMillis(),
    val dirty: Boolean = true,
    val deleted: Boolean = false,
)

/** When a bottle was prepared ("pha sữa"). Usable 2h after preparing, or 1h after the baby starts drinking. */
@Entity(tableName = "preps", indices = [Index(value = ["uid"], unique = true)])
data class MilkPrep(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val timestamp: Long,
    val uid: String = newUid(),
    val updatedAt: Long = System.currentTimeMillis(),
    val dirty: Boolean = true,
    val deleted: Boolean = false,
    /** When the parent ticked "baby has touched the bottle" (null = not touched). */
    val touchedAt: Long? = null,
)

object MilkRules {
    const val UNTOUCHED_MS = 2 * 60 * 60_000L
    const val AFTER_TOUCH_MS = 60 * 60_000L

    /** Time the prepared milk must be thrown away: 2h after prep, or 1h after prep once ticked "baby started drinking". */
    fun expiry(prep: Long, touchedAt: Long?): Long =
        prep + if (touchedAt != null) AFTER_TOUCH_MS else UNTOUCHED_MS
}

/** What a solid meal is made of. [code] is how it is written in sync messages. */
enum class SolidBase(val code: String) { CHAO("chao"), BOT("bot") }

enum class SolidFat(val code: String) { OIL("dau"), LARD("mo") }

/** One solid meal ("ăn dặm"): cháo or bột in ml, vegetables and meat in grams, and oil or fat. Never counted as milk. */
@Entity(tableName = "solids", indices = [Index(value = ["uid"], unique = true)])
data class SolidMeal(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val timestamp: Long,
    val base: SolidBase = SolidBase.CHAO,
    val amountMl: Int = 0,
    /** Grams; 0 = not logged. */
    val vegG: Int = 0,
    val vegName: String = "",
    val meatG: Int = 0,
    val meatName: String = "",
    val fat: SolidFat? = null,
    val fatName: String = "",
    val uid: String = newUid(),
    val updatedAt: Long = System.currentTimeMillis(),
    val dirty: Boolean = true,
    val deleted: Boolean = false,
)
