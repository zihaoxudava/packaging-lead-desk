"""Fetch a small, fixed set of public company pages and publish a factual audit snapshot."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from http.client import HTTPSConnection
from html.parser import HTMLParser
from ipaddress import ip_address
import json
from pathlib import Path
import re
import socket
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, HTTPSHandler, HTTPRedirectHandler, ProxyHandler, build_opener
from urllib.robotparser import RobotFileParser

ROOT = Path(__file__).resolve().parents[1]
USER_AGENT = "PackagingLeadDeskResearch/1.0 (+https://github.com/zihaoxudava/packaging-lead-desk)"
MAX_BYTES = 1_250_000
PRODUCT = re.compile(r"\b(?:rigid|magnetic|custom(?:ised|ized)?|bespoke|gift) (?:gift |presentation )?box(?:es)?\b|礼盒|علب هدايا", re.I)
ASK = re.compile(r"\b(?:we (?:are seeking|seek|invite|are looking for) (?:interested |qualified )?(?:suppliers|manufacturers)|suppliers are invited to (?:quote|tender)|submit (?:your |a )?(?:bid|tender) by|request for quotation no)\b", re.I)
FACTORY = re.compile(r"\b(?:our own factor(?:y|ies)|our (?:own )?(?:manufacturing|production) facilit(?:y|ies)|we manufacture .{0,90} in[- ]house|we have in[- ]house manufacturing)\b", re.I)
SALES = re.compile(r"\b(?:personalised|personalized|custom(?:ised|ized)?|bespoke|brand(?:ed|ing)|corporate)\b", re.I)


class NoRedirect(HTTPRedirectHandler):
    """Recheck every redirect instead of allowing urllib to follow it automatically."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class PublicAddress(HTTPSHandler):
    """Connect to a checked DNS result while preserving TLS hostname verification."""
    def __init__(self, address):
        super().__init__()
        self.address = address

    def https_open(self, req):
        def connection(hostname, **options):
            conn = HTTPSConnection(hostname, **options)
            conn._create_connection = lambda _, timeout, source=None: socket.create_connection(
                (self.address, 443), timeout, source)
            return conn
        return self.do_open(connection, req, context=self._context)


class VisibleText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.skip = []
        self.chunks = []

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript", "svg", "template"):
            self.skip.append(tag)

    def handle_endtag(self, tag):
        if self.skip and tag == self.skip[-1]:
            self.skip.pop()
        if not self.skip and tag in ("p", "h1", "h2", "li", "section", "article"):
            self.chunks.append("\n")

    def handle_data(self, data):
        if not self.skip and data.strip():
            self.chunks.append(data.strip())


def host(url):
    return (urlsplit(url).hostname or "").removeprefix("www.").lower()


def validate_url(url, expected):
    target = urlsplit(url)
    if target.scheme != "https" or host(url) != expected or target.username or target.password or target.port not in (443, None):
        raise ValueError("url_outside_official_domain")
    addresses = {ip_address(item[4][0]) for item in socket.getaddrinfo(target.hostname, 443, type=socket.SOCK_STREAM)}
    if not addresses or any(not address.is_global for address in addresses):
        raise ValueError("non_public_address")
    return str(min(addresses, key=lambda item:(item.version, int(item))))


def get(url, expected, policy=None, robots=False):
    for _ in range(4):
        address = validate_url(url, expected)
        if policy and not policy.can_fetch(USER_AGENT, url):
            raise PermissionError("robots_disallowed")
        opener = build_opener(ProxyHandler({}), NoRedirect(), PublicAddress(address))
        try:
            with opener.open(Request(url, headers={"User-Agent":USER_AGENT,"Accept":"text/html,text/plain;q=0.9"}), timeout=8) as response:
                if not robots and response.headers.get_content_type() not in ("text/html", "application/xhtml+xml"):
                    raise ValueError("unsupported_content")
                data = response.read(MAX_BYTES + 1)
                if len(data) > MAX_BYTES:
                    raise ValueError("response_too_large")
                return data.decode(response.headers.get_content_charset() or "utf-8", errors="replace"), url
        except HTTPError as error:
            if error.code not in (301, 302, 303, 307, 308) or not error.headers.get("Location"):
                raise
            url = urljoin(url, error.headers["Location"])
    raise ValueError("too_many_redirects")


def robots_policy(url, expected):
    parser = RobotFileParser()
    try:
        doc, _ = get(urljoin(url, "/robots.txt"), expected, robots=True)
    except HTTPError as error:
        if error.code not in (404, 410):
            raise
        doc = ""
    if doc.lstrip().startswith("<"):
        raise ValueError("invalid_robots_document")
    parser.parse(doc.splitlines())
    return parser


def page_signals(content):
    parser = VisibleText()
    parser.feed(content)
    blocks = [" ".join(block.split()) for block in " ".join(parser.chunks).splitlines()]
    facts = []
    for label, check in (
        ("review_request", lambda s: ASK.search(s) and PRODUCT.search(s)),
        ("factory_signal", lambda s: FACTORY.search(s) and re.search(r"box|carton|packaging|foam insert", s, re.I)
         and not re.search(r"\b(?:partners?|third.party|not have|do not|outsource|supplier's)\b", s, re.I)),
        ("offering", lambda s: PRODUCT.search(s) and SALES.search(s)),
    ):
        first = next((text for text in blocks if 8 <= len(text) <= 900 and check(text)), None)
        if first:
            matches = PRODUCT.search(first) or FACTORY.search(first)
            start = max(0, matches.start() - 28) if matches else 0
            facts.append({"type":label, "excerpt":first[start:start+110]})
    return facts


def audit_company(company):
    record = {key:company[key] for key in ("name","market","host","website")}
    record["checkedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    urls = [company["website"]]
    if company.get("profile") and company["profile"] != urls[0]:
        urls.append(company["profile"])
    pages = []
    try:
        policy = robots_policy(urls[0], company["host"])
    except (HTTPError, URLError, ValueError, OSError) as error:
        return {**record,"status":"blocked","detail":f"robots: {type(error).__name__}","pages":[]}
    for url in urls:
        page = {"url":url,"signals":[]}
        try:
            content, page["url"] = get(url, company["host"], policy=policy)
            page.update(status="ok", signals=page_signals(content))
        except TimeoutError:
            page.update(status="timeout")
        except (HTTPError, URLError, ValueError, OSError) as error:
            page.update(status="blocked", detail=f"HTTP {error.code}" if isinstance(error,HTTPError) else type(error).__name__)
        pages.append(page)
    return {**record,"status":"ok" if any(p["status"]=="ok" for p in pages) else pages[0]["status"],"pages":pages}


def main():
    entries = json.loads((ROOT/"assets/shortlist.json").read_text(encoding="utf-8"))["companies"]
    known = json.loads((ROOT/"assets/purchase-evidence.json").read_text(encoding="utf-8"))["official"]
    # Keep the shortlist first, then check sites of existing procurement reviews.
    source = {item["host"]:item for item in entries}
    for item in known:
        if item["status"] != "closed" and host(item["url"]) == item["host"]:
            source.setdefault(item["host"],{**item,"website":item["url"]})
    with ThreadPoolExecutor(max_workers=3) as executor:
        results = list(executor.map(audit_company, list(source.values())[:21]))
    snapshot = {"checkedAt":datetime.now(timezone.utc).isoformat(timespec="seconds"),"companies":results}
    output = ROOT/"assets/website-audit.json"
    previous = json.loads(output.read_text(encoding="utf-8")) if output.exists() else None
    if previous and not any(item["status"]=="ok" for item in results):
        raise SystemExit("No pages reachable, leaving previous snapshot intact")
    output.write_text(json.dumps(snapshot,ensure_ascii=False,indent=2)+"\n",encoding="utf-8",newline="\n")
    print(json.dumps({"companies":len(results),"readable":sum(item["status"]=="ok" for item in results),
                      "pages":sum(page["status"]=="ok" for item in results for page in item["pages"])},ensure_ascii=False))


if __name__ == "__main__":
    main()
