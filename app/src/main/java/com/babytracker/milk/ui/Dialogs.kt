package com.babytracker.milk.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.material3.Surface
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
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.babytracker.milk.data.BreastSide
import com.babytracker.milk.data.Diaper
import com.babytracker.milk.data.DiaperType
import com.babytracker.milk.data.Feeding
import com.babytracker.milk.data.Sleep
import com.babytracker.milk.data.MilkPrep
import com.babytracker.milk.data.SolidBase
import com.babytracker.milk.data.SolidFat
import com.babytracker.milk.data.SolidFood
import com.babytracker.milk.data.SolidItem
import com.babytracker.milk.data.SolidMeal
import com.babytracker.milk.data.SolidTip
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private val quickAmounts = listOf(30, 60, 90, 120, 150, 180)

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun FeedingDialog(
    initial: Feeding,
    /** Set when the dialog can log solid food: a new entry, or a meal that is being edited. */
    solid: SolidMeal?,
    startWithSolid: Boolean,
    solidTips: (SolidBase, SolidItem) -> List<SolidTip>,
    onSaveSolid: (SolidMeal) -> Unit,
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
    var isSolid by remember { mutableStateOf(solid != null && startWithSolid) }
    val meal = remember { SolidForm(solid ?: SolidMeal(timestamp = initial.timestamp)) }
    val editingMeal = solid != null && solid.id != 0L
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
    val valid = if (isSolid) meal.valid else if (breast) sideOk else amount != null && amount in 1..2000

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (editingMeal) t.editSolid else if (initial.id == 0L) t.addFeeding else t.editFeeding) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                // Meals and milk are stored apart, so an entry can't be switched between them afterwards.
                if (!editingMeal) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(selected = !breast && !isSolid, onClick = { breast = false; isSolid = false }, label = { Text(t.bottle) })
                    FilterChip(selected = breast && !isSolid, onClick = { breast = true; isSolid = false }, label = { Text(t.breast) })
                    if (solid != null) FilterChip(selected = isSolid, onClick = { isSolid = true }, label = { Text(t.solid) })
                }
                if (isSolid) {
                    SolidFields(meal, solidTips)
                } else if (breast) {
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
                TimeField(if (!isSolid && !breast && hasEnd) t.time else t.feedTime, timestamp) { timestamp = it }
                if (!breast && !isSolid) {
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
                if (isSolid) { onSaveSolid(meal.result(timestamp)); return@TextButton }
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

/** What is typed in the solid food part of the dialog. */
private class SolidForm(private val initial: SolidMeal) {
    var base by mutableStateOf(initial.base)
    var ml by mutableStateOf(if (initial.amountMl > 0) initial.amountMl.toString() else "")
    var vegG by mutableStateOf(if (initial.vegG > 0) initial.vegG.toString() else "")
    var vegName by mutableStateOf(initial.vegName)
    var meatG by mutableStateOf(if (initial.meatG > 0) initial.meatG.toString() else "")
    var meatName by mutableStateOf(initial.meatName)
    var fat by mutableStateOf(initial.fat)
    var fatName by mutableStateOf(initial.fatName)

    private fun grams(s: String) = (s.toIntOrNull() ?: 0).coerceIn(0, 2000)
    // The names only show once there are grams. A name without grams can come from a row typed in the Sheet: keep showing it.
    val showVegName get() = grams(vegG) > 0 || (initial.vegG == 0 && initial.vegName.isNotEmpty())
    val showMeatName get() = grams(meatG) > 0 || (initial.meatG == 0 && initial.meatName.isNotEmpty())
    val valid get() = ml.toIntOrNull() in 1..2000

    fun result(timestamp: Long) = initial.copy(
        timestamp = timestamp, base = base, amountMl = ml.toIntOrNull() ?: 0,
        vegG = grams(vegG), vegName = if (showVegName) SolidFood.cleanName(vegName) else "",
        meatG = grams(meatG), meatName = if (showMeatName) SolidFood.cleanName(meatName) else "",
        fat = fat, fatName = if (fat != null) SolidFood.cleanName(fatName) else "",
    )
}

@Composable
private fun SolidFields(form: SolidForm, tips: (SolidBase, SolidItem) -> List<SolidTip>) {
    val t = LocalStrings.current
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        SolidBase.entries.forEach { b ->
            FilterChip(selected = form.base == b, onClick = { form.base = b }, label = { Text(t.solidBase(b)) })
        }
    }
    NumberField(t.solidBaseMl(form.base), form.ml, Modifier.fillMaxWidth(), isError = form.ml.isNotEmpty() && !form.valid) { form.ml = it }
    SolidItemFields(SolidItem.VEG, form.showVegName, form.vegName, { form.vegName = it }, tips(form.base, SolidItem.VEG)) { m ->
        NumberField(t.vegGrams, form.vegG, m) { form.vegG = it }
    }
    SolidItemFields(SolidItem.MEAT, form.showMeatName, form.meatName, { form.meatName = it }, tips(form.base, SolidItem.MEAT)) { m ->
        NumberField(t.meatGrams, form.meatG, m) { form.meatG = it }
    }
    Column {
        Text(t.fatPick, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        val item = if (form.fat == SolidFat.LARD) SolidItem.LARD else SolidItem.OIL
        SolidItemFields(item, form.fat != null, form.fatName, { form.fatName = it }, tips(form.base, item)) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                SolidFat.entries.forEach { f ->
                    FilterChip(selected = form.fat == f, onClick = {
                        if (form.fat != f) form.fatName = ""
                        form.fat = if (form.fat == f) null else f // tap again to clear
                    }, label = { Text(t.solidFat(f)) })
                }
            }
        }
    }
}

/** [amount] on the left; once it is filled in, the name next to it and the suggestions underneath. */
@Composable
private fun SolidItemFields(
    item: SolidItem, showName: Boolean, name: String, onName: (String) -> Unit, tips: List<SolidTip>,
    amount: @Composable (Modifier) -> Unit,
) {
    val t = LocalStrings.current
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            amount(if (showName) Modifier.width(92.dp) else Modifier.fillMaxWidth())
            if (showName) OutlinedTextField(
                value = name,
                onValueChange = { v -> onName(v.take(SolidFood.MAX_NAME)) },
                label = { Text(t.whichItem(item), maxLines = 1) },
                placeholder = { Text(t.itemExample(item), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
        }
        if (showName && tips.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            repeat(SolidFood.TIPS) { i ->
                val tip = tips.getOrNull(i)
                if (tip == null) Spacer(Modifier.weight(1f)) else Surface(
                    onClick = { onName(tip.name) },
                    modifier = Modifier.weight(1f).semantics { contentDescription = tip.name },
                    shape = RoundedCornerShape(10.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                ) {
                    Column(Modifier.padding(vertical = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(tip.date.format(tipDate), fontSize = 10.sp, lineHeight = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(SolidFood.shortName(tip.name), fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.SemiBold,
                            maxLines = 1, softWrap = false)
                    }
                }
            }
        }
    }
}

private val tipDate = DateTimeFormatter.ofPattern("d/M")

@Composable
private fun NumberField(label: String, value: String, modifier: Modifier, isError: Boolean = false, onChange: (String) -> Unit) {
    OutlinedTextField(
        value = value,
        onValueChange = { v -> onChange(v.filter { it.isDigit() }.take(4)) },
        label = { Text(label, maxLines = 1) },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        isError = isError,
        modifier = modifier,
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
