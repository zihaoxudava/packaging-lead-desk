"""Produce small, attributed AU/AE business indexes from Overture's public places release."""
import argparse
from collections import Counter
import json
from pathlib import Path
import re
import tempfile
from urllib.request import urlopen
from urllib.parse import urlsplit

import duckdb

STAC = "https://stac.overturemaps.org/catalog.json"
DB = "https://stac.overturemaps.org/latest.ddb"
REGIONS = {
    "AU": {
        "Sydney": (-34.01, 150.94, -33.70, 151.32),
        "Melbourne": (-38.08, 144.78, -37.69, 145.24),
        "Brisbane": (-27.67, 152.90, -27.33, 153.23),
        "Perth": (-32.17, 115.73, -31.79, 116.08),
    },
    "AE": {
        "Dubai": (24.98, 54.87, 25.34, 55.56),
        "Abu Dhabi": (24.26, 54.27, 24.61, 54.68),
        "Sharjah": (25.27, 55.36, 25.46, 55.66),
        "Ajman": (25.38, 55.40, 25.51, 55.64),
    },
}
TERMS = {
    "re_exporter": r"re[- ]?export|إعادة التصدير",
    "corporate_gifts": r"corporate gift|business gift|executive gift|custom gift|gift hamper|gifting|هدايا شركات|هدايا دعائية",
    "promo_distributor": r"promotional|branded? merchandise|advertising gifts|هدايا ترويجية",
    "packaging_importer": r"\bpackag(?:ing|es?)\b|boxes trading|box suppl|تغليف|علب",
    "niche_brand": r"perfume|fragrance|oud|attar|cosmetics|skincare|jewell?ery|عطور|مجوهرات",
    "retail": r"gift|novelty|souvenir|hamper|هدايا",
}
LARGE = re.compile(r"^(sephora|mecca|myer|david jones|target|kmart|woolworths|coles|boots|virgin megastore|carrefour|lulu|miniso|daiso|ikea|amazon|harvey norman|chanel|dior|lush|chemist warehouse|cotton on)(?:$|[ :–,(-])", re.I)
NAME_PATTERN = "|".join(TERMS.values())
CATEGORY_PATTERN = r"gift|packaging|perfum|fragrance|promotional|souvenir"
QUERY = """
SELECT id, names.primary, COALESCE(taxonomy.primary, basic_category, '') AS category,
       websites[1], CAST(addresses AS JSON), bbox.ymin, bbox.xmin, confidence
FROM overture.place
WHERE bbox.ymin BETWEEN ? AND ? AND bbox.xmin BETWEEN ? AND ?
AND names.primary IS NOT NULL AND COALESCE(confidence, 0.55) >= 0.42
AND COALESCE(operating_status, '') <> 'permanently_closed'
AND (regexp_matches(names.primary, ?, 'i')
     OR regexp_matches(COALESCE(taxonomy.primary, basic_category, ''), ?, 'i'))
ORDER BY confidence DESC NULLS LAST
LIMIT 3800
"""
PUBLIC_FIELDS = ("id", "name", "market", "city", "role", "category", "website", "address", "lat", "lon")


def website(value):
    raw = str(value or "").strip()
    if not raw:
        return ""
    if not raw.startswith(("http://", "https://")):
        raw = "https://" + raw
    try:
        parsed = urlsplit(raw)
        return raw if parsed.hostname and "." in parsed.hostname and not parsed.username and not parsed.password else ""
    except ValueError:
        return ""


def build_area(conn, market, city, bounds):
    south, west, north, east = bounds
    found = []
    for identifier, name, category, homepage, addresses, lat, lon, confidence in conn.execute(
        QUERY, [south, north, west, east, NAME_PATTERN, CATEGORY_PATTERN]
    ).fetchall():
        if LARGE.search(name):
            continue
        signal = name + " " + category.replace("_", " ")
        role = next((role for role, pattern in TERMS.items() if re.search(pattern, signal, flags=re.I)), "")
        if not role:
            continue
        address = (json.loads(addresses or "[]") or [{}])[0] or {}
        short_address = ", ".join(dict.fromkeys(address[key] for key in ("locality", "region") if address.get(key)))
        row = dict(zip(PUBLIC_FIELDS, [identifier, name, market, city, role, category, website(homepage), short_address, round(lat, 5), round(lon, 5)]))
        rank = (role not in {"retail", "niche_brand"}, bool(row["website"]), confidence or 0)
        found.append((rank, row))
    found.sort(key=lambda result: result[0], reverse=True)
    selected = []
    counts = Counter()
    for _, row in found:
        if counts[row["role"]] < 135:
            selected.append(row)
            counts[row["role"]] += 1
    print(market, city, len(selected), dict(counts), flush=True)
    return selected


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    with urlopen(STAC, timeout=25) as stream:
        release = json.load(stream)["latest"]
    conn = duckdb.connect(config={"extension_directory": str(Path(tempfile.gettempdir()) / "lead-overture")})
    conn.execute("INSTALL httpfs")
    conn.execute("LOAD httpfs")
    conn.execute("SET http_timeout=25")
    conn.execute("SET threads=8")
    conn.execute(f"ATTACH '{DB}' AS overture (READ_ONLY)")
    args.output.mkdir(parents=True, exist_ok=True)
    for market, names in REGIONS.items():
        result = {}
        for city, bbox in names.items():
            for row in build_area(conn, market, city, bbox):
                result.setdefault(row["id"], row)
        if len(result) < 20:
            raise RuntimeError(f"Unexpectedly small {market} index: {len(result)}")
        path = args.output / f"business-{market}.json"
        path.write_text(json.dumps({"release": release, "results": list(result.values())},
                                   ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()

