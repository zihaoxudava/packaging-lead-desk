"""Owner-operated, private SMTP/IMAP worker. Only explicitly enrolled email contacts."""
import argparse
from contextlib import contextmanager
from datetime import date, timedelta
from email import policy
from email.message import EmailMessage
from email.parser import BytesParser
from email.utils import formatdate, make_msgid, parseaddr
import imaplib
import os
from pathlib import Path
import re
import smtplib
import sqlite3
import time

SCHEMA = """
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS contacts (
 email TEXT PRIMARY KEY, company TEXT NOT NULL, basis TEXT NOT NULL,
 evidence TEXT NOT NULL, expires TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'active'
);
CREATE TABLE IF NOT EXISTS messages (
 id INTEGER PRIMARY KEY, email TEXT NOT NULL REFERENCES contacts(email), step TEXT NOT NULL,
 message_id TEXT UNIQUE NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, parent TEXT,
 status TEXT NOT NULL DEFAULT 'queued', attempted_at TEXT, UNIQUE(email,step)
);
CREATE TABLE IF NOT EXISTS incoming (message_id TEXT PRIMARY KEY, email TEXT, reason TEXT, subject TEXT);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS inbox_checked (folder_version TEXT NOT NULL, uid TEXT NOT NULL, PRIMARY KEY(folder_version, uid));
"""
EMAIL = re.compile(r"[A-Z0-9.'_%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,63}\Z", re.I)
STOP = re.compile(r"\b(?:unsubscribe|remove me|stop emailing|stop contacting|do not contact|not interested|no thanks|no longer interested)\b|退订|不感兴趣|إلغاء الاشتراك",re.I)
HANDOFF = re.compile(r"\b(?:quote|quotation|pricing|price|invoice|payment|bank|contract|terms|guarantee|certification|complaint|attachment)\b",re.I)
RELEVANT = re.compile(r"\b(?:gift boxes?|packaging|magnetic boxes?|custom boxes?|rigid boxes?|sample)\b|礼盒|علب",re.I)
DETAILS = (
    ("box style",r"\b(?:magnetic|drawer|lid and base|two.piece|hinged|shoulder|foldable)\b"),
    ("finished dimensions",r"\b\d+(?:\.\d+)?\s*(?:x|×|by)\s*\d+(?:\.\d+)?\b"),
    ("estimated quantity",r"\b\d[\d,]*\s*(?:pcs|units|pieces|boxes|sets)\b"),
    ("print or logo finish",r"\b(?:foil|logo|print(?:ing|ed)?|unprinted|no branding|emboss(?:ing|ed)?)\b"),
    ("target delivery date",r"\b(?:deadline|delivery by|required by|deliver by|need by)\b"),
)

def connect(filename):
    path=Path(filename).resolve()
    path.parent.mkdir(parents=True,exist_ok=True)
    db=sqlite3.connect(path,timeout=8,isolation_level=None)
    db.row_factory=sqlite3.Row
    db.executescript(SCHEMA)
    return db

@contextmanager
def transaction(db):
    db.execute("BEGIN IMMEDIATE")
    try:
        yield
    except BaseException:
        db.rollback()
        raise
    else:
        db.commit()

def address(raw):
    result=parseaddr(str(raw))[1].lower()
    return result if EMAIL.fullmatch(result) else ""

def header(raw):
    return " ".join(str(raw).split())[:180]

def bind_sender(db,sender):
    with transaction(db):
        db.execute("INSERT OR IGNORE INTO settings VALUES ('sender',?)",(sender,))
        if db.execute("SELECT value FROM settings WHERE key='sender'").fetchone()[0]!=sender:
            raise ValueError("This private database is assigned to a different mailbox")

def permission_valid(contact):
    return bool(contact and contact["state"]=="active" and contact["evidence"] and
                contact["basis"] in ("express","invited") and contact["expires"]>=date.today().isoformat())

def enroll(db,email,company,basis,evidence,expires):
    email=address(email)
    until=date.fromisoformat(expires)
    if not email or not header(company) or basis not in ("express","invited") or not evidence.strip() or until<date.today():
        raise ValueError("A current documented email permission is required")
    # Do not overwrite an enrollment or a prior opt-out.
    db.execute("INSERT INTO contacts(email,company,basis,evidence,expires) VALUES (?,?,?,?,?)",
               (email,header(company),basis,evidence[:1600],until.isoformat()))

def get_contact(db,email):
    return db.execute("SELECT * FROM contacts WHERE email=?",(email,)).fetchone()

def queue_initial(db,email,sender):
    email=address(email)
    bind_sender(db,sender)
    with transaction(db):
        person=get_contact(db,email)
        if not permission_valid(person):
            raise ValueError("No active email permission for this recipient")
        body=(f"Hello {person['company']} team,\n\n"
              "I’m following up within the scope of your invitation about custom rigid gift boxes. "
              "We can discuss magnetic and two-piece styles, with an optional shaped EVA insert. "
              "Could you share the box style, dimensions, quantity and target delivery date?\n")
        if person["basis"]=="express":
            body=body.replace("following up within the scope of your invitation","getting in touch as agreed")
        db.execute("INSERT OR IGNORE INTO messages(email,step,message_id,subject,body) VALUES (?,?,?,?,?)",
                   (email,"initial",make_msgid(domain=sender.split("@")[-1]),"Custom gift boxes for "+person["company"],body))

def suppress(db,email,state):
    db.execute("UPDATE contacts SET state=? WHERE email=? AND state='active'",(state,email))
    db.execute("UPDATE messages SET status='suppressed' WHERE email=? AND status='queued'",(email,))

def message_text(message):
    plain=message.get_body(preferencelist=("plain",))
    if plain is None:
        return ""
    result=[]
    for line in plain.get_content().splitlines():
        if line.strip().startswith(">") or re.match(r"^On .{0,240}wrote:\s*$|^-+Original Message-+$",line,re.I):
            break
        result.append(line)
    return "\n".join(result)[:12000]

def reply_body(text):
    if not RELEVANT.search(text) or HANDOFF.search(text):
        return ""
    missing=[label for label,pattern in DETAILS if not re.search(pattern,text,re.I)]
    if not missing:
        return ""
    return ("Thanks for getting back to us. Could you confirm these details for your gift box project?\n\n"+
            "\n".join("- "+label for label in missing)+"\n\nIf you need a shaped insert, please share what goes inside. EVA is optional.\n")

def receive(db, raw, sender):
    message=BytesParser(policy=policy.default).parsebytes(raw)
    mid=header(message.get("Message-ID",""))
    email=address(message.get("From",""))
    if not mid or not email or email==sender:
        return "ignored"
    refs=re.findall(r"<[^<>\s]+>",str(message.get("In-Reply-To",""))+" "+str(message.get("References","")))
    subject=header(message.get("Subject",""))
    with transaction(db):
        if db.execute("SELECT 1 FROM incoming WHERE message_id=?",(mid,)).fetchone():
            return "duplicate"
        contact=get_contact(db,email)
        reason="unmatched"
        if message.get_content_type()=="multipart/report" and message.get_param("report-type")=="delivery-status":
            for part in message.walk():
                if part.get_content_type()!="message/rfc822" or not isinstance(part.get_payload(),list):
                    continue
                original=part.get_payload()[0]
                original_id=header(original.get("Message-ID",""))
                matched=db.execute("SELECT email FROM messages WHERE message_id=? AND status='sent'",(original_id,)).fetchone()
                if matched and any(p.get_content_type()=="message/delivery-status" and
                                   re.search(r"\bStatus: 5\.",p.as_string(),re.I) for p in message.walk()):
                    email=matched["email"]
                    suppress(db,email,"bounce")
                    reason="bounce"
                    break
        elif contact:
            text=message_text(message)
            is_automatic=message.get("Auto-Submitted","no").lower()!="no" or message.get("Precedence","").lower() in ("bulk","junk","list")
            if is_automatic:
                reason="automatic"
            elif STOP.search(subject+"\n"+text):
                suppress(db,email,"stopped")
                reason="opt_out"
            elif contact["state"]=="active":
                parent=next((row for thread_id in refs[-15:] if (row:=db.execute(
                    "SELECT * FROM messages WHERE message_id=? AND email=? AND status='sent'",(thread_id,email)).fetchone())),None)
                if parent:
                    reason="manual"
                    content="" if any(message.iter_attachments()) else reply_body(text)
                    if content and parent["step"]=="initial":
                        item=db.execute("INSERT OR IGNORE INTO messages(email,step,message_id,subject,body,parent) VALUES (?,?,?,?,?,?)",
                                        (email,"clarify",make_msgid(domain=sender.split("@")[-1]),"Re: "+parent["subject"],content,mid))
                        if item.rowcount:
                            reason="clarification_queued"
        db.execute("INSERT INTO incoming VALUES (?,?,?,?)",(mid,email,reason,subject))
    return reason

def deliver(db, transport, sender, brand, signature, limit):
    bind_sender(db,sender)
    while True:
        with transaction(db):
            state=db.execute("SELECT value FROM settings WHERE key='paused'").fetchone()
            ambiguous=db.execute("SELECT 1 FROM messages WHERE status IN ('sending','unknown') LIMIT 1").fetchone()
            if (state and state[0]=="1") or ambiguous:
                return
            used=db.execute("SELECT COUNT(*) FROM messages WHERE date(attempted_at)=date('now')").fetchone()[0]
            if used>=limit:
                return
            item=db.execute("SELECT * FROM messages WHERE status='queued' ORDER BY id LIMIT 1").fetchone()
            if not item:
                return
            contact=get_contact(db,item["email"])
            if contact["state"]!="active" or (item["step"]=="initial" and not permission_valid(contact)):
                db.execute("UPDATE messages SET status='suppressed' WHERE id=?",(item["id"],))
                continue
            db.execute("UPDATE messages SET status='sending',attempted_at=CURRENT_TIMESTAMP WHERE id=?",(item["id"],))
        msg=EmailMessage()
        msg["From"]=f"{brand} <{sender}>"
        msg["To"]=item["email"]
        msg["Subject"]=item["subject"]
        msg["Message-ID"]=item["message_id"]
        msg["Date"]=formatdate()
        msg["List-Unsubscribe"]=f"<mailto:{sender}?subject=unsubscribe>"
        if item["parent"]:
            initial=db.execute("SELECT message_id FROM messages WHERE email=? AND step='initial'",(item["email"],)).fetchone()
            msg["In-Reply-To"]=item["parent"]
            msg["References"]=initial["message_id"]+" "+item["parent"]
        msg.set_content(item["body"]+"\n"+signature+"\nTo stop these emails, reply with Unsubscribe.\n")
        try:
            transport(msg)
        except (OSError,smtplib.SMTPException):
            db.execute("UPDATE messages SET status='unknown' WHERE id=?",(item["id"],))
            print("Recent delivery is ambiguous. Review sent mail before further dispatch.")
            return
        db.execute("UPDATE messages SET status='sent' WHERE id=?",(item["id"],))

def smtp_tls(host,sender,password):
    def send(message):
        with smtplib.SMTP_SSL(host,465,timeout=15) as conn:
            conn.login(sender,password)
            rejected=conn.send_message(message)
            if rejected:
                raise smtplib.SMTPRecipientsRefused(rejected)
    return send

def poll(db,conn,sender):
    status,_=conn.select("INBOX",readonly=True)
    if status!="OK":
        raise OSError("Inbox cannot be read")
    after=date.today()-timedelta(days=14)
    month="Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()[after.month-1]
    since=f"{after.day:02d}-{month}-{after.year}"
    status,items=conn.uid("search",None,"SINCE",since)
    if status!="OK":
        raise OSError("Inbox search failed")
    _,versions=conn.response("UIDVALIDITY")
    version=versions[0].decode("ascii") if versions and versions[0] else ""
    ids=[uid for uid in items[0].split() if not version or not db.execute(
        "SELECT 1 FROM inbox_checked WHERE folder_version=? AND uid=?",(version,uid.decode("ascii"))).fetchone()]
    if len(ids)>250:
        raise OSError("Dedicated inbox exceeds the recent message review limit")
    for uid in ids:
        status,parts=conn.uid("fetch",uid,"(RFC822.SIZE)")
        size=re.search(rb"RFC822.SIZE (\d+)",parts[0] or b"") if status=="OK" else None
        if not size or int(size[1])>1000000:
            raise OSError("A recent message needs size or format review before sending")
        status,parts=conn.uid("fetch",uid,"(BODY.PEEK[])")
        raw=next((part[1] for part in parts if isinstance(part,tuple)),None) if status=="OK" else None
        if not raw:
            raise OSError("A recent message could not be read")
        receive(db,raw,sender)
        if version:
            db.execute("INSERT OR IGNORE INTO inbox_checked VALUES (?,?)",(version,uid.decode("ascii")))

def required(name):
    value=os.environ.get(name,"").strip()
    if not value:
        raise ValueError(f"Missing private setting {name}")
    return value

def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--database",required=True,help="Private path outside the public checkout")
    commands=cli.add_subparsers(dest="action",required=True)
    add=commands.add_parser("enroll")
    for name in ("email","company","basis","evidence","expires"):
        add.add_argument("--"+name,required=True)
    for command in ("queue","suppress"):
        commands.add_parser(command).add_argument("email")
    for command in ("status","review","pause","resume"):
        commands.add_parser(command)
    resolve=commands.add_parser("resolve")
    resolve.add_argument("id",type=int)
    resolve.add_argument("outcome",choices=("sent","failed"))
    run=commands.add_parser("run")
    run.add_argument("--loop",action="store_true")
    run.add_argument("--daily-limit",type=int,default=5)
    args=cli.parse_args()
    if Path(args.database).resolve().is_relative_to(Path(__file__).resolve().parents[1]):
        cli.error("Use a database path outside the public checkout")
    db=connect(args.database)
    if args.action=="enroll":
        enroll(db,args.email,args.company,args.basis,args.evidence,args.expires)
    elif args.action=="queue":
        sender=address(required("LEAD_EMAIL_ADDRESS"))
        if not sender:
            cli.error("Invalid mailbox")
        queue_initial(db,args.email,sender)
    elif args.action=="status":
        for table,column in (("contacts","state"),("messages","status"),("incoming","reason")):
            print(table,dict(db.execute(f"SELECT {column},COUNT(*) FROM {table} GROUP BY {column}").fetchall()))
    elif args.action=="review":
        for row in db.execute("SELECT id,email,subject,status FROM messages WHERE status IN ('sending','unknown') ORDER BY id"):
            print(dict(row))
        for row in db.execute("SELECT email,subject,reason FROM incoming WHERE reason='manual'"):
            print(dict(row))
    elif args.action=="resolve":
        result=db.execute("UPDATE messages SET status=? WHERE id=? AND status IN ('sending','unknown')",(args.outcome,args.id))
        if not result.rowcount:
            cli.error("No pending delivery review with that id")
    elif args.action=="suppress":
        with transaction(db):
            suppress(db,address(args.email),"stopped")
    elif args.action in ("pause","resume"):
        db.execute("INSERT OR REPLACE INTO settings VALUES ('paused',?)",("1" if args.action=="pause" else "0",))
    else:
        sender=address(required("LEAD_EMAIL_ADDRESS"))
        if not sender or os.environ.get("LEAD_EMAIL_ENABLED")!="yes" or not 1<=args.daily_limit<=20:
            cli.error("A private mailbox, enabled delivery and a daily limit of 1–20 are required")
        bind_sender(db,sender)
        brand,signature=header(required("LEAD_EMAIL_BRAND")),required("LEAD_EMAIL_SIGNATURE")
        password=required("LEAD_EMAIL_APP_PASSWORD")
        smtp,imap=required("LEAD_SMTP_HOST"),required("LEAD_IMAP_HOST")
        while True:
            try:
                with imaplib.IMAP4_SSL(imap,993,timeout=15) as conn:
                    conn.login(sender,password)
                    poll(db,conn,sender)
                deliver(db,smtp_tls(smtp,sender,password),sender,brand,signature,args.daily_limit)
            except (OSError,imaplib.IMAP4.error) as error:
                print("Inbox unavailable. Outbound skipped.",type(error).__name__)
                if not args.loop:
                    raise SystemExit(2)
            if not args.loop:
                break
            time.sleep(120)

if __name__=="__main__":
    main()
