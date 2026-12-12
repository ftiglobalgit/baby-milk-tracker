package com.babytracker.milk.data

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import java.util.UUID

fun newUid(): String = UUID.randomUUID().toString()

/**
 * One feeding: when it happened (epoch millis) and how much milk in ml.
 * [breast] = breastfeeding ("ti mẹ"), which has no ml amount.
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
    val uid: String = newUid(),
    val updatedAt: Long = System.currentTimeMillis(),
    val dirty: Boolean = true,
    val deleted: Boolean = false,
)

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
