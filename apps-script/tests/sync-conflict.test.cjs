const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");

const sourcePath = path.resolve(__dirname, "..", "Code.gs");
const sandbox = { console, Date, Math, JSON };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(sourcePath, "utf8"), sandbox, { filename: sourcePath });

test("newer update wins over an older server version", () => {
  assert.equal(sandbox.shouldApplyUpsert_(200, 100, false), true);
});

test("stale offline update cannot overwrite a newer server version", () => {
  assert.equal(sandbox.shouldApplyUpsert_(100, 200, false), false);
});

test("equal update timestamps keep the existing server version", () => {
  assert.equal(sandbox.shouldApplyUpsert_(200, 200, false), false);
});

test("a tombstone permanently blocks resurrection of the same UID", () => {
  assert.equal(sandbox.shouldApplyUpsert_(999999, 0, true), false);
});

test("a newer delete is accepted", () => {
  assert.equal(sandbox.shouldApplyDelete_(201, 200, 0), true);
});

test("a stale delete cannot remove a newer server update", () => {
  assert.equal(sandbox.shouldApplyDelete_(199, 200, 0), false);
});

test("web delete timestamp is always newer than the existing row and tombstone", () => {
  assert.equal(sandbox.deleteTimestamp_(200, 150, 200), 201);
  assert.equal(sandbox.deleteTimestamp_(200, 250, 200), 251);
  assert.equal(sandbox.shouldApplyDelete_(sandbox.deleteTimestamp_(200, 0, 200), 200, 0), true);
});

test("an older or duplicate delete cannot replace a newer tombstone", () => {
  assert.equal(sandbox.shouldApplyDelete_(200, 0, 200), false);
  assert.equal(sandbox.shouldApplyDelete_(199, 0, 200), false);
});

test("selected-day rows are included regardless of type", () => {
  for (const type of ["sữa", "ti mẹ", "bỉm tè", "ngủ", "pha sữa"]) {
    assert.equal(sandbox.includeDateRowForSync_("2026-12-13", type, "2026-12-13", "2026-12-12"), true);
  }
});

test("only previous-day sleep and preparation rows are retained as day-view context", () => {
  assert.equal(sandbox.includeDateRowForSync_("2026-12-12", "ngủ", "2026-12-13", "2026-12-12"), true);
  assert.equal(sandbox.includeDateRowForSync_("2026-12-12", "pha sữa", "2026-12-13", "2026-12-12"), true);
  assert.equal(sandbox.includeDateRowForSync_("2026-12-12", "sữa", "2026-12-13", "2026-12-12"), false);
});

test("records older than the adjacent day are excluded", () => {
  assert.equal(sandbox.includeDateRowForSync_("2026-12-11", "ngủ", "2026-12-13", "2026-12-12"), false);
});

test("month routing handles month boundaries", () => {
  assert.equal(sandbox.tabName_("2026-12-13"), "12_2026");
  assert.equal(sandbox.tabName_("2026-11-30"), "11_2026");
});


test("monthly averages use only days with a matching category recorded", () => {
  const rows = [
    ["2026-11-01", 400, 2, 0, 2, 1, 0],
    ["2026-11-02", 600, 3, 0, 0, 0, 0],
    ["2026-11-03", 0, 0, 0, 1, 0, 1],
    ["2026-11-04", 0, 0, 0, 0, 0, 0],
  ];
  const result = sandbox.monthlyAverage_(rows);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    milk: 500, milkDays: 2, pee: 1, poop: 1, diaperDays: 2, sleep: 90, sleepDays: 2
  });
});

const webPagePath = path.resolve(__dirname, "..", "page.html");
const webPage = fs.readFileSync(webPagePath, "utf8");
test("daily and monthly chart cache keys are revision and range scoped", () => {
  assert.notEqual(sandbox.chartCacheKey_("r1", false, "2026-12-01", "2026-12-15"), sandbox.chartCacheKey_("r2", false, "2026-12-01", "2026-12-15"));
  assert.notEqual(sandbox.chartCacheKey_("r1", false, "2026-12-01", "2026-12-15"), sandbox.chartCacheKey_("r1", true, "2026-12-01", "2026-12-15"));
  assert.notEqual(sandbox.chartCacheKey_("r1", false, "2026-12-01", "2026-12-15"), sandbox.chartCacheKey_("r1", false, "2026-12-08", "2026-12-15"));
});
test("chart API reads daily summaries and includes the revision", () => {
  const source = sandbox.api_chart.toString();
  assert.match(source, /readChartDays_\(startDate, endDate\)/);
  assert.match(source, /rev: currentRev/);
  assert.doesNotMatch(source, /readChartRawDays_/);
});
test("manual source-row edits rebuild daily summaries before bumping revision", () => {
  const source = sandbox.onEdit.toString();
  assert.match(source, /readAll_\(touched\)/);
  assert.match(source, /rebuildSummaries_\(changedTabs\.rows, touched\)/);
  assert.ok(source.indexOf("rebuildSummaries_") < source.indexOf("bumpRev_"));
});
test("date cache keys include both revision and selected date", () => {
  const source = sandbox.readDateCached_.toString();
  assert.match(source, /'day_v1_' \+ revision \+ '_' \+ iso/);
  assert.match(source, /readDate_\(iso\)/);
});
test("web page JavaScript parses and includes cache-first Progress rendering", () => {
  const scripts = [...webPage.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0, "expected an inline page script");
  scripts.forEach((match) => new vm.Script(match[1], { filename: "page.html" }));
  const daily = webPage.slice(webPage.indexOf("function renderProgress()"), webPage.indexOf("function renderDailyChart"));
  const monthly = webPage.slice(webPage.indexOf("function renderMonthlyRange"), webPage.indexOf("function renderMonthlyChart"));
  assert.ok(daily.indexOf("if(cached) renderDailyChart") < daily.indexOf("call('api_chart'"));
  assert.ok(monthly.indexOf("if(cached) renderMonthlyChart") < monthly.indexOf("call('api_chart'"));
});
test("generated PAGE_HTML is synchronized with the web source", () => {
  const code = fs.readFileSync(sourcePath, "utf8");
  const match = code.match(/const PAGE_HTML = String\.raw\`([\s\S]*?)\`;\n\/\/ PAGE-END/);
  assert.ok(match, "expected generated PAGE_HTML block");
  assert.equal(match[1], webPage);
});

test("deleted rows are grouped into runs, bottom run first", () => {
  const runs = Array.from(sandbox.rowRuns_([5, 9, 6, 2, 10, 11]), (r) => [r.start, r.count]);
  assert.deepEqual(runs, [[9, 3], [5, 2], [2, 1]]);
});
test("appending a later entry needs no sort, an earlier one does", () => {
  assert.equal(sandbox.appendNeedsSort_("2026-12-17 09:00", "2026-12-17 09:30"), false);
  assert.equal(sandbox.appendNeedsSort_("2026-12-17 09:00", "2026-12-17 09:00"), false);
  assert.equal(sandbox.appendNeedsSort_("2026-12-17 09:00", "2026-12-17 08:59"), true);
  assert.equal(sandbox.appendNeedsSort_("2026-12-17 09:00", "2026-12-16 23:00"), true);
});
test("previous day crosses month and year ends", () => {
  assert.equal(sandbox.prevDay_("2026-12-01"), "2026-11-30");
  assert.equal(sandbox.prevDay_("2027-01-01"), "2026-12-31");
  assert.equal(sandbox.prevDay_("2028-03-01"), "2028-02-29");
});
test("day rows from memory match the day view rules", () => {
  const rows = [
    { uid: "a", date: "2026-12-17", type: "sữa" },
    { uid: "b", date: "2026-12-16", type: "sữa" },
    { uid: "c", date: "2026-12-16", type: "ngủ" },
    { uid: "d", date: "2026-12-16", type: "pha sữa" },
    { uid: "e", date: "2026-12-15", type: "ngủ" },
    { uid: "f", date: "2026-12-17", type: "bỉm tè" },
  ];
  assert.deepEqual(sandbox.rowsForDate_(rows, "2026-12-17").map((r) => r.uid), ["a", "c", "d", "f"]);
});
test("the month chart is drawn once, not re-inserted on every save", () => {
  const source = sandbox.rebuildSummaries_.toString();
  assert.doesNotMatch(source, /removeChart/);
  assert.match(source, /!sh\.getCharts\(\)\.length/);
});
test("UID search pattern matches only the exact UIDs", () => {
  const re = new RegExp(sandbox.uidPattern_(["a1-b2", "w17.5"]));
  assert.ok(re.test("a1-b2"));
  assert.ok(re.test("w17.5"));
  assert.ok(!re.test("w1745"));
  assert.ok(!re.test("xa1-b2"));
});
test("a resent change that the Sheet already has does not rebuild or bump the revision", () => {
  const source = sandbox.sync_.toString();
  assert.match(source, /!Object\.keys\(touched\)\.length/);
});
test("web saves are not resent on a timeout and run one at a time", () => {
  const call = webPage.slice(webPage.indexOf("function call("), webPage.indexOf("function load("));
  assert.match(call, /if\(isSave\) finish\(/);
  assert.match(webPage, /function flushSave\(\)\{\n  if \(saving\) return;/);
});
