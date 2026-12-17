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

function chartCacheKey_(revision, monthlyMode, startDate, endDate) {
  return 'chart_v6_' + revision + '_' + (monthlyMode ? 'm' : 'd') + '_' + startDate + '_' + endDate;
}
function api_chart(key, startDate, endDate, includeMonthly) {
  if (key !== SECRET) return { ok: false, error: 'wrong key' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate || '') || !/^\d{4}-\d{2}-\d{2}$/.test(endDate || '') || startDate > endDate) return { ok: false, error: 'Invalid chart range' };
  var monthlyMode = includeMonthly !== false, cache = CacheService.getScriptCache();
  var cacheKey = chartCacheKey_(rev_(), monthlyMode, startDate, endDate), cached = cache.get(cacheKey);
  if (cached) { try { return JSON.parse(cached); } catch (ignore) {} }
  timeStart_('chart', (monthlyMode ? 'monthly ' : 'daily ') + startDate + '..' + endDate);
  var out = withLock_(function () {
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
    timeMark_('build');
    return result;
  });
  timeEnd_();
  return out;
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
    timeStart_('hand edit', sh.getName());
    var touched = {}; touched[sh.getName()] = true;
    var changedTabs = readAll_(touched);
    timeMark_('read');
    rebuildSummaries_(changedTabs.rows, touched);
    timeMark_('summary');
    rebuildMonthlySummaries_(touched);
    timeMark_('monthly');
    bumpRev_();
    timeEnd_();
  } catch (err) { try { Logger.log('onEdit summary refresh failed: ' + err); } catch (ignore) {} }
}

function sync_(upserts, deletes, rev, scopeDate) {
  var changed = upserts.length > 0 || deletes.length > 0;
  timeStart_(changed ? 'save' : 'load', upserts.length + ' up, ' + deletes.length + ' del');
  var result = withLock_(function () {
    timeMark_('lock');
    if (!changed && rev && rev === rev_()) { timeMark_('rev'); return { ok: true, unchanged: true, rev: rev }; }
    var touched = changed ? applyChanges_(upserts, deletes) : {};
    // A resend of a change the Sheet already has (same or older timestamp) changes nothing:
    // skip the rebuild and keep the revision, so other phones don't download again.
    if (changed && !Object.keys(touched).length) timeMark_('nothing new');
    else if (changed) {
      var changedTabs = readAll_(touched);
      timeMark_('read');
      rebuildSummaries_(changedTabs.rows, touched);
      timeMark_('summary');
      rebuildMonthlySummaries_(touched);
      timeMark_('monthly');
      var nextRev = bumpRev_();
      var rows;
      if (!scopeDate) rows = readAll_().rows;
      else if (coversDate_(touched, scopeDate)) {
        // The touched tabs were just read: answer from memory instead of reading the day again.
        rows = rowsForDate_(changedTabs.rows, scopeDate);
        try { CacheService.getScriptCache().put('day_v1_' + nextRev + '_' + scopeDate, JSON.stringify({ rows: rows }), 300); } catch (e) {}
      } else rows = readDateCached_(scopeDate, nextRev).rows;
      timeMark_('day');
      return { ok: true, rows: rows, rev: nextRev };
    }
    var currentRev = rev_();
    var out = { ok: true, rows: scopeDate ? readDateCached_(scopeDate, currentRev).rows : readAll_().rows, rev: currentRev };
    timeMark_('day');
    return out;
  });
  timeEnd_(result.unchanged ? 'unchanged' : '');
  return result;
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
 * Timing log (temporary, to find what makes a save slow). Each request adds one row to the
 * hidden tab _BoSipTimings: when, what, total ms, and ms per stage. Set TIMING_LOG = false to stop.
 */
var TIMING_LOG = true;
const TIMING_SHEET = '_BoSipTimings';
var timing_ = null;
function timeStart_(action, detail) {
  if (!TIMING_LOG) return;
  var now = Date.now();
  timing_ = { action: action, detail: detail || '', start: now, last: now, parts: [] };
}
function timeMark_(label) {
  if (!timing_) return;
  var now = Date.now();
  timing_.parts.push(label + ' ' + (now - timing_.last));
  timing_.last = now;
}
function timeEnd_(note) {
  if (!timing_) return;
  var t = timing_; timing_ = null;
  try {
    var ss = ss_(), sh = ss.getSheetByName(TIMING_SHEET);
    if (!sh) {
      sh = ss.insertSheet(TIMING_SHEET);
      sh.getRange(1, 1, 1, 5).setValues([['When', 'Action', 'Total ms', 'Detail', 'Stages (ms)']]).setFontWeight('bold');
      sh.hideSheet();
    }
    sh.appendRow([new Date(t.start), t.action, Date.now() - t.start, t.detail + (note ? ', ' + note : ''), t.parts.join(', ')]);
    if (sh.getLastRow() > 500) sh.deleteRows(2, 250); // keep the log small
  } catch (e) { /* the log must never break a sync */ }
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
  var where = {}, tomb = { sheet: null, map: {} }, keys = Object.keys(wanted);
  if (!keys.length) return { where: where, tomb: tomb };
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
  // _BoSipDeleted is hidden, so it gets its own search rather than relying on the spreadsheet-wide one.
  var tsh = ss_().getSheetByName(TOMBSTONE_SHEET);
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
  return { where: where, tomb: tomb };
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
  timeMark_('find');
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
  timeMark_('update');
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
  timeMark_('delete');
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
  timeMark_('append');
  monthTabs_().forEach(function (sh) {
    if (!needSort[sh.getName()]) return;
    var n = dataRowCount_(sh);
    if (n > 1) sh.getRange(2, 1, n, NCOL).sort([{ column: 1, ascending: true }, { column: 2, ascending: true }]);
  });
  timeMark_('sort');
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
  Logger.log('OK, ' + all.rows.length + ' entries in ' + monthTabs_().length + ' month tabs.');
}

// PAGE-START (generated from page.html by tools/embed_page.py)
const PAGE_HTML = String.raw`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>BoSip</title>
<style>
  :root { color-scheme:light dark; --onp:#fff; --p:#3A6FC4; --pee:#E0A800; --poop:#8D6E63; --sleep:#7E57C2; --breast:#D9694E; --prep:#26A69A; --awake:#F2B630; --bg:#f6f7fb; --card:#fff; --fg:#1b1c1f; --mute:#666; --line:#e3e5ea; }
  @media (prefers-color-scheme: dark) { :root { --p:#9EC2FF; --onp:#0d1f3c; --poop:#A1887F; --bg:#121316; --card:#1d1f24; --fg:#e8e9ec; --mute:#a0a3aa; --line:#30333a; } }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  body { margin:0; font:16px -apple-system, system-ui, sans-serif; background:var(--bg); color:var(--fg); padding-bottom:calc(150px + env(safe-area-inset-bottom)); }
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
  .err { color:#d33; }
  nav { position:fixed; bottom:0; left:0; right:0; display:flex; background:var(--card); border-top:1px solid var(--line); padding-bottom:env(safe-area-inset-bottom); }
  nav button { flex:1; background:transparent; color:var(--mute); border-radius:0; padding:14px 0; }
  nav button.on { color:var(--p); font-weight:700; }
  .fab { position:fixed; right:16px; bottom:calc(76px + env(safe-area-inset-bottom)); border-radius:18px; padding:14px 18px; box-shadow:0 4px 12px rgba(0,0,0,.25); }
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
  .milkcard .horse { position:absolute; right:10px; top:50%; transform:translateY(-50%); width:76px; pointer-events:none; }
  .fab .mascot { position:absolute; right:10px; bottom:calc(100% - 7px); width:68px; pointer-events:none; }
  nav button { display:flex; flex-direction:column; align-items:center; gap:2px; padding:8px 0 10px; font-size:13px; }
  nav button svg { width:24px; height:24px; }
  nav button.on svg { background:rgba(58,111,196,.16); border-radius:12px; width:56px; padding:2px 16px; box-sizing:content-box; margin:-2px 0; }
  #splash { position:fixed; inset:0; z-index:20; background:var(--bg); display:flex; flex-direction:column; align-items:center; justify-content:center; transition:opacity .3s; }
  #splash.out { opacity:0; pointer-events:none; }
  #splash img { width:220px; }
  #splash .brand { font-size:44px; font-weight:800; color:var(--p); margin-top:-4px; }
  #splash .sbar { width:160px; height:6px; border-radius:3px; background:var(--line); margin:18px 0 12px; overflow:hidden; }
  #splash .sbar i { display:block; height:100%; width:40%; border-radius:3px; background:var(--p); animation:sbar 1.1s ease-in-out infinite; }
  @keyframes sbar { from { transform:translateX(-100%); } to { transform:translateX(250%); } }
  #splash .stxt { font-size:14px; color:var(--mute); }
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
      <img class="horse" alt="" src="data:image/webp;base64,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">
      <div class="label" id="milkLabel"></div>
      <div class="big" id="milkTotal"></div>
      <div id="milkSub"></div>
    </div>
    <div class="card tile">
      <div class="tile-h"><span class="badge" style="background:rgba(38,166,154,.18);color:var(--prep)"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.13 15.13 18 3h-4V2h-4v1H5c-1.1 0-2 .9-2 2v4c0 1.1.9 2 2 2h2.23l.64 4.13C6.74 16.05 6 17.43 6 19v1c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2v-1c0-1.57-.74-2.95-1.87-3.87zM5 9V5h1.31l.62 4H5zm7 10c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm2.29-5H9.72L8.33 5h7.34l-1.38 9z"/></svg></span><span class="t" id="prepLabel"></span><button class="icon2" id="addPrep"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/></svg></button></div>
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
    <button class="fab" id="addFeed"><img class="mascot" alt="" src="data:image/webp;base64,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"><span></span></button>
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
  <nav><button id="tDay" class="on"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 3h-1V1h-2v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V8h14v11zM7 10h5v5H7z"/></svg><span></span></button><button id="tProg"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M6.5,10 C8.5,9.5 11,9.6 13,9.8 C13.8,8.2 14.5,6.4 15,4.8 L15.5,3 L16.6,4.3 C18,4.9 19.6,6.6 20.8,8.2 C21.3,8.9 20.8,9.8 19.9,9.6 C19,9.4 18.2,9.1 17.4,9.3 C16.6,10.2 16.1,11.6 16,13.4 L15.8,20 L14.4,20 L14.2,15 C12.2,15.4 10.2,15.4 8.4,15 L8.2,20 L6.8,20 L6.6,14.6 C5.8,14 5.4,13.2 5.3,12.4 C4.8,13.1 4.4,14.2 4.4,16 L3.2,16 C3.2,13.2 4.3,11 6.5,10 Z"/></svg><span></span></button><button id="tSet"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/></svg><span></span></button></nav>
</div>
<div id="modal" class="modal hidden"><div class="sheet" id="sheet"></div></div>

<script>
var WEB_VERSION = '4.0.10';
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
    starting:'Starting…', language:'Language', password:'Password (SECRET in the script)', wrong:'Wrong password', logout:'Log out on this device',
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
    starting:'Đang khởi động…', language:'Ngôn ngữ', password:'Mật khẩu (SECRET trong script)', wrong:'Sai mật khẩu', logout:'Đăng xuất trên máy này',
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
  call('api_load', [S.key, store.getItem('bmt_rows') ? (store.getItem('bmt_rev_'+S.date) || '') : '', S.date], function(res){
    if (!res || !res.ok) { done(); if (res && res.error==='wrong key') return showLogin(t().wrong); status(t().failed(res&&res.error||'No response'), true); return; }
    setServerRevision(res.rev);
    if (!res.unchanged) {
      var prev = S.rows.filter(function(r){ return r.date !== S.date && !(kind(r)==='sleep' && r.end && iso(new Date(endTs(r)))===S.date); });
      S.rows = prev.concat(res.rows);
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
  $('tDay').lastChild.textContent=L.day; $('tProg').lastChild.textContent=L.progress; $('tSet').lastChild.textContent=L.settings;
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
  $('logLabel').textContent=L.log; $('addFeed').lastChild.textContent=L.addFeeding; $('addFeed').classList.toggle('hidden', S.view!=='day');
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
    return '<div class="entry" data-uid="'+esc(r.uid)+'"><span class="t">'+esc(r.time)+(k==='bottle'&&r.end?'<small>–'+esc(r.end)+'</small>':'')+'</span>'+icon(k==='pee'||k==='poop'||k==='both'?'diaper':k, color)+'<span>'+esc(txt)+'</span></div>';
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
setInterval(function(){ if (S.view==='day' && !document.hidden) render(); }, 30000);
$('ranges').onclick=function(e){ var n=e.target.getAttribute('data-range'); if(n){ S.range=+n; render(); } };
$('langs').onclick=function(e){ var l=e.target.getAttribute('data-lang'); if(l){ S.lang=l; store.setItem('bmt_lang',l); if (lastSync) status(t().synced(lastSync)); render(); } };
$('logout').onclick=function(){ clearChartCaches(); store.removeItem('bmt_key'); store.removeItem('bmt_rows'); store.removeItem('bmt_rev'); store.removeItem('bmt_server_rev'); S.key=''; S.rows=[]; showLogin(); };
$('modal').onclick=function(e){ if (e.target===$('modal')) closeSheet(); };
document.addEventListener('visibilitychange', function(){ if (!document.hidden && S.key) load(); });

// Splash: shown until the Day data and the Progress charts have loaded, at most 3 seconds.
$('splashTxt').textContent=t().starting;
function hideSplash(){ var sp=$('splash'); if(!sp||sp.classList.contains('out')) return; sp.classList.add('out'); setTimeout(function(){ if(sp.parentNode) sp.parentNode.removeChild(sp); },350); }
setTimeout(hideSplash,3000);
if (S.key) { try { S.rows = JSON.parse(store.getItem('bmt_rows') || '[]') || []; } catch(e) { S.rows = []; }
  $('app').classList.remove('hidden'); render(); load(function(){ preloadProgress(hideSplash); }); } else { showLogin(); hideSplash(); }
</script>
</body>
</html>
`;
// PAGE-END
