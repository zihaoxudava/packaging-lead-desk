import catalog from "./catalog.js";
import {countryChoices,scopeChoices,inMarket,marketEnglish,scopeName} from "./geography.mjs";
import {globalSearchTemplates,globalNative} from "./world-templates.mjs";
import {shopScenes,shopSearchLinks} from "./shop-scenes.mjs";
import {factoryEvidence,groupEvidence,withFactorySearchExclusions} from "./factory.mjs";
import {auditFor,officialOpen,platformToRFQ} from "./purchase.mjs";
import {cities, sourceLinks, searchBusinesses, indexSourceURL, toLead} from "./discovery.js";
import {markets, labels, basisLabels, channelLabels, stages, pointOptions, safeURL, scoreLead, phoneInfo,
    normalizeLead, normalizeRFQ, mergeLeads, parseCSV, leadsCSV, extractBusiness} from "./core.mjs";

const $=(s)=>document.querySelector(s);
const view=$("#view");
const panel=$("#panel");
const storeKey="packaging-lead-desk-2026-v1";
const routes={
    smart:["◎","自动获客"],shops:["◇","独立站小商家"],rfq:["▤","采购需求"],signals:["◇","展会商会与海关"],leads:["▦","已存线索"],
    search:["⌕","补充搜索"],home:["▦","总览"],guide:["◇","使用手册"]
};
const defaults={market:"US",leadMarket:"all",leadStage:"all",leadText:"",searchKind:"live",engine:"all",buyer:"all",term:"",rfqMarket:"all",rfqText:"",rfqTab:"public",rfqInsert:"all",rfqAge:"all",rfqSource:"all",smartMarket:"all",smartType:"auto",smartAge:"all",signalTab:"markets",signalMarket:"all",shopMarket:"all",shopScene:"all"};
const rfqStates={verify:"待核",open:"确认开放",quoted:"已报价",closed:"已归档"};
const gateLabels={PENDING:"待核",VERIFIED:"已核合格",EXCLUDE:"排除",PEER:"同行"};
const pointLabels={fit:"行业匹配",demand:"采购需求",contact:"联系完整",activity:"经营活跃",buyer_role:"采购角色"};
const filters={...defaults};
const discover={market:"all",city:"",role:"all",term:"",scene:"",result:null,busy:false,demandOnly:false,newOnly:false,limit:24,chosen:new Set(),issue:""};
let route="smart", toastTimer, storageIssue=false;
const esc=(value)=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
const values=(obj)=>Object.entries(obj);
const external=(url,label,classes="button secondary compact")=>safeURL(url)?
    '<a class="'+classes+'" href="'+esc(safeURL(url))+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>':"";
const action=(name,label,classes="button",key="")=>'<button class="'+classes+'" type="button" data-action="'+name+'"'+(key?' data-key="'+esc(key)+'"':"")+'>'+esc(label)+'</button>';
function restore() {
    try{
        const raw=localStorage.getItem(storeKey);
        if(!raw) return {leads:[],rfqs:[]};
        const value=JSON.parse(raw);
        return {leads:(value.leads||[]).map(normalizeLead).filter(Boolean),rfqs:(value.rfqs||[]).map(normalizeRFQ).filter(Boolean)};
    }catch{storageIssue=true;return {leads:[],rfqs:[]};}
}
let data=restore();
function persist(next){
    try{localStorage.setItem(storeKey,JSON.stringify(next));}
    catch{toast("浏览器存储不可写。请保留已有备份或为本站开启存储。");return false;}
    data=next;
    if(!panel.open) render(false);
    return true;
}
function toast(text){
    const el=$("#toast");
    el.textContent=text; el.classList.add("show");
    clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove("show"),2800);
}
function nav(){
    const links=Object.entries(routes).filter(([id])=>!["home","guide"].includes(id)).map(([id,[icon,label]])=>'<a class="nav-link" href="#'+id+'" '+(id===route?'aria-current="page"':"")+'><span class="nav-icon" aria-hidden="true">'+icon+'</span><span>'+label+'</span></a>').join("");
    $("#desktop-nav").innerHTML=links;
    $("#mobile-nav").innerHTML=links;
    $("#location-label").textContent=routes[route][1];
}
function header(title,desc,controls=""){return '<div class="page-heading"><div><h1>'+title+'</h1><p class="subtitle">'+desc+'</p></div>'+(controls?'<div class="actions">'+controls+'</div>':"")+'</div>';}
const empty=(title,description,control="")=>'<div class="empty"><h2>'+title+'</h2><p>'+description+'</p>'+(control?'<div>'+control+'</div>':"")+'</div>';
const badge=(name,status="")=>'<span class="badge '+status+'">'+esc(name)+'</span>';
const marketBadge=(market)=>'<span class="code-label '+(market==="AE"?"ae":"")+'">'+esc(markets[market])+'</span>';
const match=(needle,...parts)=>!needle||parts.join(" ").toLowerCase().includes(needle.trim().toLowerCase());
function select(name, options, val, title, isFilter=false) {
    return '<select '+(isFilter?'data-filter="':'name="')+name+'" aria-label="'+esc(title)+'">'+options.map(([key,label])=>
        '<option value="'+esc(key)+'" '+(String(val??"")===String(key)?"selected":"")+'>'+esc(label)+'</option>').join("")+'</select>';
}
const filterSelect=(name,options,title)=>select(name,options,filters[name],title,true);
const filterInput=(name,hint)=>'<label class="search-field"><input type="search" placeholder="'+esc(hint)+'" aria-label="'+esc(hint)+'" data-filter="'+name+'" value="'+esc(filters[name])+'"></label>';
const controls=(arr)=>'<div class="filters">'+arr.join("")+'</div>';
function tabs(name,options){return '<div class="tabs">'+options.map(([key,label])=>'<button class="tab" data-action="tab" data-filter-name="'+name+'" data-key="'+key+'" aria-pressed="'+(filters[name]===key)+'">'+label+'</button>').join("")+'</div>';}
function scoreTile(label,val,good=false){return '<div class="score '+(good?"good":"")+'">'+label+'<strong>'+val+'</strong></div>';}
function scores(value){return '<div class="record-scores">'+scoreTile("合格",value.qualification,value.gate==="VERIFIED")+scoreTile("开发",value.priority,value.segment==="优质买家")+scoreTile("触达",value.outreach,value.outreach===100)+'</div>';}
const stat=(label,value,link)=>'<a class="stat" href="#'+link+'"><span>'+label+'</span><strong>'+value+'</strong></a>';
function home() {
    const all=data.leads.map(lead=>[lead,scoreLead(lead)]);
    const ready=all.filter(([,score])=>score.gate==="VERIFIED"&&score.segment==="优质买家"&&score.outreach===100);
    const due=all.filter(([lead])=>lead.next_date&&lead.stage!=="closed").sort((a,b)=>a[0].next_date.localeCompare(b[0].next_date)).slice(0,4);
    return '<section class="hero"><div class="hero-text"><h1>包装获客工作台</h1><p>在全球找定制礼品盒买家。选国家、城市或大洲联网搜索，按需求筛选后加入台账。</p><div class="actions"><a class="button inverse" href="#smart">精准客户</a><a class="button outline-white" data-action="search-now" href="#search">一键联网搜索</a></div></div><div class="hero-map" aria-hidden="true"><span class="ring"></span><span class="ring"></span><span class="ring"></span><span class="ring"></span><strong class="node">EU · 欧洲</strong><strong class="node">AS · 亚洲</strong></div></section>'+
        '<div class="metrics">'+stat("企业线索",all.length,"leads")+stat("已核合格",all.filter(([,s])=>s.gate==="VERIFIED").length,"leads")+stat("可优先触达",ready.length,"leads")+stat("跟踪询价",data.rfqs.filter(r=>r.status!=="closed").length,"rfq")+'</div>'+
        '<div class="home-grid"><section class="section"><div class="section-head"><h2>按市场开始</h2><a class="text-button" href="#search">查看搜索库</a></div><div class="market-grid">'+
        [['all','全球','浏览多国商业目录中的定制礼品盒线索。'],['US','美国','查定制礼盒、促销品及消费品牌的包装渠道。'],
         ['GB','英国','查企业礼赠、香氛与小型零售品牌。'],['DE','德国','查礼盒包装和定制印刷渠道。'],
         ['AU','澳大利亚','查企业礼品和独立香氛品牌。'],['AE','阿联酋','查礼赠、香氛包装及转口渠道。']].map(([code,name,desc])=>
            '<a class="market-card" href="#search" data-action="market-search" data-key="'+code+'"><span class="code-label '+(code==="AE"?"ae":"")+'">'+(code==="all"?"全球":code)+'</span><h3>'+name+'</h3><p>'+desc+'</p></a>').join("")+
        '</div></section><section class="section"><div class="section-head"><h2>待跟进</h2><a class="text-button" href="#leads">管理线索</a></div>'+
        (due.length?'<div class="list">'+due.map(([lead,s])=>'<div class="card"><button class="company-btn" data-action="edit-lead" data-key="'+esc(lead.id)+'">'+esc(lead.company_name)+'</button><div class="record-meta">'+esc(lead.next_date)+' · '+esc(lead.next_step||s.outreachStatus)+'</div></div>').join("")+'</div>':
            '<div class="home-empty"><p>暂无已设置日期的线索。可新增企业，或导入现有台账。</p>'+action("backup","打开导入","text-button")+'</div>')+'</section></div>';
}
function leadRows(){
    const rows=data.leads.map(lead=>[lead,scoreLead(lead)]).filter(([lead,score])=>
        inMarket(filters.leadMarket,lead.market)&&
        (filters.leadStage==="all"||lead.stage===filters.leadStage||score.gate===filters.leadStage)&&
        match(filters.leadText,lead.company_name,lead.city,lead.email,lead.notes,labels[lead.buyer_type]));
    rows.sort((a,b)=>b[1].priority-a[1].priority||b[1].qualification-a[1].qualification||a[0].company_name.localeCompare(b[0].company_name,"zh"));
    if(!rows.length) return empty(data.leads.length?"没有匹配线索":"企业线索为空",
        data.leads.length?"更改搜索词、市场或状态。":"新增一个客户，或导入自己的 JSON／CSV。",action(data.leads.length?"reset-leads":"new-lead",data.leads.length?"清空筛选":"新增线索"));
    return '<p class="result-count">显示 '+rows.length+' 家企业</p><div class="list">'+rows.map(([lead,s])=>{
        const marker=s.gate==="VERIFIED"?"good":s.gate==="PENDING"?"warn":"bad";
        return '<article class="card record"><div><button class="company-btn" data-action="edit-lead" data-key="'+esc(lead.id)+'">'+esc(lead.company_name)+'</button><div class="record-meta">'+esc(markets[lead.market])+' · '+esc(labels[lead.buyer_type]||"类型待定")+(lead.city?' · '+esc(lead.city):"")+'</div><div class="record-meta">'+badge(gateLabels[s.gate],marker)+' '+badge(stages[lead.stage])+' '+esc(s.outreachStatus)+'</div></div>'+
            scores(s)+'<p class="record-meta">来源日期 '+esc(sourceDate(lead.source_date))+' · 检索／核验 '+esc(sourceDate(lead.checked_at))+(lead.source_version?' · 目录版本 '+esc(lead.source_version):'')+'</p><div class="actions">'+action("edit-lead","查看与编辑","button secondary compact",lead.id)+external(lead.website,"官网")+'</div></article>';
    }).join("")+'</div>';
}
function leads(){return header("企业线索","三张评分分别判断合格、开发优先级和触达依据。",action("new-lead","＋ 新增")+
    action("extract","文本提取","button secondary"))+controls([filterInput("leadText","搜索公司、城市或备注"),filterSelect("leadMarket",scopeChoices(),"市场"),filterSelect("leadStage",[["all","所有状态"],...values(stages),...values(gateLabels)],"状态")])+'<div id="rows">'+leadRows()+'</div>';}
function marketPortals(market){
    if(market!=="AU"&&market!=="AE"){
        const location=marketEnglish(market);
        return [["地图补查","https://www.google.com/maps/search/?api=1&query="+encodeURIComponent("gift box suppliers "+location)],
            ["公开询价","https://www.tradewheel.com/buyers/gift-boxes/"],["LinkedIn","https://www.linkedin.com/search/results/companies/"]];
    }
    return market==="AU"?
        [["ABN Lookup","https://abr.business.gov.au/"],["Yellow Pages","https://www.yellowpages.com.au/"],["APPA","https://appa.com.au/"],["Google Maps","https://www.google.com/maps/search/corporate+gifts+Sydney/"]]:
        [["Dubai 牌照","https://app.invest.dubai.ae/search-license"],["UAE Yellow Pages","https://www.yellowpages.ae/"],["DMCC 名录","https://dmcc.ae/business-directory"],["TradeWheel","https://www.tradewheel.com/buyers/gift-boxes/uae/"]];
}
const nativeLinks={
    "LinkedIn 职务":"https://www.linkedin.com/search/results/people/","Facebook 群组":"https://www.facebook.com/search/groups/","Facebook 企业主页":"https://www.facebook.com/",
    Instagram:"https://www.instagram.com/","Yellow Pages AU":"https://www.yellowpages.com.au/","White Pages AU":"https://www.whitepages.com.au/",
    Hotfrog:"https://www.hotfrog.com.au/",IndustrySearch:"https://www.industrysearch.com.au/directory",PureLocal:"https://www.purelocal.com.au/", "Local.com.au":"https://local.com.au/",
    "ABN Lookup":"https://abr.business.gov.au/",APPA:"https://appa.com.au/",AGHA:"https://agha.com.au/","Australia–UAE Business Council":"https://ausuaebc.com/our-members",
    "Etisalat Yellow Pages":"https://www.yellowpages.ae/","UAE Yellow Pages":"https://www.uae-yellowpages.ae/",ATNinfo:"https://www.atninfo.com/",AIWA:"https://aiwa.ae/",
    "Dubai Yellow Pages":"https://www.dubaiyellowpagesonline.com/","Invest in Dubai":"https://app.invest.dubai.ae/search-license",DMCC:"https://dmcc.ae/business-directory",
    "Dubai Chambers":"https://www.dubaichambers.com/","Gifts & Lifestyle Middle East":"https://exhibitor.giftslifestyleme.com/","Australian Business Council Dubai":"https://www.abcduae.com/",
    Tradeling:"https://ent.tradeling.com/",TradeWheel:"https://www.tradewheel.com/buyers/gift-boxes/uae/",Abraa:"https://www.abraa.com/rfqs",
    "Dubai Traders":"https://www.dubaidet.gov.ae/en/newsroom/press-releases/dubai-traders-initiative","Dubai Yellow Pages B2B":"https://www.dubaiyellowpagesonline.com/"
};
function searchRows(){
    let rows=[];
    if(filters.searchKind==="native"){
        const native=filters.market==="AU"||filters.market==="AE"?catalog.native.filter(row=>row[0]===filters.market):
            globalNative(filters.market).map(row=>[filters.market,...row]);
        rows=native.map(([,channel,term,target],i)=>({
            id:"native-"+filters.market+"-"+i,engine:"",role:channel,target,query:term,
            url:channel==="Google Maps"?"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(term):nativeLinks[channel]
        }));
    } else {
        const region=filters.market;
        const base=catalog.searches[region]||globalSearchTemplates(region,catalog.negatives);
        const platform=catalog.platform.filter(row=>row[0]===region).map(row=>row.slice(1));
        const source=filters.searchKind==="main"||!platform.length?base:platform;
        rows=source.map(([id,engine,role,target,query,url])=>({id,engine,role,target,
            ...(filters.searchKind==="main"?withFactorySearchExclusions(engine,query,url):{query,url})}));
    }
    rows=rows.filter(row=>(filters.searchKind==="native"||filters.engine==="all"||row.engine===filters.engine)&&
        (filters.searchKind!=="main"||filters.buyer==="all"||row.role===filters.buyer)&&match(filters.term,row.role,row.target,row.query,row.engine));
    if(!rows.length) return empty("找不到相关指令","试试更宽的搜索词，或切换引擎与买家类型。");
    return '<p class="result-count">'+rows.length+' 条 '+(filters.searchKind==="native"?"站内定位词":"联网搜索指令")+'</p><div class="search-body">'+rows.map(row=>
        '<article class="card query"><div class="card-top"><h3>'+esc(row.role)+'</h3>'+(row.engine?badge(row.engine):"")+'</div><p>'+esc(row.target)+'</p><pre dir="auto">'+esc(row.query)+'</pre><div class="actions">'+action("copy-query","复制","button secondary compact",row.query)+external(row.url,row.engine?"联网搜索":"打开平台")+'</div></article>').join("")+'</div>';
}
function librarySearch(){
    const sets=filters.searchKind==="main"?[filterSelect("engine",[["all","全部引擎"],["Google","Google"],["Bing","Bing"]],"引擎"),filterSelect("buyer",[["all","全部买家"],...Object.values(labels).map(x=>[x,x])],"买家类型")]:
        filters.searchKind==="cross"?[filterSelect("engine",[["all","全部引擎"],["Google","Google"],["Bing","Bing"]],"引擎")]:[];
    return controls([filterSelect("market",[["all","全球通用"],...countryChoices()],"指令市场")])+
        (filters.searchKind!=="main"?info("这些定位词或指令用于打开对应平台做人工补查。"):"")+

        '<div class="actions" style="margin-bottom:13px">'+marketPortals(filters.market).map(([label,url])=>external(url,label)).join("")+'</div>'+
        controls([filterInput("term","搜索词、画像或渠道"),...sets])+'<div id="rows">'+searchRows()+'</div>';
}
const evidenceFeed={record:null,loading:false,error:false};
async function readPurchaseEvidence(){
    if(evidenceFeed.loading||evidenceFeed.record) return;
    evidenceFeed.loading=true; evidenceFeed.error=false;
    if(route==="rfq"||(route==="search"&&discover.demandOnly)) refreshRows();
    try {
        const res=await fetch(new URL("./purchase-evidence.json",import.meta.url),{cache:"no-cache"});
        if(!res.ok) throw Error("证据源暂时不可用");
        const json=await res.json();
        if(!Array.isArray(json.official)||!Array.isArray(json.platform)) throw Error("证据格式错误");
        evidenceFeed.record=json;
    }catch{evidenceFeed.error=true;}
    finally{
        evidenceFeed.loading=false;
        if(route==="rfq"||(route==="search"&&filters.searchKind==="live")) refreshRows();
    }
}
function openPlatform(){
    filters.rfqTab="public";
    filters.rfqMarket=discover.market;
    filters.rfqText="";filters.rfqInsert="all";filters.rfqAge="all";
    if(route!=="rfq") location.hash="rfq";
    else {render(false);readPurchaseEvidence();}
}
function evidenceDescription(record){
    if(officialOpen(record)) return "官网明确采购";
    if(record.status==="unavailable") return "官网未读取";
    if(record.status==="closed") return "明确采购已截止";
    return "已查公开页，暂无明确采购";
}
function demandToolbar(checked){
    const extra=evidenceFeed.record?'<span class="record-meta">本批次已匹配到官网核查 '+checked+' 家 · '+esc(evidenceFeed.record.checked)+'</span>':"";
    return '<div class="demand-toolbar"><div class="actions"><button class="button compact '+(discover.demandOnly?"":"secondary")+
        '" data-action="demand-filter" aria-pressed="'+discover.demandOnly+'">只看官网明确采购</button>'+
        action("public-rfq","公开平台询价","button secondary compact")+'</div>'+extra+'</div>';
}
function demandEmpty(checked){
    if(evidenceFeed.error) return empty("官网证据库暂时不可用","请重试加载官网核查记录。",action("retry-evidence","重试加载"));
    if(!evidenceFeed.record) return empty("正在查询官网采购证据","逐条匹配买家自己发布的采购公告。");
    const message=checked?
        "这次命中的企业中，有 "+checked+" 家匹配到官网核查记录，未发现仍有效的目标品类采购公告。其他企业仍待核。":
        "当前结果未匹配到已核的有效官网采购公告。经营品类和网站上的客户下单按钮不会被计为采购需求。";
    return empty("暂无官网明确采购的客户",message,action("public-rfq","查看公开平台询价"));
}
function openAudit(rowId){
    const row=discover.result?.rows.find(item=>item.id===rowId);
    const audit=row&&auditFor(row,evidenceFeed.record?.official);
    if(!audit) return;
    frame("官网采购核查",'<p><strong>'+esc(audit.name)+'</strong> · '+esc(evidenceDescription(audit))+'</p>'+
        '<p class="subtitle">'+esc(audit.summary)+'</p>'+dateMeta([['原文发布',audit.posted],['官网核验',audit.checked||audit.checkedAt||evidenceFeed.record?.checked],['截止',audit.deadline]])+
        '<div class="actions" style="margin-top:12px">'+external(audit.url,"查看官网核查页")+'</div>',
        action("close","关闭","button secondary"));
}
function publicRFQRows(){
    if(evidenceFeed.error) return empty("公开询价暂时读不到","可以重试，或打开平台原始目录。",action("retry-evidence","重试加载"));
    if(!evidenceFeed.record) return empty("正在读取公开采购询价","仅收录买家写明要采购的产品。");
    const terms=filters.rfqText.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const cutOff=filters.rfqAge==="all"?"":new Date(Date.now()-Number(filters.rfqAge)*86400000).toISOString().slice(0,10);
    const matching=evidenceFeed.record.platform.filter(item=>
        inMarket(filters.rfqMarket,item.market)&&
        !factoryEvidence({name:item.company_name||item.buyer,website:item.buyer_website,market:item.market})&&
        (filters.rfqInsert==="all"||item.insert===filters.rfqInsert)&&(!cutOff||item.posted>=cutOff)&&
        terms.every(term=>match(term,item.product,item.specs,item.reference,item.buyer,item.platform)));
    const sources=Object.fromEntries([...new Set(evidenceFeed.record.platform.map(row=>row.platform))].map(
        source=>[source,matching.filter(row=>row.platform===source).length]));
    const bars='<div class="actions">'+[["all","全部平台（"+matching.length+"）"],...Object.entries(sources).map(([name,count])=>[name,name+"（"+count+"）"])].map(
        ([id,label])=>action("rfq-platform",label,filters.rfqSource===id?"button compact":"button secondary compact",id)).join("")+'</div>';
    const results=matching.filter(row=>filters.rfqSource==="all"||row.platform===filters.rfqSource);
    if(!results.length) return bars+empty("没有匹配的公开询价","可以调整市场、平台或关键词。");
    results.sort((a,b)=>String(b.posted||"").localeCompare(String(a.posted||"")));
    return bars+'<div class="section-head discovery-head"><div><h2>买家公开询价</h2><p class="record-meta">找到 '+results.length+' 条，来自 '+new Set(results.map(item=>item.market)).size+' 个国家或地区 · 最新原帖 '+esc(sourceDate(results[0].posted))+' · 当前是否仍收报价待核</p></div></div>'+
        '<div class="search-body">'+results.map(item=>{
            const recorded=data.rfqs.some(row=>row.source_url===item.url||row.id==="public-rfq-"+item.reference);
            return '<article class="card"><div class="card-top"><h3>'+action("rfq-source","采购 "+item.product,"company-btn",item.reference)+'</h3>'+marketBadge(item.market)+'</div>'+
                '<dl class="rq-details"><div><dt>数量</dt><dd>'+esc(item.quantity||"原帖未披露")+'</dd></div><div><dt>发布时间</dt><dd>'+esc(item.posted)+'</dd></div>'+
                '<div><dt>规格</dt><dd>'+esc(item.specs)+'</dd></div><div><dt>采购方</dt><dd>'+esc(item.buyer)+'</dd></div></dl>'+
                dateMeta([["原帖发布",item.posted],["平台所列截止",item.deadline],["证据核验",item.checkedAt||item.checked||evidenceFeed.record.checked],["入库",item.addedAt]])+
                '<div class="actions">'+(recent(item.addedAt,7)?badge("新增收录","good"):"")+badge(item.platform+' #'+item.reference)+
                (item.insert==="eva"?badge("要求 EVA","good"):item.insert==="eva_option"?badge("接受 EVA","good"):item.insert==="foam"?badge("泡棉 · 材质待核"):item.insert==="other"?badge("其他内衬"):"")+
                external(item.listing||item.url,item.listing?"查看平台目录":"查看采购原帖")+
                (recorded?badge("已保存","good"):action("save-public-rfq","保存到跟进","button secondary compact",item.reference))+'</div></article>';
        }).join("")+'</div>';
}
function savePublicRFQ(ref){
    const item=evidenceFeed.record?.platform.find(lead=>lead.reference===ref);
    if(!item) return;
    const row=normalizeRFQ(platformToRFQ(item));
    if(!row || data.rfqs.some(existing=>existing.id===row.id||existing.source_url===row.source_url)) return;
    if(persist({...data,rfqs:[...data.rfqs,row]})) toast("已保存到「我的跟进」");
}
const sourceCopy={osm:"OpenStreetMap",overture:"Overture Maps",website:"官网证据",customs:"历史进口"};
const filterDiscovery=()=> (discover.result?.rows||[]).filter(row=>
    (!discover.demandOnly||officialOpen(auditFor(row,evidenceFeed.record?.official||[])))&&(!discover.newOnly||recent(row.indexAddedAt,7)));
function discoveryRows(){
    if(discover.busy&&!discover.result) return '<div class="empty"><div class="spinner" aria-hidden="true"></div><h2>正在联网查找企业</h2><p>正在查询选中城市的开放商业目录和地图。</p></div>';
    if(discover.issue) return empty("搜索暂时失败",esc(discover.issue));
    const report=discover.result;
    if(!report) return empty("联网发现候选企业","选择全球多市场、某个大洲，或具体国家。定制礼品盒优先，EVA 有要求时另行标识。");
    const {rows,notices}=report;
    const official=evidenceFeed.record?.official||[];
    const matching=rows.map(row=>({row,audit:auditFor(row,official)}));
    const checkedCount=new Set(matching.filter(({audit})=>audit&&audit.status!=="unavailable").map(({audit})=>audit.host)).size;
    const buyingCount=matching.filter(({audit})=>officialOpen(audit)).length;
    const filtered=matching.filter(({row,audit})=>(!discover.demandOnly||officialOpen(audit))&&(!discover.newOnly||recent(row.indexAddedAt,7)));
    const tools=demandToolbar(checkedCount);
    const bill=notices.map(note=>{
        const area=cities[note.code]?.find(entry=>entry[0]===note.city)?.[1];
        const text=sourceCopy[note.source]+(note.code?" "+note.code:note.label?" · "+note.label:"")+(area?" · "+area:"")+
            (note.pending?"：查询中":note.ok?(note.release?" "+note.release:note.timestamp?" "+note.timestamp.slice(0,10):" 即时查询")+"：返回 "+note.count+" 条":"："+(note.error||"暂不可用"));
        return badge(text,note.ok?"good":note.pending?"":"warn");
    }).join(" ");
    const sourceLine='<div class="discovery-status"><div class="actions" aria-label="本轮搜索结果">'+badge('企业候选 '+rows.length)+
        badge('官网明确采购 '+buyingCount,'good')+badge('官网已核查 '+checkedCount)+'</div><div class="actions">'+bill+'</div>'+
        '<p class="muted"><a href="'+sourceLinks.osm+'" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a> · <a href="'+sourceLinks.overture+'" target="_blank" rel="noopener noreferrer">© Overture Maps Foundation 及数据提供者</a>'+
        (report.reused?" · 复用既有结果":"")+'</p>'+dateMeta([["本次来源读取",report.time]])+'</div>';
    if(!notices.some(n=>n.ok)) return sourceLine+empty("所选数据源暂时不可用","可以换一个重点城市稍后重试。稍后恢复前，指令库仍可用于补查。");
    const newFilter='<div class="actions">'+action("directory-new",discover.newOnly?"显示全部目录候选":"只看近 7 天新增目录候选","button secondary compact")+'</div>';
    if(discover.demandOnly&&!filtered.length&&!discover.newOnly) return tools+sourceLine+demandEmpty(checkedCount);
    if(discover.newOnly&&!filtered.length)return tools+sourceLine+newFilter+empty("当前条件没有新增目录候选","可以显示全部候选或换市场。");
    if(!rows.length) return tools+sourceLine+(discover.busy?empty("等待地图结果","开放商业目录没有匹配项，地图查询仍在运行。"):
        empty("这次没有命中","放宽公司关键词或买家类型，再次联网搜索。"));
    const selected='<button class="button compact" type="button" id="add-chosen" data-action="add-chosen" '+(!discover.chosen.size?"disabled":"")+'>加入已选（'+discover.chosen.size+'）</button>';
    const subtitle=discover.demandOnly?"官网公告确认采购品类。资质、数量和截止日仍应以原帖为准。":
        "已合并来源、去重并筛除有同类自制信号的企业。剩余候选的外采身份待核。";
    const heading='<div class="section-head discovery-head"><div><h2>'+ (discover.demandOnly?"符合官网采购条件 ":"发现 ")+filtered.length+' 条候选</h2><p class="record-meta">'+subtitle+'</p></div><div class="actions">'+
        (filtered.length?action("export-discovery","导出搜索结果 CSV","button secondary compact"):"")+selected+'</div></div>';
    const shown=filtered.slice(0,discover.limit).map(({row,audit})=>{
        const inDesk=data.leads.some(item=>item.id==="discovery-"+row.id||row.ids.some(id=>item.id==="discovery-"+id));
        const location=(cities[row.market]||[]).find(x=>x[0]===row.city);
        const status=row.sources.map(source=>sourceCopy[source]).join(" + ");
        const checked=discover.chosen.has(row.id)?"checked":"";
        const verified=officialOpen(audit);
        const audited=intel.auto?.leads?.find(entry=>row.website&&urlHost(row.website)===entry.host);
        const proof=verified?'<p class="purchasing-proof"><strong>明确采购 '+esc(audit.item)+'</strong><br>'+esc(audit.quantity||"数量未披露")+' · '+esc(audit.deadline||"截止日期未披露")+'</p>':"";
        return '<article class="card live-result"><div class="card-top"><div><h3>'+action("open-candidate",row.name,"company-btn",row.id)+'</h3><p class="record-meta">'+esc(markets[row.market])+" · "+esc(location?.[1]||row.city)+" · "+esc(labels[row.role])+'</p></div>'+
        (inDesk?badge("已入库","good"):'<label class="candidate-check"><input type="checkbox" data-candidate="'+esc(row.id)+'" '+checked+' aria-label="选择 '+esc(row.name)+'"> 选择</label>')+'</div>'+
        proof+'<p class="record-meta">'+esc(row.detail)+(row.address?" · "+esc(row.address):"")+'</p>'+candidateDates(row,report.time)+
        (verified?dateMeta([["采购公告发布",audit.posted],["官网核验",audit.checkedAt||audit.checked||evidenceFeed.record?.checked]]):"")+
        '<div class="actions">'+badge(status)+(recent(row.indexAddedAt,7)?badge("新增目录","good"):"")+(verified?badge("官网明确采购","good"):"")+
        action("open-candidate","查看企业","button compact",row.id)+external(audited?.website,"打开已核官网")+external(indexSourceURL(row),row.source_url?"来源":"核验地图")+
        (audit?action("audit-row","官网核查","button secondary compact",row.id):"")+
        (verified?external(audit.url,"查看采购公告"):"")+(inDesk?"":action("add-candidate","加入线索","button secondary compact",row.id))+'</div></article>';
    }).join("");
    return tools+sourceLine+heading+newFilter+'<div class="search-body">'+shown+'</div>'+
        (filtered.length>discover.limit?'<div class="load-more">'+action("show-more","再看 48 家","button secondary")+'</div>':"");
}
function discoveryPage(){
    const current=discover.market;
    const areas=current==="all"?[]:cities[current]||[];
    const marketSelect=select("market",scopeChoices(),current,"搜索市场")
        .replace("<select ","<select data-discovery=\"market\" ");
    const citySelect=areas.length?select("city",[["","默认重点城市"],...areas.map(([key,name])=>[key,name])],discover.city,"搜索城市"):"";
    const companySelect=select("role",[["all","全部买家类型"],...values(labels)],discover.role,"买家类型");
    return '<section class="section discovery-control"><h2>'+(discover.scene?"自动找独立站商家":"自动找客户")+'</h2><p class="subtitle">'+
        (discover.scene?'用盒场景 '+esc(shopScenes[discover.scene]?.[0]||"全部")+'。候选仍需核对规模和包装。':'定制礼盒买家优先。选国家或城市可联网补查地图。')+'</p>'+
        '<div class="actions"><a class="button secondary compact" href="#search?run=AU">搜澳大利亚</a><a class="button secondary compact" href="#search?run=AE">搜阿联酋</a><a class="button secondary compact" href="#search?run=all">搜全球</a></div>'+
        '<form id="discovery-form" class="discovery-form"><fieldset class="discovery-filters" '+(discover.busy?"disabled":"")+'><label class="field"><span>市场</span>'+marketSelect+'</label>'+
        (citySelect?'<label class="field"><span>城市</span>'+citySelect+'</label>':'')+'<label class="field"><span>买家类型</span>'+companySelect+'</label>'+
        '<label class="field"><span>关键词（选填）</span><input name="term" type="search" maxlength="60" value="'+esc(discover.term)+'" placeholder="例如 gift box 或 perfume"></label></fieldset>'+
        '<button type="submit" class="button discovery-submit" '+(discover.busy?"disabled":"")+'>'+(discover.busy?"正在联网…":"自动搜索客户")+'</button></form>'+
        '<details class="section"><summary>各渠道覆盖范围</summary><ul>'+
        '<li>自动查：Overture 企业目录、所选重点城市的 OpenStreetMap、已核官网和精选历史进口。</li>'+
        '<li>单独看：'+action("public-rfq","公开采购询价","button secondary compact")+' <a href="#signals">已收录的展会、商会和海关资料</a>。匿名询价保留原帖，买方主体待核。</li>'+
        '<li>原站补查：Google、Bing、商业黄页、平台、公开社媒与商会。可用本页上方的指令库、跨平台和站内词。</li>'+
        '<li>需要授权：登录后的社媒、WhatsApp 群组、付费贸易与联系人数据库。</li></ul></details></section>'+
        '<section id="rows" aria-live="polite">'+discoveryRows()+'</section>';
}
function search(){
    return header("客户发现","全球定制礼品盒企业发现、搜索与线索录入。")+
        '<div class="actions" style="margin-bottom:12px"><a class="button" href="#smart">智能筛选 · 精准客户</a></div>'+
        tabs("searchKind",[["live","自动搜索"],["main","指令库"],["cross","跨平台"],["native","站内词"]])+
        (filters.searchKind==="live"?discoveryPage():librarySearch());
}
async function startDiscovery(){
    discover.busy=true; discover.issue=""; discover.result=null; discover.chosen.clear(); discover.limit=24;
    const params={market:discover.market,city:discover.city,role:discover.role,term:discover.term,scene:discover.scene};
    render(false);
    void readPurchaseEvidence();
    void readIntel();
    try{
        discover.result=await searchBusinesses(params,partial=>{
            discover.result=partial;
            if(route==="search"&&filters.searchKind==="live") refreshRows();
        });
    }
    catch{discover.issue="检查网络连接，或缩小到一个重点城市后重试。";}
    finally{
        discover.busy=false;
        if(route==="search"&&filters.searchKind==="live"){
            render(false);
            const box=$("#rows");
            if(box && window.innerWidth<681) box.scrollIntoView({block:"nearest",behavior:"auto"});
        }
    }
}
function addDiscovery(ids){
    const result=discover.result?.rows||[];
    const chosen=result.filter(row=>ids.includes(row.id));
    if(!chosen.length) return;
    const merged=mergeLeads(data.leads,chosen.map(toLead));
    if(!persist({...data,leads:merged.leads})) return;
    ids.forEach(id=>discover.chosen.delete(id));
    refreshRows();
    toast("已加入 "+merged.added+" 家，自动跳过重复 "+merged.skipped+" 家。");
}
function rfqRows(){
    if(filters.rfqTab==="public") return publicRFQRows();
    const rows=data.rfqs.filter(row=>inMarket(filters.rfqMarket,row.market)&&match(filters.rfqText,row.title,row.product,row.quantity,row.reference,row.requirements,row.notes))
        .sort((a,b)=>(a.status==="closed")-(b.status==="closed")||(a.next_date||"9999").localeCompare(b.next_date||"9999"));
    if(!rows.length) return empty(data.rfqs.length?"没有匹配的询价":"暂无询价",data.rfqs.length?"换一个市场或搜索词。":"发现 RFQ 后，保存原帖、需求和当前核验状态。",action("new-rfq","新增询价"));
    return '<p class="result-count">显示 '+rows.length+' 条询价</p><div class="list">'+rows.map(row=>
        '<article class="card"><div class="card-top"><button class="company-btn" data-action="edit-rfq" data-key="'+esc(row.id)+'">'+esc(row.title)+'</button><div class="actions">'+marketBadge(row.market)+' '+badge(rfqStates[row.status],row.status==="open"?"good":row.status==="verify"?"warn":"")+'</div></div>'+
        (row.product?'<p class="record-meta">采购 '+esc(row.product)+' · 数量 '+esc(row.quantity||"未披露")+'</p>':"")+
        '<p class="record-meta">'+esc(row.requirements||"待补充规格")+'</p>'+dateMeta([["原帖发布",row.posted]])+(row.next_date?'<p class="record-meta">跟进日期 '+esc(row.next_date)+'</p>':"")+'<div class="actions">'+action("edit-rfq","查看与编辑","button secondary compact",row.id)+external(row.source_url,"原帖")+'</div></article>').join("")+'</div>';
}
function rfq(){return header("采购询价","查看买家明确要采购的东西，保存需要跟进的原帖。",action("new-rfq","＋ 新增询价"))+
    tabs("rfqTab",[["public","买家公开询价"],["mine","我的跟进"]])+
    '<div class="actions" style="margin-bottom:14px">'+external("https://www.tradewheel.com/buyers/gift-boxes/","全球礼盒询价入口")+external("https://www.go4worldbusiness.com/buyleads/paper-gift-boxes.html","公开买家采购入口")+'</div>'+
    controls([filterInput("rfqText","搜索询价、项目号或内容"),filterSelect("rfqMarket",scopeChoices(),"市场"),...(filters.rfqTab==="public"?[
        filterSelect("rfqInsert",[["all","所有内衬要求"],["eva","要求 EVA"],["eva_option","接受 EVA"],["foam","泡棉材质待核"],["other","其他内衬"]],"内衬要求"),
        filterSelect("rfqAge",[["all","所有发布日期"],["7","最近 7 天"],["14","最近 14 天"],["30","最近 30 天"],["90","最近 90 天"]],"发布日期")]:[])])+'<div id="rows">'+rfqRows()+'</div>';}
function guide(){return header("实操手册","全球搜索与核验入口，并保留澳洲、阿联酋专项手册。")+
    '<section class="section"><h2>全球获客怎么用</h2><p class="subtitle">主推定制礼品盒。EVA 可作为配套。询价按买家原文区分要求 EVA、接受 EVA 和泡棉材质待核。先按国家或城市找企业，再核当地公开登记、买家身份及采购原帖。全球多市场搜索覆盖开放目录收录的商业城市，其他地区可用国家或城市查地图。</p><div class="actions" style="margin-top:12px"><a class="button" href="#smart">看精准客户</a><a class="button secondary" href="#search">全球找客户</a><a class="button secondary" href="#rfq">看明确采购</a></div></section>'+
    '<div class="guide-intro" style="margin-top:16px"><a class="button secondary" href="./assets/guide.html" target="_blank" rel="noopener">澳洲与阿联酋专项手册</a><a class="button secondary" href="./assets/offline-tool.zip" download>原双市场离线工具</a></div><iframe class="guide-frame" title="澳洲与阿联酋获客手册" src="./assets/guide.html" loading="lazy"></iframe>';}
const intel={list:null,audit:null,purchase:null,auto:null,market:null,loading:false,marketLoading:false,error:false,limit:24};
async function publicAsset(file){
    const response=await fetch(new URL("./"+file,import.meta.url),{cache:"no-cache"});
    if(!response.ok) throw Error("HTTP "+response.status);
    return response.json();
}
async function readIntel(){
    if(intel.loading||(intel.list&&intel.auto)) return;
    intel.loading=true;
    intel.error=false;
    if(route==="smart"||route==="search"&&filters.searchKind==="live") refreshRows();
    const [list,audit,purchase,auto]=await Promise.allSettled(["shortlist.json","website-audit.json","purchase-evidence.json","auto-leads.json"].map(publicAsset));
    intel.list=list.status==="fulfilled"?list.value:null;
    intel.audit=audit.status==="fulfilled"?audit.value:null;
    intel.purchase=purchase.status==="fulfilled"?purchase.value:null;
    intel.auto=auto.status==="fulfilled"?auto.value:null;
    intel.loading=false;
    intel.error=!intel.list;
    if(route==="smart") refreshRows();
}
function smartSelection(){
    if(!intel.list) return {companies:[],requests:[],official:[]};
    const {smartMarket:market,smartType:type}=filters;
    const companies=["all","company"].includes(type)?intel.list.companies.filter(row=>inMarket(market,row.market)&&
        !factoryEvidence({name:row.name,website:row.website,market:row.market})).sort((a,b)=>b.rank-a.rank):[];
    const requests=["all","platform"].includes(type)?(intel.purchase?.platform||[]).filter(row=>
        intel.list.references.includes(row.reference)&&inMarket(market,row.market)):[];
    const official=["all","official"].includes(type)?(intel.purchase?.official||[]).filter(row=>
        inMarket(market,row.market)&&officialOpen(row)&&!factoryEvidence({name:row.name,website:row.url,market:row.market})):[];
    return {companies,requests,official};
}
function smartCard(row){
    const audited=intel.audit?.companies?.find(item=>item.host===row.host);
    const pages=audited?.pages.filter(p=>p.status==="ok")||[];
    const auditInfo=audited?((pages.length?"后台读到 "+pages.length+" 页":"后台本轮未读取")+" · "+audited.checkedAt.slice(0,10)):"后台尚未复查";
    const detail=[["匹配依据",row.fit],["企业主体",row.registration],["企业规模",row.size],
        ["生产方式",row.factory],["采购状态",row.demand],["下一步核对",row.next]];
    return '<article class="card"><div class="card-top"><h3>'+external(row.website,row.name,"company-btn")+'</h3>'+marketBadge(row.market)+'</div>'+
        '<p class="record-meta">'+esc(labels[row.role])+' · '+esc(auditInfo)+'</p>'+dateMeta([["原文发布",row.posted],["人工核验",row.checked||intel.list?.checked],["后台核验",audited?.checkedAt]])+
        '<dl class="rq-details">'+detail.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value)+'</dd></div>').join("")+'</dl>'+
        '<p class="record-meta">可触达依据待核</p><div class="actions">'+external(row.website,"官网业务页")+
        external(row.profile,"官网公司资料")+external(row.registry,"官方登记")+'</div></article>';
}
function smartRows(){
    if(filters.smartType==="auto") return autoRows();
    if(intel.error) return empty("精准名单暂时读不到","可以重新加载。",action("reload-intel","重试"));
    if(!intel.list) return empty("正在读取筛选结果","匹配已收录的企业官网、公开询价和核查记录。");
    const {companies,requests,official}=smartSelection();
    const count=companies.length+requests.length+official.length;
    const audit=intel.audit;
    const status=audit?'<p class="record-meta">最近后台复查 '+esc(audit.checkedAt.slice(0,10))+' · 成功读取 '+
        audit.companies.filter(row=>row.status==="ok").length+'／'+audit.companies.length+' 家官网</p>':"";
    const missing=intel.purchase?"":'<p class="record-meta">询价证据暂时读不到。</p>';
    const card=(row,isOfficial)=>'<article class="card"><div class="card-top"><h3>'+esc(row.product||row.item)+'</h3>'+marketBadge(row.market)+'</div>'+
        '<p class="record-meta">'+esc(isOfficial?"买家官网明确采购":row.platform+" #"+row.reference+" · 主体及当前状态待核")+'</p>'+
        '<dl class="rq-details"><div><dt>数量</dt><dd>'+esc(row.quantity||"未披露")+'</dd></div><div><dt>日期</dt><dd>'+
        esc(row.posted||"未公开")+'</dd></div><div><dt>需求</dt><dd>'+esc(row.specs||row.summary)+'</dd></div></dl>'+
        dateMeta([["核验",row.checkedAt||row.checked||intel.purchase?.checked],["截止",row.deadline]])+
        '<div class="actions">'+external(row.url,"查阅采购原帖")+'</div></article>';
    const watch=companies.filter(row=>row.role==="re_exporter").length;
    return status+missing+(!count?empty("当前没有匹配证据","可以调整市场或证据类型。"):'<div class="section-head"><div><h2>筛出 '+count+
        ' 条</h2><p class="record-meta">'+(companies.length-watch)+' 家礼盒场景候选'+(watch?" · "+watch+" 家转口方向待核":"")+
        ' · '+requests.length+' 条平台询价 · '+official.length+' 条官网有效采购</p></div>'+
        action("export-intel","下载结果 CSV","button secondary compact")+'</div><div class="search-body">'+
        official.map(row=>card(row,true)).join("")+requests.map(row=>card(row,false)).join("")+companies.map(smartCard).join("")+'</div>');
}
const queueLabels={fit:"礼盒场景匹配",sourcing:"官网披露外采",request_review:"官网采购待核"};
const shortBusinessName=name=>String(name).split(/\s+[-|]\s+/,1)[0].trim();
const chinaTime=value=>Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(value)):"";
const sourceDate=value=>!value||!Number.isFinite(Date.parse(value))?"未公开":/^\d{4}-\d{2}-\d{2}$/.test(value)?value:chinaTime(value)+"（北京时间）";
const dateMeta=pairs=>'<p class="record-meta">'+pairs.map(([label,date])=>esc(label)+' '+esc(sourceDate(date))).join(' · ')+'</p>';
const recent=(value,days)=>Boolean(value&&Date.parse(value)>=Date.now()-days*86400000);
function urlHost(value){try{return new URL(value).hostname.replace(/^www\./i,"")}catch{return ""}}
function candidateDates(row,time){
    return dateMeta([["网页发布",row.publishedAt],["检索",row.checkedAt||time],...(row.indexAddedAt?[["新增到目录",row.indexAddedAt]]:[])])+
        (row.dateSources||[]).map(item=>'<p class="record-meta">'+esc(sourceCopy[item.source]||item.source)+' · '+
            (item.version?'目录版本 '+esc(item.version):'记录最后更新 '+esc(sourceDate(item.date)))+
            (item.checked?' · 核查 '+esc(sourceDate(item.checked)):'')+
            (item.url?' · '+external(item.url,"来源记录"):"")+'</p>').join("");
}
function openCandidate(key){
    const row=discover.result?.rows.find(item=>item.id===key);
    if(!row)return;
    const audit=auditFor(row,evidenceFeed.record?.official);
    const checked=intel.auto?.leads?.find(entry=>row.website&&urlHost(row.website)===entry.host);
    frame(row.name,'<p>'+esc(row.detail)+'</p>'+candidateDates(row,discover.result.time)+
        (audit?dateMeta([["官网核验",audit.checkedAt||audit.checked||evidenceFeed.record?.checked],["采购公告发布",audit.posted]]):"")+
        (checked?dateMeta([["后台官网可读",checked.checkedAt]]):'<p class="record-meta">企业官网可访问性待核</p>')+
        '<div class="actions">'+external(checked?.website,"打开已核官网")+external(indexSourceURL(row),"打开原始来源")+
        (audit?external(audit.url,"官网核验证据"):"")+'</div>',action("close","关闭","button secondary"));
}
function openRFQSource(key){
    const item=evidenceFeed.record?.platform.find(row=>row.reference===key);
    if(!item)return;
    frame(item.product,'<p>'+esc(item.specs)+'</p>'+dateMeta([["原帖发布",item.posted],["证据核验",item.checkedAt||item.checked||evidenceFeed.record?.checked],["入库",item.addedAt]])+
        '<div class="actions">'+external(item.url,"查看采购原帖")+external(item.listing,"打开平台目录")+'</div>',action("close","关闭","button secondary"));
}
function autoCandidates(){
    return (intel.auto?.leads||[]).filter(row=>inMarket(filters.smartMarket,row.market)&&
        (filters.smartAge!=="new"||recent(row.firstSeenAt,7))&&
        !groupEvidence(row.website)&&!/^bloomex\b/i.test(row.name)&&!factoryEvidence({name:row.name,website:row.website,market:row.market}))
        .sort((a,b)=>String(b.firstSeenAt||b.checkedAt).localeCompare(String(a.firstSeenAt||a.checkedAt)));
}
function autoRows(){
    if(intel.loading&&!intel.auto) return empty("正在读取自动名单","正在加载最近一次后台筛选结果。");
    if(!intel.auto) return empty("当前批次尚未读到","可以重试，或先看已核场景。",action("reload-intel","重试"));
    const rows=autoCandidates();
    const batch=intel.auto.batch;
    const pills=[
        [batch.readable+" / "+batch.targeted,"本轮读到官网"],[rows.length,"当前市场线索"],[batch.newMatches??"—","本轮新增候选"],[batch.factoryOrGroup,"本轮排除同行或集团"]
    ];
    const summary='<section class="batch-summary" aria-label="自动筛选概况"><div class="batch-metrics">'+pills.map(([value,label])=>
        '<div><strong>'+esc(value)+'</strong><span>'+label+'</span></div>').join("")+
        '</div><p class="batch-note">最近执行 '+esc(chinaTime(batch.when))+'（北京时间） · '+Object.keys(batch.markets||{}).length+
        ' 个市场 · '+batch.pages+' 页 · '+batch.notRead+' 家未读。每天自动更新。</p>'+
        (intel.auto.directory?.candidates?'<p class="batch-note">开放目录可搜 '+esc(intel.auto.directory.candidates.toLocaleString("zh-CN"))+' 条候选 · '+esc(intel.auto.directory.markets)+' 个有结果的市场 · 目录版本 '+esc(intel.auto.releases.join("、"))+'。 <a href="#search?run=all">开始全库搜索</a></p>':"")+'</section>';
    if(!rows.length) return summary+empty("当前市场暂无新线索","试试全球范围，或查看其他已核证据。");
    const cards=rows.slice(0,intel.limit).map(row=>{
        const proof=row.facts.procurement||row.facts.sourcing||row.facts.application;
        const saved=data.leads.some(lead=>lead.id==="auto-"+row.host);
        return '<article class="card auto-card"><div class="result-kind">'+marketBadge(row.market)+badge(queueLabels[row.state],
            row.state==="sourcing"?"good":row.state==="request_review"?"warn":"")+(recent(row.firstSeenAt,7)?badge("新增收录","good"):"")+'</div><h3>'+external(proof?.url||row.website,shortBusinessName(row.name),"company-btn")+'</h3>'+
            '<p class="record-meta">'+esc(labels[row.role])+' · '+(row.facts.small_signal?"有小团队佐证":"规模待核")+'</p>'+dateMeta([["官网可读时间",row.checkedAt],["原文发布",proof?.posted],["首次收录",row.firstSeenAt]])+
            (proof?'<p class="auto-proof">'+esc(proof.excerpt)+'</p>':"")+
            '<div class="actions">'+external(proof?.url||row.website,"看官网证据")+
            (saved?badge("已保存","good"):action("save-auto","保存","button secondary compact",row.host))+'</div></article>';
    }).join("");
    return summary+'<div class="list-title"><h2>可跟进核实的企业</h2>'+action("export-intel","下载名单","button secondary compact")+'</div>'+
        '<div class="search-body">'+cards+'</div>'+(rows.length>intel.limit?'<div class="load-more">'+action("more-auto","查看更多","button secondary")+'</div>':"");
}
function saveAuto(host){
    const row=(intel.auto?.leads||[]).find(record=>record.host===host);
    if(!row||groupEvidence(row.website)||factoryEvidence({name:row.name,website:row.website,market:row.market})) return;
    const proof=row.facts.procurement||row.facts.sourcing||row.facts.application;
    const lead=normalizeLead({id:"auto-"+row.host,company_name:shortBusinessName(row.name),market:row.market,city:row.city,
        website:row.website,source_url:proof?.url||row.source_url,source_date:proof?.posted,checked_at:row.checkedAt,buyer_type:row.role,fit:15,
        demand:row.state==="request_review"?18:8,contact_basis:"public_only",
        notes:"自动筛选 · "+queueLabels[row.state]+"。主体、规模、采购状态和联系授权待核。\n"+(proof?.excerpt||"")});
    const merged=mergeLeads(data.leads,[lead]);
    if(persist({...data,leads:merged.leads})) toast(merged.added?"已保存到线索":"已有该线索");
}
async function loadSignals(){
    if(intel.market||intel.marketLoading) return;
    intel.marketLoading=true;
    try{intel.market=await publicAsset("market-brief.json");}
    catch{intel.market=null;}
    finally{intel.marketLoading=false;if(route==="signals") refreshRows();}
}
const signalTabs=[["markets","近期展会"],["associations","商会与协会"],["customs","海关线索"]];
const signalList=rows=>(rows||[]).filter(row=>inMarket(filters.signalMarket,row.market));
function signalSources(rows){
    return '<div class="search-body">'+rows.map(row=>'<article class="card trade-card"><div class="result-kind">'+marketBadge(row.market)+
        badge(row.access)+'</div><h3>'+external(row.url,row.name,"company-btn")+'</h3><p>'+esc(row.fit)+'</p>'+dateMeta([["入口核对",row.checked]])+
        '<div class="actions">'+external(row.url,"打开来源")+'</div></article>').join("")+'</div>';
}
function signalRows(){
    if(!intel.market) return empty(intel.marketLoading?"正在读取市场资料":"市场资料暂未加载","可重新加载展会与海关线索。",action("load-signals","重试"));
    const {exhibitions,imports,associations,customsSources,checked}=intel.market;
    const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai"}).format(new Date());
    if(filters.signalTab==="markets"){
        const coming=signalList(exhibitions).filter(event=>event.end?event.end>=today:event.year>=Number(today.slice(0,4)))
            .sort((a,b)=>(a.start||`${a.year}-12-31`).localeCompare(b.start||`${b.year}-12-31`));
        if(!coming.length)return empty("当前市场暂无展会资料","可切换市场查看已核对的主办方信息。");
        return '<p class="result-count">'+coming.length+' 场展会 · 含日期待确认</p>'+
            '<div class="search-body">'+coming.map(event=>'<article class="card trade-card"><div class="result-kind">'+marketBadge(event.market)+
                '<span>'+esc(event.city)+'</span></div><h3>'+external(event.official,event.name,"company-btn")+'</h3><p class="trade-date">'+esc(event.timing||`${event.start} 至 ${event.end}`)+'</p>'+
                '<p>'+esc(event.fit)+'</p>'+dateMeta([["主办方核验",event.checked||checked]])+'<div class="actions">'+external(event.official,"展会官网")+
                external(event.directory,event.directoryLabel)+'</div></article>').join("")+'</div>';
    }
    if(filters.signalTab==='associations'){
        const rows=signalList(associations);
        return rows.length?signalSources(rows):empty("当前市场暂无商会入口","切换市场可查看澳洲和阿联酋来源。");
    }
    const rows=signalList(imports);
    return signalSources(signalList(customsSources))+'<p class="result-count">'+(rows.length?rows.length+' 家有历史进口记录的企业 · 当前采购待核':'当前市场暂无企业级进口记录。')+'</p>'+
        '<div class="search-body">'+rows.map(row=>'<article class="card trade-card"><div class="result-kind">'+marketBadge(row.market)+
            badge("历史进口记录","good")+'</div><h3>'+external(row.contactUrl,row.name,"company-btn")+'</h3><p class="trade-date">'+esc(row.months)+' · 商品编码 '+esc(row.code)+'</p>'+
            '<p>'+esc(row.fit)+'</p><p class="company-contact">'+esc(row.contact)+'</p><p class="record-meta">'+esc(row.contactType)+
            ' · 触达依据待核</p>'+dateMeta([["海关记录核验",row.checked||intel.market.customsChecked||checked]])+'<div class="actions">'+external(row.contactUrl,"官网联系方式")+
            external(row.record,"海关原始记录")+'</div><details><summary>主体与商品依据</summary><div class="details-body"><p>'+esc(row.status)+
            '</p>'+(row.person?'<p class="record-meta">公开经营人员：'+esc(row.person)+'。联系入口为公司公用渠道。</p>':"")+
            '<div class="actions">'+external(row.registry,"官方公司登记")+external(row.product,"礼盒应用页")+
            external(row.personUrl,"公开人员出处")+'</div></div></details></article>').join("")+'</div>';
}
function signals(){
    return header("展会、商会与海关","按市场看主办方日期、商会入口和有原始记录的历史进口企业。")+
        tabs("signalTab",signalTabs)+controls([filterSelect("signalMarket",scopeChoices(),"展会商会与海关市场")])+'<div id="rows" aria-live="polite">'+signalRows()+'</div>';
}
function smart(){
    return '<section class="workbench-hero"><div><h1>每天自动找礼品盒买家</h1><p>发现企业、核查官网、排除生产同行。打开就能看最新结果。</p></div>'+
        '<div class="actions"><a class="button" href="#shops">找独立站小商家</a><a class="button secondary" href="#search?run=all">搜全球候选</a><a class="button secondary" href="#rfq">看采购需求</a><a class="button secondary" href="#signals">看展会与海关</a></div></section>'+
        '<div class="workbench-toolbar">'+tabs("smartType",[["auto","自动名单"],["company","重点核验"],["official","官网明确采购"]])+
        '<div class="actions">'+filterSelect("smartMarket",scopeChoices(),"筛选市场")+
        (filters.smartType==="auto"?filterSelect("smartAge",[["all","所有核验批次"],["new","近 7 天新增"]],"企业收录时间"):"")+
        '<a class="text-button" href="#search">补充搜索</a></div></div>'+
        '<div id="rows" aria-live="polite">'+smartRows()+'</div>';
}
const shopFeed={data:null,loading:false,error:""};
async function loadShops(){
    if(shopFeed.loading||shopFeed.data)return;
    shopFeed.loading=true;
    shopFeed.error="";
    try{
        const data=await publicAsset("shop-prospects.json");
        if(!Array.isArray(data.shops))throw Error("来源格式异常");
        shopFeed.data=data;
    }catch(error){shopFeed.error=error.message;}
    finally{shopFeed.loading=false;if(route==="shops")refreshRows();}
}
function showShops(){
    return header("独立站小商家","按实际用盒场景找潜在客户。每条附官网证据、核验日期和可提的包装方案。")+
        controls([filterSelect("shopMarket",scopeChoices(),"市场"),
            filterSelect("shopScene",[["all","所有用盒场景"],...Object.entries(shopScenes).map(([id,value])=>[id,value[0]])],"用盒场景")])+
        '<div id="rows" aria-live="polite">'+shopRows()+'</div>';
}
function shopRows(){
    const {shopScene,shopMarket}=filters;
    const sectors=shopScene==="all"?Object.keys(shopScenes):[shopScene];
    const queries=sectors.map(scene=>'<li><strong>'+esc(shopScenes[scene][0])+'</strong> '+shopSearchLinks(scene,marketEnglish(shopMarket),catalog.negatives)
        .map(([label,href])=>external(href,label)).join(" ")+'</li>').join("");
    const directories=external("https://www.craftatlas.com.au/","澳洲 Craft Atlas")+
        external("https://thefinderskeepers.com/","澳洲 Finders Keepers 市集")+
        external("https://bdazzil.ae/","阿联酋 bdazzil 手作商家");
    const expand='<div class="actions"><a class="button" href="#search?run='+encodeURIComponent(shopMarket)+'&scene='+encodeURIComponent(shopScene)+'">自动搜同类商家</a></div>'+
        '<details class="section"><summary>继续找小店 · 搜索词和本地名录</summary>'+
        '<ul>'+queries+'</ul><div class="actions">'+directories+'</div></details>';
    if(shopFeed.error)return expand+empty("独立站名单暂不可用",esc(shopFeed.error),action("retry-shops","重新读取"));
    if(!shopFeed.data)return expand+empty("正在读取独立站名单","按香氛、首饰、蜡烛、礼篮与精品食品整理。");
    const list=shopFeed.data.shops.filter(row=>inMarket(shopMarket,row.market)&&(shopScene==="all"||row.scene===shopScene));
    return '<p class="result-count">'+list.length+' 家有官网用盒证据 · 核查 '+esc(shopFeed.data.checked)+'</p>'+expand+
        (!list.length?empty("当前筛选暂无已核商家","可换市场或扩大用盒场景。"):'<div class="search-body">'+list.map(row=>
            '<article class="card"><div class="card-top"><h3>'+esc(row.name)+'</h3>'+marketBadge(row.market)+'</div>'+
            '<p class="record-meta">'+esc(shopScenes[row.scene][0])+(row.city?" · "+esc(row.city):"")+' · 采购待核</p>'+
            '<dl class="rq-details"><div><dt>用盒证据</dt><dd>'+esc(row.evidence)+'</dd></div><div><dt>小商家佐证</dt><dd>'+esc(row.size)+'</dd></div>'+
            '<div><dt>可以怎么切入</dt><dd>'+esc(row.suggestion)+'</dd></div><div><dt>官网核查</dt><dd>'+esc(shopFeed.data.checked)+'</dd></div></dl>'+
            '<div class="actions">'+external(row.website,"打开官网证据")+external(row.profile,"品牌资料")+action("save-shop","加入线索","button secondary compact",row.website)+'</div></article>'
        ).join("")+'</div>');
}
function saveShop(href){
    const shop=shopFeed.data?.shops.find(row=>row.website===href);
    if(!shop)return;
    const row=normalizeLead({company_name:shop.name,market:shop.market,city:shop.city||"",website:shop.website,source_url:shop.website,
        checked_at:shopFeed.data.checked,buyer_type:shop.scene==="gifting"?"corporate_gifts":"niche_brand",
        fit:8,demand:8,contact_basis:"public_only",notes:shop.evidence+"\n"+shop.size+"\n"+shop.suggestion});
    const merged=mergeLeads(data.leads,[row]);
    if(persist({...data,leads:merged.leads}))toast(merged.added?"已加入线索，采购及联系权限仍待核。":"这家企业已保存。");
}
function exportIntel(){
    const {companies,requests,official}=smartSelection();
    const cells=[
        ["证据类型","国家或地区","企业或品类","商品或规格","数量","核验缺口","原址","登记来源","来源发布日期","核验日期","采购截止日"],
        ...companies.map(row=>["场景匹配",row.market,row.name,row.fit,"",row.size+" "+row.demand,row.website,row.registry,row.posted||"未公开",row.checked||intel.list?.checked||"未公开",""]),
        ...requests.map(row=>["平台询价",row.market,row.product,row.specs,row.quantity,"主体与当前状态待核",row.url,"",row.posted||"未公开",row.checked||intel.purchase?.checked||"未公开",row.deadline||"未公开"]),
        ...official.map(row=>["官网明确采购",row.market,row.name,row.item,row.quantity,"",row.url,"",row.posted||"未公开",row.checkedAt||row.checked||intel.purchase?.checked||"未公开",row.deadline||"未公开"])
    ];
    if(filters.smartType==="auto") for(const row of autoCandidates()){
        const proof=row.facts.procurement||row.facts.sourcing||row.facts.application;
        cells.push([queueLabels[row.state],row.market,shortBusinessName(row.name),proof?.excerpt||"","","规模、在采状态及触达待核",proof?.url||row.website,"",proof?.posted||"未公开",row.checkedAt||"未公开",""]);
    }
    const quote=value=>'"'+String(value??"").replace(/^\s*[=+@-]/,matched=>"'"+matched).replaceAll('"','""')+'"';
    download("precision-gift-box-leads.csv","\uFEFF"+cells.map(row=>row.map(quote).join(",")).join("\r\n"),"text/csv;charset=utf-8");
}
function render(top=true) {
    nav();
    view.innerHTML=({home,leads,search,rfq,guide,smart,signals,shops:showShops})[route]();
    if(top) window.scrollTo(0,0);
}
function refreshRows(){
    const elem=$("#rows");
    if(elem) elem.innerHTML=({search:filters.searchKind==="live"?discoveryRows:searchRows,leads:leadRows,rfq:rfqRows,smart:smartRows,signals:signalRows,shops:shopRows})[route]();
}
function routing(){
    const [hash,query]=location.hash.slice(1).split("?");
    route=Object.hasOwn(routes,hash)?hash:"smart";
    const params=new URLSearchParams(query);
    if(route==='signals'&&query){
        const tab=params.get('tab'),market=params.get('market');
        if(signalTabs.some(([id])=>id===tab))filters.signalTab=tab;
        if(scopeChoices().some(([id])=>id===market))filters.signalMarket=market;
    }
    const liveMarket=params.get("run");
    if(route==="search"&&liveMarket&&!discover.busy&&scopeChoices().some(([id])=>id===liveMarket)){
        filters.searchKind="live";
        discover.market=liveMarket;
        discover.city=cities[liveMarket]?.some(([id])=>id===params.get("city"))?params.get("city"):"";
        discover.role=Object.hasOwn(labels,params.get("role"))?params.get("role"):"all";
        discover.term=(params.get("q")||"").slice(0,60);
        const scene=params.get("scene");
        discover.scene=scene==="all"||Object.hasOwn(shopScenes,scene)?scene:"";
        discover.demandOnly=false;discover.newOnly=false;
        void startDiscovery();
        return;
    }
    render();
    if(route==="rfq") void readPurchaseEvidence();
    if(route==="smart") void readIntel();
    if(route==="signals") void loadSignals();
    if(route==="shops") void loadShops();
}
window.addEventListener("hashchange",routing);
const info=(text)=>'<p class="note">'+esc(text)+'</p>';
const field=(title,name,value,opts={})=>{
    const kind=opts.kind||"text";
    let input=opts.options?select(name,opts.options,value,title):kind==="textarea"?
        '<textarea name="'+name+'" rows="3" placeholder="'+esc(opts.placeholder||"")+'">'+esc(value)+'</textarea>':
        '<input name="'+name+'" type="'+kind+'" '+(opts.required?'required ':"")+(kind==="number"?'min="0" max="1000000000000" step="'+(name==="employees_upper"?"1":"0.01")+'" ':"")+
        'value="'+esc(value)+'" maxlength="2000" placeholder="'+esc(opts.placeholder||"")+'">';
    return '<label class="field '+(opts.wide?"span":"")+'" '+(opts.market?'data-market="'+opts.market+'"':"")+'><span>'+esc(title)+'</span>'+input+'</label>';
};
const group=(html)=>'<div class="form-grid">'+html+'</div>';
const section=(title,html)=>'<details><summary>'+title+'</summary><div class="details-body">'+html+'</div></details>';
const fieldSource=(title,name,lead,opts={})=>field(title,name,lead[name]??"",opts);
const optsOf=(list)=>({options:values(list)});
const yesNo={no:"否／未核",yes:"是"};
function frame(title,body,foot=""){
    const open=panel.open;
    panel.innerHTML='<div class="dialog-head"><h2 id="panel-title" class="panel-title">'+esc(title)+'</h2><button type="button" class="dialog-close" data-action="close" aria-label="关闭">×</button></div>'+
        '<div class="dialog-body">'+body+'</div>'+(foot?'<div class="dialog-foot">'+foot+'</div>':"");
    if(!open) panel.showModal();
    panel.scrollTop=0;
}
function leadForm(seed={}){
    const existing=Boolean(seed.id);
    const selectedMarket=Object.hasOwn(markets,filters.leadMarket)?filters.leadMarket:
        Object.hasOwn(markets,discover.market)?discover.market:"US";
    const lead={market:selectedMarket,stage:"new",...seed};
    const input=(title,name,opts={})=>fieldSource(title,name,lead,opts);
    const register={unknown:"未知",active:"有效登记",inactive:"已停业／注销"};
    const owners={unknown:"未知",independent:"已核独立",group:"集团或连锁",china_supplier:"中国供应商"};
    const roles={unknown:"未知",buyer:"已核采购角色",peer:"同行",irrelevant:"无关／不实"};
    const uae={unknown:"未知",micro_small:"已核小微",large:"已核不符合小微"};
    const buyerOpts=[["","请选择"],...values(labels)];
    const qualification=info("澳洲 ABN 只核有效登记。员工和营收分别记录来源与日期。LinkedIn 档位只加小团队线索分。阿联酋贸易商另查实际转口记录。")+
        group(input("登记状态","registration_status",optsOf(register))+input("法定登记号","legal_id")+
        input("登记证据","registration_evidence",{wide:true,kind:"textarea"})+input("独立性","ownership",optsOf(owners))+input("买家身份","role_status",optsOf(roles))+
        input("独立归属证据","ownership_evidence",{wide:true,kind:"textarea"})+input("有证据的实际员工人数","employees_upper",{kind:"number"})+
        input("已有小团队信号","size_signal",optsOf(yesNo))+input("员工或小微证据","employees_evidence",{kind:"textarea",wide:true})+
        input("官网团队页或自述","team_website",{placeholder:"网址／日期／事实"})+
        input("LinkedIn 或公开职业资料","team_professional",{placeholder:"网址／日期／平台档位"})+
        input("第三方目录或行业资料","team_directory",{placeholder:"网址／日期／事实"})+
        input("AU 年营收，澳元","annual_revenue_aud_upper",{kind:"number",market:"AU"})+input("AU 年营收证据","revenue_evidence",{market:"AU"})+
        input("当地小微口径","local_size_status",{...optsOf(uae),market:"non-AU"})+input("当地经营范围证据","trade_scope_evidence",{market:"non-AU"})+
        input("实际转口证据（转口商填写）","re_export_evidence",{kind:"textarea",wide:true,placeholder:"出口目的地、货类、时间及可追溯来源"}));
    const priority=group(Object.entries(pointOptions).map(([key,options])=>
        input(pointLabels[key],key,{options:options.map(([points,label])=>[points,points+" · "+label])})).join(""));
    const permission=group(input("授权类型","contact_basis",optsOf(basisLabels))+input("本次联系渠道","contact_channel",{options:[["","请选择"],...values(channelLabels)]})+
        input("主题与授权一致","scope_match",optsOf(yesNo))+input("同意或邀请证据","permission_evidence",{wide:true,kind:"textarea"}));
    const body='<form id="lead-form" data-id="'+esc(lead.id||"")+'"><div class="live" id="live-score"></div><p class="form-errors" role="alert" id="form-error"></p>'+
        group(input("公司名称","company_name",{required:true})+input("市场","market",optsOf(markets))+input("买家类型","buyer_type",{options:buyerOpts})+
        input("城市","city")+input("官网","website",{kind:"url",placeholder:"https://…"})+input("证据链接","source_url",{kind:"url",placeholder:"https://…"})+
        input("商务邮箱","email",{kind:"email"})+input("公开商务号码","phone",{kind:"tel"})+
        '<div class="span record-meta" id="phone-info"></div>'+input("阶段","stage",optsOf(stages))+input("跟进日期","next_date",{kind:"date"})+
        input("下一步","next_step",{wide:true})+input("备注","notes",{kind:"textarea",wide:true}))+
        section("合格判定证据",qualification)+section("优先开发选项",priority)+section("触达依据",permission)+'</form>';
    frame(existing?"编辑企业线索":"新增企业线索",body,(existing?action("delete-lead","删除","button danger",lead.id):"")+
        action("close","取消","button secondary")+'<button type="submit" form="lead-form" class="button">保存线索</button>');
    updateLive();
}
function updateLive(){
    const form=$("#lead-form");
    if(!form) return;
    const raw=Object.fromEntries(new FormData(form));
    raw.company_name=raw.company_name||"新公司";
    const row=normalizeLead(raw), s=scoreLead(row);
    $("#live-score").innerHTML=scores(s)+'<div class="record-meta">'+esc(gateLabels[s.gate]+" · "+s.segment+" · "+s.outreachStatus)+
        (s.reasons.length?'　'+esc(s.reasons.join("、")):"")+'</div>';
    const phone=phoneInfo(raw.phone,row.market);
    $("#phone-info").textContent=phone.message?(phone.e164+" "+phone.message+"。格式通过仅用于校验，触达依据单独核验。").trim():"";
    form.querySelectorAll("[data-market]").forEach(elem=>elem.hidden=elem.dataset.market==="non-AU"?row.market==="AU":elem.dataset.market!==row.market);
}
function rfqForm(seed={}){
    const selectedMarket=Object.hasOwn(markets,filters.rfqMarket)?filters.rfqMarket:
        Object.hasOwn(markets,discover.market)?discover.market:"US";
    const row={market:selectedMarket,status:"verify",...seed};
    const input=(title,name,opts={})=>fieldSource(title,name,row,opts);
    const body='<form id="rfq-form" data-id="'+esc(row.id||"")+'"><p class="form-errors" role="alert" id="form-error"></p>'+
        group(input("询价主题","title",{required:true,wide:true})+input("采购品","product")+input("采购数量","quantity",{placeholder:"例如 2,000 套；未知可空着"})+
        input("市场","market",optsOf(markets))+input("平台编号","reference")+
        input("原帖链接","source_url",{wide:true,kind:"url",placeholder:"https://…"})+
        input("当前状态","status",optsOf(rfqStates))+input("跟进日期","next_date",{kind:"date"})+
        input("产品、数量、交付要求","requirements",{wide:true,kind:"textarea"})+input("买方核验或跟进备注","notes",{wide:true,kind:"textarea"}))+'</form>';
    frame(seed.id?"编辑采购询价":"新增采购询价",body,(seed.id?action("delete-rfq","删除","button danger",seed.id):"")+
        action("close","取消","button secondary")+'<button type="submit" form="rfq-form" class="button">保存询价</button>');
}
function backup(){
    frame("备份与导入",'<p class="note">企业、评分证据与询价保存在当前浏览器。跨设备可导出 JSON，再在另一部设备导入。CSV 支持企业线索，原有记录按登记号或同名同域去重保留。</p>'+
        '<div class="actions" style="margin-top:15px">'+action("import","选择 JSON / CSV")+action("json","完整备份 JSON","button secondary")+action("csv","企业 CSV","button secondary")+
        '</div><input class="hidden-file" id="import-file" type="file" accept=".json,.csv,application/json,text/csv"><p class="record-meta">现在有 '+data.leads.length+' 家企业和 '+data.rfqs.length+' 条询价。</p>',action("close","关闭","button secondary"));
}
function extractDialog(){
    frame("从网页文本提取企业",info("粘贴已获准保存的企业网页文本。提取在当前设备进行，填入的候选值需要核实。")+
        '<form id="extract-form">'+group(field("本地文字／HTML","content","",{wide:true,kind:"textarea",placeholder:"Company name: … / Website: … / Phone: …"}))+'</form>',
        action("close","取消","button secondary")+'<button type="submit" form="extract-form" class="button">提取到新增表单</button>');
}
function download(filename,content,type) {
    const href=URL.createObjectURL(new Blob([content],{type}));
    const anchor=document.createElement("a");
    anchor.href=href; anchor.download=filename; document.body.append(anchor); anchor.click();
    anchor.remove(); setTimeout(()=>URL.revokeObjectURL(href),1500);
}
async function importFile(file){
    if(!file) return;
    if(file.size>5_000_000) {toast("请把文件拆分到 5 MB 以内。");return;}
    try{
        const content=await file.text();
        const imported=/\.csv$/i.test(file.name)?{leads:parseCSV(content),rfqs:[]}:
            JSON.parse(content.replace(/^\uFEFF/,""));
        if(!imported||(!Array.isArray(imported.leads)&&!Array.isArray(imported.rfqs)&&!Array.isArray(imported))) throw Error("文件没有可导入的线索或询价数组。");
        const leadRows=Array.isArray(imported)?imported:imported.leads||[];
        const offers=Array.isArray(imported.rfqs)?imported.rfqs:[];
        if(!Array.isArray(leadRows)||leadRows.length+offers.length>5000) throw Error("每次导入限 5,000 行。");
        const merged=mergeLeads(data.leads,leadRows);
        const rfqs=[...data.rfqs];
        let added=0;
        for (const offer of offers){
            const row=normalizeRFQ(offer);
            if(row&&!rfqs.some(item=>item.id===row.id||(row.source_url&&row.market===item.market&&item.source_url===row.source_url))){
                rfqs.push(row);added++;
            }
        }
        if(!persist({leads:merged.leads,rfqs})) return;
        panel.close(); render(false);
        toast("导入 "+merged.added+" 家企业、"+added+" 条询价。跳过重复或无效企业 "+(merged.skipped+merged.invalid)+" 条。");
    }catch(error){toast("导入失败："+error.message);}
}
async function copy(text){
    try{await navigator.clipboard.writeText(text);}
    catch{
        const temp=document.createElement("textarea");
        temp.value=text; document.body.append(temp); temp.select();
        const success=document.execCommand("copy"); temp.remove();
        if(!success) {toast("请长按选中文字复制。");return;}
    }
    toast("已复制");
}
function deletion(type,key) {
    const isLead=type==="lead";
    const values=isLead?data.leads:data.rfqs;
    const row=values.find(item=>item.id===key);
    if(!row) return;
    frame("确认删除",'<p>删除 '+esc(row.company_name||row.title)+'？此操作会移除当前浏览器中的这条记录。</p>',
        action(isLead?"edit-lead":"edit-rfq","返回","button secondary",key)+action(isLead?"confirm-lead":"confirm-rfq","删除记录","button danger",key));
}
document.addEventListener("click",event=>{
    if(event.target.closest(".skip")){event.preventDefault();$("#content").focus();return;}
    const elem=event.target.closest("[data-action]");
    if(!elem) return;
    const {action:name,key}=elem.dataset;
    if(name==="market-search"||name==="search-now"){
        event.preventDefault();
        filters.searchKind="live";
        discover.market=name==="market-search"?key:"all";
        discover.city="";discover.term="";discover.role="all";
        if(route!=="search"){location.hash="search";route="search";}
        if(!discover.busy) startDiscovery();
        return;
    }
    if(name==="backup") backup();
    else if(name==="close") panel.close();
    else if(name==="tab"){
        filters[elem.dataset.filterName]=key;render(false);
        if(route==="rfq"&&key==="public") void readPurchaseEvidence();
    }
    else if(name==="demand-filter"){discover.demandOnly=!discover.demandOnly;discover.chosen.clear();refreshRows();if(discover.demandOnly) void readPurchaseEvidence();}
    else if(name==="directory-new"){discover.newOnly=!discover.newOnly;discover.chosen.clear();discover.limit=24;refreshRows();}
    else if(name==="public-rfq") openPlatform();
    else if(name==="audit-row") openAudit(key);
    else if(name==="open-candidate") openCandidate(key);
    else if(name==="rfq-source") openRFQSource(key);
    else if(name==="retry-evidence") void readPurchaseEvidence();
    else if(name==="rfq-platform"){filters.rfqSource=key;refreshRows();}
    else if(name==="retry-shops") void loadShops();
    else if(name==="save-shop") saveShop(key);
    else if(name==="reload-intel") void readIntel();
    else if(name==="export-intel") exportIntel();
    else if(name==="export-discovery") download("gift-box-search-results.csv",leadsCSV(filterDiscovery().map(toLead)),"text/csv;charset=utf-8");
    else if(name==="more-auto"){intel.limit+=12;refreshRows();}
    else if(name==="save-auto") saveAuto(key);
    else if(name==="load-signals") void loadSignals();
    else if(name==="save-public-rfq") savePublicRFQ(key);
    else if(name==="add-candidate") addDiscovery([key]);
    else if(name==="add-chosen") addDiscovery([...discover.chosen]);
    else if(name==="show-more"){discover.limit+=48;refreshRows();}
    else if(name==="new-lead") leadForm();
    else if(name==="edit-lead"){const row=data.leads.find(r=>r.id===key); if(row) leadForm(row);}
    else if(name==="new-rfq") rfqForm();
    else if(name==="edit-rfq"){const row=data.rfqs.find(r=>r.id===key); if(row) rfqForm(row);}
    else if(name==="copy-query") copy(key);
    else if(name==="extract") extractDialog();
    else if(name==="import") $("#import-file")?.click();
    else if(name==="json") download("packaging-leads-backup.json",JSON.stringify({schema:1,...data},null,2),"application/json;charset=utf-8");
    else if(name==="csv") download("packaging-leads.csv",leadsCSV(data.leads),"text/csv;charset=utf-8");
    else if(name==="reset-leads"){filters.leadMarket="all";filters.leadStage="all";filters.leadText="";render(false);}
    else if(name==="delete-lead"||name==="delete-rfq") deletion(name==="delete-lead"?"lead":"rfq",key);
    else if(name==="confirm-lead"||name==="confirm-rfq"){
        const bucket=name==="confirm-lead"?"leads":"rfqs";
        if(persist({...data,[bucket]:data[bucket].filter(row=>row.id!==key)})){panel.close();render(false);toast("记录已删除");}
    }
});
document.addEventListener("input",event=>{
    const {filter}=event.target.dataset;
    if(filter){
        filters[filter]=event.target.value;
        if(filter==="smartMarket") intel.limit=12;
        if((filter==="market"&&route==="search")||(route==="smart"&&["smartMarket","smartType"].includes(filter))) render(false);
        else refreshRows();
    }
    if(event.target.form?.id==="lead-form") updateLive();
});
document.addEventListener("change",event=>{
    const {filter}=event.target.dataset;
    if(filter){
        filters[filter]=event.target.value;
        if(filter==="market"&&route==="search") render(false);
        else refreshRows();
    }
    if(event.target.id==="import-file") importFile(event.target.files[0]);
    const {candidate, discovery}=event.target.dataset;
    if(candidate){
        if(event.target.checked) discover.chosen.add(candidate);
        else discover.chosen.delete(candidate);
        const button=$("#add-chosen");
        if(button){button.textContent="加入已选（"+discover.chosen.size+"）";button.disabled=!discover.chosen.size;}
    }
    if(discovery==="market"){
        const values=Object.fromEntries(new FormData(event.target.form));
        discover.market=event.target.value; discover.role=values.role; discover.term=values.term;
        discover.city=""; discover.result=null; discover.chosen.clear();
        render(false);
    }
    if(event.target.form?.id==="lead-form") updateLive();
});
document.addEventListener("submit",event=>{
    const {id}=event.target;
    if(id==="discovery-form"){
        event.preventDefault();
        if(!discover.busy){
            const fields=Object.fromEntries(new FormData(event.target));
            Object.assign(discover,fields);
            startDiscovery();
        }
        return;
    }
    if(!["lead-form","rfq-form","extract-form"].includes(id)) return;
    event.preventDefault();
    const raw=Object.fromEntries(new FormData(event.target));
    if(id==="extract-form"){
        if(!raw.content.trim()){toast("先粘贴企业网页文本。");return;}
        const candidate=extractBusiness(raw.content);
        leadForm(candidate);
        toast(Object.values(candidate).some(Boolean)?"已填入候选信息，请复核。":"未识别出常见字段，可手工录入。");
        return;
    }
    raw.id=event.target.dataset.id;
    const isLead=id==="lead-form";
    const prior=isLead?data.leads.find(item=>item.id===raw.id):null;
    if(prior&&safeURL(raw.source_url)===prior.source_url){
        raw.source_date=prior.source_date;raw.source_version=prior.source_version;raw.checked_at=prior.checked_at;
    }
    const row=isLead?normalizeLead(raw):normalizeRFQ(raw);
    if(!row){$("#form-error").textContent="请填写名称和市场。";return;}
    const bucket=isLead?"leads":"rfqs";
    const others=data[bucket].filter(item=>item.id!==row.id);
    if(isLead&&mergeLeads(others,[row]).skipped){$("#form-error").textContent="检测到重复企业。请更新已有记录。";return;}
    if(!isLead&&row.source_url&&others.some(item=>item.market===row.market&&item.source_url===row.source_url)){
        $("#form-error").textContent="这个原帖已记录。请编辑已有询价。";return;
    }
    if(!persist({...data,[bucket]:[...others,row]})) return;
    if(!isLead) filters.rfqTab="mine";
    panel.close(); render(false); toast(isLead?"线索已保存":"询价已保存");
});
window.addEventListener("storage",event=>{
    if(event.key===storeKey&&!panel.open){data=restore();render(false);}
});
routing();
if(storageIssue) toast("未能读取此浏览器工作区。可从备份恢复。");
if("serviceWorker" in navigator && location.protocol!=="file:") navigator.serviceWorker.register("./sw.js").catch(()=>{});
