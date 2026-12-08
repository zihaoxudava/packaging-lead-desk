"""Build regional prospect indexes from the current public Overture Places release."""
import argparse
from collections import Counter
import json
import os
from pathlib import Path
import re
import tempfile
from urllib.request import urlopen

import duckdb
from build_places import build_area, DB, STAC

MARKETS = {
    "na": {"US":["New York City","Los Angeles"],"CA":["Toronto","Vancouver"],"MX":["Mexico City"],"GT":[],"CR":[],"PA":[],"DO":[],"JM":[]},
    "sa": {"BR":["São Paulo"],"AR":["Buenos Aires"],"CL":["Santiago"],"CO":["Bogotá"],"PE":["Lima"],"EC":["Guayaquil"],"UY":[]},
    "eu-west": {"GB":["London","Manchester"],"DE":["Berlin","Hamburg"],"FR":["Paris","Lyon"],"NL":["Amsterdam"],"BE":["Brussels"],"IE":["Dublin"],"CH":["Zürich"],"AT":["Vienna"]},
    "eu-east": {"ES":["Madrid"],"PT":["Lisbon"],"IT":["Milan"],"PL":["Warsaw"],"CZ":[],"SE":[],"DK":[],"NO":[],"FI":[],"GR":[],"RO":[],"HU":[],"RU":["Moscow"]},
    "as-east": {"JP":["Tokyo"],"KR":["Seoul"],"TW":["Taipei"],"HK":[],"SG":[],"MY":["Kuala Lumpur"],"TH":["Bangkok"],"VN":["Ho Chi Minh City"],"PH":["Manila"],"ID":["Jakarta"]},
    "as-south": {"IN":["New Delhi","Mumbai"],"BD":["Dhaka"],"PK":["Karachi"],"LK":["Colombo"],"KZ":["Almaty"],"UZ":["Tashkent"],"NP":["Kathmandu"]},
    "as-west": {"SA":["Riyadh"],"QA":["Doha"],"KW":["Kuwait City"],"OM":["Muscat"],"BH":["Manama"],"TR":["Istanbul"],"IL":["Tel Aviv"],"JO":["Amman"],"GE":["Tbilisi"]},
    "af-north": {"EG":["Cairo"],"MA":["Casablanca"],"TN":[],"DZ":[],"SN":[],"GH":["Accra"],"NG":["Lagos"]},
    "af-south": {"ZA":["Johannesburg","Cape Town"],"KE":["Nairobi"],"TZ":["Dar es Salaam"],"UG":["Kampala"],"ET":["Addis Ababa"],"RW":["Kigali"],"MU":[]},
    "oc": {"NZ":["Auckland"],"FJ":["Suva"],"PG":["Port Moresby"]},
}
FORMAT = "export default "


def city_selection(available, requested):
    def comparable(value):
        return re.sub(r"[^\w]", "", value.casefold())
    choices=[]
    for city in requested:
        wanted=comparable(city)
        found=next((row for row in available if comparable(row[0])==wanted),None)
        if found is not None and found not in choices:
            choices.append(found)
    return choices or available[:1]


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--shard",choices=MARKETS,required=True)
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    metadata=json.loads(Path("assets/country-data.mjs").read_text(encoding="utf-8").strip().removeprefix(FORMAT).removesuffix(";"))
    with urlopen(STAC,timeout=25) as src:
        release=json.load(src)["latest"]
    conn=duckdb.connect(config={"extension_directory":os.environ.get("LEAD_OVERTURE_EXT_DIR",str(Path(tempfile.gettempdir())/"lead-overture"))})
    conn.execute("INSTALL httpfs")
    conn.execute("LOAD httpfs")
    conn.execute("SET http_timeout=30")
    conn.execute("SET threads=6")
    conn.execute(f"ATTACH '{DB}' AS overture (READ_ONLY)")
    selection=MARKETS[args.shard]
    output=[]
    used={}
    for code,requested in selection.items():
        cityRows=city_selection(metadata[code][2],requested)
        used[code]=[row[0] for row in cityRows]
        quota=Counter()
        identified=set()
        for label,lat,lon in cityRows:
            for row in build_area(conn,code,label,(lat-.20,lon-.24,lat+.20,lon+.24)):
                if row["id"] in identified or quota[row["role"]]>=180:
                    continue
                identified.add(row["id"])
                quota[row["role"]]+=1
                output.append(row)
    if not output:
        raise RuntimeError(f"{args.shard} unexpectedly has no candidates")
    args.output.mkdir(exist_ok=True,parents=True)
    (args.output/f"world-{args.shard}.json").write_text(json.dumps({"release":release,"markets":used,"results":output},
             ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    print(args.shard,len(output),"records",len(used),"markets",flush=True)

if __name__=="__main__":
    main()
