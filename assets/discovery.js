import {safeURL,labels} from "./core.mjs";

export const cities = {
    AU:[
        ["Sydney","悉尼",[-34.01,150.94,-33.70,151.32]],
        ["Melbourne","墨尔本",[-38.08,144.78,-37.69,145.24]],
        ["Brisbane","布里斯班",[-27.67,152.90,-27.33,153.23]],
        ["Perth","珀斯",[-32.17,115.73,-31.79,116.08]]
    ],
    AE:[
        ["Dubai","迪拜",[24.98,54.87,25.34,55.56]],
        ["Abu Dhabi","阿布扎比",[24.26,54.27,24.61,54.68]],
        ["Sharjah","沙迦",[25.27,55.36,25.46,55.66]],
        ["Ajman","阿治曼",[25.38,55.40,25.51,55.64]]
    ]
};
export const sourceLinks = {
    osm:"https://www.openstreetmap.org/copyright",
    overture:"https://docs.overturemaps.org/attribution/"
};
const words = {
    reexport:/\bre[- ]?export(?:ers?|ing|s)?\b|إعادة التصدير/i,
    packaging:/\bpackaging\b|\bgift box|\bbox(?:es)? suppl|\bbox(?:es)? trading|تغليف|علب/i,
    corporate:/corporate gift|business gift|executive gift|custom gift|gift hamper|gifting|هدايا شركات|هدايا دعائية/i,
    promo:/promotional|brand(?:ed)? merchandise|advertising gifts|هدايا ترويجية/i,
    brand:/perfum|fragrance|oud|attar|cosmetics|skincare|jewell?ery|عطور|مجوهرات/i,
    gift:/gift|novelty|souvenir|hamper|هدايا/i,
    irrelevant:/\b(?:tour packages?|package tours?|travel service|travel agent|travel agency|tour operator|holiday packages?)\b/i,
    strict:/rigid|magnetic box|presentation box|foam insert|\bEVA\b|فوم/i,
    heads:/^(?:sephora|mecca|myer|david jones|target|kmart|woolworths|coles|boots|virgin megastore|carrefour|lul[uū]|miniso|daiso|ikea|amazon|harvey norman|l'occitane|chanel|dior|fnp|flowers and plants|marks\s*[&+]\s*spencer|jbhifi|jb hi-fi|lush|chemist warehouse|cotton on)(?:$|[\s:–,(-])/i
};
const selectedCities=(market,city)=>Object.entries(cities).flatMap(([code,entries])=>
    (market==="all"||code===market)?entries.filter(x=>!city||x[0]===city).map(([id,name,bbox])=>({market:code,id,name,bbox})):[]);
const key=(value)=>String(value??"").normalize("NFKC").toLowerCase()
    .replace(/[&+]/g," and ").replace(/\b(?:pty|ltd|llc|limited|fze|llp|fzco)\b/g," ")
    .replace(/[^\p{L}\p{N}]+/gu," ").trim();
const untrusted=(url)=>String(url??"").includes("://")?safeURL(url):safeURL(url?"https://"+url:"");
const mapTag=(value)=>typeof value==="string"?value.slice(0,600):"";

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
    if(!districts.length) throw Error("请选择澳洲或阿联酋。");
    const tag={
        corporate_gifts:"gift|promotional|hamper|gifting|هدايا",
        promo_distributor:"promo|merchandise|advertising|هدايا",
        niche_brand:"perfum|fragrance|oud|attar|skincare|jewell?ery|عطور",
        retail:"gift|souvenir|hamper|هدايا",
        packaging_importer:"packag|gift[ -]?box|boxes trading|تغليف|علب",
        re_exporter:"re[- ]?export|export|importer|international trading|تصدير"
    };
    const nameFilter=tag[role]||"";
    const shops=role==="niche_brand"?["perfumery","cosmetics","jewelry"]:role==="retail"?["gift"]:
        role==="all"?["gift","perfumery"]:[];
    return "[out:json][timeout:9];("+districts.map(({bbox})=>{
        const area="("+bbox.join(",")+")";
        const lines=shops.map(type=>'nwr["shop"="'+type+'"]'+area+';');
        if(role==="all"||role==="packaging_importer") lines.push('nwr["craft"="packaging"]'+area+';');
        if(nameFilter&&!shops.length){
            lines.push('nwr["office"="company"]["name"~"'+nameFilter+'",i]'+area+';');
            lines.push('nwr["shop"="wholesale"]["name"~"'+nameFilter+'",i]'+area+';');
        }
        return lines.join("");
    }).join("")+");out center 700;";
}
function resolveLocation(row,market,city){
    const lat=Number(row.lat??row.center?.lat);
    const lon=Number(row.lon??row.center?.lon);
    return selectedCities(market,city).find(({bbox:[south,west,north,east]})=>lat>=south&&lat<=north&&lon>=west&&lon<=east);
}
export function osmCandidates(payload, market, city) {
    return (payload?.elements||[]).flatMap(item=>{
        const tags=item.tags||{};
        const name=mapTag(tags.name||tags["name:en"]||tags.brand);
        if(!name) return [];
        const location=resolveLocation(item,market,city);
        if(!location || !["node","way","relation"].includes(item.type)) return [];
        const category=[tags.shop,tags.office,tags.craft,tags.description,tags["name:en"]].filter(x=>typeof x==="string").join(" / ");
        const role=inferRole(name,category);
        if(!role||words.heads.test(name)||words.irrelevant.test(name+" "+category.replaceAll("_"," "))) return [];
        const address=[tags["addr:housenumber"],tags["addr:street"],tags["addr:suburb"]].filter(x=>typeof x==="string").join(" ");
        return [{
            id:"osm-"+item.type+"-"+item.id,name,market:location.market,city:location.id,role,category:mapTag(category),
            website:untrusted(tags.website||tags["contact:website"]),address:mapTag(address),
            source:"osm",source_url:"https://www.openstreetmap.org/"+item.type+"/"+item.id,
            detail:words.strict.test(name+" "+category)?"有硬盒／内衬相关描述":"名称或地图分类相关"
        }];
    });
}
export function directoryCandidates(payload,market,city) {
    return (payload?.results||[]).filter(row=>row.market===market&&(!city||row.city===city)).flatMap(row=>{
        const name=mapTag(row.name);
        const category=mapTag(row.category);
        if(!name||words.heads.test(name)||words.irrelevant.test(name+" "+category.replaceAll("_"," "))) return [];
        const role=inferRole(name,category);
        if(!role||!Object.hasOwn(labels,role)) return [];
        return [{...row,id:"ov-"+row.id,name,role,website:untrusted(row.website),source:"overture",
            source_url:safeURL(row.source_url),detail:words.strict.test(name+" "+row.category)?"有硬盒／内衬相关描述":"名称或开放目录分类相关"}];
    });
}
const host=(url)=>{try{return new URL(url).hostname.replace(/^www\./i,"");}catch{return "";}};
function rank(row){
    const queryText=row.name+" "+row.category+" "+row.detail;
    const matched={corporate_gifts:15,promo_distributor:14,niche_brand:7,retail:4,packaging_importer:16,re_exporter:18};
    return (matched[row.role]||0)+(words.strict.test(queryText)?20:0)+(row.website?9:0)+(row.sources.length>1?5:0);
}
export function consolidate(rows,role,term){
    const results=new Map();
    for(const row of rows){
        const id=row.market+"|"+key(row.name)+"|"+row.city;
        const previous=results.get(id);
        if(!previous){
            results.set(id,{...row,sources:[row.source],ids:[row.id]});
        }else{
            previous.sources=[...new Set([...previous.sources,row.source])];
            previous.ids=[...new Set([...previous.ids,row.id])];
            if(!previous.website&&row.website) previous.website=row.website;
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
        const exportPossibility=role==="re_exporter"&&row.market==="AE"&&row.role==="packaging_importer"&&
            /trading|import|export|wholesale|distribution|fze|fzco|تجارة/i.test(row.name+" "+row.category);
        if(exportPossibility){
            row.role="re_exporter";
            row.detail="包装贸易线索 · 转口业务待核";
        }
        const haystack=[row.name,row.city,row.market,row.category,row.detail,labels[row.role],row.website,row.address].join(" ").toLowerCase();
        return (role==="all"||row.role===role) && tokens.every(token=>haystack.includes(token));
    };
    const ranked=[...results.values()].filter(matches).sort((a,b)=>rank(b)-rank(a)||a.name.localeCompare(b.name));
    const au=ranked.filter(row=>row.market==="AU"),ae=ranked.filter(row=>row.market==="AE");
    if(!au.length||!ae.length) return ranked;
    const first=ranked[0].market==="AU"?au:ae, second=first===au?ae:au;
    return Array.from({length:Math.max(first.length,second.length)},(_,i)=>[first[i],second[i]]).flat().filter(Boolean);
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
        notes:"自动发现 · "+(row.sources||[row.source]).map(x=>x==="osm"?"OpenStreetMap":"Overture Maps").join(" + ")+"。\n"+row.detail+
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
const mapEndpoints={
    AU:"https://ovp.dresel.systems/api-oc/interpreter",
    AE:"https://ovp.dresel.systems/api-as/interpreter"
};
export async function searchBusinesses({market,city,role,term},onIndex) {
    const args=[market,city,role];
    const cached=cache.get(args.join("|"));
    if(cached&&Date.now()-cached.at<2*60*1000) return {...cached.value,rows:consolidate(cached.value.raw,role,term),reused:true};
    const districts=selectedCities(market,city);
    const codes=[...new Set(districts.map(row=>row.market))];
    const endpoints=codes.map(code=>requestJSON(new URL("./business-"+code+".json",import.meta.url),{cache:"no-store"},9000)
        .then(payload=>({source:"overture",rows:directoryCandidates(payload,code,city),release:payload.release})));
    // The directory covers every selected metro. Keep the public map lookup bounded to
    // the selected city, or the first metro in each market for a multi-city search.
    const mapCities=codes.map(code=>city || cities[code][0][0]);
    const osm=Promise.allSettled(codes.map((code,i)=>{
        const mapCity=mapCities[i];
        const query=overpassQuery(code,mapCity,role);
        return requestJSON(mapEndpoints[code]+"?data="+encodeURIComponent(query),{cache:"no-store"},12000).then(payload=>{
            if(payload.remark&&!payload.elements?.length) throw Error("查询服务稍后可用");
            return {source:"osm",rows:osmCandidates(payload,code,mapCity),timestamp:payload.osm3s?.timestamp_osm_base};
        });
    }));
    function unwrap(result,source,code=""){
        if(result.status!=="fulfilled") return [{source,code,ok:false,count:0},[]];
        const {rows,release,timestamp}=result.value;
        return [{source,code,ok:true,count:rows.length,release,timestamp},rows];
    }
    const index=await Promise.allSettled(endpoints);
    const notices=[];
    let raw=[];
    index.forEach((result,i)=>{
        const [notice,businesses]=unwrap(result,"overture",codes[i]);
        notices.push(notice);
        raw=raw.concat(businesses);
    });
    if(notices.some(item=>item.ok)) onIndex?.({
        rows:consolidate(raw,role,term),notices:[...notices,...codes.map((code,i)=>({source:"osm",code,city:mapCities[i],pending:true}))]
    });
    (await osm).forEach((result,i)=>{
        const [notice,businesses]=unwrap(result,"osm",codes[i]);
        notices.push({...notice,city:mapCities[i]});
        raw=raw.concat(businesses);
    });
    const value={raw,notices,time:new Date().toISOString()};
    if(notices.some(notice=>notice.ok)) cache.set(args.join("|"),{at:Date.now(),value});
    return {...value,rows:consolidate(raw,role,term),reused:false};
}
