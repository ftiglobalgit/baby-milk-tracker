package com.babytracker.milk.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

@Database(entities = [Feeding::class, Diaper::class, Sleep::class, MilkPrep::class, SolidMeal::class], version = 6, exportSchema = false)
abstract class AppDatabase : RoomDatabase() {
    abstract fun feedingDao(): FeedingDao
    abstract fun diaperDao(): DiaperDao
    abstract fun sleepDao(): SleepDao
    abstract fun prepDao(): PrepDao
    abstract fun solidDao(): SolidDao

    companion object {
        @Volatile private var instance: AppDatabase? = null

        /** v1 -> v2: breastfeeding flag and Google Sheet sync fields. Keeps existing entries. */
        private val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                val now = System.currentTimeMillis()
                db.execSQL("ALTER TABLE feedings ADD COLUMN breast INTEGER NOT NULL DEFAULT 0")
                for (t in listOf("feedings", "diapers")) {
                    db.execSQL("ALTER TABLE $t ADD COLUMN uid TEXT NOT NULL DEFAULT ''")
                    db.execSQL("ALTER TABLE $t ADD COLUMN updatedAt INTEGER NOT NULL DEFAULT $now")
                    db.execSQL("ALTER TABLE $t ADD COLUMN dirty INTEGER NOT NULL DEFAULT 1")
                    db.execSQL("ALTER TABLE $t ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0")
                    db.execSQL("UPDATE $t SET uid = lower(hex(randomblob(16))) WHERE uid = ''")
                    db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS index_${t}_uid ON $t (uid)")
                }
            }
        }

        /** v2 -> v3: breastfeeding side and sleep log. */
        private val MIGRATION_2_3 = object : Migration(2, 3) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE feedings ADD COLUMN side TEXT")
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS sleeps (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, " +
                        "start INTEGER NOT NULL, `end` INTEGER, uid TEXT NOT NULL, updatedAt INTEGER NOT NULL, " +
                        "dirty INTEGER NOT NULL, deleted INTEGER NOT NULL)"
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS index_sleeps_uid ON sleeps (uid)")
            }
        }

        /** v3 -> v4: approximate amounts, feeding end time and milk preparation times. */
        private val MIGRATION_3_4 = object : Migration(3, 4) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE feedings ADD COLUMN approx INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE feedings ADD COLUMN endTime INTEGER")
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS preps (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, " +
                        "timestamp INTEGER NOT NULL, uid TEXT NOT NULL, updatedAt INTEGER NOT NULL, " +
                        "dirty INTEGER NOT NULL, deleted INTEGER NOT NULL)"
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS index_preps_uid ON preps (uid)")
            }
        }

        /** v4 -> v5: when the baby touched a prepared bottle. */
        private val MIGRATION_4_5 = object : Migration(4, 5) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE preps ADD COLUMN touchedAt INTEGER")
            }
        }

        /** v5 -> v6: solid food. */
        private val MIGRATION_5_6 = object : Migration(5, 6) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS solids (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, " +
                        "timestamp INTEGER NOT NULL, base TEXT NOT NULL, amountMl INTEGER NOT NULL, " +
                        "vegG INTEGER NOT NULL, vegName TEXT NOT NULL, meatG INTEGER NOT NULL, meatName TEXT NOT NULL, " +
                        "fat TEXT, fatName TEXT NOT NULL, uid TEXT NOT NULL, updatedAt INTEGER NOT NULL, " +
                        "dirty INTEGER NOT NULL, deleted INTEGER NOT NULL)"
                )
                db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS index_solids_uid ON solids (uid)")
            }
        }

        fun get(context: Context): AppDatabase =
            instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "baby_tracker.db",
                ).addMigrations(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4, MIGRATION_4_5, MIGRATION_5_6).build().also { instance = it }
            }
    }
}
