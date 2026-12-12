package com.babytracker.milk.ui

import androidx.compose.foundation.background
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
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.babytracker.milk.data.Diaper
import com.babytracker.milk.data.DiaperType
import com.babytracker.milk.data.Feeding
import com.babytracker.milk.data.Sleep
import com.babytracker.milk.data.toLocalDate
import com.babytracker.milk.data.MilkPrep
import androidx.compose.material.icons.filled.Blender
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
private data class DiaperEntry(val d: Diaper) : Entry { override val timestamp get() = d.timestamp; override val key get() = "d${d.id}" }
private data class SleepEntry(val s: Sleep) : Entry { override val timestamp get() = s.start; override val key get() = "s${s.id}" }
private data class PrepEntry(val p: MilkPrep) : Entry { override val timestamp get() = p.timestamp; override val key get() = "p${p.id}" }

fun formatTime(ts: Long): String =
    Instant.ofEpochMilli(ts).atZone(ZoneId.systemDefault()).format(timeFmt)

val SleepColor = Color(0xFF7E57C2)

@Composable
fun DayScreen(vm: TrackerViewModel, modifier: Modifier = Modifier) {
    val t = LocalStrings.current
    val day by vm.day.collectAsStateWithLifecycle()
    val sync by vm.sync.collectAsStateWithLifecycle()
    val ongoing by vm.ongoingSleep.collectAsStateWithLifecycle()
    val lastSleep by vm.lastSleep.collectAsStateWithLifecycle()
    val prepStatus by vm.prepStatus.collectAsStateWithLifecycle()
    val isToday = day.date == LocalDate.now()
    val zone = ZoneId.systemDefault()
    val dayFmt = remember(t) { DateTimeFormatter.ofPattern("EEE, d MMM yyyy", t.locale) }

    var editFeeding by remember { mutableStateOf<Feeding?>(null) }
    var editDiaper by remember { mutableStateOf<Diaper?>(null) }
    var editSleep by remember { mutableStateOf<Sleep?>(null) }
    var editPrep by remember { mutableStateOf<MilkPrep?>(null) }

    fun defaultTimestamp(): Long = defaultTimeFor(day.date)

    val entries: List<Entry> = remember(day) {
        (day.feedings.map { FeedEntry(it) } + day.diapers.map { DiaperEntry(it) } + day.sleeps.map { SleepEntry(it) } +
            day.preps.map { PrepEntry(it) })
            .sortedByDescending { it.timestamp }
    }

    Box(modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp, 16.dp, 16.dp, 96.dp),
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
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(20.dp).fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(if (isToday) t.milkToday else t.milkThisDay, style = MaterialTheme.typography.labelLarge)
                        Text((if (day.anyApprox) "~" else "") + "${day.totalMl} ml", style = MaterialTheme.typography.displayMedium,
                            fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                        Text(t.bottles(day.bottles) + if (day.breastfeeds > 0) ", " + t.breastfeeds(day.breastfeeds) else "",
                            style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
            item {
                // Prepared bottle: when it was made and until when it can be used.
                var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
                LaunchedEffect(Unit) { while (true) { delay(30_000); now = System.currentTimeMillis() } }
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp)) {
                        Text(t.prep, style = MaterialTheme.typography.labelLarge)
                        val ps = prepStatus?.takeIf { now - it.expiresAt < 6 * 60 * 60_000L }
                        if (ps == null) {
                            Text(t.noPrep, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(vertical = 6.dp))
                        } else {
                            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 6.dp)) {
                                Icon(Icons.Filled.Blender, null, tint = MaterialTheme.colorScheme.primary)
                                Spacer(Modifier.width(8.dp))
                                Text(t.prepAt(formatTime(ps.prep.timestamp)), style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold)
                            }
                            ps.firstFeed?.let { Text(t.touchedAt(formatTime(it)), style = MaterialTheme.typography.bodyMedium) }
                            if (now < ps.expiresAt) {
                                Text(t.goodUntil(formatTime(ps.expiresAt), durationText(((ps.expiresAt - now) / 60_000).toInt() + 1)),
                                    color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                            } else {
                                Text(t.expiredAt(formatTime(ps.expiresAt)), color = MaterialTheme.colorScheme.error,
                                    fontWeight = FontWeight.Bold)
                            }
                        }
                        Text(t.prepRule, style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (isToday) Button(onClick = vm::preparedNow, modifier = Modifier.weight(1f)) { Text(t.preparedNow) }
                            OutlinedButton(onClick = { editPrep = MilkPrep(timestamp = defaultTimestamp()) },
                                modifier = Modifier.weight(1f)) { Text(t.addPrep) }
                        }
                    }
                }
            }
            item {
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp)) {
                        Text(t.sleep, style = MaterialTheme.typography.labelLarge)
                        var sleepNow by remember { mutableStateOf(System.currentTimeMillis()) }
                        LaunchedEffect(Unit) { while (true) { delay(30_000); sleepNow = System.currentTimeMillis() } }
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 8.dp)) {
                            Icon(Icons.Filled.Bedtime, null, tint = SleepColor)
                            Spacer(Modifier.width(8.dp))
                            val last = lastSleep
                            Text(
                                if (last == null) t.noSleepYet
                                else t.lastSleep(
                                    if (last.start.toLocalDate(zone) == LocalDate.now()) formatTime(last.start)
                                    else "${formatTime(last.start)} ${last.start.toLocalDate(zone).format(DateTimeFormatter.ofPattern("d/M"))}",
                                    durationText(((sleepNow - last.start).coerceAtLeast(0) / 60_000).toInt()),
                                ),
                                style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold,
                            )
                        }
                        val mins = day.sleepMinutes(zone)
                        if (mins > 0) Text(t.sleepTotal(mins), style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                        ongoing?.let { Text(t.sleepingSince(formatTime(it.start)), color = SleepColor,
                            style = MaterialTheme.typography.bodyMedium) }
                        Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (ongoing != null) {
                                Button(onClick = vm::wokeUpNow, modifier = Modifier.weight(1f)) { Text(t.wokeUp) }
                            } else {
                                Button(onClick = vm::markSleepNow, modifier = Modifier.weight(1f)) { Text(t.markSleep) }
                            }
                            OutlinedButton(onClick = {
                                val start = defaultTimestamp()
                                editSleep = Sleep(start = start, end = start + 60 * 60_000)
                            }, modifier = Modifier.weight(1f)) { Text(t.addSleep) }
                        }
                    }
                }
            }
            item {
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp)) {
                        Text(t.diapers, style = MaterialTheme.typography.labelLarge)
                        Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
                            Counter(t.pee, day.pee, PeeColor)
                            Counter(t.poop, day.poop, PoopColor)
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            DiaperType.entries.forEach { type ->
                                OutlinedButton(
                                    onClick = { editDiaper = Diaper(timestamp = defaultTimestamp(), type = type) },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(4.dp),
                                ) { Text("+ " + if (type == DiaperType.BOTH) t.both else t.diaperType(type)) }
                            }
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
            items(entries, key = { it.key }) { e ->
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
                        title = t.sleepEntry(formatTime(e.s.start), e.s.end?.let { formatTime(it) },
                            e.s.end?.let { durationText(((it - e.s.start) / 60_000).toInt()) }),
                        icon = { Icon(Icons.Filled.Bedtime, null, tint = SleepColor) },
                        onClick = { editSleep = e.s },
                    )
                }
                HorizontalDivider()
            }
        }
        ExtendedFloatingActionButton(
            onClick = { editFeeding = Feeding(timestamp = defaultTimestamp(), amountMl = 0) },
            icon = { Icon(Icons.Filled.Add, null) },
            text = { Text(t.addFeeding) },
            modifier = Modifier.align(Alignment.BottomEnd).padding(16.dp),
        )
    }

    editFeeding?.let { f ->
        FeedingDialog(
            initial = f,
            onDismiss = { editFeeding = null },
            onSave = { vm.saveFeeding(it); editFeeding = null },
            onDelete = if (f.id != 0L) ({ vm.deleteFeeding(f); editFeeding = null }) else null,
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
            onDelete = if (p.id != 0L) ({ vm.deletePrep(p); editPrep = null }) else null,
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

@Composable
private fun Counter(label: String, value: Int, color: Color) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(10.dp).clip(CircleShape).background(color))
            Spacer(Modifier.width(6.dp))
            Text(label, style = MaterialTheme.typography.bodyLarge)
        }
        Text("$value", style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun EntryRow(time: String, title: String, icon: @Composable () -> Unit, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(time, style = MaterialTheme.typography.titleMedium, modifier = Modifier.width(if (time.length > 5) 110.dp else 64.dp))
        icon()
        Spacer(Modifier.width(12.dp))
        Text(title, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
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
