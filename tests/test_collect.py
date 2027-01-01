import datetime as dt, json, pathlib, re, sys, tempfile, unittest
sys.path.insert(0, str(pathlib.Path(__file__).parents[1]))
import collect


def row(title, url="https://a.com/1", themes="ECON_STOCKMARKET", site="a.com"):
    f = [""] * 27
    f[1], f[3], f[4], f[7], f[26] = "20261230091500", site, url, themes, f"<PAGE_TITLE>{title}</PAGE_TITLE>"
    return "\t".join(f)


def ids(*rows):
    return [(c, i["t"]) for c, i in collect.parse("\n".join(rows), collect.load_companies())]


class T(unittest.TestCase):
    def test_match_and_decode(self):
        self.assertEqual(ids(row("Nestl&#xE9; shares fall after sales miss")), [("nestle", "Nestlé shares fall after sales miss")])

    def test_word_edges_and_case(self):
        self.assertEqual(ids(row("Apples and pears market prices rise"), row("The grab for land shares"), row("Sapphire stock rises today")), [])

    def test_ads_and_shopping_dropped(self):
        self.assertEqual(ids(row("Best earbud deal: Save on earbuds at Amazon"), row("INTC DEADLINE: firm reminds Intel investors of stock lawsuit")), [])

    def test_strict_needs_business_words(self):
        self.assertEqual(ids(row("Amazon river level is low this year", themes="")), [])

    def test_bad_link_dropped(self):
        self.assertEqual(ids(row("Tesla stock falls 5% in one day", url="javascript:alert(1)")), [])

    def test_broken_row_ignored(self):
        self.assertEqual(ids("<PAGE_TITLE>Tesla stock falls 5% today</PAGE_TITLE>"), [])

    def test_double_encoded_title_fixed(self):
        self.assertEqual(ids(row("Tesla Aktie an der BÃ¶rse stark"))[0][1], "Tesla Aktie an der Börse stark")

    def test_person_named_ford_dropped(self):
        self.assertEqual(ids(row("Doug Ford's promise on the budget deal")), [])

    def test_every_company_matches_a_plain_headline(self):
        for n, want in {"Reliance Industries": "reliance", "Shopee": "sea", "Tata Consultancy": "tcs", "General Motors": "gm", "Volkswagen": "volkswagen", "Grab Holdings": "grab"}.items():
            self.assertEqual(ids(row(f"{n} shares rise 3% after earnings"))[0][0], want)

    def test_fast_finder_same_as_checking_all(self):
        cs = collect.load_companies()
        names = [c["name"] for c in cs] + ["Nestlé", "McDonald’s", "Levi's", "AT&T", "3M", "Moody's", "Jack Daniel's", "Dr. Reddy", "O’Reilly Automotive", "Lowe's"]
        titles = [f % n for n in names for f in ("%s shares jump 5%%", "Why %s stock fell", "%s's CEO speaks", "Deal for %s, sources say")]
        fast = collect.Finder(cs)
        for t in titles:
            self.assertEqual([c["id"] for c in fast.find(t)], [c["id"] for c in cs if c["re"].search(t)], t)

    def test_every_company_is_found_by_its_name(self):
        cs = collect.load_companies()
        lost = []
        for c in cs:
            n = c["name"].split(" (")[0]
            if not any(c["re"].search(f"{x}{e}") for x in (n, *re.findall(r"\((.*?)\)", c["name"])) for e in (" shares jump", " stock falls", " Inc", " Corp", "")):
                lost.append((c["id"], c["match"]))
        self.assertEqual(lost, [])
        self.assertEqual(len({c["id"] for c in cs}), len(cs))

    def test_pick_removes_copies(self):
        i = lambda t, s, u: {"t": t, "u": u, "s": s, "at": "0900", "n": 3}
        out = collect.pick([i("Tesla falls hard today | X", "x", "1"), i("Tesla falls hard today - Y", "y", "2"), *[i(f"Story {n} here", "z", f"z{n}") for n in range(5)]])
        self.assertEqual(len(out), 1 + collect.PER_SITE)

    def test_save_twice_is_same_and_keeps_old_items(self):
        with tempfile.TemporaryDirectory() as d:
            old, collect.DATA = collect.DATA, pathlib.Path(d)
            try:
                item = lambda t: {"t": t, "u": "https://a.com/" + t, "s": "a.com", "at": "0900", "n": 400}
                day = dt.date(2026, 12, 30)
                collect.save(day, {"tesla": [item("Tesla stock falls today"), item("Tesla opens plant")]})
                files = lambda: {str(p): p.read_text() for p in collect.DATA.rglob("*.json")}
                one = files()
                collect.save(day, {"tesla": [item("Tesla stock falls today"), item("Tesla opens plant")]})
                self.assertEqual(one, files())
                collect.save(day, {"tesla": [item("Tesla hires")]})
                self.assertEqual(len(json.loads((collect.DATA / "tesla" / "2026-12.json").read_text())["2026-12-30"]), 3)
                self.assertEqual(json.loads((collect.DATA / "tesla.json").read_text()), {"2026-12-30": 2})
            finally:
                collect.DATA = old

    def test_pulse_has_the_last_30_days(self):
        with tempfile.TemporaryDirectory() as d:
            old, collect.DATA = collect.DATA, pathlib.Path(d)
            try:
                for day, n in [(dt.date(2026, 12, 30), 2), (dt.date(2026, 12, 28), 1), (dt.date(2026, 11, 1), 1)]:
                    collect.save(day, {"tesla": [{"t": f"Tesla story {i} of {day}", "u": f"https://a.com/{i}", "s": "a.com", "at": "0900", "n": 400} for i in range(n)]})
                collect.write_index()
                pulse = json.loads((collect.DATA / "pulse.json").read_text())
                self.assertEqual((pulse["last"], list(pulse["n"])), ("2026-12-30", ["tesla"]))
                self.assertEqual(pulse["n"]["tesla"], [0] * 27 + [1, 0, 2])
            finally:
                collect.DATA = old

    def test_company_ids_are_not_parts_of_the_page(self):
        # the address ends in #id, so the browser would jump to a part with the same id
        parts = set(re.findall(r'id="([^"]+)"', (pathlib.Path(collect.__file__).parent / "site/index.html").read_text()))
        self.assertEqual(parts & {c["id"] for c in collect.load_companies()} | parts & {"city", "market", "saved"}, set())


if __name__ == "__main__":
    unittest.main()
