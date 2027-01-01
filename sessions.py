"""Write trading days and hours to site/sessions, so a click on the chart can be turned into a time.

Needs: pip install exchange_calendars. Run again before the last year here ends.
Each row: [day, opens, closes], in minutes from 00:00 UTC of that day.
"""
import json, pathlib
import pandas as pd
import exchange_calendars as xc

FROM, TO = "2025-11-01", "2027-12-31"
CALENDARS = {"XNYS": None, "XETR": ("07:30", "22:00", "Europe/Berlin"), "XBOM": None, "XSHG": None, "BVMF": None, "XASX": None}
OUT = pathlib.Path(__file__).parent / "site" / "sessions"
OUT.mkdir(parents=True, exist_ok=True)
for name, hours in CALENDARS.items():
    cal = xc.get_calendar(name, start=FROM, end=TO)
    rows = []
    usual = cal.schedule["close"].dt.tz_convert(cal.tz).dt.strftime("%H:%M").mode()[0]
    for day, r in cal.schedule.iterrows():
        o, c = r["open"], r["close"]
        if hours:  # the charted exchange (gettex) is open longer than Xetra
            o = pd.Timestamp(f"{day.date()} {hours[0]}", tz=hours[2])
            if c.tz_convert(cal.tz).strftime("%H:%M") == usual:
                c = pd.Timestamp(f"{day.date()} {hours[1]}", tz=hours[2])
        base = pd.Timestamp(day.date(), tz="UTC")
        rows.append([str(day.date()), int((o - base).total_seconds() // 60), int((c - base).total_seconds() // 60)])
    (OUT / f"{name}.json").write_text(json.dumps(rows, separators=(",", ":")))
    print(name, len(rows), rows[-1])
