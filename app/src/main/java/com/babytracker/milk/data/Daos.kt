package com.babytracker.milk.data

import androidx.room.Dao
import androidx.room.Delete
import androidx.room.Insert
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface FeedingDao {
    @Query("SELECT * FROM feedings WHERE timestamp >= :from AND timestamp < :to ORDER BY timestamp DESC")
    fun between(from: Long, to: Long): Flow<List<Feeding>>

    @Insert
    suspend fun insert(feeding: Feeding)

    @Update
    suspend fun update(feeding: Feeding)

    @Delete
    suspend fun delete(feeding: Feeding)
}

@Dao
interface DiaperDao {
    @Query("SELECT * FROM diapers WHERE timestamp >= :from AND timestamp < :to ORDER BY timestamp DESC")
    fun between(from: Long, to: Long): Flow<List<Diaper>>

    @Insert
    suspend fun insert(diaper: Diaper)

    @Update
    suspend fun update(diaper: Diaper)

    @Delete
    suspend fun delete(diaper: Diaper)
}
