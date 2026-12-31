"use strict";
const T = {
  en: {
    title: "Pick a day. See the news from it.", search: "Find a company", hint: "Company or symbol, such as Tesla or TSLA",
    delayed: "Prices can be delayed or from the last market close.",
    pick: "Pick a day", bars: "A taller bar means more headlines that day.",
    news: d => `News at that time: ${d}`, cause: "This is news from the same day. It may not be why the price moved.",
    none: "No news found for this day. Try a day with a taller bar.", nodata: "News did not load. Check your connection and open the page again.",
    nomatch: "Not here yet. Try one of these:", bar: n => `${n} headlines`,
    credit: "Price chart from TradingView. Headlines from the GDELT Project, linked to the site that wrote them. Days and times are UTC. Not investment advice.",
    updated: d => `News last updated ${d} UTC`,
  },
  th: {
    title: "เลือกวัน แล้วดูข่าวของวันนั้น", search: "ค้นหาบริษัท", hint: "เช่น Tesla หรือ TSLA",
    delayed: "ราคาอาจล่าช้า หรือเป็นราคาปิดล่าสุดของตลาด",
    pick: "เลือกวัน", bars: "แท่งยิ่งสูง วันนั้นยิ่งมีข่าวมาก",
    news: d => `ข่าวในช่วงนั้น: ${d}`, cause: "นี่คือข่าวในวันเดียวกัน อาจไม่ใช่สาเหตุที่ราคาขยับ",
    none: "ไม่พบข่าวในวันนี้ ลองเลือกวันที่แท่งสูงกว่า", nodata: "โหลดข่าวไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วเปิดหน้านี้ใหม่",
    nomatch: "ยังไม่มีบริษัทนี้ ลองเลือกจากรายชื่อนี้:", bar: n => `${n} ข่าว`,
    credit: "กราฟราคาจาก TradingView หัวข้อข่าวจาก GDELT Project พร้อมลิงก์ไปยังเว็บไซต์ต้นทาง วันและเวลาเป็นเวลา UTC ไม่ใช่คำแนะนำการลงทุน",
    updated: d => `อัปเดตข่าวล่าสุด ${d} UTC`,
  },
};
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let store = {}; try { store = localStorage; } catch {}
let lang = store.lang || ((navigator.language || "").startsWith("th") ? "th" : "en");
let index, company, news, day, options = [], active = -1;

const date = (d, o) => new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", { timeZone: "UTC", ...o }).format(new Date(d));
const allDays = () => { const out = []; for (let t = Date.parse(index.first); t <= Date.parse(index.last); t += 864e5) out.push(new Date(t).toISOString().slice(0, 10)); return out; };
const load = async f => { const r = await fetch(`data/${f}.json`, { cache: "no-cache" }); if (!r.ok) throw Error(r.status); return r.json(); };

function text() {
  document.documentElement.lang = lang;
  document.title = T[lang].title;
  for (const e of document.querySelectorAll("[data-t]")) e.textContent = T[lang][e.dataset.t];
  for (const b of document.querySelectorAll("[data-lang]")) b.setAttribute("aria-pressed", b.dataset.lang === lang);
  $("q").placeholder = T[lang].hint;
  if (index) $("updated").textContent = T[lang].updated(date(index.updated, { dateStyle: "medium", timeStyle: "short" }));
}

function chart() {
  const box = el("div", "tradingview-widget-container"), s = el("script");
  box.append(el("div", "tradingview-widget-container__widget"), s);
  s.src = "https://s3.tradingview.com/external-embedding/embed-widget-symbol-overview.js";
  s.async = true;
  s.textContent = JSON.stringify({
    symbols: [[company.name, `${company.symbol}|1M`]], chartOnly: false, width: "100%", height: "100%", autosize: true,
    locale: lang === "th" ? "th_TH" : "en", colorTheme: "light", showVolume: false, showMA: false, hideDateRanges: false, hideMarketStatus: false,
    hideSymbolLogo: false, scalePosition: "right", scaleMode: "Normal", fontSize: "12", noTimeScale: false, valuesTracking: "1", changeMode: "price-and-percent",
    chartType: "area", lineWidth: 2, lineType: 0, dateRanges: ["1m|1D", "3m|1D", "12m|1D", "60m|1W"],
  });
  $("chart").replaceChildren(box);
}

function days() {
  const list = allDays(), max = Math.max(1, ...list.map(d => news[d]?.c || 0));
  $("days").replaceChildren(...list.map((d, i) => {
    const b = el("button"), n = news[d]?.c || 0, bar = el("span", "bar"), foot = el("span");
    b.type = "button"; b.dataset.d = d;
    b.setAttribute("aria-label", `${date(d, { dateStyle: "long" })}, ${T[lang].bar(n)}`);
    bar.style.height = n ? `${Math.max(6, 100 * Math.sqrt(n / max))}%` : "0";
    foot.append(String(+d.slice(8)), el("span", "wd", date(d, { weekday: "short" })));
    b.append(el("span", "mo", i === 0 || d.endsWith("-01") ? date(d, { month: "short" }) : ""), bar, foot);
    b.onclick = () => choose(d);
    return b;
  }));
}

function show() {
  for (const b of $("days").children) b.setAttribute("aria-pressed", b.dataset.d === day);
  $("day").textContent = T[lang].news(date(day, { dateStyle: "long" }));
  const items = news[day]?.i || [];
  $("news").replaceChildren(...(items.length ? items.map(i => {
    const li = el("li"), a = el("a", "", i.t);
    if (/^https?:\/\//.test(i.u)) a.href = i.u;
    a.target = "_blank"; a.rel = "noopener noreferrer";
    li.append(a, el("small", "", `${i.s}, ${i.at.slice(0, 2)}:${i.at.slice(2)}`));
    return li;
  }) : [el("li", "", T[lang].none)]));
}

function choose(d) {
  day = d;
  history.replaceState(null, "", `#${company.id}/${d}`);
  show();
}

function center() {
  const b = $("days").querySelector("[aria-pressed=true]");
  if (b) $("days").scrollLeft = b.offsetLeft - $("days").offsetLeft - ($("days").clientWidth - b.offsetWidth) / 2;
}

async function open(id, wanted) {
  company = index.companies.find(c => c.id === id) || index.companies[0];
  const mine = company;
  $("name").textContent = company.name;
  $("q").value = "";
  chart();
  let data;
  try { data = await load(company.id); } catch { if (mine === company) fail(); return; }
  if (mine !== company) return;
  news = data;
  const list = allDays();
  // first view: the busiest of the last 7 days, so there is news to read
  const best = list.slice(-7).reduce((a, d) => ((news[d]?.c || 0) >= (news[a]?.c || 0) ? d : a));
  days();
  choose(list.includes(wanted) ? wanted : best);
  center();
}

function fail() {
  $("days").replaceChildren(); $("day").textContent = "";
  $("news").replaceChildren(el("li", "", T[lang].nodata));
}

/* search box */
const flat = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function suggest() {
  if (!index) return;
  const q = flat($("q").value.trim());
  let found = index.companies.filter(c => flat(`${c.name} ${c.symbol}`).includes(q));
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
function take(c) { close(); $("q").blur(); open(c.id, day); }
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
  if (company) chart();
  if (news) { const x = $("days").scrollLeft; days(); show(); $("days").scrollLeft = x; } else if (index === null) fail();
};
const fromHash = () => location.hash.slice(1).split("/");
addEventListener("hashchange", () => { const [id, d] = fromHash(); if (index) open(id, d); });

text();
load("index").then(i => { index = i; text(); return open(...fromHash()); }).catch(() => { index = null; fail(); });
