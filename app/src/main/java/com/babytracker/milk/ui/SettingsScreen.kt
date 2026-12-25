package com.babytracker.milk.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.FilterChip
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.content.pm.PackageInfoCompat
import androidx.core.graphics.drawable.toBitmap
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.babytracker.milk.R
import com.babytracker.milk.data.AppIcon
import com.babytracker.milk.data.AppIconSwitcher
import com.babytracker.milk.data.IconStyle
import com.babytracker.milk.data.KeepParser
import com.babytracker.milk.data.UpdateChecker
import com.babytracker.milk.data.UpdateInfo
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.launch

private const val SETUP_URL = "https://github.com/ftiglobalgit/baby-milk-tracker/blob/main/docs/google-sheet-setup.md"

@Composable
fun SettingsScreen(vm: TrackerViewModel, modifier: Modifier = Modifier, bottomInset: Dp = 0.dp) {
    val t = LocalStrings.current
    Column(
        modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp).padding(bottom = bottomInset),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        TitleBanner(t.settings, t.settingsTagline, R.drawable.settings_mascot, 126.dp)
        LanguageCard(vm)
        ThemeCard(vm)
        AppIconCard()
        SheetCard(vm)
        ImportCard(vm)
        AboutCard()
    }
}

@Composable
private fun LanguageCard(vm: TrackerViewModel) {
    val t = LocalStrings.current
    val lang by vm.lang.collectAsStateWithLifecycle()
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(t.language, style = MaterialTheme.typography.titleMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Lang.entries.forEach { l ->
                    FilterChip(selected = lang == l, onClick = { vm.setLang(l) }, label = { Text(l.label) })
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ThemeCard(vm: TrackerViewModel) {
    val t = LocalStrings.current
    val saved by vm.theme.collectAsStateWithLifecycle()
    val current = saved ?: if (isSystemInDarkTheme()) ThemeChoice.DARK else ThemeChoice.LIGHT
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(t.theme, style = MaterialTheme.typography.titleMedium)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ThemeChoice.entries.forEach { c ->
                    FilterChip(selected = current == c, onClick = { vm.setTheme(c) }, label = { Text(t.themeName(c)) })
                }
            }
            if (current == ThemeChoice.NIGHT) Text(t.themeNightNote, style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AppIconCard() {
    val t = LocalStrings.current
    val context = LocalContext.current
    val switcher = remember { AppIconSwitcher(context) }
    var current by remember { mutableStateOf(switcher.current()) }
    var picked by remember { mutableStateOf(current) }
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(t.appIcon, style = MaterialTheme.typography.titleMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                IconStyle.entries.forEach { style ->
                    IconPreview(switcher, picked.copy(style = style), t.iconStyleName(style), picked.style == style,
                        Modifier.weight(1f)) { picked = picked.copy(style = style) }
                }
            }
            Text(t.iconSize, style = MaterialTheme.typography.labelLarge)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                AppIcon.SIZES.forEach { size ->
                    FilterChip(selected = picked.size == size, onClick = { picked = picked.copy(size = size) },
                        label = { Text("$size%") })
                }
            }
            Text(t.appIconNote, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Button(enabled = picked != current, onClick = {
                switcher.set(picked)
                current = switcher.current()
            }) { Text(t.changeIcon) }
        }
    }
}

/** One icon style as it looks on a dark wallpaper, drawn from the same picture the launcher gets. */
@Composable
private fun IconPreview(
    switcher: AppIconSwitcher, icon: AppIcon, label: String, selected: Boolean, modifier: Modifier, onClick: () -> Unit,
) {
    val sizePx = with(LocalDensity.current) { 64.dp.roundToPx() }
    val image = remember(icon, sizePx) { switcher.drawable(icon)?.toBitmap(sizePx, sizePx)?.asImageBitmap() }
    val colors = MaterialTheme.colorScheme
    Column(
        modifier.clip(MaterialTheme.shapes.medium).selectable(selected, role = Role.RadioButton, onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(
            Modifier.fillMaxWidth().height(104.dp)
                .background(Brush.linearGradient(listOf(Color(0xFF3E5C58), Color(0xFF4A3030))), MaterialTheme.shapes.medium)
                .border(3.dp, if (selected) colors.primary else Color.Transparent, MaterialTheme.shapes.medium),
            contentAlignment = Alignment.Center,
        ) { image?.let { Image(it, null, Modifier.size(64.dp)) } }
        Text(label, style = MaterialTheme.typography.labelLarge, color = if (selected) colors.primary else colors.onSurface,
            modifier = Modifier.padding(bottom = 6.dp))
    }
}

@Composable
private fun SheetCard(vm: TrackerViewModel) {
    val t = LocalStrings.current
    val sync by vm.sync.collectAsStateWithLifecycle()
    var url by remember { mutableStateOf(vm.settings.url) }
    var key by remember { mutableStateOf(vm.settings.key) }
    val uri = LocalUriHandler.current

    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(t.sheetSync, style = MaterialTheme.typography.titleMedium)
            Text(t.sheetSyncInfo, style = MaterialTheme.typography.bodyMedium)
            TextButton(onClick = { uri.openUri(SETUP_URL) }) { Text(t.howToSetUp) }
            OutlinedTextField(url, { url = it }, label = { Text(t.webAppUrl) },
                placeholder = { Text("https://script.google.com/macros/s/.../exec") },
                singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(key, { key = it }, label = { Text(t.password) },
                singleLine = true, visualTransformation = PasswordVisualTransformation(),
                modifier = Modifier.fillMaxWidth())
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = { vm.saveSyncSettings(url, key) },
                    enabled = url.trim().startsWith("https://") && key.isNotBlank()) { Text(t.saveAndSync) }
                if (sync.configured) OutlinedButton(onClick = { vm.disconnectSync(); url = ""; key = "" }) { Text(t.disconnect) }
            }
            val status = when {
                !sync.configured -> t.notConnected
                sync.running -> t.syncingDots
                sync.error != null -> t.lastSyncFailed(sync.error!!)
                sync.lastSync > 0 -> t.lastSynced(Instant.ofEpochMilli(sync.lastSync)
                    .atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("d/M HH:mm")))
                else -> t.notSyncedYet
            }
            Text(status, style = MaterialTheme.typography.bodySmall,
                color = if (sync.error != null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun ImportCard(vm: TrackerViewModel) {
    val t = LocalStrings.current
    val shared by vm.sharedText.collectAsStateWithLifecycle()
    var text by remember { mutableStateOf("") }
    var preview by remember { mutableStateOf<KeepParser.Result?>(null) }
    var message by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(shared) {
        shared?.let { text = it; preview = vm.parseKeep(it); message = null; vm.sharedText.value = null }
    }

    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(t.importKeep, style = MaterialTheme.typography.titleMedium)
            Text(t.importKeepInfo, style = MaterialTheme.typography.bodyMedium)
            OutlinedTextField(text, { text = it; preview = null; message = null },
                label = { Text(t.keepText) },
                modifier = Modifier.fillMaxWidth().heightIn(min = 120.dp, max = 260.dp))
            OutlinedButton(onClick = { preview = vm.parseKeep(text) }, enabled = text.isNotBlank()) { Text(t.preview) }

            preview?.let { r ->
                val zone = ZoneId.systemDefault()
                val days = (r.feedings.map { it.timestamp } + r.diapers.map { it.timestamp } + r.sleeps.map { it.start } + r.preps.map { it.timestamp })
                    .map { Instant.ofEpochMilli(it).atZone(zone).toLocalDate() }.distinct().sorted()
                val f = DateTimeFormatter.ofPattern("d/M/yyyy")
                val bottles = r.feedings.filter { !it.breast }
                Text(
                    t.importPreview(days.size, if (days.isNotEmpty()) "${days.first().format(f)} – ${days.last().format(f)}" else null,
                        bottles.size, bottles.sumOf { it.amountMl }, r.feedings.count { it.breast },
                        r.diapers.size, r.sleeps.size, r.untimed) + if (r.preps.isNotEmpty()) " + ${r.preps.size} × pha sữa" else "",
                    style = MaterialTheme.typography.bodyMedium,
                )
                if (r.skipped.isNotEmpty()) {
                    Text(t.notUnderstood + "\n" + r.skipped.take(30).joinToString("\n") { "• $it" } +
                        if (r.skipped.size > 30) "\n" + t.andMore(r.skipped.size - 30) else "",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Button(
                    onClick = {
                        vm.importKeep(r) { added, dupes ->
                            message = t.imported(added, dupes)
                            preview = null; text = ""
                        }
                    },
                    enabled = r.feedings.isNotEmpty() || r.diapers.isNotEmpty() || r.sleeps.isNotEmpty() || r.preps.isNotEmpty(),
                ) { Text(t.import) }
            }
            message?.let { Text(it, color = MaterialTheme.colorScheme.primary) }
        }
    }
}

@Composable
private fun AboutCard() {
    val t = LocalStrings.current
    val context = LocalContext.current
    val info = remember { context.packageManager.getPackageInfo(context.packageName, 0) }
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(t.about, style = MaterialTheme.typography.titleMedium)
            Text("BoSip", style = MaterialTheme.typography.bodyLarge)
            Text(t.version(info.versionName ?: "?", PackageInfoCompat.getLongVersionCode(info)),
                style = MaterialTheme.typography.bodyMedium)
            Text(t.aboutText, style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant)

            val scope = rememberCoroutineScope()
            val uri = LocalUriHandler.current
            val installed = PackageInfoCompat.getLongVersionCode(info)
            var checking by remember { mutableStateOf(false) }
            var latest by remember { mutableStateOf<UpdateInfo?>(null) }
            var error by remember { mutableStateOf<String?>(null) }
            OutlinedButton(enabled = !checking, onClick = {
                checking = true; error = null; latest = null
                scope.launch {
                    try { latest = UpdateChecker.latest() } catch (e: Exception) { error = e.message ?: e.toString() }
                    checking = false
                }
            }) { Text(if (checking) t.checking else t.checkUpdate) }
            error?.let { Text(t.checkFailed(it), color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
            latest?.let { u ->
                if (u.versionCode > installed) {
                    Text(t.updateAvailable(u.versionName), color = MaterialTheme.colorScheme.primary)
                    if (u.notes.isNotBlank()) Text(u.notes, style = MaterialTheme.typography.bodySmall)
                    Button(onClick = { uri.openUri(u.apkUrl) }) { Text(t.download) }
                } else {
                    Text(t.upToDate, style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
    }
}
