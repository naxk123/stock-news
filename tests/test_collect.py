import datetime as dt, json, pathlib, sys, tempfile, unittest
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

    def test_pick_removes_copies(self):
        i = lambda t, s, u: {"t": t, "u": u, "s": s, "at": "0900", "n": 3}
        out = collect.pick([i("Tesla falls hard today | X", "x", "1"), i("Tesla falls hard today - Y", "y", "2"), *[i(f"Story {n} here", "z", f"z{n}") for n in range(5)]])
        self.assertEqual(len(out), 3)

    def test_save_twice_is_same(self):
        with tempfile.TemporaryDirectory() as d:
            old, collect.DATA = collect.DATA, pathlib.Path(d)
            try:
                f = {"tesla": [{"t": "Tesla stock falls today", "u": "https://a.com", "s": "a.com", "at": "0900", "n": 4}]}
                collect.save(dt.date(2026, 12, 30), f)
                one = (collect.DATA / "tesla.json").read_text()
                collect.save(dt.date(2026, 12, 30), f)
                self.assertEqual(one, (collect.DATA / "tesla.json").read_text())
                self.assertEqual(json.loads(one)["2026-12-30"]["c"], 1)
            finally:
                collect.DATA = old


if __name__ == "__main__":
    unittest.main()
