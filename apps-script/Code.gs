/**
 * BoSip: Google Sheet sync script.
 *
 * Setup (once):
 *   1. Create a Google Sheet. Open Extensions > Apps Script, delete everything, paste this file.
 *   2. Change SECRET below to your own password (letters and numbers only).
 *   3. Deploy > New deployment > type "Web app".
 *      Execute as: Me. Who has access: Anyone. Click Deploy and allow access.
 *   4. Copy the Web app URL. In the app: Settings > Google Sheet, paste the URL and the SECRET.
 *      Do the same on every phone that should share the data.
 *   5. iPhone (or any browser): open the same Web app URL in Safari, enter the SECRET,
 *      then Share > Add to Home Screen. It works like the app, on the same data.
 *
 * One tab per month, named month_year (for example 12_2026). Each tab has:
 *   A-G  one row per entry: Date, Time, Type, ml, id, Updated, End.
 *        You can edit or add rows by hand: Date (dd/MM/yyyy), Time (14:30 or 14h30),
 *        Type (sữa / ti mẹ / ti mẹ trái / ti mẹ phải / ti mẹ trái + phải / bỉm tè / bỉm ị / bỉm tè + ị / ngủ),
 *        ml (for sữa; type ~110 for an estimate, it stays a number you can add up),
 *        End (wake-up time for ngủ, or end of a feeding range like 15h-16h; earlier than Time = next day).
 *        "pha sữa" rows are bottle preparation times (not counted as feeding).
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

/** Opening the URL in a browser shows the web version (for iPhone). ?key=... returns JSON. */
function doGet(e) {
  if (e && e.parameter && e.parameter.key !== undefined) {
    if (e.parameter.key !== SECRET) return json_({ ok: false, error: 'wrong key' });
    return json_(withLock_(function () { return { ok: true, rows: readAll_().rows }; }));
  }
  var url = ScriptApp.getService().getUrl() || '';
  var out = HtmlService.createHtmlOutput(pageHtml_().replace('__EXEC_URL__', url).replace('__PAGE_SRC__', pageSrc_))
    .setTitle('BoSip')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  try { out.setFaviconUrl('https://raw.githubusercontent.com/ftiglobalgit/baby-milk-tracker/main/docs/bosip-icon.png'); } catch (e) {}
  return out;
}

/**
 * Web page auto-update: the page is fetched from the public GitHub repo (cached 10 minutes),
 * so a new web version shows up without pasting Code.gs again. Falls back to the copy
 * embedded below if GitHub can't be reached, or if the new page needs a newer Code.gs.
 * Set AUTO_UPDATE = false to always use the embedded page.
 */
var AUTO_UPDATE = true;
var API_VERSION = 6; // daily summary reads, date cache and revision-aware charts
var PAGE_URL = 'https://raw.githubusercontent.com/ftiglobalgit/baby-milk-tracker/main/apps-script/page.html';

var pageSrc_ = 'built-in';

function pageHtml_() {
  if (!AUTO_UPDATE) { pageSrc_ = 'built-in (auto-update off)'; return PAGE_HTML; }
  try {
    var cache = CacheService.getScriptCache();
    var html = cache.get('page_v' + API_VERSION);
    if (!html) {
      var res = UrlFetchApp.fetch(PAGE_URL + '?t=' + Date.now(), { muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) { pageSrc_ = 'built-in (GitHub HTTP ' + res.getResponseCode() + ')'; return PAGE_HTML; }
      html = res.getContentText('UTF-8');
      var need = /NEEDS_API\s*=\s*(\d+)/.exec(html);
      if (html.indexOf('__EXEC_URL__') < 0 || !need || +need[1] > API_VERSION) {
        pageSrc_ = 'built-in (new page needs a newer Code.gs)'; return PAGE_HTML;
      }
      try { cache.put('page_v' + API_VERSION, html, 600); } catch (e) { /* too big for cache: fine */ }
    }
    pageSrc_ = 'GitHub';
    return html;
  } catch (e) {
    pageSrc_ = 'built-in (' + String(e.message || e).slice(0, 120) + ')';
    return PAGE_HTML;
  }
}

/**
 * Run this once from the editor (pick "checkUpdate" next to the Run button) to give the script
 * permission to read the page from GitHub. It also clears the cache and logs which version it got.
 */
function checkUpdate() {
  // With Google's per-permission consent, the editor doesn't always ask for a newly needed
  // permission; this asks for it explicitly (shows the "Authorization required" box if missing).
  ScriptApp.requireScopes(ScriptApp.AuthMode.FULL, ['https://www.googleapis.com/auth/script.external_request']);
  try { CacheService.getScriptCache().remove('page_v' + API_VERSION); } catch (e) {}
  var html = pageHtml_();
  var v = /WEB_VERSION\s*=\s*'([^']+)'/.exec(html);
  Logger.log('Web page source: ' + pageSrc_ + ', version ' + (v ? v[1] : '?'));
}

/** Called from the web page with google.script.run. */
function api_load(key, rev, date) {
  if (key !== SECRET) return { ok: false, error: 'wrong key' };
  return sync_([], [], rev, date);
}

function api_save(key, upserts, deletes, date) {
  if (key !== SECRET) return { ok: false, error: 'wrong key' };
  return sync_(upserts || [], deletes || [], '', date);
}

function readChartRawDays_(startDate, endDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate || '') || !/^\d{4}-\d{2}-\d{2}$/.test(endDate || '') || startDate > endDate) throw new Error('Invalid chart range');
  var byDate = {};
  monthTabs_().forEach(function (sh) {
    var month = monthIso_(sh.getName());
    if (!month || month > endDate.slice(0, 7) || month < startDate.slice(0, 7)) return;
    var last = sh.getLastRow();
    if (last < 2) return;
    // Scan the date column, then fetch A:G only for rows in the requested range.
    var dateValues = sh.getRange(2, 1, last - 1, 1).getValues(), matched = [];
    dateValues.forEach(function (cell, i) {
      var date = fromSheetDate_(cell[0]);
      if (date >= startDate && date <= endDate) matched.push(i + 2);
    });
    var groups = [];
    matched.forEach(function (row) {
      var previous = groups[groups.length - 1];
      if (previous && row === previous.start + previous.count) previous.count++;
      else groups.push({ start: row, count: 1 });
    });
    groups.forEach(function (group) {
      sh.getRange(group.start, 1, group.count, NCOL).getValues().forEach(function (r) {
        var date = fromSheetDate_(r[COL.date]), type = String(r[COL.type] || '').trim();
        if (!date || !type) return;
        var day = byDate[date] || (byDate[date] = { date: date, ml: 0, bottles: 0, sleep: 0, pee: 0, poop: 0 });
        var kind = classify_(type);
        if (kind === 'bottle') { var amount = r[COL.ml]; day.ml += typeof amount === 'string' ? (Number(amount.replace(/[^0-9.]/g, '')) || 0) : (Number(amount) || 0); day.bottles++; }
        else if (kind === 'pee') day.pee++;
        else if (kind === 'poop') day.poop++;
        else if (kind === 'both') { day.pee++; day.poop++; }
      });
    });
  });
  return Object.keys(byDate).sort().map(function (date) { return byDate[date]; });
}

function chartCacheKey_(revision, monthlyMode, startDate, endDate) {
  return 'chart_v6_' + revision + '_' + (monthlyMode ? 'm' : 'd') + '_' + startDate + '_' + endDate;
}
function api_chart(key, startDate, endDate, includeMonthly) {
  if (key !== SECRET) return { ok: false, error: 'wrong key' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate || '') || !/^\d{4}-\d{2}-\d{2}$/.test(endDate || '') || startDate > endDate) return { ok: false, error: 'Invalid chart range' };
  var monthlyMode = includeMonthly !== false, cache = CacheService.getScriptCache();
  var cacheKey = chartCacheKey_(rev_(), monthlyMode, startDate, endDate), cached = cache.get(cacheKey);
  if (cached) { try { return JSON.parse(cached); } catch (ignore) {} }
  return withLock_(function () {
    var currentRev = rev_();
    cacheKey = chartCacheKey_(currentRev, monthlyMode, startDate, endDate);
    cached = cache.get(cacheKey);
    if (cached) { try { return JSON.parse(cached); } catch (ignore) {} }
    var result;
    if (!monthlyMode) {
      // Daily chart reads the precomputed I-P daily summaries instead of rescanning raw A-G logs.
      result = { ok: true, daily: readChartDays_(startDate, endDate), rev: currentRev };
    } else {
      // Closed months use the monthly summary tab; the current month is averaged from I-P daily summaries.
      refreshClosedMonthSummaries_();
      var monthly = readMonthlySummaries_(), current = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM');
      var currentRows = readChartDays_(current + '-01', Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'));
      if (currentRows.length) {
        var values = currentRows.map(function (r) { return [r.date, r.ml, r.bottles, 0, 0, r.pee, r.poop]; });
        var a = monthlyAverage_(values);
        monthly = monthly.filter(function (m) { return m.month !== current; });
        monthly.push({ month: current, ml: a.milk, mlN: a.milkDays, pee: a.pee, poop: a.poop, dN: a.diaperDays, sleep: 0, sN: 0 });
      }
      result = { ok: true, monthly: monthly, rev: currentRev };
    }
    try { cache.put(cacheKey, JSON.stringify(result), 120); } catch (e) { /* Cache is optional; response remains valid. */ }
    return result;
  });
}
function readDateCached_(iso, revision) {
  var cache = CacheService.getScriptCache(), key = 'day_v1_' + revision + '_' + iso, cached = cache.get(key);
  if (cached) { try { return JSON.parse(cached); } catch (ignore) {} }
  var result = readDate_(iso);
  try { cache.put(key, JSON.stringify(result), 300); } catch (e) { /* Large day payloads bypass cache. */ }
  return result;
}

/**
 * Quick check: the script keeps a revision number that changes whenever the data changes
 * (a sync with changes, or a hand edit in the Sheet via onEdit). A phone that sends the
 * revision it last saw and has nothing to upload gets { unchanged: true } without reading
 * the whole Sheet.
 */
function rev_() {
  var props = PropertiesService.getScriptProperties();
  var r = props.getProperty('rev');
  if (!r) { r = String(Date.now()); props.setProperty('rev', r); }
  return r;
}
function bumpRev_() {
  var r = Date.now() + '.' + Math.floor(Math.random() * 1e6);
  PropertiesService.getScriptProperties().setProperty('rev', r);
  return r;
}
/** Simple trigger: a hand edit on a month tab means the phones must download again. */
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    var range = e.range, sh = range.getSheet();
    if (monthKey_(sh.getName()) === null || range.getColumn() > NCOL || range.getLastColumn() < 1) return;
    // Hand edits to source columns A-G must refresh both daily and monthly derived summaries.
    var first = Math.max(2, range.getRow()), last = range.getLastRow();
    if (last >= first) {
      var n = last - first + 1, data = sh.getRange(first, 1, n, 3).getValues();
      var stamps = data.map(function (r) { return [r[0] && r[2] ? Date.now() : '']; });
      sh.getRange(first, COL.updated + 1, n, 1).setValues(stamps);
    }
    var touched = {}; touched[sh.getName()] = true;
    var changedTabs = readAll_(touched);
    rebuildSummaries_(changedTabs.rows, touched);
    rebuildMonthlySummaries_(touched);
    bumpRev_();
  } catch (err) { try { Logger.log('onEdit summary refresh failed: ' + err); } catch (ignore) {} }
}

function sync_(upserts, deletes, rev, scopeDate) {
  return withLock_(function () {
    var changed = upserts.length > 0 || deletes.length > 0;
    if (!changed && rev && rev === rev_()) return { ok: true, unchanged: true, rev: rev };
    if (changed) {
      var touched = applyChanges_(upserts, deletes);
      var changedTabs = readAll_(touched);
      rebuildSummaries_(changedTabs.rows, touched);
      rebuildMonthlySummaries_(touched);
      var nextRev = bumpRev_();
      return { ok: true, rows: scopeDate ? readDateCached_(scopeDate, nextRev).rows : readAll_().rows, rev: nextRev };
    }
    var currentRev = rev_();
    return { ok: true, rows: scopeDate ? readDateCached_(scopeDate, currentRev).rows : readAll_().rows, rev: currentRev };
  });
}

/**
 * Body: { key, upserts: [{uid, date:'yyyy-MM-dd', time:'HH:mm', type, ml, updated, end:'HH:mm'}], deletes: [uid] }
 * Applies the changes, then returns every row so the phone can mirror the sheet.
 */
function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad json' }); }
  if (body.key !== SECRET) return json_({ ok: false, error: 'wrong key' });
  if (body.action === 'load') return json_(sync_([], [], body.rev, body.date));
  if (body.action === 'chart') return json_(api_chart(body.key, body.startDate, body.endDate, body.includeMonthly !== false));
  return json_(sync_(body.upserts || [], body.deletes || [], body.rev, body.date));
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
  // Read only the Date column to locate the data block; summary columns may extend the sheet.
  var dates = sh.getRange(2, 1, last - 1, 1).getValues(), n = dates.length;
  while (n > 0 && (dates[n - 1][0] === '' || dates[n - 1][0] === null)) n--;
  return n;
}

/**
 * Reads every entry from every month tab. Rows typed by hand get an id.
 * Returns { rows: [...], where: { uid: {sheet, row} } }.
 */
function readAll_(onlyTabs) {
  var rows = [], where = {};
  monthTabs_().forEach(function (sh) {
    if (onlyTabs && !onlyTabs[sh.getName()]) return;
    var n = dataRowCount_(sh);
    if (!n) return;
    var range = sh.getRange(2, 1, n, NCOL);
    var values = range.getValues();
    var formats = range.getNumberFormats();
    var changed = false;
    for (var i = 0; i < values.length; i++) {
      var r = values[i];
      var date = fromSheetDate_(r[COL.date]);
      var type = String(r[COL.type]).trim();
      if (!date || !type) continue;
      if (!r[COL.uid]) { r[COL.uid] = Utilities.getUuid(); r[COL.updated] = Date.now(); changed = true; }
      // "~110" typed by hand is text: turn it into the number 110 shown as ~110 so sums still work.
      var mlCell = r[COL.ml], approx = /~/.test(String(formats[i][COL.ml]));
      if (typeof mlCell === 'string' && /^\s*~\s*\d+/.test(mlCell)) {
        mlCell = Number(mlCell.replace(/[^\d.]/g, '')); approx = true;
        sh.getRange(i + 2, COL.ml + 1).setValue(mlCell).setNumberFormat(APPROX_FORMAT);
      }
      var uid = String(r[COL.uid]);
      where[uid] = { sheet: sh, row: i + 2, updated: Number(r[COL.updated]) || 0 };
      rows.push({
        uid: uid,
        date: date,
        time: fromSheetTime_(r[COL.time]) || '12:00',
        type: type,
        ml: Number(mlCell) || 0,
        updated: Number(r[COL.updated]) || 0,
        end: fromSheetTime_(r[COL.end]),
        approx: approx,
      });
    }
    if (changed) {
      range.offset(0, COL.uid, values.length, 2).setValues(values.map(function (r) { return [r[COL.uid], r[COL.updated]]; }));
    }
  });
  return { rows: rows, where: where };
}

/** Locate only the requested UIDs by searching the ID column; avoid reading every row of every tab. */
function findRowsByUid_(uids) {
  var wanted = {};
  uids.forEach(function (uid) { if (uid) wanted[String(uid)] = true; });
  var where = {}, keys = Object.keys(wanted);
  if (!keys.length) return where;
  monthTabs_().forEach(function (sh) {
    var last = sh.getLastRow();
    if (last < 2) return;
    var idRange = sh.getRange(2, COL.uid + 1, last - 1, 1);
    keys.forEach(function (uid) {
      idRange.createTextFinder(uid).matchEntireCell(true).findAll().forEach(function (cell) {
        var values = sh.getRange(cell.getRow(), 1, 1, NCOL).getValues()[0];
        var match = { sheet: sh, row: cell.getRow(), date: fromSheetDate_(values[COL.date]), updated: Number(values[COL.updated]) || 0 };
        if (!where[uid]) where[uid] = { sheet: sh, row: cell.getRow(), date: match.date, updated: match.updated, matches: [] };
        where[uid].matches.push(match);
        // Keep the newest matching row as the canonical row for an upsert.
        if (match.updated > where[uid].updated) {
          where[uid].sheet = match.sheet; where[uid].row = match.row;
          where[uid].date = match.date; where[uid].updated = match.updated;
        }
      });
    });
  });
  return where;
}

const TOMBSTONE_SHEET = '_BoSipDeleted';

function tombstoneSheet_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(TOMBSTONE_SHEET);
  if (!sh) {
    sh = ss.insertSheet(TOMBSTONE_SHEET);
    sh.getRange(1, 1, 1, 3).setValues([['uid', 'updated', 'deletedAt']]).setFontWeight('bold');
    sh.hideSheet();
  }
  return sh;
}

function tombstones_() {
  var sh = tombstoneSheet_(), last = sh.getLastRow(), map = {};
  if (last < 2) return { sheet: sh, map: map };
  sh.getRange(2, 1, last - 1, 3).getValues().forEach(function (r, i) {
    if (r[0] && Number(r[1]) > 0) map[String(r[0])] = { updated: Number(r[1]), row: i + 2 };
  });
  return { sheet: sh, map: map };
}

function putTombstone_(state, uid, updated) {
  var old = state.map[uid];
  var values = [[uid, updated, Date.now()]];
  if (old) state.sheet.getRange(old.row, 1, 1, 3).setValues(values);
  else {
    var row = state.sheet.getLastRow() + 1;
    state.sheet.getRange(row, 1, 1, 3).setValues(values);
    state.map[uid] = { updated: updated, row: row };
  }
  state.map[uid] = { updated: updated, row: old ? old.row : state.sheet.getLastRow() };
}

function clearTombstone_(state, uid) {
  var old = state.map[uid];
  if (old) state.sheet.getRange(old.row, 1, 1, 3).clearContent();
  delete state.map[uid];
}

/** Reads only one month tab and returns entries for one local calendar day. */
function readDate_(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) throw new Error('Invalid sync date');
  var prev = new Date(iso + 'T00:00:00Z');
  prev.setUTCDate(prev.getUTCDate() - 1);
  var prevIso = prev.toISOString().slice(0, 10);
  var tabNames = {};
  tabNames[tabName_(iso)] = true;
  tabNames[tabName_(prevIso)] = true;
  var rows = [], now = Date.now();
  monthTabs_().forEach(function (sh) {
    if (!tabNames[sh.getName()]) return;
    var last = sh.getLastRow();
    if (last < 2) return;
    // Scan only column A to locate this date and the adjacent-day context rows.
    var dateValues = sh.getRange(2, 1, last - 1, 1).getValues(), matched = [];
    dateValues.forEach(function (cell, i) {
      var date = fromSheetDate_(cell[0]);
      if (date === iso || date === prevIso) matched.push(i + 2);
    });
    var groups = [];
    matched.forEach(function (row) {
      var lastGroup = groups[groups.length - 1];
      if (lastGroup && row === lastGroup.start + lastGroup.count) lastGroup.count++;
      else groups.push({ start: row, count: 1 });
    });
    groups.forEach(function (g) {
      var values = sh.getRange(g.start, 1, g.count, NCOL).getValues();
      var formats = sh.getRange(g.start, COL.ml + 1, g.count, 1).getNumberFormats();
      values.forEach(function (r, i) {
        var date = fromSheetDate_(r[COL.date]), type = String(r[COL.type]).trim();
        if (!date || !type) return;
        var time = fromSheetTime_(r[COL.time]) || '12:00';
        var end = fromSheetTime_(r[COL.end]);
        // Prior-day sleep and preparation records are small context required by the day view.
        if (!includeDateRowForSync_(date, type, iso, prevIso)) return;
        if (!r[COL.uid]) {
          r[COL.uid] = Utilities.getUuid(); r[COL.updated] = now;
          sh.getRange(g.start + i, COL.uid + 1, 1, 2).setValues([[r[COL.uid], r[COL.updated]]]);
        }
        var mlCell = r[COL.ml], approx = /~/.test(String(formats[i][0]));
        if (typeof mlCell === 'string' && /^\s*~\s*\d+/.test(mlCell)) {
          mlCell = Number(mlCell.replace(/[^\d.]/g, '')); approx = true;
          sh.getRange(g.start + i, COL.ml + 1).setValue(mlCell).setNumberFormat(APPROX_FORMAT);
        }
        rows.push({ uid: String(r[COL.uid]), date: date, time: time, type: type, ml: Number(mlCell) || 0,
          updated: Number(r[COL.updated]) || 0, end: end, approx: approx });
      });
    });
  });
  return { rows: rows };
}

/** Server arbitration helpers. Equal timestamps keep the existing server state. */
function shouldApplyUpsert_(incomingUpdated, existingUpdated, hasTombstone) {
  if (hasTombstone) return false;
  return Number(incomingUpdated) > (Number(existingUpdated) || 0);
}
function shouldApplyDelete_(incomingUpdated, existingUpdated, tombstoneUpdated) {
  return Number(incomingUpdated) > Math.max(Number(existingUpdated) || 0, Number(tombstoneUpdated) || 0);
}
function deleteTimestamp_(existingUpdated, tombstoneUpdated, now) {
  return Math.max(Number(now) || Date.now(), (Number(existingUpdated) || 0) + 1, (Number(tombstoneUpdated) || 0) + 1);
}
function includeDateRowForSync_(rowDate, type, selectedDate, previousDate) {
  if (rowDate === selectedDate) return true;
  if (rowDate !== previousDate) return false;
  var kind = classify_(type);
  return kind === 'sleep' || kind === 'prep';
}

function isBottle_(type) { return classify_(type) === 'bottle'; }

const APPROX_FORMAT = '"~"0';
function mlFormat_(u) { return isBottle_(u.type) && u.approx ? APPROX_FORMAT : '0'; }

function applyChanges_(upserts, deletes) {
  var requestedUids = upserts.map(function (u) { return u.uid; }).concat(deletes.map(function (d) { return typeof d === 'string' ? d : d.uid; }));
  var where = findRowsByUid_(requestedUids), tomb = tombstones_();
  var toDelete = [], appends = {}, touched = {};
  function touch(iso) { touched[tabName_(iso)] = true; touched[tabName_(nextDay_(iso))] = true; }
  upserts.forEach(function (u) {
    var uid = String(u.uid || ''), incoming = Number(u.updated) || Date.now();
    if (!uid) return;
    // A tombstone is terminal for this UID. Restoring an entry must create a new UID;
    // this prevents even a clock-skewed stale offline device from resurrecting a deletion.
    var at = where[uid];
    if (!shouldApplyUpsert_(incoming, at ? at.updated : 0, !!tomb.map[uid])) return;
    var row = [toSheetDate_(u.date), u.time, u.type, isBottle_(u.type) ? u.ml : '', uid, incoming, u.end || ''];
    var target = tabName_(u.date);
    touch(u.date);
    if (at && at.date) touch(at.date);
    if (at && at.sheet.getName() === target) {
      // Collapse any duplicate rows sharing this UID while preserving the newest row.
      (at.matches || []).forEach(function (match) {
        if (match.row !== at.row) { toDelete.push(match); if (match.date) touch(match.date); }
      });
      at.sheet.getRange(at.row, 1, 1, NCOL).setValues([row]);
      at.sheet.getRange(at.row, COL.ml + 1).setNumberFormat(mlFormat_(u));
      at.updated = incoming;
    } else {
      if (at) (at.matches && at.matches.length ? at.matches : [at]).forEach(function (match) { toDelete.push(match); if (match.date) touch(match.date); });
      var a = appends[target] = appends[target] || { date: u.date, rows: [], formats: [] };
      a.rows.push(row); a.formats.push([mlFormat_(u)]);
    }
  });
  deletes.forEach(function (item) {
    var uid = typeof item === 'string' ? item : String(item.uid || '');
    if (!uid) return;
    var at = where[uid], oldTomb = tomb.map[uid];
    // Web deletes send a UID string. Ensure the generated delete timestamp wins over
    // the row's Updated value, even when the client/server clocks share the same ms.
    var incoming = typeof item === 'string'
      ? deleteTimestamp_(at ? at.updated : 0, oldTomb ? oldTomb.updated : 0, Date.now())
      : (Number(item.updated) || Date.now());
    // A prior tombstone is authoritative: also clean up any duplicate physical rows
    // left by older versions, without replacing it with an older delete timestamp.
    if (oldTomb) {
      (at && at.matches ? at.matches : at ? [at] : []).forEach(function (match) {
        toDelete.push(match);
        if (match.date) touch(match.date);
      });
      return;
    }
    if (!shouldApplyDelete_(incoming, at ? at.updated : 0, 0)) return;
    if (at) {
      (at.matches && at.matches.length ? at.matches : [at]).forEach(function (match) {
        toDelete.push(match);
        if (match.date) touch(match.date);
      });
    }
    putTombstone_(tomb, uid, incoming);
  });
  Object.keys(touched).forEach(function (name) {
    var m = name.match(MONTH_TAB);
    if (m) touch(m[2] + '-' + ('0' + m[1]).slice(-2) + '-28');
  });
  var bySheet = {};
  toDelete.forEach(function (d) {
    var g = bySheet[d.sheet.getName()] = bySheet[d.sheet.getName()] || { sheet: d.sheet, rows: [] };
    g.rows.push(d.row);
  });
  Object.keys(bySheet).forEach(function (name) {
    var g = bySheet[name], n = dataRowCount_(g.sheet);
    var values = g.sheet.getRange(2, 1, n, NCOL).getValues();
    var mlFormats = g.sheet.getRange(2, COL.ml + 1, n, 1).getNumberFormats();
    var drop = {};
    g.rows.forEach(function (r) { drop[r - 2] = true; });
    var kept = values.filter(function (_, i) { return !drop[i]; });
    var keptFormats = mlFormats.filter(function (_, i) { return !drop[i]; });
    g.sheet.getRange(2, 1, n, NCOL).clearContent();
    if (kept.length) {
      g.sheet.getRange(2, 1, kept.length, NCOL).setValues(kept);
      g.sheet.getRange(2, COL.ml + 1, kept.length, 1).setNumberFormats(keptFormats);
    }
  });
  Object.keys(appends).forEach(function (name) {
    var sh = tabFor_(appends[name].date), rows = appends[name].rows, start = dataRowCount_(sh) + 2;
    sh.getRange(start, 2, rows.length, 1).setNumberFormat('@');
    sh.getRange(start, 7, rows.length, 1).setNumberFormat('@');
    sh.getRange(start, 1, rows.length, NCOL).setValues(rows);
    sh.getRange(start, COL.ml + 1, rows.length, 1).setNumberFormats(appends[name].formats);
  });
  monthTabs_().forEach(function (sh) {
    if (!touched[sh.getName()]) return;
    var n = dataRowCount_(sh);
    if (n > 1) sh.getRange(2, 1, n, NCOL).sort([{ column: 1, ascending: true }, { column: 2, ascending: true }]);
  });
  return touched;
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
  if (/\bpha\b/.test(s)) return 'prep';
  if (/\bngu\b/.test(s)) return 'sleep';
  if (/\bti\s*me\b/.test(s)) return 'breast';
  var pee = /\bte\b/.test(s), poop = /\b(i|ia|cut|phan|phot)\b/.test(s);
  if (pee && poop) return 'both';
  if (poop) return 'poop';
  if (pee) return 'pee';
  return 'bottle';
}

const MONTHLY_SUMMARY_SHEET = 'Monthly';
const LEGACY_MONTHLY_SUMMARY_SHEET = '_BoSipMonthly';
const MONTHLY_SUMMARY_HEADERS = ['Month','Milk avg (ml/day)','Milk days','Pee avg/day','Poop avg/day','Diaper days','Sleep avg (min/day)','Sleep days'];
function monthlySummarySheet_(){
  var ss=SpreadsheetApp.getActive(),sh=ss.getSheetByName(MONTHLY_SUMMARY_SHEET);
  if(!sh){
    var legacy=ss.getSheetByName(LEGACY_MONTHLY_SUMMARY_SHEET);
    if(legacy){legacy.setName(MONTHLY_SUMMARY_SHEET);sh=legacy;}
  }
  if(!sh){sh=ss.insertSheet(MONTHLY_SUMMARY_SHEET);sh.getRange(1,1,1,MONTHLY_SUMMARY_HEADERS.length).setValues([MONTHLY_SUMMARY_HEADERS]).setFontWeight('bold');}
  if(sh.isSheetHidden())sh.showSheet();
  return sh;
}
function monthIso_(name){var m=name.match(MONTH_TAB);return m?m[2]+'-'+('0'+m[1]).slice(-2):'';}
function monthlyAverage_(values){
  var milk=values.filter(function(r){return Number(r[1])>0;});
  var diapers=values.filter(function(r){return Number(r[5])+Number(r[6])>0;});
  var sleeps=values.filter(function(r){return Number(r[4])>0;});
  function avg(rows,index,scale){return rows.length?Math.round(rows.reduce(function(a,r){return a+(Number(r[index])||0);},0)/rows.length*(scale||1)):0;}
  return {milk:avg(milk,1),milkDays:milk.length,pee:avg(diapers,5),poop:avg(diapers,6),diaperDays:diapers.length,sleep:avg(sleeps,4,60),sleepDays:sleeps.length};
}
function writeMonthlySummary_(month,values){
  var sh=monthlySummarySheet_(),last=sh.getLastRow(),row=0;
  if(last>1){sh.getRange(2,1,last-1,1).getValues().some(function(r,i){if(normalizeMonthValue_(r[0])===month){row=i+2;return true;}return false;});}
  var a=monthlyAverage_(values);
  sh.getRange(row||last+1,1,1,MONTHLY_SUMMARY_HEADERS.length).setValues([[month,a.milk,a.milkDays,a.pee,a.poop,a.diaperDays,a.sleep,a.sleepDays]]);
}
function rebuildMonthlySummaries_(onlyTabs){
  var current=Utilities.formatDate(new Date(),tz_(),'yyyy-MM');
  monthTabs_().forEach(function(sh){
    if(onlyTabs&&!onlyTabs[sh.getName()])return;
    var month=monthIso_(sh.getName());if(!month||month>=current)return;
    var n=dataRowCount_(sh),values=n?sh.getRange(2,SUMMARY_COL,n,7).getValues().filter(function(r){return fromSheetDate_(r[0]).slice(0,7)===month;}):[];
    writeMonthlySummary_(month,values);
  });
}
function refreshClosedMonthSummaries_(){
  var current=Utilities.formatDate(new Date(),tz_(),'yyyy-MM'),summary=monthlySummarySheet_(),last=summary.getLastRow(),known={};
  if(last>1)summary.getRange(2,1,last-1,1).getValues().forEach(function(r){var month=normalizeMonthValue_(r[0]);if(month)known[month]=true;});
  var missing={};monthTabs_().forEach(function(sh){var month=monthIso_(sh.getName());if(month&&month<current&&!known[month])missing[sh.getName()]=true;});
  if(Object.keys(missing).length)rebuildMonthlySummaries_(missing);
}
function readChartDays_(startDate,endDate){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(startDate||'')||!/^\d{4}-\d{2}-\d{2}$/.test(endDate||'')||startDate>endDate)throw new Error('Invalid chart range');
  var out=[];
  monthTabs_().forEach(function(sh){
    var month=monthIso_(sh.getName());if(!month||month>endDate.slice(0,7)||month<startDate.slice(0,7))return;
    var n=dataRowCount_(sh);if(!n)return;
    sh.getRange(2,SUMMARY_COL,n,7).getValues().forEach(function(r){
      var date=fromSheetDate_(r[0]);if(date>=startDate&&date<=endDate)out.push({date:date,ml:Number(r[1])||0,bottles:Number(r[2])||0,sleep:Math.round((Number(r[4])||0)*60),pee:Number(r[5])||0,poop:Number(r[6])||0});
    });
  });
  out.sort(function(a,b){return a.date.localeCompare(b.date);});return out;
}
function normalizeMonthValue_(value){
  if(value instanceof Date)return Utilities.formatDate(value,tz_(),'yyyy-MM');
  var s=String(value||'').trim(),m=s.match(/^(\d{4})-(\d{1,2})$/);
  if(m)return m[1]+'-'+('0'+m[2]).slice(-2);
  m=s.match(/^(\d{1,2})[\/.-](\d{4})$/);
  if(m)return m[2]+'-'+('0'+m[1]).slice(-2);
  var parsed=Date.parse(s);
  return isNaN(parsed)?'':Utilities.formatDate(new Date(parsed),tz_(),'yyyy-MM');
}
function readMonthlySummaries_(){
  var sh=monthlySummarySheet_(),last=sh.getLastRow();if(last<2)return [];
  var byMonth={};
  sh.getRange(2,1,last-1,MONTHLY_SUMMARY_HEADERS.length).getValues().forEach(function(r){
    var month=normalizeMonthValue_(r[0]);if(!/^\d{4}-\d{2}$/.test(month))return;
    byMonth[month]={month:month,ml:Number(r[1])||0,mlN:Number(r[2])||0,pee:Number(r[3])||0,poop:Number(r[4])||0,dN:Number(r[5])||0,sleep:Number(r[6])||0,sN:Number(r[7])||0};
  });
  return Object.keys(byMonth).sort().map(function(month){return byMonth[month];});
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

/** Rebuilds the summary of the tabs named in onlyTabs (all month tabs when it is not given). */
function rebuildSummaries_(rows, onlyTabs) {
  var byTab = {};
  function dayOf(date) {
    var tab = byTab[tabName_(date)] = byTab[tabName_(date)] || {};
    return tab[date] || (tab[date] = { ml: 0, approx: false, bottles: 0, breast: 0, sleep: 0, sleepParts: [], pee: 0, poop: 0, lines: {}, order: [] });
  }
  rows.slice().sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); }).forEach(function (r) {
    var d = dayOf(r.date);
    var kind = classify_(r.type);
    var part;
    if (kind === 'sleep') {
      var start = minutesOf_(r.time);
      if (r.end) {
        var end = minutesOf_(r.end);
        if (end >= start) { d.sleepParts.push([start, end]); }
        else { d.sleepParts.push([start, 1440]); dayOf(nextDay_(r.date)).sleepParts.push([0, end]); } // past midnight
      }
      // Sleep gets its own line: "13h-15h30 ngủ" (or "13h ngủ" while still asleep).
      var key = r.time + '#sleep';
      d.lines[key] = [(r.end && r.end !== r.time ? keepTime_(r.time) + '-' + keepTime_(r.end) : keepTime_(r.time)) + ' ngủ'];
      d.order.push(key);
      return;
    }
    else if (kind === 'prep') { part = 'pha sữa'; }
    else if (kind === 'bottle') {
      d.ml += r.ml; d.bottles++; if (r.approx) d.approx = true;
      part = (r.approx ? '~' : '') + r.ml + 'ml';
      if (r.end) { // feeding over a period gets its own line: "15h-16h 130ml"
        var fkey = r.time + '#feed' + d.order.length;
        d.lines[fkey] = [keepTime_(r.time) + '-' + keepTime_(r.end) + ' ' + part];
        d.order.push(fkey);
        return;
      }
    }
    else if (kind === 'breast') { d.breast++; part = breastLabel_(r.type); }
    else {
      if (kind !== 'poop') d.pee++;
      if (kind !== 'pee') d.poop++;
      part = kind === 'pee' ? 'bỉm tè' : kind === 'poop' ? 'bỉm ị' : 'bỉm tè + bỉm ị';
    }
    if (!d.lines[r.time]) { d.lines[r.time] = []; d.order.push(r.time); }
    d.lines[r.time].push(part);
  });

  var rank = function (p) { return p === 'pha sữa' ? -1 : /ml$/.test(p) ? 0 : /^ti mẹ/.test(p) ? 1 : 2; };
  monthTabs_().forEach(function (sh) {
    if (onlyTabs && !onlyTabs[sh.getName()]) return;
    var days = byTab[sh.getName()] || {};
    var out = [SUMMARY_HEADERS];
    var totalFormats = [];
    Object.keys(days).sort().forEach(function (date) {
      var d = days[date];
      // Merge overlapping sleeps so a day never counts the same minute twice.
      d.sleep = 0;
      var ca = -1, cb = -1;
      d.sleepParts.sort(function (x, y) { return x[0] - y[0]; }).forEach(function (p) {
        if (p[0] > cb) { if (cb > ca) d.sleep += cb - ca; ca = p[0]; cb = p[1]; } else if (p[1] > cb) cb = p[1];
      });
      if (cb > ca) d.sleep += cb - ca;
      var note = d.order.map(function (t) {
        if (/#(sleep|feed)/.test(t)) return d.lines[t][0];
        return keepTime_(t) + ' ' + d.lines[t].sort(function (a, b) { return rank(a) - rank(b); }).join(' + ');
      }).join('\n');
      out.push([toSheetDate_(date), d.ml, d.bottles, d.breast, Math.round(d.sleep / 6) / 10, d.pee, d.poop, note]);
      totalFormats.push([d.approx ? APPROX_FORMAT : '0']);
    });
    var maxRows = Math.max(sh.getLastRow(), out.length);
    // Clear H onwards (older versions put the summary in H-N).
    sh.getRange(1, 8, maxRows, SUMMARY_HEADERS.length + 1).clearContent();
    sh.getRange(1, 1, 1, NCOL).setValues([HEADERS]).setFontWeight('bold');
    sh.getRange(2, SUMMARY_COL, Math.max(out.length - 1, 1), 1).setNumberFormat('dd/MM/yyyy');
    sh.getRange(1, SUMMARY_COL + SUMMARY_HEADERS.length - 1, maxRows, 1).setWrap(true);
    sh.getRange(1, SUMMARY_COL, out.length, SUMMARY_HEADERS.length).setValues(out);
    if (totalFormats.length) sh.getRange(2, SUMMARY_COL + 1, totalFormats.length, 1).setNumberFormats(totalFormats);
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

// PAGE-START (generated from page.html by tools/embed_page.py)
const PAGE_HTML = String.raw`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>BoSip</title>
<style>
  :root { --p:#3A6FC4; --pee:#E0A800; --poop:#8D6E63; --sleep:#7E57C2; --breast:#D9694E; --prep:#26A69A; --awake:#F2B630; --bg:#f6f7fb; --card:#fff; --fg:#1b1c1f; --mute:#666; --line:#e3e5ea; }
  @media (prefers-color-scheme: dark) { :root { --p:#9EC2FF; --bg:#121316; --card:#1d1f24; --fg:#e8e9ec; --mute:#a0a3aa; --line:#30333a; } }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  body { margin:0; font:16px -apple-system, system-ui, sans-serif; background:var(--bg); color:var(--fg); padding-bottom:80px; }
  header { display:flex; align-items:center; gap:8px; padding:12px 12px 4px; }
  header h1 { flex:1; text-align:center; font-size:18px; margin:0; }
  button { font:inherit; border:0; border-radius:12px; padding:10px 12px; background:var(--p); color:#fff; cursor:pointer; }
  button.ghost { background:transparent; color:var(--p); border:1px solid var(--line); }
  button.icon { background:transparent; color:var(--fg); font-size:22px; padding:4px 10px; }
  button:disabled { opacity:.35; }
  .card { background:var(--card); border-radius:24px; margin:10px 12px; padding:14px; }
  .label { font-size:13px; color:var(--mute); font-weight:600; }
  .big { font-size:42px; font-weight:800; color:var(--p); text-align:center; }
  .center { text-align:center; }
  .row { display:flex; gap:8px; align-items:center; }
  .row > * { flex:1; }
  .counts { display:flex; justify-content:space-around; margin:8px 0; }
  .counts div { text-align:center; } .counts b { display:block; font-size:30px; }
  .dot { display:inline-block; width:10px; height:10px; border-radius:50%; margin-right:6px; }
  .entry { display:flex; gap:12px; padding:12px 2px; border-bottom:1px solid var(--line); cursor:pointer; }
  .entry .t { width:52px; font-weight:600; white-space:nowrap; flex-shrink:0; }
  .status { font-size:12px; color:var(--mute); text-align:center; min-height:16px; }
  .err { color:#d33; }
  nav { position:fixed; bottom:0; left:0; right:0; display:flex; background:var(--card); border-top:1px solid var(--line); padding-bottom:env(safe-area-inset-bottom); }
  nav button { flex:1; background:transparent; color:var(--mute); border-radius:0; padding:14px 0; }
  nav button.on { color:var(--p); font-weight:700; }
  .fab { position:fixed; right:16px; bottom:76px; border-radius:18px; padding:14px 18px; box-shadow:0 4px 12px rgba(0,0,0,.25); }
  .modal { position:fixed; inset:0; background:rgba(0,0,0,.45); display:flex; align-items:flex-end; justify-content:center; z-index:9; }
  .sheet { background:var(--card); width:100%; max-width:520px; border-radius:20px 20px 0 0; padding:18px 16px calc(18px + env(safe-area-inset-bottom)); }
  .sheet h2 { margin:0 0 12px; font-size:19px; }
  .field { margin:10px 0; } .field label { display:block; font-size:13px; color:var(--mute); margin-bottom:4px; }
  input { font:inherit; width:100%; padding:10px; border-radius:10px; border:1px solid var(--line); background:var(--bg); color:var(--fg); }
  input[type=checkbox] { width:22px; height:22px; vertical-align:middle; }
  .chips { display:flex; flex-wrap:wrap; gap:6px; }
  #ranges { flex-wrap:nowrap; overflow-x:auto; scrollbar-width:none; padding-bottom:4px; }
  #ranges::-webkit-scrollbar { display:none; }
  #ranges .chip { flex:0 0 auto; }
  .chip { background:transparent; color:var(--fg); border:1px solid var(--line); border-radius:20px; padding:8px 12px; }
  .chip.on { background:var(--p); color:#fff; border-color:var(--p); }
  svg text { fill:var(--mute); font-size:10px; }
  .hidden { display:none !important; }
  .li { width:24px; height:24px; flex-shrink:0; }
  .entry { align-items:center; }
  .tile { border-radius:24px; padding:12px 14px 16px 16px; }
  .tile-h { display:flex; align-items:center; gap:12px; min-height:44px; margin-bottom:6px; }
  .tile-h .t { flex:1; font-size:16px; font-weight:600; }
  .badge { width:36px; height:36px; border-radius:50%; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
  .badge svg, .icon2 svg, .pill svg, .dtile svg { width:20px; height:20px; display:block; }
  .icon2 { background:transparent; color:var(--mute); padding:8px; border-radius:50%; }
  .link { background:transparent; color:var(--p); padding:8px 6px; font-weight:600; }
  .tile-b { display:flex; align-items:center; gap:12px; }
  .tile-b .info { flex:1; min-width:0; }
  .bigt { font-size:28px; font-weight:600; line-height:1.25; }
  .sub { color:var(--mute); font-size:14px; }
  .small { font-size:12px; margin-top:6px; }
  .small:empty { display:none; }
  .tick { display:flex; align-items:center; gap:8px; margin-top:10px; font-size:14px; }
  .tick input { accent-color:var(--prep); }
  .pill { display:inline-flex; align-items:center; gap:6px; border-radius:999px; padding:11px 16px; font-weight:600; white-space:nowrap; }
  .bar { height:6px; border-radius:3px; background:var(--line); margin-top:12px; overflow:hidden; }
  .bar i { display:block; height:100%; border-radius:3px; }
  .dtiles { display:flex; gap:12px; }
  .dtile { flex:1; display:flex; align-items:center; gap:10px; border-radius:20px; padding:14px; color:var(--fg); text-align:left; }
  .dtile .info { flex:1; display:flex; flex-direction:column; }
  .dtile b { font-size:26px; font-weight:600; line-height:1.2; }
</style>
</head>
<body>
<div id="login" class="card hidden">
  <h2 id="lTitle">BoSip</h2>
  <div class="field"><label id="lPass">Password</label><input id="pass" type="password" autocomplete="current-password"></div>
  <button id="lBtn" style="width:100%">OK</button>
  <div id="lErr" class="status err"></div>
</div>
<div id="app" class="hidden">
  <div id="viewDay">
    <header>
      <button class="icon" id="prev">‹</button>
      <h1 id="dayTitle"></h1>
      <button class="icon" id="next">›</button>
    </header>
    <div class="status" id="status"></div>
    <div class="card center">
      <div class="label" id="milkLabel"></div>
      <div class="big" id="milkTotal"></div>
      <div id="milkSub"></div>
    </div>
    <div class="card tile">
      <div class="tile-h"><span class="badge" style="background:rgba(38,166,154,.18);color:var(--prep)"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.13 15.13 18 3h-4V2h-4v1H5c-1.1 0-2 .9-2 2v4c0 1.1.9 2 2 2h2.23l.64 4.13C6.74 16.05 6 17.43 6 19v1c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2v-1c0-1.57-.74-2.95-1.87-3.87zM5 9V5h1.31l.62 4H5zm7 10c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm2.29-5H9.72L8.33 5h7.34l-1.38 9z"/></svg></span><span class="t" id="prepLabel"></span><button class="icon2" id="addPrep"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/></svg></button><button class="icon2 hidden" id="deletePrep" aria-label="Delete milk preparation" title="Delete"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg></button></div>
      <div class="tile-b"><div class="info"><div class="bigt" id="prepAt"></div><div class="sub" id="prepUntil"></div></div>
        <button class="pill" id="prepBtn" style="background:rgba(38,166,154,.18);color:var(--prep)"></button></div>
      <div class="bar" id="prepBar"><i></i></div>
      <label class="tick" id="prepTickBox"><input type="checkbox" id="prepTick"> <span id="prepTouched"></span></label>
      <div class="sub small" id="prepRule"></div>
    </div>
    <div class="card tile">
      <div class="tile-h"><span class="badge" id="sleepBadge"></span><span class="t" id="sleepLabel"></span></div>
      <div class="tile-b"><div class="info"><div class="bigt" id="sleepTotal"></div><div class="sub" id="sleepNow"></div></div>
        <button class="pill" id="sleepBtn"></button></div>
    </div>
    <div class="card tile">
      <div class="tile-h"><span class="badge" style="background:rgba(141,110,99,.18);color:var(--poop)"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M14 8v2h-3L8.31 8.82 7 12.75V22H3V12l1.58-4.63A2.003 2.003 0 0 1 7.3 6.18l4.15 1.83L14 8zM8 1c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm1 18h12v-2H9v2zm10.5-3c.83 0 1.5-.67 1.5-1.5s-.67-1.5-1.5-1.5-1.5.67-1.5 1.5.67 1.5 1.5 1.5zM13 12c0-.55-.45-1-1-1H9v2h2v1c0 1.1.9 2 2 2h2c1.1 0 2-.9 2-2v-3h-2v2h-2v-1z"/></svg></span><span class="t" id="diaperLabel"></span><button class="link" data-diaper="both"></button></div>
      <div class="dtiles">
        <button class="dtile" data-diaper="pee" style="background:rgba(224,168,0,.12)"><span style="color:var(--pee)"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2c-5.33 4.55-8 8.48-8 11.8 0 4.98 3.8 8.2 8 8.2s8-3.22 8-8.2c0-3.32-2.67-7.25-8-11.8zM7.83 14c.37 0 .67.26.74.62.41 2.22 2.28 2.98 3.64 2.87.43-.02.79.32.79.75 0 .4-.32.73-.72.75-2.13.13-4.62-1.09-5.19-4.12a.75.75 0 0 1 .74-.87z"/></svg></span><span class="info"><span class="sub" id="peeLabel"></span><b id="peeN"></b></span><span style="color:var(--pee)"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg></span></button>
        <button class="dtile" data-diaper="poop" style="background:rgba(141,110,99,.12)"><span style="color:var(--poop)"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M10 12c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zM6 8c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 8c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12-8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm-4 8c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm4-4c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-4-4c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-4-4c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/></svg></span><span class="info"><span class="sub" id="poopLabel"></span><b id="poopN"></b></span><span style="color:var(--poop)"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg></span></button>
      </div>
    </div>
    <div class="card"><div class="label" id="logLabel"></div><div id="log"></div></div>
    <button class="fab" id="addFeed"></button>
  </div>
  <div id="viewProgress" class="hidden">
    <header><h1 id="progTitle"></h1></header>
    <div class="chips" style="padding:0 12px" id="ranges"></div>
    <div class="card"><div class="label" id="cMilk"></div><div id="sMilk" class="status" style="text-align:left"></div><div id="chMilk"></div></div>
    <div class="card"><div class="label" id="cDiaper"></div><div id="sDiaper" class="status" style="text-align:left"></div><div id="chDiaper"></div></div>
  </div>
  <div id="viewSettings" class="hidden">
    <header><h1 id="setTitle"></h1></header>
    <div class="card"><div class="label" id="langLabel"></div><div class="chips" style="margin-top:8px" id="langs"></div></div>
    <div class="card"><div id="homeTip"></div></div>
    <div class="card"><button class="ghost" id="logout"></button></div>
    <div class="card"><div class="label" id="aboutLabel"></div><div id="aboutText" style="margin-top:6px"></div></div>
  </div>
  <nav><button id="tDay" class="on"></button><button id="tProg"></button><button id="tSet"></button></nav>
</div>
<div id="modal" class="modal hidden"><div class="sheet" id="sheet"></div></div>

<script>
var WEB_VERSION = '4.0.9';
var PAGE_SRC = '__PAGE_SRC__'; // where the server got this page: GitHub or built-in (reason)
var NEEDS_API = 6; // daily summary reads and revision-aware chart cache
var EXEC_URL = '__EXEC_URL__'; // filled in by the script when the page is served
// Storage can be blocked in some embedded/private browsers: fall back to memory.
var store = (function(){ var mem={}; try { localStorage.setItem('bmt_t','1'); localStorage.removeItem('bmt_t'); return localStorage; }
  catch(e) { return { getItem:function(k){return k in mem?mem[k]:null;}, setItem:function(k,v){mem[k]=String(v);}, removeItem:function(k){delete mem[k];} }; } })();
var T = {
  en: { day:'Day', progress:'Progress', settings:'Settings', today:'Today', milkToday:'Milk today', milkDay:'Milk this day',
    bottles:function(n){return n+' bottle'+(n==1?'':'s');}, breasts:function(n){return n+' breastfeed'+(n==1?'':'s');},
    sleep:'Sleep', asleep:function(m){return dur(m)+' asleep';}, since:function(t){return 'Sleeping since '+t;},
    ago:function(d){return d+' ago';}, markSleep:'Asleep now', lastSleep:function(t,a){return 'Last sleep: '+t+' ('+a+' ago)';}, noSleep:'No sleep logged yet.',
    fellAsleep:'Fell asleep now', wokeUp:'Woke up now', addSleep:'+ Add sleep', diapers:'Diapers', pee:'Pee', poop:'Poop', both:'Both',
    log:'Log', nothing:'Nothing logged yet.', addFeeding:'+ Add feeding', editFeeding:'Edit feeding', bottle:'Bottle', breast:'Breast',
    left:'Left', right:'Right', pickSide:'Tick left and/or right', ml:'Amount (ml)', date:'Date', time:'Time', save:'Save', cancel:'Cancel', del:'Delete',
    logDiaper:'Log diaper', editDiaper:'Edit diaper', logSleep:'Log sleep', editSleep:'Edit sleep', start:'Fell asleep', end:'Woke up', still:'Still asleep',
    mlMilk:function(n,a){return (a?'about ':'')+n+' ml milk';}, approx:'About (not exact)', period:'Over a period', until:'Until',
    prep:'Milk prepared', prepNow:'Just made', addPrep:'+ Add time', logPrep:'Log milk prep', editPrep:'Edit milk prep', prepE:'Milk prepared',
    prepAt:function(t){return 'Prepared at '+t;}, touched:function(t){return 'Baby started drinking ('+t+')';}, touchedBox:'Baby started drinking', awake:'Awake', sleepBtn:'Sleep', wakeBtn:'Awake', asleepAgo:function(d){return 'Asleep · '+d+' ago';}, awakeAgo:function(d){return 'Awake · '+d+' ago';}, feedTime:'Finished at', fellE:'Fell asleep', wokeE:function(d){return 'Woke up (slept '+d+')';}, wokeAt:'Woke up at',
    goodUntil:function(t,l){return 'Good until '+t+' ('+l+' left)';}, expired:function(t){return 'Expired at '+t+'.';},
    noPrep:'No bottle prepared recently.', prepRule:'Usable 2h after preparing, or 1h if the baby has started drinking.', bf:function(s){return 'Breastfeed'+(s?' ('+({l:'left',r:'right',b:'left + right'})[s]+')':'');},
    diaperE:function(k){return 'Diaper: '+({pee:'Pee',poop:'Poop',both:'Pee + poop'})[k];},
    sleepE:function(a,b,d){return b===a?'Fell asleep at '+a:b?'Sleep '+a+'–'+b+' ('+d+')':'Sleeping since '+a;},
    loading:'Loading…', saving:'Saving…', synced:function(t){return 'Synced at '+t;}, failed:function(e){return 'Not saved: '+e;}, progressError:function(e){return 'Unable to load progress: '+e;},
    monthly:'Monthly', milkByMonth:'Average milk per day, by month (ml)', diapersByMonth:'Average diapers per day, by month', sleepByMonth:'Average sleep per day, by month',
    monthNote:function(m,v,n){return m+': '+v+' a day ('+n+' logged day'+(n==1?')':'s)');}, peeW:'pee', poopW:'poop', noMonth:'Nothing logged in the last 12 months yet.',
    days:function(n){return n+' days';}, milkPerDay:'Milk per day (ml)', sleepPerDay:'Sleep per day (hours)', diapersPerDay:'Diapers per day',
    milkSum:function(a,n){return n?'Average '+a+' ml/day over '+n+' logged day'+(n==1?'':'s'):'No feedings in this period.';},
    sleepSum:function(a,n){return n?'Average '+dur(a)+' a day over '+n+' logged day'+(n==1?'':'s'):'No sleep logged in this period.';},
    diaperSum:function(p,q,n){return p+' pee, '+q+' poop in the last '+n+' days';},
    language:'Language', password:'Password (SECRET in the script)', wrong:'Wrong password', logout:'Log out on this device',
    homeTip:'iPhone: tap Share > Add to Home Screen to open this like an app. Data is the same Google Sheet the Android app uses.',
    about:'About', aboutText:function(){return 'BoSip web version '+WEB_VERSION+'. Needs internet. Loaded from: '+PAGE_SRC+'.';} },
  vi: { day:'Ngày', progress:'Biểu đồ', settings:'Cài đặt', today:'Hôm nay', milkToday:'Sữa hôm nay', milkDay:'Sữa ngày này',
    bottles:function(n){return n+' cữ bình';}, breasts:function(n){return n+' lần ti mẹ';},
    sleep:'Ngủ', asleep:function(m){return 'Ngủ '+dur(m);}, since:function(t){return 'Đang ngủ từ '+t;},
    ago:function(d){return 'cách đây '+d;}, markSleep:'Ngủ lúc này', lastSleep:function(t,a){return 'Lần ngủ cuối: '+t+' (cách đây '+a+')';}, noSleep:'Chưa ghi giấc ngủ nào.',
    fellAsleep:'Bắt đầu ngủ', wokeUp:'Đã dậy', addSleep:'+ Thêm giấc ngủ', diapers:'Bỉm', pee:'Tè', poop:'Ị', both:'Cả hai',
    log:'Nhật ký', nothing:'Chưa có gì.', addFeeding:'+ Thêm cữ ăn', editFeeding:'Sửa cữ ăn', bottle:'Bình', breast:'Ti mẹ',
    left:'Trái', right:'Phải', pickSide:'Chọn bên trái và/hoặc phải', ml:'Lượng (ml)', date:'Ngày', time:'Giờ', save:'Lưu', cancel:'Hủy', del:'Xóa',
    logDiaper:'Ghi bỉm', editDiaper:'Sửa bỉm', logSleep:'Ghi giấc ngủ', editSleep:'Sửa giấc ngủ', start:'Bắt đầu ngủ', end:'Thức dậy', still:'Vẫn đang ngủ',
    mlMilk:function(n,a){return (a?'khoảng ':'')+n+' ml sữa';}, approx:'Khoảng (không chính xác)', period:'Trong một khoảng thời gian', until:'Đến',
    prep:'Pha sữa', prepNow:'Vừa pha', addPrep:'+ Thêm giờ pha', logPrep:'Ghi giờ pha sữa', editPrep:'Sửa giờ pha sữa', prepE:'Pha sữa',
    prepAt:function(t){return 'Pha lúc '+t;}, touched:function(t){return 'Bé đã uống dở ('+t+')';}, touchedBox:'Bé đã uống dở', awake:'Dậy', sleepBtn:'Ngủ', wakeBtn:'Dậy', asleepAgo:function(d){return 'Đang ngủ · cách đây '+d;}, awakeAgo:function(d){return 'Đã dậy · cách đây '+d;}, feedTime:'Ăn xong lúc', fellE:'Ngủ', wokeE:function(d){return 'Dậy (ngủ '+d+')';}, wokeAt:'Dậy lúc',
    goodUntil:function(t,l){return 'Dùng được đến '+t+' (còn '+l+')';}, expired:function(t){return 'Hết hạn lúc '+t+'. Đổ bỏ.';},
    noPrep:'Gần đây chưa pha bình nào.', prepRule:'Dùng được 2 tiếng sau khi pha, hoặc 1 tiếng nếu bé đã uống dở.', bf:function(s){return 'Ti mẹ'+(s?' ('+({l:'trái',r:'phải',b:'trái + phải'})[s]+')':'');},
    diaperE:function(k){return 'Bỉm: '+({pee:'Tè',poop:'Ị',both:'Tè + ị'})[k];},
    sleepE:function(a,b,d){return b===a?'Ngủ lúc '+a:b?'Ngủ '+a+'–'+b+' ('+d+')':'Đang ngủ từ '+a;},
    loading:'Đang tải…', saving:'Đang lưu…', synced:function(t){return 'Đã đồng bộ lúc '+t;}, failed:function(e){return 'Chưa lưu được: '+e;}, progressError:function(e){return 'Không tải được biểu đồ: '+e;},
    monthly:'Theo tháng', milkByMonth:'Sữa trung bình mỗi ngày theo tháng (ml)', diapersByMonth:'Bỉm trung bình mỗi ngày theo tháng', sleepByMonth:'Giờ ngủ trung bình mỗi ngày theo tháng',
    monthNote:function(m,v,n){return 'Tháng '+m+': '+v+' mỗi ngày ('+n+' ngày có ghi)';}, peeW:'tè', poopW:'ị', noMonth:'Chưa có dữ liệu trong 12 tháng qua.',
    days:function(n){return n+' ngày';}, milkPerDay:'Sữa mỗi ngày (ml)', sleepPerDay:'Giờ ngủ mỗi ngày', diapersPerDay:'Bỉm mỗi ngày',
    milkSum:function(a,n){return n?'Trung bình '+a+' ml/ngày trong '+n+' ngày có ghi':'Chưa có cữ ăn nào trong khoảng này.';},
    sleepSum:function(a,n){return n?'Trung bình '+dur(a)+' mỗi ngày trong '+n+' ngày có ghi':'Chưa ghi giấc ngủ nào.';},
    diaperSum:function(p,q,n){return p+' lần tè, '+q+' lần ị trong '+n+' ngày qua';},
    language:'Ngôn ngữ', password:'Mật khẩu (SECRET trong script)', wrong:'Sai mật khẩu', logout:'Đăng xuất trên máy này',
    homeTip:'iPhone: bấm Chia sẻ > Thêm vào MH chính để mở như một app. Dữ liệu dùng chung Google Sheet với app Android.',
    about:'Thông tin', aboutText:function(){return 'BoSip bản web '+WEB_VERSION+'. Cần có mạng. Nguồn: '+PAGE_SRC+'.';} }
};
var S = { rows: [], date: todayISO(), view: 'day', range: 7, lang: store.getItem('bmt_lang') || ((navigator.language||'').indexOf('vi')===0?'vi':'en'), key: store.getItem('bmt_key') || '' };
function t(){ return T[S.lang]; }
function $(id){ return document.getElementById(id); }
var ICON={awake:'M22.94 12.66c.04-.21.06-.43.06-.66s-.02-.45-.06-.66a4.008 4.008 0 0 0-2.81-3.17 9.114 9.114 0 0 0-2.19-2.91C16.36 3.85 14.28 3 12 3s-4.36.85-5.94 2.26c-.92.81-1.67 1.8-2.19 2.91a3.994 3.994 0 0 0-2.81 3.17c-.04.21-.06.43-.06.66s.02.45.06.66a4.008 4.008 0 0 0 2.81 3.17 8.977 8.977 0 0 0 2.17 2.89C7.62 20.14 9.71 21 12 21s4.38-.86 5.97-2.28c.9-.8 1.65-1.79 2.17-2.89a3.998 3.998 0 0 0 2.8-3.17zM19 14c-.1 0-.19-.02-.29-.03-.2.67-.49 1.29-.86 1.86C16.6 17.74 14.45 19 12 19s-4.6-1.26-5.85-3.17c-.37-.57-.66-1.19-.86-1.86-.1.01-.19.03-.29.03-1.1 0-2-.9-2-2s.9-2 2-2c.1 0 .19.02.29.03.2-.67.49-1.29.86-1.86C7.4 6.26 9.55 5 12 5s4.6 1.26 5.85 3.17c.37.57.66 1.19.86 1.86.1-.01.19-.03.29-.03 1.1 0 2 .9 2 2s-.9 2-2 2zM7.5 14c.76 1.77 2.49 3 4.5 3s3.74-1.23 4.5-3h-9z',bottle:'m3 2 2.01 18.23C5.13 21.23 5.97 22 7 22h10c1.03 0 1.87-.77 1.99-1.77L21 2H3zm9 17c-1.66 0-3-1.34-3-3 0-2 3-5.4 3-5.4s3 3.4 3 5.4c0 1.66-1.34 3-3 3zm6.33-11H5.67l-.44-4h13.53l-.43 4z',breast:'M9 4c0-1.11.89-2 2-2s2 .89 2 2-.89 2-2 2-2-.89-2-2zm7 9a3.285 3.285 0 0 0-2-3c0-1.66-1.34-3-3-3s-3 1.34-3 3v7h2v5h3v-5h3v-4z',sleep:'M12.34 2.02C6.59 1.82 2 6.42 2 12c0 5.52 4.48 10 10 10 3.71 0 6.93-2.02 8.66-5.02-7.51-.25-12.09-8.43-8.32-14.96z',diaper:'M14 8v2h-3L8.31 8.82 7 12.75V22H3V12l1.58-4.63A2.003 2.003 0 0 1 7.3 6.18l4.15 1.83L14 8zM8 1c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm1 18h12v-2H9v2zm10.5-3c.83 0 1.5-.67 1.5-1.5s-.67-1.5-1.5-1.5-1.5.67-1.5 1.5.67 1.5 1.5 1.5zM13 12c0-.55-.45-1-1-1H9v2h2v1c0 1.1.9 2 2 2h2c1.1 0 2-.9 2-2v-3h-2v2h-2v-1z',prep:'M16.13 15.13 18 3h-4V2h-4v1H5c-1.1 0-2 .9-2 2v4c0 1.1.9 2 2 2h2.23l.64 4.13C6.74 16.05 6 17.43 6 19v1c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2v-1c0-1.57-.74-2.95-1.87-3.87zM5 9V5h1.31l.62 4H5zm7 10c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm2.29-5H9.72L8.33 5h7.34l-1.38 9z'};
function icon(n,c){ return '<svg class="li" viewBox="0 0 24 24" fill="currentColor" style="color:'+c+'"><path d="'+ICON[n]+'"/></svg>'; }
function esc(s){ return String(s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
function pad(n){ return ('0'+n).slice(-2); }
function iso(d){ return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); }
function todayISO(){ return iso(new Date()); }
function nowHM(){ var d=new Date(); return pad(d.getHours())+':'+pad(d.getMinutes()); }
function addDays(s,n){ var p=s.split('-'); var d=new Date(+p[0],p[1]-1,+p[2]+n); return iso(d); }
function mins(hm){ var p=hm.split(':'); return +p[0]*60 + +p[1]; }
function dur(m){ return m>=60 ? Math.floor(m/60)+'h'+(m%60?pad(m%60):'') : m+'m'; }
function uid(){ return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'w'+Date.now()+Math.random().toString(16).slice(2); }
function simplify(s){ return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/đ/g,'d'); }
function kind(r){ var s=simplify(r.type);
  if (/\bpha\b/.test(s)) return 'prep';
  if (/\bngu\b/.test(s)) return 'sleep';
  if (/\bti\s*me\b/.test(s)) return 'breast';
  var a=/\bte\b/.test(s), b=/\b(i|ia|cut|phan|phot)\b/.test(s);
  if (a&&b) return 'both'; if (b) return 'poop'; if (a) return 'pee'; return 'bottle'; }
function side(r){ var s=simplify(r.type), l=/\btrai\b/.test(s), rr=/\bphai\b/.test(s); return l&&rr?'b':l?'l':rr?'r':''; }
var TYPE = { bottle:'sữa', pee:'bỉm tè', poop:'bỉm ị', both:'bỉm tè + ị', sleep:'ngủ', prep:'pha sữa' };
function breastType(sd){ return 'ti mẹ' + ({l:' trái', r:' phải', b:' trái + phải'}[sd] || ''); }

/** Minutes of sleep inside the day d (00:00-24:00); ongoing sleep counts until now. */
function sleepOn(d){
  // Intervals in minutes relative to 00:00 of day d, clipped to [0,1440], then merged so overlaps count once.
  var parts=[], today=todayISO(), now=new Date();
  S.rows.forEach(function(r){
    if (kind(r)!=='sleep') return;
    var s=mins(r.time), e;
    if (r.end) { e=mins(r.end); if (e<s) e+=1440; }
    else { if (r.date!==today && r.date!==addDays(today,-1)) return; e=(r.date===today?0:1440)+now.getHours()*60+now.getMinutes(); }
    var off = r.date===d ? 0 : addDays(r.date,1)===d ? -1440 : null;
    if (off===null) return;
    var a=Math.max(0,s+off), b=Math.min(1440,e+off);
    if (b>a) parts.push([a,b]);
  });
  parts.sort(function(x,y){return x[0]-y[0];});
  var total=0, ca=-1, cb=-1;
  parts.forEach(function(p){ if (p[0]>cb){ if(cb>ca) total+=cb-ca; ca=p[0]; cb=p[1]; } else if (p[1]>cb) cb=p[1]; });
  if (cb>ca) total+=cb-ca;
  return total;
}
function stats(d){
  var o={ml:0,approx:false,bottles:0,breast:0,pee:0,poop:0,sleep:sleepOn(d)};
  S.rows.forEach(function(r){ if (r.date!==d) return; var k=kind(r);
    if (k==='bottle'){o.ml+=r.ml;o.bottles++;if(r.approx)o.approx=true;} else if (k==='breast') o.breast++;
    else if (k==='pee') o.pee++; else if (k==='poop') o.poop++; else if (k==='both'){o.pee++;o.poop++;} });
  return o;
}
function ts(r, hm){ var p=r.date.split('-'), t=(hm||r.time).split(':'); return new Date(+p[0],p[1]-1,+p[2],+t[0],+t[1]).getTime(); }
function fmtTime(ms){ var d=new Date(ms); return pad(d.getHours())+':'+pad(d.getMinutes()); }
/** Latest prepared bottle: usable 2h after prep, or 1h after prep once ticked "started drinking" (End column). */
function prepStatus(){
  var preps=S.rows.filter(function(r){return kind(r)==='prep';}).sort(function(a,b){return ts(b)-ts(a);});
  if (!preps.length) return null;
  var r=preps[0], p=ts(r), limit=p+2*3600e3, touched=r.end ? endTs(r) : null;
  return { row:r, prep:p, touched:touched, expires: touched ? p+3600e3 : limit };
}
/** End time of a row; earlier than its start means the next day. */
function endTs(r){ var x=ts(r, r.end); return x < ts(r) ? x + 86400e3 : x; }
function lastSleep(){ var x=S.rows.filter(function(r){return kind(r)==='sleep';}); x.sort(function(a,b){return (b.date+b.time).localeCompare(a.date+a.time);}); return x[0]; }
/** Asleep = the latest sleep has no wake-up time. */
function ongoing(){ var x=lastSleep(); return x && !x.end ? x : null; }

// ---- server ----
/**
 * Talks to the Sheet with a plain HTTPS request to the web app URL (same as the Android app).
 * google.script.run is only a fallback: Safari on iPhone often blocks it ("NetworkError ... HTTP 0").
 */
function call(fn, args, done){
  var body = fn === 'api_load' ? { key: args[0], action: 'load', rev: args[1], date: args[2] } :
    fn === 'api_chart' ? { key: args[0], action: 'chart', startDate: args[1], endDate: args[2], includeMonthly: args[3] !== false } :
    { key: args[0], upserts: args[1], deletes: args[2], date: args[3] };
  var settled=false, fallbackStarted=false, networkTimer=null, scriptTimer=null;
  function finish(res){ if(settled)return; settled=true; if(networkTimer)clearTimeout(networkTimer); if(scriptTimer)clearTimeout(scriptTimer); done(res); }
  function fallback(err){
    if(settled||fallbackStarted)return;
    fallbackStarted=true;
    var message=String(err&&err.message||err||'Network request failed');
    if(!(window.google&&google.script&&google.script.run)){finish({ok:false,error:message});return;}
    scriptTimer=setTimeout(function(){finish({ok:false,error:'Request timed out ('+message+')'});},12000);
    var runner=google.script.run.withSuccessHandler(finish).withFailureHandler(function(e){finish({ok:false,error:String(e&&e.message||e)});});
    runner[fn].apply(runner,args);
  }
  if(window.fetch&&/^https:/.test(EXEC_URL)){
    networkTimer=setTimeout(function(){fallback(new Error('HTTP request timed out'));},10000);
    fetch(EXEC_URL,{method:'POST',redirect:'follow',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(body)})
      .then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json();})
      .then(finish).catch(fallback);
  }else fallback(new Error('Fetch unavailable'));
}
function load(){
  status(t().loading);
  call('api_load', [S.key, store.getItem('bmt_rows') ? (store.getItem('bmt_rev_'+S.date) || '') : '', S.date], function(res){
    if (!res || !res.ok) { if (res && res.error==='wrong key') return showLogin(t().wrong); status(t().failed(res&&res.error||'No response'), true); return; }
    setServerRevision(res.rev);
    if (!res.unchanged) {
      var prev = S.rows.filter(function(r){ return r.date !== S.date && !(kind(r)==='sleep' && r.end && iso(new Date(endTs(r)))===S.date); });
      S.rows = prev.concat(res.rows);
      cacheRows(res.rev, S.date);
      clearChartCaches();
    }
    lastSync=nowHM(); status(t().synced(lastSync)); render();
  });
}
function cacheRows(rev, date){
  try { store.setItem('bmt_rows', JSON.stringify(S.rows)); store.setItem('bmt_rev_'+date, rev || ''); } catch(e) { store.removeItem('bmt_rows'); }
}
function setServerRevision(rev){
  if (rev) { try { store.setItem('bmt_server_rev', rev); } catch(e) {} }
}
function chartCacheKey(range){ return 'bmt_chart_v2_'+range; }
function loadChartCache(range,today){
  try {
    var cached=JSON.parse(store.getItem(chartCacheKey(range))||'null');
    return cached&&cached.endDate===today&&cached.result&&cached.result.ok?cached:null;
  } catch(e) { return null; }
}
function saveChartCache(range,today,result){
  try {
    store.setItem(chartCacheKey(range),JSON.stringify({endDate:today,revision:result.rev||store.getItem('bmt_server_rev')||'',savedAt:Date.now(),result:result}));
  } catch(e) {}
}
function clearChartCaches(){
  [7,15,30,90,365,730].forEach(function(n){ try { store.removeItem(chartCacheKey(n)); } catch(e) {} });
}
function save(upserts, deletes){
  var del={}; (deletes||[]).forEach(function(u){del[u]=1;});
  upserts.forEach(function(u){del[u.uid]=1;});
  S.rows = S.rows.filter(function(r){return !del[r.uid];}).concat(upserts);
  clearChartCaches();
  render(); status(t().saving);
  call('api_save', [S.key, upserts, deletes||[], S.date], function(res){
    if (!res || !res.ok) { status(t().failed(res&&res.error||'No response'), true); return; }
    setServerRevision(res.rev);
    var other = S.rows.filter(function(r){ return r.date !== S.date && !(kind(r)==='sleep' && r.end && iso(new Date(endTs(r)))===S.date); });
    S.rows = other.concat(res.rows); cacheRows(res.rev, S.date); lastSync=nowHM(); status(t().synced(lastSync)); render();
  });
}
var lastSync='';
function status(msg, err){ var el=$('status'); el.textContent=msg; el.className='status'+(err?' err':''); }
function row(date,time,type,ml,end,id,approx){ return {uid:id||uid(), date:date, time:time, type:type, ml:ml||0, end:end||'', approx:!!approx, updated:Date.now()}; }

// ---- rendering ----
function render(){
  var L=t(), d=S.date, st=stats(d), isToday = d===todayISO();
  document.documentElement.lang = S.lang;
  $('tDay').textContent=L.day; $('tProg').textContent=L.progress; $('tSet').textContent=L.settings;
  ['Day','Progress','Settings'].forEach(function(v){ $('view'+v).classList.toggle('hidden', S.view!==v.toLowerCase()); });
  $('tDay').className=S.view==='day'?'on':''; $('tProg').className=S.view==='progress'?'on':''; $('tSet').className=S.view==='settings'?'on':'';
  // day
  var p=d.split('-');
  $('dayTitle').textContent = isToday ? L.today : new Date(+p[0],p[1]-1,+p[2]).toLocaleDateString(S.lang==='vi'?'vi-VN':'en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'});
  $('next').disabled = isToday;
  $('milkLabel').textContent = isToday?L.milkToday:L.milkDay; $('milkTotal').textContent = (st.approx?'~':'')+st.ml+' ml';
  var latestPs=prepStatus(), ps=latestPs, now=Date.now(); if (ps && now-ps.expires>6*3600e3) ps=null;
  $('prepLabel').textContent=L.prep; $('prepRule').textContent=L.prepRule; $('deletePrep').classList.toggle('hidden', !latestPs); $('deletePrep').title=L.del;
  $('prepAt').textContent = ps ? fmtTime(ps.prep) : '';
  $('prepRule').textContent = ps ? '' : L.prepRule;
  $('prepBar').classList.toggle('hidden', !ps);
  if (ps){ var fr=Math.max(0,Math.min(1,(ps.expires-now)/Math.max(1,ps.expires-ps.prep))); var bi=$('prepBar').firstChild; bi.style.width=(fr*100)+'%'; bi.style.background=fr>0?'var(--prep)':'#d33'; }
  $('prepTickBox').classList.toggle('hidden', !ps); $('prepTick').checked = !!(ps && ps.touched);
  $('prepTouched').textContent = ps && ps.touched ? L.touched(fmtTime(ps.touched)) : L.touchedBox;
  var pu=$('prepUntil');
  if (!ps) { pu.textContent=L.noPrep; pu.style.color=''; }
  else if (now<ps.expires){ pu.textContent=L.goodUntil(fmtTime(ps.expires), dur(Math.floor((ps.expires-now)/60000)+1)); pu.style.color='var(--prep)'; }
  else { pu.textContent=L.expired(fmtTime(ps.expires)); pu.style.color='#d33'; }
  $('prepBtn').innerHTML='<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg>'+esc(L.prepNow); $('prepBtn').classList.toggle('hidden', !isToday); $('addPrep').title=L.addPrep;
  $('milkSub').textContent = L.bottles(st.bottles) + (st.breast? ', '+L.breasts(st.breast):'');
  // Sleep card is a toggle: asleep (an unfinished sleep) or awake since the last sleep ended.
  var ls=lastSleep(), og=ongoing(), since = og ? ts(og) : ls ? (ls.end ? endTs(ls) : ts(ls)) : null;
  $('sleepLabel').textContent = (og || !ls) ? L.sleep : L.awake;
  var bd=$('sleepBadge'); bd.innerHTML = og || !ls ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.34 2.02C6.59 1.82 2 6.42 2 12c0 5.52 4.48 10 10 10 3.71 0 6.93-2.02 8.66-5.02-7.51-.25-12.09-8.43-8.32-14.96z"/></svg>' : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M22.94 12.66c.04-.21.06-.43.06-.66s-.02-.45-.06-.66a4.008 4.008 0 0 0-2.81-3.17 9.114 9.114 0 0 0-2.19-2.91C16.36 3.85 14.28 3 12 3s-4.36.85-5.94 2.26c-.92.81-1.67 1.8-2.19 2.91a3.994 3.994 0 0 0-2.81 3.17c-.04.21-.06.43-.06.66s.02.45.06.66a4.008 4.008 0 0 0 2.81 3.17 8.977 8.977 0 0 0 2.17 2.89C7.62 20.14 9.71 21 12 21s4.38-.86 5.97-2.28c.9-.8 1.65-1.79 2.17-2.89a3.998 3.998 0 0 0 2.8-3.17zM19 14c-.1 0-.19-.02-.29-.03-.2.67-.49 1.29-.86 1.86C16.6 17.74 14.45 19 12 19s-4.6-1.26-5.85-3.17c-.37-.57-.66-1.19-.86-1.86-.1.01-.19.03-.29.03-1.1 0-2-.9-2-2s.9-2 2-2c.1 0 .19.02.29.03.2-.67.49-1.29.86-1.86C7.4 6.26 9.55 5 12 5s4.6 1.26 5.85 3.17c.37.57.66 1.19.86 1.86.1-.01.19-.03.29-.03 1.1 0 2 .9 2 2s-.9 2-2 2zM7.5 14c.76 1.77 2.49 3 4.5 3s3.74-1.23 4.5-3h-9z"/></svg>';
  bd.style.background = og || !ls ? 'rgba(126,87,194,.18)' : 'rgba(242,182,48,.20)'; bd.style.color = og || !ls ? 'var(--sleep)' : 'var(--awake)';
  if (since){ var sd=new Date(since), sIso=iso(sd);
    $('sleepTotal').textContent = fmtTime(since)+(sIso===todayISO()?'':' · '+sd.getDate()+'/'+(sd.getMonth()+1));
    var ago=dur(Math.max(0,Math.round((Date.now()-since)/60000)));
    $('sleepNow').textContent = og ? L.asleepAgo(ago) : L.awakeAgo(ago);
  } else { $('sleepTotal').textContent=''; $('sleepNow').textContent=L.noSleep; }
  var sb=$('sleepBtn');
  sb.innerHTML = og ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m6.76 4.84-1.8-1.79-1.41 1.41 1.79 1.79zM1 10.5h3v2H1zM11 .55h2V3.5h-2zm8.04 2.495 1.408 1.407-1.79 1.79-1.407-1.408zm-1.8 15.115 1.79 1.8 1.41-1.41-1.8-1.79zM20 10.5h3v2h-3zm-8-5c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6-2.69-6-6-6zm0 10c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4zm-1 4h2v2.95h-2zm-7.45-.96 1.41 1.41 1.79-1.8-1.41-1.41z"/></svg>'+esc(L.wakeBtn) : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.34 2.02C6.59 1.82 2 6.42 2 12c0 5.52 4.48 10 10 10 3.71 0 6.93-2.02 8.66-5.02-7.51-.25-12.09-8.43-8.32-14.96z"/></svg>'+esc(L.sleepBtn);
  sb.style.background = og ? 'rgba(242,182,48,.20)' : 'rgba(126,87,194,.18)'; sb.style.color = og ? 'var(--awake)' : 'var(--sleep)';
  $('diaperLabel').textContent=L.diapers; $('peeLabel').textContent=L.pee; $('poopLabel').textContent=L.poop;
  $('peeN').textContent=st.pee; $('poopN').textContent=st.poop;
  document.querySelector('.link[data-diaper]').textContent='+ '+L.both;
  $('logLabel').textContent=L.log; $('addFeed').textContent=L.addFeeding; $('addFeed').classList.toggle('hidden', S.view!=='day');
  // Each sleep gives two lines: "fell asleep" on its start, "woke up" on its end (deleting that one = still asleep).
  var items=S.rows.filter(function(r){return r.date===d;}).map(function(r){return {r:r, t:r.time};});
  S.rows.forEach(function(r){ if (kind(r)==='sleep' && r.end && iso(new Date(endTs(r)))===d) items.push({r:r, t:r.end, wake:true}); });
  items.sort(function(a,b){return b.t.localeCompare(a.t) || (b.wake?1:0)-(a.wake?1:0);});
  $('log').innerHTML = items.length ? items.map(function(it){
    var r=it.r, k=kind(r), txt, color;
    if (it.wake) return '<div class="entry" data-uid="'+esc(r.uid)+'" data-wake="1"><span class="t">'+esc(r.end)+'</span>'+icon('awake','var(--awake)')+'<span>'+esc(L.wokeE(dur(Math.round((endTs(r)-ts(r))/60000))))+'</span></div>';
    if (k==='bottle'){txt=L.mlMilk(r.ml,r.approx);color='var(--p)';}
    else if (k==='prep'){txt=L.prepE;color='var(--mute)';}
    else if (k==='breast'){txt=L.bf(side(r));color='var(--breast)';}
    else if (k==='sleep'){txt=L.fellE;color='var(--sleep)';}
    else {txt=L.diaperE(k);color=k==='pee'?'var(--pee)':'var(--poop)';}
    return '<div class="entry" data-uid="'+esc(r.uid)+'"><span class="t"'+(k==='bottle'&&r.end?' style="width:110px"':'')+'>'+esc(r.time+(k==='bottle'&&r.end?'–'+r.end:''))+'</span>'+icon(k==='pee'||k==='poop'||k==='both'?'diaper':k, color)+'<span>'+esc(txt)+'</span></div>';
  }).join('') : '<div class="status" style="text-align:left">'+L.nothing+'</div>';
  // progress
  $('progTitle').textContent=L.progress;
  $('ranges').innerHTML=[7,15,30,90,365,730].map(function(n){return '<button class="chip'+(S.range===n?' on':'')+'" data-range="'+n+'">'+rangeLabel(n)+'</button>';}).join('');
  if (S.view==='progress') renderProgress();
  // settings
  $('setTitle').textContent=L.settings; $('langLabel').textContent=L.language;
  $('langs').innerHTML=[['en','English'],['vi','Tiếng Việt']].map(function(x){return '<button class="chip'+(S.lang===x[0]?' on':'')+'" data-lang="'+x[0]+'">'+x[1]+'</button>';}).join('');
  $('homeTip').textContent=L.homeTip; $('logout').textContent=L.logout;
  $('aboutLabel').textContent=L.about; $('aboutText').textContent=L.aboutText();
}
var chartRequest=0;
function progressLoadError(res){
  var message=res&&res.error?res.error:'No response from server';
  var text=t().progressError(message);
  $('sMilk').textContent=text;$('sDiaper').textContent=text;
  $('chMilk').innerHTML='';$('chDiaper').innerHTML='';
}
function renderMonthlyRange(monthCount){
  var L=t(),today=todayISO(),p=today.split('-'),first=iso(new Date(+p[0],+p[1]-monthCount+1,1)),range=S.range,request=++chartRequest,cached=loadChartCache(range,today);
  $('cMilk').textContent=L.milkByMonth;$('cDiaper').textContent=L.diapersByMonth;
  if(cached) renderMonthlyChart(monthCount,today,cached.result);
  else { $('sMilk').textContent=L.loading;$('sDiaper').textContent=L.loading;$('chMilk').innerHTML='';$('chDiaper').innerHTML=''; }
  call('api_chart',[S.key,first,today,true],function(res){
    if(request!==chartRequest)return;
    if(!res||!res.ok){if(!cached)progressLoadError(res);else status(t().progressError(res&&res.error||'No response'),true);return;}
    setServerRevision(res.rev);saveChartCache(range,today,res);renderMonthlyChart(monthCount,today,res);
  });
}
function renderMonthlyChart(monthCount,today,res){
  var L=t(),p=today.split('-'),monthMap={};
  (res.monthly||[]).forEach(function(m){if(m.month)monthMap[m.month]=m;});
  var months=[];
  for(var i=0;i<monthCount;i++){
    var d=new Date(+p[0],+p[1]-monthCount+i,1),key=d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2);
    months.push(monthMap[key]||{month:key,ml:0,mlN:0,pee:0,poop:0,dN:0});
  }
  var lab=function(x){var q=x.split('-');return (+q[1])+'/'+q[0].slice(2);};
  var ten=function(v){return v%10?(v/10).toFixed(1):String(v/10);};
  var c=months[months.length-1],cn=lab(c.month+'-01'),ds=months.map(function(m){return m.month+'-01';});
  $('sMilk').textContent=L.monthNote(cn,c.ml+' ml',c.mlN);
  $('chMilk').innerHTML=chart(ds,[months.map(function(m){return m.ml;})],['var(--p)'],0,function(v){return v;},lab,true);
  $('sDiaper').textContent=L.monthNote(cn,ten(c.pee)+' '+L.peeW+', '+ten(c.poop)+' '+L.poopW,c.dN);
  $('chDiaper').innerHTML=chart(ds,[months.map(function(m){return m.pee;}),months.map(function(m){return m.poop;})],['var(--pee)','var(--poop)'],0,ten,lab,true);
}
function rangeLabel(n){
  var vi=S.lang==='vi';
  return ({7:vi?'7 ngày':'7 days',15:vi?'15 ngày':'15 days',30:vi?'1 tháng':'1 month',90:vi?'3 tháng':'3 months',365:vi?'1 năm':'1 year',730:vi?'2 năm':'2 years'})[n]||String(n);
}
function renderProgress(){
  if(S.range===90||S.range>=365)return renderMonthlyRange(S.range===90?3:S.range===365?12:24);
  var L=t(),days=[],today=todayISO(),range=S.range,request=++chartRequest,cached=loadChartCache(range,today);
  for(var i=range-1;i>=0;i--)days.push(addDays(today,-i));
  $('cMilk').textContent=L.milkPerDay;$('cDiaper').textContent=L.diapersPerDay;
  if(cached) renderDailyChart(range,days,cached.result);
  else { $('sMilk').textContent=L.loading;$('sDiaper').textContent=L.loading;$('chMilk').innerHTML='';$('chDiaper').innerHTML=''; }
  call('api_chart',[S.key,days[0],days[days.length-1],false],function(res){
    if(request!==chartRequest)return;
    if(!res||!res.ok){if(!cached)progressLoadError(res);else status(t().progressError(res&&res.error||'No response'),true);return;}
    setServerRevision(res.rev);saveChartCache(range,today,res);renderDailyChart(range,days,res);
  });
}
function renderDailyChart(range,days,res){
  var L=t(),byDate={};(res.daily||[]).forEach(function(r){byDate[r.date]=r;});
  var st=days.map(function(d){var r=byDate[d]||{};return {ml:r.ml||0,pee:r.pee||0,poop:r.poop||0};});
  var fed=st.filter(function(s){return s.ml>0;});
  var avgMl=fed.length?Math.round(fed.reduce(function(a,s){return a+s.ml;},0)/fed.length):0;
  $('sMilk').textContent=L.milkSum(avgMl,fed.length);
  $('chMilk').innerHTML=chart(days,[st.map(function(s){return s.ml;})],['var(--p)'],avgMl,function(v){return v;});
  var pe=st.reduce(function(a,s){return a+s.pee;},0),po=st.reduce(function(a,s){return a+s.poop;},0);
  $('sDiaper').textContent=L.diaperSum(pe,po,range);
  $('chDiaper').innerHTML=chart(days,[st.map(function(s){return s.pee;}),st.map(function(s){return s.poop;})],['var(--pee)','var(--poop)'],0,function(v){return v;});
}
function chart(days, series, colors, avg, fmt, lab, showAll){
  var W=340,H=190,L=34,B=18,Tp=12, cw=W-L, ch=H-B-Tp;
  var max=Math.max.apply(null,[avg].concat(series.map(function(s){return Math.max.apply(null,s);})));
  max = max<=0?4:Math.ceil(max/4/ (max>100?50:max>20?5:1))*4*(max>100?50:max>20?5:1);
  var slot=cw/days.length, gw=slot*0.7, bw=gw/series.length, out='<svg viewBox="0 0 '+W+' '+H+'" width="100%">';
  for (var g=0; g<=4; g++){ var y=Tp+ch-ch*g/4; out+='<line x1="'+L+'" x2="'+W+'" y1="'+y+'" y2="'+y+'" stroke="var(--line)"/><text x="'+(L-4)+'" y="'+(y+3)+'" text-anchor="end">'+fmt(Math.round(max*g/4))+'</text>'; }
  var every=showAll?1:Math.max(1,Math.ceil(days.length/7));
  days.forEach(function(d,i){
    var x0=L+slot*i+(slot-gw)/2;
    series.forEach(function(s,j){ var v=s[i]; if(!v) return; var h=ch*v/max;
      out+='<rect x="'+(x0+bw*j+1)+'" y="'+(Tp+ch-h)+'" width="'+Math.max(1,bw-2)+'" height="'+h+'" rx="3" fill="'+colors[j]+'"/>';
      if (showAll||days.length<=14) out+='<text x="'+(x0+bw*j+bw/2)+'" y="'+(Tp+ch-h-2)+'" text-anchor="middle" style="font-size:8px">'+fmt(v)+'</text>'; });
    if ((days.length-1-i)%every===0){ var p=d.split('-'); out+='<text x="'+(L+slot*i+slot/2)+'" y="'+(H-3)+'" text-anchor="middle">'+(lab?lab(d):(+p[2])+'/'+(+p[1]))+'</text>'; }
  });
  if (avg>0){ var ya=Tp+ch-ch*avg/max; out+='<line x1="'+L+'" x2="'+W+'" y1="'+ya+'" y2="'+ya+'" stroke="var(--breast)" stroke-width="2" stroke-dasharray="6 5"/>'; }
  return out+'</svg>';
}

// ---- dialogs ----
function openSheet(html){ $('sheet').innerHTML=html; $('modal').classList.remove('hidden'); }
function closeSheet(){ $('modal').classList.add('hidden'); }
function dateTimeFields(date,time,label){ var L=t(); return '<div class="row"><div class="field"><label>'+L.date+'</label><input type="date" id="fDate" value="'+date+'"></div><div class="field"><label>'+(label||L.time)+'</label><input type="time" id="fTime" value="'+time+'"></div></div>'; }
function buttons(canDelete){ var L=t(); return '<div class="row" style="margin-top:14px">'+(canDelete?'<button class="ghost" id="fDel" style="color:#d33">'+L.del+'</button>':'')+'<button class="ghost" id="fCancel">'+L.cancel+'</button><button id="fSave">'+L.save+'</button></div>'; }
function defaults(){ return S.date===todayISO() ? nowHM() : '12:00'; }

function feedDialog(r){
  var L=t(), isNew=!r, k=r?kind(r):'bottle', sd=r?side(r):'';
  var oldNoSide = r && k==='breast' && !sd;
  openSheet('<h2>'+(isNew?L.addFeeding.replace('+ ',''):L.editFeeding)+'</h2>'+
    '<div class="chips"><button class="chip'+(k!=='breast'?' on':'')+'" id="fBottle">'+L.bottle+'</button><button class="chip'+(k==='breast'?' on':'')+'" id="fBreast">'+L.breast+'</button></div>'+
    '<div id="fMlBox" class="field"><label>'+L.ml+'</label><input type="number" inputmode="numeric" id="fMl" value="'+(r&&k==='bottle'?r.ml:'')+'">'+
      '<div class="chips" style="margin-top:8px">'+[30,60,90,120,150,180].map(function(n){return '<button class="chip" data-ml="'+n+'">'+n+'</button>';}).join('')+'</div>'+
      '<div class="field"><label><input type="checkbox" id="fApprox"'+(r&&r.approx?' checked':'')+'> '+L.approx+'</label></div></div>'+
    '<div id="fSideBox" class="field"><label><input type="checkbox" id="fL"'+(sd==='l'||sd==='b'?' checked':'')+'> '+L.left+'</label> <label><input type="checkbox" id="fR"'+(sd==='r'||sd==='b'?' checked':'')+'> '+L.right+'</label><div class="status err" style="text-align:left" id="fSideErr"></div></div>'+
    dateTimeFields(r?r.date:S.date, r?r.time:defaults()) +
    '<div id="fPeriodBox"><div class="field"><label><input type="checkbox" id="fPeriod"'+(r&&r.end?' checked':'')+'> '+L.period+'</label></div>'+
    '<div class="field" id="fUntilBox"><label>'+L.until+'</label><input type="time" id="fUntil" value="'+(r&&r.end?r.end:'')+'"></div></div>' + buttons(!isNew));
  var breast = k==='breast';
  function per(){ $('fUntilBox').classList.toggle('hidden', !$('fPeriod').checked); $('fTime').previousSibling.textContent = (!breast && $('fPeriod').checked) ? L.time : L.feedTime; }
  $('fPeriod').onchange=per; per();
  function mode(){ $('fBottle').className='chip'+(breast?'':' on'); $('fBreast').className='chip'+(breast?' on':''); $('fMlBox').classList.toggle('hidden',breast); $('fSideBox').classList.toggle('hidden',!breast); $('fPeriodBox').classList.toggle('hidden',breast); per(); }
  mode();
  $('fBottle').onclick=function(){breast=false;mode();}; $('fBreast').onclick=function(){breast=true;mode();};
  document.querySelectorAll('[data-ml]').forEach(function(b){ b.onclick=function(){ $('fMl').value=b.getAttribute('data-ml'); }; });
  wire(r, function(){
    var date=$('fDate').value, time=$('fTime').value; if(!date||!time) return false;
    if (breast){ var l=$('fL').checked, rr=$('fR').checked, s=l&&rr?'b':l?'l':rr?'r':'';
      if (!s && !oldNoSide){ $('fSideErr').textContent=L.pickSide; return false; }
      return row(date,time,breastType(s),0,'',r&&r.uid); }
    var ml=parseInt($('fMl').value,10); if(!(ml>0&&ml<=2000)) { $('fMl').focus(); return false; }
    var until = $('fPeriod').checked ? $('fUntil').value : '';
    return row(date,time,TYPE.bottle,ml,until,r&&r.uid,$('fApprox').checked);
  });
}
function diaperDialog(r, preset){
  var L=t(), k=r?kind(r):preset;
  openSheet('<h2>'+(r?L.editDiaper:L.logDiaper)+'</h2><div class="chips">'+['pee','poop','both'].map(function(x){return '<button class="chip'+(k===x?' on':'')+'" data-k="'+x+'">'+({pee:L.pee,poop:L.poop,both:L.pee+' + '+L.poop})[x]+'</button>';}).join('')+'</div>'+
    dateTimeFields(r?r.date:S.date, r?r.time:defaults()) + buttons(!!r));
  document.querySelectorAll('[data-k]').forEach(function(b){ b.onclick=function(){ k=b.getAttribute('data-k'); document.querySelectorAll('[data-k]').forEach(function(c){c.className='chip'+(c===b?' on':'');}); }; });
  wire(r, function(){ var date=$('fDate').value, time=$('fTime').value; if(!date||!time) return false; return row(date,time,TYPE[k],0,'',r&&r.uid); });
}
function wakeDialog(r){
  var L=t();
  openSheet('<h2>'+L.wokeAt+'</h2><div class="field"><label>'+L.wokeAt+'</label><input type="time" id="fTime" value="'+r.end+'"></div>'+
    '<div class="status" style="text-align:left">'+esc(L.fellE+' '+r.time)+'</div>'+buttons(true));
  $('fCancel').onclick=closeSheet;
  $('fSave').onclick=function(){ var v=$('fTime').value; if(!v) return; closeSheet(); save([row(r.date,r.time,TYPE.sleep,0,v,r.uid)],[]); };
  $('fDel').onclick=function(){ closeSheet(); save([row(r.date,r.time,TYPE.sleep,0,'',r.uid)],[]); }; // still asleep
}
function sleepDialog(r){
  var L=t(), start=r?r.time:defaults();
  var endDefault = r&&r.end ? r.end : (function(){ var m=(mins(start)+60)%1440; return pad(Math.floor(m/60))+':'+pad(m%60); })();
  openSheet('<h2>'+(r?L.editSleep:L.logSleep)+'</h2>'+dateTimeFields(r?r.date:S.date, start, L.start)+
    '<div class="field"><label><input type="checkbox" id="fStill"'+(r&&!r.end?' checked':'')+'> '+L.still+'</label></div>'+
    '<div class="field" id="fEndBox"><label>'+L.end+'</label><input type="time" id="fEnd" value="'+endDefault+'"></div>'+buttons(!!r));
  function upd(){ $('fEndBox').classList.toggle('hidden', $('fStill').checked); }
  $('fStill').onchange=upd; upd();
  wire(r, function(){ var date=$('fDate').value, time=$('fTime').value; if(!date||!time) return false;
    return row(date,time,TYPE.sleep,0,$('fStill').checked?'':$('fEnd').value,r&&r.uid); });
}
function prepDialog(r){
  var L=t();
  openSheet('<h2>'+(r?L.editPrep:L.logPrep)+'</h2>'+dateTimeFields(r?r.date:S.date, r?r.time:defaults())+'<div class="status" style="text-align:left">'+L.prepRule+'</div>'+buttons(!!r));
  wire(r, function(){ var date=$('fDate').value, time=$('fTime').value; if(!date||!time) return false; return row(date,time,TYPE.prep,0,r?r.end:'',r&&r.uid); });
}
function wire(r, build){
  $('fCancel').onclick=closeSheet;
  $('fSave').onclick=function(){ var x=build(); if(!x) return; closeSheet(); save([x],[]); };
  if ($('fDel')) $('fDel').onclick=function(){ closeSheet(); save([],[r.uid]); };
}

// ---- events ----
function showLogin(err){ $('app').classList.add('hidden'); $('login').classList.remove('hidden'); $('lPass').textContent=t().password; $('lErr').textContent=err||''; }
$('lBtn').onclick=function(){ S.rows=[]; clearChartCaches(); store.removeItem('bmt_rows'); store.removeItem('bmt_rev'); store.removeItem('bmt_server_rev'); S.key=$('pass').value.trim(); store.setItem('bmt_key',S.key); $('login').classList.add('hidden'); $('app').classList.remove('hidden'); load(); };
$('prev').onclick=function(){ S.date=addDays(S.date,-1); render(); load(); };
$('next').onclick=function(){ if (S.date<todayISO()) { S.date=addDays(S.date,1); render(); load(); } };
$('tDay').onclick=function(){ S.view='day'; render(); };
$('tProg').onclick=function(){ S.view='progress'; render(); };
$('tSet').onclick=function(){ S.view='settings'; render(); };
$('addFeed').onclick=function(){ feedDialog(null); };
$('sleepBtn').onclick=function(){ var og=ongoing();
  if (og) save([row(og.date,og.time,TYPE.sleep,0,nowHM(),og.uid)],[]);
  else save([row(todayISO(),nowHM(),TYPE.sleep,0,'')],[]); };
$('prepTick').onchange=function(){ var ps=prepStatus(); if(!ps) return; var r=ps.row;
  save([row(r.date,r.time,TYPE.prep,0,this.checked?nowHM():'',r.uid)],[]); };
document.querySelectorAll('[data-diaper]').forEach(function(b){ b.onclick=function(){ diaperDialog(null,b.getAttribute('data-diaper')); }; });
$('log').onclick=function(e){ var el=e.target.closest('.entry'); if(!el) return; var r=S.rows.filter(function(x){return x.uid===el.getAttribute('data-uid');})[0]; if(!r) return;
  if (el.getAttribute('data-wake')) return wakeDialog(r);
  var k=kind(r); if (k==='bottle'||k==='breast') feedDialog(r); else if (k==='sleep') sleepDialog(r); else if (k==='prep') prepDialog(r); else diaperDialog(r); };
$('prepBtn').onclick=function(){ save([row(todayISO(),nowHM(),TYPE.prep,0,'')],[]); };
$('addPrep').onclick=function(){ prepDialog(null); };
$('deletePrep').onclick=function(){ var latest=prepStatus(); if(latest) save([],[latest.row.uid]); };
setInterval(function(){ if (S.view==='day' && !document.hidden) render(); }, 30000);
$('ranges').onclick=function(e){ var n=e.target.getAttribute('data-range'); if(n){ S.range=+n; render(); } };
$('langs').onclick=function(e){ var l=e.target.getAttribute('data-lang'); if(l){ S.lang=l; store.setItem('bmt_lang',l); if (lastSync) status(t().synced(lastSync)); render(); } };
$('logout').onclick=function(){ clearChartCaches(); store.removeItem('bmt_key'); store.removeItem('bmt_rows'); store.removeItem('bmt_rev'); store.removeItem('bmt_server_rev'); S.key=''; S.rows=[]; showLogin(); };
$('modal').onclick=function(e){ if (e.target===$('modal')) closeSheet(); };
document.addEventListener('visibilitychange', function(){ if (!document.hidden && S.key) load(); });

if (S.key) { try { S.rows = JSON.parse(store.getItem('bmt_rows') || '[]') || []; } catch(e) { S.rows = []; }
  $('app').classList.remove('hidden'); render(); load(); } else showLogin();
</script>
</body>
</html>
`;
// PAGE-END
