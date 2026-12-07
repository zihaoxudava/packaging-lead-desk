from datetime import datetime, timezone
import unittest
from auto_watch import choose, evidence, best_link, record_batch

NOW=datetime(2026,12,7,tzinfo=timezone.utc)

def seed(name,domain,market="AU"):
    return {"name":name,"website":"https://"+domain,"market":market,"city":"","role":"corporate_gifts","source":"overture"}

class WatchTests(unittest.TestCase):
    def test_procurement_is_distinct_from_a_seller_and_factory(self):
        template="<html><p>{}</p></html>"
        facts,_=evidence(template.format("We manufacture custom rigid gift boxes in-house."),"https://test.org/","packaging_importer")
        self.assertIn("factory",facts)
        facts,_=evidence(template.format("Custom gift boxes with your logo. Ask for a quote today."),"https://test.org/","corporate_gifts")
        self.assertIn("application",facts)
        self.assertNotIn("procurement",facts)
        facts,_=evidence(template.format("We invite qualified suppliers to bid for 500 rigid gift boxes."),"https://test.org/","corporate_gifts")
        self.assertIn("procurement",facts)
        facts,_=evidence(template.format("We source custom gift boxes from independent suppliers."),"https://test.org/","corporate_gifts")
        self.assertIn("sourcing",facts)
        self.assertNotIn("factory",facts)
        facts,_=evidence(template.format("We manufacture perfume in-house."),"https://test.org/", "niche_brand")
        self.assertNotIn("factory",facts)

    def test_one_domain_per_batch_and_recent_checked_sites_wait(self):
        records=[seed("Old","old.example.org","AE"),seed("New","www.new.example.org","GB"),
                 seed("Alternate","new.example.org","GB"),seed("Social","facebook.com","AE")]
        previous={"old.example.org":{"when":"2026-12-06T00:00:00","state":"fit"}}
        company=choose(records,previous,NOW)
        self.assertEqual([item["host"] for item in company],["new.example.org"])
        report=record_batch({},[{**company[0],"state":"fit","pages":["https://new.example.org"],"facts":{}}],{},NOW)
        self.assertEqual(len(report["leads"]),1)
        self.assertEqual(choose(records,report["checked"]|previous,NOW),[])

    def test_follow_links_stay_on_official_domain(self):
        self.assertEqual(best_link(["https://[bad","https://others.org/procurement","/about/?preview=true"],
                                   "https://example.org/","example.org",True),"https://example.org/about/")
