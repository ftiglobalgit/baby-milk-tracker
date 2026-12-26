package com.babytracker.milk.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.Image
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.zIndex
import com.babytracker.milk.R
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.filled.Grain
import androidx.compose.material.icons.filled.WaterDrop
import androidx.compose.material.icons.outlined.WbSunny
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material.icons.filled.ChildCare
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.BabyChangingStation
import androidx.compose.material.icons.filled.Bedtime
import androidx.compose.material.icons.filled.LocalDrink
import androidx.compose.material.icons.filled.PregnantWoman
import androidx.compose.material3.Card
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.navigationBars
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.babytracker.milk.data.Diaper
import com.babytracker.milk.data.DiaperType
import com.babytracker.milk.data.Feeding
import com.babytracker.milk.data.Sleep
import com.babytracker.milk.data.SolidBase
import com.babytracker.milk.data.SolidFat
import com.babytracker.milk.data.SolidMeal
import com.babytracker.milk.data.startOfDay
import com.babytracker.milk.data.toLocalDate
import com.babytracker.milk.data.MilkPrep
import androidx.compose.material.icons.filled.Blender
import androidx.compose.material.icons.filled.RiceBowl
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableLongStateOf
import kotlinx.coroutines.delay
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private val timeFmt = DateTimeFormatter.ofPattern("HH:mm")

/** A row in the day's timeline. */
private sealed interface Entry { val timestamp: Long; val key: String }
private data class FeedEntry(val f: Feeding) : Entry { override val timestamp get() = f.timestamp; override val key get() = "f${f.id}" }
private data class SolidEntry(val m: SolidMeal) : Entry { override val timestamp get() = m.timestamp; override val key get() = "m${m.id}" }
private data class DiaperEntry(val d: Diaper) : Entry { override val timestamp get() = d.timestamp; override val key get() = "d${d.id}" }
private data class SleepEntry(val s: Sleep) : Entry { override val timestamp get() = s.start; override val key get() = "s${s.id}" }
/** Waking up is its own log line, so deleting it puts the baby back to sleep. */
private data class WakeEntry(val s: Sleep) : Entry { override val timestamp get() = s.end ?: s.start; override val key get() = "w${s.id}" }
private data class PrepEntry(val p: MilkPrep) : Entry { override val timestamp get() = p.timestamp; override val key get() = "p${p.id}" }

fun formatTime(ts: Long): String =
    Instant.ofEpochMilli(ts).atZone(ZoneId.systemDefault()).format(timeFmt)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DayScreen(
    vm: TrackerViewModel,
    modifier: Modifier = Modifier,
    bottomInset: Dp = 0.dp,
    /** How much of the bottom bar is on screen: 1 = shown, 0 = slid away. */
    barShown: () -> Float = { 1f },
) {
    val t = LocalStrings.current
    val day by vm.day.collectAsStateWithLifecycle()
    val sync by vm.sync.collectAsStateWithLifecycle()
    val ongoing by vm.ongoingSleep.collectAsStateWithLifecycle()
    val lastSleep by vm.lastSleep.collectAsStateWithLifecycle()
    val prepStatus by vm.prepStatus.collectAsStateWithLifecycle()
    val customAmounts by vm.customAmounts.collectAsStateWithLifecycle()
    val tipSource by vm.tipSource.collectAsStateWithLifecycle()
    val buttonSpot by vm.addButtonSpot.collectAsStateWithLifecycle()
    val isToday = day.date == LocalDate.now()
    val zone = ZoneId.systemDefault()
    val dayFmt = remember(t) { DateTimeFormatter.ofPattern("EEE, d MMM yyyy", t.locale) }

    var editFeeding by remember { mutableStateOf<Feeding?>(null) }
    var editSolid by remember { mutableStateOf<SolidMeal?>(null) }
    var editDiaper by remember { mutableStateOf<Diaper?>(null) }
    var editSleep by remember { mutableStateOf<Sleep?>(null) }
    var editWake by remember { mutableStateOf<Sleep?>(null) }
    var editPrep by remember { mutableStateOf<MilkPrep?>(null) }

    fun defaultTimestamp(): Long = defaultTimeFor(day.date)

    val entries: List<Entry> = remember(day) {
        val from = startOfDay(day.date, zone); val to = startOfDay(day.date.plusDays(1), zone)
        (day.feedings.map { FeedEntry(it) } + day.diapers.map { DiaperEntry(it) } +
            day.sleeps.filter { it.end != null && it.end in from until to }.map { WakeEntry(it) } + // before its sleep when equal
            day.sleeps.filter { it.start in from until to }.map { SleepEntry(it) } +
            day.preps.map { PrepEntry(it) } + day.solids.map { SolidEntry(it) })
            .sortedByDescending { it.timestamp }
    }

    var screenSize by remember { mutableStateOf(IntSize.Zero) }
    val density = LocalDensity.current
    val navInset = WindowInsets.navigationBars.getBottom(density).toFloat()

    // Pull down to sync with the Google Sheet.
    PullToRefreshBox(
        // Keep pull-to-refresh gesture, but hide the Material refresh spinner.
        // SyncLine already displays the textual syncing status at the top.
        isRefreshing = false,
        onRefresh = vm::syncNow,
        modifier = modifier.fillMaxSize().onSizeChanged { screenSize = it },
    ) {
        LazyColumn(
            Modifier.fillMaxSize().slideOnChange(day.date.toEpochDay()),
            // Room at the end for the Add feeding button, which sits there unless it was moved.
            contentPadding = PaddingValues(16.dp, 16.dp, 16.dp, 60.dp + bottomInset),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = vm::previousDay) {
                        Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, t.previousDay)
                    }
                    Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(if (isToday) t.today else day.date.format(dayFmt), style = MaterialTheme.typography.titleMedium)
                        if (!isToday) TextButton(onClick = vm::goToToday) { Text(t.backToToday) }
                    }
                    IconButton(onClick = vm::nextDay, enabled = !isToday) {
                        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, t.nextDay)
                    }
                }
                SyncLine(sync, onSync = vm::syncNow)
            }
            item {
                Card(Modifier.fillMaxWidth(), shape = RoundedCornerShape(24.dp)) { Box {
                    // Baby with a bottle on the left of the total, happy horse on the right.
                    Image(painterResource(R.drawable.baby_bottle), null,
                        Modifier.align(Alignment.CenterStart).padding(start = 24.dp).width(51.dp).hopOnChange(day.totalMl, day.date))
                    Image(painterResource(R.drawable.horse_running), null,
                        Modifier.align(Alignment.CenterEnd).padding(end = 10.dp).width(80.dp).hopOnChange(day.totalMl, day.date))
                    Column(Modifier.padding(20.dp).fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(if (isToday) t.milkToday else t.milkThisDay, style = MaterialTheme.typography.labelLarge)
                        Text((if (day.anyApprox) "~" else "") + "${day.totalMl} ml", style = MaterialTheme.typography.displayMedium,
                            fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.popOnChange(day.totalMl, day.date))
                        Text(t.bottles(day.bottles) + if (day.breastfeeds > 0) ", " + t.breastfeeds(day.breastfeeds) else "",
                            style = MaterialTheme.typography.bodyMedium)
                    }
                } }
            }
            item {
                TileCard(Icons.Filled.RiceBowl, ChaoColor, t.solid, trailing = {
                    TextButton(onClick = { editSolid = SolidMeal(timestamp = defaultTimestamp()) }) { Text(t.addSolid) }
                }) { SolidTotals(day.solids, day.date) }
            }
            item {
                // Prepared bottle: when it was made and until when it can be used.
                var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
                LaunchedEffect(Unit) { while (true) { delay(30_000); now = System.currentTimeMillis() } }
                val ps = prepStatus?.takeIf { now - it.expiresAt < 6 * 60 * 60_000L }
                TileCard(Icons.Filled.Blender, PrepColor, t.prep) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            if (ps == null) {
                                Text(t.noPrep, style = MaterialTheme.typography.bodyLarge,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                            } else {
                                Text(formatTime(ps.prep.timestamp), style = MaterialTheme.typography.headlineMedium,
                                    fontWeight = FontWeight.SemiBold)
                                val ok = now < ps.expiresAt
                                Text(
                                    if (ok) t.goodUntil(formatTime(ps.expiresAt), durationText(((ps.expiresAt - now) / 60_000).toInt() + 1))
                                    else t.expiredAt(formatTime(ps.expiresAt)),
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = if (ok) PrepColor else MaterialTheme.colorScheme.error,
                                )
                            }
                        }
                        if (isToday) ActionButton(Icons.Filled.Add, t.preparedNow, PrepColor, vm::preparedNow)
                    }
                    if (ps != null) {
                        val total = (ps.expiresAt - ps.prep.timestamp).coerceAtLeast(1)
                        val left by animateFloatAsState(((ps.expiresAt - now).toFloat() / total).coerceIn(0f, 1f), tween(400), label = "prep")
                        LinearProgressIndicator(
                            progress = { left },
                            modifier = Modifier.fillMaxWidth().padding(top = 12.dp).height(6.dp).clip(CircleShape),
                            color = if (left > 0f) PrepColor else MaterialTheme.colorScheme.error,
                            trackColor = MaterialTheme.colorScheme.surfaceVariant,
                            drawStopIndicator = {},
                            gapSize = 0.dp,
                        )
                        // Tick once the baby has had the bottle in their mouth: 1h left from then.
                        Row(
                            Modifier.fillMaxWidth().padding(top = 6.dp).clip(RoundedCornerShape(12.dp))
                                .clickable { vm.setTouched(ps.prep, ps.prep.touchedAt == null) },
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Checkbox(checked = ps.prep.touchedAt != null, onCheckedChange = { vm.setTouched(ps.prep, it) },
                                colors = CheckboxDefaults.colors(checkedColor = PrepColor))
                            Text(ps.prep.touchedAt?.let { t.touchedAt(formatTime(it)) } ?: t.touchedBox,
                                style = MaterialTheme.typography.bodyMedium)
                        }
                    } else {
                        Text(t.prepRule, style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 6.dp))
                    }
                }
            }
            item {
                var sleepNow by remember { mutableLongStateOf(System.currentTimeMillis()) }
                LaunchedEffect(Unit) { while (true) { delay(30_000); sleepNow = System.currentTimeMillis() } }
                // Toggle: asleep (an unfinished sleep exists) or awake (since the last sleep ended).
                val last = lastSleep
                val asleep = last?.takeIf { it.end == null }
                val since = asleep?.start ?: last?.let { it.end ?: it.start }
                TileCard(
                    if (asleep != null) Icons.Filled.Bedtime else Icons.Filled.ChildCare,
                    if (asleep != null) SleepColor else AwakeColor,
                    if (asleep != null || last == null) t.sleep else t.awake,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            if (since == null) {
                                Text(t.noSleepYet, style = MaterialTheme.typography.bodyLarge,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                            } else {
                                val sinceDay = since.toLocalDate(zone)
                                Text(formatTime(since) + if (sinceDay == LocalDate.now()) "" else " · " +
                                    sinceDay.format(DateTimeFormatter.ofPattern("d/M")),
                                    style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.SemiBold)
                                val ago = durationText(((sleepNow - since).coerceAtLeast(0) / 60_000).toInt())
                                Text(if (asleep != null) t.asleepAgo(ago) else t.awakeAgo(ago),
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        if (asleep != null) ActionButton(Icons.Outlined.WbSunny, t.wakeBtn, AwakeColor, vm::wokeUpNow)
                        else ActionButton(Icons.Filled.Bedtime, t.sleepBtn, SleepColor, vm::fellAsleepNow)
                    }
                }
            }
            item {
                TileCard(Icons.Filled.BabyChangingStation, PoopColor, t.diapers, trailing = {
                    TextButton(onClick = { editDiaper = Diaper(timestamp = defaultTimestamp(), type = DiaperType.BOTH) }) {
                        Text("+ " + t.both)
                    }
                }) {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        DiaperTile(t.pee, day.pee, day.date, PeeColor, Icons.Filled.WaterDrop, Modifier.weight(1f)) {
                            editDiaper = Diaper(timestamp = defaultTimestamp(), type = DiaperType.PEE)
                        }
                        DiaperTile(t.poop, day.poop, day.date, PoopColor, Icons.Filled.Grain, Modifier.weight(1f)) {
                            editDiaper = Diaper(timestamp = defaultTimestamp(), type = DiaperType.POOP)
                        }
                    }
                }
            }
            item {
                Text(t.log, style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 4.dp))
            }
            if (entries.isEmpty()) {
                item {
                    Text(t.nothingLogged, style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            items(entries, key = { it.key }) { e -> Column(Modifier.animateItem()) {
                when (e) {
                    is FeedEntry -> EntryRow(
                        time = (formatTime(e.timestamp) + (e.f.endTime?.let { "–" + formatTime(it) } ?: "")),
                        title = if (e.f.breast) t.breastfeed(e.f.side) else t.mlMilk(e.f.amountMl, e.f.approx),
                        icon = {
                            if (e.f.breast) Icon(Icons.Filled.PregnantWoman, null, tint = MaterialTheme.colorScheme.secondary)
                            else Icon(Icons.Filled.LocalDrink, null, tint = MaterialTheme.colorScheme.primary)
                        },
                        onClick = { editFeeding = e.f },
                    )
                    is SolidEntry -> EntryRow(
                        time = formatTime(e.timestamp),
                        title = "${t.solidBase(e.m.base)} ${e.m.amountMl} ml",
                        details = t.solidLines(e.m),
                        icon = { Icon(Icons.Filled.RiceBowl, null, tint = if (e.m.base == SolidBase.BOT) BotColor else ChaoColor) },
                        onClick = { editSolid = e.m },
                    )
                    is PrepEntry -> EntryRow(
                        time = formatTime(e.timestamp),
                        title = t.prepEntry,
                        icon = { Icon(Icons.Filled.Blender, null, tint = MaterialTheme.colorScheme.onSurfaceVariant) },
                        onClick = { editPrep = e.p },
                    )
                    is DiaperEntry -> EntryRow(
                        time = formatTime(e.timestamp),
                        title = t.diaperEntry(e.d.type),
                        icon = { Icon(Icons.Filled.BabyChangingStation, null,
                            tint = if (e.d.type == DiaperType.PEE) PeeColor else PoopColor) },
                        onClick = { editDiaper = e.d },
                    )
                    is SleepEntry -> EntryRow(
                        time = formatTime(e.timestamp),
                        title = t.fellAsleepEntry,
                        icon = { Icon(Icons.Filled.Bedtime, null, tint = SleepColor) },
                        onClick = { editSleep = e.s },
                    )
                    is WakeEntry -> EntryRow(
                        time = formatTime(e.timestamp),
                        title = t.wokeUpEntry(durationText((((e.s.end ?: e.s.start) - e.s.start) / 60_000).toInt())),
                        icon = { Icon(Icons.Filled.ChildCare, null, tint = AwakeColor) },
                        onClick = { editWake = e.s },
                    )
                }
                HorizontalDivider()
            } }
        }
        // The mascot peeks over the top of the Add feeding button, hooves on its edge.
        MovableButton(
            spot = buttonSpot,
            onPin = vm::pinAddButton,
            area = { button ->
                val bar = with(density) { bottomInset.toPx() } * barShown()
                ButtonArea(screenSize, button, margin = with(density) { 16.dp.toPx() },
                    bottomInset = navInset, lift = (bar - navInset).coerceAtLeast(0f))
            },
        ) { isHeld ->
            ExtendedFloatingActionButton(
                onClick = { if (!isHeld()) editFeeding = Feeding(timestamp = defaultTimestamp(), amountMl = 0) },
                icon = { Icon(Icons.Filled.Add, null) },
                text = { Text(t.addFeeding) },
                modifier = Modifier.padding(top = 44.dp),
            )
            Image(painterResource(R.drawable.horse_peeking), null,
                Modifier.align(Alignment.TopEnd).padding(end = 6.dp).width(76.dp).zIndex(1f))
        }
    }

    val feeding = editFeeding; val solid = editSolid
    if (feeding != null || solid != null) {
        fun close() { editFeeding = null; editSolid = null }
        val time = feeding?.timestamp ?: solid!!.timestamp
        FeedingDialog(
            initial = feeding ?: Feeding(timestamp = time, amountMl = 0),
            solid = solid ?: SolidMeal(timestamp = time).takeIf { feeding?.id == 0L },
            startWithSolid = solid != null,
            solidTips = { base, item -> vm.solidTips(tipSource, base, item) },
            onSaveSolid = { vm.saveSolid(it); close() },
            customAmounts = customAmounts,
            onAddAmount = vm::addCustomAmount,
            onRemoveAmount = vm::removeCustomAmount,
            onDismiss = ::close,
            onSave = { vm.saveFeeding(it); close() },
            onDelete = when {
                solid != null && solid.id != 0L -> ({ vm.deleteSolid(solid); close() })
                feeding != null && feeding.id != 0L -> ({ vm.deleteFeeding(feeding); close() })
                else -> null
            },
        )
    }
    editDiaper?.let { d ->
        DiaperDialog(
            initial = d,
            onDismiss = { editDiaper = null },
            onSave = { vm.saveDiaper(it); editDiaper = null },
            onDelete = if (d.id != 0L) ({ vm.deleteDiaper(d); editDiaper = null }) else null,
        )
    }
    editPrep?.let { p ->
        PrepDialog(
            initial = p,
            onDismiss = { editPrep = null },
            onSave = { vm.savePrep(it); editPrep = null },
            onDelete = { vm.deletePrep(p); editPrep = null },
        )
    }
    editWake?.let { s ->
        WakeDialog(
            initial = s,
            onDismiss = { editWake = null },
            onSave = { vm.saveSleep(it); editWake = null },
            onDelete = { vm.saveSleep(s.copy(end = null)); editWake = null },
        )
    }
    editSleep?.let { s ->
        SleepDialog(
            initial = s,
            onDismiss = { editSleep = null },
            onSave = { vm.saveSleep(it); editSleep = null },
            onDelete = if (s.id != 0L) ({ vm.deleteSleep(s); editSleep = null }) else null,
        )
    }
}

/** Now, if [date] is today; otherwise noon on that day (adjustable in the dialog). */
fun defaultTimeFor(date: LocalDate): Long {
    val zone = ZoneId.systemDefault()
    return if (date == LocalDate.now()) System.currentTimeMillis()
    else date.atTime(12, 0).atZone(zone).toInstant().toEpochMilli()
}

/** "150 ml cháo", then the number of meals, the grams, and whether oil or fat was used. */
@Composable
private fun SolidTotals(meals: List<SolidMeal>, date: LocalDate) {
    val t = LocalStrings.current
    if (meals.isEmpty()) {
        Text(t.noSolid, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        return
    }
    val total = SolidBase.entries.map { b -> b to meals.filter { it.base == b }.sumOf { it.amountMl } }.filter { it.second > 0 }
        .joinToString(" + ") { (b, ml) -> "$ml ml ${t.solidBase(b).lowercase()}" }
    val veg = meals.sumOf { it.vegG }; val meat = meals.sumOf { it.meatG }
    val parts = listOfNotNull(t.meals(meals.size), "${t.veg.lowercase()} $veg g".takeIf { veg > 0 }, "${t.meat.lowercase()} $meat g".takeIf { meat > 0 }) +
        SolidFat.entries.filter { f -> meals.any { it.fat == f } }.map { t.solidFat(it).lowercase() }
    Text(total, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.SemiBold,
        modifier = Modifier.popOnChange(total, date))
    Text(parts.joinToString(" · "), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

/** Card with a round tinted icon badge and a title, used for prep, sleep and diapers. */
@Composable
private fun TileCard(
    icon: ImageVector, tint: Color, title: String,
    trailing: (@Composable () -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    Card(Modifier.fillMaxWidth(), shape = RoundedCornerShape(24.dp)) {
        Column(Modifier.padding(start = 16.dp, end = 12.dp, top = 12.dp, bottom = 16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.height(48.dp)) {
                Box(Modifier.popOnChange(icon.name).size(36.dp).clip(CircleShape).background(tint.copy(alpha = 0.18f)), contentAlignment = Alignment.Center) {
                    Icon(icon, null, tint = tint, modifier = Modifier.size(20.dp))
                }
                Spacer(Modifier.width(12.dp))
                Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                trailing?.invoke()
            }
            Spacer(Modifier.height(8.dp))
            Column(Modifier.padding(end = 4.dp)) { content() }
        }
    }
}

/** Round tinted pill button with an icon and a short label. */
@Composable
private fun ActionButton(icon: ImageVector, label: String, tint: Color, onClick: () -> Unit) {
    val press = remember { MutableInteractionSource() }
    Surface(onClick = onClick, modifier = Modifier.pressShrink(press), shape = CircleShape,
        color = tint.copy(alpha = 0.18f), interactionSource = press) {
        Row(Modifier.padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null, tint = tint, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(6.dp))
            Text(label, style = MaterialTheme.typography.labelLarge, color = tint, fontWeight = FontWeight.SemiBold)
        }
    }
}

/** Tappable diaper counter: tap to log one. */
@Composable
private fun DiaperTile(label: String, value: Int, date: LocalDate, color: Color, icon: ImageVector, modifier: Modifier, onClick: () -> Unit) {
    val press = remember { MutableInteractionSource() }
    Surface(onClick = onClick, modifier = modifier.pressShrink(press), shape = RoundedCornerShape(20.dp),
        color = color.copy(alpha = 0.12f), interactionSource = press) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null, tint = color, modifier = Modifier.size(22.dp))
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(label, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("$value", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.popOnChange(value, date))
            }
            Icon(Icons.Filled.Add, null, tint = color)
        }
    }
}

@Composable
private fun EntryRow(time: String, title: String, icon: @Composable () -> Unit, details: List<String> = emptyList(), onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(time, style = MaterialTheme.typography.titleMedium, modifier = Modifier.width(if (time.length > 5) 110.dp else 64.dp))
        icon()
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge)
            details.forEach { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
    }
}

@Composable
private fun SyncLine(sync: SyncState, onSync: () -> Unit) {
    val t = LocalStrings.current
    if (!sync.configured) return
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center) {
        val text = when {
            sync.running -> t.syncing
            sync.error != null -> t.notSynced(sync.error)
            sync.lastSync > 0 -> t.syncedAt(formatTime(sync.lastSync))
            else -> t.notSyncedYet
        }
        Text(text, style = MaterialTheme.typography.bodySmall,
            color = if (sync.error != null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.weight(1f, fill = false))
        if (!sync.running) TextButton(onClick = onSync) { Text(t.syncButton) }
    }
}
