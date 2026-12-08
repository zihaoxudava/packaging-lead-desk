import {safeURL,labels} from "./core.mjs";
import {factoryEvidence,groupEvidence} from "./factory.mjs";
import {matchesShopScene} from "./shop-scenes.mjs";

import {cities,markets,inMarket,mapEndpoint} from "./geography.mjs";
import worldIndex from "./world-index.mjs";
export {cities};
export const sourceLinks = {
    osm:"https://www.openstreetmap.org/copyright",
    overture:"https://docs.overturemaps.org/attribution/"
};
const words = {
    reexport:/\bre[- ]?export(?:ers?|ing|s)?\b|إعادة التصدير/i,
    packaging:/\bpackaging\b|\bgift box|\bbox(?:es)? suppl|\bbox(?:es)? trading|verpackung|emballage|empaque|embalagem|包装|포장|パッケージ|تغليف|علب/i,
    corporate:/corporate gift|business gift|executive gift|custom gift|gift hamper|gifting|gift basket|cadeaux d.entreprise|werbegeschenk|regalos corporativos|brindes corporativos|企業ギフト|企业礼品|هدايا شركات|هدايا دعائية/i,
    promo:/promotional|brand(?:ed)? merchandise|custom merch|advertising gifts|هدايا ترويجية/i,
    brand:/perfum|fragrance|oud|attar|cosmetics|skincare|jewell?ery|candle|chocolat(?:e|ier)|handmade soap|عطور|مجوهرات|شموع|شوكولاتة/i,
    gift:/gift|novelty|souvenir|hamper|geschenk|cadeau|regalo|presente|礼品|ギフト|선물|هدايا/i,
    box:/gift box|rigid box|presentation box|geschenkbox|coffret cadeau|caja(?:s)? de regalo|caixa de presente|礼盒|ギフトボックス|선물 상자|علبة هدايا|علب هدايا/i,
    irrelevant:/\b(?:tour packages?|package tours?|travel service|travel agent|travel agency|tour operator|holiday packages?)\b/i,
    strict:/rigid box|rigid gift|magnetic box|presentation box|foam insert|\bEVA (?:foam|insert)\b|فوم/i,
    heads:/^(?:sephora|mecca|myer|david jones|target|kmart|woolworths|coles|boots|virgin megastore|carrefour|lul[uū]|miniso|daiso|ikea|amazon|harvey norman|l'occitane|chanel|dior|fnp|alibaba|made[ -]in[ -]china|temu|shein|walmart|costco|walgreens|cvs|dollar tree|dollar general|tj maxx|tjx|tesco|sainsbury|john lewis|harrods|primark|flowers and plants|marks\s*[&+]\s*spencer|jbhifi|jb hi-fi|lush|chemist warehouse|cotton on)(?:$|[\s:–,(-])/i
};
const selectedCities=(market,city)=>Object.entries(cities).flatMap(([code,entries])=>
    inMarket(market,code)?entries.filter(x=>!city||x[0]===city).map(([id,name,bbox])=>({market:code,id,name,bbox})):[]);
const key=(value)=>String(value??"").normalize("NFKC").toLowerCase()
    .replace(/[&+]/g," and ").replace(/\b(?:pty|ltd|llc|limited|fze|llp|fzco)\b/g," ")
    .replace(/[^\p{L}\p{N}]+/gu," ").trim();
const untrusted=(url)=>String(url??"").includes("://")?safeURL(url):safeURL(url?"https://"+url:"");
const blockedSupplier=(name,website)=>words.heads.test(name)||groupEvidence(website)||
    /^bloomex\b/i.test(name)||
    /\b(?:huhtam[aä]ki|acme printing\s*(?:&|and)\s*packaging|westrock|smurfit kappa|international paper|graphic packaging international|amcor|sonoco|mondi|the body shop|sanrio|pok[eé]mon center|7[\s-]eleven)\b|セブン[‐－-]?イレブン|日比谷花壇|アカチャンホンポ|^dan\s*[+-]\s*dan/i.test(name)||
    /(?:^|\.)(?:alibaba\.com|made-in-china\.com|1688\.com|aliexpress\.com|huhtamaki\.com|acmelk\.com|sej\.co\.jp|sanrio\.co\.jp|cn)$/.test(host(website));
const mapTag=(value)=>typeof value==="string"?value.slice(0,600):"";
const companyKey=(market,name)=>market+"|"+key(name);
function excludeFactory(company,excluded){
    if(!factoryEvidence(company)) return false;
    excluded?.add(companyKey(company.market,company.name));
    return true;
}

export function inferRole(name, subject=""){
    const string=name+" "+subject.replaceAll("_"," ");
    if(words.reexport.test(string)) return "re_exporter";
    if(words.corporate.test(string)) return "corporate_gifts";
    if(words.promo.test(string)) return "promo_distributor";
    if(words.packaging.test(string)) return "packaging_importer";
    if(words.brand.test(string)) return "niche_brand";
    if(words.gift.test(string)) return "retail";
    return "";
}

export function overpassQuery(market,city,role) {
    const districts=selectedCities(market,city);
    if(!districts.length) throw Error("请选择一个有地图覆盖的国家或城市。");
    const tags={
        corporate_gifts:['["shop"="gift"]','["office"="company"]'],
        promo_distributor:['["office"="advertising_agency"]','["office"="company"]'],
        niche_brand:['["shop"="perfumery"]','["shop"="cosmetics"]','["shop"="jewelry"]','["shop"="candles"]','["shop"="chocolate"]'],
        retail:['["shop"="gift"]'],
        packaging_importer:['["craft"="packaging"]','["shop"="wholesale"]','["office"="company"]'],
        re_exporter:['["shop"="wholesale"]','["office"="company"]'],
        all:['["shop"="gift"]','["shop"="perfumery"]','["shop"="candles"]','["shop"="chocolate"]','["craft"="packaging"]']
    };
    return "[out:json][timeout:8];("+districts.map(({bbox:[south,west,north,east]})=>{
        // One small city-center request keeps the public provider responsive.
        const lat=(south+north)/2,lon=(west+east)/2;
        const area="("+[Math.max(south,lat-.043),Math.max(west,lon-.056),Math.min(north,lat+.043),Math.min(east,lon+.056)]
            .map(value=>value.toFixed(4)).join(",")+")";
        return (tags[role]||tags.all).map(tag=>"node"+tag+area+";").join("");
    }).join("")+");out meta 420;";
}
function resolveLocation(row,market,city){
    const lat=Number(row.lat??row.center?.lat);
    const lon=Number(row.lon??row.center?.lon);
    return selectedCities(market,city).find(({bbox:[south,west,north,east]})=>lat>=south&&lat<=north&&lon>=west&&lon<=east);
}
export function osmCandidates(payload, market, city, excluded) {
    return (payload?.elements||[]).flatMap(item=>{
        const tags=item.tags||{};
        const name=mapTag(tags.name||tags["name:en"]||tags.brand);
        if(!name) return [];
        const location=resolveLocation(item,market,city);
        if(!location || !["node","way","relation"].includes(item.type)) return [];
        const category=[tags.shop,tags.office,tags.craft,tags["name:en"]].filter(x=>typeof x==="string").join(" / ");
        const description=mapTag(tags.description||tags["description:en"]);
        const role=inferRole(name,category)||inferRole(name,description);
        const website=untrusted(tags.website||tags["contact:website"]);
        if(excludeFactory({name,website,market,category:tags.craft||tags.shop||tags.office||category,
            description,industrial:tags.industrial},excluded)) return [];
        if(!role||blockedSupplier(name,website)||words.irrelevant.test(name+" "+category.replaceAll("_"," ")+" "+description)) return [];
        const address=[tags["addr:housenumber"],tags["addr:street"],tags["addr:suburb"]].filter(x=>typeof x==="string").join(" ");
        return [{
            id:"osm-"+item.type+"-"+item.id,name,market:location.market,city:location.id,role,category:mapTag(category),
            website,address:mapTag(address),
            source:"osm",source_url:"https://www.openstreetmap.org/"+item.type+"/"+item.id,sourceDate:mapTag(item.timestamp),
            detail:words.strict.test(name+" "+category)?"有硬盒／内衬相关描述":"名称或地图分类相关"
        }];
    });
}
export function directoryCandidates(payload,market,city,excluded) {
    return (payload?.results||[]).filter(row=>row.market===market&&(!city||row.city===city)).flatMap(row=>{
        const name=mapTag(row.name);
        const category=mapTag(row.category);
        const website=untrusted(row.website);
        if(!name||excludeFactory({name,website,market,category,description:mapTag(row.description)},excluded)||
            blockedSupplier(name,website)||words.irrelevant.test(name+" "+category.replaceAll("_"," "))) return [];
        const role=inferRole(name,category)||row.role;
        if(!role||!Object.hasOwn(labels,role)) return [];
        return [{...row,id:"ov-"+row.id,name,role,website,source:"overture",sourceVersion:mapTag(payload.release),
            source_url:safeURL(row.source_url),detail:words.strict.test(name+" "+row.category)?"有硬盒／内衬相关描述":"名称或开放目录分类相关"}];
    });
}
const host=(url)=>{try{return new URL(url).hostname.replace(/^www\./i,"");}catch{return "";}};
const sharedHosts=/(?:^|\.)(?:facebook\.com|instagram\.com|linkedin\.com|google\.com|linktr\.ee|wixsite\.com|wordpress\.com|weebly\.com|square\.site|carrd\.co|blogspot\.com|etsy\.com|amazon\.com|ebay\.com|tiktok\.com|yelp\.com|tripadvisor\.com|bdazzil\.ae)$/i;
function evidenceCandidates({auto,shortlist,customs,shops},market,city,excluded){
    const rows=[];
    const add=(row,source,proof,checked,detail)=>{
        const website=safeURL(row.website);
        const name=mapTag(row.name).split(/\s+[-|]\s+/)[0];
        if(!website||!name||!inMarket(market,row.market)||city&&row.city!==city||!Object.hasOwn(labels,row.role)) return;
        if(blockedSupplier(name,website)||excludeFactory({name,website,market:row.market},excluded)) return;
        rows.push({id:source+"-"+(row.id||row.host),name,market:row.market,city:row.city||"",role:row.role,website,
            detail:mapTag(detail),source,source_url:safeURL(proof?.url||website),sourceDate:proof?.posted||"",
            checkedAt:checked||"",indexAddedAt:row.firstSeenAt||""});
    };
    for(const row of auto?.leads||[]){
        if(!["fit","sourcing","request_review"].includes(row.state)||row.facts?.factory||row.facts?.group) continue;
        const proof=row.facts?.procurement||row.facts?.sourcing||row.facts?.application;
        add(row,"website",proof,row.checkedAt,proof?.excerpt||"已检查官网");
    }
    for(const row of shortlist?.companies||[]) add(row,"website",{url:row.profile,posted:row.posted},row.checked||shortlist.checked,row.fit);
    for(const row of shops?.shops||[]){
        const site=host(row.website);
        const original=rows.length;
        add({...row,host:site,role:row.scene==="gifting"?"corporate_gifts":"niche_brand"},"website",{url:row.website},shops.checked,row.evidence);
        if(rows.length>original) rows.at(-1).shopScene=row.scene;
    }
    for(const row of customs?.imports||[]) add({...row,website:row.contactUrl,role:inferRole(row.name,row.fit||"")||"niche_brand"},
        "customs",{url:row.record},row.checked||customs.customsChecked,`历史进口：${row.months||""} · ${row.fit||""}`);
    return rows;
}
function rank(row){
    const queryText=row.name+" "+row.category+" "+row.detail;
    const matched={corporate_gifts:15,promo_distributor:14,niche_brand:7,retail:4,packaging_importer:16,re_exporter:18};
    return (matched[row.role]||0)+(words.box.test(queryText)?30:0)+(words.strict.test(queryText)?12:0)+(row.website?9:0)+(row.sources.length>1?5:0);
}
export function consolidate(rows,role,term,excluded=new Set()){
    const results=new Map();
    const ordered=[...rows].sort((a,b)=>Number(Boolean(b.website))-Number(Boolean(a.website)));
    const locateName=new Map();
    for(const row of ordered){
        const company=companyKey(row.market,row.name);
        if(excluded.has(company)) continue;
        const domain=host(row.website);
        const hasCompanyHost=domain&&!sharedHosts.test(domain);
        const local=company+"|"+row.city;
        const id=hasCompanyHost?row.market+"|"+domain:locateName.get(local)||local;
        const previous=results.get(id);
        const evidenceDate={source:row.source,date:row.sourceDate||"",version:row.sourceVersion||"",checked:row.checkedAt||"",url:row.source_url||""};
        if(hasCompanyHost&&!locateName.has(local)) locateName.set(local,id);
        if(!previous){
            results.set(id,{...row,sources:[row.source],ids:[row.id],dateSources:[evidenceDate]});
        }else{
            previous.sources=[...new Set([...previous.sources,row.source])];
            previous.ids=[...new Set([...previous.ids,row.id])];
            if(!previous.dateSources.some(item=>item.source===evidenceDate.source&&item.date===evidenceDate.date&&item.version===evidenceDate.version&&item.url===evidenceDate.url)) previous.dateSources.push(evidenceDate);
            if(!previous.indexAddedAt&&row.indexAddedAt)previous.indexAddedAt=row.indexAddedAt;
            if(!previous.website&&row.website) previous.website=row.website;
            if(!previous.city&&row.city) previous.city=row.city;
            if(!previous.category&&row.category) previous.category=row.category;
            if(row.shopScene){previous.shopScene=row.shopScene;previous.detail=row.detail;}
            if(!previous.address&&row.address) previous.address=row.address;
            if(!previous.source_url&&row.source_url) previous.source_url=row.source_url;
            if((previous.role==="retail"||previous.role==="niche_brand")&& !["retail","niche_brand"].includes(row.role)){
                previous.role=row.role;
                previous.category=row.category;
                previous.detail=row.detail;
            }
        }
    }
    const tokens=String(term??"").toLowerCase().trim().split(/\s+/).filter(Boolean);
    const matches=(row)=>{
        const exportPossibility=role==="re_exporter"&&row.role==="packaging_importer"&&
            /trading|import|export|wholesale|distribution|fze|fzco|تجارة/i.test(row.name+" "+row.category);
        if(exportPossibility){
            row.role="re_exporter";
            row.detail="包装贸易线索 · 转口业务待核";
        }
        const haystack=[row.name,row.city,row.market,row.category,row.detail,labels[row.role],row.website,row.address].join(" ").toLowerCase();
        return (role==="all"||row.role===role) && tokens.every(token=>haystack.includes(token));
    };
    const ranked=[...results.values()].filter(matches).sort((a,b)=>rank(b)-rank(a)||a.name.localeCompare(b.name));
    const boxes=[];
    const others=[];
    for(const record of ranked){
        const band=words.box.test(record.name+" "+record.category)?boxes:others;
        band.push(record);
    }
    return [...balanceMarkets(boxes),...balanceMarkets(others)];
}
function balanceMarkets(rows){
    const groups=new Map();
    for(const row of rows){
        if(!groups.has(row.market)) groups.set(row.market,[]);
        groups.get(row.market).push(row);
    }
    if(groups.size<2) return rows;
    const queues=[...groups.values()];
    const result=[];
    for(let index=0;queues.length;index++){
        for(const queue of queues) result.push(queue[index]);
        for(let position=queues.length-1;position>=0;position--){
            if(queues[position].length===index+1) queues.splice(position,1);
        }
    }
    return result;
}
export function indexSourceURL(row){
    const city=(cities[row.market]||[]).find(entry=>entry[0]===row.city)?.[0]||"";
    return row.source_url || (
        Number.isFinite(row.lat)&&Number.isFinite(row.lon)?"https://www.openstreetmap.org/?mlat="+encodeURIComponent(row.lat)+"&mlon="+encodeURIComponent(row.lon)+"#map=16/"+row.lat+"/"+row.lon:
        "https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(row.name+" "+city));
}
export function toLead(row){
    const isSameOrigin=host(row.website)&&host(row.website)===host(row.source_url);
    return {
        id:"discovery-"+row.id,company_name:row.name,market:row.market,buyer_type:row.role,
        city:row.city,website:row.website,source_url:isSameOrigin?"":indexSourceURL(row),
        role_status:"unknown",contact_basis:"public_only",fit:8,contact:3,
        source_date:row.sourceDate||row.dateSources?.find(item=>item.date)?.date||"",
        source_version:row.sourceVersion||row.dateSources?.find(item=>item.version)?.version||"",
        checked_at:row.checkedAt||"",
        notes:"自动发现 · "+(row.sources||[row.source]).map(x=>({osm:"OpenStreetMap",overture:"Overture Maps",website:"官网证据",customs:"海关资料"})[x]||x).join(" + ")+"。\n"+row.detail+
            "。待核登记、规模、采购意图、企业归属和沟通授权。\n"+(row.address||"")
    };
}

async function requestJSON(url,init,timeout){
    const abort=new AbortController();
    const timer=setTimeout(()=>abort.abort(),timeout);
    try{
        const response=await fetch(url,{...init,signal:abort.signal});
        if(!response.ok) throw Error("HTTP "+response.status);
        return await response.json();
    } finally { clearTimeout(timer); }
}
const cache=new Map();
const failureReason=error=>error?.name==="AbortError"?"读取超时":String(error?.message||"连接失败").slice(0,120);
function independentRows(rows,scene) {
    if(!scene)return rows;
    return rows.filter(row=>row.website&&!sharedHosts.test(host(row.website))&&
        ["niche_brand","corporate_gifts","retail"].includes(row.role)&&
        (row.shopScene?scene==="all"||row.shopScene===scene:
            matchesShopScene(scene,[row.name,row.category,row.detail].join(" ").replaceAll("_"," "))));
}
const legacyIndex = [
    {file:"business-AU.json",markets:["AU"],label:"澳大利亚"},
    {file:"business-AE.json",markets:["AE"],label:"阿联酋"},
];
export async function searchBusinesses({market,city,role,term,scene},onIndex) {
    if(market==="CN") return {rows:[],notices:[]};
    const args=[market,city,role].join("|");
    const cached=cache.get(args);
    if(cached&&Date.now()-cached.at<2*60*1000){
        return {...cached.value,rows:independentRows(consolidate(cached.value.raw,role,term,cached.value.excluded),scene),reused:true};
    }
    const files=[...legacyIndex,...worldIndex].filter(file=>file.markets.some(code=>inMarket(market,code)));
    const country=Object.hasOwn(markets,market);
    const mapCity=country?(city||cities[market]?.[0]?.[0]||""):"";
    const excluded=new Set();
    const mapSearch=mapCity?Promise.allSettled([requestJSON(
        mapEndpoint(market)+"?data="+encodeURIComponent(overpassQuery(market,mapCity,role)),
        {cache:"no-store"},16000).then(payload=>{
            if(payload.remark&&!payload.elements?.length) throw Error("地图稍后可用");
            const checkedAt=new Date().toISOString();
            return {rows:osmCandidates(payload,market,mapCity,excluded).map(row=>({...row,checkedAt})),timestamp:payload.osm3s?.timestamp_osm_base};
        })
    ]):Promise.resolve([]);
    const extra=[
        {file:"auto-leads.json",key:"auto",source:"website",label:"自动核查"},
        {file:"shortlist.json",key:"shortlist",source:"website",label:"重点复核"},
        {file:"market-brief.json",key:"customs",source:"customs",label:"已核进口"},
        {file:"shop-prospects.json",key:"shops",source:"website",label:"独立站小商家"},
    ];
    const read=file=>requestJSON(new URL("./"+file.file,import.meta.url),{cache:"no-store"},13000);
    const [replies,supplemental]=await Promise.all([Promise.allSettled(files.map(read)),Promise.allSettled(extra.map(read))]);
    const notices=[];
    let raw=[];
    replies.forEach((response,i)=>{
        const file=files[i];
        if(response.status!=="fulfilled"){
            notices.push({source:"overture",label:country?"":file.label,code:country?market:"",ok:false,count:0,error:failureReason(response.reason)});
            return;
        }
        const payload=response.value;
        const checkedAt=new Date().toISOString();
        const list=file.markets.filter(code=>inMarket(market,code)).flatMap(code=>directoryCandidates(payload,code,city,excluded)).map(row=>({...row,checkedAt}));
        raw=raw.concat(list);
        notices.push({source:"overture",label:country?"":file.label,code:country?market:"",ok:true,count:list.length,release:payload.release});
    });
    supplemental.forEach((response,i)=>{
        const file=extra[i];
        const ok=response.status==="fulfilled";
        const rows=ok?evidenceCandidates({[file.key]:response.value},market,city,excluded):[];
        raw=raw.concat(rows);
        notices.push({source:file.source,label:file.label,ok,count:rows.length,timestamp:ok?(response.value.batch?.when||response.value.customsChecked||response.value.checked):"",error:ok?"":failureReason(response.reason)});
    });
    if(mapCity&&notices.some(item=>item.ok)){
        onIndex?.({rows:independentRows(consolidate(raw,role,term,excluded),scene),notices:[...notices,{source:"osm",code:market,city:mapCity,pending:true}],time:new Date().toISOString()});
    }
    const [map]=await mapSearch;
    if(map){
        const ok=map.status==="fulfilled";
        const mapData=ok?map.value:{rows:[]};
        raw=raw.concat(mapData.rows);
        notices.push({source:"osm",code:market,city:mapCity,ok,count:mapData.rows.length,timestamp:mapData.timestamp,error:ok?"":failureReason(map.reason)});
    }
    const value={raw,notices,excluded,time:new Date().toISOString()};
    if(notices.some(notice=>notice.ok)) cache.set(args,{at:Date.now(),value});
    return {...value,rows:independentRows(consolidate(raw,role,term,excluded),scene),reused:false};
}
