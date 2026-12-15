package com.babytracker.milk.ui

import androidx.compose.runtime.staticCompositionLocalOf
import com.babytracker.milk.data.BreastSide
import com.babytracker.milk.data.DiaperType
import java.util.Locale

enum class Lang(val label: String, val locale: Locale) {
    EN("English", Locale.ENGLISH),
    VI("Tiếng Việt", Locale.forLanguageTag("vi")),
}

/** All text shown in the app, in English and Vietnamese. */
interface Strings {
    val locale: Locale
    val tabDay: String; val tabProgress: String; val tabSettings: String
    val starting: String
    val today: String; val backToToday: String; val previousDay: String; val nextDay: String
    val milkToday: String; val milkThisDay: String
    fun bottles(n: Int): String; fun breastfeeds(n: Int): String
    val diapers: String; val pee: String; val poop: String; val both: String
    fun diaperType(t: DiaperType): String
    val sleep: String; fun sleepTotal(minutes: Int): String
    val fellAsleep: String; val wokeUp: String; val addSleep: String
    fun sleepingSince(time: String): String
    fun ago(d: String): String
    val markSleep: String; fun lastSleep(time: String, ago: String): String; val noSleepYet: String
    val log: String; val nothingLogged: String; val addFeeding: String
    fun mlMilk(ml: Int, approx: Boolean = false): String
    val approxLabel: String; val overPeriod: String; val until: String
    val prep: String; val preparedNow: String; val addPrep: String; val logPrep: String; val editPrep: String
    val prepEntry: String
    fun prepAt(t: String): String; fun touchedAt(t: String): String; val touchedBox: String
    val awake: String; val sleepBtn: String; val wakeBtn: String; fun asleepAgo(d: String): String; fun awakeAgo(d: String): String
    val feedTime: String; val fellAsleepEntry: String; fun wokeUpEntry(slept: String): String; val wokeAt: String
    fun goodUntil(t: String, left: String): String; fun expiredAt(t: String): String; val noPrep: String; val prepRule: String
    fun breastfeed(side: BreastSide?): String
    fun diaperEntry(t: DiaperType): String
    fun sleepEntry(start: String, end: String?, duration: String?): String
    val syncing: String; fun notSynced(err: String): String; fun syncedAt(t: String): String
    val notSyncedYet: String; val syncButton: String
    // dialogs
    val editFeeding: String; val bottle: String; val breast: String; val left: String; val right: String
    val pickSide: String; val amountMl: String; val time: String; val save: String; val cancel: String
    val delete: String; val ok: String; val logDiaper: String; val editDiaper: String
    val logSleep: String; val editSleep: String; val start: String; val end: String; val stillAsleep: String
    // progress
    val progress: String; fun days(n: Int): String; val oneMonth: String; val threeMonths: String; val oneYear: String; val twoYears: String; val milkPerDay: String; val noFeedings: String
    fun milkSummary(avg: Int, days: Int, best: Int?, bestDate: String?): String
    val diapersPerDay: String; fun diaperSummary(pee: Int, poop: Int, period: String): String
    val sleepPerDay: String; fun sleepSummary(avgMinutes: Int, days: Int): String
    val avg: String
    val monthly: String; val milkByMonth: String; val diapersByMonth: String; val sleepByMonth: String
    fun monthNote(month: String, value: String, days: Int): String; val noMonthData: String
    // settings
    val settings: String; val language: String
    val sheetSync: String; val sheetSyncInfo: String; val howToSetUp: String; val webAppUrl: String
    val password: String; val saveAndSync: String; val disconnect: String
    val notConnected: String; val syncingDots: String; fun lastSyncFailed(e: String): String; fun lastSynced(t: String): String
    val importKeep: String; val importKeepInfo: String; val keepText: String; val preview: String; val import: String
    fun importPreview(days: Int, range: String?, bottles: Int, ml: Int, breast: Int, diapers: Int, sleeps: Int, untimed: Int): String
    val notUnderstood: String; fun andMore(n: Int): String
    fun imported(added: Int, dupes: Int): String
    val about: String; fun version(name: String, code: Long): String; val aboutText: String
    val checkUpdate: String; val checking: String; val upToDate: String
    fun updateAvailable(name: String): String; val download: String; fun checkFailed(e: String): String
}

/** "2h30" / "45m" */
fun durationText(minutes: Int): String =
    if (minutes >= 60) "${minutes / 60}h" + (if (minutes % 60 > 0) "%02d".format(minutes % 60) else "") else "${minutes}m"

object En : Strings {
    override val locale = Lang.EN.locale
    override val tabDay = "Day"; override val tabProgress = "Progress"; override val tabSettings = "Settings"
    override val starting = "Starting…"
    override val today = "Today"; override val backToToday = "Back to today"
    override val previousDay = "Previous day"; override val nextDay = "Next day"
    override val milkToday = "Milk today"; override val milkThisDay = "Milk this day"
    override fun bottles(n: Int) = "$n bottle" + if (n == 1) "" else "s"
    override fun breastfeeds(n: Int) = "$n breastfeed" + if (n == 1) "" else "s"
    override val diapers = "Diapers"; override val pee = "Pee"; override val poop = "Poop"; override val both = "Both"
    override fun diaperType(t: DiaperType) = when (t) { DiaperType.PEE -> "Pee"; DiaperType.POOP -> "Poop"; DiaperType.BOTH -> "Pee + poop" }
    override val sleep = "Sleep"
    override fun sleepTotal(minutes: Int) = "${durationText(minutes)} asleep"
    override val fellAsleep = "Fell asleep now"; override val wokeUp = "Woke up now"; override val addSleep = "+ Add sleep"
    override fun sleepingSince(time: String) = "Sleeping since $time"
    override fun ago(d: String) = "$d ago"
    override val markSleep = "Asleep now"; override fun lastSleep(time: String, ago: String) = "Last sleep: $time ($ago ago)"
    override val noSleepYet = "No sleep logged yet."
    override val log = "Log"; override val nothingLogged = "Nothing logged yet. Tap \"Add feeding\" to log milk."
    override val addFeeding = "Add feeding"
    override fun mlMilk(ml: Int, approx: Boolean) = (if (approx) "about " else "") + "$ml ml milk"
    override val approxLabel = "About (not exact)"; override val overPeriod = "Over a period"; override val until = "Until"
    override val prep = "Milk prepared"; override val preparedNow = "Just made"; override val addPrep = "+ Add time"
    override val logPrep = "Log milk prep"; override val editPrep = "Edit milk prep"; override val prepEntry = "Milk prepared"
    override fun prepAt(t: String) = "Prepared at $t"
    override fun touchedAt(t: String) = "Baby started drinking ($t)"
    override val touchedBox = "Baby started drinking"
    override val awake = "Awake"; override val sleepBtn = "Sleep"; override val wakeBtn = "Awake"
    override fun asleepAgo(d: String) = "Asleep · $d ago"; override fun awakeAgo(d: String) = "Awake · $d ago"
    override val feedTime = "Finished at"; override val fellAsleepEntry = "Fell asleep"
    override fun wokeUpEntry(slept: String) = "Woke up (slept $slept)"; override val wokeAt = "Woke up at"
    override fun goodUntil(t: String, left: String) = "Good until $t ($left left)"
    override fun expiredAt(t: String) = "Expired at $t."
    override val noPrep = "No bottle prepared recently."
    override val prepRule = "Usable 2h after preparing, or 1h if the baby has started drinking."
    override fun breastfeed(side: BreastSide?) = "Breastfeed" + when (side) {
        BreastSide.LEFT -> " (left)"; BreastSide.RIGHT -> " (right)"; BreastSide.BOTH -> " (left + right)"; null -> ""
    }
    override fun diaperEntry(t: DiaperType) = "Diaper: ${diaperType(t)}"
    override fun sleepEntry(start: String, end: String?, duration: String?) =
        if (end == null) "Sleeping since $start" else if (end == start) "Fell asleep at $start" else "Sleep $start–$end ($duration)"
    override val syncing = "Syncing with Google Sheet..."
    override fun notSynced(err: String) = "Not synced: $err"
    override fun syncedAt(t: String) = "Synced at $t"
    override val notSyncedYet = "Not synced yet"; override val syncButton = "Sync"
    override val editFeeding = "Edit feeding"; override val bottle = "Bottle"; override val breast = "Breast"
    override val left = "Left"; override val right = "Right"; override val pickSide = "Tick left and/or right"
    override val amountMl = "Amount (ml)"; override val time = "Time"; override val save = "Save"
    override val cancel = "Cancel"; override val delete = "Delete"; override val ok = "OK"
    override val logDiaper = "Log diaper"; override val editDiaper = "Edit diaper"
    override val logSleep = "Log sleep"; override val editSleep = "Edit sleep"
    override val start = "Fell asleep"; override val end = "Woke up"; override val stillAsleep = "Still asleep"
    override val progress = "Progress"; override fun days(n: Int) = "$n days"
    override val oneMonth = "1 month"; override val threeMonths = "3 months"; override val oneYear = "1 year"; override val twoYears = "2 years"
    override val milkPerDay = "Milk per day (ml)"; override val noFeedings = "No feedings logged in this period yet."
    override fun milkSummary(avg: Int, days: Int, best: Int?, bestDate: String?) =
        "Average $avg ml/day over $days logged day" + (if (days == 1) "" else "s") +
            (if (best != null) ", highest $best ml on $bestDate" else "")
    override val diapersPerDay = "Diapers per day"
    override fun diaperSummary(pee: Int, poop: Int, period: String) = "$pee pee, $poop poop in $period"
    override val sleepPerDay = "Sleep per day (hours)"
    override fun sleepSummary(avgMinutes: Int, days: Int) =
        if (days == 0) "No sleep logged in this period yet." else "Average ${durationText(avgMinutes)} a day over $days logged day" + if (days == 1) "" else "s"
    override val avg = "avg"
    override val monthly = "Monthly"; override val milkByMonth = "Average milk per day, by month (ml)"
    override val diapersByMonth = "Average diapers per day, by month"; override val sleepByMonth = "Average sleep per day, by month"
    override fun monthNote(month: String, value: String, days: Int) = "$month: $value a day ($days logged day" + (if (days == 1) ")" else "s)")
    override val noMonthData = "Nothing logged in this period yet."
    override val settings = "Settings"; override val language = "Language"
    override val sheetSync = "Google Sheet sync"
    override val sheetSyncInfo = "Share the log between phones through your own Google Sheet (one tab per month). Use the same link and password on every phone."
    override val howToSetUp = "How to set up the Google Sheet"
    override val webAppUrl = "Web app URL"; override val password = "Password (SECRET in the script)"
    override val saveAndSync = "Save and sync"; override val disconnect = "Disconnect"
    override val notConnected = "Not connected. Entries are saved on this phone only."
    override val syncingDots = "Syncing..."
    override fun lastSyncFailed(e: String) = "Last sync failed: $e"
    override fun lastSynced(t: String) = "Last synced $t"
    override val importKeep = "Import from Google Keep"
    override val importKeepInfo = "In Keep, open a note, tap ⋮ > Send > BoSip. Or copy the note text and paste it here. " +
        "Format: a date line like 1/12, then lines like \"2h40 20ml + bỉm tè\", \"3h ti mẹ\", \"bỉm ị\", \"13h-15h ngủ\". " +
        "Entries already in the app are skipped, so importing the same note twice is safe."
    override val keepText = "Keep note text"; override val preview = "Preview"; override val import = "Import"
    override fun importPreview(days: Int, range: String?, bottles: Int, ml: Int, breast: Int, diapers: Int, sleeps: Int, untimed: Int) =
        "Found $days day(s)" + (range?.let { " ($it)" } ?: "") +
            ": $bottles bottles ($ml ml), $breast breastfeeds, $diapers diapers, $sleeps sleeps." +
            (if (untimed > 0) " $untimed amount(s) had no time and are placed at 12:00." else "")
    override val notUnderstood = "Lines not understood (not imported):"
    override fun andMore(n: Int) = "…and $n more"
    override fun imported(added: Int, dupes: Int) = "Imported $added entries" + (if (dupes > 0) ", skipped $dupes already in the app" else "") + "."
    override val about = "About"
    override fun version(name: String, code: Long) = "Version $name (build $code)"
    override val aboutText = "BoSip: milk, breastfeeding, diapers and sleep. Data stays on the phone and in your own Google Sheet."
    override val checkUpdate = "Check for updates"; override val checking = "Checking…"
    override val upToDate = "You have the latest version."
    override fun updateAvailable(name: String) = "Version $name is available."
    override val download = "Download"
    override fun checkFailed(e: String) = "Could not check: $e"
}

object Vi : Strings {
    override val locale = Lang.VI.locale
    override val tabDay = "Ngày"; override val tabProgress = "Biểu đồ"; override val tabSettings = "Cài đặt"
    override val starting = "Đang khởi động…"
    override val today = "Hôm nay"; override val backToToday = "Về hôm nay"
    override val previousDay = "Ngày trước"; override val nextDay = "Ngày sau"
    override val milkToday = "Sữa hôm nay"; override val milkThisDay = "Sữa ngày này"
    override fun bottles(n: Int) = "$n cữ bình"
    override fun breastfeeds(n: Int) = "$n lần ti mẹ"
    override val diapers = "Bỉm"; override val pee = "Tè"; override val poop = "Ị"; override val both = "Cả hai"
    override fun diaperType(t: DiaperType) = when (t) { DiaperType.PEE -> "Tè"; DiaperType.POOP -> "Ị"; DiaperType.BOTH -> "Tè + ị" }
    override val sleep = "Ngủ"
    override fun sleepTotal(minutes: Int) = "Ngủ ${durationText(minutes)}"
    override val fellAsleep = "Bắt đầu ngủ"; override val wokeUp = "Đã dậy"; override val addSleep = "+ Thêm giấc ngủ"
    override fun sleepingSince(time: String) = "Đang ngủ từ $time"
    override fun ago(d: String) = "cách đây $d"
    override val markSleep = "Ngủ lúc này"; override fun lastSleep(time: String, ago: String) = "Lần ngủ cuối: $time (cách đây $ago)"
    override val noSleepYet = "Chưa ghi giấc ngủ nào."
    override val log = "Nhật ký"; override val nothingLogged = "Chưa có gì. Bấm \"Thêm cữ ăn\" để ghi sữa."
    override val addFeeding = "Thêm cữ ăn"
    override fun mlMilk(ml: Int, approx: Boolean) = (if (approx) "khoảng " else "") + "$ml ml sữa"
    override val approxLabel = "Khoảng (không chính xác)"; override val overPeriod = "Trong một khoảng thời gian"; override val until = "Đến"
    override val prep = "Pha sữa"; override val preparedNow = "Vừa pha"; override val addPrep = "+ Thêm giờ pha"
    override val logPrep = "Ghi giờ pha sữa"; override val editPrep = "Sửa giờ pha sữa"; override val prepEntry = "Pha sữa"
    override fun prepAt(t: String) = "Pha lúc $t"
    override fun touchedAt(t: String) = "Bé đã uống dở ($t)"
    override val touchedBox = "Bé đã uống dở"
    override val awake = "Dậy"; override val sleepBtn = "Ngủ"; override val wakeBtn = "Dậy"
    override fun asleepAgo(d: String) = "Đang ngủ · cách đây $d"; override fun awakeAgo(d: String) = "Đã dậy · cách đây $d"
    override val feedTime = "Ăn xong lúc"; override val fellAsleepEntry = "Ngủ"
    override fun wokeUpEntry(slept: String) = "Dậy (ngủ $slept)"; override val wokeAt = "Dậy lúc"
    override fun goodUntil(t: String, left: String) = "Dùng được đến $t (còn $left)"
    override fun expiredAt(t: String) = "Hết hạn lúc $t. Đổ bỏ."
    override val noPrep = "Gần đây chưa pha bình nào."
    override val prepRule = "Dùng được 2 tiếng sau khi pha, hoặc 1 tiếng nếu bé đã uống dở."
    override fun breastfeed(side: BreastSide?) = "Ti mẹ" + when (side) {
        BreastSide.LEFT -> " (trái)"; BreastSide.RIGHT -> " (phải)"; BreastSide.BOTH -> " (trái + phải)"; null -> ""
    }
    override fun diaperEntry(t: DiaperType) = "Bỉm: ${diaperType(t)}"
    override fun sleepEntry(start: String, end: String?, duration: String?) =
        if (end == null) "Đang ngủ từ $start" else if (end == start) "Ngủ lúc $start" else "Ngủ $start–$end ($duration)"
    override val syncing = "Đang đồng bộ với Google Sheet..."
    override fun notSynced(err: String) = "Chưa đồng bộ: $err"
    override fun syncedAt(t: String) = "Đã đồng bộ lúc $t"
    override val notSyncedYet = "Chưa đồng bộ"; override val syncButton = "Đồng bộ"
    override val editFeeding = "Sửa cữ ăn"; override val bottle = "Bình"; override val breast = "Ti mẹ"
    override val left = "Trái"; override val right = "Phải"; override val pickSide = "Chọn bên trái và/hoặc phải"
    override val amountMl = "Lượng (ml)"; override val time = "Giờ"; override val save = "Lưu"
    override val cancel = "Hủy"; override val delete = "Xóa"; override val ok = "OK"
    override val logDiaper = "Ghi bỉm"; override val editDiaper = "Sửa bỉm"
    override val logSleep = "Ghi giấc ngủ"; override val editSleep = "Sửa giấc ngủ"
    override val start = "Bắt đầu ngủ"; override val end = "Thức dậy"; override val stillAsleep = "Vẫn đang ngủ"
    override val progress = "Biểu đồ"; override fun days(n: Int) = "$n ngày"
    override val oneMonth = "1 tháng"; override val threeMonths = "3 tháng"; override val oneYear = "1 năm"; override val twoYears = "2 năm"
    override val milkPerDay = "Sữa mỗi ngày (ml)"; override val noFeedings = "Chưa có cữ ăn nào trong khoảng này."
    override fun milkSummary(avg: Int, days: Int, best: Int?, bestDate: String?) =
        "Trung bình $avg ml/ngày trong $days ngày có ghi" + (if (best != null) ", nhiều nhất $best ml ngày $bestDate" else "")
    override val diapersPerDay = "Bỉm mỗi ngày"
    override fun diaperSummary(pee: Int, poop: Int, period: String) = "$pee lần tè, $poop lần ị trong $period"
    override val sleepPerDay = "Giờ ngủ mỗi ngày"
    override fun sleepSummary(avgMinutes: Int, days: Int) =
        if (days == 0) "Chưa ghi giấc ngủ nào trong khoảng này." else "Trung bình ${durationText(avgMinutes)} mỗi ngày trong $days ngày có ghi"
    override val avg = "TB"
    override val monthly = "Theo tháng"; override val milkByMonth = "Sữa trung bình mỗi ngày theo tháng (ml)"
    override val diapersByMonth = "Bỉm trung bình mỗi ngày theo tháng"; override val sleepByMonth = "Giờ ngủ trung bình mỗi ngày theo tháng"
    override fun monthNote(month: String, value: String, days: Int) = "Tháng $month: $value mỗi ngày ($days ngày có ghi)"
    override val noMonthData = "Chưa có dữ liệu trong khoảng này."
    override val settings = "Cài đặt"; override val language = "Ngôn ngữ"
    override val sheetSync = "Đồng bộ Google Sheet"
    override val sheetSyncInfo = "Chia sẻ nhật ký giữa các điện thoại qua Google Sheet của bạn (mỗi tháng một tab). Dùng cùng link và mật khẩu trên mọi máy."
    override val howToSetUp = "Hướng dẫn cài Google Sheet"
    override val webAppUrl = "Web app URL"; override val password = "Mật khẩu (SECRET trong script)"
    override val saveAndSync = "Lưu và đồng bộ"; override val disconnect = "Ngắt kết nối"
    override val notConnected = "Chưa kết nối. Dữ liệu chỉ lưu trên máy này."
    override val syncingDots = "Đang đồng bộ..."
    override fun lastSyncFailed(e: String) = "Đồng bộ lỗi: $e"
    override fun lastSynced(t: String) = "Đồng bộ lần cuối $t"
    override val importKeep = "Nhập từ Google Keep"
    override val importKeepInfo = "Trong Keep, mở ghi chú, bấm ⋮ > Gửi > BoSip. Hoặc sao chép nội dung và dán vào đây. " +
        "Định dạng: dòng ngày như 1/12, rồi các dòng như \"2h40 20ml + bỉm tè\", \"3h ti mẹ\", \"bỉm ị\", \"13h-15h ngủ\". " +
        "Mục đã có trong app sẽ được bỏ qua, nên nhập lại cùng ghi chú cũng không bị trùng."
    override val keepText = "Nội dung ghi chú Keep"; override val preview = "Xem trước"; override val import = "Nhập"
    override fun importPreview(days: Int, range: String?, bottles: Int, ml: Int, breast: Int, diapers: Int, sleeps: Int, untimed: Int) =
        "Tìm thấy $days ngày" + (range?.let { " ($it)" } ?: "") +
            ": $bottles cữ bình ($ml ml), $breast lần ti mẹ, $diapers bỉm, $sleeps giấc ngủ." +
            (if (untimed > 0) " $untimed cữ không có giờ, được đặt lúc 12:00." else "")
    override val notUnderstood = "Các dòng không hiểu (không nhập):"
    override fun andMore(n: Int) = "…và $n dòng nữa"
    override fun imported(added: Int, dupes: Int) = "Đã nhập $added mục" + (if (dupes > 0) ", bỏ qua $dupes mục đã có" else "") + "."
    override val about = "Thông tin"
    override fun version(name: String, code: Long) = "Phiên bản $name (bản dựng $code)"
    override val aboutText = "BoSip: sữa, ti mẹ, bỉm và giấc ngủ. Dữ liệu nằm trên điện thoại và Google Sheet của bạn."
    override val checkUpdate = "Kiểm tra cập nhật"; override val checking = "Đang kiểm tra…"
    override val upToDate = "Bạn đang dùng bản mới nhất."
    override fun updateAvailable(name: String) = "Đã có phiên bản $name."
    override val download = "Tải về"
    override fun checkFailed(e: String) = "Không kiểm tra được: $e"
}

fun stringsFor(lang: Lang): Strings = if (lang == Lang.VI) Vi else En

val LocalStrings = staticCompositionLocalOf<Strings> { En }
