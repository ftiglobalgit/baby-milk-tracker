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

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(diaper: Diaper)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertAll(diapers: List<Diaper>)

    @Update
    suspend fun update(diaper: Diaper)

    @Query("DELETE FROM diapers WHERE id = :id")
    suspend fun hardDelete(id: Long)
}

@Dao
interface SleepDao {
    /** Sleeps that overlap [from, to): started before `to` and not ended before `from`. */
    @Query("SELECT * FROM sleeps WHERE deleted = 0 AND start < :to AND (`end` IS NULL OR `end` > :from) ORDER BY start DESC")
    fun overlapping(from: Long, to: Long): Flow<List<Sleep>>

    @Query("SELECT * FROM sleeps WHERE deleted = 0 AND `end` IS NULL ORDER BY start DESC LIMIT 1")
    fun ongoing(): Flow<Sleep?>

    @Query("SELECT * FROM sleeps WHERE deleted = 0 ORDER BY start DESC LIMIT 1")
    fun latest(): Flow<Sleep?>

    @Query("SELECT * FROM sleeps")
    suspend fun all(): List<Sleep>

    @Query("SELECT * FROM sleeps WHERE dirty = 1")
    suspend fun dirty(): List<Sleep>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(sleep: Sleep)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertAll(sleeps: List<Sleep>)

    @Update
    suspend fun update(sleep: Sleep)

    @Query("DELETE FROM sleeps WHERE id = :id")
    suspend fun hardDelete(id: Long)
}

@Dao
interface PrepDao {
    @Query("SELECT * FROM preps WHERE deleted = 0 AND timestamp >= :from AND timestamp < :to ORDER BY timestamp DESC")
    fun between(from: Long, to: Long): Flow<List<MilkPrep>>

    @Query("SELECT * FROM preps WHERE deleted = 0 ORDER BY timestamp DESC LIMIT 1")
    fun latest(): Flow<MilkPrep?>

    @Query("SELECT * FROM preps")
    suspend fun all(): List<MilkPrep>

    @Query("SELECT * FROM preps WHERE dirty = 1")
    suspend fun dirty(): List<MilkPrep>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(prep: MilkPrep)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertAll(preps: List<MilkPrep>)

    @Update
    suspend fun update(prep: MilkPrep)

    @Query("DELETE FROM preps WHERE id = :id")
    suspend fun hardDelete(id: Long)
}

@Dao
interface SolidDao {
    @Query("SELECT * FROM solids WHERE deleted = 0 AND timestamp >= :from AND timestamp < :to ORDER BY timestamp DESC")
    fun between(from: Long, to: Long): Flow<List<SolidMeal>>

    /** The latest meals, for the name suggestions. */
    @Query("SELECT * FROM solids WHERE deleted = 0 ORDER BY timestamp DESC LIMIT 300")
    fun recent(): Flow<List<SolidMeal>>

    @Query("SELECT * FROM solids")
    suspend fun all(): List<SolidMeal>

    @Query("SELECT * FROM solids WHERE dirty = 1")
    suspend fun dirty(): List<SolidMeal>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(meal: SolidMeal)

    @Update
    suspend fun update(meal: SolidMeal)

    @Query("DELETE FROM solids WHERE id = :id")
    suspend fun hardDelete(id: Long)
}
