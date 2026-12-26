// Runs Code.gs against a small in-memory spreadsheet to check solid food (ăn dặm) end to end.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");
const source = fs.readFileSync(path.resolve(__dirname, "..", "Code.gs"), "utf8");
const pad = (n) => String(n).padStart(2, "0");

class Range {
  constructor(sh, row, col, rows = 1, cols = 1) { Object.assign(this, { sh, row, col, rows, cols }); }
  getValues() { return Array.from({ length: this.rows }, (_, i) => Array.from({ length: this.cols }, (_, j) => this.sh.get(this.row + i, this.col + j))); }
  setValues(v) {
    assert.equal(v.length, this.rows); v.forEach((r) => assert.equal(r.length, this.cols));
    v.forEach((r, i) => r.forEach((x, j) => this.sh.set(this.row + i, this.col + j, x))); return this;
  }
  setValue(v) { this.sh.set(this.row, this.col, v); return this; }
  getNumberFormats() { return this.getValues().map((r) => r.map(() => "0")); }
  setNumberFormats(f) { assert.equal(f.length, this.rows); return this; }
  setNumberFormat() { return this; } setFontWeight() { return this; } setWrap() { return this; }
  clearContent() { return this.setValues(this.getValues().map((r) => r.map(() => ""))); }
  getRow() { return this.row; } getColumn() { return this.col; } getLastRow() { return this.row + this.rows - 1; } getSheet() { return this.sh; }
  offset(r, c, rows, cols) { return new Range(this.sh, this.row + r, this.col + c, rows, cols); }
  deleteCells() {
    const last = this.sh.getLastRow();
    for (let r = this.row; r <= last; r++) for (let c = this.col; c < this.col + this.cols; c++) this.sh.set(r, c, this.sh.get(r + this.rows, c));
  }
  sort(keys) {
    const key = (v) => (v instanceof Date ? v.getTime() : v);
    this.setValues(this.getValues().sort((a, b) => { for (const k of keys) { const x = key(a[k.column - 1]), y = key(b[k.column - 1]); if (x < y) return -1; if (x > y) return 1; } return 0; }));
  }
  createTextFinder(re) {
    return { useRegularExpression() { return this; }, matchEntireCell() { return this; }, matchCase() { return this; },
      findAll: () => { const out = []; this.getValues().forEach((r, i) => r.forEach((v, j) => { if (new RegExp(re).test(String(v))) out.push(new Range(this.sh, this.row + i, this.col + j)); })); return out; } };
  }
}
class Sheet {
  constructor(name) { this.name = name; this.cells = {}; this.charts = []; }
  get(r, c) { return this.cells[r + "," + c] ?? ""; }
  set(r, c, v) { this.cells[r + "," + c] = v; }
  getName() { return this.name; } getMaxRows() { return 1000; } setFrozenRows() {} hideSheet() {} showSheet() {} isSheetHidden() { return false; }
  getLastRow() { return Math.max(0, ...Object.entries(this.cells).filter(([, v]) => v !== "").map(([k]) => +k.split(",")[0])); }
  getRange(a, b, c, d) { return typeof a === "string" ? new Range(this, 1, 1) : new Range(this, a, b, c, d); }
  getCharts() { return [1]; }
  rows() { const n = this.getLastRow() - 1; return n > 0 ? this.getRange(2, 1, n, 12).getValues() : []; }
}

/** A spreadsheet that outlives requests; each request gets fresh globals, like Apps Script. */
function world() {
  const sheets = [], props = {};
  const ss = {
    getSheetByName: (n) => sheets.find((s) => s.name === n) || null, getSheets: () => sheets.slice(),
    insertSheet: (n, i = sheets.length) => { const s = new Sheet(n); sheets.splice(i, 0, s); return s; },
    getSpreadsheetTimeZone: () => "UTC",
    createTextFinder: (re) => ({ useRegularExpression() { return this; }, matchEntireCell() { return this; }, matchCase() { return this; },
      findAll: () => sheets.flatMap((s) => s.getRange(1, 1, Math.max(1, s.getLastRow()), 20).createTextFinder(re).findAll()) }),
  };
  const cache = {};
  const request = () => {
    let id = 0;
    const box = { console, Math, JSON, Date,
      SpreadsheetApp: { getActive: () => ss, Dimension: { ROWS: 1 } },
      Utilities: { getUuid: () => "made-" + Date.now() + "-" + id++,
        parseDate: (s) => new Date(s.replace(" ", "T") + ":00Z"),
        formatDate: (d, _tz, f) => { const day = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
          return f === "HH:mm" ? `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : f === "yyyy-MM" ? day.slice(0, 7) : day; } },
      LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
      CacheService: { getScriptCache: () => ({ get: (k) => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: (k) => { delete cache[k]; } }) },
      PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
      Logger: { log(m) { throw new Error(m); } } };
    // Sandbox dates must be this realm's Date so that "instanceof Date" holds for stored cells.
    vm.createContext(box); vm.runInContext(source, box);
    return box;
  };
  const plain = (x) => JSON.parse(JSON.stringify(x));
  return { sheets, ss, request,
    save: (ups, dels, date) => plain(request().api_save("change-me", ups, dels, date)),
    load: (rev, date) => plain(request().api_load("change-me", rev, date)),
    chart: (a, b, monthly) => plain(request().api_chart("change-me", a, b, monthly)) };
}
const milk = (uid, date, time, ml, updated = 1) => ({ uid, date, time, type: "sữa", ml, updated, end: "" });
const meal = (uid, date, time, solid, updated = 1) => ({ uid, date, time, type: "ăn dặm", ml: 0, updated,
  solid: { base: "chao", ml: 150, veg: 0, vegName: "", meat: 0, meatName: "", fat: "", fatName: "", ...solid } });
const full = { veg: 20, vegName: "bí đỏ", meat: 30, meatName: "cá hồi", fat: "dau", fatName: "ô liu" };

test("a meal goes to its own tab, comes back unchanged and is not milk", () => {
  const w = world();
  const res = w.save([milk("m1", "2026-12-26", "06:30", 120), meal("s1", "2026-12-26", "11:30", full)], [], "2026-12-26");
  assert.equal(res.api, 7);
  assert.deepEqual(res.rows.map((r) => r.uid), ["m1"]);
  assert.deepEqual(res.solids, [{ uid: "s1", date: "2026-12-26", time: "11:30", type: "ăn dặm", ml: 0, updated: 1, solid: { base: "chao", ml: 150, ...full } }]);
  assert.deepEqual(w.ss.getSheetByName("Ăn dặm").rows()[0].slice(1), ["11:30", "cháo", 150, 20, "bí đỏ", 30, "cá hồi", "dầu", "ô liu", "s1", 1]);
  const month = w.ss.getSheetByName("12_2026");
  assert.deepEqual(month.getRange(2, 10, 1, 2).getValues()[0], [120, 1]); // total ml, bottles
  assert.equal(month.get(2, 16), "6h30 120ml\n11h30 ăn dặm: cháo 150ml, rau 20g (bí đỏ), thịt 30g (cá hồi), dầu (ô liu)");
  const again = w.load("", "2026-12-26");
  assert.deepEqual(again.solids, res.solids);
  assert.equal(w.load(res.rev, "2026-12-26").unchanged, true);
});

test("a meal can be edited, moved to another day and deleted, and a deleted one stays deleted", () => {
  const w = world();
  w.save([milk("m1", "2026-12-25", "06:30", 100), meal("a", "2026-12-25", "11:00", {}), meal("b", "2026-12-26", "11:00", {})], [], "2026-12-26");
  w.save([meal("b", "2026-12-24", "09:00", { base: "bot", ml: 80 }, 5)], [], "2026-12-26");
  const tab = w.ss.getSheetByName("Ăn dặm");
  assert.deepEqual(tab.rows().map((r) => r[10]), ["b", "a"]);
  assert.equal(tab.rows()[0][2], "bột");
  assert.equal(w.save([meal("b", "2026-12-24", "09:00", { ml: 999 }, 3)], [], "2026-12-24").solids[0].solid.ml, 80); // older change
  assert.deepEqual(w.save([], ["b"], "2026-12-24").solids, []);
  assert.deepEqual(w.save([meal("b", "2026-12-24", "09:00", {}, 9e15)], [], "2026-12-24").solids, []);
  assert.deepEqual(w.save([], [{ uid: "a", updated: 10 }], "2026-12-25").solids, []);
  assert.equal(tab.rows().length, 0);
  assert.equal(w.load("", "2026-12-25").rows.length, 1);
});

test("meals work before the month has any milk row", () => {
  const w = world();
  assert.equal(w.save([meal("a", "2027-01-01", "11:00", {})], [], "2027-01-01").solids.length, 1);
  assert.equal(w.save([milk("m", "2027-01-02", "07:00", 90)], [], "2027-01-02").rows.length, 1);
  const days = w.chart("2027-01-01", "2027-01-31", false).daily;
  assert.deepEqual(days.map((d) => [d.date, d.ml]), [["2027-01-01", 0], ["2027-01-02", 90]]);
});

test("suggestions: 5 most recent days with a name, separately for cháo and bột and for dầu and mỡ", () => {
  const w = world(), ups = [];
  ["2026-11-28", "2026-11-29", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-05"].forEach((d, i) => ups.push(meal("c" + i, d, "11:00", { meat: 30, meatName: "thịt " + i, fat: "dau", fatName: "ô liu" })));
  ups.push(meal("n", "2026-12-04", "11:00", { meat: 30 })); // no name: skipped
  ups.push(meal("b", "2026-12-05", "17:00", { base: "bot", meat: 10, meatName: "tôm", fat: "mo", fatName: "heo" }));
  ups.push(meal("late", "2026-12-05", "18:00", { meat: 10, meatName: "lươn" }));
  const { tips } = w.save(ups, [], "2026-12-05");
  assert.deepEqual(tips.chao.meat, [["2026-12-05", "lươn"], ["2026-12-03", "thịt 4"], ["2026-12-02", "thịt 3"], ["2026-12-01", "thịt 2"], ["2026-11-29", "thịt 1"]]);
  assert.equal(tips.chao.dau.length, 5);
  assert.deepEqual(tips.chao.mo, []);
  assert.deepEqual(tips.bot, { veg: [], meat: [["2026-12-05", "tôm"]], dau: [], mo: [["2026-12-05", "heo"]] });
});

test("chart data: every meal of the range, and monthly averages over days with a meal", () => {
  const w = world();
  w.save([meal("a", "2026-12-01", "11:00", full), meal("b", "2026-12-01", "17:00", { base: "bot", ml: 100 }), meal("c", "2026-12-03", "11:00", { ml: 50 }), meal("o", "2026-11-03", "11:00", {})], [], "2026-12-01");
  assert.deepEqual(w.chart("2026-12-01", "2026-12-31", false).solids.map((m) => m.uid), ["a", "b", "c"]);
  assert.deepEqual(w.chart("2026-10-01", "2026-12-31", true).solidMonthly, [{ month: "2026-11", chao: 150, bot: 0, days: 1 }, { month: "2026-12", chao: 100, bot: 50, days: 2 }]);
});

test("rows typed by hand are understood, get an id and refresh the daily note", () => {
  const w = world();
  w.save([milk("m", "2026-12-26", "06:00", 100), meal("a", "2026-12-26", "08:00", {})], [], "2026-12-26");
  const tab = w.ss.getSheetByName("Ăn dặm");
  tab.getRange(3, 1, 1, 10).setValues([["26/12/2026", "11h30", "Bột", "120 ml", "15g", "Cà rốt", "", "", "Mỡ", "heo"]]);
  w.request().onEdit({ range: tab.getRange(3, 1, 1, 10) });
  const typed = w.load("", "2026-12-26").solids[1];
  assert.ok(typed.uid && typed.updated);
  assert.deepEqual(typed.solid, { base: "bot", ml: 120, veg: 15, vegName: "Cà rốt", meat: 0, meatName: "", fat: "mo", fatName: "heo" });
  assert.match(w.ss.getSheetByName("12_2026").get(2, 16), /11h30 ăn dặm: bột 120ml, rau 15g \(Cà rốt\), mỡ \(heo\)/);
});

test("names are one line, at most 100 characters and never a formula", () => {
  const w = world();
  const { solids } = w.save([meal("a", "2026-12-26", "11:00", { vegName: "=SUM(A1)\nx", meatName: "a".repeat(150) })], [], "2026-12-26");
  assert.equal(solids[0].solid.vegName, "SUM(A1) x");
  assert.equal(solids[0].solid.meatName.length, 100);
});
