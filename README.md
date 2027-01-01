# Stock news by time

Tap a point on a price chart and see the headlines from around that time. Ranges from 1 day to 1 year. Thai and English.

- `companies.json`: the companies. `match` finds the name in headlines; `symbol` is the TradingView symbol, `cal` its market calendar, `axis` the width in pixels of the price numbers on its chart (48 to 76, wider for longer prices), `since` the first trading day for newly listed ones. After you add companies and push, GitHub collects their older news by itself.
- `collect.py`: reads GDELT's free news files and writes `site/data`. To get the news on your computer: `git clone -b data --depth 1 https://github.com/naxk123/stock-news site/data`. `python3 collect.py --days 2`
- `sessions.py`: writes trading days and hours to `site/sessions`, up to the end of 2027. Run it again before then.
- `site/`: the website. The TradingView box does not report clicks, so `app.js` puts a clear layer on the chart and works out the time from the position and the trading days. Try it with `python3 -m http.server -d site`
- `.github/workflows/news.yml`: collects news four times a day and publishes to GitHub Pages. The news is on the `data` branch, as one commit, so the repository stays small.

Chart: TradingView widget (keep its logo and link; non-commercial use). Headlines: GDELT Project. Font: Bai Jamjuree (OFL).
