package com.babytracker.milk.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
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
import com.babytracker.milk.data.Diaper
import com.babytracker.milk.data.DiaperType
import com.babytracker.milk.data.Feeding
import java.time.Instant
import java.time.ZoneId

private val quickAmounts = listOf(30, 60, 90, 120, 150, 180)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun FeedingDialog(
    initial: Feeding,
    onDismiss: () -> Unit,
    onSave: (Feeding) -> Unit,
    onDelete: (() -> Unit)?,
) {
    var amountText by remember { mutableStateOf(if (initial.amountMl > 0) initial.amountMl.toString() else "") }
    var timestamp by remember { mutableLongStateOf(initial.timestamp) }
    var breast by remember { mutableStateOf(initial.breast) }
    val amount = amountText.toIntOrNull()
    val valid = breast || (amount != null && amount in 1..2000)

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial.id == 0L) "Add feeding" else "Edit feeding") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(selected = !breast, onClick = { breast = false }, label = { Text("Bottle") })
                    FilterChip(selected = breast, onClick = { breast = true }, label = { Text("Breast (ti mẹ)") })
                }
                if (!breast) OutlinedTextField(
                    value = amountText,
                    onValueChange = { v -> amountText = v.filter { it.isDigit() }.take(4) },
                    label = { Text("Amount (ml)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    isError = amountText.isNotEmpty() && !valid,
                    modifier = Modifier.fillMaxWidth(),
                )
                if (!breast) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    quickAmounts.forEach { a ->
                        AssistChip(onClick = { amountText = a.toString() }, label = { Text("$a") })
                    }
                }
                TimeField(timestamp) { timestamp = it }
            }
        },
        confirmButton = {
            TextButton(enabled = valid, onClick = {
                onSave(initial.copy(timestamp = timestamp, breast = breast, amountMl = if (breast) 0 else amount!!))
            }) { Text("Save") }
        },
        dismissButton = {
            Row {
                if (onDelete != null) TextButton(onClick = onDelete) {
                    Text("Delete", color = MaterialTheme.colorScheme.error)
                }
                TextButton(onClick = onDismiss) { Text("Cancel") }
            }
        },
    )
}

@Composable
fun DiaperDialog(
    initial: Diaper,
    onDismiss: () -> Unit,
    onSave: (Diaper) -> Unit,
    onDelete: (() -> Unit)?,
) {
    var type by remember { mutableStateOf(initial.type) }
    var timestamp by remember { mutableLongStateOf(initial.timestamp) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial.id == 0L) "Log diaper" else "Edit diaper") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    DiaperType.entries.forEach { t ->
                        FilterChip(selected = type == t, onClick = { type = t }, label = { Text(t.label()) })
                    }
                }
                TimeField(timestamp) { timestamp = it }
            }
        },
        confirmButton = {
            TextButton(onClick = { onSave(initial.copy(timestamp = timestamp, type = type)) }) { Text("Save") }
        },
        dismissButton = {
            Row {
                if (onDelete != null) TextButton(onClick = onDelete) {
                    Text("Delete", color = MaterialTheme.colorScheme.error)
                }
                TextButton(onClick = onDismiss) { Text("Cancel") }
            }
        },
    )
}

/** Shows the time and lets the parent change hour/minute (the date stays the same). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TimeField(timestamp: Long, onChange: (Long) -> Unit) {
    var picking by remember { mutableStateOf(false) }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Time", style = MaterialTheme.typography.bodyLarge)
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
                TextButton(onClick = {
                    val updated = dt.withHour(state.hour).withMinute(state.minute).withSecond(0).withNano(0)
                    onChange(updated.toInstant().toEpochMilli())
                    picking = false
                }) { Text("OK") }
            },
            dismissButton = { TextButton(onClick = { picking = false }) { Text("Cancel") } },
        )
    }
}
