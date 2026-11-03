// Náhrada runtime dashboardu pro testy: dash.calc registruje výpočty, dash.data
// vrací ukázková data (nebo data testu) a dopočítává výpočty podle závislostí.
var CALCS = {};
var DATA = {};
var PARAMS = {};
var CACHE = {};
function setData(over) {
  DATA = {};
  Object.keys(SAMPLE).forEach(function (k) { DATA[k] = SAMPLE[k]; });
  Object.keys(over || {}).forEach(function (k) { DATA[k] = over[k]; });
  CACHE = {};
}
function rowsOf(id) {
  if (id in CACHE) return CACHE[id];
  var v;
  if (CALCS[id]) v = CALCS[id].fn.apply(null, CALCS[id].inputs.map(rowsOf));
  else v = DATA[id] || [];
  CACHE[id] = v;
  return v;
}
var dash = {
  calc: function (id, o) { CALCS[id] = o; },
  loader: function () {},
  draw: function () {},
  onData: function () {},
  data: function (id) {
    try { return {status: 'ok', data: rowsOf(id), refreshing: false}; }
    catch (e) { return {status: 'error', data: [], message: String(e)}; }
  },
  params: function () { return PARAMS; },
  setParams: function (p) { Object.keys(p).forEach(function (k) { PARAMS[k] = p[k]; }); CACHE = {}; },
  resetParams: function () { PARAMS = {}; },
  refresh: function () {},
  setLink: function () {},
  colors: ['#000', '#111', '#222', '#333', '#444', '#555', '#666', '#777'],
};
function fakeEl() {
  return {
    style: {}, dataset: {}, classList: {add: function () {}, remove: function () {}, toggle: function () {}},
    setAttribute: function () {}, append: function () {}, replaceChildren: function () {}, addEventListener: function () {},
    querySelectorAll: function () { return []; }, querySelector: function () { return null; }, closest: function () { return null; },
  };
}
var document = {
  addEventListener: function () {},
  querySelectorAll: function () { return []; },
  querySelector: function () { return null; },
  getElementById: function () { return fakeEl(); },
  createElement: function () { return fakeEl(); },
  activeElement: null,
};
var requestAnimationFrame = function () {};
var location = {hash: ''};
if (typeof setTimeout === 'undefined') { var setTimeout = function () {}; }
// d3: kreslení se nahrazuje prázdnými řetězci; výpočetní funkce, které stránka volá mimo kreslení, jsou skutečné
var D3_CALC = {
  sum: function (xs, f) { var t = 0; Array.from(xs).forEach(function (x, i) { var v = f ? f(x, i) : x; v = Number(v); if (Number.isFinite(v)) t += v; }); return t; },
  group: function (xs, f) { var m = new Map(); Array.from(xs).forEach(function (x) { var k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return m; },
};
var d3 = new Proxy({}, {get: function (t, name) { return D3_CALC[name] || function () { return d3; }; }});

var __results = [];
function test(name, fn) {
  try { setData({}); PARAMS = {}; fn(); __results.push([true, name]); }
  catch (e) { __results.push([false, name + ' — ' + (e && e.message ? e.message : e)]); }
}
function eq(a, b, msg) {
  if (typeof a === 'number' && !Number.isFinite(a)) throw new Error((msg || 'eq') + ': neplatné číslo ' + a);
  var ok = (typeof a === 'number' && typeof b === 'number') ? Math.abs(a - b) < 1e-9 : JSON.stringify(a) === JSON.stringify(b);
  if (!ok) throw new Error((msg || 'eq') + ': čekáno ' + JSON.stringify(b) + ', je ' + JSON.stringify(a));
}
function ok(v, msg) { if (!v) throw new Error(msg || 'mělo být pravda'); }
function __finish() {
  var failed = __results.filter(function (r) { return !r[0]; });
  __results.forEach(function (r) { print((r[0] ? 'ok   ' : 'FAIL ') + r[1]); });
  print(failed.length ? 'TESTS FAILED: ' + failed.length + ' z ' + __results.length : 'TESTS PASSED: ' + __results.length);
}
