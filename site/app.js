"use strict";
const T = {
  en: {
    title: "Tap the price. See the news from then.", search: "Find a company", hint: "Company or symbol, such as Tesla or TSLA",
    how: "Click or tap the graph to see news from around that time.", delayed: "Prices can be delayed or from the last market close.",
    ranges: { "1d": "1 day", "5d": "5 days", "1w": "1 week", "1m": "1 month", "6m": "6 months", "12m": "1 year" }, short: { "1d": "1D", "5d": "5D", "1w": "1W", "1m": "1M", "6m": "6M", "12m": "1Y" },
    noday: "1 day is not available for this market", range: "Time range", graph: "Time on the graph",
    pickday: "Or pick a day", pickweek: "Or pick a week", barday: "A taller bar means more headlines that day.", barweek: "A taller bar means more headlines that week.",
    around: d => `News around ${d}`, from: d => `News from ${d}`, span: (a, b) => `Showing ${a} to ${b} (UTC)`, cause: "This is news from around the same time. It may not be why the price moved.",
    none: "No news found around this time. Try another point or a taller bar.", nodata: "News did not load. Check your connection and open the page again.",
    nomatch: "Not here yet. Try one of these:", bar: n => `${n} headlines`,
    credit: "Price chart from TradingView. Headlines from the GDELT Project, linked to the site that wrote them. Times are UTC, and times on the graph are close, not exact. Not investment advice.",
    updated: d => `News last updated ${d} UTC`,
  },
  th: {
    title: "แตะกราฟราคา แล้วดูข่าวช่วงนั้น", search: "ค้นหาบริษัท", hint: "เช่น Tesla หรือ TSLA",
    how: "คลิกหรือแตะที่กราฟ เพื่อดูข่าวในช่วงเวลานั้น", delayed: "ราคาอาจล่าช้า หรือเป็นราคาปิดล่าสุดของตลาด",
    ranges: { "1d": "1 วัน", "5d": "5 วัน", "1w": "1 สัปดาห์", "1m": "1 เดือน", "6m": "6 เดือน", "12m": "1 ปี" }, short: { "1d": "1 วัน", "5d": "5 วัน", "1w": "1 สัปดาห์", "1m": "1 เดือน", "6m": "6 เดือน", "12m": "1 ปี" },
    noday: "ตลาดนี้ไม่มีกราฟ 1 วัน", range: "ช่วงเวลา", graph: "เวลาบนกราฟ",
    pickday: "หรือเลือกวัน", pickweek: "หรือเลือกสัปดาห์", barday: "แท่งยิ่งสูง วันนั้นยิ่งมีข่าวมาก", barweek: "แท่งยิ่งสูง สัปดาห์นั้นยิ่งมีข่าวมาก",
    around: d => `ข่าวช่วง ${d}`, from: d => `ข่าว ${d}`, span: (a, b) => `แสดงข่าว ${a} ถึง ${b} (UTC)`, cause: "นี่คือข่าวในช่วงเวลาเดียวกัน อาจไม่ใช่สาเหตุที่ราคาขยับ",
    none: "ไม่พบข่าวในช่วงนี้ ลองแตะจุดอื่นหรือแท่งที่สูงกว่า", nodata: "โหลดข่าวไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วเปิดหน้านี้ใหม่",
    nomatch: "ยังไม่มีบริษัทนี้ ลองเลือกจากรายชื่อนี้:", bar: n => `${n} ข่าว`,
    credit: "กราฟราคาจาก TradingView หัวข้อข่าวจาก GDELT Project พร้อมลิงก์ไปยังเว็บไซต์ต้นทาง เวลาเป็นเวลา UTC และเวลาบนกราฟเป็นค่าใกล้เคียง ไม่ใช่คำแนะนำการลงทุน",
    updated: d => `อัปเดตข่าวล่าสุด ${d} UTC`,
  },
};
const MIN = 6e4, HOUR = 36e5, DAY = 864e5, SHOWN = 12;
// step: TradingView bar size. near: how far from the click news may be.
const RANGES = {
  "1d": { step: "5", near: 2 * HOUR }, "5d": { step: "30", near: 6 * HOUR, last: 5 }, "1w": { step: "30", near: 8 * HOUR, last: 7 },
  "1m": { step: "1D", near: DAY, months: 1 }, "6m": { step: "1D", near: 2 * DAY, months: 6, weeks: true }, "12m": { step: "1D", near: 3 * DAY, months: 12, weeks: true },
};
const DAILY = ["XBOM", "XSHG"]; // TradingView has no prices within the day for these markets
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let store = {}; try { store = localStorage; } catch {}
let lang = store.lang || ((navigator.language || "").startsWith("th") ? "th" : "en");
// sel: { at, from, to, graph } in ms. graph = picked on the graph, not with a bar
let index, company, range = "1m", counts, sessions, bars = [], sel, turn = 0, options = [], active = -1;

const date = (d, o) => new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", { timeZone: "UTC", ...o }).format(new Date(d));
const iso = t => new Date(t).toISOString().slice(0, 10);
const cache = {};
const load = f => cache[f] ||= fetch(f, { cache: "no-cache" }).then(r => { if (!r.ok) throw Object.assign(Error(f), { status: r.status }); return r.json(); }).catch(e => { delete cache[f]; throw e; });

function text() {
  const t = T[lang];
  document.documentElement.lang = lang;
  document.title = t.title;
  for (const e of document.querySelectorAll("[data-t]")) e.textContent = t[e.dataset.t];
  for (const b of document.querySelectorAll("[data-lang]")) b.setAttribute("aria-pressed", b.dataset.lang === lang);
  $("q").placeholder = t.hint; $("how").textContent = t.how;
  $("ranges").setAttribute("aria-label", t.range); $("hit").setAttribute("aria-label", t.graph);
  if (index) $("updated").textContent = t.updated(date(index.updated, { dateStyle: "medium", timeStyle: "short" }));
}

function rangeButtons() {
  const narrow = matchMedia("(max-width:30rem)").matches;
  $("ranges").replaceChildren(...Object.keys(RANGES).map(r => {
    const b = el("button", "", T[lang][narrow ? "short" : "ranges"][r]);
    b.type = "button"; b.setAttribute("aria-label", T[lang].ranges[r]); b.setAttribute("aria-pressed", r === range);
    if (r === "1d" && DAILY.includes(company.cal)) { b.disabled = true; b.title = T[lang].noday; }
    b.onclick = () => { if (r !== range) { range = r; start(sel && sel.at); } };
    return b;
  }));
}

/* The TradingView box does not say what was clicked. These functions work out the
   time from the market's trading days and where the graph is inside the box. */
function makeBars(rows, r, cal, now, since = "") {
  const all = rows.map(([d, o, c]) => ({ d, t: Date.parse(d), open: Date.parse(d) + o * MIN, close: Date.parse(d) + c * MIN }));
  const late = cal === "XBOM"; // this market's newest day shows up a day late
  const seen = all.filter(s => s.d >= since && (late ? s.close + DAY < now : s.open + 20 * MIN < now));
  const conf = RANGES[r], last = seen[seen.length - 1];
  if (!last) return [];
  if (r === "1d") {
    const us = cal === "XNYS", end = Math.max(last.open + 10 * MIN, Math.min(now - 15 * MIN, last.close + (us ? 4 * HOUR : 0)));
    return Array.from({ length: Math.ceil((end - last.open) / (5 * MIN)) }, (_, i) => ({ t: last.open + i * 5 * MIN }));
  }
  let days;
  if (conf.last) days = seen.slice(-conf.last - (late ? 1 : 0));
  else { const f = new Date(last.t), m = f.getUTCDate(); f.setUTCMonth(f.getUTCMonth() - conf.months); if (f.getUTCDate() !== m) f.setUTCDate(0); days = seen.filter(s => s.t >= +f); }
  if (conf.step === "1D" || DAILY.includes(cal)) return days.map(s => ({ t: s.t + DAY / 2, day: s.t }));
  return days.flatMap(s => Array.from({ length: Math.ceil((Math.min(s.close, now - 15 * MIN) - s.open) / (30 * MIN)) }, (_, i) => ({ t: s.open + i * 30 * MIN })));
}
function place() {
  const w = $("chart").clientWidth, top = w < 500 ? 145 : 117;
  Object.assign($("hit").style, { left: "1px", top: `${top}px`, width: `${w - company.axis - 2}px`, height: `${$("chart").clientHeight - top - 46}px` });
}
const barAt = x => Math.min(bars.length - 1, Math.max(0, Math.floor(x / $("hit").clientWidth * bars.length)));
const label = b => b.day ? date(b.t, { dateStyle: "medium" }) : date(b.t, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
function line(i) {
  const on = i != null && !!bars[i];
  $("line").hidden = $("tip").hidden = !on;
  if (!on) return;
  const w = $("hit").clientWidth, x = (i + .5) / bars.length * w;
  $("line").style.left = `${x}px`; $("tip").textContent = label(bars[i]);
  const half = $("tip").offsetWidth / 2; $("tip").style.left = `${Math.max(half, Math.min(w - half, x))}px`;
}
function nearest(t) { let n = null; bars.forEach((b, i) => { if (n == null || Math.abs(b.t - t) < Math.abs(bars[n].t - t)) n = i; }); return n; }
const rest = () => line(sel ? nearest(sel.at) : null);
function pickBar(i) {
  const b = bars[i]; if (!b) return;
  const near = RANGES[range].near;
  choose(b.day ? { at: b.t, from: b.day - Math.floor(near / DAY) * DAY, to: b.day + DAY + Math.floor(near / DAY) * DAY - 1, graph: true } : { at: b.t, from: b.t - near, to: b.t + near, graph: true });
}
$("hit").onpointermove = e => line(barAt(e.clientX - $("hit").getBoundingClientRect().left));
$("hit").onpointerleave = rest;
$("hit").onclick = e => pickBar(barAt(e.clientX - $("hit").getBoundingClientRect().left));
$("hit").onkeydown = e => {
  const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
  if (!step || !bars.length) return;
  e.preventDefault();
  pickBar(Math.max(0, Math.min(bars.length - 1, (sel ? nearest(sel.at) : bars.length) + step)));
};
addEventListener("resize", () => { if (company) { place(); rest(); } });

function chart() {
  const box = el("div", "tradingview-widget-container"), s = el("script");
  box.append(el("div", "tradingview-widget-container__widget"), s);
  s.src = "https://s3.tradingview.com/external-embedding/embed-widget-symbol-overview.js";
  s.async = true;
  const step = DAILY.includes(company.cal) ? "1D" : RANGES[range].step;
  s.textContent = JSON.stringify({
    symbols: [[company.name, `${company.symbol}|${range.toUpperCase()}`]], chartOnly: false, width: "100%", height: "100%", autosize: true,
    locale: lang === "th" ? "th_TH" : "en", colorTheme: "light", showVolume: false, showMA: false, hideDateRanges: true, hideMarketStatus: false,
    hideSymbolLogo: false, scalePosition: "right", scaleMode: "Normal", fontSize: "12", noTimeScale: false, valuesTracking: "1", changeMode: "price-and-percent",
    chartType: "area", lineWidth: 2, lineType: 0, dateRanges: [`${range}|${step}`],
  });
  $("box").replaceChildren(box);
}

/* bars under the news: one for each day, or each week on long ranges */
function groups() {
  const weeks = RANGES[range].weeks, size = weeks ? 7 * DAY : DAY, end = Date.parse(index.last);
  const first = Math.max(Date.parse(index.first), Math.min(bars.length ? bars[0].day || Date.parse(iso(bars[0].t)) : end, end - 6 * DAY));
  const out = [];
  for (let t = end - size + DAY; t > first - size; t -= size) {
    let n = 0; for (let d = t; d < t + size; d += DAY) n += counts[iso(d)] || 0;
    out.unshift({ from: t, to: t + size - 1, n });
  }
  return out;
}
function strip() {
  const list = groups(), weeks = RANGES[range].weeks, t = T[lang], max = Math.max(1, ...list.map(g => g.n));
  $("pick").textContent = weeks ? t.pickweek : t.pickday; $("bars").textContent = weeks ? t.barweek : t.barday;
  let month = "";
  $("days").replaceChildren(...list.map(g => {
    const b = el("button"), bar = el("span", "bar"), foot = el("span"), m = date(g.from, { month: "short" });
    b.type = "button"; b.dataset.from = g.from; b.dataset.to = g.to;
    b.setAttribute("aria-label", `${weeks ? `${date(g.from, { dateStyle: "long" })} – ${date(g.to, { dateStyle: "long" })}` : date(g.from, { dateStyle: "long" })}, ${t.bar(g.n)}`);
    bar.style.height = g.n ? `${Math.max(6, 100 * Math.sqrt(g.n / max))}%` : "0";
    foot.append(String(new Date(g.from).getUTCDate()), el("span", "wd", weeks ? `–${new Date(g.to).getUTCDate()}` : date(g.from, { weekday: "short" })));
    b.append(el("span", "mo", m !== month ? m : ""), bar, foot); month = m;
    b.onclick = () => choose({ at: weeks ? g.from + 3.5 * DAY : g.from + DAY / 2, from: g.from, to: g.to });
    return b;
  }));
}
function markStrip(move) {
  let on;
  for (const b of $("days").children) { const hit = !!sel && sel.at >= +b.dataset.from && sel.at <= +b.dataset.to; b.setAttribute("aria-pressed", hit); if (hit) on = b; }
  const box = $("days");
  if (on && move) box.scrollLeft = on.offsetLeft - box.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
}

async function choose(s) {
  sel = s;
  const mine = ++turn, id = company.id, t = T[lang], one = !s.graph && s.to - s.from < DAY;
  history.replaceState(null, "", `#${company.id}/${iso(s.at)}/${range}`);
  rest(); markStrip(s.graph);
  const long = { dateStyle: "long" }, at = bars.length && s.graph && !bars[0].day ? { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" } : long;
  $("day").textContent = s.graph ? t.around(date(s.at, at)) : one ? t.from(date(s.at, long)) : t.from(`${date(s.from, { day: "numeric", month: "short" })} – ${date(s.to, { dateStyle: "medium" })}`);
  const edge = bars.length && !bars[0].day ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" };
  if (!s.graph) $("span").textContent = "";
  $("hit").setAttribute("aria-valuetext", date(s.at, at));
  $("hit").setAttribute("aria-valuemin", 0); $("hit").setAttribute("aria-valuemax", Math.max(0, bars.length - 1)); $("hit").setAttribute("aria-valuenow", nearest(s.at) ?? 0);

  // on the graph, look further out when there is little news that close
  let items = [], mid = s.at;
  for (let wide = 1; wide <= 4; wide *= 2) {
    const from = s.graph ? s.from - (wide - 1) * (s.at - s.from) : s.from, to = s.graph ? s.to + (wide - 1) * (s.to - s.at) : s.to;
    const days = []; for (let d = Date.parse(iso(from)); d <= to; d += DAY) if (counts[iso(d)]) days.push(iso(d));
    let months;
    try { months = await Promise.all([...new Set(days.map(d => d.slice(0, 7)))].map(m => load(`data/${id}/${m}.json`))); }
    catch { if (mine === turn) $("news").replaceChildren(el("li", "", t.nodata)); return; }
    if (mine !== turn) return;
    const all = Object.assign({}, ...months), half = Math.max(1, (to - from) / 2), seen = new Set();
    // best match to the company first; on the graph, closer in time counts too
    const rank = i => i.n / 100 - (s.graph ? 1.5 * Math.abs(i.when - mid) / half : 0);
    items = days.flatMap(d => (all[d] || []).map(i => ({ ...i, when: Date.parse(d) + i.at.slice(0, 2) * HOUR + i.at.slice(2) * MIN })))
      .filter(i => i.when >= from && i.when <= to).sort((a, b) => rank(b) - rank(a)).filter(i => !seen.has(i.t) && seen.add(i.t)).slice(0, SHOWN);
    if (s.graph) $("span").textContent = t.span(date(from, edge), date(to, edge));
    if (!s.graph || items.length >= 3) break;
  }
  $("news").replaceChildren(...(items.length ? items.map(i => {
    const li = el("li"), a = el("a", "", i.t);
    if (/^https?:\/\//.test(i.u)) a.href = i.u;
    a.target = "_blank"; a.rel = "noopener noreferrer";
    li.append(a, el("small", "", `${i.s}, ${date(i.when, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`));
    return li;
  }) : [el("li", "", t.none)]));
}

/* draw everything for the company and range; keep time t if it is inside */
function start(t) {
  if (range === "1d" && DAILY.includes(company.cal)) range = "5d";
  bars = makeBars(sessions, range, company.cal, Date.now(), company.since);
  rangeButtons(); chart(); place(); strip();
  const first = bars[0], last = bars[bars.length - 1];
  if (first && t >= first.t - DAY && t <= last.t + DAY) return pickBar(nearest(t));
  // first view: the busiest of the newest days, so there is news to read
  const recent = bars.slice(first && first.day ? -6 : 0), n = b => counts[iso(b.t)] || 0;
  if (!recent.length) return choose({ at: Date.parse(index.last) + DAY / 2, from: Date.parse(index.last), to: Date.parse(index.last) + DAY - 1 });
  const best = recent.reduce((a, b) => (n(b) >= n(a) ? b : a));
  pickBar(bars.indexOf(best));
}

async function open(id, day, r) {
  company = index.companies.find(c => c.id === id) || index.companies[0];
  if (RANGES[r]) range = r;
  const mine = company;
  turn++;
  $("name").textContent = company.name; $("q").value = "";
  let got;
  try { got = await Promise.all([load(`data/${company.id}.json`), load(`sessions/${company.cal}.json`)]); } catch { if (mine === company) fail(); return; }
  if (mine !== company) return;
  [counts, sessions] = got; sel = null;
  start(day ? Date.parse(day) + DAY / 2 : undefined);
}

function fail() {
  $("days").replaceChildren(); $("day").textContent = $("span").textContent = "";
  $("news").replaceChildren(el("li", "", T[lang].nodata));
}

/* search box */
const flat = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function suggest() {
  if (!index) return;
  const q = flat($("q").value.trim());
  const code = c => c.symbol.split(":")[1].toLowerCase(), grade = c => (code(c) === q ? 0 : flat(c.name).startsWith(q) ? 1 : code(c).startsWith(q) ? 2 : 3);
  let found = index.companies.filter(c => flat(`${c.name} ${code(c)}`).includes(q));
  if (q) found.sort((a, b) => grade(a) - grade(b));
  found = found.slice(0, 40);
  const none = !found.length;
  if (none) found = index.companies.slice(0, 5);
  options = found; active = none || !q ? -1 : 0;
  $("list").replaceChildren(...(none ? [el("li", "", T[lang].nomatch)] : []), ...found.map((c, i) => {
    const li = el("li"); li.id = `o${i}`; li.setAttribute("role", "option");
    li.append(c.name, el("span", "", c.symbol.split(":")[1]));
    li.onpointerdown = e => e.preventDefault();
    li.onclick = () => take(c);
    return li;
  }));
  $("list").hidden = false; $("q").setAttribute("aria-expanded", "true"); mark();
}
function mark() {
  options.forEach((_, i) => $(`o${i}`).setAttribute("aria-selected", i === active));
  if (active >= 0) { $("q").setAttribute("aria-activedescendant", `o${active}`); $(`o${active}`).scrollIntoView({ block: "nearest" }); }
  else $("q").removeAttribute("aria-activedescendant");
}
function close() { $("list").hidden = true; $("q").setAttribute("aria-expanded", "false"); $("q").removeAttribute("aria-activedescendant"); }
function take(c) { close(); $("q").blur(); open(c.id); }
$("q").oninput = $("q").onfocus = suggest;
$("q").onblur = close;
$("q").onkeydown = e => {
  if (e.key === "Escape") return close();
  if (e.key === "Enter" && !$("list").hidden && options[active]) { e.preventDefault(); return take(options[active]); }
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  if ($("list").hidden) suggest();
  active = (active + step + options.length) % options.length; mark();
};

for (const b of document.querySelectorAll("[data-lang]")) b.onclick = () => {
  if (lang === b.dataset.lang) return;
  lang = b.dataset.lang; try { store.lang = lang; } catch {}
  text();
  if (sel) { rangeButtons(); chart(); strip(); choose(sel); markStrip(true); } else if (index === null) fail();
};
const fromHash = () => location.hash.slice(1).split("/");
addEventListener("hashchange", () => { if (index) open(...fromHash()); });

text();
load("data/index.json").then(i => { index = i; text(); return open(...fromHash()); }).catch(() => { index = null; fail(); });
