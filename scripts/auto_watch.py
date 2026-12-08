"""Rotate through public business sources and maintain a dated, evidence-first buyer queue."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlsplit, urlunsplit
from urllib.request import urlopen

from refresh_intel import VisibleText, get, host, robots_policy

PUBLISHED = "https://zihaoxudava.github.io/packaging-lead-desk/assets/auto-leads.json"
GIFT_BOX = re.compile(r"\b(?:gift|magnetic|presentation|rigid|keepsake|hamper) (?:gift )?box(?:es)?\b|coffrets? cadeaux?|geschenkbox|cajas? de regalo|caixas? de presente|علب هدايا|礼盒|ギフトボックス",re.I)
ITEM = re.compile(GIFT_BOX.pattern+r"|\b(?:cartons?|box manufacturing|foam inserts?|eva foam)\b",re.I)
GIFTING = re.compile(r"\b(?:corporate gifting|business gifts|branded hampers|gift hampers|custom gifting|gift boxes for clients|cadeaux d.entreprise|regalos corporativos|werbegeschenke)\b|هدايا شركات",re.I)
BRAND_KIT = re.compile(r"\b(?:fragrance|perfume|scent|candle|skincare|beauty|jewellery|jewelry) (?:discovery |gift |sample )?(?:kit|set)s?\b|\bdiscovery (?:set|kit)s?\b",re.I)
EXTERNAL = re.compile(r"\b(?:we (?:source|buy|purchase|import|procure)|our [^.!?]{0,18}(?:is|are) (?:sourced|made) by|we (?:partner|work) with (?:independent |local )?(?:suppliers|manufacturers|box makers)|sourced from (?:independent |local )?(?:suppliers|manufacturers|makers))\b",re.I)
SELF = re.compile(r"\b(?:our own factory|our own (?:production|manufacturing) (?:facility|plant|line)|we (?:own|operate|run) (?:our own |our |a )?(?:packaging |box |manufacturing )?factor(?:y|ies)|in-house (?:box |carton |packaging )?(?:manufacturing|production)|we (?:manufacture|make|produce)\b.{0,110}\bin[- ]house)\b|kartonagenfabrik|verpackungsfabrik|مصنع لصناعة العلب",re.I)
MANUFACTURER = re.compile(r"\b(?:gift box|rigid box|carton|packaging) manufacturer\b|\bwe manufacture (?:custom )?(?:rigid |gift |paper )?box(?:es)?\b",re.I)
NEGATED = re.compile(r"\b(?:no (?:factory|manufacturing)|we do not|do not own|don't own|not a manufacturer|partner factory|partner's factory|our suppliers' factory)\b",re.I)
PRIVATE_LABEL = re.compile(r"\b(?:branded|custom|personalised|personalized|private label|imprim[ée]|logo|bespoke)\b|مخصص",re.I)
SMALL = re.compile(r"\b(?:family[- ](?:owned|run)|founder[- ]led|small (?:business|team)|independent (?:brand|business|studio))\b",re.I)
GROUP = re.compile(r"\b(?:listed on (?:the )?(?:NYSE|Nasdaq|ASX|London Stock Exchange)|over [1-9]\d{2,}(?:,\d{3})? employees|(?:more than|over) [1-9]\d{2,} (?:stores|locations))\b",re.I)
PROCUREMENT = re.compile(r"\b(?:suppliers are invited to (?:quote|tender)|we (?:invite|seek|are seeking|are looking for) (?:qualified |interested )?(?:suppliers|manufacturers)|submit (?:your |a )?(?:bid|tender) by|request for quotation no)\b",re.I)
REEXPORT = re.compile(r"\bre[- ]?export(?:ing|s|ers?)?\b|إعادة التصدير",re.I)
FOAM = re.compile(r"\b(?:EVA foam|EVA insert|custom foam insert)\b",re.I)
LINK = re.compile(r"about|who-we-are|our-story|corporate-gift|b2b|wholesale|procurement|suppliers|tenders|production|manufactur|faq",re.I)
SKIP_DOMAINS = (
    "instagram.com","facebook.com","linkedin.com","tiktok.com","x.com","twitter.com","youtube.com",
    "google.com","linktr.ee","wixsite.com","alibaba.com","ebay.com","amazon.com","etsy.com","1688.com",
    "made-in-china.com","wa.me","whatsapp.com","lin.ee","tradewheel.com","yellowpages.com.au","yelp.com","cn",
)
ROLE_WEIGHT={"corporate_gifts":28,"promo_distributor":21,"niche_brand":18,"retail":8,"packaging_importer":17,"re_exporter":25}
CAP=96


class CompanyPage(VisibleText):
    def __init__(self):
        super().__init__()
        self.links=[]

    def handle_starttag(self,tag,attrs):
        super().handle_starttag(tag,attrs)
        if tag=="a" and not self.skip:
            href=dict(attrs).get("href")
            if href:
                self.links.append(href)


def blocks_and_links(html):
    parser=CompanyPage()
    parser.feed(html)
    blocks=[" ".join(block.split()) for block in " ".join(parser.chunks).splitlines()]
    return [block for block in blocks if 8<=len(block)<=1100],parser.links


def found(blocks, check, hint=None):
    for block in blocks:
        if check(block):
            match=hint.search(block) if hint else None
            start=max(0,match.start()-24) if match else 0
            return block[start:start+110]
    return ""


def evidence(html,page_url,role):
    blocks,links=blocks_and_links(html)
    parent=role in ("corporate_gifts","promo_distributor","retail")
    packaging=role in ("packaging_importer","re_exporter")
    facts={}
    checks={
        "factory": (lambda s:not NEGATED.search(s) and
             ((ITEM.search(s) and SELF.search(s)) or (packaging and MANUFACTURER.search(s))),SELF),
        "group": (lambda s:bool(GROUP.search(s)),GROUP),
        "sourcing": (lambda s:GIFT_BOX.search(s) and EXTERNAL.search(s),EXTERNAL),
        "application": (lambda s:(GIFT_BOX.search(s) and PRIVATE_LABEL.search(s)) or
             (parent and GIFTING.search(s)) or (role=="niche_brand" and BRAND_KIT.search(s)),GIFT_BOX),
        "small_signal": (lambda s:bool(SMALL.search(s)),SMALL),
        "procurement": (lambda s:GIFT_BOX.search(s) and PROCUREMENT.search(s),PROCUREMENT),
        "reexport": (lambda s:bool(REEXPORT.search(s)),REEXPORT),
        "foam": (lambda s:bool(FOAM.search(s) and GIFT_BOX.search(s)),FOAM),
    }
    for kind,(check,hint) in checks.items():
        excerpt=found(blocks,check,hint)
        if excerpt:
            facts[kind]={"url":page_url,"excerpt":excerpt}
    return facts,links


def official_site(raw):
    try:
        url=urlsplit(raw)
        name=host(raw)
        if (url.scheme not in ("http","https") or url.username or url.password or url.port not in (443,80,None)
                or not re.fullmatch(r"[a-z0-9][a-z0-9.\-]+\.[a-z]{2,63}",name or "")
                or any(name==blocked or name.endswith("."+blocked) for blocked in SKIP_DOMAINS)):
            return None
        return name,"https://"+url.hostname+"/"
    except (ValueError,TypeError):
        return None


def best_link(links,home,domain,needs_company):
    weights=[]
    for href in links:
        try:
            target=urlsplit(urljoin(home,href.strip()))
            same=host(target.geturl())==domain
        except ValueError:
            continue
        if target.scheme!="https" or not same or target.username or target.password:
            continue
        path=target.path.lower()
        if not LINK.search(path) or "." in path.rsplit("/",1)[-1]:
            continue
        help_company=bool(re.search(r"about|who-we-are|our-story|manufactur|production|faq",path))
        weight=(4 if help_company==needs_company else 0)+(2 if "procurement" in path or "tender" in path else 0)
        weights.append((weight,urlunsplit((target.scheme,target.netloc,target.path,"",""))))
    return sorted(weights,key=lambda item:(-item[0],len(item[1]),item[1]))[0][1] if weights else ""


def read_company(row):
    facts={}
    root=row["website"]
    pages=[]
    failures=0
    try:
        policy=robots_policy(root,row["host"])
        first,homepage=get(root,row["host"],policy=policy)
        root_facts,links=evidence(first,homepage,row["role"])
        facts.update(root_facts)
        pages.append(homepage)
        follow=best_link(links,homepage,row["host"],bool("application" in facts or "procurement" in facts))
        if follow and follow!=homepage and not {"factory","group"} & facts.keys():
            try:
                second,final=get(follow,row["host"],policy=policy)
                extra,_=evidence(second,final,row["role"])
                for kind,proof in extra.items():
                    facts.setdefault(kind,proof)
                pages.append(final)
            except (URLError, ValueError, OSError):
                failures+=1
    except (HTTPError, URLError, OSError, ValueError):
        return {**row,"state":"unreadable","pages":[],"facts":{},"partial_errors":1}
    if "factory" in facts or "group" in facts:
        state="excluded"
    elif "procurement" in facts:
        state="request_review"
    elif "sourcing" in facts:
        state="sourcing"
    elif "application" in facts:
        state="fit"
    else:
        state="unmatched"
    return {**row,"state":state,"pages":pages,"facts":facts,"partial_errors":failures}


def priority(row):
    named=(17 if GIFT_BOX.search(row["name"]) else 0)+(13 if GIFTING.search(row["name"]) else 0)
    return ROLE_WEIGHT.get(row["role"],0)+named+(4 if row["source"]=="osm" else 0)


def choose(rows, prior, now, limit=CAP):
    by_host={}
    for row in rows:
        valid=official_site(row["website"])
        if not valid or row["market"]=="CN" or row["role"] not in ROLE_WEIGHT:
            continue
        domain,url=valid
        previous=prior.get(domain,{})
        delay=7 if previous.get("state")=="unreadable" else 35
        if previous.get("when","") >= (now-timedelta(days=delay)).date().isoformat():
            continue
        prospect={**row,"website":url,"host":domain}
        if domain not in by_host or priority(prospect)>priority(by_host[domain]):
            by_host[domain]=prospect
    matching=sorted(by_host.values(),key=lambda row:(-priority(row),row["host"]))
    pool={}
    for item in matching:
        pool.setdefault(item["market"],[]).append(item)
    next_au=min(24,limit//4)
    next_ae=min(24,limit//4)
    selected=pool.get("AU",[])[:next_au]+pool.get("AE",[])[:next_ae]
    for market,taken in (("AU",next_au),("AE",next_ae)):
        if market in pool:
            pool[market]=pool[market][taken:]
    markets=sorted(code for code in pool if pool[code])
    if markets:
        shift=now.date().toordinal()%len(markets)
        rotated=markets[shift:]+markets[:shift]
        for rank in range(max(map(len,pool.values()))):
            selected.extend(pool[code][rank] for code in rotated if rank<len(pool[code]))
            if len(selected)>=limit:
                break
    return selected[:limit]


def previous_public():
    try:
        with urlopen(PUBLISHED,timeout=10) as source:
            data=json.loads(source.read(3_000_000))
        if data.get("schema")!=1 or not isinstance(data.get("checked"),dict) or not isinstance(data.get("leads"),list):
            return {}
        return data
    except (URLError,OSError,ValueError):
        return {}


def record_batch(previous, audited, seed_info, now):
    stamp=now.isoformat(timespec="seconds")
    cutoff=(now-timedelta(days=60)).date().isoformat()
    checked={url:info for url,info in previous.get("checked",{}).items() if info.get("when","")>=cutoff}
    exclusions=set(seed_info.get("exclusions",[]))
    leads={row["host"]:row for row in previous.get("leads",[])
           if row.get("checkedAt","")>=cutoff and row["host"] not in exclusions}
    totals=Counter(row["state"] for row in audited)
    added=[]
    for row in audited:
        domain=row["host"]
        checked[domain]={"when":stamp,"state":row["state"]}
        if row["state"] in ("request_review","sourcing","fit"):
            first=leads.get(domain,{}).get("firstSeenAt")
            if domain not in leads and domain not in previous.get("checked",{}):
                first=stamp
                added.append(domain)
            leads[domain]={**row,"checkedAt":stamp,**({"firstSeenAt":first} if first else {})}
        else:
            leads.pop(domain,None)
    ranked=sorted(leads.values(),key=lambda row:row["checkedAt"],reverse=True)[:600]
    batch={"when":stamp,"targeted":len(audited),"readable":len(audited)-totals["unreadable"],
        "pages":sum(len(row["pages"]) for row in audited),"notRead":totals["unreadable"],
        "factoryOrGroup":totals["excluded"],"requestReview":totals["request_review"],
        "sourcing":totals["sourcing"],"fit":totals["fit"],"unmatched":totals["unmatched"],
        "markets":dict(Counter(row["market"] for row in audited)),"map":seed_info.get("maps",[]),"newMatches":len(added)}
    return {"schema":1,"batch":batch,"history":[batch,*previous.get("history",[])][:14],
          "checked":checked,"leads":ranked,"releases":seed_info.get("releases",[]),"directory":seed_info.get("directory",{})}


def main():
    cli=argparse.ArgumentParser()
    cli.add_argument("seeds",type=Path)
    cli.add_argument("output",type=Path)
    cli.add_argument("--resume-published",action="store_true")
    cli.add_argument("--reuse-recent-minutes",type=int,default=0)
    args=cli.parse_args()
    seeds=json.loads(args.seeds.read_text(encoding="utf-8"))
    previous=previous_public() if args.resume_published else {}
    if not previous and args.output.exists():
        previous=json.loads(args.output.read_text(encoding="utf-8"))
    now=datetime.now(timezone.utc)
    try:
        last_run=datetime.fromisoformat(previous.get("batch",{}).get("when",""))
        recent=0 <= (now-last_run).total_seconds() < args.reuse_recent_minutes*60
    except (ValueError,TypeError):
        recent=False
    if recent:
        exclusions=set(seeds.get("exclusions",[]))
        previous["leads"]=[row for row in previous["leads"] if row["host"] not in exclusions and not re.match(r"^bloomex\b",row["name"],flags=re.I)]
        previous["directory"]=seeds.get("directory",{})
        previous["releases"]=seeds.get("releases",[])
        args.output.write_text(json.dumps(previous,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8",newline="\n")
        print("Reused the recent website batch. No company websites were requested.")
        return
    selected=choose(seeds["rows"],previous.get("checked",{}),now)
    with ThreadPoolExecutor(max_workers=7) as executor:
        audited=list(executor.map(read_company,selected))
    state=record_batch(previous,audited,seeds,now)
    args.output.write_text(json.dumps(state,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8",newline="\n")
    print(json.dumps({**state["batch"],"total_in_queue":len(state["leads"])},ensure_ascii=False))


if __name__=="__main__":
    main()
