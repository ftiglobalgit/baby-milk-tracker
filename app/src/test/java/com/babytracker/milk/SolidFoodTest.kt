package com.babytracker.milk

import com.babytracker.milk.data.KeepParser
import com.babytracker.milk.data.SolidBase
import com.babytracker.milk.data.SolidFat
import com.babytracker.milk.data.SolidFood
import com.babytracker.milk.data.SolidItem
import com.babytracker.milk.data.SolidMeal
import com.babytracker.milk.data.SolidMonth
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.YearMonth
import java.time.ZoneId

class SolidFoodTest {
    private val zone = ZoneId.of("Asia/Ho_Chi_Minh")
    private fun at(day: Int, hour: Int = 11, month: Int = 12) =
        LocalDateTime.of(2026, month, day, hour, 0).atZone(zone).toInstant().toEpochMilli()

    @Test fun mealSurvivesTheTripToTheSheet() {
        val m = SolidMeal(timestamp = at(26), base = SolidBase.BOT, amountMl = 120, vegG = 20, vegName = "bí đỏ",
            meatG = 30, meatName = "cá hồi", fat = SolidFat.LARD, fatName = "heo", uid = "u1", updatedAt = 5, dirty = true)
        val json = SolidFood.toJson(m, zone)
        assertEquals("ăn dặm", json.getString("type"))
        assertEquals(0, json.getInt("ml")) // the milk amount: a meal is never milk
        assertEquals(m.copy(dirty = false), SolidFood.fromJson(JSONObject(json.toString()), zone))
    }

    @Test fun mealWithOnlyTheBase() {
        val m = SolidMeal(timestamp = at(26), amountMl = 80, uid = "u2", updatedAt = 5, dirty = false)
        assertEquals(m, SolidFood.fromJson(SolidFood.toJson(m, zone), zone))
    }

    @Test fun tipsUseTheFiveLatestDaysOfTheSameBase() {
        val sheet = """{"chao":{"meat":[["2026-12-20","thịt bò"],["2026-12-18","gà"],["2026-12-15","tôm"],["2026-12-14","cua"],["2026-12-13","heo"]]},"bot":{"meat":[["2026-12-21","lươn"]]}}"""
        val local = listOf(
            SolidMeal(timestamp = at(26), meatName = "cá hồi", meatG = 30),
            SolidMeal(timestamp = at(26, 17), meatName = "ếch", meatG = 30),
            SolidMeal(timestamp = at(25), vegName = "bí"),
            SolidMeal(timestamp = at(24), base = SolidBase.BOT, meatName = "chim"),
        )
        val chao = SolidFood.tips(sheet, local, SolidBase.CHAO, SolidItem.MEAT, zone)
        assertEquals(listOf("ếch", "thịt bò", "gà", "tôm", "cua"), chao.map { it.name })
        assertEquals(LocalDate.of(2026, 12, 26), chao[0].date)
        assertEquals(listOf("chim", "lươn"), SolidFood.tips(sheet, local, SolidBase.BOT, SolidItem.MEAT, zone).map { it.name })
        assertEquals(emptyList<Any>(), SolidFood.tips("", emptyList(), SolidBase.CHAO, SolidItem.OIL, zone))
    }

    @Test fun oilAndLardKeepSeparateTips() {
        val local = listOf(SolidMeal(timestamp = at(26), fat = SolidFat.OIL, fatName = "ô liu"),
            SolidMeal(timestamp = at(25), fat = SolidFat.LARD, fatName = "heo"))
        assertEquals(listOf("ô liu"), SolidFood.tips("", local, SolidBase.CHAO, SolidItem.OIL, zone).map { it.name })
        assertEquals(listOf("heo"), SolidFood.tips("", local, SolidBase.CHAO, SolidItem.LARD, zone).map { it.name })
    }

    @Test fun shortNamesDropTheSharedWord() {
        assertEquals("Bò", SolidFood.shortName("thịt bò"))
        assertEquals("Cá hồ…", SolidFood.shortName("cá hồi"))
        assertEquals("Thịt", SolidFood.shortName("thịt"))
    }

    @Test fun monthlyAverageIsOverDaysWithAMeal() {
        val meals = listOf(SolidMeal(timestamp = at(1), amountMl = 100), SolidMeal(timestamp = at(1, 17), base = SolidBase.BOT, amountMl = 50),
            SolidMeal(timestamp = at(3), amountMl = 200), SolidMeal(timestamp = at(30, month = 11), amountMl = 70))
        val expected = listOf(SolidMonth(YearMonth.of(2026, 11), 70, 0, 1), SolidMonth(YearMonth.of(2026, 12), 150, 25, 2))
        assertEquals(expected, SolidFood.monthsOf(meals, zone))
        assertEquals(expected, SolidFood.months(JSONArray("""[{"month":"2026-11","chao":70,"bot":0,"days":1},{"month":"2026-12","chao":150,"bot":25,"days":2}]""")))
    }

    @Test fun keepImportDoesNotReadAMealAsMilk() {
        val r = KeepParser.parse("26/12/2026\n9h 120ml\n11h ăn dặm: cháo 150ml", zone, LocalDate.of(2026, 12, 26))
        assertEquals(listOf(120), r.feedings.map { it.amountMl })
        assertTrue(r.skipped.any { "ăn dặm" in it })
    }
}
