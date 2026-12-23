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
    val progressTagline: String; val settingsTagline: String
    val today: String; val backToToday: String; val previousDay: String; val nextDay: String
    val milkToday: String; val milkThisDay: String
    fun bottles(n: Int): String; fun breastfeeds(n: Int): String
    val diapers: String; val pee: String; val poop: String; val both: String
    fun diaperType(t: DiaperType): String
    val sleep: String; val noSleepYet: String
    val log: String; val nothingLogged: String; val addFeeding: String
    fun mlMilk(ml: Int, approx: Boolean = false): String
    val approxLabel: String; val overPeriod: String; val until: String
    val prep: String; val preparedNow: String; val editPrep: String
    val prepEntry: String
    fun touchedAt(t: String): String; val touchedBox: String
    val awake: String; val sleepBtn: String; val wakeBtn: String; fun asleepAgo(d: String): String; fun awakeAgo(d: String): String
    val feedTime: String; val fellAsleepEntry: String; fun wokeUpEntry(slept: String): String; val wokeAt: String
    fun goodUntil(t: String, left: String): String; fun expiredAt(t: String): String; val noPrep: String; val prepRule: String
    fun breastfeed(side: BreastSide?): String
    fun diaperEntry(t: DiaperType): String
    val syncing: String; fun notSynced(err: String): String; fun syncedAt(t: String): String
    val notSyncedYet: String; val syncButton: String
    // dialogs
    val editFeeding: String; val bottle: String; val breast: String; val left: String; val right: String
    val pickSide: String; val amountMl: String; val addPreset: String; val newPreset: String; val add: String; val removePreset: String; val time: String; val save: String; val cancel: String
    val delete: String; val ok: String; val logDiaper: String; val editDiaper: String
    val logSleep: String; val editSleep: String; val start: String; val end: String; val stillAsleep: String
    // progress
    val progress: String; fun days(n: Int): String; val oneMonth: String; val threeMonths: String; val oneYear: String; val twoYears: String; val milkPerDay: String; val noFeedings: String
    fun milkSummary(avg: Int, days: Int, best: Int?, bestDate: String?): String
    val diapersPerDay: String; fun diaperSummary(pee: Int, poop: Int, period: String): String
    val avg: String
    val milkByMonth: String; val diapersByMonth: String
    fun monthNote(month: String, value: String, days: Int): String; val noMonthData: String
    // settings
    val settings: String; val language: String
    val theme: String; fun themeName(c: ThemeChoice): String; val themeNightNote: String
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
    // back screen (Xiaomi 17 / 18 Pro)
    val backScreen: String; val backScreenInfo: String; val backScreenSwitch: String; val backScreenFailed: String
    val rearLastFeed: String; fun rearAgo(d: String): String; val rearNoFeed: String
    val rearFeed: String; val rearPrep: String; fun rearLeft(d: String): String; val rearExpired: String; val rearNoPrep: String
    val rearAsleep: String; val rearAwake: String; val rearNoSleep: String
    fun rearDiaperCount(pee: Int, poop: Int): String
    fun rearToday(ml: Int, feeds: Int): String; fun rearFlipped(asleep: Boolean, t: String): String
    fun rearFeedNote(t: String, lastMl: Int?): String; val rearOneTap: String
    fun rearMadeAt(made: String, until: String): String; val rearTouched: String
    val rearTouchHint: String; fun rearTouchedNote(t: String): String
    fun rearSavedAt(t: String): String; val undo: String; val done: String; val rearGoesHome: String
    val rearBack: String; val rearLess: String; val rearMore: String; val rearSwap: String
}

/** "2h30" / "45m" */
fun durationText(minutes: Int): String =
    if (minutes >= 60) "${minutes / 60}h" + (if (minutes % 60 > 0) "%02d".format(minutes % 60) else "") else "${minutes}m"

object En : Strings {
    override val locale = Lang.EN.locale
    override val tabDay = "Day"; override val tabProgress = "Progress"; override val tabSettings = "Settings"
    override val starting = "Starting…"
    override val progressTagline = "Growing a little every day"
    override val settingsTagline = "Make BoSip your own"
    override val today = "Today"; override val backToToday = "Back to today"
    override val previousDay = "Previous day"; override val nextDay = "Next day"
    override val milkToday = "Milk today"; override val milkThisDay = "Milk this day"
    override fun bottles(n: Int) = "$n bottle" + if (n == 1) "" else "s"
    override fun breastfeeds(n: Int) = "$n breastfeed" + if (n == 1) "" else "s"
    override val diapers = "Diapers"; override val pee = "Pee"; override val poop = "Poop"; override val both = "Both"
    override fun diaperType(t: DiaperType) = when (t) { DiaperType.PEE -> "Pee"; DiaperType.POOP -> "Poop"; DiaperType.BOTH -> "Pee + poop" }
    override val sleep = "Sleep"
    override val noSleepYet = "No sleep logged yet."
    override val log = "Log"; override val nothingLogged = "Nothing logged yet. Tap \"Add feeding\" to log milk."
    override val addFeeding = "Add feeding"
    override fun mlMilk(ml: Int, approx: Boolean) = (if (approx) "about " else "") + "$ml ml milk"
    override val approxLabel = "About (not exact)"; override val overPeriod = "Over a period"; override val until = "Until"
    override val prep = "Milk prepared"; override val preparedNow = "Just made"
    override val editPrep = "Edit milk prep"; override val prepEntry = "Milk prepared"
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
    override val syncing = "Syncing with Google Sheet..."
    override fun notSynced(err: String) = "Not synced: $err"
    override fun syncedAt(t: String) = "Synced at $t"
    override val notSyncedYet = "Not synced yet"; override val syncButton = "Sync"
    override val editFeeding = "Edit feeding"; override val bottle = "Bottle"; override val breast = "Breast"
    override val left = "Left"; override val right = "Right"; override val pickSide = "Tick left and/or right"
    override val addPreset = "Preset"; override val newPreset = "New preset (ml)"; override val add = "Add"; override val removePreset = "Remove preset"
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
    override val avg = "avg"
    override val milkByMonth = "Average milk per day, by month (ml)"
    override val diapersByMonth = "Average diapers per day, by month"
    override fun monthNote(month: String, value: String, days: Int) = "$month: $value a day ($days logged day" + (if (days == 1) ")" else "s)")
    override val noMonthData = "Nothing logged in this period yet."
    override val settings = "Settings"; override val language = "Language"
    override val theme = "Theme"
    override fun themeName(c: ThemeChoice) = when (c) { ThemeChoice.LIGHT -> "Light"; ThemeChoice.DARK -> "Dark"; ThemeChoice.NIGHT -> "Dark at night" }
    override val themeNightNote = "Dark from 6 PM to 6 AM, light during the day."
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
    override val backScreen = "Back screen"
    override val backScreenInfo = "Log feedings, diapers, sleep and prepared milk on the screen next to the cameras. It stays there while the phone is locked. If it disappears, for example after a restart, open BoSip to bring it back."
    override val backScreenSwitch = "Show on back screen"
    override val backScreenFailed = "The phone did not allow BoSip on the back screen."
    override val rearLastFeed = "Last feeding"; override fun rearAgo(d: String) = "$d ago"; override val rearNoFeed = "None yet"
    override val rearFeed = "Feeding"; override val rearPrep = "Bottle"; override fun rearLeft(d: String) = "$d left"
    override val rearExpired = "Expired"; override val rearNoPrep = "None made"
    override val rearAsleep = "Asleep"; override val rearAwake = "Awake"; override val rearNoSleep = "Not logged"
    override fun rearDiaperCount(pee: Int, poop: Int) = "$pee pee · $poop poop"
    override fun rearToday(ml: Int, feeds: Int) = "Today $ml ml · $feeds feeding" + if (feeds == 1) "" else "s"
    override fun rearFlipped(asleep: Boolean, t: String) = (if (asleep) "Asleep" else "Awake") + " $t · tap again to undo"
    override fun rearFeedNote(t: String, lastMl: Int?) = "Logs at $t" + (lastMl?.let { " · last $it ml" } ?: "")
    override val rearOneTap = "One tap to log"
    override fun rearMadeAt(made: String, until: String) = "Made $made · use by $until"
    override val rearTouched = "Drinking"; override val rearTouchHint = "Tick once baby has started drinking"
    override fun rearTouchedNote(t: String) = "Started $t · good 1h after making"
    override fun rearSavedAt(t: String) = "Saved at $t"; override val undo = "Undo"; override val done = "Done"
    override val rearGoesHome = "Goes back in 5 seconds"
    override val rearBack = "Back"; override val rearLess = "10 ml less"; override val rearMore = "10 ml more"
    override val rearSwap = "Swap the horse and the baby"
}

object Vi : Strings {
    override val locale = Lang.VI.locale
    override val tabDay = "Ngày"; override val tabProgress = "Biểu đồ"; override val tabSettings = "Cài đặt"
    override val starting = "Đang khởi động…"
    override val progressTagline = "Mỗi ngày lớn thêm một chút"
    override val settingsTagline = "Tùy chỉnh theo ý bạn"
    override val today = "Hôm nay"; override val backToToday = "Về hôm nay"
    override val previousDay = "Ngày trước"; override val nextDay = "Ngày sau"
    override val milkToday = "Sữa hôm nay"; override val milkThisDay = "Sữa ngày này"
    override fun bottles(n: Int) = "$n cữ bình"
    override fun breastfeeds(n: Int) = "$n lần ti mẹ"
    override val diapers = "Bỉm"; override val pee = "Tè"; override val poop = "Ị"; override val both = "Cả hai"
    override fun diaperType(t: DiaperType) = when (t) { DiaperType.PEE -> "Tè"; DiaperType.POOP -> "Ị"; DiaperType.BOTH -> "Tè + ị" }
    override val sleep = "Ngủ"
    override val noSleepYet = "Chưa ghi giấc ngủ nào."
    override val log = "Nhật ký"; override val nothingLogged = "Chưa có gì. Bấm \"Thêm cữ ăn\" để ghi sữa."
    override val addFeeding = "Thêm cữ ăn"
    override fun mlMilk(ml: Int, approx: Boolean) = (if (approx) "khoảng " else "") + "$ml ml sữa"
    override val approxLabel = "Khoảng (không chính xác)"; override val overPeriod = "Trong một khoảng thời gian"; override val until = "Đến"
    override val prep = "Pha sữa"; override val preparedNow = "Vừa pha"
    override val editPrep = "Sửa giờ pha sữa"; override val prepEntry = "Pha sữa"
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
    override val syncing = "Đang đồng bộ với Google Sheet..."
    override fun notSynced(err: String) = "Chưa đồng bộ: $err"
    override fun syncedAt(t: String) = "Đã đồng bộ lúc $t"
    override val notSyncedYet = "Chưa đồng bộ"; override val syncButton = "Đồng bộ"
    override val editFeeding = "Sửa cữ ăn"; override val bottle = "Bình"; override val breast = "Ti mẹ"
    override val left = "Trái"; override val right = "Phải"; override val pickSide = "Chọn bên trái và/hoặc phải"
    override val addPreset = "Mức khác"; override val newPreset = "Mức mới (ml)"; override val add = "Thêm"; override val removePreset = "Xóa mức"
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
    override val avg = "TB"
    override val milkByMonth = "Sữa trung bình mỗi ngày theo tháng (ml)"
    override val diapersByMonth = "Bỉm trung bình mỗi ngày theo tháng"
    override fun monthNote(month: String, value: String, days: Int) = "Tháng $month: $value mỗi ngày ($days ngày có ghi)"
    override val noMonthData = "Chưa có dữ liệu trong khoảng này."
    override val settings = "Cài đặt"; override val language = "Ngôn ngữ"
    override val theme = "Giao diện"
    override fun themeName(c: ThemeChoice) = when (c) { ThemeChoice.LIGHT -> "Sáng"; ThemeChoice.DARK -> "Tối"; ThemeChoice.NIGHT -> "Tối vào ban đêm" }
    override val themeNightNote = "Tối từ 18 giờ đến 6 giờ sáng, ban ngày thì sáng."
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
    override val backScreen = "Màn hình sau"
    override val backScreenInfo = "Ghi cữ ăn, bỉm, giấc ngủ và pha sữa ngay trên màn hình cạnh camera. Màn hình này vẫn ở đó khi khóa máy. Nếu bị mất, ví dụ sau khi khởi động lại, hãy mở BoSip để hiện lại."
    override val backScreenSwitch = "Hiện trên màn hình sau"
    override val backScreenFailed = "Máy không cho BoSip hiện trên màn hình sau."
    override val rearLastFeed = "Cữ gần nhất"; override fun rearAgo(d: String) = "$d trước"; override val rearNoFeed = "Chưa có"
    override val rearFeed = "Cữ ăn"; override val rearPrep = "Pha sữa"; override fun rearLeft(d: String) = "còn $d"
    override val rearExpired = "Hết hạn"; override val rearNoPrep = "Chưa pha"
    override val rearAsleep = "Đang ngủ"; override val rearAwake = "Đã dậy"; override val rearNoSleep = "Chưa ghi"
    override fun rearDiaperCount(pee: Int, poop: Int) = "$pee tè · $poop ị"
    override fun rearToday(ml: Int, feeds: Int) = "Hôm nay $ml ml · $feeds cữ"
    override fun rearFlipped(asleep: Boolean, t: String) = (if (asleep) "Bé ngủ" else "Bé dậy") + " $t · chạm lại để hủy"
    override fun rearFeedNote(t: String, lastMl: Int?) = "Ghi lúc $t" + (lastMl?.let { " · cữ trước $it ml" } ?: "")
    override val rearOneTap = "Chạm một lần để ghi"
    override fun rearMadeAt(made: String, until: String) = "Pha $made · dùng đến $until"
    override val rearTouched = "Bé uống dở"; override val rearTouchHint = "Bật “Bé uống dở” khi bé đã bú"
    override fun rearTouchedNote(t: String) = "Uống dở lúc $t · dùng 1h từ lúc pha"
    override fun rearSavedAt(t: String) = "Đã lưu lúc $t"; override val undo = "Hoàn tác"; override val done = "Xong"
    override val rearGoesHome = "Tự về màn chính sau 5 giây"
    override val rearBack = "Về màn chính"; override val rearLess = "Bớt 10 ml"; override val rearMore = "Thêm 10 ml"
    override val rearSwap = "Đổi hình ngựa và em bé"
}

fun stringsFor(lang: Lang): Strings = if (lang == Lang.VI) Vi else En

val LocalStrings = staticCompositionLocalOf<Strings> { En }
