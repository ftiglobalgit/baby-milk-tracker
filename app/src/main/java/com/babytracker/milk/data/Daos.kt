package com.babytracker.milk.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface FeedingDao {
    @Query("SELECT * FROM feedings WHERE deleted = 0 AND timestamp >= :from AND timestamp < :to ORDER BY timestamp DESC")
    fun between(from: Long, to: Long): Flow<List<Feeding>>

    @Query("SELECT * FROM feedings")
    suspend fun all(): List<Feeding>

    @Query("SELECT * FROM feedings WHERE dirty = 1")
    suspend fun dirty(): List<Feeding>

    @Query("SELECT * FROM feedings WHERE uid = :uid")
    suspend fun byUid(uid: String): Feeding?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(feeding: Feeding)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertAll(feedings: List<Feeding>)

    @Update
    suspend fun update(feeding: Feeding)

    @Query("DELETE FROM feedings WHERE id = :id")
    suspend fun hardDelete(id: Long)
}

@Dao
interface DiaperDao {
    @Query("SELECT * FROM diapers WHERE deleted = 0 AND timestamp >= :from AND timestamp < :to ORDER BY timestamp DESC")
    fun between(from: Long, to: Long): Flow<List<Diaper>>

    @Query("SELECT * FROM diapers")
    suspend fun all(): List<Diaper>

    @Query("SELECT * FROM diapers WHERE dirty = 1")
    suspend fun dirty(): List<Diaper>

    @Query("SELECT * FROM diapers WHERE uid = :uid")
    suspend fun byUid(uid: String): Diaper?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(diaper: Diaper)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertAll(diapers: List<Diaper>)

    @Update
    suspend fun update(diaper: Diaper)

    @Query("DELETE FROM diapers WHERE id = :id")
    suspend fun hardDelete(id: Long)
}
