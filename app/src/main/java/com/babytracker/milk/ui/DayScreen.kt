package com.babytracker.milk.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material.icons.filled.LocalDrink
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
import androidx.compose.foundation.background
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.babytracker.milk.data.Diaper
import com.babytracker.milk.data.DiaperType
import com.babytracker.milk.data.Feeding
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private val timeFmt = DateTimeFormatter.ofPattern("HH:mm")
private val dayFmt = DateTimeFormatter.ofPattern("EEE, d MMM yyyy")

/** A row in the day's timeline: either a feeding or a diaper. */
private sealed interface Entry { val timestamp: Long }
private data class FeedEntry(val f: Feeding) : Entry { override val timestamp get() = f.timestamp }
private data class DiaperEntry(val d: Diaper) : Entry { override val timestamp get() = d.timestamp }

fun formatTime(ts: Long): String =
    Instant.ofEpochMilli(ts).atZone(ZoneId.systemDefault()).format(timeFmt)

fun DiaperType.label() = when (this) {
    DiaperType.PEE -> "Pee"
    DiaperType.POOP -> "Poop"
    DiaperType.BOTH -> "Pee + poop"
}

@Composable
fun DayScreen(vm: TrackerViewModel, modifier: Modifier = Modifier) {
    val day by vm.day.collectAsStateWithLifecycle()
    val sync by vm.sync.collectAsStateWithLifecycle()
    val isToday = day.date == LocalDate.now()

    // null = closed; Feeding with id 0 = new
    var editFeeding by remember { mutableStateOf<Feeding?>(null) }
    var editDiaper by remember { mutableStateOf<Diaper?>(null) }

    fun defaultTimestamp(): Long = defaultTimeFor(day.date)

    val entries: List<Entry> = remember(day) {
        (day.feedings.map { FeedEntry(it) } + day.diapers.map { DiaperEntry(it) })
            .sortedByDescending { it.timestamp }
    }

    Box(modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp, 16.dp, 16.dp, 96.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = vm::previousDay) {
                        Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, "Previous day")
                    }
                    Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(if (isToday) "Today" else day.date.format(dayFmt),
                            style = MaterialTheme.typography.titleMedium)
                        if (!isToday) TextButton(onClick = vm::goToToday) { Text("Back to today") }
                    }
                    IconButton(onClick = vm::nextDay, enabled = !isToday) {
                        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, "Next day")
                    }
                }
                SyncLine(sync, onSync = vm::syncNow)
            }
            item {
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(if (isToday) "Milk today" else "Milk this day",
                            style = MaterialTheme.typography.labelLarge)
                        Text("${day.totalMl} ml", style = MaterialTheme.typography.displayMedium,
                            fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                        Text(
                            "${day.bottles} bottle" + (if (day.bottles == 1) "" else "s") +
                                if (day.breastfeeds > 0) ", ${day.breastfeeds} breastfeed" + (if (day.breastfeeds == 1) "" else "s") else "",
                            style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
            item {
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp)) {
                        Text("Diapers", style = MaterialTheme.typography.labelLarge)
                        Row(Modifier.fillMaxWidth().padding(vertical = 8.dp),
                            horizontalArrangement = Arrangement.SpaceEvenly) {
                            Counter("Pee", day.pee, PeeColor)
                            Counter("Poop", day.poop, PoopColor)
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            DiaperType.entries.forEach { t ->
                                OutlinedButton(
                                    onClick = { editDiaper = Diaper(timestamp = defaultTimestamp(), type = t) },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = androidx.compose.foundation.layout.PaddingValues(4.dp),
                                ) { Text("+ " + if (t == DiaperType.BOTH) "Both" else t.label()) }
                            }
                        }
                    }
                }
            }
            item {
                Text("Log", style = MaterialTheme.typography.titleSmall,
                    modifier = Modifier.padding(top = 4.dp))
            }
            if (entries.isEmpty()) {
                item {
                    Text("Nothing logged yet. Tap \"Add feeding\" to log milk.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            items(entries, key = { e -> if (e is FeedEntry) "f${e.f.id}" else "d${(e as DiaperEntry).d.id}" }) { e ->
                when (e) {
                    is FeedEntry -> EntryRow(
                        time = formatTime(e.timestamp),
                        title = if (e.f.breast) "Breastfeed (ti mẹ)" else "${e.f.amountMl} ml milk",
                        dot = MaterialTheme.colorScheme.primary,
                        icon = { Icon(Icons.Filled.LocalDrink, null, tint = MaterialTheme.colorScheme.primary) },
                        onClick = { editFeeding = e.f },
                    )
                    is DiaperEntry -> EntryRow(
                        time = formatTime(e.timestamp),
                        title = "Diaper: ${e.d.type.label()}",
                        dot = if (e.d.type == DiaperType.PEE) PeeColor else PoopColor,
                        icon = { Icon(Icons.Filled.BabyChangingStation, null,
                            tint = if (e.d.type == DiaperType.PEE) PeeColor else PoopColor) },
                        onClick = { editDiaper = e.d },
                    )
                }
                HorizontalDivider()
            }
        }
        ExtendedFloatingActionButton(
            onClick = { editFeeding = Feeding(timestamp = defaultTimestamp(), amountMl = 0) },
            icon = { Icon(Icons.Filled.Add, null) },
            text = { Text("Add feeding") },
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
private fun EntryRow(time: String, title: String, dot: Color, icon: @Composable () -> Unit, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(time, style = MaterialTheme.typography.titleMedium, modifier = Modifier.width(64.dp))
        icon()
        Spacer(Modifier.width(12.dp))
        Text(title, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
    }
}

@Composable
private fun SyncLine(sync: SyncState, onSync: () -> Unit) {
    if (!sync.configured) return
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center) {
        val text = when {
            sync.running -> "Syncing with Google Sheet..."
            sync.error != null -> "Not synced: ${sync.error}"
            sync.lastSync > 0 -> "Synced at ${formatTime(sync.lastSync)}"
            else -> "Not synced yet"
        }
        Text(text, style = MaterialTheme.typography.bodySmall,
            color = if (sync.error != null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.weight(1f, fill = false))
        if (!sync.running) TextButton(onClick = onSync) { Text("Sync") }
    }
}
