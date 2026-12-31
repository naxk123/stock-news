# News from any price day

Pick a company, pick a day, see that day's headlines under its price chart. Thai and English.

- `companies.json`: the companies. `match` finds the name in headlines; `symbol` is the TradingView symbol.
- `collect.py`: reads GDELT's free news files and writes `site/data`. `python3 collect.py --days 2`
- `site/`: the website. Try it with `python3 -m http.server -d site`
- `.github/workflows/news.yml`: collects news four times a day and publishes to GitHub Pages.

Chart: TradingView widget (keep its logo and link; non-commercial use). Headlines: GDELT Project. Font: Bai Jamjuree (OFL).
