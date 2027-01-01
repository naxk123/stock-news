import { T } from "./text.js";

const MIN = 6e4, HOUR = 36e5, DAY = 864e5, SHOWN = 12;
// step: TradingView bar size. near: how far from the click news may be.
const RANGES = {
  "1d": { step: "5", near: 2 * HOUR }, "5d": { step: "30", near: 6 * HOUR, last: 5 }, "1w": { step: "30", near: 8 * HOUR, last: 7 },
  "1m": { step: "1D", near: DAY, months: 1 }, "6m": { step: "1D", near: 2 * DAY, months: 6 }, "12m": { step: "1D", near: 3 * DAY, months: 12 },
};
const DAILY = ["XBOM", "XSHG"]; // TradingView has no prices within the day for these markets
// After US hours, TradingView draws only the 5 minute points that had a trade. How many of the 48, seen on 2026-12-31; 8 for all others.
const LATE = {
  48: "palantir micron amazon meta intel alphabet tesla broadcom netflix nvidia amd apple robinhood strategy marvell-technology oracle tsmc ionq iren nebius coreweave circle rocketlab spacex anthropic archer-aviation sandisk",
  28: "microsoft coinbase sofi supermicro qualcomm rigetti-computing lucid arm pfizer boeing ast-spacemobile cerebras oklo nuscale-power crowdstrike dell western-digital nike figma salesforce cisco cocacola",
  16: "nio alibaba d-wave-quantum mara-holdings gamestop trump-media hims-hers novo lilly unitedhealth uber shopify snowflake reddit bofa ford amc adobe chevron vistra baidu gev jpmorgan visa berkshire costco",
};
const late = id => +(Object.keys(LATE).find(n => LATE[n].split(" ").includes(id)) || 8);
const VIEWS = ["city", "market", "saved"];
const HERE = location.origin + location.pathname;
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const calm = matchMedia("(prefers-reduced-motion: reduce)");
let store = {}; try { store = localStorage; } catch {}
const keep = (k, v) => { try { store[k] = v; } catch {} };
let lang = store.lang || ((navigator.language || "").startsWith("th") ? "th" : "en");
let saved = []; try { saved = JSON.parse(store.saved || "[]"); } catch {}
// sel: { at, from, to, graph } in ms. graph = picked on the graph, not a whole day
// cols: headlines for each point of the graph. found: headlines around the picked time
let index, pulse, company, range = "1m", counts = {}, sessions = [], bars = [], cols = [], sel, found = [], topic = "all", limit = SHOWN, turn = 0, rise = 1, film, options = [], active = -1;

const t = () => T[lang];
const dark = () => document.documentElement.dataset.theme !== "day";
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const fmt = (d, o) => new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", o).format(new Date(d));
const date = (d, o) => fmt(d, { timeZone: "UTC", ...o });
const SHORT = { day: "numeric", month: "short" }, CLOCK = { ...SHORT, hour: "2-digit", minute: "2-digit" };
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const safe = u => /^https?:\/\//.test(u);
const cache = {}, ready = {};
const load = f => cache[f] ||= fetch(f, { cache: "no-cache" }).then(r => { if (!r.ok) throw Error(f); return r.json(); }).then(d => ready[f] = d).catch(e => { delete cache[f]; throw e; });
const find = id => index.companies.find(c => c.id === id);
const code = c => c.symbol.split(":")[1] || c.symbol;

/* ---------- boxes from TradingView: they bring their own free data ---------- */
function tv(box, name, options) {
  const wrap = el("div", "tradingview-widget-container"), s = el("script");
  s.src = `https://s3.tradingview.com/external-embedding/embed-widget-${name}.js`; s.async = true;
  s.textContent = JSON.stringify({ width: "100%", height: "100%", locale: lang === "th" ? "th_TH" : "en", colorTheme: dark() ? "dark" : "light", isTransparent: true, ...options });
  wrap.append(el("div", "tradingview-widget-container__widget"), s);
  box.replaceChildren(wrap);
}
function chart() {
  const step = DAILY.includes(company.cal) ? "1D" : RANGES[range].step, d = dark();
  tv($("chart"), "symbol-overview", {
    symbols: [[company.name, `${company.symbol}|${range.toUpperCase()}`]], chartOnly: false, autosize: true, showVolume: false, showMA: false, hideDateRanges: true, hideMarketStatus: false,
    hideSymbolLogo: false, scalePosition: "right", scaleMode: "Normal", fontSize: "12", noTimeScale: false, valuesTracking: "1", changeMode: "price-and-percent",
    chartType: "area", lineWidth: 3, lineType: 0, dateRanges: [`${range}|${step}`], backgroundColor: "rgba(0, 0, 0, 0)",
    gridLineColor: d ? "rgba(160, 190, 230, 0.1)" : "rgba(20, 50, 100, 0.1)", fontColor: d ? "rgb(210, 222, 243)" : "rgb(50, 72, 106)", widgetFontColor: d ? "rgb(236, 242, 252)" : "rgb(14, 31, 63)",
  });
}

/* ---------- time on the graph ----------
   The TradingView box does not say what was clicked. These functions work out the
   time from the market's trading days and where the graph is inside the box. */
function makeBars(rows, r, cal, now, since = "", extra = 48) {
  const all = rows.map(([d, o, c]) => ({ d, t: Date.parse(d), open: Date.parse(d) + o * MIN, close: Date.parse(d) + c * MIN }));
  const late = cal === "XBOM"; // this market's newest day shows up a day late
  const seen = all.filter(s => s.d >= since && (late ? s.close + DAY < now : s.open + 20 * MIN < now));
  const conf = RANGES[r], last = seen[seen.length - 1];
  if (!last) return [];
  if (r === "1d") {
    const end = Math.max(last.open + 10 * MIN, Math.min(now - 15 * MIN, last.close)), part = cal === "XNYS" ? Math.max(0, Math.min(1, (now - 15 * MIN - last.close) / (4 * HOUR))) : 0;
    const open = Array.from({ length: Math.ceil((end - last.open) / (5 * MIN)) }, (_, i) => ({ t: last.open + i * 5 * MIN }));
    return [...open, ...Array.from({ length: Math.round(extra * part) }, (_, i) => ({ t: last.close + Math.floor(i * 48 / extra) * 5 * MIN }))];
  }
  let days;
  if (conf.last) days = seen.slice(-conf.last - (late ? 1 : 0));
  else { const f = new Date(last.t), m = f.getUTCDate(); f.setUTCMonth(f.getUTCMonth() - conf.months); if (f.getUTCDate() !== m) f.setUTCDate(0); days = seen.filter(s => s.t >= +f); }
  if (conf.step === "1D" || DAILY.includes(cal)) return days.map(s => ({ t: s.t + DAY / 2, day: s.t }));
  return days.flatMap(s => Array.from({ length: Math.ceil((Math.min(s.close, now - 15 * MIN) - s.open) / (30 * MIN)) }, (_, i) => ({ t: s.open + i * 30 * MIN })));
}
const plot = { w: 0, top: 0 };
function place() {
  const stage = $("stage"), w = stage.clientWidth, line = $("skyline").clientHeight;
  plot.top = w < 500 ? 144 : 116; plot.w = w - (company.axis || 64) - 5; // the line stops 5 px before the prices
  const h = stage.clientHeight - plot.top, strip = h - line - 46;
  $("skyline").style.width = $("hit").style.width = `${plot.w}px`;
  plot.strip = strip;
  Object.assign($("hit").style, { top: `${plot.top}px`, height: `${h}px` }); gap();
  $("beam").style.top = $("ghost").style.top = `${plot.top - 4}px`;
  $("flag").style.top = `${plot.top - 28}px`;
}
// The clear layer has a gap at the left that keeps TradingView's logo and link free to press,
// and one at the pointer: there TradingView's own graph feels the mouse and shows its price.
function gap(i = -1, least = 2) {
  const b = plot.strip, wide = Math.max(least, plot.w / bars.length) / 2, x = bars[i] ? middle(i) : 0;
  plot.gap = bars[i] ? [x - wide, x + wide] : null;
  $("hit").style.clipPath = `polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 ${b + 46}px,48px ${b + 46}px,48px ${b}px,0 ${b}px,0 0${plot.gap ? `,${x - wide}px 0,${x + wide}px 0,${x + wide}px ${b}px,${x - wide}px ${b}px,${x - wide}px 0,0 0` : ""})`;
}
const barAt = x => Math.min(bars.length - 1, Math.max(0, Math.floor(x / plot.w * bars.length)));
const middle = i => (i + .5) / bars.length * plot.w;
const label = b => (b.day ? date(b.t, { dateStyle: "medium" }) : `${date(b.t, CLOCK)}`);
function nearest(ms) { let n = null; bars.forEach((b, i) => { if (n == null || Math.abs(b.t - ms) < Math.abs(bars[n].t - ms)) n = i; }); return n; }
// news of point i: since the point before it, so nights and weekends count for the next one
function slot(i) {
  const b = bars[i], before = bars[i - 1];
  if (b.day) return [before ? before.day + DAY : b.day, b.day + DAY - 1];
  const step = RANGES[range].step * MIN, shut = sessions.map(([d, , c]) => Date.parse(d) + c * MIN).filter(c => c < b.t).pop();
  return [before ? before.t + step : shut || b.t, b.t + step - 1];
}

/* ---------- headlines ---------- */
const file = (id, day) => `data/${id}/${day.slice(0, 7)}.json`;
function days(from, to) { const out = []; for (let d = Date.parse(iso(from)); d <= to; d += DAY) if (counts[iso(d)]) out.push(iso(d)); return out; }
const stamp = (d, i) => ({ ...i, when: Date.parse(d) + i.at.slice(0, 2) * HOUR + i.at.slice(2) * MIN });
const cut = (from, to, id = company.id) => days(from, to).flatMap(d => (ready[file(id, d)]?.[d] || []).map(i => stamp(d, i))).filter(i => i.when >= from && i.when <= to);
async function between(from, to) {
  const id = company.id;
  await Promise.all([...new Set(days(from, to).map(d => file(id, d)))].map(load));
  return cut(from, to, id);
}
// good enough to put headlines the reader can read first; a wrong guess only moves one
const SCRIPT = /[^\u0000-\u024f\u2000-\u2bff\u{1f000}-\u{1faff}]|[À-ÖØ-öø-ɏ]/u;
const WORDS = /\b(der|das|und|mit|von|ist|nach|bei|auf|dem|ein|eine|zum|zur|el|los(?! ang)|las(?! veg)|del|que|para|por|una|les|des|est|dans|sur|avec|pour|che|dei|della|nel|dos|em|ve|bir|ile|och|att|som|og|het|een|yang|untuk|aktie\w*|acciones)\b/i;
const speaks = s => (/[\u0e00-\u0e7f]/.test(s) ? "th" : SCRIPT.test(s) || WORDS.test(s) ? "other" : "en");
const TOPICS = {
  up: /\b(ris(e|es|ing)|rose|jump\w*|surg\w+|soar\w*|gain(s|ed)?|rall(y|ies|ied)|climb\w*|record high|rebound\w*|spik\w+|higher|upbeat|beats?)\b/i,
  down: /\b(falls?|fell|falling|drop\w*|plung\w+|slump\w*|sink\w*|sank|tumbl\w+|slid\w*|declin\w+|lower|sell-?off|slip\w*|lose[sd]?|losing|crash\w*|miss(es|ed)|down \d)\b/i,
  money: /\b(earnings|revenues?|profits?|quarter\w*|q[1-4]|results|guidance|forecast\w*|sales|dividend)\b/i,
  rating: /\b(analysts?|price targets?|upgrad\w+|downgrad\w+|rating|outperform|overweight|underweight|predict\w*)\b/i,
  deal: /\b(deals?|merg\w+|acqui\w+|buyout|takeover|stake|partner\w*|invest(s|ed|ment|ments)|contracts?|ipo|buybacks?)\b/i,
  law: /\b(lawsuits?|sue[sd]?|suing|court|judge|antitrust|probe\w*|investigat\w+|fined?|settle\w*|regulat\w+|bans?|banned|export|tariffs?|trial)\b/i,
  people: /\b(ceo|cfo|chief|founder|chair\w*|executives?|board|resign\w*|steps? down|layoffs?|job cuts|staff|workers|employees?|strikes?)\b/i,
};
const about = (i, k) => k === "all" || TOPICS[k].test(i.t);
function best(list, from, to, near) {
  const half = Math.max(1, (to - from) / 2), mid = near ?? 0, seen = new Set();
  // best match to the company first; on the graph, closer in time counts too
  const rank = i => i.n / 100 - (near == null ? 0 : 1.5 * Math.abs(i.when - mid) / half) - (["en", lang].includes(speaks(i.t)) ? 0 : 1);
  return list.map(i => [rank(i), i]).sort((a, b) => b[0] - a[0]).map(x => x[1]).filter(i => !seen.has(i.t) && seen.add(i.t));
}
function headline(i) { const a = el("a", "", i.t); if (safe(i.u)) a.href = i.u; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; }
function listNews() {
  const chips = ["all", ...Object.keys(TOPICS)].map(k => [k, found.filter(i => about(i, k)).length]).filter(([k, n]) => n && (k === "all" || n < found.length));
  $("topics").replaceChildren(...(chips.length > 1 ? chips : []).map(([k, n]) => {
    const b = el("button", "", `${t().topics[k]} ${n}`);
    b.type = "button"; b.setAttribute("aria-pressed", k === topic);
    b.onclick = () => { topic = k; limit = SHOWN; listNews(); };
    return b;
  }));
  const some = found.filter(i => about(i, topic));
  $("lines").replaceChildren(...(some.length ? some.slice(0, limit).map(i => {
    const li = el("li"), small = el("small"), up = TOPICS.up.test(i.t), down = TOPICS.down.test(i.t);
    if (up !== down) { const m = el("i", up ? "up" : "down", up ? "▲" : "▼"); m.setAttribute("aria-hidden", "true"); li.append(m); }
    small.append(`${i.s}, ${date(i.when, CLOCK)}`);
    if (speaks(i.t) !== lang) {
      const a = el("a", "", t().translate); a.href = `https://translate.google.com/?sl=auto&tl=${lang}&op=translate&text=${encodeURIComponent(i.t)}`; a.target = "_blank"; a.rel = "noopener noreferrer";
      small.append(" ", a);
    }
    li.append(headline(i), small);
    return li;
  }) : [nothing()]));
  $("more").hidden = some.length <= limit;
}
function nothing() { // say so, and lead to the closest day that has news
  const far = d => Math.abs(Date.parse(d) + DAY / 2 - sel.at), day = Object.keys(counts).sort((a, b) => far(a) - far(b))[0], li = el("li", "", t().none), box = el("div", "chips");
  if (day) { const b = el("button", "", t().nearest(date(day, { dateStyle: "long" }))); b.type = "button"; b.onclick = () => goDay(day); box.append(b); li.append(box); }
  return li;
}
$("more").onclick = () => { limit += 2 * SHOWN; listNews(); };

/* ---------- picking a time ---------- */
function pickBar(i) {
  const b = bars[i]; if (!b) return;
  const near = RANGES[range].near, d = Math.floor(near / DAY) * DAY;
  return choose(b.day ? { at: b.t, from: b.day - d, to: b.day + DAY + d - 1, graph: true } : { at: b.t, from: b.t - near, to: b.t + near, graph: true });
}
async function choose(s) {
  sel = s;
  const mine = ++turn, inDay = s.graph && bars.length && !bars[0].day, edge = inDay ? CLOCK : SHORT, n = nearest(s.at);
  history.replaceState(null, "", `#${company.id}/${iso(s.at)}/${range}`); $("home").href = $("nav").firstElementChild.href = location.hash;
  aim(); draw(); markDay();
  const big = date(s.at, inDay ? CLOCK : { dateStyle: "long" });
  $("day").textContent = big; $("panel").classList.add("wait"); $("panel").scrollTop = 0;
  for (const [k, v] of Object.entries({ valuetext: big, valuemin: 0, valuemax: Math.max(0, bars.length - 1), valuenow: n ?? 0 })) $("hit").setAttribute(`aria-${k}`, v);
  let all = [], from, to;
  try {
    // on the graph, look further out when there is little news that close
    for (let wide = 1; wide <= 4; wide *= 2) {
      from = s.graph ? s.from - (wide - 1) * (s.at - s.from) : s.from; to = s.graph ? s.to + (wide - 1) * (s.to - s.at) : s.to;
      all = await between(from, to);
      if (mine !== turn) return;
      if (!s.graph || all.length >= 3) break;
    }
  } catch { if (mine === turn) fail(); return; }
  found = best(all, from, to, s.graph ? s.at : undefined); topic = "all"; limit = SHOWN;
  const total = inDay ? 0 : days(from, to).reduce((a, d) => a + counts[d], 0);
  $("span").textContent = t().sub(s.graph ? t().span(date(from, edge), date(to, edge)) + (inDay ? " UTC" : "") : t().one(date(s.at, SHORT)), total && t().count(total));
  $("panel").classList.remove("wait"); listNews();
}
function fail() { found = []; $("panel").classList.remove("wait"); $("topics").replaceChildren(); $("span").textContent = ""; $("more").hidden = true; $("lines").replaceChildren(el("li", "", t().nodata)); }

/* ---------- the searchlight and the skyline ---------- */
const put = (e, x) => { e.style.transform = `translateX(${x}px)`; };
function aim(i = sel ? nearest(sel.at) : null, swing = true) {
  const on = i != null && !!bars[i];
  $("beam").hidden = $("flag").hidden = !on;
  if (!on) return;
  const x = middle(i), f = $("flag");
  f.textContent = label(bars[i]);
  for (const e of [$("beam"), f]) e.classList.toggle("swing", swing);
  put($("beam"), x); put(f, Math.max(0, Math.min($("stage").clientWidth - f.offsetWidth, x - f.offsetWidth / 2)));
}
// small card at the pointer: when, how many headlines, and the best one
function peek(i, item, big) {
  const p = $("peek"), b = bars[i];
  p.hidden = $("ghost").hidden = !b; if (!b) return;
  const [from, to] = slot(i), top = item || best(cut(from, to), from, to)[0];
  p.classList.toggle("film", !!big); $("ghost").hidden = !!big;
  p.children[0].textContent = big || label(b); p.children[1].textContent = big ? "" : t().count(cols[i] || 0); p.children[2].textContent = top ? top.t : "";
  const x = middle(i), w = p.offsetWidth, full = $("stage").clientWidth;
  put($("ghost"), x);
  // TradingView's price box opens at the right of the line (at the left near the end), so the card takes the other side
  const room = big ? 14 : 110, left = x - w - (x > plot.w - 100 ? room : 14);
  p.style.transform = `translate(${Math.max(8, Math.min(full - w - 8, left >= 8 ? left : x + room))}px,${plot.top + 8}px)`;
}
let wanted;
function hover(e) {
  const i = barAt(e.clientX - $("hit").getBoundingClientRect().left); if (!bars.length) return;
  if (hot !== i) { peek(i); hot = i; draw(); if (!drag) gap(i); }
  // fetch that month's headlines once the pointer rests, then show the best one
  clearTimeout(wanted);
  wanted = setTimeout(() => { const [a, b] = slot(i); between(a, b).then(() => hot === i && !film && peek(i)).catch(() => {}); }, 120);
  return i;
}
let hot = -1, drag = false, tapped = false;
const leave = () => { clearTimeout(wanted); hot = -1; gap(); if (!film) peek(-1); draw(); };
$("hit").onpointerdown = e => { if (e.pointerType !== "mouse") { stop(); drag = true; } };
$("hit").onpointermove = e => { if (!film && (drag || e.pointerType === "mouse")) { const i = hover(e); if (drag) aim(i, false); } };
$("hit").onpointerup = e => { if (drag) { drag = false; const i = barAt(e.clientX - $("hit").getBoundingClientRect().left); leave(); pickBar(i); gap(i, 48); if (!tapped) { tapped = true; toast(t().again); } } };
$("hit").onpointercancel = () => { drag = false; leave(); aim(); };
// into the gap is not away from the graph
const inGap = e => { const r = $("hit").getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return !!plot.gap && x >= plot.gap[0] - 1 && x <= plot.gap[1] + 1 && y >= -1 && y <= plot.strip + 1; };
$("hit").onpointerleave = e => { if (e.pointerType === "mouse" && !inGap(e)) leave(); };
addEventListener("pointerover", e => { if (hot >= 0 && !drag && e.pointerType === "mouse" && !e.target.closest("#hit,#chart")) leave(); });
// a click in the gap goes to TradingView; the page only sees its focus move there
addEventListener("blur", () => setTimeout(() => {
  const f = document.activeElement;
  if (hot < 0 || f?.tagName !== "IFRAME" || !$("chart").contains(f)) return;
  f.blur(); focus(); stop(); pickBar(hot);
}));
$("hit").onclick = e => { if (e.pointerType === "mouse" || !e.pointerType) { stop(); pickBar(barAt(e.clientX - $("hit").getBoundingClientRect().left)); } };
const step = n => { stop(); if (bars.length) pickBar(Math.max(0, Math.min(bars.length - 1, (sel ? nearest(sel.at) : bars.length) + n))); };
$("hit").onkeydown = e => { const n = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 5, PageDown: -5, Home: -1e4, End: 1e4 }[e.key]; if (n) { e.preventDefault(); step(n); } };
$("back").onclick = () => step(-1); $("next").onclick = () => step(1);

const noise = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
/* One building for each point of the graph, straight under it. Height: headlines. */
function draw() {
  const c = $("skyline"), g = c.getContext("2d"), r = Math.min(devicePixelRatio || 1, 2), W = plot.w, H = c.clientHeight, n = bars.length;
  if (c.width !== Math.round(W * r) || c.height !== Math.round(H * r)) { c.width = W * r; c.height = H * r; }
  g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H);
  if (!n || !cols.length) return;
  const wide = W / n, gap = wide > 9 ? 2 : wide > 3.4 ? 1 : 0, max = Math.max(4, ...cols), tower = css("--tower"), pane = css("--pane"), lamp = css("--lamp");
  const [a, b] = sel ? [sel.from, sel.to] : [0, 0], now = film ? film.at : n, pw = wide > 9 ? 3 : 2, ph = 3;
  for (let i = 0; i < n; i++) {
    const up = Math.max(0, Math.min(1, rise * 1.7 - .7 * i / n)), h = cols[i] ? Math.max(5, (H - 2) * Math.sqrt(cols[i] / max)) * (1 - (1 - up) ** 3) : 0;
    if (!h) continue;
    const x = i * wide + gap / 2, w = wide - gap, lit = film ? i <= now : bars[i].t >= a && bars[i].t <= b, hit = i === hot || (film && i === now);
    g.fillStyle = tower; g.fillRect(x, H - h, w + (gap ? 0 : .6), h);
    const across = Math.floor((w - 1) / (pw + 2)), pad = (w - across * (pw + 2) + 2) / 2;
    for (let k = 0; k < Math.max(1, across); k++) {
      if (!across && i % Math.ceil(4 / wide)) break; // thin towers: a window on some of them
      for (let y = h - 3 - ph, f = 0; y > 0; y -= ph + 2, f++) {
        const z = noise(i * 7 + k, f), yes = hit || z < (lit ? .82 : .3);
        g.globalAlpha = yes ? (lit || hit ? 1 : .55) : 1; g.fillStyle = yes ? lamp : pane;
        if (yes || across) g.fillRect(across ? x + pad + k * (pw + 2) : x, H - h + 3 + (h - 3 - ph - y), across ? pw : Math.min(2, Math.max(1, w)), ph);
      }
    }
    g.globalAlpha = 1;
  }
}
function grow() {
  cancelAnimationFrame(grow.id); rise = calm.matches ? 1 : 0; draw();
  const from = performance.now(), go = now => { rise = Math.min(1, (now - from) / 1100); draw(); if (rise < 1) grow.id = requestAnimationFrame(go); };
  if (rise < 1) grow.id = requestAnimationFrame(go);
}
async function build() {
  const mine = company, r = range;
  if (!bars.length) cols = [];
  else if (bars[0].day) cols = bars.map((_, i) => days(...slot(i)).reduce((a, d) => a + counts[d], 0));
  else {
    cols = []; draw();
    const all = await between(slot(0)[0], slot(bars.length - 1)[1]).catch(() => []);
    if (mine !== company || r !== range) return;
    cols = bars.map((_, i) => { const [a, b] = slot(i); return all.filter(x => x.when >= a && x.when <= b).length; });
  }
  $("play").disabled = !cols.some(Boolean); // nothing to show
  grow();
}
function stars() {
  const c = $("stars"), g = c.getContext("2d"), w = c.width = c.clientWidth, h = c.height = c.clientHeight;
  g.fillStyle = "#fff";
  for (let i = 0; i < w / 9; i++) { const y = noise(i, 3) ** 1.6 * h; g.globalAlpha = (.15 + .6 * noise(i, 9)) * (1 - y / h); g.fillRect(noise(i, 1) * w, y, noise(i, 5) > .85 ? 2 : 1.2, noise(i, 5) > .85 ? 2 : 1.2); }
}

/* ---------- play: the searchlight walks through the range and shows the best headline of each stop ---------- */
function stop() { if (!film) return; film = null; $("play").setAttribute("aria-pressed", "false"); $("play").lastElementChild.textContent = t().play; peek(-1); aim(); draw(); }
const wait = (ms, each) => new Promise(done => { const mine = film, from = performance.now(), go = now => { if (film !== mine) return done(); const p = Math.min(1, (now - from) / ms); each(p); if (p < 1) requestAnimationFrame(go); else done(); }; requestAnimationFrame(go); });
$("play").onclick = async () => {
  if (film) return stop();
  const me = film = { at: 0 }, used = new Set(), n = bars.length, stops = Math.min(n, 18);
  $("play").setAttribute("aria-pressed", "true"); $("play").lastElementChild.textContent = t().stop;
  try { await between(slot(0)[0], slot(n - 1)[1]); } catch { return film === me && stop(); }
  for (let s = 0; s < stops && film === me; s++) {
    const a = Math.floor(s * n / stops), b = Math.floor((s + 1) * n / stops);
    let top = a; for (let i = a; i < b; i++) if (cols[i] > cols[top]) top = i;
    const [from, to] = slot(top), item = best(cut(from, to), from, to).find(i => !used.has(i.t)); if (item) used.add(item.t);
    await wait(item ? 1900 : 500, p => {
      const i = Math.min(b - 1, a + Math.floor(Math.min(1, p * 2) * (b - a)));
      if (i !== me.at || !p) { me.at = i; draw(); }
      aim(calm.matches ? top : i, false); if (item) peek(top, item, label(bars[top])); else $("peek").hidden = true;
    });
  }
  if (film === me) { stop(); pickBar(n - 1); }
};

/* ---------- a year of news: one window for each day ---------- */
function year() {
  $("h-year").textContent = t().year(company.name);
  const all = Object.values(counts).sort((a, b) => a - b), high = Math.max(5, all[Math.floor(all.length * .97)] || 0), rows = [];
  for (let m = index.last.slice(0, 7); m >= index.first.slice(0, 7); m = iso(Date.parse(`${m}-01`) - DAY).slice(0, 7)) {
    const row = el("div"); row.setAttribute("role", "row"); row.style.display = "contents";
    const head = el("span", "", date(`${m}-01`, { month: "short" })); head.setAttribute("role", "rowheader"); row.append(head);
    for (let d = 1; d <= 31; d++) {
      const day = `${m}-${String(d).padStart(2, "0")}`, real = !isNaN(Date.parse(day)) && iso(Date.parse(day)) === day && day >= index.first && day <= index.last;
      if (!real) { row.append(el("i")); continue; }
      const n = counts[day] || 0, b = el("button", n ? `w${Math.min(5, 1 + Math.floor(5 * Math.sqrt(Math.min(1, n / high)) * .999))}` : "");
      b.type = "button"; b.tabIndex = -1; b.dataset.day = day; b.setAttribute("role", "gridcell");
      b.title = `${date(day, { weekday: "short", ...SHORT })}: ${t().count(n)}`; b.setAttribute("aria-label", b.title);
      row.append(b);
    }
    rows.push(row);
  }
  $("facade").replaceChildren(...rows);
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  $("bigdays").replaceChildren(...top.map(([day, n]) => {
    const li = el("li"), b = el("button"), says = el("span");
    b.type = "button"; b.dataset.day = day; b.append(el("b", "", date(day, SHORT)), el("small", "", t().count(n)), says);
    li.append(b); return li;
  }));
  soon($("year"), () => { const id = company.id; for (const b of $("bigdays").querySelectorAll("button")) load(file(id, b.dataset.day)).then(m => { const d = b.dataset.day, top = best((m[d] || []).map(i => stamp(d, i)), 0, 1)[0]; if (top) b.lastElementChild.textContent = top.t; }).catch(() => {}); });
  markDay();
}
function markDay() {
  const day = sel && iso(sel.at); let on;
  for (const b of $("facade").querySelectorAll("button")) { const hit = b.dataset.day === day; b.setAttribute("aria-selected", hit); b.tabIndex = -1; if (hit) on = b; }
  (on || $("facade").querySelector("button") || {}).tabIndex = 0;
}
function goDay(day) {
  const at = Date.parse(day) + DAY / 2, has = bs => bs.length && at >= bs[0].t - 3 * DAY;
  if (!bars[0]?.day || !has(bars)) range = ["1m", "6m", "12m"].find(r => has(makeBars(sessions, r, company.cal, Date.now(), company.since, late(company.id)))) || "12m";
  stop(); start(); choose({ at, from: Date.parse(day), to: Date.parse(day) + DAY - 1 });
  if (getComputedStyle($("panel")).position !== "sticky") scrollTo({ top: 0, behavior: calm.matches ? "auto" : "smooth" }); // on wide screens the news is already beside it
}
$("year").onclick = e => { const b = e.target.closest("[data-day]"); if (b) goDay(b.dataset.day); };
$("facade").onkeydown = e => {
  const by = { ArrowLeft: -DAY, ArrowRight: DAY, ArrowUp: 31 * DAY, ArrowDown: -31 * DAY }[e.key], now = e.target.dataset.day;
  if (!by || !now) return;
  e.preventDefault(); $("facade").querySelector(`[data-day="${iso(Date.parse(now) + by)}"]`)?.focus();
};

/* ---------- company facts ---------- */
let fact = "profile";
function facts() {
  $("h-about").textContent = t().about(company.name);
  const plain = /^~(FX|OANDA|FOREXCOM|TVC|CAPITALCOM|CRYPTO|BITSTAMP|BINANCE|COINBASE)/.test(company.id); // money and coins are not companies
  if (plain) fact = "gauge";
  $("tabs").replaceChildren(...Object.entries(t().tabs).filter(([k]) => !plain || k === "gauge").map(([k, name]) => { const b = el("button", "", name); b.type = "button"; b.setAttribute("aria-pressed", k === fact); b.onclick = () => { fact = k; facts(); }; return b; }));
  $("factnote").textContent = fact === "gauge" ? t().gaugenote : fact === "numbers" && $("facts").clientWidth < 500 ? t().swipe : "";
  $("meaning").replaceChildren(...(fact === "numbers" ? t().meaning : []).flatMap(([k, v]) => [el("dt", "", k), el("dd", "", v)]));
  $("facts").dataset.kind = fact;
  soon($("about"), () => tv($("facts"), { profile: "symbol-profile", numbers: "symbol-info", gauge: "technical-analysis" }[fact], { symbol: company.symbol, displayMode: "single", interval: "1D", showIntervalTabs: true }));
}
// run when the part comes near the screen, so a phone does not load what nobody sees
const waiting = new Map(), watch = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting && waiting.has(e.target)) { const f = waiting.get(e.target); waiting.delete(e.target); watch.unobserve(e.target); f(); } }, { rootMargin: "300px" });
function soon(e, f) { watch.unobserve(e); waiting.set(e, f); watch.observe(e); }

/* ---------- busiest companies ---------- */
const week = (c, n = 7) => (pulse?.n[c.id] || []).slice(-n).reduce((a, b) => a + b, 0);
const busiest = n => (pulse ? index.companies.map(c => [c, week(c)]).sort((a, b) => b[1] - a[1]).slice(0, n).filter(x => x[1]) : []);
function busy() {
  const top = busiest(matchMedia("(max-width:40rem)").matches ? 8 : 14);
  $("busy").hidden = !top.length;
  $("street").replaceChildren(...top.map(([c, n]) => {
    const li = el("li"), a = el("a", "", n.toLocaleString("en")), bar = el("i");
    a.href = `#${c.id}`; a.setAttribute("aria-label", `${c.name}, ${t().count(n)}`); a.title = c.name;
    bar.style.height = `${100 * Math.sqrt(n / top[0][1])}%`; a.append(bar, el("b", "", code(c))); li.append(a);
    return li;
  }));
}

/* ---------- open a company ---------- */
function rangeButtons() {
  const small = matchMedia("(max-width:61.99rem),(min-width:76rem)").matches;
  $("ranges").replaceChildren(...Object.keys(RANGES).map(r => {
    const b = el("button", "", t()[small ? "short" : "ranges"][r]);
    b.type = "button"; b.setAttribute("aria-label", t().ranges[r]); b.setAttribute("aria-pressed", r === range);
    if (r === "1d" && DAILY.includes(company.cal)) { b.disabled = true; b.title = t().noday; }
    b.onclick = () => { if (r !== range) { stop(); range = r; if (company.any) openAny(); else start(sel && sel.at); } };
    return b;
  }));
}
function clock() {
  const now = Date.now(), s = sessions.map(([d, o, c]) => [Date.parse(d) + o * MIN, Date.parse(d) + c * MIN]).find(x => now < x[1]);
  const when = ms => fmt(ms, { weekday: "short", ...(ms - now > 6 * DAY ? SHORT : {}), hour: "2-digit", minute: "2-digit" });
  $("clock").textContent = [s && (now >= s[0] ? t().isopen(when(s[1])) : t().shut(when(s[0]))), t().delayed].filter(Boolean).join(" ");
}
/* draw everything for the company and range; keep time ms if it is inside */
async function start(ms) {
  if (range === "1d" && DAILY.includes(company.cal)) range = "5d";
  bars = makeBars(sessions, range, company.cal, Date.now(), company.since, late(company.id));
  rangeButtons(); chart(); place(); clock();
  const ready = build(), mine = company, r = range, was = turn, first = bars[0], last = bars[bars.length - 1];
  if (ms === undefined) return;
  if (first && ms >= first.t - DAY && ms <= last.t + DAY) return pickBar(nearest(ms));
  if (!first) return choose({ at: Date.parse(index.last) + DAY / 2, from: Date.parse(index.last), to: Date.parse(index.last) + DAY - 1 });
  // first view: the busiest of the newest points, so there is news to read
  await ready; if (mine !== company || r !== range || was !== turn) return; // the reader already picked a time
  let i = bars.length - 1; for (let k = i; k >= (first.day ? bars.length - 6 : 0); k--) if (cols[k] > cols[i]) i = k;
  pickBar(i);
}
function dress() { // parts that depend on the company
  const any = !!company.any; $("v-news").classList.toggle("any", any);
  document.title = `${company.name}: ${t().tab}`;
  for (const id of ["year", "span", "topics", "lines", "cause", "play", "back", "next", "hit", "skyline"]) $(id).hidden = any;
  $("stories").hidden = !any; saveButton(); facts();
}
async function open(id, day, r) {
  stop();
  if (id?.startsWith("~") && /^~[\w.:!-]{1,30}$/.test(id)) { company = { any: true, id, symbol: id.slice(1).toUpperCase(), name: id.slice(1).split(":").pop().toUpperCase() }; if (RANGES[r]) range = r; return openAny(); }
  company = find(id) || index.companies[0];
  if (RANGES[r]) range = r;
  const mine = company; turn++; dress();
  let got;
  try { got = await Promise.all([load(`data/${company.id}.json`), load(`sessions/${company.cal}.json`)]); } catch { if (mine === company) fail(); return; }
  if (mine !== company) return;
  [counts, sessions] = got; sel = null; year();
  start(/^\d{4}-\d\d-\d\d$/.test(day) ? Date.parse(day) + DAY / 2 : 0);
}
/* any other symbol TradingView knows: price and its latest stories, no news by time */
function openAny() {
  turn++; bars = []; cols = []; counts = {}; sel = null; dress(); rangeButtons(); chart(); aim(null); peek(-1); $("more").hidden = true; $("clock").textContent = t().delayed;
  $("day").textContent = company.name; $("h-year").textContent = "";
  const box = el("div", "tall"); $("stories").replaceChildren(el("p", "note", t().anynote), box); box.style.height = "34rem";
  tv(box, "timeline", { feedMode: "symbol", symbol: company.symbol, displayMode: "regular" });
  history.replaceState(null, "", `#${company.id}//${range}`);
}

/* ---------- save and share ---------- */
function saveButton() { const on = saved.includes(company.id); $("save").setAttribute("aria-pressed", on); $("save").setAttribute("aria-label", t().save); $("save").lastElementChild.textContent = on ? t().kept : t().save; }
function flip(id) { saved = saved.includes(id) ? saved.filter(x => x !== id) : [...saved, id]; keep("saved", JSON.stringify(saved)); if (company) saveButton(); }
$("save").onclick = () => flip(company.id);
$("share").onclick = async () => {
  const data = { title: document.title, url: location.href };
  try { if (navigator.share && matchMedia("(pointer:coarse)").matches) return await navigator.share(data); await navigator.clipboard.writeText(data.url); toast(t().copied); } catch {}
};
function toast(words) { $("notice").textContent = words; $("notice").hidden = false; clearTimeout(toast.id); toast.id = setTimeout(() => { $("notice").hidden = true; }, 2200); }

/* ---------- other pages ---------- */
const made = {};
const PAGES = {
  market() {
    // a click in these boxes opens our own page for that company
    tv($("tape"), "ticker-tape", { symbols: [["FOREXCOM:SPXUSD", "S&P 500"], ["FOREXCOM:NSXUSD", "Nasdaq 100"], ["FOREXCOM:DJI", "Dow"], ["FX_IDC:USDTHB", "USD/THB"], ["OANDA:XAUUSD", lang === "th" ? "ทอง" : "Gold"], ["BITSTAMP:BTCUSD", "Bitcoin"], ["BITSTAMP:ETHUSD", "Ethereum"]].map(([proName, title]) => ({ proName, title })), showSymbolLogo: true, displayMode: "adaptive", largeChartUrl: HERE });
    tv($("heat"), "stock-heatmap", { exchanges: [], dataSource: "SPX500", grouping: "sector", blockSize: "market_cap_basic", blockColor: "change", symbolUrl: HERE, hasTopBar: false, isDataSetEnabled: false, isZoomEnabled: true, hasSymbolTooltip: true, isMonoSize: false });
    soon($("movers"), () => tv($("movers"), "hotlists", { exchange: "US", dateRange: "1D", showChart: true, showSymbolLogo: true, showFloatingTooltip: false, largeChartUrl: HERE }));
    soon($("dates"), () => tv($("dates"), "events", { countryFilter: "us,th,cn,eu,jp", importanceFilter: "1" }));
  },
  saved() {
    const list = saved.map(id => (id.startsWith("~") ? { id, symbol: id.slice(1), name: id.slice(1).split(":").pop() } : find(id))).filter(Boolean);
    $("h-saved").textContent = t().nav.saved; $("savedhow").textContent = list.length ? t().savedhow : t().empty;
    $("offer").replaceChildren(...(list.length ? [] : busiest(8).map(([c]) => { const b = el("button", "", c.name); b.type = "button"; b.onclick = () => { flip(c.id); PAGES.saved(); }; return b; })));
    $("cards").replaceChildren(...list.map(c => {
      const li = el("li"), head = el("header"), h = el("h2"), a = el("a", "", c.name), b = el("button"), box = el("div"), p = el("p", "", "…");
      a.href = `#${c.id}`; h.append(a); b.type = "button"; b.title = t().remove(c.name); b.setAttribute("aria-label", b.title); b.append($("save").firstElementChild.cloneNode(true));
      b.onclick = () => { flip(c.id); PAGES.saved(); };
      head.append(h, b); li.append(head, box, p);
      soon(li, async () => {
        tv(box, "mini-symbol-overview", { symbol: c.symbol, dateRange: "1M", autosize: true, largeChartUrl: HERE });
        if (c.id.startsWith("~")) return p.remove();
        try {
          const day = Object.keys(await load(`data/${c.id}.json`)).sort().pop(), list = day && (await load(file(c.id, day)))[day], top = list && best(list.map(i => stamp(day, i)), 0, 1)[0];
          p.replaceChildren(...(top ? [headline(top), el("small", "", `${top.s}, ${date(top.when, CLOCK)}`)] : [t().nonews]));
        } catch { p.textContent = t().nodata; }
      });
      return li;
    }));
  },
  async city() {
    try { made.scene ||= (await import("./city.js")).city; made.scene({ companies: index.companies, pulse, words: t(), lang, dark: dark(), code, groups: await load("groups.json") }); } catch (e) { console.error(e); }
  },
};
function show(view) {
  for (const v of ["news", ...VIEWS]) $(`v-${v}`).hidden = v !== view;
  document.body.dataset.view = view;
  for (const a of $("nav").children) { if (a.dataset.view === view) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }
  if (view === "news") { document.title = company ? `${company.name}: ${t().tab}` : t().tab; stars(); } else { stop(); document.title = `${t().nav[view]}: ${t().tab}`; }
  const key = lang + dark();
  if (view === "saved" || view === "city" || (view === "market" && made.market !== key)) { PAGES[view](); made[view] = key; }
}
function route() {
  let to = ""; try { to = decodeURIComponent(location.hash.slice(1)); } catch {}
  const [a, b, c] = to.split("/"), view = VIEWS.includes(a) ? a : "news", was = document.body.dataset.view;
  show(view);
  if (view === "news" && !(company && a === company.id && was !== "news" && !b)) open(a, b, c);
  if (was && was !== view) scrollTo(0, 0);
}
addEventListener("hashchange", () => { if (index) route(); });

/* ---------- search ---------- */
const flat = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function suggest() {
  if (!index) return;
  const q = flat($("q").value.trim()), grade = c => (flat(code(c)) === q ? 0 : flat(c.name).startsWith(q) ? 1 : flat(code(c)).startsWith(q) ? 2 : 3);
  let list = index.companies.filter(c => flat(`${c.name} ${code(c)}`).includes(q));
  if (q) list.sort((a, b) => grade(a) - grade(b)); else list = [...new Set([...saved.map(find).filter(Boolean), ...list])];
  list = list.slice(0, 40);
  const sign = $("q").value.trim().toUpperCase(), other = /^[A-Z0-9.:!-]{1,20}$/.test(sign) && !(list[0] && grade(list[0]) === 0);
  if (q && other) list.push({ id: `~${sign}`, name: t().any(sign), symbol: "" });
  options = list; active = q && options.length && options[0].symbol ? 0 : -1;
  $("list").replaceChildren(...(options.some(o => o.symbol) ? [] : [el("li", "", t().nomatch)]), ...options.map((c, i) => {
    const li = el("li"); li.id = `o${i}`; li.setAttribute("role", "option");
    li.append(c.name, el("small", "", code(c)));
    li.onpointerdown = e => e.preventDefault();
    li.onclick = () => take(c);
    return li;
  }));
  $("list").hidden = false; $("q").setAttribute("aria-expanded", "true"); mark();
}
function mark() {
  options.forEach((_, i) => $(`o${i}`).setAttribute("aria-selected", i === active));
  if (active >= 0) { $("q").setAttribute("aria-activedescendant", `o${active}`); $(`o${active}`).scrollIntoView({ block: "nearest" }); } else $("q").removeAttribute("aria-activedescendant");
}
function shut() { $("list").hidden = true; $("q").setAttribute("aria-expanded", "false"); $("q").removeAttribute("aria-activedescendant"); }
function take(c) { shut(); $("q").value = ""; $("q").blur(); if (location.hash.slice(1) === c.id) route(); else location.hash = c.id; }
$("q").oninput = $("q").onfocus = suggest;
$("q").onblur = shut;
$("q").onkeydown = e => {
  if (e.key === "Escape") return shut();
  if (e.key === "Enter" && !$("list").hidden && options.length) { e.preventDefault(); return take(options[Math.max(0, active)]); }
  const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!by) return;
  e.preventDefault();
  if ($("list").hidden) suggest();
  if (options.length) { active = (active + by + options.length) % options.length; mark(); }
};
addEventListener("keydown", e => { if (e.key === "/" && !/input|textarea/i.test(e.target.tagName) && !e.ctrlKey && !e.metaKey) { e.preventDefault(); $("q").focus(); } });

/* ---------- language, day and night ---------- */
function words() {
  document.documentElement.lang = lang;
  for (const e of document.querySelectorAll("[data-t]")) e.textContent = t()[e.dataset.t];
  for (const a of $("nav").children) a.lastElementChild.textContent = t().nav[a.dataset.view];
  $("nav").setAttribute("aria-label", t().menu);
  $("q").placeholder = t().search; $("q").setAttribute("aria-label", t().search); $("list").setAttribute("aria-label", t().search);
  $("lang").textContent = lang === "th" ? "EN" : "ไทย"; $("lang").lang = lang === "th" ? "en" : "th"; $("lang").setAttribute("aria-label", lang === "th" ? "English" : "ภาษาไทย");
  const look = dark() ? t().day : t().night; $("look").title = look; $("look").setAttribute("aria-label", look);
  $("ranges").setAttribute("aria-label", t().range); $("hit").setAttribute("aria-label", t().graph); $("topics").setAttribute("aria-label", t().filter);
  for (const [id, w] of [["play", t().play], ["share", t().share]]) $(id).lastElementChild.textContent = w;
  $("play").title = t().playhint;
  for (const [id, w] of [["back", t().early], ["next", t().later]]) { $(id).title = w; $(id).setAttribute("aria-label", w); }
  document.querySelector("meta[name=theme-color]").content = css("--sky1");
  $("play").setAttribute("aria-label", t().playhint); $("share").setAttribute("aria-label", t().share);
  if (index) $("updated").textContent = t().updated(date(index.updated, { dateStyle: "medium", timeStyle: "short" }));
}
function redo() { // after a change of language or look
  stop(); words(); busy();
  if (company?.any) openAny();
  else if (company && sessions.length) { dress(); year(); rangeButtons(); chart(); clock(); draw(); if (sel) choose(sel); }
  show(document.body.dataset.view);
}
$("lang").onclick = () => { lang = lang === "th" ? "en" : "th"; keep("lang", lang); redo(); };
$("look").onclick = () => { const v = dark() ? "day" : "night"; document.documentElement.dataset.theme = v; keep("theme", v); redo(); };
addEventListener("resize", () => { clearTimeout(addEventListener.id); addEventListener.id = setTimeout(() => { stars(); if (company && !company.any && bars.length) { rangeButtons(); place(); aim(undefined, false); draw(); } }, 80); });

words();
Promise.all([load("data/index.json"), load("data/pulse.json").catch(() => null)]).then(([i, p]) => {
  index = i; pulse = p; words(); busy();
  // a click in a TradingView box comes back here with its symbol
  const sign = new URLSearchParams(location.search).get("tvwidgetsymbol");
  if (sign) { const c = index.companies.find(c => c.symbol === sign) || index.companies.find(c => c.cal === "XNYS" && code(c) === sign.split(":").pop()); history.replaceState(null, "", `${location.pathname}#${c ? c.id : `~${sign}`}`); }
  route();
}).catch(() => { index = null; show("news"); fail(); });
