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
 *
 * Solid food (ăn dặm) has its own tab, "Ăn dặm", shared by all months: one row per meal, one column per item.
 * You can edit or add rows there by hand too; leave id and Updated empty.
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
    return json_(withLock_(function () { return { ok: true, rows: readAll_().rows, solids: solidRows_() }; }));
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
var API_VERSION = 7; // solid food (ăn dặm) tab, suggestions and chart data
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

function chartCacheKey_(revision, monthlyMode, startDate, endDate) {
  return 'chart_v7_' + revision + '_' + (monthlyMode ? 'm' : 'd') + '_' + startDate + '_' + endDate;
}
function api_chart(key, startDate, endDate, includeMonthly) {
  if (key !== SECRET) return { ok: false, error: 'wrong key' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate || '') || !/^\d{4}-\d{2}-\d{2}$/.test(endDate || '') || startDate > endDate) return { ok: false, error: 'Invalid chart range' };
  var monthlyMode = includeMonthly !== false, cache = CacheService.getScriptCache();
  var cacheKey = chartCacheKey_(rev_(), monthlyMode, startDate, endDate), cached = cache.get(cacheKey);
  if (cached) { try { return JSON.parse(cached); } catch (ignore) {} }
  var out = withLock_(function () {
    var currentRev = rev_();
    cacheKey = chartCacheKey_(currentRev, monthlyMode, startDate, endDate);
    cached = cache.get(cacheKey);
    if (cached) { try { return JSON.parse(cached); } catch (ignore) {} }
    var result;
    if (!monthlyMode) {
      // Daily chart reads the precomputed I-P daily summaries instead of rescanning raw A-G logs.
      result = { ok: true, daily: readChartDays_(startDate, endDate), solids: solidRows_(startDate, endDate), rev: currentRev };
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
      result = { ok: true, monthly: monthly, solidMonthly: solidMonths_(readSolids_()), rev: currentRev };
    }
    try { cache.put(cacheKey, JSON.stringify(result), 120); } catch (e) { /* Cache is optional; response remains valid. */ }
    return result;
  });
  return out;
}
function readDateCached_(iso, revision) {
  var cache = CacheService.getScriptCache(), key = 'day_v2_' + revision + '_' + iso, cached = cache.get(key);
  if (cached) { try { return JSON.parse(cached); } catch (ignore) {} }
  var result = withSolids_({ rows: readDate_(iso).rows }, iso);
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
    if (sh.getName() === SOLID_SHEET) return onSolidEdit_(sh, range);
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
  var changed = upserts.length > 0 || deletes.length > 0;
  return withLock_(function () {
    if (!changed && rev && rev === rev_()) return { ok: true, api: API_VERSION, unchanged: true, rev: rev };
    var touched = changed ? applyAll_(upserts, deletes) : {};
    // A resend of a change the Sheet already has (same or older timestamp) changes nothing:
    // skip the rebuild and keep the revision, so other phones don't download again.
    var nothingNew = !Object.keys(touched).length;
    if (!nothingNew) {
      var changedTabs = readAll_(touched);
      rebuildSummaries_(changedTabs.rows, touched);
      rebuildMonthlySummaries_(touched);
      var nextRev = bumpRev_();
      var day;
      if (!scopeDate) day = { rows: readAll_().rows, solids: solidRows_() };
      else if (coversDate_(touched, scopeDate)) {
        // The touched tabs were just read: answer from memory instead of reading the day again.
        day = withSolids_({ rows: rowsForDate_(changedTabs.rows, scopeDate) }, scopeDate);
        try { CacheService.getScriptCache().put('day_v2_' + nextRev + '_' + scopeDate, JSON.stringify(day), 300); } catch (e) {}
      } else day = readDateCached_(scopeDate, nextRev);
      return { ok: true, api: API_VERSION, rows: day.rows, solids: day.solids, tips: day.tips, rev: nextRev };
    }
    var currentRev = rev_();
    var same = scopeDate ? readDateCached_(scopeDate, currentRev) : { rows: readAll_().rows, solids: solidRows_() };
    return { ok: true, api: API_VERSION, rows: same.rows, solids: same.solids, tips: same.tips, rev: currentRev };
  });
}

/** True when every tab that readDate_(iso) would read is among the touched tabs (or doesn't exist). */
function coversDate_(touched, iso) {
  var names = {};
  monthTabs_().forEach(function (sh) { names[sh.getName()] = true; });
  return [iso, prevDay_(iso)].every(function (d) { var t = tabName_(d); return touched[t] || !names[t]; });
}
/** The same rows readDate_ returns, picked from rows already in memory. */
function rowsForDate_(rows, iso) {
  var prevIso = prevDay_(iso);
  return rows.filter(function (r) { return includeDateRowForSync_(r.date, r.type, iso, prevIso); });
}
function prevDay_(iso) {
  var d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Body: { key, upserts: [{uid, date:'yyyy-MM-dd', time:'HH:mm', type, ml, updated, end:'HH:mm'}], deletes: [uid] }
 * A solid meal is an upsert that also has solid: {base, ml, veg, vegName, meat, meatName, fat, fatName} (see readSolids_).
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

/**
 * Per-request memo. Apps Script resets globals on every execution, so these never go stale
 * across requests; tabFor_ clears monthTabs when it inserts a tab.
 */
var memo_ = {};
function ss_() { return memo_.ss || (memo_.ss = SpreadsheetApp.getActive()); }
function tz_() { return memo_.tz || (memo_.tz = ss_().getSpreadsheetTimeZone()); }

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
  if (!memo_.monthTabs) memo_.monthTabs = ss_().getSheets().filter(function (s) { return monthKey_(s.getName()) !== null; });
  return memo_.monthTabs;
}

/** Gets or creates the tab for a month, keeping tabs in time order. */
function tabFor_(iso) {
  var ss = ss_();
  var name = tabName_(iso);
  var sh = ss.getSheetByName(name);
  if (sh) return sh;
  var key = monthKey_(name);
  var index = ss.getSheets().filter(function (s) { var k = monthKey_(s.getName()); return k !== null && k < key; }).length;
  sh = ss.insertSheet(name, index);
  memo_.monthTabs = null;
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
    // Read A:G down to the last used row in one go; empty rows below the data are skipped below.
    var n = sh.getLastRow() - 1;
    if (n < 1) return;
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

/**
 * Finds the requested UIDs with one spreadsheet-wide search per 50 UIDs, instead of one search
 * per UID per month tab. The same search also finds their tombstones, so the whole
 * _BoSipDeleted tab no longer has to be read on every save.
 * Returns { where: { uid: {sheet, row, date, time, updated} }, tomb: { map: { uid: {updated, row} } } }.
 */
function findUids_(uids) {
  var wanted = {};
  uids.forEach(function (uid) { if (uid) wanted[String(uid)] = true; });
  var where = {}, keys = Object.keys(wanted);
  if (!keys.length) return { where: where, tomb: { sheet: null, map: {} } };
  var monthNames = {};
  monthTabs_().forEach(function (sh) { monthNames[sh.getName()] = true; });
  for (var i = 0; i < keys.length; i += 50) {
    ss_().createTextFinder(uidPattern_(keys.slice(i, i + 50)))
      .useRegularExpression(true).matchEntireCell(true).matchCase(true).findAll()
      .forEach(function (cell) {
        var sh = cell.getSheet(), name = sh.getName(), row = cell.getRow(), col = cell.getColumn();
        if (row < 2) return;
        if (monthNames[name] && col === COL.uid + 1) {
          var values = sh.getRange(row, 1, 1, NCOL).getValues()[0], uid = String(values[COL.uid]);
          if (!wanted[uid]) return;
          where[uid] = { sheet: sh, row: row, date: fromSheetDate_(values[COL.date]),
            time: fromSheetTime_(values[COL.time]), updated: Number(values[COL.updated]) || 0 };
        }
      });
  }
  return { where: where, tomb: findTombstones_(keys) };
}
/** Deletions already recorded for these UIDs: { sheet, map: { uid: {updated, row} } }. */
function findTombstones_(uids) {
  var tomb = { sheet: null, map: {} }, wanted = {};
  uids.forEach(function (uid) { if (uid) wanted[String(uid)] = true; });
  var keys = Object.keys(wanted);
  // _BoSipDeleted is hidden, so it gets its own search rather than relying on the spreadsheet-wide one.
  var tsh = keys.length ? ss_().getSheetByName(TOMBSTONE_SHEET) : null;
  if (tsh && tsh.getLastRow() > 1) {
    tomb.sheet = tsh;
    var ids = tsh.getRange(2, 1, tsh.getLastRow() - 1, 1);
    for (var j = 0; j < keys.length; j += 50) {
      ids.createTextFinder(uidPattern_(keys.slice(j, j + 50))).useRegularExpression(true).matchEntireCell(true).matchCase(true).findAll()
        .forEach(function (cell) {
          var t = tsh.getRange(cell.getRow(), 1, 1, 2).getValues()[0];
          if (wanted[String(t[0])] && Number(t[1]) > 0) tomb.map[String(t[0])] = { updated: Number(t[1]), row: cell.getRow() };
        });
    }
  }
  return tomb;
}
/** Regex matching any of the UIDs exactly. */
function uidPattern_(uids) {
  return '^(' + uids.map(function (u) { return String(u).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')$';
}

const TOMBSTONE_SHEET = '_BoSipDeleted';

function tombstoneSheet_() {
  var ss = ss_();
  var sh = ss.getSheetByName(TOMBSTONE_SHEET);
  if (!sh) {
    sh = ss.insertSheet(TOMBSTONE_SHEET);
    sh.getRange(1, 1, 1, 3).setValues([['uid', 'updated', 'deletedAt']]).setFontWeight('bold');
    sh.hideSheet();
  }
  return sh;
}

function putTombstone_(state, uid, updated) {
  var sh = state.sheet || (state.sheet = tombstoneSheet_());
  var old = state.map[uid], row = old ? old.row : sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, 3).setValues([[uid, updated, Date.now()]]);
  state.map[uid] = { updated: updated, row: row };
}

/** Reads only one month tab and returns entries for one local calendar day. */
function readDate_(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) throw new Error('Invalid sync date');
  var prevIso = prevDay_(iso);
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
  var found = findUids_(requestedUids), where = found.where, tomb = found.tomb;
  var toDelete = [], appends = {}, touched = {}, needSort = {};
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
      // Same tab: the row's place only changes when its date or time changed.
      if (at.date !== u.date || at.time !== u.time) needSort[target] = true;
      at.sheet.getRange(at.row, 1, 1, NCOL).setValues([row]);
      at.sheet.getRange(at.row, COL.ml + 1).setNumberFormat(mlFormat_(u));
      at.updated = incoming;
    } else {
      if (at) toDelete.push(at);
      var a = appends[target] = appends[target] || { date: u.date, rows: [], formats: [], keys: [] };
      a.rows.push(row); a.formats.push([mlFormat_(u)]); a.keys.push(u.date + ' ' + u.time);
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
    if (!shouldApplyDelete_(incoming, at ? at.updated : 0, 0)) return;
    if (at) { toDelete.push(at); if (at.date) touch(at.date); }
    putTombstone_(tomb, uid, incoming);
  });
  Object.keys(touched).forEach(function (name) {
    var m = name.match(MONTH_TAB);
    if (m) touch(m[2] + '-' + ('0' + m[1]).slice(-2) + '-28');
  });
  // Deletes: remove just those A-G cells and shift the rows below up. Order stays sorted and the
  // I-P summary block next to it is not moved (it is rebuilt afterwards anyway).
  var bySheet = {};
  toDelete.forEach(function (d) {
    var g = bySheet[d.sheet.getName()] = bySheet[d.sheet.getName()] || { sheet: d.sheet, rows: {} };
    g.rows[d.row] = true;
  });
  Object.keys(bySheet).forEach(function (name) {
    var g = bySheet[name];
    rowRuns_(Object.keys(g.rows).map(Number)).forEach(function (run) {
      g.sheet.getRange(run.start, 1, run.count, NCOL).deleteCells(SpreadsheetApp.Dimension.ROWS);
    });
  });
  Object.keys(appends).forEach(function (name) {
    var a = appends[name], sh = tabFor_(a.date), start = dataRowCount_(sh) + 2;
    // Write the new rows in date/time order; the tab only needs a sort when they go before the last row.
    var order = a.rows.map(function (_, i) { return i; }).sort(function (x, y) { return a.keys[x] < a.keys[y] ? -1 : a.keys[x] > a.keys[y] ? 1 : x - y; });
    var rows = order.map(function (i) { return a.rows[i]; }), formats = order.map(function (i) { return a.formats[i]; });
    if (start > 2) {
      var lastRow = sh.getRange(start - 1, 1, 1, 2).getValues()[0];
      if (appendNeedsSort_(fromSheetDate_(lastRow[0]) + ' ' + (fromSheetTime_(lastRow[1]) || ''), a.keys[order[0]])) needSort[name] = true;
    }
    sh.getRange(start, 1, rows.length, 2).setNumberFormats(rows.map(function () { return ['dd/MM/yyyy', '@']; }));
    sh.getRange(start, 7, rows.length, 1).setNumberFormat('@');
    sh.getRange(start, 1, rows.length, NCOL).setValues(rows);
    sh.getRange(start, COL.ml + 1, rows.length, 1).setNumberFormats(formats);
  });
  monthTabs_().forEach(function (sh) {
    if (!needSort[sh.getName()]) return;
    var n = dataRowCount_(sh);
    if (n > 1) sh.getRange(2, 1, n, NCOL).sort([{ column: 1, ascending: true }, { column: 2, ascending: true }]);
  });
  return touched;
}
/** Row numbers -> runs of consecutive rows, bottom run first so deleting one doesn't move the next. */
function rowRuns_(rows) {
  var runs = [];
  rows.slice().sort(function (a, b) { return b - a; }).forEach(function (row) {
    var run = runs[runs.length - 1];
    if (run && row === run.start - 1) { run.start = row; run.count++; }
    else runs.push({ start: row, count: 1 });
  });
  return runs;
}
/** 'yyyy-MM-dd HH:mm' keys: new rows go after the last row unless they are earlier. */
function appendNeedsSort_(lastKey, firstNewKey) {
  return firstNewKey < lastKey;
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

/**
 * Solid food (ăn dặm). One tab for all months: there are only a few meals a day, and the suggestions
 * have to look back over several months. In the apps a meal is
 *   { uid, date, time, type: 'ăn dặm', updated, solid: { base: 'chao'|'bot', ml, veg, vegName, meat, meatName, fat: ''|'dau'|'mo', fatName } }
 * where veg and meat are grams.
 */
const SOLID_SHEET = 'Ăn dặm';
const SOLID_TYPE = 'ăn dặm';
const SOLID_HEADERS = ['Date', 'Time', 'Món', 'ml', 'Rau (g)', 'Rau gì', 'Thịt (g)', 'Thịt gì', 'Dầu/mỡ', 'Dầu/mỡ gì', 'id', 'Updated'];
const SOLID_FORMATS = ['dd/MM/yyyy', '@', '@', '0', '0', '@', '0', '@', '@', '@', '@', '0'];
const SOLID_UID = 10; // column K, counted from 0

/** Gets or creates the tab. It is created on the first meal (or by setup). */
function solidSheet_() {
  var ss = ss_(), sh = ss.getSheetByName(SOLID_SHEET);
  if (sh) return sh;
  sh = ss.insertSheet(SOLID_SHEET, ss.getSheets().length);
  sh.getRange(1, 1, 1, SOLID_HEADERS.length).setValues([SOLID_HEADERS]).setFontWeight('bold');
  sh.setFrozenRows(1);
  SOLID_FORMATS.forEach(function (f, i) { sh.getRange(2, i + 1, sh.getMaxRows() - 1, 1).setNumberFormat(f); });
  return sh;
}

/** "30", 30 or "30g" -> 30; anything else -> 0. */
function solidNumber_(v) { return Math.max(0, Math.round(parseFloat(String(v).replace(',', '.')) || 0)); }
/** One line, at most 100 characters, and never a formula. */
function solidName_(v) { return String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').replace(/^[\s=+]+/, '').trim().slice(0, 100).trim(); }
function solidBase_(v) { return /\bbot\b/.test(simplify_(v)) ? 'bot' : 'chao'; }
function solidFat_(v) { var s = simplify_(v); return /\bmo\b/.test(s) ? 'mo' : /\bdau\b/.test(s) ? 'dau' : ''; }

/** Sheet cells -> meal, or null for an empty or unreadable row. */
function solidFromCells_(r) {
  var date = fromSheetDate_(r[0]);
  var o = { base: solidBase_(r[2]), ml: solidNumber_(r[3]), veg: solidNumber_(r[4]), vegName: solidName_(r[5]),
    meat: solidNumber_(r[6]), meatName: solidName_(r[7]), fat: solidFat_(r[8]), fatName: solidName_(r[9]) };
  if (!date || !(o.ml || o.veg || o.meat || o.vegName || o.meatName || o.fat)) return null;
  return { uid: String(r[SOLID_UID] || ''), date: date, time: fromSheetTime_(r[1]) || '12:00', type: SOLID_TYPE, ml: 0,
    updated: Number(r[SOLID_UID + 1]) || 0, solid: o };
}
function solidToCells_(u, updated) {
  var o = u.solid || {}, fat = solidFat_(o.fat || '');
  return [toSheetDate_(u.date), u.time, solidBase_(o.base || '') === 'bot' ? 'bột' : 'cháo', solidNumber_(o.ml),
    solidNumber_(o.veg) || '', solidName_(o.vegName), solidNumber_(o.meat) || '', solidName_(o.meatName),
    fat === 'mo' ? 'mỡ' : fat === 'dau' ? 'dầu' : '', fat ? solidName_(o.fatName) : '', String(u.uid), updated];
}

/** Every meal, oldest first. The tab is read once per request. Rows typed by hand get an id. */
function readSolids_() {
  if (memo_.solids) return memo_.solids;
  var sh = ss_().getSheetByName(SOLID_SHEET), out = [], n = sh ? sh.getLastRow() - 1 : 0;
  if (n > 0) {
    sh.getRange(2, 1, n, SOLID_HEADERS.length).getValues().forEach(function (r, i) {
      var m = solidFromCells_(r);
      if (!m) return;
      if (!m.uid) {
        m.uid = Utilities.getUuid(); m.updated = Date.now();
        sh.getRange(i + 2, SOLID_UID + 1, 1, 2).setValues([[m.uid, m.updated]]);
      }
      m.row = i + 2;
      out.push(m);
    });
  }
  out.sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
  return memo_.solids = out;
}
/** Meals from one date to another (all of them when no dates are given), as sent to the apps. */
function solidRows_(from, to) {
  return readSolids_().filter(function (m) { return !from || (m.date >= from && m.date <= to); }).map(function (m) {
    return { uid: m.uid, date: m.date, time: m.time, type: m.type, ml: 0, updated: m.updated, solid: m.solid };
  });
}
/** Adds the day's meals and the suggestions to a one-day reply. */
function withSolids_(day, iso) {
  day.solids = solidRows_(iso, iso);
  day.tips = solidTips_(readSolids_());
  return day;
}

/**
 * Names to suggest: for cháo and for bột separately, the 5 most recent days that have a name for each item.
 * { chao: { veg: [[date, name], ...], meat: [...], dau: [...], mo: [...] }, bot: {...} }; the day's last meal wins.
 */
function solidTips_(meals) {
  var out = {};
  ['chao', 'bot'].forEach(function (b) { out[b] = { veg: [], meat: [], dau: [], mo: [] }; });
  meals.slice().sort(function (a, b) { return (b.date + b.time).localeCompare(a.date + a.time); }).forEach(function (m) {
    var o = m.solid, t = out[o.base];
    function add(list, name) {
      if (name && list.length < 5 && !list.some(function (x) { return x[0] === m.date; })) list.push([m.date, name]);
    }
    add(t.veg, o.vegName); add(t.meat, o.meatName);
    if (o.fat) add(t[o.fat], o.fatName);
  });
  return out;
}

/** Average ml of cháo and bột a day, per month, over the days that have a meal. */
function solidMonths_(meals) {
  var by = {};
  meals.forEach(function (m) {
    var k = m.date.slice(0, 7), x = by[k] = by[k] || { chao: 0, bot: 0, days: {} };
    x[m.solid.base] += m.solid.ml; x.days[m.date] = true;
  });
  return Object.keys(by).sort().map(function (k) {
    var n = Object.keys(by[k].days).length;
    return { month: k, chao: Math.round(by[k].chao / n), bot: Math.round(by[k].bot / n), days: n };
  });
}

/** "ăn dặm: cháo 150ml, rau 20g (bí đỏ), thịt 30g (cá hồi), dầu (ô liu)" for the daily note. */
function solidText_(o) {
  function named(s, name) { return s + (name ? ' (' + name + ')' : ''); }
  var parts = [(o.base === 'bot' ? 'bột' : 'cháo') + ' ' + o.ml + 'ml'];
  if (o.veg || o.vegName) parts.push(named('rau' + (o.veg ? ' ' + o.veg + 'g' : ''), o.vegName));
  if (o.meat || o.meatName) parts.push(named('thịt' + (o.meat ? ' ' + o.meat + 'g' : ''), o.meatName));
  if (o.fat) parts.push(named(o.fat === 'mo' ? 'mỡ' : 'dầu', o.fatName));
  return SOLID_TYPE + ': ' + parts.join(', ');
}

/** Sends meals to their own tab and everything else to the month tabs. Returns the touched month tabs. */
function applyAll_(upserts, deletes) {
  var meals = upserts.filter(function (u) { return u.solid; }), others = upserts.filter(function (u) { return !u.solid; });
  var known = {};
  if (deletes.length) readSolids_().forEach(function (m) { known[m.uid] = true; });
  function isMeal(d) { return known[typeof d === 'string' ? d : String(d.uid || '')]; }
  var mealDeletes = deletes.filter(isMeal), otherDeletes = deletes.filter(function (d) { return !isMeal(d); });
  var touched = others.length || otherDeletes.length ? applyChanges_(others, otherDeletes) : {};
  if (meals.length || mealDeletes.length) applySolids_(meals, mealDeletes).forEach(function (date) { touched[tabName_(date)] = true; });
  return touched;
}

/** Same rules as applyChanges_ (newest change wins, a deleted id never comes back). Returns the changed dates. */
function applySolids_(upserts, deletes) {
  var where = {}, dates = {}, rows = [], gone = {}, needSort = false;
  var all = readSolids_(), last = all.length ? all[all.length - 1] : null, lastKey = last ? last.date + ' ' + last.time : '';
  all.forEach(function (m) { where[m.uid] = m; });
  var tomb = findTombstones_(upserts.concat(deletes).map(function (x) { return typeof x === 'string' ? x : x.uid; }));
  var sh = solidSheet_();
  upserts.forEach(function (u) {
    var uid = String(u.uid || ''), incoming = Number(u.updated) || Date.now(), at = where[uid];
    if (!uid || !shouldApplyUpsert_(incoming, at ? at.updated : 0, !!tomb.map[uid])) return;
    dates[u.date] = true;
    if (at) {
      dates[at.date] = true;
      if (at.date !== u.date || at.time !== u.time) needSort = true;
      sh.getRange(at.row, 1, 1, SOLID_HEADERS.length).setNumberFormats([SOLID_FORMATS]).setValues([solidToCells_(u, incoming)]);
    } else {
      if (appendNeedsSort_(lastKey, u.date + ' ' + u.time)) needSort = true;
      lastKey = u.date + ' ' + u.time;
      rows.push(solidToCells_(u, incoming));
    }
  });
  if (rows.length) {
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, SOLID_HEADERS.length)
      .setNumberFormats(rows.map(function () { return SOLID_FORMATS; })).setValues(rows);
  }
  deletes.forEach(function (item) {
    var uid = typeof item === 'string' ? item : String(item.uid || ''), at = where[uid], old = tomb.map[uid];
    if (!at) return;
    var incoming = typeof item === 'string' ? deleteTimestamp_(at.updated, old ? old.updated : 0, Date.now()) : (Number(item.updated) || Date.now());
    if (!shouldApplyDelete_(incoming, at.updated, 0)) return;
    gone[at.row] = true; dates[at.date] = true;
    putTombstone_(tomb, uid, incoming);
  });
  rowRuns_(Object.keys(gone).map(Number)).forEach(function (run) {
    sh.getRange(run.start, 1, run.count, SOLID_HEADERS.length).deleteCells(SpreadsheetApp.Dimension.ROWS);
  });
  var n = sh.getLastRow() - 1;
  if (needSort && n > 1) sh.getRange(2, 1, n, SOLID_HEADERS.length).sort([{ column: 1, ascending: true }, { column: 2, ascending: true }]);
  memo_.solids = null; // read again with the changes
  return Object.keys(dates);
}

/** A hand edit on the Ăn dặm tab: stamp the rows, refresh the daily notes and tell the phones to download again. */
function onSolidEdit_(sh, range) {
  if (range.getColumn() > SOLID_UID) return;
  var first = Math.max(2, range.getRow()), last = range.getLastRow();
  if (last < first) return;
  var cells = sh.getRange(first, 1, last - first + 1, SOLID_HEADERS.length).getValues();
  sh.getRange(first, SOLID_UID + 2, cells.length, 1).setValues(cells.map(function (r) { return [solidFromCells_(r) ? Date.now() : '']; }));
  var touched = {};
  cells.forEach(function (r) { var date = fromSheetDate_(r[0]); if (date) touched[tabName_(date)] = true; });
  if (Object.keys(touched).length) rebuildSummaries_(readAll_(touched).rows, touched);
  bumpRev_();
}

const MONTHLY_SUMMARY_SHEET = 'Monthly';
const LEGACY_MONTHLY_SUMMARY_SHEET = '_BoSipMonthly';
const MONTHLY_SUMMARY_HEADERS = ['Month','Milk avg (ml/day)','Milk days','Pee avg/day','Poop avg/day','Diaper days','Sleep avg (min/day)','Sleep days'];
function monthlySummarySheet_(){
  var ss=ss_(),sh=ss.getSheetByName(MONTHLY_SUMMARY_SHEET);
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
    var n=summaryRowCount_(sh),values=sh.getRange(2,SUMMARY_COL,n,7).getValues().filter(function(r){return fromSheetDate_(r[0]).slice(0,7)===month;});
    writeMonthlySummary_(month,values);
  });
}
/** Rows to read for the daily totals: a day with only solid meals has a total but no row in A-G. */
function summaryRowCount_(sh){return Math.min(Math.max(dataRowCount_(sh),32),sh.getMaxRows()-1);}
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
    var n=summaryRowCount_(sh);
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
  rows.concat(readSolids_()).sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); }).forEach(function (r) {
    var d = dayOf(r.date);
    if (r.solid) { // a meal gets its own line and never counts as milk
      var mealKey = r.time + '#solid' + d.order.length;
      d.lines[mealKey] = [keepTime_(r.time) + ' ' + solidText_(r.solid)];
      d.order.push(mealKey);
      return;
    }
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
        if (/#(sleep|feed|solid)/.test(t)) return d.lines[t][0];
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
    // The chart's range (I1:J32) never changes, so it is drawn once and then just follows the data.
    // Re-inserting it on every save was one of the slowest calls in a sync.
    if (out.length > 1 && !sh.getCharts().length) {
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
  solidSheet_();
  Logger.log('OK, ' + all.rows.length + ' entries in ' + monthTabs_().length + ' month tabs.');
}

// PAGE-START (generated from page.html by tools/embed_page.py)
const PAGE_HTML = String.raw`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>BoSip</title>
<style>
  :root { color-scheme:light; --onp:#fff; --p:#3A6FC4; --pee:#E0A800; --poop:#8D6E63; --sleep:#7E57C2; --breast:#D9694E; --prep:#26A69A; --awake:#F2B630; --chao:#5B9A3C; --bot:#DB8F2E; --err:#d33; --bg:#f6f7fb; --card:#fff; --fg:#1b1c1f; --mute:#666; --line:#e3e5ea; }
  /* data-theme is set by applyTheme() */
  :root[data-theme=dark] { color-scheme:dark; --p:#9EC2FF; --onp:#0d1f3c; --poop:#BCA49B; --sleep:#B39DDB; --chao:#9CCC65; --bot:#F0B35E; --err:#FF8A80; --bg:#121316; --card:#1d1f24; --fg:#e8e9ec; --mute:#a0a3aa; --line:#30333a; }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html { overflow-x:clip; }
  body { overflow-x:clip; margin:0; font:16px -apple-system, system-ui, sans-serif; background:var(--bg); color:var(--fg); padding-bottom:calc(150px + env(safe-area-inset-bottom)); }
  header { display:flex; align-items:center; gap:8px; padding:12px 12px 4px; }
  header h1 { flex:1; text-align:center; font-size:18px; margin:0; }
  button { font:inherit; border:0; border-radius:12px; padding:10px 12px; background:var(--p); color:var(--onp); cursor:pointer; }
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
  .err { color:var(--err); }
  nav { position:fixed; bottom:0; left:0; right:0; display:flex; background:var(--card); border-top:1px solid var(--line); padding-bottom:env(safe-area-inset-bottom); }
  nav button { flex:1; background:transparent; color:var(--mute); border-radius:0; padding:14px 0; }
  nav button.on { color:var(--p); font-weight:700; }
  .fab { position:fixed; right:16px; bottom:calc(16px + env(safe-area-inset-bottom)); border-radius:18px; padding:14px 18px; box-shadow:0 4px 12px rgba(0,0,0,.25); }
  .modal { position:fixed; inset:0; background:rgba(0,0,0,.45); display:flex; align-items:flex-end; justify-content:center; z-index:9; }
  .sheet { background:var(--card); width:100%; max-width:520px; border-radius:20px 20px 0 0; padding:18px 16px calc(18px + env(safe-area-inset-bottom)); max-height:90vh; overflow-y:auto; }
  .sheet h2 { margin:0 0 12px; font-size:19px; }
  .field { margin:10px 0; } .field label { display:block; font-size:13px; color:var(--mute); margin-bottom:4px; }
  input { font:inherit; width:100%; padding:10px; border-radius:10px; border:1px solid var(--line); background:var(--bg); color:var(--fg); }
  input[type=checkbox] { width:22px; height:22px; vertical-align:middle; }
  .chips { display:flex; flex-wrap:wrap; gap:6px; }
  #ranges { flex-wrap:nowrap; overflow-x:auto; scrollbar-width:none; padding-bottom:4px; }
  #ranges::-webkit-scrollbar { display:none; }
  #ranges .chip { flex:0 0 auto; }
  .chip { background:transparent; color:var(--fg); border:1px solid var(--line); border-radius:20px; padding:8px 12px; }
  .chip.on { background:var(--p); color:var(--onp); border-color:var(--p); }
  svg text { fill:var(--mute); font-size:10px; }
  .hidden { display:none !important; }
  .li { width:24px; height:24px; flex-shrink:0; }
  .entry { align-items:center; }
  .entry:last-child { border-bottom:0; }
  .entry .t { font-variant-numeric:tabular-nums; }
  .entry .t small { display:block; font-size:12px; font-weight:400; color:var(--mute); }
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
  .milkcard { position:relative; }
  .milkcard .horse { position:absolute; right:10px; top:50%; transform:translateY(-50%); width:80px; pointer-events:none; }
  .milkcard .baby { position:absolute; left:24px; top:50%; transform:translateY(-50%); width:51px; pointer-events:none; }
  .solidrow { margin:8px 0; }
  .solidrow .field { margin:0; }
  .solidrow .line { display:flex; gap:8px; align-items:flex-end; }
  .solidrow .g { width:84px; flex-shrink:0; }
  .solidrow .line:not(.named) .g { width:100%; }
  .solidrow .what { flex:1; min-width:0; }
  .solidrow .chips { flex-wrap:nowrap; }
  .tips { display:grid; grid-template-columns:repeat(5,1fr); gap:6px; margin-top:6px; }
  .tips:empty { display:none; }
  .tips button { min-width:0; padding:5px 1px; background:var(--bg); color:var(--fg); border:1px solid var(--line); font-size:14px; font-weight:600; line-height:1.3; white-space:nowrap; overflow:hidden; }
  .tips small { display:block; font-size:11px; font-weight:400; color:var(--mute); }
  .entry small.what { display:block; font-size:13px; color:var(--mute); }
  .legend { display:flex; gap:16px; font-size:14px; margin:4px 0; }
  .mealday { display:flex; align-items:center; border-top:1px solid var(--line); margin-top:10px; padding-top:6px; }
  .mealday b { flex:1; text-align:center; }
  .mealday button { background:transparent; color:var(--p); font-size:22px; line-height:1; padding:8px 14px; }
  .mealday button:disabled { opacity:.25; }
  .meal { display:flex; gap:12px; padding:8px 2px; }
  .meal + .meal { border-top:1px solid var(--line); }
  .meal .t { width:52px; flex-shrink:0; font-weight:600; }
  .meal span span { display:block; font-size:14px; color:var(--mute); overflow-wrap:anywhere; }
  .chip.add { color:var(--p); border-style:dashed; font-weight:600; }
  .chip .x { margin:-8px -12px -8px 0; padding:8px 12px 8px 8px; color:var(--mute); }
  #fNewBox { display:flex; gap:8px; margin-top:8px; }
  #fNewBox input { flex:1; min-width:0; }
  .fab .mascot { position:absolute; right:6px; bottom:calc(100% - 4px); width:76px; pointer-events:none; }
  nav { justify-content:center; } /* tabs sit close together in the middle */
  nav button { flex:0 0 76px; display:flex; flex-direction:column; align-items:center; padding:4px 0; }
  nav button svg { width:24px; height:24px; padding:8px 18px; box-sizing:content-box; border-radius:20px; }
  nav button.on svg { background:rgba(58,111,196,.16); }
  /* Hold an icon to see its name, slide to another one, let go to open it: see the tab bar script */
  nav { touch-action:none; -webkit-user-select:none; user-select:none; -webkit-touch-callout:none; }
  nav button { position:relative; }
  nav.holding button { color:var(--mute); }
  nav.holding button.held { color:var(--fg); }
  #navHold, #navTip { position:absolute; left:0; pointer-events:none; opacity:0; transition:opacity .14s ease-out, scale .14s ease-out; }
  #navHold { top:2px; width:66px; height:44px; margin-left:-33px; border-radius:22px; background:color-mix(in srgb, var(--fg) 14%, var(--card)); scale:.8; }
  #navTip { bottom:calc(100% + 8px); translate:-50% 0; padding:8px 16px; border-radius:20px; background:var(--fg); color:var(--bg); font-size:14px; font-weight:600; white-space:nowrap; scale:.9; }
  nav.holding #navHold, nav.holding #navTip { opacity:1; scale:1; }
  #splash { position:fixed; inset:0; z-index:20; background:radial-gradient(circle at 50% 45%, #5E4399, #2B1B5E 75%); display:flex; flex-direction:column; align-items:center; justify-content:center; transition:opacity .3s; }
  #splash.out { opacity:0; pointer-events:none; }
  #splash img { width:280px; }
  #splash .brand { font-size:44px; font-weight:800; color:#fff; margin-top:8px; }
  #splash .sbar { width:160px; height:6px; border-radius:3px; background:rgba(255,255,255,.18); margin:18px 0 12px; overflow:hidden; }
  #splash .sbar i { display:block; height:100%; width:40%; border-radius:3px; background:#B9A6F0; animation:sbar 1.1s ease-in-out infinite; }
  @keyframes sbar { from { transform:translateX(-100%); } to { transform:translateX(250%); } }
  #splash .stxt { font-size:14px; color:rgba(255,255,255,.8); }
  .pbanner { display:flex; align-items:flex-end; padding:0; overflow:hidden; }
  .pbanner .ptxt { flex:1; padding:18px 0 18px 18px; }
  .pbanner h1 { font-size:22px; margin:0; text-align:left; }
  .pbanner img { width:120px; margin:8px 12px 0 0; display:block; }
  /* Bottom bar slides away while scrolling down; the Add feeding button is placed by placeFab(). */
  nav { transition:transform .24s ease-out, visibility .24s; }
  #app { touch-action:pan-y; } /* sideways drags switch tabs, see swipe */
  nav.away { transform:translateY(100%); visibility:hidden; }
  .fab { touch-action:none; -webkit-user-select:none; user-select:none; -webkit-touch-callout:none; transition:transform .24s ease-out, scale .16s ease-out, box-shadow .16s; }
  .fab.held { scale:1.08; box-shadow:0 10px 24px rgba(0,0,0,.4); transition:scale .16s ease-out, box-shadow .16s; }
  /* Light motion */
  .pill, .dtile, .chip, .link, .icon2, .sheet button { transition:scale .12s ease-out; }
  .pill:active, .dtile:active, .chip:active, .link:active, .icon2:active, .sheet button:active, .fab:active:not(.held) { scale:.95; }
  .bar i { transition:width .4s ease-out; }
  .enter { animation:enter .24s ease-out; }
  .fromR { animation:fromR .24s ease-out; }
  .fromL { animation:fromL .24s ease-out; }
  .pop { animation:pop .34s ease-out; }
  .hop { animation:hop .5s ease-out; }
  .entry.new { animation:enter .3s ease-out; }
  nav button.on svg { animation:pop .34s ease-out; }
  #chMilk rect, #chDiaper rect { transform-box:fill-box; transform-origin:50% 100%; animation:grow .45s ease-out; }
  .modal { animation:fade .2s ease-out; }
  .modal .sheet { animation:rise .24s ease-out; }
  .modal.closing { opacity:0; pointer-events:none; transition:opacity .18s ease-in; }
  .modal.closing .sheet { transform:translateY(40%); transition:transform .18s ease-in; }
  @keyframes enter { from { opacity:0; transform:translateY(10px); } }
  @keyframes fromR { from { opacity:0; transform:translateX(28px); } }
  @keyframes fromL { from { opacity:0; transform:translateX(-28px); } }
  @keyframes pop { 0% { scale:.8; } 55% { scale:1.12; } 100% { scale:1; } }
  @keyframes hop { 0%,100% { translate:0 0; } 35% { translate:0 -9px; } 70% { translate:0 0; } 85% { translate:0 -3px; } }
  @keyframes grow { from { transform:scaleY(0); } }
  @keyframes fade { from { opacity:0; } }
  @keyframes rise { from { transform:translateY(60%); } }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration:.01ms !important; transition-duration:.01ms !important; } #splash .sbar i { animation:none; } }
</style>
</head>
<body>
<div id="splash"><img alt="" src="data:image/webp;base64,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"><div class="brand">BoSip</div><div class="sbar"><i></i></div><div class="stxt" id="splashTxt"></div></div>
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
    <div class="card center milkcard">
      <img class="baby" alt="" src="data:image/webp;base64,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">
      <img class="horse" alt="" src="data:image/webp;base64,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">
      <div class="label" id="milkLabel"></div>
      <div class="big" id="milkTotal"></div>
      <div id="milkSub"></div>
    </div>
    <div class="card tile">
      <div class="tile-h"><span class="badge" style="background:rgba(91,154,60,.18);color:var(--chao)"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M2 11h20c0 4.1-2.5 7.6-6 9.1V22H8v-1.9C4.5 18.6 2 15.1 2 11zM7 3h2v6H7zM11 2h2v7h-2zM15 3h2v6h-2z"/></svg></span><span class="t" id="solidLabel"></span><button class="link" id="addSolid"></button></div>
      <div class="bigt" id="solidTotal"></div><div class="sub" id="solidSub"></div>
    </div>
    <div class="card tile">
      <div class="tile-h"><span class="badge" style="background:rgba(38,166,154,.18);color:var(--prep)"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.13 15.13 18 3h-4V2h-4v1H5c-1.1 0-2 .9-2 2v4c0 1.1.9 2 2 2h2.23l.64 4.13C6.74 16.05 6 17.43 6 19v1c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2v-1c0-1.57-.74-2.95-1.87-3.87zM5 9V5h1.31l.62 4H5zm7 10c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm2.29-5H9.72L8.33 5h7.34l-1.38 9z"/></svg></span><span class="t" id="prepLabel"></span></div>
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
  </div>
  <div id="viewProgress" class="hidden">
    <div class="card pbanner"><div class="ptxt"><h1 id="progTitle"></h1><div class="sub" id="progTag"></div></div><img alt="" src="data:image/webp;base64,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"></div>
    <div class="chips" style="padding:0 12px" id="ranges"></div>
    <div class="card"><div class="label" id="cMilk"></div><div id="sMilk" class="status" style="text-align:left"></div><div id="chMilk"></div></div>
    <div class="card"><div class="label" id="cSolid"></div><div id="sSolid" class="status" style="text-align:left"></div><div class="legend" id="lSolid"></div><div id="chSolid"></div><div id="solidDay"></div></div>
    <div class="card"><div class="label" id="cDiaper"></div><div id="sDiaper" class="status" style="text-align:left"></div><div id="chDiaper"></div></div>
  </div>
  <div id="viewSettings" class="hidden">
    <div class="card pbanner"><div class="ptxt"><h1 id="setTitle"></h1><div class="sub" id="setTag"></div></div><img alt="" style="width:132px" src="data:image/webp;base64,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"></div>
    <div class="card"><div class="label" id="langLabel"></div><div class="chips" style="margin-top:8px" id="langs"></div></div>
    <div class="card"><div class="label" id="themeLabel"></div><div class="chips" style="margin-top:8px" id="themes"></div><div class="sub small" id="themeNote"></div></div>
    <div class="card"><div id="homeTip"></div></div>
    <div class="card"><button class="ghost" id="logout"></button></div>
    <div class="card"><div class="label" id="aboutLabel"></div><div id="aboutText" style="margin-top:6px"></div></div>
  </div>
  <button class="fab" id="addFeed"><img class="mascot" alt="" src="data:image/webp;base64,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"><span></span></button>
  <nav id="nav"><span id="navHold"></span><span id="navTip" aria-hidden="true"></span><button id="tDay" class="on"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 3h-1V1h-2v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V8h14v11zM7 10h5v5H7z"/></svg></button><button id="tProg"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M6.5,10 C8.5,9.5 11,9.6 13,9.8 C13.8,8.2 14.5,6.4 15,4.8 L15.5,3 L16.6,4.3 C18,4.9 19.6,6.6 20.8,8.2 C21.3,8.9 20.8,9.8 19.9,9.6 C19,9.4 18.2,9.1 17.4,9.3 C16.6,10.2 16.1,11.6 16,13.4 L15.8,20 L14.4,20 L14.2,15 C12.2,15.4 10.2,15.4 8.4,15 L8.2,20 L6.8,20 L6.6,14.6 C5.8,14 5.4,13.2 5.3,12.4 C4.8,13.1 4.4,14.2 4.4,16 L3.2,16 C3.2,13.2 4.3,11 6.5,10 Z"/></svg></button><button id="tSet"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/></svg></button></nav>
</div>
<div id="modal" class="modal hidden"><div class="sheet" id="sheet"></div></div>

<script>
var WEB_VERSION = '4.0.26';
var PAGE_SRC = '__PAGE_SRC__'; // where the server got this page: GitHub or built-in (reason)
var NEEDS_API = 7; // solid food (ăn dặm)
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
    left:'Left', right:'Right', pickSide:'Tick left and/or right', ml:'Amount (ml)', addPreset:'+ Preset', newPreset:'New preset (ml)', add:'Add', removePreset:'Remove preset', date:'Date', time:'Time', save:'Save', cancel:'Cancel', del:'Delete',
    logDiaper:'Log diaper', editDiaper:'Edit diaper', logSleep:'Log sleep', editSleep:'Edit sleep', start:'Fell asleep', end:'Woke up', still:'Still asleep',
    mlMilk:function(n,a){return (a?'about ':'')+n+' ml milk';}, approx:'About (not exact)', period:'Over a period', until:'Until',
    prep:'Milk prepared', prepNow:'Just made', editPrep:'Edit milk prep', prepE:'Milk prepared',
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
    starting:'Starting…', progressTag:'Growing a little every day', settingsTag:'Make BoSip your own', language:'Language', theme:'Theme', themes:{light:'Light',dark:'Dark',night:'Dark at night'}, themeNote:'Dark from 6 PM to 6 AM, light during the day.', password:'Password (SECRET in the script)', wrong:'Wrong password', logout:'Log out on this device',
    homeTip:'iPhone: tap Share > Add to Home Screen to open this like an app. Data is the same Google Sheet the Android app uses.',
    solid:'Solid food', addSolid:'+ Add', noSolid:'No solid food logged yet.', chao:'Porridge', bot:'Cereal', veg:'Vegetables', meat:'Meat', dau:'Oil', mo:'Fat', baseMl:{chao:'Porridge (ml)',bot:'Cereal (ml)'}, vegG:'Veg (g)', meatG:'Meat (g)', fatPick:'Oil / fat',
    which:{veg:'Which vegetables',meat:'Which meat',dau:'Which oil',mo:'Which fat'}, eg:{veg:'e.g. pumpkin',meat:'e.g. salmon',dau:'e.g. olive',mo:'e.g. pork'},
    meals:function(n){return n+' meal'+(n==1?'':'s');}, solidPerDay:'Solid food per day (ml)', solidByMonth:'Average solid food per day, by month (ml)',
    solidSum:function(a,n){return n?'Average '+a+' ml/day over '+n+' day'+(n==1?'':'s')+' with solid food. Tap a day for details.':'No solid food in this period.';}, prevMeal:'Previous day with a meal', nextMeal:'Next day with a meal',
    about:'About', aboutText:function(){return 'BoSip web version '+WEB_VERSION+'. Needs internet. Loaded from: '+PAGE_SRC+'.';} },
  vi: { day:'Ngày', progress:'Biểu đồ', settings:'Cài đặt', today:'Hôm nay', milkToday:'Sữa hôm nay', milkDay:'Sữa ngày này',
    bottles:function(n){return n+' cữ bình';}, breasts:function(n){return n+' lần ti mẹ';},
    sleep:'Ngủ', asleep:function(m){return 'Ngủ '+dur(m);}, since:function(t){return 'Đang ngủ từ '+t;},
    ago:function(d){return 'cách đây '+d;}, markSleep:'Ngủ lúc này', lastSleep:function(t,a){return 'Lần ngủ cuối: '+t+' (cách đây '+a+')';}, noSleep:'Chưa ghi giấc ngủ nào.',
    fellAsleep:'Bắt đầu ngủ', wokeUp:'Đã dậy', addSleep:'+ Thêm giấc ngủ', diapers:'Bỉm', pee:'Tè', poop:'Ị', both:'Cả hai',
    log:'Nhật ký', nothing:'Chưa có gì.', addFeeding:'+ Thêm cữ ăn', editFeeding:'Sửa cữ ăn', bottle:'Bình', breast:'Ti mẹ',
    left:'Trái', right:'Phải', pickSide:'Chọn bên trái và/hoặc phải', ml:'Lượng (ml)', addPreset:'+ Mức khác', newPreset:'Mức mới (ml)', add:'Thêm', removePreset:'Xóa mức', date:'Ngày', time:'Giờ', save:'Lưu', cancel:'Hủy', del:'Xóa',
    logDiaper:'Ghi bỉm', editDiaper:'Sửa bỉm', logSleep:'Ghi giấc ngủ', editSleep:'Sửa giấc ngủ', start:'Bắt đầu ngủ', end:'Thức dậy', still:'Vẫn đang ngủ',
    mlMilk:function(n,a){return (a?'khoảng ':'')+n+' ml sữa';}, approx:'Khoảng (không chính xác)', period:'Trong một khoảng thời gian', until:'Đến',
    prep:'Pha sữa', prepNow:'Vừa pha', editPrep:'Sửa giờ pha sữa', prepE:'Pha sữa',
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
    starting:'Đang khởi động…', progressTag:'Mỗi ngày lớn thêm một chút', settingsTag:'Tùy chỉnh theo ý bạn', language:'Ngôn ngữ', theme:'Giao diện', themes:{light:'Sáng',dark:'Tối',night:'Tối vào ban đêm'}, themeNote:'Tối từ 18 giờ đến 6 giờ sáng, ban ngày thì sáng.', password:'Mật khẩu (SECRET trong script)', wrong:'Sai mật khẩu', logout:'Đăng xuất trên máy này',
    homeTip:'iPhone: bấm Chia sẻ > Thêm vào MH chính để mở như một app. Dữ liệu dùng chung Google Sheet với app Android.',
    solid:'Ăn dặm', addSolid:'+ Thêm', noSolid:'Chưa ghi bữa ăn dặm nào.', chao:'Cháo', bot:'Bột', veg:'Rau', meat:'Thịt', dau:'Dầu', mo:'Mỡ', baseMl:{chao:'Lượng cháo (ml)',bot:'Lượng bột (ml)'}, vegG:'Rau (g)', meatG:'Thịt (g)', fatPick:'Dầu / mỡ',
    which:{veg:'Rau gì',meat:'Thịt gì',dau:'Dầu gì',mo:'Mỡ gì'}, eg:{veg:'Ví dụ: bí đỏ',meat:'Ví dụ: cá hồi',dau:'Ví dụ: dầu ô liu',mo:'Ví dụ: mỡ heo'},
    meals:function(n){return n+' bữa';}, solidPerDay:'Ăn dặm mỗi ngày (ml)', solidByMonth:'Ăn dặm trung bình mỗi ngày theo tháng (ml)',
    solidSum:function(a,n){return n?'Trung bình '+a+' ml/ngày trong '+n+' ngày có ăn dặm. Bấm vào một ngày để xem chi tiết.':'Chưa có bữa ăn dặm nào trong khoảng này.';}, prevMeal:'Ngày ăn dặm trước', nextMeal:'Ngày ăn dặm sau',
    about:'Thông tin', aboutText:function(){return 'BoSip bản web '+WEB_VERSION+'. Cần có mạng. Nguồn: '+PAGE_SRC+'.';} }
};
var S = { rows: [], date: todayISO(), view: 'day', range: 7, lang: store.getItem('bmt_lang') || ((navigator.language||'').indexOf('vi')===0?'vi':'en'), key: store.getItem('bmt_key') || '' };
function t(){ return T[S.lang]; }
function $(id){ return document.getElementById(id); }

// ---- theme ----
// 'light', 'dark' or 'night' (dark from 18:00 to 6:00), kept on this device. Until one is picked, the phone's own setting is used.
var phoneDark=window.matchMedia('(prefers-color-scheme: dark)');
function savedTheme(){ var v=store.getItem('bmt_theme'); return v==='light'||v==='dark'||v==='night' ? v : null; }
function currentTheme(){ return savedTheme() || (phoneDark.matches?'dark':'light'); }
function applyTheme(){
  var c=currentTheme(), h=new Date().getHours();
  document.documentElement.setAttribute('data-theme', c==='night' ? (h>=18||h<6?'dark':'light') : c);
}
applyTheme();
setInterval(applyTheme, 30000);
document.addEventListener('visibilitychange', function(){ if (!document.hidden) applyTheme(); });
if (phoneDark.addEventListener) phoneDark.addEventListener('change', function(){ applyTheme(); render(); });

var ICON={solid:'M2 11h20c0 4.1-2.5 7.6-6 9.1V22H8v-1.9C4.5 18.6 2 15.1 2 11zM7 3h2v6H7zM11 2h2v7h-2zM15 3h2v6h-2z',awake:'M22.94 12.66c.04-.21.06-.43.06-.66s-.02-.45-.06-.66a4.008 4.008 0 0 0-2.81-3.17 9.114 9.114 0 0 0-2.19-2.91C16.36 3.85 14.28 3 12 3s-4.36.85-5.94 2.26c-.92.81-1.67 1.8-2.19 2.91a3.994 3.994 0 0 0-2.81 3.17c-.04.21-.06.43-.06.66s.02.45.06.66a4.008 4.008 0 0 0 2.81 3.17 8.977 8.977 0 0 0 2.17 2.89C7.62 20.14 9.71 21 12 21s4.38-.86 5.97-2.28c.9-.8 1.65-1.79 2.17-2.89a3.998 3.998 0 0 0 2.8-3.17zM19 14c-.1 0-.19-.02-.29-.03-.2.67-.49 1.29-.86 1.86C16.6 17.74 14.45 19 12 19s-4.6-1.26-5.85-3.17c-.37-.57-.66-1.19-.86-1.86-.1.01-.19.03-.29.03-1.1 0-2-.9-2-2s.9-2 2-2c.1 0 .19.02.29.03.2-.67.49-1.29.86-1.86C7.4 6.26 9.55 5 12 5s4.6 1.26 5.85 3.17c.37.57.66 1.19.86 1.86.1-.01.19-.03.29-.03 1.1 0 2 .9 2 2s-.9 2-2 2zM7.5 14c.76 1.77 2.49 3 4.5 3s3.74-1.23 4.5-3h-9z',bottle:'m3 2 2.01 18.23C5.13 21.23 5.97 22 7 22h10c1.03 0 1.87-.77 1.99-1.77L21 2H3zm9 17c-1.66 0-3-1.34-3-3 0-2 3-5.4 3-5.4s3 3.4 3 5.4c0 1.66-1.34 3-3 3zm6.33-11H5.67l-.44-4h13.53l-.43 4z',breast:'M9 4c0-1.11.89-2 2-2s2 .89 2 2-.89 2-2 2-2-.89-2-2zm7 9a3.285 3.285 0 0 0-2-3c0-1.66-1.34-3-3-3s-3 1.34-3 3v7h2v5h3v-5h3v-4z',sleep:'M12.34 2.02C6.59 1.82 2 6.42 2 12c0 5.52 4.48 10 10 10 3.71 0 6.93-2.02 8.66-5.02-7.51-.25-12.09-8.43-8.32-14.96z',diaper:'M14 8v2h-3L8.31 8.82 7 12.75V22H3V12l1.58-4.63A2.003 2.003 0 0 1 7.3 6.18l4.15 1.83L14 8zM8 1c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm1 18h12v-2H9v2zm10.5-3c.83 0 1.5-.67 1.5-1.5s-.67-1.5-1.5-1.5-1.5.67-1.5 1.5.67 1.5 1.5 1.5zM13 12c0-.55-.45-1-1-1H9v2h2v1c0 1.1.9 2 2 2h2c1.1 0 2-.9 2-2v-3h-2v2h-2v-1z',prep:'M16.13 15.13 18 3h-4V2h-4v1H5c-1.1 0-2 .9-2 2v4c0 1.1.9 2 2 2h2.23l.64 4.13C6.74 16.05 6 17.43 6 19v1c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2v-1c0-1.57-.74-2.95-1.87-3.87zM5 9V5h1.31l.62 4H5zm7 10c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm2.29-5H9.72L8.33 5h7.34l-1.38 9z'};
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
function kind(r){ if (r.solid) return 'solid'; var s=simplify(r.type);
  if (/\bpha\b/.test(s)) return 'prep';
  if (/\bngu\b/.test(s)) return 'sleep';
  if (/\bti\s*me\b/.test(s)) return 'breast';
  var a=/\bte\b/.test(s), b=/\b(i|ia|cut|phan|phot)\b/.test(s);
  if (a&&b) return 'both'; if (b) return 'poop'; if (a) return 'pee'; return 'bottle'; }
function side(r){ var s=simplify(r.type), l=/\btrai\b/.test(s), rr=/\bphai\b/.test(s); return l&&rr?'b':l?'l':rr?'r':''; }
var TYPE = { bottle:'sữa', pee:'bỉm tè', poop:'bỉm ị', both:'bỉm tè + ị', sleep:'ngủ', prep:'pha sữa', solid:'ăn dặm' };
function breastType(sd){ return 'ti mẹ' + ({l:' trái', r:' phải', b:' trái + phải'}[sd] || ''); }

// ---- solid food (ăn dặm) ----
/** "Cháo 150 ml", then one line per item that was logged. */
function solidLines(o){
  var L=t(), out=[];
  function add(label, grams, name){ if (grams||name) out.push(label+(grams?' '+grams+' g':'')+(name?' · '+name:'')); }
  add(L.veg,o.veg,o.vegName); add(L.meat,o.meat,o.meatName);
  if (o.fat) { var full=simplify(o.fatName).indexOf(simplify(L[o.fat])+' ')===0; out.push(full ? L[o.fat]+o.fatName.slice(L[o.fat].length) : L[o.fat]+(o.fatName?' · '+o.fatName:'')); }
  return out;
}
/** Totals of some meals: ml per base, grams, and which of oil or fat was used. */
function solidTotals(meals){
  var o={n:meals.length, chao:0, bot:0, veg:0, meat:0, dau:false, mo:false};
  meals.forEach(function(r){ var m=r.solid; o[m.base]+=m.ml; o.veg+=m.veg; o.meat+=m.meat; if (m.fat) o[m.fat]=true; });
  return o;
}
/** Up to 5 [date, name] pairs for an item (veg, meat, dau or mo), newest day first, only from meals with the same base. */
function solidTips(base, item){
  var byDate={}, seen={};
  (((S.tips||{})[base]||{})[item]||[]).forEach(function(x){ byDate[x[0]]=x[1]; });
  // Meals on this device can be newer than the last reply from the Sheet; the day's last meal wins.
  S.rows.filter(function(r){ return r.solid&&r.solid.base===base; }).sort(function(a,b){ return b.time.localeCompare(a.time); }).forEach(function(r){
    var m=r.solid, name=item==='veg'?m.vegName:item==='meat'?m.meatName:m.fat===item?m.fatName:'';
    if (name && !seen[r.date]) { seen[r.date]=1; byDate[r.date]=name; }
  });
  return Object.keys(byDate).sort().reverse().slice(0,5).map(function(d){ return [d, byDate[d]]; });
}
/** The first 5 letters for a suggestion box, without the leading "thịt", "rau", "dầu" or "mỡ" that every name could share. */
function shortName(name){
  var x=name.replace(/^(thịt|rau|dầu|mỡ)\s+/i,'')||name, c=Array.from(x.charAt(0).toUpperCase()+x.slice(1));
  return c.length>5 ? c.slice(0,5).join('').trim()+'…' : c.join('');
}
function dayMonth(d){ var p=d.split('-'); return (+p[2])+'/'+(+p[1]); }
function tipBoxes(base, item){
  return solidTips(base,item).map(function(x){ return '<button type="button" data-tip="'+esc(x[1])+'" aria-label="'+esc(x[1])+'"><small>'+dayMonth(x[0])+'</small>'+esc(shortName(x[1]))+'</button>'; }).join('');
}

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
    // A save that is slow is still running on the server: sending it again through the fallback
    // only queues a second copy behind it. Saves wait longer and never resend on a timeout.
    var isSave = fn === 'api_save';
    networkTimer=setTimeout(function(){
      if(isSave) finish({ok:false,error:'Request timed out'}); else fallback(new Error('HTTP request timed out'));
    }, isSave ? 45000 : 10000);
    fetch(EXEC_URL,{method:'POST',redirect:'follow',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(body)})
      .then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json();})
      .then(finish).catch(fallback);
  }else fallback(new Error('Fetch unavailable'));
}
function load(done){
  done = done || function(){};
  status(t().loading);
  call('api_load', [S.key, store.getItem('bmt_rows') ? (store.getItem(dayRevKey(S.date)) || '') : '', S.date], function(res){
    if (!res || !res.ok) { done(); if (res && res.error==='wrong key') return showLogin(t().wrong); status(t().failed(res&&res.error||'No response'), true); return; }
    setServerRevision(res.rev);
    if (!res.unchanged) {
      var prev = S.rows.filter(function(r){ return r.date !== S.date && !(kind(r)==='sleep' && r.end && iso(new Date(endTs(r)))===S.date); });
      S.rows = prev.concat(dayRows(res));
      cacheRows(res.rev, S.date);
      clearChartCaches();
    }
    lastSync=nowHM(); status(t().synced(lastSync)); render(); done();
  });
}
/** Fetch the current Progress range into the chart cache so the tab opens instantly. */
function preloadProgress(done){
  var today=todayISO(), range=S.range;
  if (loadChartCache(range,today)) return done();
  var monthly=range===90||range>=365, first;
  if (monthly){ var n=range===90?3:range===365?12:24, p=today.split('-'); first=iso(new Date(+p[0],+p[1]-n+1,1)); } // same start as renderMonthlyRange
  else first=addDays(today,-(range-1));
  call('api_chart',[S.key,first,today,monthly],function(res){ if(res&&res.ok){ setServerRevision(res.rev); saveChartCache(range,today,res); } done(); });
}
/** The 7 makes days that were cached before solid food existed load once more. */
function dayRevKey(date){ return 'bmt_rev7_'+date; }
function dayRows(res){
  if (res.tips) { S.tips=res.tips; try { store.setItem('bmt_tips', JSON.stringify(res.tips)); } catch(e) {} }
  return res.rows.concat(res.solids||[]);
}
function cacheRows(rev, date){
  try { store.setItem('bmt_rows', JSON.stringify(S.rows)); store.setItem(dayRevKey(date), rev || ''); } catch(e) { store.removeItem('bmt_rows'); }
}
function setServerRevision(rev){
  if (rev) { try { store.setItem('bmt_server_rev', rev); } catch(e) {} }
}
function chartCacheKey(range){ return 'bmt_chart_v3_'+range; }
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
// One save request at a time: changes made while a save is running are sent together afterwards.
var saving=false, pendingSave={upserts:{}, deletes:{}};
function save(upserts, deletes){
  var del={}; (deletes||[]).forEach(function(u){del[u]=1;});
  upserts.forEach(function(u){del[u.uid]=1;});
  S.rows = S.rows.filter(function(r){return !del[r.uid];}).concat(upserts);
  upserts.forEach(function(u){ pendingSave.upserts[u.uid]=u; delete pendingSave.deletes[u.uid]; });
  (deletes||[]).forEach(function(id){ pendingSave.deletes[id]=1; delete pendingSave.upserts[id]; });
  clearChartCaches();
  render(); status(t().saving);
  flushSave();
}
function flushSave(){
  if (saving) return;
  var ups=Object.keys(pendingSave.upserts).map(function(k){return pendingSave.upserts[k];}), dels=Object.keys(pendingSave.deletes);
  if (!ups.length && !dels.length) return;
  pendingSave={upserts:{}, deletes:{}}; saving=true;
  call('api_save', [S.key, ups, dels, S.date], function(res){
    saving=false;
    if (!res || !res.ok) {
      // Keep the failed changes (unless changed again meanwhile) so the next save sends them too.
      ups.forEach(function(u){ if(!pendingSave.upserts[u.uid]&&!pendingSave.deletes[u.uid]) pendingSave.upserts[u.uid]=u; });
      dels.forEach(function(id){ if(!pendingSave.upserts[id]) pendingSave.deletes[id]=1; });
      status(t().failed(res&&res.error||'No response'), true); return;
    }
    setServerRevision(res.rev);
    if (Object.keys(pendingSave.upserts).length || Object.keys(pendingSave.deletes).length) return flushSave();
    var other = S.rows.filter(function(r){ return r.date !== S.date && !(kind(r)==='sleep' && r.end && iso(new Date(endTs(r)))===S.date); });
    S.rows = other.concat(dayRows(res)); cacheRows(res.rev, S.date); lastSync=nowHM(); status(t().synced(lastSync)); render();
  });
}
var lastSync='';
function status(msg, err){ var el=$('status'); el.textContent=msg; el.className='status'+(err?' err':''); }
function row(date,time,type,ml,end,id,approx){ return {uid:id||uid(), date:date, time:time, type:type, ml:ml||0, end:end||'', approx:!!approx, updated:Date.now()}; }

// ---- motion ----
/** Replaces the content only when it changed, so a refresh does not restart running animations. */
function setHtml(id, html){ var el=$(id); if (el._html===html && el.firstChild) return; el._html=html; el.innerHTML=html; }
/** Plays a one-off CSS animation class on an element. */
function play(el, cls){
  el.classList.remove('enter','fromR','fromL','pop','hop'); void el.offsetWidth; el.classList.add(cls);
  el.addEventListener('animationend', function end(e){ if (e.target!==el) return; el.classList.remove(cls); el.removeEventListener('animationend', end); });
}
var logSeen={}, lastNumbers={};
/** Pops the numbers that changed since the last render of the same day; the baby and horse hop for new milk. */
function animateChanges(date, now){
  var old=lastNumbers; lastNumbers=now; now.date=date;
  if (old.date!==date) return;
  if (old.milk!==now.milk) { play($('milkTotal'),'pop'); document.querySelectorAll('.milkcard img').forEach(function(i){ play(i,'hop'); }); }
  if (old.solid!==now.solid) play($('solidTotal'),'pop');
  if (old.pee!==now.pee) play($('peeN'),'pop');
  if (old.poop!==now.poop) play($('poopN'),'pop');
  if (old.sleep!==now.sleep) play($('sleepBadge'),'pop');
}

// ---- bottom bar ----
var barShown=true, scrollY0=0, scrollAcc=0;
function showBar(on){ if (barShown===on) return; barShown=on; $('nav').classList.toggle('away', !on); placeFab(); }
window.addEventListener('scroll', function(){
  // Clamped, so the rubber-band bounce at either end on iPhone is not read as a scroll.
  var max=document.documentElement.scrollHeight-window.innerHeight, y=Math.max(0,Math.min(max,window.pageYOffset)), dy=y-scrollY0;
  scrollY0=y;
  if (y<=0) { scrollAcc=0; return showBar(true); }
  if (dy*scrollAcc<0) scrollAcc=0;
  scrollAcc+=dy;
  if (scrollAcc>12) showBar(false); else if (scrollAcc<-12) showBar(true);
}, {passive:true});

// ---- movable Add feeding button ----
// Position as fractions of the free area (1,1 = bottom right), so it survives rotation. Kept on this device.
var FAB_MARGIN=16, fabPos=(function(){ var p=(store.getItem('bmt_fab')||'').split(',').map(Number); return p.length===2&&p[0]>=0&&p[0]<=1&&p[1]>=0&&p[1]<=1 ? {x:p[0],y:p[1]} : {x:1,y:1}; })();
/** Room the button can travel left/up from its corner, and how far the visible bottom bar pushes it up. */
function fabRoom(){
  var b=$('addFeed'), bottom=parseFloat(getComputedStyle(b).bottom)||FAB_MARGIN, mascot=b.querySelector('.mascot').offsetHeight;
  return { x:Math.max(0,window.innerWidth-b.offsetWidth-2*FAB_MARGIN), y:Math.max(0,window.innerHeight-b.offsetHeight-mascot-bottom-8),
    lift:barShown ? $('nav').offsetHeight-(bottom-FAB_MARGIN) : 0 };
}
function moveFab(x, y){ $('addFeed').style.transform='translate3d('+Math.round(x)+'px,'+Math.round(y)+'px,0)'; }
function placeFab(){
  if (fabDrag || !$('addFeed').offsetWidth) return;
  var r=fabRoom(); moveFab((fabPos.x-1)*r.x, Math.min((fabPos.y-1)*r.y, -r.lift));
}
var fabDrag=null, fabPress=null, fabReleased=0;
function fabRelease(e){
  if (fabPress && (!e || e.pointerId===fabPress.id)) { clearTimeout(fabPress.timer); fabPress=null; }
  if (!fabDrag || (e && e.pointerId!==fabDrag.id)) return;
  var d=fabDrag; fabDrag=null; fabReleased=Date.now();
  $('addFeed').classList.remove('held');
  // Resting on the bottom limit means "at the bottom": it then follows the bar up and down.
  fabPos={ x:d.r.x ? 1+d.x/d.r.x : 1, y:d.y>=-d.r.lift-1 || !d.r.y ? 1 : 1+d.y/d.r.y };
  store.setItem('bmt_fab', fabPos.x.toFixed(4)+','+fabPos.y.toFixed(4));
  placeFab();
}

// ---- rendering ----
function render(){
  var L=t(), d=S.date, st=stats(d), isToday = d===todayISO();
  document.documentElement.lang = S.lang;
  $('tDay').setAttribute('aria-label',L.day); $('tProg').setAttribute('aria-label',L.progress); $('tSet').setAttribute('aria-label',L.settings);
  ['Day','Progress','Settings'].forEach(function(v){ $('view'+v).classList.toggle('hidden', S.view!==v.toLowerCase()); });
  $('tDay').className=S.view==='day'?'on':''; $('tProg').className=S.view==='progress'?'on':''; $('tSet').className=S.view==='settings'?'on':'';
  // day
  var p=d.split('-');
  $('dayTitle').textContent = isToday ? L.today : new Date(+p[0],p[1]-1,+p[2]).toLocaleDateString(S.lang==='vi'?'vi-VN':'en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'});
  $('next').disabled = isToday;
  $('milkLabel').textContent = isToday?L.milkToday:L.milkDay; $('milkTotal').textContent = (st.approx?'~':'')+st.ml+' ml';
  var latestPs=prepStatus(), ps=latestPs, now=Date.now(); if (ps && now-ps.expires>6*3600e3) ps=null;
  $('prepLabel').textContent=L.prep; $('prepRule').textContent=L.prepRule;
  $('prepAt').textContent = ps ? fmtTime(ps.prep) : '';
  $('prepRule').textContent = ps ? '' : L.prepRule;
  $('prepBar').classList.toggle('hidden', !ps);
  if (ps){ var fr=Math.max(0,Math.min(1,(ps.expires-now)/Math.max(1,ps.expires-ps.prep))); var bi=$('prepBar').firstChild; bi.style.width=(fr*100)+'%'; bi.style.background=fr>0?'var(--prep)':'var(--err)'; }
  $('prepTickBox').classList.toggle('hidden', !ps); $('prepTick').checked = !!(ps && ps.touched);
  $('prepTouched').textContent = ps && ps.touched ? L.touched(fmtTime(ps.touched)) : L.touchedBox;
  var pu=$('prepUntil');
  if (!ps) { pu.textContent=L.noPrep; pu.style.color=''; }
  else if (now<ps.expires){ pu.textContent=L.goodUntil(fmtTime(ps.expires), dur(Math.floor((ps.expires-now)/60000)+1)); pu.style.color='var(--prep)'; }
  else { pu.textContent=L.expired(fmtTime(ps.expires)); pu.style.color='var(--err)'; }
  $('prepBtn').innerHTML='<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg>'+esc(L.prepNow); $('prepBtn').classList.toggle('hidden', !isToday);
  $('milkSub').textContent = L.bottles(st.bottles) + (st.breast? ', '+L.breasts(st.breast):'');
  var so=solidTotals(S.rows.filter(function(r){ return r.solid && r.date===d; }));
  $('solidLabel').textContent=L.solid; $('addSolid').textContent=L.addSolid;
  $('solidTotal').textContent=['chao','bot'].filter(function(b){ return so[b]; }).map(function(b){ return so[b]+' ml '+L[b].toLowerCase(); }).join(' + ');
  $('solidSub').textContent=so.n ? [L.meals(so.n)].concat(so.veg?L.veg.toLowerCase()+' '+so.veg+' g':[], so.meat?L.meat.toLowerCase()+' '+so.meat+' g':[], so.dau?L.dau.toLowerCase():[], so.mo?L.mo.toLowerCase():[]).join(' · ') : L.noSolid;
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
  $('logLabel').textContent=L.log; $('addFeed').lastChild.textContent=L.addFeeding; $('addFeed').classList.toggle('hidden', S.view!=='day');
  // Each sleep gives two lines: "fell asleep" on its start, "woke up" on its end (deleting that one = still asleep).
  var items=S.rows.filter(function(r){return r.date===d;}).map(function(r){return {r:r, t:r.time};});
  S.rows.forEach(function(r){ if (kind(r)==='sleep' && r.end && iso(new Date(endTs(r)))===d) items.push({r:r, t:r.end, wake:true}); });
  items.sort(function(a,b){return b.t.localeCompare(a.t) || (b.wake?1:0)-(a.wake?1:0);});
  var before=logSeen.date===d ? logSeen.keys : null, keys={};
  setHtml('log', items.length ? items.map(function(it){
    var r=it.r, k=kind(r), txt, color, key=r.uid+(it.wake?'w':''), cls='entry'+(before&&!before[key]?' new':'');
    keys[key]=1;
    if (it.wake) return '<div class="'+cls+'" data-uid="'+esc(r.uid)+'" data-wake="1"><span class="t">'+esc(r.end)+'</span>'+icon('awake','var(--awake)')+'<span>'+esc(L.wokeE(dur(Math.round((endTs(r)-ts(r))/60000))))+'</span></div>';
    if (k==='solid') return '<div class="'+cls+'" data-uid="'+esc(r.uid)+'"><span class="t">'+esc(r.time)+'</span>'+icon('solid',r.solid.base==='bot'?'var(--bot)':'var(--chao)')+
      '<span style="min-width:0;overflow-wrap:anywhere">'+esc(L[r.solid.base]+' '+r.solid.ml+' ml')+solidLines(r.solid).map(function(x){ return '<small class="what">'+esc(x)+'</small>'; }).join('')+'</span></div>';
    if (k==='bottle'){txt=L.mlMilk(r.ml,r.approx);color='var(--p)';}
    else if (k==='prep'){txt=L.prepE;color='var(--mute)';}
    else if (k==='breast'){txt=L.bf(side(r));color='var(--breast)';}
    else if (k==='sleep'){txt=L.fellE;color='var(--sleep)';}
    else {txt=L.diaperE(k);color=k==='pee'?'var(--pee)':'var(--poop)';}
    return '<div class="'+cls+'" data-uid="'+esc(r.uid)+'"><span class="t">'+esc(r.time)+(k==='bottle'&&r.end?'<small>–'+esc(r.end)+'</small>':'')+'</span>'+icon(k==='pee'||k==='poop'||k==='both'?'diaper':k, color)+'<span>'+esc(txt)+'</span></div>';
  }).join('') : '<div class="status" style="text-align:left">'+L.nothing+'</div>');
  logSeen={date:d, keys:keys};
  animateChanges(d, {milk:st.ml, solid:so.n+'/'+(so.chao+so.bot), pee:st.pee, poop:st.poop, sleep:og?1:0});
  placeFab();
  // progress
  $('progTitle').textContent=L.progress; $('progTag').textContent=L.progressTag;
  $('ranges').innerHTML=[7,15,30,90,365,730].map(function(n){return '<button class="chip'+(S.range===n?' on':'')+'" data-range="'+n+'">'+rangeLabel(n)+'</button>';}).join('');
  if (S.view==='progress') renderProgress();
  // settings
  $('setTitle').textContent=L.settings; $('setTag').textContent=L.settingsTag; $('langLabel').textContent=L.language;
  $('langs').innerHTML=[['en','English'],['vi','Tiếng Việt']].map(function(x){return '<button class="chip'+(S.lang===x[0]?' on':'')+'" data-lang="'+x[0]+'">'+x[1]+'</button>';}).join('');
  $('themeLabel').textContent=L.theme; $('themeNote').textContent=currentTheme()==='night'?L.themeNote:'';
  $('themes').innerHTML=['light','dark','night'].map(function(x){return '<button class="chip'+(currentTheme()===x?' on':'')+'" data-pick="'+x+'">'+L.themes[x]+'</button>';}).join('');
  $('homeTip').textContent=L.homeTip; $('logout').textContent=L.logout;
  $('aboutLabel').textContent=L.about; $('aboutText').textContent=L.aboutText();
}
var chartRequest=0;
function clearCharts(){ ['chMilk','chSolid','solidDay','chDiaper'].forEach(function(id){ setHtml(id,''); }); }
function chartsLoading(){ ['sMilk','sSolid','sDiaper'].forEach(function(id){ $(id).textContent=t().loading; }); clearCharts(); }
function solidLegend(){ var L=t(); setHtml('lSolid',['chao','bot'].map(function(b){ return '<span><i class="dot" style="background:var(--'+b+')"></i>'+esc(L[b])+'</span>'; }).join('')); }
function progressLoadError(res){
  var message=res&&res.error?res.error:'No response from server';
  var text=t().progressError(message);
  $('sMilk').textContent=text;$('sSolid').textContent=text;$('sDiaper').textContent=text;
  clearCharts();
}
function renderMonthlyRange(monthCount){
  var L=t(),today=todayISO(),p=today.split('-'),first=iso(new Date(+p[0],+p[1]-monthCount+1,1)),range=S.range,request=++chartRequest,cached=loadChartCache(range,today);
  solidLegend();$('cSolid').textContent=L.solidByMonth;$('cMilk').textContent=L.milkByMonth;$('cDiaper').textContent=L.diapersByMonth;
  if(cached) renderMonthlyChart(monthCount,today,cached.result);
  else chartsLoading();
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
  setHtml('chMilk',chart(ds,[months.map(function(m){return m.ml;})],['var(--p)'],0,function(v){return v;},lab,true));
  var solidMap={};(res.solidMonthly||[]).forEach(function(m){solidMap[m.month]=m;});
  var sm=months.map(function(m){return solidMap[m.month]||{chao:0,bot:0,days:0};}),sc=sm[sm.length-1];
  $('sSolid').textContent=L.monthNote(cn,(sc.chao+sc.bot)+' ml',sc.days);
  setHtml('chSolid',chart(ds,[sm.map(function(m){return m.chao;}),sm.map(function(m){return m.bot;})],['var(--chao)','var(--bot)'],0,function(v){return v;},lab,true,{}));
  setHtml('solidDay','');
  $('sDiaper').textContent=L.monthNote(cn,ten(c.pee)+' '+L.peeW+', '+ten(c.poop)+' '+L.poopW,c.dN);
  setHtml('chDiaper',chart(ds,[months.map(function(m){return m.pee;}),months.map(function(m){return m.poop;})],['var(--pee)','var(--poop)'],0,ten,lab,true));
}
function rangeLabel(n){
  var vi=S.lang==='vi';
  return ({7:vi?'7 ngày':'7 days',15:vi?'15 ngày':'15 days',30:vi?'1 tháng':'1 month',90:vi?'3 tháng':'3 months',365:vi?'1 năm':'1 year',730:vi?'2 năm':'2 years'})[n]||String(n);
}
function renderProgress(){
  if(S.range===90||S.range>=365)return renderMonthlyRange(S.range===90?3:S.range===365?12:24);
  var L=t(),days=[],today=todayISO(),range=S.range,request=++chartRequest,cached=loadChartCache(range,today);
  for(var i=range-1;i>=0;i--)days.push(addDays(today,-i));
  solidLegend();$('cSolid').textContent=L.solidPerDay;$('cMilk').textContent=L.milkPerDay;$('cDiaper').textContent=L.diapersPerDay;
  if(cached) renderDailyChart(range,days,cached.result);
  else chartsLoading();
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
  setHtml('chMilk',chart(days,[st.map(function(s){return s.ml;})],['var(--p)'],avgMl,function(v){return v;}));
  renderSolidChart(days,res.solids||[]);
  var pe=st.reduce(function(a,s){return a+s.pee;},0),po=st.reduce(function(a,s){return a+s.poop;},0);
  $('sDiaper').textContent=L.diaperSum(pe,po,range);
  setHtml('chDiaper',chart(days,[st.map(function(s){return s.pee;}),st.map(function(s){return s.poop;})],['var(--pee)','var(--poop)'],0,function(v){return v;}));
}
/** Solid food: one bar a day (cháo and bột stacked), and everything eaten on the picked day underneath. */
function renderSolidChart(days, meals){
  var L=t(), by={};
  meals.forEach(function(r){ (by[r.date]=by[r.date]||[]).push(r); });
  var logged=days.filter(function(d){ return by[d]; }), day=by[S.solidDay]&&logged.indexOf(S.solidDay)>=0 ? S.solidDay : logged[logged.length-1];
  var tot=days.map(function(d){ return solidTotals(by[d]||[]); });
  var avg=logged.length ? Math.round(tot.reduce(function(a,x){ return a+x.chao+x.bot; },0)/logged.length) : 0;
  $('sSolid').textContent=L.solidSum(avg,logged.length);
  setHtml('chSolid',chart(days,[tot.map(function(x){return x.chao;}),tot.map(function(x){return x.bot;})],['var(--chao)','var(--bot)'],avg,function(v){return v;},null,false,{picked:day}));
  if (!day) return setHtml('solidDay','');
  var i=logged.indexOf(day), p=day.split('-'), x=solidTotals(by[day]);
  function step(to, label, sign){ return '<button data-day="'+(to||'')+'"'+(to?'':' disabled')+' aria-label="'+label+'">'+sign+'</button>'; }
  setHtml('solidDay','<div class="mealday">'+step(logged[i-1],L.prevMeal,'‹')+'<b>'+esc(new Date(+p[0],p[1]-1,+p[2]).toLocaleDateString(S.lang==='vi'?'vi-VN':'en-GB',{weekday:'short',day:'numeric',month:'numeric'}))+' · '+esc(L.meals(x.n))+' · '+(x.chao+x.bot)+' ml</b>'+step(logged[i+1],L.nextMeal,'›')+'</div>'+
    by[day].slice().sort(function(a,b){ return a.time.localeCompare(b.time); }).map(function(r){
      return '<div class="meal"><span class="t">'+esc(r.time)+'</span><span style="min-width:0">'+esc(L[r.solid.base]+' '+r.solid.ml+' ml')+solidLines(r.solid).map(function(l){ return '<span>'+esc(l)+'</span>'; }).join('')+'</span></div>'; }).join(''));
  $('chSolid').onclick=$('solidDay').onclick=function(e){ var b=e.target.closest('[data-day]'), d=b&&b.getAttribute('data-day'); if (d && by[d]) { S.solidDay=d; renderSolidChart(days, meals); } };
}
/** Bars side by side, or on top of each other when stack is given; stack.picked is the highlighted day. */
function chart(days, series, colors, avg, fmt, lab, showAll, stack){
  var W=340,H=190,L=34,B=18,Tp=12, cw=W-L, ch=H-B-Tp;
  var tops=stack ? [days.map(function(d,i){ return series.reduce(function(a,s){ return a+s[i]; },0); })] : series;
  var max=Math.max.apply(null,[avg].concat(tops.map(function(s){return Math.max.apply(null,s);})));
  max = max<=0?4:Math.ceil(max/4/ (max>100?50:max>20?5:1))*4*(max>100?50:max>20?5:1);
  var slot=cw/days.length, gw=slot*0.7, bw=gw/tops.length, out='<svg viewBox="0 0 '+W+' '+H+'" width="100%">';
  for (var g=0; g<=4; g++){ var y=Tp+ch-ch*g/4; out+='<line x1="'+L+'" x2="'+W+'" y1="'+y+'" y2="'+y+'" stroke="var(--line)"/><text x="'+(L-4)+'" y="'+(y+3)+'" text-anchor="end">'+fmt(Math.round(max*g/4))+'</text>'; }
  var every=showAll?1:Math.max(1,Math.ceil(days.length/7));
  days.forEach(function(d,i){
    var x0=L+slot*i+(slot-gw)/2;
    if (stack) {
      if (stack.picked===d) out+='<rect x="'+(L+slot*i)+'" y="'+Tp+'" width="'+slot+'" height="'+ch+'" rx="4" fill="var(--p)" opacity=".13"/>';
      var base=0; series.forEach(function(s,j){ if (!s[i]) return; var h=ch*s[i]/max; base+=h; out+='<rect x="'+(x0+1)+'" y="'+(Tp+ch-base)+'" width="'+Math.max(1,bw-2)+'" height="'+h+'" rx="3" fill="'+colors[j]+'"/>'; });
      if (base && (showAll||days.length<=14)) out+='<text x="'+(x0+bw/2)+'" y="'+(Tp+ch-base-2)+'" text-anchor="middle" style="font-size:8px">'+fmt(tops[0][i])+'</text>';
      if ('picked' in stack) out+='<rect data-day="'+d+'" x="'+(L+slot*i)+'" y="0" width="'+slot+'" height="'+H+'" fill="transparent" style="cursor:pointer"/>';
    } else
    series.forEach(function(s,j){ var v=s[i]; if(!v) return; var h=ch*v/max;
      out+='<rect x="'+(x0+bw*j+1)+'" y="'+(Tp+ch-h)+'" width="'+Math.max(1,bw-2)+'" height="'+h+'" rx="3" fill="'+colors[j]+'"/>';
      if (showAll||days.length<=14) out+='<text x="'+(x0+bw*j+bw/2)+'" y="'+(Tp+ch-h-2)+'" text-anchor="middle" style="font-size:8px">'+fmt(v)+'</text>'; });
    if ((days.length-1-i)%every===0){ var p=d.split('-'); out+='<text x="'+(L+slot*i+slot/2)+'" y="'+(H-3)+'" text-anchor="middle">'+(lab?lab(d):(+p[2])+'/'+(+p[1]))+'</text>'; }
  });
  if (avg>0){ var ya=Tp+ch-ch*avg/max; out+='<line x1="'+L+'" x2="'+W+'" y1="'+ya+'" y2="'+ya+'" stroke="var(--breast)" stroke-width="2" stroke-dasharray="6 5"/>'; }
  return out+'</svg>';
}

// ---- dialogs ----
var closeTimer=null;
function openSheet(html){ clearTimeout(closeTimer); $('sheet').innerHTML=html; $('modal').classList.remove('hidden','closing'); }
function closeSheet(){
  if (document.activeElement) document.activeElement.blur();
  $('modal').classList.add('closing'); clearTimeout(closeTimer);
  closeTimer=setTimeout(function(){ $('modal').classList.add('hidden'); $('modal').classList.remove('closing'); $('sheet').innerHTML=''; }, 180);
}
function dateTimeFields(date,time,label){ var L=t(); return '<div class="row"><div class="field"><label>'+L.date+'</label><input type="date" id="fDate" value="'+date+'"></div><div class="field"><label>'+(label||L.time)+'</label><input type="time" id="fTime" value="'+time+'"></div></div>'; }
function buttons(canDelete){ var L=t(); return '<div class="row" style="margin-top:14px">'+(canDelete?'<button class="ghost" id="fDel" style="color:var(--err)">'+L.del+'</button>':'')+'<button class="ghost" id="fCancel">'+L.cancel+'</button><button id="fSave">'+L.save+'</button></div>'; }
function defaults(){ return S.date===todayISO() ? nowHM() : '12:00'; }

var QUICK_ML=[30,60,90,120,150,180];
/** The user's own quick amounts, kept on this device. */
function customAmounts(){ return (store.getItem('bmt_amounts')||'').split(',').map(Number).filter(function(n){return n>0&&n<=2000;}); }
function setCustomAmounts(a){ store.setItem('bmt_amounts', a.join(',')); }
function feedDialog(r, start){
  var L=t(), isNew=!r, k=r?kind(r):start||'bottle', sd=r?side(r):'';
  var oldNoSide = r && k==='breast' && !sd;
  openSheet('<h2>'+(isNew?L.addFeeding.replace('+ ',''):L.editFeeding)+'</h2>'+
    // A meal lives in its own tab of the Sheet, so an entry can't be switched between milk and solid food afterwards.
    '<div class="chips">'+[['bottle','fBottle',L.bottle],['breast','fBreast',L.breast],['solid','fSolid',L.solid]].filter(function(x){ return isNew || (x[0]==='solid')===(k==='solid'); }).map(function(x){ return '<button class="chip" id="'+x[1]+'">'+x[2]+'</button>'; }).join('')+'</div>'+
    '<div id="fSolidBox"></div>'+
    '<div id="fMlBox" class="field"><label>'+L.ml+'</label><input type="number" inputmode="numeric" id="fMl" value="'+(r&&k==='bottle'?r.ml:'')+'">'+
      '<div class="chips" style="margin-top:8px" id="fPresets"></div>'+
      '<div id="fNewBox" class="hidden"><input type="number" inputmode="numeric" id="fNew" placeholder="'+L.newPreset+'" aria-label="'+L.newPreset+'"><button id="fNewAdd">'+L.add+'</button></div>'+
      '<div class="field"><label><input type="checkbox" id="fApprox"'+(r&&r.approx?' checked':'')+'> '+L.approx+'</label></div></div>'+
    '<div id="fSideBox" class="field"><label><input type="checkbox" id="fL"'+(sd==='l'||sd==='b'?' checked':'')+'> '+L.left+'</label> <label><input type="checkbox" id="fR"'+(sd==='r'||sd==='b'?' checked':'')+'> '+L.right+'</label><div class="status err" style="text-align:left" id="fSideErr"></div></div>'+
    dateTimeFields(r?r.date:S.date, r?r.time:defaults()) +
    '<div id="fPeriodBox"><div class="field"><label><input type="checkbox" id="fPeriod"'+(r&&r.end?' checked':'')+'> '+L.period+'</label></div>'+
    '<div class="field" id="fUntilBox"><label>'+L.until+'</label><input type="time" id="fUntil" value="'+(r&&r.end?r.end:'')+'"></div></div>' + buttons(!isNew));
  var breast = k==='breast', solid = k==='solid', meal = solidForm(r&&r.solid);
  function per(){ var on=!breast&&!solid&&$('fPeriod').checked; $('fUntilBox').classList.toggle('hidden', !$('fPeriod').checked); $('fTime').previousSibling.textContent = on ? L.time : L.feedTime; }
  $('fPeriod').onchange=per; per();
  function mode(next){
    k=next; breast=k==='breast'; solid=k==='solid';
    [['fBottle','bottle'],['fBreast','breast'],['fSolid','solid']].forEach(function(x){ if ($(x[0])) $(x[0]).className='chip'+(k===x[1]?' on':''); });
    $('fSolidBox').classList.toggle('hidden',!solid); $('fMlBox').classList.toggle('hidden',breast||solid); $('fSideBox').classList.toggle('hidden',!breast); $('fPeriodBox').classList.toggle('hidden',breast||solid);
    $('fDate').parentNode.classList.toggle('hidden',solid); // a meal goes on the day that is open
    per();
  }
  mode(k);
  [['fBottle','bottle'],['fBreast','breast'],['fSolid','solid']].forEach(function(x){ if ($(x[0])) $(x[0]).onclick=function(){ mode(x[1]); }; });
  function presets(){
    var own=customAmounts();
    $('fPresets').innerHTML=QUICK_ML.concat(own).sort(function(a,b){return a-b;}).map(function(n){
      return '<button class="chip" data-ml="'+n+'">'+n+(own.indexOf(n)>=0?'<span class="x" data-rm="'+n+'" role="button" aria-label="'+L.removePreset+' '+n+'">×</span>':'')+'</button>'; }).join('')+
      '<button class="chip add" id="fAddPreset">'+L.addPreset+'</button>';
  }
  presets();
  $('fPresets').onclick=function(e){
    var rm=e.target.getAttribute('data-rm'), chip=e.target.closest('[data-ml]');
    if (rm) { setCustomAmounts(customAmounts().filter(function(n){return n!==+rm;})); presets(); }
    else if (chip) $('fMl').value=chip.getAttribute('data-ml');
    else if (e.target.id==='fAddPreset') { $('fNewBox').classList.toggle('hidden'); if (!$('fNewBox').classList.contains('hidden')) $('fNew').focus(); }
  };
  function addPreset(){
    var n=parseInt($('fNew').value,10); if(!(n>0&&n<=2000)) { $('fNew').focus(); return; }
    if (QUICK_ML.concat(customAmounts()).indexOf(n)<0) setCustomAmounts(customAmounts().concat(n));
    $('fMl').value=n; $('fNew').value=''; $('fNewBox').classList.add('hidden'); presets();
  }
  $('fNewAdd').onclick=addPreset;
  $('fNew').onkeydown=function(e){ if (e.key==='Enter') { e.preventDefault(); addPreset(); } };
  wire(r, function(){
    var date=$('fDate').value, time=$('fTime').value; if(!date||!time) return false;
    if (solid){ var m=meal(); if (!m) return false; var x=row(date,time,TYPE.solid,0,'',r&&r.uid); x.solid=m; return x; }
    if (breast){ var l=$('fL').checked, rr=$('fR').checked, s=l&&rr?'b':l?'l':rr?'r':'';
      if (!s && !oldNoSide){ $('fSideErr').textContent=L.pickSide; return false; }
      return row(date,time,breastType(s),0,'',r&&r.uid); }
    var ml=parseInt($('fMl').value,10); if(!(ml>0&&ml<=2000)) { $('fMl').focus(); return false; }
    var until = $('fPeriod').checked ? $('fUntil').value : '';
    return row(date,time,TYPE.bottle,ml,until,r&&r.uid,$('fApprox').checked);
  });
}
/** Builds the solid food fields in #fSolidBox. Returns a function that reads them, or gives null when the ml is missing. */
function solidForm(o){
  var L=t(), base=o?o.base:'chao', fat=o?o.fat:'';
  function chips(id, keys){ return '<div class="chips" id="'+id+'">'+keys.map(function(x){ return '<button type="button" class="chip" data-v="'+x+'">'+L[x]+'</button>'; }).join('')+'</div>'; }
  function what(item, name){ return '<div class="field what" id="'+item+'What"><label></label><input type="text" maxlength="100" autocomplete="off" id="'+item+'Name" value="'+esc(name||'')+'"></div>'; }
  function gramRow(item, label, v, name){ return '<div class="solidrow"><div class="line" id="'+item+'Line"><div class="field g"><label>'+label+'</label><input type="number" inputmode="numeric" id="'+item+'G" value="'+(v||'')+'"></div>'+what(item,name)+'</div><div class="tips" id="'+item+'Tips"></div></div>'; }
  $('fSolidBox').innerHTML='<div style="margin-top:10px">'+chips('sBase',['chao','bot'])+'</div><div class="field" style="margin:8px 0"><label id="sMlLabel"></label><input type="number" inputmode="numeric" id="sMl" value="'+(o?o.ml:'')+'"></div>'+
    gramRow('veg',L.vegG,o&&o.veg,o&&o.vegName)+gramRow('meat',L.meatG,o&&o.meat,o&&o.meatName)+
    '<div class="solidrow"><div class="line named" id="fatLine"><div class="field"><label>'+L.fatPick+'</label>'+chips('sFat',['dau','mo'])+'</div>'+what('fat',o&&o.fatName)+'</div><div class="tips" id="fatTips"></div></div>';
  function grams(id){ var n=parseInt($(id).value,10); return n>0 ? Math.min(n,2000) : 0; }
  // A name without grams can come from a row typed in the Sheet: keep showing it.
  var bare={ veg:o&&!o.veg&&o.vegName, meat:o&&!o.meat&&o.meatName };
  function shown(item){ return item==='fat' ? !!fat : grams(item+'G')>0 || !!bare[item]; }
  function name(item){ return shown(item) ? $(item+'Name').value.replace(/\s+/g,' ').trim() : ''; }
  function upd(){
    $('sMlLabel').textContent=L.baseMl[base];
    [['sBase',base],['sFat',fat]].forEach(function(x){ $(x[0]).querySelectorAll('button').forEach(function(b){ b.className='chip'+(b.getAttribute('data-v')===x[1]?' on':''); }); });
    ['veg','meat','fat'].forEach(function(item){
      var on=shown(item), key=item==='fat'?fat:item;
      $(item+'What').classList.toggle('hidden',!on); if (item!=='fat') $(item+'Line').classList.toggle('named',on);
      if (on) { $(item+'What').firstChild.textContent=L.which[key]; $(item+'Name').placeholder=L.eg[key]; }
      setHtml(item+'Tips', on ? tipBoxes(base,key) : '');
    });
  }
  $('sBase').onclick=function(e){ var v=e.target.getAttribute('data-v'); if (v) { base=v; upd(); } };
  $('sFat').onclick=function(e){ var v=e.target.getAttribute('data-v'); if (v) { if (v!==fat) $('fatName').value=''; fat=v===fat?'':v; upd(); } };
  ['veg','meat','fat'].forEach(function(item){
    if (item!=='fat') $(item+'G').oninput=upd;
    $(item+'Tips').onclick=function(e){ var b=e.target.closest('[data-tip]'); if (b) $(item+'Name').value=b.getAttribute('data-tip'); };
  });
  upd();
  return function(){
    var ml=parseInt($('sMl').value,10); if (!(ml>0&&ml<=2000)) { $('sMl').focus(); return null; }
    return { base:base, ml:ml, veg:grams('vegG'), vegName:name('veg'), meat:grams('meatG'), meatName:name('meat'), fat:fat, fatName:name('fat') };
  };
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
  openSheet('<h2>'+L.editPrep+'</h2>'+dateTimeFields(r.date, r.time)+'<div class="status" style="text-align:left">'+L.prepRule+'</div>'+buttons(true));
  wire(r, function(){ var date=$('fDate').value, time=$('fTime').value; if(!date||!time) return false; return row(date,time,TYPE.prep,0,r.end,r.uid); });
}
function wire(r, build){
  $('fCancel').onclick=closeSheet;
  $('fSave').onclick=function(){ var x=build(); if(!x) return; closeSheet(); save([x],[]); };
  if ($('fDel')) $('fDel').onclick=function(){ closeSheet(); save([],[r.uid]); };
}

// ---- events ----
function showLogin(err){ $('app').classList.add('hidden'); $('login').classList.remove('hidden'); $('lPass').textContent=t().password; $('lErr').textContent=err||''; }
$('lBtn').onclick=function(){ S.rows=[]; clearChartCaches(); store.removeItem('bmt_rows'); store.removeItem('bmt_tips'); S.tips={}; store.removeItem('bmt_rev'); store.removeItem('bmt_server_rev'); S.key=$('pass').value.trim(); store.setItem('bmt_key',S.key); $('login').classList.add('hidden'); $('app').classList.remove('hidden'); load(); };
$('prev').onclick=function(){ S.date=addDays(S.date,-1); render(); play($('viewDay'),'fromL'); load(); };
$('next').onclick=function(){ if (S.date<todayISO()) { S.date=addDays(S.date,1); render(); play($('viewDay'),'fromR'); load(); } };
var TABS=['day','progress','settings'];
function viewEl(){ return $({day:'viewDay',progress:'viewProgress',settings:'viewSettings'}[S.view]); }
function go(view){
  var step=TABS.indexOf(view)-TABS.indexOf(S.view);
  S.view=view; render(); if (!step) return;
  window.scrollTo(0,0); showBar(true);
  play(viewEl(), step>0?'fromR':'fromL');
  if (view==='day') $('addFeed').animate && $('addFeed').animate([{opacity:0},{opacity:1}], 240);
}
$('tDay').onclick=function(){ go('day'); };
$('tProg').onclick=function(){ go('progress'); };
$('tSet').onclick=function(){ go('settings'); };
// Tab bar: a tap opens a tab (the clicks above). Hold to see the name, slide sideways to another icon, let go to open it.
// Letting go well above the bar opens nothing.
(function(){
  var nav=$('nav'), btns=[$('tDay'),$('tProg'),$('tSet')], press=null, released=0;
  function middle(b){ var r=b.getBoundingClientRect(); return r.left+r.width/2; }
  function hold(x, y){
    var first=middle(btns[0]), last=middle(btns[2]), i=-1;
    if (y>nav.getBoundingClientRect().top-nav.offsetHeight) i=Math.max(0, Math.min(2, Math.round((x-first)/((last-first)/2))));
    x=Math.max(first, Math.min(last, x));
    $('navHold').style.left=$('navTip').style.left=x+'px';
    nav.classList.toggle('holding', i>=0);
    if (i!==press.tab) {
      btns.forEach(function(b, n){ b.classList.toggle('held', n===i); });
      if (i>=0) { $('navTip').textContent=btns[i].getAttribute('aria-label'); if (navigator.vibrate) navigator.vibrate(8); }
      press.tab=i;
    }
    press.on=true;
  }
  function end(open){
    var p=press; press=null; if (!p) return;
    clearTimeout(p.timer); if (!p.on) return;
    released=Date.now();
    nav.classList.remove('holding'); btns.forEach(function(b){ b.classList.remove('held'); });
    if (open && p.tab>=0) go(TABS[p.tab]);
  }
  nav.addEventListener('pointerdown', function(e){
    if (!e.isPrimary || e.button || !e.target.closest('button')) return;
    released=0; end(false);
    press={ id:e.pointerId, x:e.clientX, y:e.clientY, tab:-1, on:false, timer:setTimeout(function(){ hold(press.x, press.y); }, 250) };
  });
  window.addEventListener('pointermove', function(e){
    if (!press || e.pointerId!==press.id) return;
    if (!press.on && Math.abs(e.clientX-press.x)<10) {
      if (Math.abs(e.clientY-press.y)>10) end(false); // moving off the bar, not along it
      return;
    }
    clearTimeout(press.timer); hold(e.clientX, e.clientY);
  });
  window.addEventListener('pointerup', function(e){ if (press && e.pointerId===press.id) end(true); });
  window.addEventListener('pointercancel', function(e){ if (press && e.pointerId===press.id) end(false); });
  // The click that follows a hold would open the icon first touched.
  document.addEventListener('click', function(e){ if (released && Date.now()-released<400) { e.stopPropagation(); e.preventDefault(); } released=0; }, true);
  nav.addEventListener('contextmenu', function(e){ e.preventDefault(); });
})();
// Swipe left/right to move between tabs. The page follows the finger; a short swipe springs back.
(function(){
  var app=$('app'), sw=null;
  function shift(px){ [viewEl(), $('addFeed')].forEach(function(x){ x.style.translate=px ? Math.round(px)+'px 0' : ''; }); }
  function end(cancelled){
    var s=sw; sw=null; if (!s || !s.on) return;
    var el=viewEl(), next=TABS[TABS.indexOf(S.view)+(s.dx<0?1:-1)];
    shift(0);
    if (!cancelled && next && (Math.abs(s.dx)>window.innerWidth*0.25 || (Math.abs(s.dx)>40 && Date.now()-s.t<250))) return go(next);
    [el, $('addFeed')].forEach(function(x){ if (x.animate) x.animate([{translate:s.shift+'px 0'},{translate:'0 0'}], {duration:180, easing:'ease-out'}); });
  }
  app.addEventListener('touchstart', function(e){
    if (e.touches.length>1) return end(true);
    var x=e.touches[0].clientX;
    // The range chips scroll sideways themselves, the feeding button is dragged, and the screen edges belong to the phone.
    if (e.target.closest('#ranges, .fab, nav, input') || x<20 || x>window.innerWidth-20) return;
    sw={ x:x, y:e.touches[0].clientY, dx:0, shift:0, t:Date.now(), on:false };
  }, {passive:true});
  app.addEventListener('touchmove', function(e){
    if (!sw) return;
    var dx=e.touches[0].clientX-sw.x, dy=e.touches[0].clientY-sw.y;
    if (!sw.on) {
      if (Math.abs(dy)>10 && Math.abs(dy)>=Math.abs(dx)) { sw=null; return; } // a normal scroll
      if (Math.abs(dx)<12 || Math.abs(dx)<1.5*Math.abs(dy)) return;
      sw.on=true;
    }
    sw.dx=dx; sw.shift=TABS[TABS.indexOf(S.view)+(dx<0?1:-1)] ? dx : dx*0.2; // nothing further that way: hold back
    shift(sw.shift);
  }, {passive:true});
  app.addEventListener('touchend', function(){ end(false); });
  app.addEventListener('touchcancel', function(){ end(true); });
})();
// Tap = add a feeding. Hold = pick the button up, drag it anywhere, let go to pin it there.
(function(){
  var b=$('addFeed');
  b.onclick=function(){ feedDialog(null); };
  // Letting go after a hold is not a tap: drop the click it causes, which can even land on the row underneath.
  document.addEventListener('click', function(e){ if (fabReleased && Date.now()-fabReleased<400) { e.stopPropagation(); e.preventDefault(); } fabReleased=0; }, true);
  b.addEventListener('pointerdown', function(e){
    if (!e.isPrimary || e.button) return;
    fabReleased=0;
    fabPress={ id:e.pointerId, x:e.clientX, y:e.clientY, timer:setTimeout(function(){
      var p=fabPress, r=fabRoom(); fabPress=null;
      fabDrag={ id:p.id, r:r, sx:p.x, sy:p.y, x0:(fabPos.x-1)*r.x, y0:Math.min((fabPos.y-1)*r.y,-r.lift) };
      fabDrag.x=fabDrag.x0; fabDrag.y=fabDrag.y0;
      try { b.setPointerCapture(p.id); } catch(err) {}
      b.classList.add('held'); if (navigator.vibrate) navigator.vibrate(15);
    }, 400) };
  });
  b.addEventListener('pointermove', function(e){
    if (fabPress && e.pointerId===fabPress.id && Math.abs(e.clientX-fabPress.x)+Math.abs(e.clientY-fabPress.y)>12) { clearTimeout(fabPress.timer); fabPress=null; }
    var d=fabDrag; if (!d || e.pointerId!==d.id) return;
    d.x=Math.max(-d.r.x, Math.min(0, d.x0+e.clientX-d.sx));
    d.y=Math.max(-d.r.y, Math.min(-d.r.lift, d.y0+e.clientY-d.sy));
    moveFab(d.x, d.y);
  });
  b.addEventListener('pointerup', fabRelease);
  b.addEventListener('pointercancel', fabRelease);
  b.addEventListener('pointerleave', function(e){ if (!fabDrag) fabRelease(e); });
  b.addEventListener('contextmenu', function(e){ e.preventDefault(); });
})();
window.addEventListener('resize', function(){ fabRelease(); placeFab(); });
document.addEventListener('touchstart', function(){}, {passive:true}); // iPhone Safari needs this for :active styles
$('sleepBtn').onclick=function(){ var og=ongoing();
  if (og) save([row(og.date,og.time,TYPE.sleep,0,nowHM(),og.uid)],[]);
  else save([row(todayISO(),nowHM(),TYPE.sleep,0,'')],[]); };
$('prepTick').onchange=function(){ var ps=prepStatus(); if(!ps) return; var r=ps.row;
  save([row(r.date,r.time,TYPE.prep,0,this.checked?nowHM():'',r.uid)],[]); };
document.querySelectorAll('[data-diaper]').forEach(function(b){ b.onclick=function(){ diaperDialog(null,b.getAttribute('data-diaper')); }; });
$('log').onclick=function(e){ var el=e.target.closest('.entry'); if(!el) return; var r=S.rows.filter(function(x){return x.uid===el.getAttribute('data-uid');})[0]; if(!r) return;
  if (el.getAttribute('data-wake')) return wakeDialog(r);
  var k=kind(r); if (k==='bottle'||k==='breast'||k==='solid') feedDialog(r); else if (k==='sleep') sleepDialog(r); else if (k==='prep') prepDialog(r); else diaperDialog(r); };
$('addSolid').onclick=function(){ feedDialog(null,'solid'); };
$('prepBtn').onclick=function(){ save([row(todayISO(),nowHM(),TYPE.prep,0,'')],[]); };
setInterval(function(){ if (S.view==='day' && !document.hidden) render(); }, 30000);
$('ranges').onclick=function(e){ var n=e.target.getAttribute('data-range'); if(n){ S.range=+n; render(); } };
$('langs').onclick=function(e){ var l=e.target.getAttribute('data-lang'); if(l){ S.lang=l; store.setItem('bmt_lang',l); if (lastSync) status(t().synced(lastSync)); render(); } };
$('themes').onclick=function(e){ var v=e.target.getAttribute('data-pick'); if(v){ store.setItem('bmt_theme',v); applyTheme(); render(); } };
$('logout').onclick=function(){ clearChartCaches(); store.removeItem('bmt_key'); store.removeItem('bmt_rows'); store.removeItem('bmt_tips'); S.tips={}; store.removeItem('bmt_rev'); store.removeItem('bmt_server_rev'); S.key=''; S.rows=[]; showLogin(); };
$('modal').onclick=function(e){ if (e.target===$('modal')) closeSheet(); };
document.addEventListener('visibilitychange', function(){ if (!document.hidden && S.key) load(); });

// Splash: shown until the Day data and the Progress charts have loaded, at most 3 seconds.
$('splashTxt').textContent=t().starting;
function hideSplash(){ var sp=$('splash'); if(!sp||sp.classList.contains('out')) return; sp.classList.add('out'); setTimeout(function(){ if(sp.parentNode) sp.parentNode.removeChild(sp); },350); }
setTimeout(hideSplash,3000);
if (S.key) { try { S.tips = JSON.parse(store.getItem('bmt_tips') || '{}') || {}; S.rows = JSON.parse(store.getItem('bmt_rows') || '[]') || []; } catch(e) { S.rows = []; }
  $('app').classList.remove('hidden'); render(); load(function(){ preloadProgress(hideSplash); }); } else { showLogin(); hideSplash(); }
</script>
</body>
</html>
`;
// PAGE-END
