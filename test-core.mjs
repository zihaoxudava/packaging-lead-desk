import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {normalizeLead,scoreLead,phoneInfo,cleanEmail,extractBusiness,safeURL,normalizeRFQ,mergeLeads,parseCSV,leadsCSV} from "./assets/core.mjs";
import catalog from "./assets/catalog.js";
import {cities, inMarket, scopeChoices} from "./assets/geography.mjs";
import {globalSearchTemplates} from "./assets/world-templates.mjs";
import {factoryEvidence,withFactorySearchExclusions} from "./assets/factory.mjs";
import worldIndex from "./assets/world-index.mjs";
import {shopScenes,shopSearchLinks,matchesShopScene} from "./assets/shop-scenes.mjs";

test("global search supports local leads, custom gift box queries and the correct regional scope",()=>{
    assert.ok(scopeChoices().length>=247);
    assert.equal(inMarket("region:EU","DE"),true);
    assert.equal(inMarket("region:EU","BR"),false);
    assert.ok(cities.GB.some(([name])=>name==="London"));
    assert.equal(normalizeLead({market:"GB",company_name:"Sample Buyer"}).market,"GB");
    assert.equal(phoneInfo("+442079460018","GB").e164,"+442079460018");
    const queries=globalSearchTemplates("DE",["alibaba","made-in-china"]);
    assert.equal(queries.length,12);
    for(const query of queries) assert.match(query[4],/Germany/);
    assert.match(queries[0][4],/-alibaba -made-in-china/);
    assert.match(queries[1][4],/NOT alibaba NOT made-in-china/);
    assert.equal(worldIndex.some(shard=>shard.markets.includes("CN")),false);
});

test("public RFQs preserve source and distinguish acceptable EVA from required EVA",async()=>{
    const dataset=JSON.parse(await readFile(new URL("./assets/purchase-evidence.json",import.meta.url),"utf8"));
    assert.equal(new Set(dataset.platform.map(rfq=>rfq.reference)).size,dataset.platform.length);
    assert.ok(new Set(dataset.platform.map(rfq=>rfq.market)).size>=15);
    const sweden=dataset.platform.find(rfq=>rfq.reference==="1327274");
    assert.equal(sweden.insert,"eva_option");
    assert.equal(normalizeRFQ(platformToRFQ(sweden)).source_url,sweden.url);
    assert.equal(dataset.platform.find(rfq=>rfq.reference==="755107").insert,"eva");
});

test("small-shop discovery preserves distinct product evidence and adds query exclusions",async()=>{
    const dataset=JSON.parse(await readFile(new URL("./assets/shop-prospects.json",import.meta.url),"utf8"));
    assert.equal(dataset.shops.length,17);
    assert.equal(new Set(dataset.shops.map(row=>new URL(row.website).hostname.replace(/^www\./,""))).size,dataset.shops.length);
    assert.ok(dataset.shops.every(row=>shopScenes[row.scene]&&row.size&&row.evidence&&row.suggestion));
    const searches=shopSearchLinks("candles","United Arab Emirates",catalog.negatives);
    assert.match(new URL(searches[0][1]).searchParams.get("q"),/"hand poured".*"United Arab Emirates".*-alibaba/);
    assert.match(new URL(searches[1][1]).searchParams.get("q"),/NOT "packaging manufacturer"/);
    assert.equal(matchesShopScene("candles","small batch candle studio"),true);
    assert.equal(matchesShopScene("candles","chocolate shop"),false);
});
const qualified={
    market:"AU",company_name:"Example Fragrance",website:"https://example.com/",
    buyer_type:"niche_brand",registration_status:"active",legal_id:"ABN DEMO1",registration_evidence:"official page",
    ownership:"independent",ownership_evidence:"company document",role_status:"buyer",employees_upper:6,employees_evidence:"company statement",
    annual_revenue_aud_upper:2000000,revenue_evidence:"accountant statement",size_signal:"yes",
    fit:20,demand:18,contact:7,activity:10,buyer_role:10
};
test("AU three independent scores",()=>{
    const example=normalizeLead({...qualified,contact_basis:"public_only",contact_channel:"whatsapp"});
    const s=scoreLead(example);
    assert.deepEqual([s.gate,s.qualification,s.priority,s.outreach],["VERIFIED",100,90,0]);
    assert.equal(scoreLead(normalizeLead({...qualified,employees_upper:20})).gate,"EXCLUDE");
    assert.equal(scoreLead(normalizeLead({...qualified,annual_revenue_aud_upper:10000000})).gate,"EXCLUDE");
    assert.equal(scoreLead(normalizeLead({...qualified,employees_upper:"11–50"})).gate,"PENDING");
});
test("UAE verification treats registration and scale as separate facts",()=>{
    const verified=normalizeLead({...qualified,market:"AE",employees_upper:24,uae_size_status:"micro_small",trade_scope_evidence:"official valid trading scope"});
    assert.equal(scoreLead(verified).gate,"VERIFIED");
    assert.equal(scoreLead(normalizeLead({...verified,registration_status:"unknown"})).gate,"PENDING");
});
test("ABN and LinkedIn signals cannot verify AU scale and UAE re-export needs its own record",()=>{
    const abn="https://abr.business.gov.au/ABN/View?id=88676999090";
    const linkedin="https://www.linkedin.com/company/example";
    const weak=normalizeLead({...qualified,registration_evidence:abn,employees_upper:50,employees_evidence:linkedin,
        revenue_evidence:abn,team_professional:linkedin,team_website:"https://example.com/team"});
    assert.deepEqual([scoreLead(weak).gate,scoreLead(weak).qualification],["PENDING",63]);
    assert.equal(scoreLead(normalizeLead({...qualified,revenue_evidence:abn})).gate,"PENDING");
    const uae=normalizeLead({...qualified,market:"AE",buyer_type:"re_exporter",trade_scope_evidence:"Valid general-trading license"});
    assert.equal(scoreLead(uae).gate,"PENDING");
    assert.ok(scoreLead(uae).reasons.includes("实际转口证据"));
    assert.equal(scoreLead({...uae,re_export_evidence:"Dated public export record for gift boxes"}).gate,"VERIFIED");
});
test("WhatsApp opt-in, project replies, refusals",()=>{
    const contact_channel="whatsapp",permission_evidence="retained",scope_match="yes";
    const score=(contact_basis)=>scoreLead(normalizeLead({...qualified,contact_basis,contact_channel,permission_evidence,scope_match}));
    assert.equal(score("lawful_reviewed").outreach,0);
    assert.equal(score("invited").outreach,0);
    assert.equal(score("express").outreach,100);
    assert.equal(score("inbound").outreachStatus,"仅回复当前询价");
    assert.equal(score("denied").outreachStatus,"停止触达");
});
test("contact parsing and allowed web URLs",()=>{
    assert.equal(phoneInfo("0491 570 006","AU").e164,"+61491570006");
    assert.equal(phoneInfo("٠٥٠ ١٢٣ ٤٥٦٧","AE").e164,"+971501234567");
    assert.equal(phoneInfo("+971501234567","AU").e164,"");
    assert.equal(cleanEmail("Team@EXAMPLE.COM"),"Team@example.com");
    assert.equal(safeURL("javascript:alert(1)"),"");
    assert.equal(extractBusiness("Company name: Sample\nWebsite: https://example.com\nEmail: Team@example.com\nPhone: 0491 570 006").company_name,"Sample");
});
test("CSV round trip and safer cells",()=>{
    const row=normalizeLead({...qualified,phone:"+61491570006",notes:'test, "quotes"\nnew line'});
    const csv=leadsCSV([row]);
    assert.ok(csv.includes("'+61491570006"));
    assert.equal(normalizeLead(parseCSV(csv)[0]).notes,row.notes);
    assert.equal(normalizeLead(parseCSV(csv)[0]).phone,row.phone);
    assert.throws(()=>parseCSV("wrong,columns\na,b"));
});
test("conservative duplication and denial",()=>{
    const base=normalizeLead(qualified);
    const result=mergeLeads([base],[{...qualified,contact_basis:"denied"}]);
    assert.deepEqual([result.added,result.skipped,result.leads[0].contact_basis],[0,1,"denied"]);
    assert.equal(mergeLeads([base],[{...qualified,legal_id:"different legal entity"}]).added,1);
    assert.equal(normalizeRFQ({market:"AE",title:"Box inquiry",source_url:"javascript:alert(1)"}).source_url,"");
});
test("public search catalog",()=>{
    assert.equal(catalog.searches.AU.length+catalog.searches.AE.length+catalog.platform.length,174);
    assert.equal(catalog.native.length,110);
    for(const row of [...catalog.searches.AU,...catalog.searches.AE,...catalog.platform.map(item=>item.slice(1))]){
        const [,searcher,,target,query,url]=row;
        assert.ok(target && searcher);
        assert.equal(new URL(url).searchParams.get("q"),query);
        assert.match(query,/alibaba/i);
    }
});

import {overpassQuery,osmCandidates,directoryCandidates,consolidate,toLead} from "./assets/discovery.js";

test("discovery restricts querying to predefined markets and areas",()=>{
    const q=overpassQuery("AU","Sydney","all");
    assert.match(q,/-33\.8980,151\.0740,-33\.8120,151\.1860/);
    assert.doesNotMatch(q,/55\.56/);
    assert.throws(()=>overpassQuery("raw-query","","all"));
    const raw={elements:[
        {type:"node",id:1,lat:-33.8,lon:151.16,tags:{name:"Example Gifting",shop:"gift",website:"example.com"}},
        {type:"node",id:2,lat:-33.8,lon:151.16,tags:{name:"Sephora Sydney",shop:"perfumery"}},
        {type:"node",id:3,lat:25.20,lon:55.30,tags:{name:"Dubai Gift",shop:"gift"}}
    ]};
    const rows=osmCandidates(raw,"AU","Sydney");
    assert.equal(rows.length,1);
    assert.equal(toLead({...rows[0],sources:["osm"]}).role_status,"unknown");
    assert.equal(toLead({...rows[0],sources:["osm"]}).contact_basis,"public_only");
});
test("online sources consolidate and classify unverified trade candidates",()=>{
    const dir=directoryCandidates({results:[
        {id:"one",market:"AU",city:"Sydney",name:"Example Gifting Pty Ltd",role:"corporate_gifts",category:"gift_shop",website:"example.com"},
        {id:"two",market:"AE",city:"Dubai",name:"Packaging Trading LLC",role:"packaging_importer",category:"packaging",website:""},
        {id:"peer",market:"AE",city:"Dubai",name:"Dubai Packaging Manufacturer",category:"packaging",website:""},
        {id:"head",market:"AE",city:"Dubai",name:"Huhtamaki",category:"packaging",website:""},
        {id:"tour",market:"AE",city:"Dubai",name:"Dubai Tour Packages",role:"packaging_importer",category:"tour_operator",website:""}
    ]},"AE","");
    assert.equal(dir.length,1);
    const match=consolidate(dir,"re_exporter","packaging");
    assert.equal(match.length,1);
    assert.match(match[0].detail,/待核/);
    const duplicate={...dir[0],source:"osm",name:"Packaging Trading"};
    assert.equal(consolidate([...dir,duplicate],"all","")[0].sources.length,2);
});

test("a company domain combines verified sources across aliases without merging social profiles",()=>{
    const base={market:"AU",city:"Sydney",role:"corporate_gifts",category:"gift_shop",detail:"Gifting"};
    const rows=consolidate([
        {...base,id:"map",name:"Sample Gifts Pty Ltd",website:"https://sample.test",source:"osm"},
        {...base,id:"official",city:"",name:"Sample Gifting",website:"https://www.sample.test/about",source:"website",source_url:"https://sample.test/services"},
        {...base,id:"first",name:"One",website:"https://www.instagram.com/shop-one/",source:"overture"},
        {...base,id:"second",name:"Two",website:"https://www.instagram.com/shop-two/",source:"overture"},
    ],"all","");
    assert.equal(rows.length,3);
    assert.deepEqual(rows.find(row=>row.id==="map").sources,["osm","website"]);
    assert.equal(rows.find(row=>row.id==="map").dateSources[1].url,"https://sample.test/services");
});

test("same-product factories are filtered using website, directory and map evidence",()=>{
    const excluded=new Set();
    const directory=directoryCandidates({results:[
        {id:"box-by-hand",market:"AE",city:"Dubai",name:"Box By Hand",category:"packing_supply_store",website:"https://boxbyhand.com"},
        {id:"paper",market:"AE",city:"Dubai",name:"Al Sample Paper Cartons",category:"manufacturer"},
        {id:"wholesale",market:"AE",city:"Dubai",name:"Rigid Gift Box Trading FZE",category:"packing_supply_store"},
        {id:"ambiguous",market:"AE",city:"Dubai",name:"Common Packaging",category:"packing_supply_store"},
    ]},"AE","",excluded);
    const mapped=osmCandidates({elements:[
        {id:1,type:"node",lat:25.2,lon:55.3,tags:{name:"Common Packaging LLC",craft:"packaging",description:"We manufacture paper gift boxes in-house."}},
        {id:2,type:"node",lat:25.2,lon:55.3,tags:{name:"Horizon Gift Boxes",shop:"gift",description:"We partner with factories and source from independent suppliers."}}
    ]},"AE","Dubai",excluded);
    assert.deepEqual(consolidate([...directory,...mapped],"all","",excluded).map(row=>row.name).sort(),
        ["Horizon Gift Boxes","Rigid Gift Box Trading FZE"]);
    assert.equal(factoryEvidence({name:"The Perfume Oil Factory",category:"cosmetic_products_manufacturer",
        description:"We manufacture perfume in-house. We outsource gift boxes."}),null);
    assert.equal(factoryEvidence({name:"Prestige Packaging Industries",website:"https://www.prestige-industries.fr/"}).label,"官网披露自营包装生产");
    assert.equal(factoryEvidence({name:"Bang Packaging",website:"https://bangpackaging.com.au/"}).source,"https://bangpackaging.com.au/faqs/");
    assert.equal(factoryEvidence({name:"Fábrica de Cajas Acme"}).label,"企业名称有同类生产信号");
    const previouslySaved=normalizeLead({...qualified,company_name:"Abbe Box Supply",website:"https://www.abbe.com.au/"});
    assert.equal(scoreLead(previouslySaved).gate,"PEER");
});

test("search-engine exclusions match the displayed and copyable buyer query",()=>{
    for(const engine of ["Google","Bing"]){
        const query=withFactorySearchExclusions(engine,"gift box importer", "https://example.com/?q=gift+box+importer");
        assert.match(query.query,/our own factory/);
        assert.equal(new URL(query.url).searchParams.get("q"),query.query);
    }
});

import {auditFor,officialOpen,platformToRFQ} from "./assets/purchase.mjs";
test("only a current request on the buyer's official domain enters the official filter",()=>{
    const open={
        market:"AU",name:"Sample Retail Pty Ltd",host:"example.com",url:"https://www.example.com/procurement/gift-boxes",
        status:"open",ownership:"buyer",item:"EVA insert",summary:"Suppliers invited to quote",deadline:"2026-12-30"
    };
    assert.equal(auditFor({name:"sample retail",market:"AU",website:"https://example.com"},[open]),open);
    assert.equal(auditFor({name:"sample retail",market:"AE",website:"https://example.com"},[open]),null);
    assert.equal(officialOpen(open,"2026-12-07"),true);
    assert.equal(officialOpen(open,"2027-01-01"),false);
    assert.equal(officialOpen({...open,status:"reviewed"},"2026-12-07"),false);
    assert.equal(officialOpen({...open,url:"https://marketplace.example/rfq"},"2026-12-07"),false);
    assert.equal(officialOpen({...open,item:""},"2026-12-07"),false);
});
test("public marketplace RFQ is saved with structured product and unverified availability",()=>{
    const record={reference:"123",market:"AE",platform:"TradeWheel",posted:"2026-12-01",product:"硬礼盒",quantity:"2,000 套",
        url:"https://marketplace.example/rfq/123",specs:"EVA insert",buyer:"身份待核"};
    const local=normalizeRFQ(platformToRFQ(record));
    assert.equal(local.product,"硬礼盒");
    assert.equal(local.quantity,"2,000 套");
    assert.equal(local.status,"verify");
    assert.equal(local.posted,"2026-12-01");
    assert.equal(normalizeRFQ({market:"AE",title:"Legacy record",requirements:"giftbox"}).requirements,"giftbox");
});
