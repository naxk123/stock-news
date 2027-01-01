"""Collect company headlines from GDELT's free 15-minute files into site/data.

site/data/<id>.json          {day: number of headlines}
site/data/<id>/<month>.json  {day: [headlines]}
site/data/pulse.json         number of headlines of every company on the last 30 days

Usage: python collect.py [--days N] [--until YYYY-MM-DD] [--every MINUTES]
A day already saved is kept and merged, so running again is safe.
"""
import argparse, collections, concurrent.futures as cf, datetime as dt, html, io, json, pathlib, re, sys, time
import urllib.error, urllib.request, zipfile

ROOT = pathlib.Path(__file__).parent
DATA = ROOT / "site" / "data"
BASE = "https://storage.googleapis.com/data.gdeltproject.org/gdeltv2/"
KEEP_DAYS, PER_DAY, PER_SITE = 400, 20, 3
TITLE = re.compile(r"<PAGE_TITLE>(.*?)</PAGE_TITLE>")
MONEY = re.compile(r"\b(shares?|stocks?|aktie\w*|acciones|a[cç][oõ]es|earnings|profits?|revenue|sales|investors?|nasdaq|market cap|dividend|"
                   r"forecast|guidance|analysts?|upgrade[sd]?|downgrade[sd]?|price target|merger|acqui\w+|deal|stake|lawsuit|sues?|sued|fined?|antitrust|probe|"
                   r"recall\w*|tariffs?|layoffs?|cuts?|billion|bn|ceo|chips?|plant|factory|strike|ipo|bid)\b", re.I)
NOISE = re.compile(r"\b(best deals?|deals? (on|under|of)|discount|coupon|cupom|gift cards?|% off|how to (watch|use|get)|review|hands[- ]on|wallpaper|"
                   r"horoscope|stocking stuffers?|gifts? for|job at|recipe|giveaway|promo\w*|buoni|earbuds?|headphones|\$\d+ off|days sale|end sale|class action|deadline|"
                   r"law (firm|offices?)|llp|lead plaintiff|levi & korsinsky|counsel|(investors?|shareholders?) of lead|investors? (alert|notice)|securities (lawsuit|fraud)|shareholder alert|black friday|for sale|tv shows?|movies? to|crash(es)? (on|into)|obituar\w+|near me|"
                   r"(purchases?|purchased|sells?|sold|buys?|acquires?|trims?|boosts?|position|stake|holdings?).{0,40}\b(shares of|position in|holdings in|stake in))\b", re.I)


def load_companies():
    out = []
    for c in json.loads((ROOT / "companies.json").read_text("utf8")):
        p = c["match"]
        # all-lowercase patterns ignore case; patterns with capitals are exact
        c["re"] = re.compile(r"(?<![\w-])(?:%s)(?![\w])" % p, re.I if p == p.lower() else 0)
        out.append(c)
    return out


def first_words(pattern):
    """First word of each choice in a pattern, or None when one is not a plain word."""
    parts, depth, start, square = [], 0, 0, False
    for i, ch in enumerate(pattern):
        if pattern[i - 1:i] == "\\":
            continue
        square = ch == "[" or (square and ch != "]")
        depth += 0 if square else (ch == "(") - (ch == ")")
        if ch == "|" and not depth and not square:
            parts.append(pattern[start:i])
            start = i + 1
    words = set()
    for p in parts + [pattern[start:]]:
        m = re.match(r"(?:\(\?<!.*?\))*([A-Za-z0-9]+)(?=$|[ '&/-](?![?*])|\(\?[=!]|\[['’])", p)
        if not m:
            return None
        words.add(m[1].lower())
    return words


class Finder:
    """Finds companies in a title. Looks only at those whose first word is there, so hundreds are fast."""

    def __init__(self, companies):
        self.order = {c["id"]: n for n, c in enumerate(companies)}
        self.by_word, self.always = collections.defaultdict(list), []
        for c in companies:
            words = first_words(c["match"])
            if words is None:
                self.always.append(c)
            for w in words or ():
                self.by_word[w].append(c)

    def find(self, title):
        near = {c["id"]: c for w in set(re.findall(r"[a-z0-9]+", title.lower())) for c in self.by_word.get(w, ())}
        near.update((c["id"], c) for c in self.always)
        return sorted((c for c in near.values() if c["re"].search(title)), key=lambda c: self.order[c["id"]])


def score(title, themes, strict):
    """0 = drop. Higher = more likely to be about the company as a business."""
    if NOISE.search(title):
        return 0
    s = 1 + 2 * bool(MONEY.search(title)) + ("ECON_STOCKMARKET" in themes)
    return s if s >= (3 if strict else 2) else 0


def clean(raw):
    title = re.sub(r"\s+", " ", html.unescape(html.unescape(raw))).strip()
    try:  # some sites arrive double-encoded, such as "BÃ¶rse"
        return title.encode("latin-1").decode("utf8")
    except UnicodeError:
        return title


def parse(text, companies):
    """Yield (company id, item) for each matching article row."""
    finder = Finder(companies)
    for line in text.splitlines():
        m = TITLE.search(line)
        if not m:
            continue
        title = clean(m[1])
        hits = finder.find(title)
        if not hits or len(title) < 15:
            continue
        f = line.split("\t")
        if len(f) < 8 or not f[4].startswith(("http://", "https://")):
            continue
        for c in hits[:3]:
            s = score(title, f[7], c.get("strict"))
            if s:
                # a headline that names the company early is more likely about it
                n = s * 100 - min(c["re"].search(title).start(), 99)
                yield c["id"], {"t": title[:220], "u": f[4], "s": f[3], "at": f[1][8:12], "n": n}


def key(title):
    return re.sub(r"\W+", "", re.split(r" [|–—-] ", title)[0].lower())[:60]


def stories(items):
    """How many different headlines there are."""
    return len({key(i["t"]) for i in items})


def pick(items):
    """Best items for one day: one per story, at most PER_SITE per site."""
    seen, sites, out = set(), collections.Counter(), []
    for i in sorted(items, key=lambda i: (-i["n"], i["at"], i["u"])):
        k = key(i["t"])
        if k in seen or i["u"] in seen or sites[i["s"]] >= PER_SITE:
            continue
        seen |= {k, i["u"]}
        sites[i["s"]] += 1
        out.append(i)
        if len(out) == PER_DAY:
            break
    return out


def fetch(name):
    for attempt in range(3):
        try:
            with urllib.request.urlopen(BASE + name, timeout=60) as r:
                z = zipfile.ZipFile(io.BytesIO(r.read()))
                return z.read(z.namelist()[0]).decode("utf8", "replace")
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return ""
        except Exception:
            pass
        time.sleep(2 * (attempt + 1))
    return None


def work(name, ids):
    text = fetch(name)
    return None if text is None else list(parse(text, [c for c in load_companies() if c["id"] in ids]))


def collect_day(day, every, pool, ids):
    now = dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)
    start = dt.datetime.combine(day, dt.time())
    slots = [start + dt.timedelta(minutes=m) for m in range(0, 1440, every)]
    names = [f"{s:%Y%m%d%H%M%S}{k}.gkg.csv.zip" for s in slots if s < now for k in ("", ".translation")]
    found, failed = collections.defaultdict(list), 0
    for r in pool.map(work, names, [ids] * len(names)):
        if r is None:
            failed += 1
            continue
        for cid, item in r:
            found[cid].append(item)
    return found, failed, len(names)


def read(path):
    return json.loads(path.read_text("utf8")) if path.exists() else {}


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True), "utf8")


def save(day, found):
    day, oldest = day.isoformat(), (day - dt.timedelta(days=KEEP_DAYS)).isoformat()
    for c in load_companies():
        new = found.get(c["id"], [])
        counts, month = DATA / f"{c['id']}.json", DATA / c["id"] / f"{day[:7]}.json"
        if new:
            d = read(month)
            d[day] = pick(new + d.get(day, []))
            write(month, d)
        n = read(counts)
        if new:
            n[day] = max(n.get(day, 0), stories(new))
        write(counts, {k: v for k, v in n.items() if k >= oldest})


def write_index():
    """Also deletes months older than KEEP_DAYS."""
    companies = load_companies()
    days = sorted({k for c in companies for k in read(DATA / f"{c['id']}.json")})
    for p in DATA.glob("*/*.json"):
        if days and p.stem < (dt.date.fromisoformat(days[-1]) - dt.timedelta(days=KEEP_DAYS)).isoformat()[:7]:
            p.unlink()
    last = [(dt.date.fromisoformat(days[-1]) - dt.timedelta(days=n)).isoformat() for n in range(29, -1, -1)] if days else []
    counts = {c["id"]: read(DATA / f"{c['id']}.json") for c in companies}
    write(DATA / "pulse.json", {"last": days[-1] if days else None, "n": {i: [n.get(d, 0) for d in last] for i, n in counts.items() if any(d in n for d in last)}})
    keep = ("id", "name", "symbol", "country", "axis", "cal", "since")
    write(DATA / "index.json", {
        "updated": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "first": days[0] if days else None, "last": days[-1] if days else None,
        "companies": [{k: c[k] for k in keep if k in c} for c in companies]})


def without_old_news(before):
    """Companies with almost no headlines from before that day: added lately, or with a mended `match`."""
    return {c["id"] for c in load_companies() if sum(d < before for d in read(DATA / f"{c['id']}.json")) < 10}


def merge(folders):
    for src in map(pathlib.Path, folders):
        for c in load_companies():
            counts = DATA / f"{c['id']}.json"
            n, more = read(counts), read(src / f"{c['id']}.json")
            write(counts, {d: max(n.get(d, 0), more.get(d, 0)) for d in n | more})
            for p in sorted((src / c["id"]).glob("*.json")):
                a, b = read(DATA / c["id"] / p.name), read(p)
                write(DATA / c["id"] / p.name, {d: pick(a.get(d, []) + b.get(d, [])) for d in a | b})


def main():
    global DATA
    a = argparse.ArgumentParser()
    a.add_argument("--days", type=int, default=2)
    a.add_argument("--until", type=dt.date.fromisoformat, default=dt.datetime.now(dt.timezone.utc).date())
    a.add_argument("--every", type=int, default=15)
    a.add_argument("--jobs", type=int, default=6)
    a.add_argument("--new", metavar="DIR", help="only companies without old news; write to DIR")
    a.add_argument("--merge", nargs="+", metavar="DIR", help="only add these folders to site/data")
    o = a.parse_args()
    if o.merge:
        merge(o.merge)
        return write_index()
    ids = {c["id"] for c in load_companies()}
    if o.new:
        ids = without_old_news((dt.date.today() - dt.timedelta(days=60)).isoformat())
        DATA = pathlib.Path(o.new)
        print(len(ids), "companies", flush=True)
    bad = 0
    with cf.ProcessPoolExecutor(o.jobs) as pool:
        for n in range(o.days - 1, -1, -1):
            day = o.until - dt.timedelta(days=n)
            t = time.time()
            found, failed, total = collect_day(day, o.every, pool, ids)
            print(day, f"files {total - failed}/{total}, matches {sum(map(len, found.values()))}, {time.time() - t:.0f}s", flush=True)
            if failed > total / 2:
                bad += 1
                continue
            save(day, found)
    if not o.new:
        write_index()
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
