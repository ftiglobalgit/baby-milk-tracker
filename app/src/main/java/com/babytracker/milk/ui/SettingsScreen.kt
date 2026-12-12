package com.babytracker.milk.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.babytracker.milk.data.KeepParser
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private const val SETUP_URL = "https://github.com/ftiglobalgit/baby-milk-tracker/blob/main/docs/google-sheet-setup.md"

@Composable
fun SettingsScreen(vm: TrackerViewModel, modifier: Modifier = Modifier) {
    Column(
        modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text("Settings", style = MaterialTheme.typography.headlineSmall)
        SheetCard(vm)
        ImportCard(vm)
    }
}

@Composable
private fun SheetCard(vm: TrackerViewModel) {
    val sync by vm.sync.collectAsStateWithLifecycle()
    var url by remember { mutableStateOf(vm.settings.url) }
    var key by remember { mutableStateOf(vm.settings.key) }
    val uri = LocalUriHandler.current

    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Google Sheet sync", style = MaterialTheme.typography.titleMedium)
            Text("Share Bo's log between phones through your own Google Sheet (one tab per month). " +
                "Use the same link and password on every phone.",
                style = MaterialTheme.typography.bodyMedium)
            TextButton(onClick = { uri.openUri(SETUP_URL) }) { Text("How to set up the Google Sheet") }
            OutlinedTextField(url, { url = it }, label = { Text("Web app URL") },
                placeholder = { Text("https://script.google.com/macros/s/.../exec") },
                singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(key, { key = it }, label = { Text("Password (SECRET in the script)") },
                singleLine = true, visualTransformation = PasswordVisualTransformation(),
                modifier = Modifier.fillMaxWidth())
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = { vm.saveSyncSettings(url, key) },
                    enabled = url.trim().startsWith("https://") && key.isNotBlank()) { Text("Save and sync") }
                if (sync.configured) OutlinedButton(onClick = { vm.disconnectSync(); url = ""; key = "" }) { Text("Disconnect") }
            }
            val status = when {
                !sync.configured -> "Not connected. Entries are saved on this phone only."
                sync.running -> "Syncing..."
                sync.error != null -> "Last sync failed: ${sync.error}"
                sync.lastSync > 0 -> "Last synced " + Instant.ofEpochMilli(sync.lastSync)
                    .atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("d MMM HH:mm"))
                else -> "Not synced yet"
            }
            Text(status, style = MaterialTheme.typography.bodySmall,
                color = if (sync.error != null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun ImportCard(vm: TrackerViewModel) {
    val shared by vm.sharedText.collectAsStateWithLifecycle()
    var text by remember { mutableStateOf("") }
    var preview by remember { mutableStateOf<KeepParser.Result?>(null) }
    var message by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(shared) {
        shared?.let { text = it; preview = vm.parseKeep(it); message = null; vm.sharedText.value = null }
    }

    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Import from Google Keep", style = MaterialTheme.typography.titleMedium)
            Text("In Keep, open a note, tap ⋮ > Send > Baby Milk Tracker. Or copy the note text and paste it here. " +
                "Format: a date line like 1/12, then lines like \"2h40 20ml + bỉm tè\", \"3h ti mẹ\", \"bỉm ị\". " +
                "Entries already in the app are skipped, so importing the same note twice is safe.",
                style = MaterialTheme.typography.bodyMedium)
            OutlinedTextField(text, { text = it; preview = null; message = null },
                label = { Text("Keep note text") },
                modifier = Modifier.fillMaxWidth().heightIn(min = 120.dp, max = 260.dp))
            OutlinedButton(onClick = { preview = vm.parseKeep(text) }, enabled = text.isNotBlank()) { Text("Preview") }

            preview?.let { r ->
                val days = (r.feedings.map { it.timestamp } + r.diapers.map { it.timestamp })
                    .map { Instant.ofEpochMilli(it).atZone(ZoneId.systemDefault()).toLocalDate() }.distinct().sorted()
                val bottles = r.feedings.filter { !it.breast }
                Text(
                    "Found ${days.size} day(s)" +
                        (if (days.isNotEmpty()) " from ${days.first().format(DateTimeFormatter.ofPattern("d/M/yyyy"))} to ${days.last().format(DateTimeFormatter.ofPattern("d/M/yyyy"))}" else "") +
                        ": ${bottles.size} bottles (${bottles.sumOf { it.amountMl }} ml), " +
                        "${r.feedings.count { it.breast }} breastfeeds, ${r.diapers.size} diapers." +
                        (if (r.untimed > 0) " ${r.untimed} amount(s) had no time and are placed at 12:00." else ""),
                    style = MaterialTheme.typography.bodyMedium,
                )
                if (r.skipped.isNotEmpty()) {
                    Text("Lines not understood (not imported):\n" + r.skipped.take(30).joinToString("\n") { "• $it" } +
                        if (r.skipped.size > 30) "\n…and ${r.skipped.size - 30} more" else "",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Button(
                    onClick = {
                        vm.importKeep(r) { added, dupes ->
                            message = "Imported $added entries" + (if (dupes > 0) ", skipped $dupes already in the app" else "") + "."
                            preview = null; text = ""
                        }
                    },
                    enabled = r.feedings.isNotEmpty() || r.diapers.isNotEmpty(),
                ) { Text("Import") }
            }
            message?.let { Text(it, color = MaterialTheme.colorScheme.primary) }
        }
    }
}
