# Stock news by time

Tap a point on a price chart and see the headlines from around that time. Ranges from 1 day to 1 year. Thai and English, night and day look. It runs on free data only, and no AI is used while it runs.

What the pages do:

- News: the price chart with the headlines of the time you tap. Under the chart there is one building for each point, taller when there were more headlines. Play walks through the range. Below it: a year of news with one window for each day, the biggest news days, and facts about the company.
- City: every company as a building in 3D. Height is the number of headlines, lit windows compare it with what is usual for that company.
- Market: map of the biggest US companies, biggest movers, and dates for the economy, all from TradingView.
- Saved: companies saved in this browser.

Files:

- `companies.json`: the companies. `match` finds the name in headlines; `symbol` is the TradingView symbol, `cal` its market calendar, `axis` the width in pixels of the price numbers on its chart (48 to 76, wider for longer prices), `since` the first trading day for newly listed ones. After you add companies and push, GitHub collects their older news by itself.
- `collect.py`: reads GDELT's free news files and writes `site/data`. To get the news on your computer: `git clone -b data --depth 1 https://github.com/naxk123/stock-news site/data`. `python3 collect.py --days 2`
- `sessions.py`: writes trading days and hours to `site/sessions`, up to the end of 2027. Run it again before then.
- `site/`: the website, plain files with no build step. The TradingView box does not report clicks, so `app.js` puts a clear layer on the chart and works out the time from the position and the trading days. A gap in that layer follows the pointer, so TradingView's own price box shows there. `city.js` draws the city, `text.js` has every word in both languages, `groups.json` says which part of the city a company is in (a company that is missing there goes to the biggest part). Try it with `python3 -m http.server -d site`
- `.github/workflows/news.yml`: collects news four times a day and publishes to GitHub Pages. The news is on the `data` branch, as one commit, so the repository stays small.

Charts, prices and market boxes: TradingView widgets (keep their logo and link; non-commercial use). Headlines: GDELT Project. `site/groups.json` (CC BY-SA 4.0) is partly from the list of S&P 500 companies on Wikipedia, through [datasets/s-and-p-500-companies](https://github.com/datasets/s-and-p-500-companies). Fonts: Big Shoulders, Anuphan, Noto Sans Thai (OFL, see `site/fonts/LICENSE`).
