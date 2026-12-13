package com.babytracker.milk.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.babytracker.milk.data.DayStat
import com.babytracker.milk.data.monthlyAverages
import java.time.format.DateTimeFormatter
import kotlin.math.ceil
import kotlin.math.max

private val shortDate = DateTimeFormatter.ofPattern("d/M")

@Composable
fun ProgressScreen(vm: TrackerViewModel, modifier: Modifier = Modifier) {
    val t = LocalStrings.current
    val localStats by vm.history.collectAsStateWithLifecycle()
    val remoteStats by vm.chartHistory.collectAsStateWithLifecycle()
    val stats = remoteStats ?: localStats
    val range by vm.chartDays.collectAsStateWithLifecycle()
    val today = java.time.LocalDate.now()
    val chartStats = when (range) {
        7, 15 -> stats.filter { !it.date.isBefore(today.minusDays(range - 1L)) && !it.date.isAfter(today) }
        30 -> (1..today.lengthOfMonth()).map { day ->
            val date = today.withDayOfMonth(1).plusDays(day - 1L)
            stats.firstOrNull { it.date == date } ?: DayStat(date, totalMl = 0, feedings = 0, pee = 0, poop = 0, sleepMinutes = 0)
        }
        else -> stats
    }

    val periodStats = if (range == 7 || range == 15) stats.filter { !it.date.isBefore(today.minusDays(range - 1L)) && !it.date.isAfter(today) } else stats
    val loggedDays = periodStats.filter { it.feedings > 0 }
    val avg = if (loggedDays.isEmpty()) 0 else loggedDays.sumOf { it.totalMl } / loggedDays.size
    val best = periodStats.maxByOrNull { it.totalMl }?.takeIf { it.totalMl > 0 }

    Column(
        modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text(t.progress, style = MaterialTheme.typography.headlineSmall)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
            listOf(7, 15).forEach { d ->
                FilterChip(selected = range == d, onClick = { vm.chartDays.value = d }, label = { Text(t.days(d)) })
            }
            FilterChip(selected = range == 30, onClick = { vm.chartDays.value = 30 }, label = { Text(t.oneMonth) })
            FilterChip(selected = range == 90, onClick = { vm.chartDays.value = 90 }, label = { Text(t.threeMonths) })
            FilterChip(selected = range == TrackerViewModel.YEAR, onClick = { vm.chartDays.value = TrackerViewModel.YEAR },
                label = { Text(t.oneYear) })
            FilterChip(selected = range == TrackerViewModel.TWO_YEARS, onClick = { vm.chartDays.value = TrackerViewModel.TWO_YEARS },
                label = { Text(t.twoYears) })
        }
        if (range == 90 || range == TrackerViewModel.YEAR || range == TrackerViewModel.TWO_YEARS) {
            MonthlyCharts(stats, preAggregated = remoteStats != null, range = range)
            return@Column
        }

        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text(t.milkPerDay, style = MaterialTheme.typography.titleMedium)
                Text(
                    if (loggedDays.isEmpty()) t.noFeedings
                    else t.milkSummary(avg, loggedDays.size, best?.totalMl, best?.date?.format(shortDate)),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(12.dp))
                BarChart(
                    stats = chartStats,
                    series = listOf(MaterialTheme.colorScheme.primary to { s: DayStat -> s.totalMl }),
                    average = avg.takeIf { it > 0 },
                    showValues = chartStats.size <= 14,
                )
            }
        }

        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text(t.diapersPerDay, style = MaterialTheme.typography.titleMedium)
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp), modifier = Modifier.padding(vertical = 4.dp)) {
                    Legend(t.pee, PeeColor)
                    Legend(t.poop, PoopColor)
                }
                val totPee = periodStats.sumOf { it.pee }
                val totPoop = periodStats.sumOf { it.poop }
                val periodLabel = when (range) {
            7 -> t.days(7)
            14 -> t.days(14)
            30 -> t.oneMonth
            90 -> t.threeMonths
            TrackerViewModel.YEAR -> t.oneYear
            TrackerViewModel.TWO_YEARS -> t.twoYears
            else -> t.days(range)
        }
        Text(t.diaperSummary(totPee, totPoop, periodLabel),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(12.dp))
                BarChart(
                    stats = chartStats,
                    series = listOf(PeeColor to { s: DayStat -> s.pee }, PoopColor to { s: DayStat -> s.poop }),
                    average = null,
                    showValues = stats.size <= 14,
                )
            }
        }

        val sleptDays = periodStats.filter { it.sleepMinutes > 0 }
        val avgSleep = if (sleptDays.isEmpty()) 0 else sleptDays.sumOf { it.sleepMinutes } / sleptDays.size
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text(t.sleepPerDay, style = MaterialTheme.typography.titleMedium)
                Text(t.sleepSummary(avgSleep, sleptDays.size), style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(12.dp))
                BarChart(
                    stats = chartStats,
                    series = listOf(SleepColor to { s: DayStat -> s.sleepMinutes }),
                    average = avgSleep.takeIf { it > 0 },
                    showValues = stats.size <= 14,
                    format = { m -> durationText(m) },
                    axisFormat = { m -> if (m % 60 == 0) "${m / 60}h" else "%.1fh".format(m / 60f) },
                    hours = true,
                )
            }
        }
    }
}

@Composable
private fun Legend(label: String, color: Color) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(10.dp).clip(CircleShape).background(color))
        Spacer(Modifier.width(6.dp))
        Text(label, style = MaterialTheme.typography.bodyMedium)
    }
}

private val monthLabel = DateTimeFormatter.ofPattern("M/yy")

private fun tenths(v: Int) = if (v % 10 == 0) "${v / 10}" else "%.1f".format(v / 10f)

/** One bar per calendar month: the average day of that month. */
@Composable
private fun MonthlyCharts(months: List<DayStat>, preAggregated: Boolean, range: Int) {
    val t = LocalStrings.current
    if (months.none { it.totalMl > 0 || it.pee > 0 || it.poop > 0 || it.sleepMinutes > 0 }) {
        Text(t.noMonthData, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        return
    }
    // Remote rows are already monthly averages; local Room fallback still needs aggregation.
    val now = java.time.LocalDate.now()
    val firstMonth = when (range) {
        90 -> now.withDayOfMonth(1).minusMonths(2)
        TrackerViewModel.YEAR -> now.withDayOfMonth(1).withMonth(1)
        else -> now.withDayOfMonth(1).withMonth(1).minusYears(1)
    }
    val monthCount = if (range == 90) 3 else 12 * if (range == TrackerViewModel.TWO_YEARS) 2 else 1
    val actualBars = if (preAggregated) months.sortedBy { it.date } else monthlyAverages(months).map {
        DayStat(it.month.atDay(1), totalMl = it.avgMl, feedings = it.mlDays, pee = it.avgPee10, poop = it.avgPoop10,
            sleepMinutes = it.avgSleep)
    }
    val bars = (0 until monthCount).map { offset ->
        val date = firstMonth.plusMonths(offset.toLong())
        actualBars.firstOrNull { it.date.year == date.year && it.date.month == date.month }
            ?: DayStat(date, totalMl = 0, feedings = 0, pee = 0, poop = 0, sleepMinutes = 0)
    }
    val cur = bars.lastOrNull { !it.date.isAfter(now.withDayOfMonth(1)) } ?: bars.first()
    val curName = cur.date.format(monthLabel)
    val note = @Composable { text: String ->
        Text(text, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
    val xLabel = { d: java.time.LocalDate -> d.format(monthLabel) }

    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Text(t.milkByMonth, style = MaterialTheme.typography.titleMedium)
            note(t.monthNote(curName, "${cur.totalMl} ml", cur.feedings))
            Spacer(Modifier.height(12.dp))
            BarChart(bars, listOf(MaterialTheme.colorScheme.primary to { s: DayStat -> s.totalMl }), null, true, xLabel = xLabel)
        }
    }
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Text(t.diapersByMonth, style = MaterialTheme.typography.titleMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp), modifier = Modifier.padding(vertical = 4.dp)) {
                Legend(t.pee, PeeColor)
                Legend(t.poop, PoopColor)
            }
            note(if (preAggregated) "$curName · ${cur.pee} ${t.pee.lowercase()}, ${cur.poop} ${t.poop.lowercase()}" else "$curName · ${tenths(cur.pee)} ${t.pee.lowercase()}, ${tenths(cur.poop)} ${t.poop.lowercase()}")
            Spacer(Modifier.height(12.dp))
            BarChart(bars, listOf(PeeColor to { s: DayStat -> s.pee }, PoopColor to { s: DayStat -> s.poop }), null, true,
                format = if (preAggregated) ({ it.toString() }) else ::tenths, xLabel = xLabel)
        }
    }
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Text(t.sleepPerDay, style = MaterialTheme.typography.titleMedium)
            note("$curName · ${durationText(cur.sleepMinutes)}")
            Spacer(Modifier.height(12.dp))
            BarChart(bars, listOf(SleepColor to { s: DayStat -> s.sleepMinutes }), null, true,
                format = { durationText(it) }, axisFormat = { if (it % 60 == 0) "${it / 60}h" else "%.1fh".format(it / 60f) },
                hours = true, xLabel = xLabel)
        }
    }
}

/** Grouped bar chart, one group per day, one bar per series. */
@Composable
private fun BarChart(
    stats: List<DayStat>,
    series: List<Pair<Color, (DayStat) -> Int>>,
    average: Int?,
    showValues: Boolean,
    format: (Int) -> String = { "$it" },
    axisFormat: (Int) -> String = format,
    hours: Boolean = false,
    xLabel: (java.time.LocalDate) -> String = { it.format(shortDate) },
) {
    val t = LocalStrings.current
    val measurer = rememberTextMeasurer()
    val labelColor = MaterialTheme.colorScheme.onSurfaceVariant
    val gridColor = MaterialTheme.colorScheme.outlineVariant
    val avgColor = MaterialTheme.colorScheme.secondary
    val labelStyle = TextStyle(fontSize = 10.sp, color = labelColor)

    Canvas(Modifier.fillMaxWidth().height(220.dp)) {
        if (stats.isEmpty()) return@Canvas
        val rawMax = stats.maxOf { s -> series.maxOf { it.second(s) } }
        val maxVal = if (hours) niceHours(max(rawMax, average ?: 0)) else niceMax(max(rawMax, average ?: 0))
        val leftPad = 36.dp.toPx()
        val bottomPad = 18.dp.toPx()
        val topPad = 14.dp.toPx()
        val chartW = size.width - leftPad
        val chartH = size.height - bottomPad - topPad

        // Grid lines + y labels (4 steps)
        for (i in 0..4) {
            val v = maxVal * i / 4
            val y = topPad + chartH - chartH * i / 4f
            drawLine(gridColor, Offset(leftPad, y), Offset(size.width, y), strokeWidth = 1f)
            val lbl = measurer.measure(axisFormat(v), labelStyle)
            drawText(lbl, topLeft = Offset(leftPad - lbl.size.width - 4.dp.toPx(), y - lbl.size.height / 2f))
        }

        val slot = chartW / stats.size
        val groupW = slot * 0.7f
        val barW = groupW / series.size
        val labelEvery = ceil(stats.size / 7f).toInt().coerceAtLeast(1)

        stats.forEachIndexed { i, s ->
            val groupX = leftPad + slot * i + (slot - groupW) / 2f
            series.forEachIndexed { j, (color, value) ->
                val v = value(s)
                if (v > 0) {
                    val h = chartH * v / maxVal
                    val x = groupX + barW * j
                    drawRoundRect(
                        color, topLeft = Offset(x + 1f, topPad + chartH - h),
                        size = Size(barW - 2f, h), cornerRadius = CornerRadius(3.dp.toPx()),
                    )
                    if (showValues) {
                        val lbl = measurer.measure(format(v), labelStyle.copy(fontSize = 9.sp, fontWeight = FontWeight.Medium))
                        if (lbl.size.width <= barW + slot * 0.3f) {
                            drawText(lbl, topLeft = Offset(x + barW / 2f - lbl.size.width / 2f, topPad + chartH - h - lbl.size.height))
                        }
                    }
                }
            }
            // x labels: show the most recent day and every Nth day before it
            if ((stats.size - 1 - i) % labelEvery == 0) {
                val lbl = measurer.measure(xLabel(s.date), labelStyle)
                drawText(lbl, topLeft = Offset(leftPad + slot * i + slot / 2f - lbl.size.width / 2f, size.height - lbl.size.height))
            }
        }

        average?.let { a ->
            val y = topPad + chartH - chartH * a / maxVal
            drawLine(avgColor, Offset(leftPad, y), Offset(size.width, y), strokeWidth = 2.dp.toPx(),
                pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 8f)))
            val lbl = measurer.measure("${t.avg} ${format(a)}", labelStyle.copy(color = avgColor, fontWeight = FontWeight.Bold))
            drawText(lbl, topLeft = Offset(size.width - lbl.size.width, y - lbl.size.height))
        }
    }
}

/** Axis maximum for minutes, in whole hours divisible by 4 (4h, 8h, 12h, ...). */
private fun niceHours(minutes: Int): Int {
    val h = ceil(minutes / 60.0).toInt().coerceAtLeast(1)
    return ((h + 3) / 4) * 4 * 60
}

/** Rounds the axis maximum up to a tidy number divisible by 4. */
private fun niceMax(v: Int): Int {
    if (v <= 4) return 4
    val steps = listOf(1, 2, 5, 10, 25, 50, 100, 250, 500)
    val step = steps.firstOrNull { v <= it * 4 } ?: (ceil(v / 4000.0).toInt() * 1000)
    return step * 4
}
