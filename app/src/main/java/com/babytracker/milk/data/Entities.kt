package com.babytracker.milk.data

import androidx.room.Entity
import androidx.room.PrimaryKey

/** One feeding: when it happened (epoch millis) and how much milk in ml. */
@Entity(tableName = "feedings")
data class Feeding(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val timestamp: Long,
    val amountMl: Int,
)

enum class DiaperType { PEE, POOP, BOTH }

/** One diaper change. BOTH counts as one pee and one poop. */
@Entity(tableName = "diapers")
data class Diaper(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val timestamp: Long,
    val type: DiaperType,
)
