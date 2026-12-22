package com.babytracker.milk.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.InputChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.babytracker.milk.data.BreastSide
import com.babytracker.milk.data.Diaper
import com.babytracker.milk.data.DiaperType
import com.babytracker.milk.data.Feeding
import com.babytracker.milk.data.Sleep
import com.babytracker.milk.data.MilkPrep
import java.time.Instant
import java.time.ZoneId

private val quickAmounts = listOf(30, 60, 90, 120, 150, 180)

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun FeedingDialog(
    initial: Feeding,
    customAmounts: List<Int>,
    onAddAmount: (Int) -> Unit,
    onRemoveAmount: (Int) -> Unit,
    onDismiss: () -> Unit,
    onSave: (Feeding) -> Unit,
    onDelete: (() -> Unit)?,
) {
    val t = LocalStrings.current
    var amountText by remember { mutableStateOf(if (initial.amountMl > 0) initial.amountMl.toString() else "") }
    var timestamp by remember { mutableLongStateOf(initial.timestamp) }
    var breast by remember { mutableStateOf(initial.breast) }
    var approx by remember { mutableStateOf(initial.approx) }
    var hasEnd by remember { mutableStateOf(initial.endTime != null) }
    var end by remember { mutableLongStateOf(initial.endTime ?: (initial.timestamp + 30 * 60_000)) }
    var left by remember { mutableStateOf(initial.side == BreastSide.LEFT || initial.side == BreastSide.BOTH) }
    var right by remember { mutableStateOf(initial.side == BreastSide.RIGHT || initial.side == BreastSide.BOTH) }
    var addingPreset by remember { mutableStateOf(false) }
    var presetText by remember { mutableStateOf("") }
    val preset = presetText.toIntOrNull()?.takeIf { it in 1..2000 }
    val amount = amountText.toIntOrNull()
    // New breastfeeds need a side; old ones (imported without side) may stay without.
    val sideOk = left || right || (initial.id != 0L && initial.breast && initial.side == null)
    val valid = if (breast) sideOk else amount != null && amount in 1..2000

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial.id == 0L) t.addFeeding else t.editFeeding) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(selected = !breast, onClick = { breast = false }, label = { Text(t.bottle) })
                    FilterChip(selected = breast, onClick = { breast = true }, label = { Text(t.breast) })
                }
                if (breast) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(checked = left, onCheckedChange = { left = it })
                        Text(t.left)
                        Checkbox(checked = right, onCheckedChange = { right = it })
                        Text(t.right)
                    }
                    if (!sideOk) Text(t.pickSide, style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error)
                } else {
                    OutlinedTextField(
                        value = amountText,
                        onValueChange = { v -> amountText = v.filter { it.isDigit() }.take(4) },
                        label = { Text(t.amountMl) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        isError = amountText.isNotEmpty() && !valid,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        (quickAmounts + customAmounts).distinct().sorted().forEach { a ->
                            if (a in quickAmounts) {
                                AssistChip(onClick = { amountText = a.toString() }, label = { Text("$a") })
                            } else {
                                InputChip(selected = false, onClick = { amountText = a.toString() }, label = { Text("$a") },
                                    trailingIcon = {
                                        Icon(Icons.Filled.Close, "${t.removePreset} $a",
                                            Modifier.size(18.dp).clickable { onRemoveAmount(a) })
                                    })
                            }
                        }
                        AssistChip(onClick = { addingPreset = !addingPreset }, label = { Text(t.addPreset) },
                            leadingIcon = { Icon(Icons.Filled.Add, null, Modifier.size(18.dp)) })
                    }
                    if (addingPreset) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(
                                value = presetText,
                                onValueChange = { v -> presetText = v.filter { it.isDigit() }.take(4) },
                                label = { Text(t.newPreset) },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                isError = presetText.isNotEmpty() && preset == null,
                                modifier = Modifier.weight(1f),
                            )
                            TextButton(enabled = preset != null, onClick = {
                                preset?.let { ml ->
                                    if (ml !in quickAmounts) onAddAmount(ml)
                                    amountText = ml.toString()
                                }
                                presetText = ""; addingPreset = false
                            }) { Text(t.add) }
                        }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(checked = approx, onCheckedChange = { approx = it })
                        Text(t.approxLabel)
                    }
                }
                TimeField(if (!breast && hasEnd) t.time else t.feedTime, timestamp) { timestamp = it }
                if (!breast) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(checked = hasEnd, onCheckedChange = { hasEnd = it })
                        Text(t.overPeriod)
                    }
                    if (hasEnd) TimeField(t.until, end) { end = it }
                }
            }
        },
        confirmButton = {
            TextButton(enabled = valid, onClick = {
                val side = when { left && right -> BreastSide.BOTH; left -> BreastSide.LEFT; right -> BreastSide.RIGHT; else -> null }
                // End is a clock time; earlier than the start means just after midnight.
                val realEnd = if (!breast && hasEnd) {
                    val zone = ZoneId.systemDefault()
                    val s = Instant.ofEpochMilli(timestamp).atZone(zone)
                    val e = Instant.ofEpochMilli(end).atZone(zone)
                    var c = s.withHour(e.hour).withMinute(e.minute).withSecond(0).withNano(0)
                    if (c.isBefore(s)) c = c.plusDays(1)
                    c.toInstant().toEpochMilli()
                } else null
                onSave(initial.copy(timestamp = timestamp, breast = breast,
                    side = if (breast) side else null, amountMl = if (breast) 0 else amount!!,
                    approx = !breast && approx, endTime = realEnd))
            }) { Text(t.save) }
        },
        dismissButton = { DialogDismiss(onDelete, onDismiss) },
    )
}

@Composable
fun DiaperDialog(
    initial: Diaper,
    onDismiss: () -> Unit,
    onSave: (Diaper) -> Unit,
    onDelete: (() -> Unit)?,
) {
    val t = LocalStrings.current
    var type by remember { mutableStateOf(initial.type) }
    var timestamp by remember { mutableLongStateOf(initial.timestamp) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial.id == 0L) t.logDiaper else t.editDiaper) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    DiaperType.entries.forEach { d ->
                        FilterChip(selected = type == d, onClick = { type = d }, label = { Text(t.diaperType(d)) })
                    }
                }
                TimeField(t.time, timestamp) { timestamp = it }
            }
        },
        confirmButton = {
            TextButton(onClick = { onSave(initial.copy(timestamp = timestamp, type = type)) }) { Text(t.save) }
        },
        dismissButton = { DialogDismiss(onDelete, onDismiss) },
    )
}

@Composable
fun SleepDialog(
    initial: Sleep,
    onDismiss: () -> Unit,
    onSave: (Sleep) -> Unit,
    onDelete: (() -> Unit)?,
) {
    val t = LocalStrings.current
    var start by remember { mutableLongStateOf(initial.start) }
    var end by remember { mutableLongStateOf(initial.end ?: (initial.start + 60 * 60_000)) }
    var stillAsleep by remember { mutableStateOf(initial.id != 0L && initial.end == null) }
    // End time is picked as a clock time; if it is not after the start it means the next day.
    val realEnd = run {
        val zone = ZoneId.systemDefault()
        val s = Instant.ofEpochMilli(start).atZone(zone)
        val e = Instant.ofEpochMilli(end).atZone(zone)
        var candidate = s.withHour(e.hour).withMinute(e.minute).withSecond(0).withNano(0)
        if (candidate.isBefore(s)) candidate = candidate.plusDays(1)
        candidate.toInstant().toEpochMilli()
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial.id == 0L) t.logSleep else t.editSleep) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                TimeField(t.start, start) { start = it }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = stillAsleep, onCheckedChange = { stillAsleep = it })
                    Text(t.stillAsleep)
                }
                if (!stillAsleep) {
                    TimeField(t.end, end) { end = it }
                    Text(durationText(((realEnd - start) / 60_000).toInt()), style = MaterialTheme.typography.bodyMedium)
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { onSave(initial.copy(start = start, end = if (stillAsleep) null else realEnd)) }) { Text(t.save) }
        },
        dismissButton = { DialogDismiss(onDelete, onDismiss) },
    )
}

@Composable
fun PrepDialog(
    initial: MilkPrep,
    onDismiss: () -> Unit,
    onSave: (MilkPrep) -> Unit,
    onDelete: (() -> Unit)?,
) {
    val t = LocalStrings.current
    var timestamp by remember { mutableLongStateOf(initial.timestamp) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(t.editPrep) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                TimeField(t.time, timestamp) { timestamp = it }
                Text(t.prepRule, style = MaterialTheme.typography.bodySmall)
            }
        },
        confirmButton = { TextButton(onClick = { onSave(initial.copy(timestamp = timestamp)) }) { Text(t.save) } },
        dismissButton = { DialogDismiss(onDelete, onDismiss) },
    )
}

/** Edit or delete the wake-up of a sleep. Deleting it means the baby is still asleep. */
@Composable
fun WakeDialog(initial: Sleep, onDismiss: () -> Unit, onSave: (Sleep) -> Unit, onDelete: () -> Unit) {
    val t = LocalStrings.current
    var end by remember { mutableLongStateOf(initial.end ?: System.currentTimeMillis()) }
    val realEnd = run {
        val zone = ZoneId.systemDefault()
        val s = Instant.ofEpochMilli(initial.start).atZone(zone)
        val e = Instant.ofEpochMilli(end).atZone(zone)
        var c = s.withHour(e.hour).withMinute(e.minute).withSecond(0).withNano(0)
        if (c.isBefore(s)) c = c.plusDays(1)
        c.toInstant().toEpochMilli()
    }
    val now = System.currentTimeMillis()
    val validWakeTime = realEnd <= now
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(t.wokeAt) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                TimeField(t.wokeAt, end, maxTimestamp = now) { end = it }
                Text(t.fellAsleepEntry + " " + formatTime(initial.start) + " · " + durationText(((realEnd - initial.start) / 60_000).toInt()),
                    style = MaterialTheme.typography.bodyMedium)
                if (!validWakeTime) Text("Wake-up time cannot be in the future", color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall)
            }
        },
        confirmButton = { TextButton(enabled = validWakeTime, onClick = { onSave(initial.copy(end = realEnd)) }) { Text(t.save) } },
        dismissButton = { DialogDismiss(onDelete, onDismiss) },
    )
}

@Composable
private fun DialogDismiss(onDelete: (() -> Unit)?, onDismiss: () -> Unit) {
    val t = LocalStrings.current
    Row {
        if (onDelete != null) TextButton(onClick = onDelete) {
            Text(t.delete, color = MaterialTheme.colorScheme.error)
        }
        TextButton(onClick = onDismiss) { Text(t.cancel) }
    }
}

/** Shows a time and lets the parent change hour/minute (the date stays the same). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TimeField(label: String, timestamp: Long, maxTimestamp: Long? = null, onChange: (Long) -> Unit) {
    val t = LocalStrings.current
    var picking by remember { mutableStateOf(false) }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(label, style = MaterialTheme.typography.bodyLarge)
        OutlinedButton(onClick = { picking = true }) { Text(formatTime(timestamp)) }
    }
    if (picking) {
        val zone = ZoneId.systemDefault()
        val dt = Instant.ofEpochMilli(timestamp).atZone(zone)
        val state = rememberTimePickerState(initialHour = dt.hour, initialMinute = dt.minute, is24Hour = true)
        AlertDialog(
            onDismissRequest = { picking = false },
            text = { TimePicker(state = state) },
            confirmButton = {
                val selectedTime = dt.withHour(state.hour).withMinute(state.minute).withSecond(0).withNano(0).toInstant().toEpochMilli()
                TextButton(enabled = maxTimestamp == null || selectedTime <= maxTimestamp,
                    onClick = {
                        onChange(selectedTime)
                        picking = false
                    }) { Text(t.ok) }
            },
            dismissButton = { TextButton(onClick = { picking = false }) { Text(t.cancel) } },
        )
    }
}
