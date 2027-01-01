// Every company as a building, drawn with WebGL2 and no library.
// Height: headlines in the chosen days. Lit windows: compared with the company's usual.
const $ = id => document.getElementById(id);
const SIDE = 34, TALL = 11;
// kinds of box that are not a company, kept in the place of the window seed
const LAND = -1, GROUND = -2, CAR = -3, RAY = -4;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const noise = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

const VERT = `#version 300 es
in vec3 p; in vec3 n; in vec4 box; in vec4 look;
uniform mat4 cam; uniform vec3 eye; out vec3 at; out vec3 side; out vec2 face; flat out vec4 how;
void main() {
  at = vec3(box.x + p.x * box.z, p.y * look.x, box.y + p.z * box.w);
  side = n; how = look; face = vec2(abs(n.x) > .5 ? p.z + .5 : p.x + .5, at.y);
  if (look.z < -3.5) { // the searchlight is flat and always faces the reader
    vec2 d = normalize(eye.xz - box.xy); face = vec2(p.x, 1.) * (1. + p.y * 7.); at.xz = box.xy + vec2(d.y, -d.x) * face.x * box.z * max(0., n.z);
  }
  gl_Position = cam * vec4(at, 1.);
}`;
const FRAG = `#version 300 es
precision highp float;
in vec3 at; in vec3 side; in vec2 face; flat in vec4 how;
uniform vec3 eye, wall, glass, lamp, land, street, ground, car; uniform float night, reach; out vec4 color;
float hash(vec3 q) { q = fract(q * .1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
void main() {
  float chosen = how.w, lit = max(how.y, chosen), shade = side.y > .5 ? 1.18 : .8 + .25 * abs(side.x) - .1 * side.z;
  vec3 c;
  if (how.z < -3.5) { float a = .75 * pow(max(0., 1. - at.y / how.x), 1.3) * pow(cos(3.1416 * face.x / face.y), 1.4); color = vec4(lamp * a, a); return; }
  if (how.z < -2.5) c = car;
  else if (how.z < -1.5) c = mix(street, ground, smoothstep(${SIDE / 2}., ${SIDE / 2 + 1.5}, max(abs(at.x), abs(at.z))));
  else if (how.z < 0.) c = land * (side.y > .5 ? 1. : .85);
  else if (side.y > .5) c = mix(wall * shade, lamp, chosen * .9);
  else {
    vec2 g = vec2(face.x * 4., face.y / .21), cell = floor(g), f = fract(g), w = fwidth(g);
    float on = step(hash(vec3(cell + side.xz * 9. + 20., how.z)), lit);
    vec2 a = smoothstep(vec2(.18) - w, vec2(.18) + w, f) * (1. - smoothstep(vec2(.76) - w, vec2(.76) + w, f));
    vec3 body = wall * shade * (.86 + .3 * smoothstep(0., 9., at.y)), light = lamp * (.72 + .42 * hash(vec3(cell, how.z + 5.)));
    vec3 near = mix(body, mix(glass * shade, light, on), a.x * a.y), away = mix(body, mix(glass * shade, lamp * .95, lit), .36);
    c = mix(near, away, smoothstep(.4, 1.1, max(w.x, w.y))) + lamp * night * .16 * lit * exp(-at.y * 1.5);
  }
  float fade = 1. - smoothstep(reach + 4., reach + 62., distance(at, eye));
  color = vec4(c * fade, fade);
}`;

let gl, prog, loc = {}, inst, data, boxes = [], plates = [], opt, days = 7, sort = "rank", chosen = null, over = null, running = false, touched = false;
const START = { yaw: .62, pitch: .42, far: 53, x: 0, y: .6, z: 0 }, cam = { ...START }, goal = { ...START }, tween = { p: 1 };
let lanes = [], cars = [], still = 0, stale = true;

/* ---------- layout: groups become districts with streets between them ---------- */
function split(list, x, z, w, d, out = []) {
  if (list.length === 1) { out.push({ ...list[0], x, z, w, d }); return out; }
  const all = list.reduce((a, g) => a + g.list.length, 0); let i = 0, s = 0;
  while (i < list.length - 1 && (!i || s + list[i].list.length / 2 < all / 2)) s += list[i++].list.length;
  const f = s / all, a = list.slice(0, i), b = list.slice(i);
  if (w > d) { lanes.push([x + w * f, z, d, false]); split(a, x, z, w * f, d, out); split(b, x + w * f, z, w * (1 - f), d, out); } else { lanes.push([x, z + d * f, w, true]); split(a, x, z, w, d * f, out); split(b, x, z + d * f, w, d * (1 - f), out); }
  return out;
}
const total = (c, n = 30) => (opt.pulse?.n[c.id] || []).slice(-n).reduce((a, b) => a + b, 0);
function lay() {
  const by = new Map(opt.companies.map(c => [c.id, c])), used = new Set();
  const groups = Object.entries(opt.groups).map(([key, ids]) => ({ key, list: ids.map(i => by.get(i)).filter(Boolean) })).filter(g => g.list.length);
  groups.forEach(g => g.list.forEach(c => used.add(c.id)));
  const rest = opt.companies.filter(c => !used.has(c.id)); // added later and not sorted yet
  if (rest.length && groups.length) groups[0].list.push(...rest);
  groups.sort((a, b) => b.list.length - a.list.length);
  const e = SIDE / 2; lanes = [[-e, -e, SIDE, true], [-e, e, SIDE, true], [-e, -e, SIDE, false], [e, -e, SIDE, false]];
  boxes = []; plates = [{ x: 0, z: 0, w: 400, d: 400, h: .01, seed: GROUND }];
  for (const g of split(groups, -SIDE / 2, -SIDE / 2, SIDE, SIDE)) {
    const x = g.x + .55, z = g.z + .55, w = g.w - 1.1, d = g.d - 1.1, n = g.list.length, cols = clamp(Math.round(Math.sqrt(n * w / d)), 1, n), rows = Math.ceil(n / cols);
    plates.push({ x: x + w / 2, z: z + d / 2, w: w + .3, d: d + .3, h: .05, seed: LAND, key: g.key });
    const lots = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) lots.push([x + (c + .5) * w / cols, z + (r + .5) * d / rows]);
    lots.sort((a, b) => Math.hypot(a[0] - x - w / 2, a[1] - z - d / 2) - Math.hypot(b[0] - x - w / 2, b[1] - z - d / 2));
    [...g.list].sort((a, b) => total(b) - total(a)).forEach((c, i) => boxes.push({ c, x: lots[i][0], z: lots[i][1], w: w / cols * (.62 + .18 * noise(i, 2)), d: d / rows * (.62 + .18 * noise(i, 4)), seed: 1 + i * 3.7 + n, h: 0, lit: 0 }));
  }
  cars = lanes.flatMap((lane, k) => Array.from({ length: Math.round(lane[2] / 3.4) }, (_, i) => ({ lane, at: noise(i, k) * lane[2], way: i % 2 ? 1 : -1, speed: .5 + .7 * noise(k, i) })));
}
const ratio = b => (b.n + 2) / (total(b.c) * (days === 30 ? 7 : days) / 30 + 2); // the 2 calms companies with almost no news
function measure() {
  for (const b of boxes) { b.n = total(b.c, days === 30 ? 7 : days); b.usual = ratio(b); b.n = total(b.c, days); }
  const max = Math.max(4, ...boxes.map(b => b.n));
  for (const b of boxes) { b.h0 = b.h; b.l0 = b.lit; b.h1 = b.n ? .35 + TALL * Math.sqrt(b.n / max) : .14; b.l1 = b.n ? clamp(.42 * b.usual - .1, .06, .96) : 0; }
  tops = boxes.filter(b => b.n).sort((a, b) => b.n - a.n).slice(0, 24);
  tween.from = performance.now(); tween.p = calm.matches ? 1 : 0; if (tween.p) { settle(1); stale = true; }
}
function settle(p) { const e = 1 - (1 - p) ** 3; for (const b of boxes) { b.h = b.h0 + (b.h1 - b.h0) * e; b.lit = b.l0 + (b.l1 - b.l0) * e; } }

/* ---------- small matrix kit ---------- */
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
function view(aspect) {
  // tall screens: a little further back, steeper, and the city sits under the words
  const tall = aspect < 1, lift = clamp(.3 - .59 * (aspect - .65), .06, .3), f = 1 / Math.tan(.33), n = 1, r = 260, far = cam.far * (tall ? Math.sqrt(1.5 / aspect) : 1), tip = Math.min(1.4, cam.pitch + (tall ? .14 : 0)), cy = Math.cos(tip), sy = Math.sin(tip), eye = [cam.x + Math.sin(cam.yaw) * cy * far, cam.y + sy * far, cam.z + Math.cos(cam.yaw) * cy * far];
  const z = [Math.sin(cam.yaw) * cy, sy, Math.cos(cam.yaw) * cy], x = [Math.cos(cam.yaw), 0, -Math.sin(cam.yaw)], y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const dot = a => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
  const look = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, dot(x), dot(y), dot(z), 1], lens = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, lift, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0];
  return { m: mul(lens, look), eye, x, y, z, f, aspect, lift, far };
}
let now;
const onScreen = (x, y, z, W, H) => { const m = now.m, w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * .5 + .5) * W, (.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * .5) * H, w]; };
function pick(px, py, limit = 1e9) { // nearest building under a point; with a limit, only what stands in front of it
  const c = $("town"), a = (px / c.clientWidth * 2 - 1) * now.aspect / now.f, b = (1 - py / c.clientHeight * 2 + now.lift) / now.f, dir = [0, 1, 2].map(i => now.x[i] * a + now.y[i] * b - now.z[i]);
  let best = null, near = limit;
  for (const o of boxes) {
    let t0 = 0, t1 = 1e9;
    for (const [e, d, lo, hi] of [[now.eye[0], dir[0], o.x - o.w / 2, o.x + o.w / 2], [now.eye[1], dir[1], 0, o.h], [now.eye[2], dir[2], o.z - o.d / 2, o.z + o.d / 2]]) { const u = (lo - e) / d, v = (hi - e) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); }
    if (t0 <= t1 && t0 < near) { near = t0; best = o; }
  }
  return best;
}

/* ---------- drawing ---------- */
const rgb = name => { const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); return [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16) / 255); };
function setup() {
  gl = $("town").getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) return false;
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)); return s; };
  prog = gl.createProgram(); gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  for (const u of ["cam", "eye", "wall", "glass", "lamp", "land", "street", "ground", "car", "night", "reach"]) loc[u] = gl.getUniformLocation(prog, u);
  // four walls and a roof
  const cube = [], quad = (a, b, c, d, n) => { for (const p of [a, b, c, a, c, d]) cube.push(...p, ...n); }, h = .5;
  quad([-h, 0, h], [h, 0, h], [h, 1, h], [-h, 1, h], [0, 0, 1]); quad([h, 0, -h], [-h, 0, -h], [-h, 1, -h], [h, 1, -h], [0, 0, -1]);
  quad([h, 0, h], [h, 0, -h], [h, 1, -h], [h, 1, h], [1, 0, 0]); quad([-h, 0, -h], [-h, 0, h], [-h, 1, h], [-h, 1, -h], [-1, 0, 0]); quad([-h, 1, h], [h, 1, h], [h, 1, -h], [-h, 1, -h], [0, 1, 0]);
  const link = (name, size, stride, at, per) => { const i = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, at); gl.vertexAttribDivisor(i, per); };
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cube), gl.STATIC_DRAW); link("p", 3, 24, 0, 0); link("n", 3, 24, 12, 0);
  inst = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, inst); link("box", 4, 32, 0, 1); link("look", 4, 32, 16, 1);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return true;
}
function paint() {
  const d = opt.dark, tint = { lamp: rgb("--lamp"), ground: rgb("--ground"), ...(d ? { wall: [.085, .145, .31], glass: [.15, .235, .45], land: [.05, .095, .215], street: [.105, .2, .42], car: [.86, .93, 1] } : { wall: [.86, .91, .965], glass: [.55, .66, .8], land: [.77, .85, .93], street: [1, 1, 1], car: [.25, .38, .6] }) };
  for (const k in tint) gl.uniform3fv(loc[k], tint[k]);
  gl.uniform1f(loc.night, d ? 1 : 0);
}
/* one row for each box: place, size, height, lit part, seed, chosen */
function rows() {
  const row = (b, h = b.h, k = 1) => [b.x, b.z, b.w * k, b.d * k, h, b.lit || 0, b.seed, b === chosen || b === over ? 1 : 0];
  const all = [...plates.map(p => row(p)), ...boxes.flatMap(b => (b.h > 2.4 ? [row(b, b.h * .84), row(b, b.h, .62)] : [row(b)]))].flat(); // tall ones get a narrower top
  still = all.length; data = new Float32Array(still + 8 * (cars.length + 1)); data.set(all); stale = false;
}
const away = () => $("v-city").hidden || document.hidden || $("town").getBoundingClientRect().bottom < 0; // nobody sees it: save the battery
function frame(time) {
  const c = $("town"); if (away()) { running = false; return; }
  const W = c.clientWidth, H = c.clientHeight, r = Math.min(devicePixelRatio || 1, 2), step = Math.min(.05, (time - (frame.last || time)) / 1000); frame.last = time;
  if (c.width !== Math.round(W * r) || c.height !== Math.round(H * r)) { c.width = Math.round(W * r); c.height = Math.round(H * r); }
  if (!touched && !calm.matches) goal.yaw += step * .05;
  const pull = calm.matches ? 1 : 1 - Math.exp(-step * 5); for (const k in cam) cam[k] += (goal[k] - cam[k]) * pull;
  if (tween.p < 1) { tween.p = Math.min(1, (time - tween.from) / 1100); settle(tween.p); stale = true; }
  now = view(W / H);
  if (stale) rows();
  let n = still;
  for (const k of cars) {
    const [x, z, long, flat] = k.lane; if (!calm.matches) k.at = (k.at + k.way * k.speed * step + long) % long;
    data.set(flat ? [x + k.at, z + k.way * .17, .3, .1, .1, 0, CAR, 0] : [x + k.way * .17, z + k.at, .1, .3, .1, 0, CAR, 0], n); n += 8;
  }
  if (chosen) { data.set([chosen.x, chosen.z, chosen.w * .5, chosen.d * .5, 34, 0, RAY, 0], n); n += 8; }
  gl.viewport(0, 0, c.width, c.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); gl.uniformMatrix4fv(loc.cam, false, now.m); gl.uniform3fv(loc.eye, now.eye); gl.uniform1f(loc.reach, now.far);
  gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, n / 8);
  names(W, H);
  requestAnimationFrame(frame);
}
/* names on the tallest buildings and on the districts; a name that would touch another one fades out */
let tops = [], tick = 0;
function names(W, H) {
  const taken = [], list = [over, chosen, ...tops.slice(0, W < 600 ? 14 : 24)].filter((b, i, a) => b && a.indexOf(b) === i);
  const order = [], put = (o, text, cls, x, y, z) => {
    const [sx, sy, w] = onScreen(x, y, z, W, H), big = cls !== "zone", wide = text.length * (big ? 9 : 7.5) + 14, box = [sx - wide / 2, sy - 26, sx + wide / 2, sy];
    order.push([o, sx, sy, w]);
    const on = !o.behind && w > 1 && sx > wide / 2 && sx < W - wide / 2 && sy > 26 && sy < H - 6 && !taken.some(t => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1]);
    if (on) taken.push(box); else if (!o.tag) return;
    const e = o.tag ||= $("names").appendChild(el("span"));
    if (e.textContent !== text) e.textContent = text; if (e.className !== cls) e.className = cls;
    e.style.opacity = on ? 1 : 0; e.style.transform = `translate(-50%,-100%) translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`;
  };
  for (const b of list) put(b, b === over || b === chosen ? b.c.name : opt.code(b.c), b === over || b === chosen ? "on" : "", b.x, b.h + .15, b.z);
  const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), across = Math.abs(s) > Math.abs(c);
  for (const p of plates) if (p.key) put(p, opt.words.groups[p.key], "zone", p.x + (across ? Math.sign(s) * p.w / 2 : 0), 0, p.z + (across ? 0 : Math.sign(c) * p.d / 2));
  for (const b of boxes) if (b.tag && !list.includes(b)) { b.tag.remove(); b.tag = null; }
  // one name each frame: does a building stand in front of it?
  const [o, sx, sy, w] = order[tick++ % order.length]; o.behind = !!pick(sx, sy - 8, w - 1.5);
}

/* ---------- words beside the picture ---------- */
const light = b => { if (b !== over) { over = b; stale = true; } };
const usual = b => { const w = opt.words, x = b.usual; return x >= 1.5 ? w.usual(x.toLocaleString("en", { maximumFractionDigits: 1 })) : x > .67 ? w.normal : w.quiet; };
function choose(b) {
  const was = chosen; chosen = b; stale = true; const card = $("card"); card.hidden = !b;
  if (!b) { if (was) for (const k of ["x", "y", "z", "far"]) goal[k] = START[k]; return; }
  if (b !== was) { touched = true; goal.x = b.x; goal.y = Math.min(4, b.h / 2) - (now?.aspect < 1 ? 4.5 : 0); goal.z = b.z; goal.far = Math.min(goal.far, 30); }
  const w = opt.words, go = el("a", "wide", w.go), shut = el("button", "", "×"); go.href = `#${b.c.id}`; shut.type = "button"; shut.setAttribute("aria-label", w.close); shut.onclick = () => choose(null);
  card.replaceChildren(shut, el("h2", "", b.c.name), el("p", "", `${w.count(b.n)}. ${usual(b)}${opt.lang === "en" ? "." : ""}`), go);
}
function rank() {
  const w = opt.words, group = (box, all, on, set) => $(box).replaceChildren(...all.map(([k, text]) => { const b = el("button", "", text); b.type = "button"; b.setAttribute("aria-pressed", k === on); b.onclick = () => set(k); return b; }));
  group("period", [[1, w.period[1]], [7, w.period[7]], [30, w.period[30]]], days, k => { days = k; measure(); rank(); if (chosen) choose(chosen); });
  group("sort", [["rank", w.rank], ["hot", w.hot]], sort, k => { sort = k; rank(); });
  const list = boxes.filter(b => b.n >= (sort === "hot" ? 3 : 1)).sort((a, b) => (sort === "hot" ? b.usual - a.usual : b.n - a.n)).slice(0, 30);
  $("ranking").replaceChildren(...list.map(b => {
    const li = el("li"), a = el("a"); a.href = `#${b.c.id}`; a.append(el("b", "", b.c.name), el("small", "", sort === "hot" ? usual(b) : w.count(b.n)));
    a.onpointerenter = a.onfocus = () => light(b); a.onpointerleave = a.onblur = () => light(null);
    li.append(a); return li;
  }));
}

/* ---------- hands ---------- */
function hands() {
  const c = $("town"), down = new Map(); let moved = 0, gap = 0;
  const spot = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  c.onpointerdown = e => { down.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; gap = 0; c.setPointerCapture(e.pointerId); };
  c.onpointermove = e => {
    const was = down.get(e.pointerId);
    if (!was) { if (e.pointerType === "mouse") { light(pick(...spot(e))); c.style.cursor = over ? "pointer" : "grab"; } return; }
    const dx = e.clientX - was[0], dy = e.clientY - was[1]; moved += Math.abs(dx) + Math.abs(dy); down.set(e.pointerId, [e.clientX, e.clientY]);
    if (down.size === 2) { const [a, b] = [...down.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) goal.far = clamp(goal.far * gap / g, 14, 62); gap = g; touched = true; return; }
    if (moved > 6) { touched = true; goal.yaw -= dx * .006; goal.pitch = clamp(goal.pitch + dy * .004, .1, 1.25); }
  };
  const up = e => { if (down.delete(e.pointerId) && moved <= 6 && e.type === "pointerup") choose(pick(...spot(e))); gap = 0; };
  c.onpointerup = up; c.onpointercancel = up; c.onpointerleave = () => light(null);
  c.onwheel = e => { e.preventDefault(); touched = true; goal.far = clamp(goal.far * Math.exp(e.deltaY * .0012), 14, 62); };
  document.addEventListener("visibilitychange", wake); addEventListener("scroll", wake, { passive: true });
  c.addEventListener("webglcontextlost", e => e.preventDefault()); c.addEventListener("webglcontextrestored", () => { setup(); paint(); });
}
function wake() { if (gl && !running && !away()) { running = true; frame.last = 0; requestAnimationFrame(frame); } }

export function city(options) {
  const first = !opt; opt = options;
  $("town").setAttribute("aria-label", opt.words.turn);
  if (first) { lay(); if (setup()) hands(); else { $("town").hidden = true; $("names").append(el("span", "on", opt.words.nogl)); } measure(); }
  if (gl) paint();
  rank(); if (chosen) choose(chosen);
  wake();
}
