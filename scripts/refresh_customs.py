"""Refresh the public HMRC import months for the four independently linked companies."""
from collections import defaultdict
import csv
from datetime import datetime, timezone
import io
import json
from pathlib import Path
import re
from urllib.error import URLError
from urllib.request import Request, urlopen

FILE=Path(__file__).resolve().parents[1]/"assets/market-brief.json"
SOURCE="https://www.uktradeinfo.com/umbraco/api/searchdownload/traders?commodities=48195000&filename=Trader+search+results.csv"
NAMES={
    "discotheque":"DISCOTHEQUE FRAGRANCES LIMITED",
    "claro":"CLARO JEWELS LIMITED",
    "taylr":"TAYLR JEWELLERY LTD",
    "atolyestone":"ATOLYESTONE LIMITED",
}

def key(name):
    return re.sub(r"[^A-Z0-9]","",name.upper())

def import_months(text):
    result=defaultdict(set)
    lookup={key(name):ident for ident,name in NAMES.items()}
    for row in csv.DictReader(io.StringIO(text)):
        company=lookup.get(key(row.get("CompanyName","")))
        if row.get("TradeTypeDescription")!="Import" or row.get("CommodityCode")!="48195000" or not company:
            continue
        month,year=int(row["Month"]),int(row["Year"])
        if 1<=month<=12 and 2000<=year<=2100:
            result[company].add((year,month))
    return result

def main():
    try:
        with urlopen(Request(SOURCE,headers={"User-Agent":"PackagingLeadDeskResearch/1.0"}),timeout=12) as response:
            raw=response.read(5_000_001)
        if len(raw)>5_000_000:
            raise ValueError("CSV too large")
        text=raw.decode("utf-8-sig")
        if not text.startswith("CompanyName,"):
            raise ValueError("Expected public CSV")
        matches=import_months(text)
    except (URLError,OSError,ValueError,KeyError) as error:
        print("HMRC refresh unavailable; keeping the last verified entries.",type(error).__name__)
        return
    report=json.loads(FILE.read_text(encoding="utf-8"))
    for item in report["imports"]:
        if not matches[item["id"]]:
            continue
        dates=sorted(matches[item["id"]])
        previous={part[:4]:set(map(int,re.findall(r"\d{1,2}",part[4:]))) for part in item["months"].split("；")}
        for year,month in dates:
            previous.setdefault(str(year),set()).add(month)
        item["months"]="；".join(year+" 年 "+"、".join(map(str,sorted(months)))+" 月" for year,months in sorted(previous.items()))
    if any(matches.values()):
        report["customsChecked"]=datetime.now(timezone.utc).date().isoformat()
    FILE.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8",newline="\n")
    print("HMRC companies matched:",sum(bool(months) for months in matches.values()))

if __name__=="__main__":
    main()
