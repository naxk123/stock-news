# Stock news by time

Tap a point on a price chart and see the headlines from around that time. Ranges from 1 day to 1 year. Thai and English.

- `companies.json`: the companies. `match` finds the name in headlines; `symbol` is the TradingView symbol, `cal` its market calendar, `axis` the width in pixels of the price numbers on its chart (48 to 76, wider for longer prices).
- `collect.py`: reads GDELT's free news files and writes `site/data`. `python3 collect.py --days 2`
- `sessions.py`: writes trading days and hours to `site/sessions`, up to the end of 2027. Run it again before then.
- `site/`: the website. The TradingView box does not report clicks, so `app.js` puts a clear layer on the chart and works out the time from the position and the trading days. Try it with `python3 -m http.server -d site`
- `.github/workflows/news.yml`: collects news four times a day and publishes to GitHub Pages.

Chart: TradingView widget (keep its logo and link; non-commercial use). Headlines: GDELT Project. Font: Bai Jamjuree (OFL).
