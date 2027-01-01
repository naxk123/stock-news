"""Merge other data folders into site/data: python3 merge.py DIR..."""
import json, pathlib, sys
import collect

for src in map(pathlib.Path, sys.argv[1:]):
    for c in collect.load_companies():
        counts = collect.DATA / f"{c['id']}.json"
        n, more = collect.read(counts), collect.read(src / f"{c['id']}.json")
        collect.write(counts, {d: max(n.get(d, 0), more.get(d, 0)) for d in n | more})
        for p in sorted((src / c["id"]).glob("*.json")):
            to = collect.DATA / c["id"] / p.name
            a, b = collect.read(to), collect.read(p)
            collect.write(to, {d: collect.pick(a.get(d, []) + b.get(d, [])) for d in a | b})
collect.write_index()
