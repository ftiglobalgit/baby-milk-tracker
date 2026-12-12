/**
 * Baby Milk Tracker: Google Sheet sync script.
 *
 * Setup (once):
 *   1. Create a Google Sheet. Open Extensions > Apps Script, delete everything, paste this file.
 *   2. Change SECRET below to your own password (letters and numbers only).
 *   3. Deploy > New deployment > type "Web app".
 *      Execute as: Me. Who has access: Anyone. Click Deploy and allow access.
 *   4. Copy the Web app URL. In the app: Settings > Google Sheet, paste the URL and the SECRET.
 *      Do the same on every phone that should share the data.
 *
 * One tab per month, named month_year (for example 12_2026). Each tab has:
 *   A-G  one row per entry: Date, Time, Type, ml, id, Updated, End.
 *        You can edit or add rows by hand: Date (dd/MM/yyyy), Time (14:30 or 14h30),
 *        Type (sữa / ti mẹ / ti mẹ trái / ti mẹ phải / ti mẹ trái + phải / bỉm tè / bỉm ị / bỉm tè + ị / ngủ),
 *        ml (for sữa), End (wake-up time, for ngủ; earlier than Time = next day).
 *        Leave id empty; the script fills it.
 *   I-P  totals per day (00:00 to 24:00) with a note in Keep style, plus a chart. Rebuilt on every sync.
 */

const SECRET = 'change-me';

const HEADERS = ['Date', 'Time', 'Type', 'ml', 'id', 'Updated', 'End'];
const NCOL = HEADERS.length;
const COL = { date: 0, time: 1, type: 2, ml: 3, uid: 4, updated: 5, end: 6 };
const SUMMARY_COL = 9; // column I
const SUMMARY_HEADERS = ['Date', 'Total ml', 'Bottles', 'Breastfeeds', 'Sleep (h)', 'Pee', 'Poop', 'Note'];
const MONTH_TAB = /^(\d{1,2})_(\d{4})$/;

function doGet(e) {
  if (!e || !e.parameter || e.parameter.key !== SECRET) return json_({ ok: false, error: 'wrong key' });
  return json_(withLock_(function () { return { ok: true, rows: readAll_().rows }; }));
}

/**
 * Body: { key, upserts: [{uid, date:'yyyy-MM-dd', time:'HH:mm', type, ml, updated, end:'HH:mm'}], deletes: [uid] }
 * Applies the changes, then returns every row so the phone can mirror the sheet.
 */
function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad json' }); }
  if (body.key !== SECRET) return json_({ ok: false, error: 'wrong key' });
  return json_(withLock_(function () {
    applyChanges_(body.upserts || [], body.deletes || []);
    var all = readAll_();
    rebuildSummaries_(all.rows);
    return { ok: true, rows: all.rows };
  }));
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function tz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone(); }

/** 'yyyy-MM-dd' -> '12_2026' */
function tabName_(iso) {
  var p = iso.split('-');
  return Number(p[1]) + '_' + p[0];
}

function monthKey_(name) {
  var m = name.match(MONTH_TAB);
  return m ? Number(m[2]) * 100 + Number(m[1]) : null;
}

function monthTabs_() {
  return SpreadsheetApp.getActive().getSheets().filter(function (s) { return monthKey_(s.getName()) !== null; });
}

/** Gets or creates the tab for a month, keeping tabs in time order. */
function tabFor_(iso) {
  var ss = SpreadsheetApp.getActive();
  var name = tabName_(iso);
  var sh = ss.getSheetByName(name);
  if (sh) return sh;
  var key = monthKey_(name);
  var index = ss.getSheets().filter(function (s) { var k = monthKey_(s.getName()); return k !== null && k < key; }).length;
  sh = ss.insertSheet(name, index);
  sh.getRange(1, 1, 1, NCOL).setValues([HEADERS]).setFontWeight('bold');
  sh.getRange(1, SUMMARY_COL, 1, SUMMARY_HEADERS.length).setValues([SUMMARY_HEADERS]).setFontWeight('bold');
  sh.setFrozenRows(1);
  sh.getRange('A:A').setNumberFormat('dd/MM/yyyy');
  sh.getRange('B:B').setNumberFormat('@');
  sh.getRange('G:G').setNumberFormat('@');
  return sh;
}

/** 'yyyy-MM-dd' -> Date at 00:00 in the spreadsheet's time zone. */
function toSheetDate_(iso) {
  return Utilities.parseDate(iso + ' 00:00', tz_(), 'yyyy-MM-dd HH:mm');
}

function fromSheetDate_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  var s = String(v).trim();
  var m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/); // dd/MM/yyyy typed as text
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  return '';
}

function fromSheetTime_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'HH:mm');
  var m = String(v).trim().toLowerCase().match(/^(\d{1,2})\s*[:h]\s*(\d{0,2})/);
  if (!m) return '';
  return ('0' + m[1]).slice(-2) + ':' + ('0' + (m[2] || '0')).slice(-2);
}

function dataRowCount_(sh) {
  var last = sh.getLastRow();
  if (last < 2) return 0;
  // Column E (id) and A (date) decide the length of the data block; the summary block may be longer.
  var vals = sh.getRange(2, 1, last - 1, NCOL).getValues();
  var n = vals.length;
  while (n > 0 && vals[n - 1].every(function (v) { return v === '' || v === null; })) n--;
  return n;
}

/**
 * Reads every entry from every month tab. Rows typed by hand get an id.
 * Returns { rows: [...], where: { uid: {sheet, row} } }.
 */
function readAll_() {
  var rows = [], where = {};
  monthTabs_().forEach(function (sh) {
    var n = dataRowCount_(sh);
    if (!n) return;
    var range = sh.getRange(2, 1, n, NCOL);
    var values = range.getValues();
    var changed = false;
    for (var i = 0; i < values.length; i++) {
      var r = values[i];
      var date = fromSheetDate_(r[COL.date]);
      var type = String(r[COL.type]).trim();
      if (!date || !type) continue;
      if (!r[COL.uid]) { r[COL.uid] = Utilities.getUuid(); r[COL.updated] = Date.now(); changed = true; }
      var uid = String(r[COL.uid]);
      where[uid] = { sheet: sh, row: i + 2 };
      rows.push({
        uid: uid,
        date: date,
        time: fromSheetTime_(r[COL.time]) || '12:00',
        type: type,
        ml: Number(r[COL.ml]) || 0,
        updated: Number(r[COL.updated]) || 0,
        end: fromSheetTime_(r[COL.end]),
      });
    }
    if (changed) {
      range.offset(0, COL.uid, values.length, 2).setValues(values.map(function (r) { return [r[COL.uid], r[COL.updated]]; }));
    }
  });
  return { rows: rows, where: where };
}

function isBottle_(type) { return classify_(type) === 'bottle'; }

function applyChanges_(upserts, deletes) {
  var where = readAll_().where;
  var toDelete = []; // {sheet, row}
  var appends = {};  // tab name -> rows

  upserts.forEach(function (u) {
    var row = [toSheetDate_(u.date), u.time, u.type, isBottle_(u.type) ? u.ml : '', u.uid, u.updated || Date.now(), u.end || ''];
    var at = where[u.uid];
    var target = tabName_(u.date);
    if (at && at.sheet.getName() === target) {
      at.sheet.getRange(at.row, 1, 1, NCOL).setValues([row]);
    } else {
      if (at) toDelete.push(at); // moved to another month
      (appends[target] = appends[target] || { date: u.date, rows: [] }).rows.push(row);
    }
  });
  deletes.forEach(function (uid) { if (where[uid]) toDelete.push(where[uid]); });

  // Remove deleted rows bottom-up within each tab (only columns A-F, the summary is rebuilt).
  var bySheet = {};
  toDelete.forEach(function (d) { (bySheet[d.sheet.getName()] = bySheet[d.sheet.getName()] || { sheet: d.sheet, rows: [] }).rows.push(d.row); });
  Object.keys(bySheet).forEach(function (name) {
    var g = bySheet[name];
    var n = dataRowCount_(g.sheet);
    var values = g.sheet.getRange(2, 1, n, NCOL).getValues();
    var drop = {}; g.rows.forEach(function (r) { drop[r - 2] = true; });
    var kept = values.filter(function (_, i) { return !drop[i]; });
    g.sheet.getRange(2, 1, n, NCOL).clearContent();
    if (kept.length) g.sheet.getRange(2, 1, kept.length, NCOL).setValues(kept);
  });

  Object.keys(appends).forEach(function (name) {
    var sh = tabFor_(appends[name].date);
    var rows = appends[name].rows;
    var start = dataRowCount_(sh) + 2;
    sh.getRange(start, 2, rows.length, 1).setNumberFormat('@');
    sh.getRange(start, 7, rows.length, 1).setNumberFormat('@');
    sh.getRange(start, 1, rows.length, NCOL).setValues(rows);
  });

  // Keep each tab's entries in time order.
  monthTabs_().forEach(function (sh) {
    var n = dataRowCount_(sh);
    if (n > 1) sh.getRange(2, 1, n, NCOL).sort([{ column: 1, ascending: true }, { column: 2, ascending: true }]);
  });
}

/** "2h40", "14h", "0h25" like the Keep notes. */
function keepTime_(hhmm) {
  var p = hhmm.split(':');
  var h = String(Number(p[0]));
  return p[1] === '00' ? h + 'h' : h + 'h' + p[1];
}

function simplify_(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
}

function classify_(type) {
  var s = simplify_(type);
  if (/\bngu\b/.test(s)) return 'sleep';
  if (/\bti\s*me\b/.test(s)) return 'breast';
  var pee = /\bte\b/.test(s), poop = /\b(i|ia|cut|phan)\b/.test(s);
  if (pee && poop) return 'both';
  if (poop) return 'poop';
  if (pee) return 'pee';
  return 'bottle';
}

/** Writes the per-day totals (columns H-N) and a chart on every month tab. */
function minutesOf_(hhmm) { var p = hhmm.split(':'); return Number(p[0]) * 60 + Number(p[1]); }

function nextDay_(iso) {
  var p = iso.split('-').map(Number);
  var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + 1));
  return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
}

function breastLabel_(type) {
  var s = simplify_(type), l = /\btrai\b/.test(s), r = /\bphai\b/.test(s);
  return 'ti mẹ' + (l && r ? ' trái + phải' : l ? ' trái' : r ? ' phải' : '');
}

function rebuildSummaries_(rows) {
  var byTab = {};
  function dayOf(date) {
    var tab = byTab[tabName_(date)] = byTab[tabName_(date)] || {};
    return tab[date] || (tab[date] = { ml: 0, bottles: 0, breast: 0, sleep: 0, pee: 0, poop: 0, lines: {}, order: [] });
  }
  rows.slice().sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); }).forEach(function (r) {
    var d = dayOf(r.date);
    var kind = classify_(r.type);
    var part;
    if (kind === 'sleep') {
      var start = minutesOf_(r.time);
      if (r.end) {
        var end = minutesOf_(r.end);
        if (end > start) { d.sleep += end - start; }
        else { d.sleep += 1440 - start; dayOf(nextDay_(r.date)).sleep += end; } // past midnight
      }
      // Sleep gets its own line: "13h-15h30 ngủ" (or "13h ngủ" while still asleep).
      var key = r.time + '#sleep';
      d.lines[key] = [(r.end ? keepTime_(r.time) + '-' + keepTime_(r.end) : keepTime_(r.time)) + ' ngủ'];
      d.order.push(key);
      return;
    }
    else if (kind === 'bottle') { d.ml += r.ml; d.bottles++; part = r.ml + 'ml'; }
    else if (kind === 'breast') { d.breast++; part = breastLabel_(r.type); }
    else {
      if (kind !== 'poop') d.pee++;
      if (kind !== 'pee') d.poop++;
      part = kind === 'pee' ? 'bỉm tè' : kind === 'poop' ? 'bỉm ị' : 'bỉm tè + bỉm ị';
    }
    if (!d.lines[r.time]) { d.lines[r.time] = []; d.order.push(r.time); }
    d.lines[r.time].push(part);
  });

  var rank = function (p) { return /ml$/.test(p) ? 0 : /^ti mẹ/.test(p) ? 1 : 2; };
  monthTabs_().forEach(function (sh) {
    var days = byTab[sh.getName()] || {};
    var out = [SUMMARY_HEADERS];
    Object.keys(days).sort().forEach(function (date) {
      var d = days[date];
      var note = d.order.map(function (t) {
        if (/#sleep$/.test(t)) return d.lines[t][0];
        return keepTime_(t) + ' ' + d.lines[t].sort(function (a, b) { return rank(a) - rank(b); }).join(' + ');
      }).join('\n');
      out.push([toSheetDate_(date), d.ml, d.bottles, d.breast, Math.round(d.sleep / 6) / 10, d.pee, d.poop, note]);
    });
    var maxRows = Math.max(sh.getLastRow(), out.length);
    // Clear H onwards (older versions put the summary in H-N).
    sh.getRange(1, 8, maxRows, SUMMARY_HEADERS.length + 1).clearContent();
    sh.getRange(1, 1, 1, NCOL).setValues([HEADERS]).setFontWeight('bold');
    sh.getRange(2, SUMMARY_COL, Math.max(out.length - 1, 1), 1).setNumberFormat('dd/MM/yyyy');
    sh.getRange(1, SUMMARY_COL + SUMMARY_HEADERS.length - 1, maxRows, 1).setWrap(true);
    sh.getRange(1, SUMMARY_COL, out.length, SUMMARY_HEADERS.length).setValues(out);
    sh.getRange(1, SUMMARY_COL, 1, SUMMARY_HEADERS.length).setFontWeight('bold');
    sh.getCharts().forEach(function (c) { sh.removeChart(c); });
    if (out.length > 1) {
      sh.insertChart(sh.newChart()
        .setChartType(Charts.ChartType.COLUMN)
        .addRange(sh.getRange('I1:J32'))
        .setNumHeaders(1)
        .setOption('title', 'Milk per day (ml), ' + sh.getName())
        .setOption('legend', { position: 'none' })
        .setPosition(1, 18, 0, 0)
        .build());
    }
  });
}

/** Optional: run once from the editor (choose "setup", press Run) to grant access and test. */
function setup() {
  var all = readAll_();
  rebuildSummaries_(all.rows);
  Logger.log('OK, ' + all.rows.length + ' entries in ' + monthTabs_().length + ' month tabs.');
}
