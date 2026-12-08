import {markets} from "./geography.mjs";
import {factoryEvidence} from "./factory.mjs";
export {markets};
export const labels = {
    corporate_gifts:"企业礼品公司",promo_distributor:"促销品经销商",niche_brand:"小众消费品牌",
    retail:"零售商家",packaging_importer:"包装进口商",re_exporter:"转口贸易商"
};
export const pointOptions = {
    fit:[[0,"无匹配"],[8,"场景相邻"],[15,"确认经营或采购定制礼盒"],[20,"明确盒型和定制规格；EVA 可选"]],
    demand:[[0,"未知"],[8,"有应用场景"],[18,"近 180 天有相关项目"],[25,"有效询价或确认量期"]],
    contact:[[0,"无"],[3,"有主页或总机"],[7,"官网和公开入口"],[10,"官网、相关岗位和入口"]],
    activity:[[0,"较早或未知"],[3,"181–365 天"],[6,"91–180 天"],[10,"90 天以内"]],
    buyer_role:[[0,"未证采购职能"],[5,"自组套装或团购零售"],[8,"可外购的渠道或服务商"],[10,"有采购权的品牌或已证转口商"]]
};
export const basisLabels = {
    unknown:"未知",public_only:"只有公开入口",express:"明示同意",inbound:"对方主动询价",
    invited:"范围明确的供应商邀请",lawful_reviewed:"已审核的其他法定依据",denied:"已拒绝或退订"
};
export const channelLabels = {email:"电邮",whatsapp:"WhatsApp",linkedin:"LinkedIn",facebook:"Facebook",instagram:"Instagram",rfq:"平台询价",form:"表单",phone:"电话"};
export const stages = {new:"待核验",watch:"跟踪中",quoted:"已报价",closed:"已归档"};
const shareDomains = ["facebook.com","linkedin.com","instagram.com","wa.me","whatsapp.com","google.com","yellowpages.com.au","yellowpages.ae","tradewheel.com","abraa.com","tradeling.com","bing.com"];
export const safeURL = (value) => {
    const raw=String(value ?? "").trim();
    if(!raw || !/^https?:\/\//i.test(raw)) return "";
    try {
        const parsed=new URL(raw);
        return /^https?:$/.test(parsed.protocol) && parsed.hostname.includes(".") && !parsed.username && !parsed.password ? parsed.href : "";
    } catch { return ""; }
};
const text=(value,max=4000)=>String(value??"").trim().slice(0,max);
const has=(row,field)=>Boolean(text(row[field]));
const num=(value)=>String(value??"").trim()!=="" && /^\d+(?:\.\d+)?$/.test(String(value).trim()) ? Number(value) : null;
const inSet=(value,options,otherwise="")=>options.includes(value)?value:otherwise;
export const uid=()=>globalThis.crypto?.randomUUID?.() || "lead-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
function supportsScale(evidence, registration){
    const value=text(evidence);
    if(!value||value===text(registration)) return false;
    const urls=value.match(/https?:\/\/[^\s,，;；]+/gi)||[];
    if(urls.length) return urls.some(url=>{
        const domain=safeURL(url)&&new URL(url).hostname.replace(/^www\./i,"");
        return domain&&!/(?:^|\.)(?:abr\.business\.gov\.au|abn\.business\.gov\.au|abr\.gov\.au|linkedin\.com)$/.test(domain);
    });
    return !/\b(?:ABN(?:\s+Lookup)?|LinkedIn)\b|领英/i.test(value);
}
export function scoreLead(row) {
    const employeeVal=num(row.employees_upper);
    const employees=Number.isInteger(employeeVal)?employeeVal:null;
    const revenue=num(row.annual_revenue_aud_upper);
    const au=row.market==="AU";
    const localSize=row.local_size_status||row.uae_size_status;
    const registered=row.registration_status==="active" && has(row,"legal_id") && has(row,"registration_evidence");
    const independent=row.ownership==="independent" && has(row,"ownership_evidence");
    const teamConfirmed=supportsScale(row.employees_evidence,row.registration_evidence);
    const revenueConfirmed=supportsScale(row.revenue_evidence,row.registration_evidence);
    const small=((employees!==null && employees<20) || (!au && localSize==="micro_small")) && teamConfirmed;
    const marketCondition=au?(revenue!==null && revenue<10000000 && revenueConfirmed):has(row,"trade_scope_evidence");
    const factory=factoryEvidence({name:row.company_name,website:row.website,market:row.market});
    const peer=row.role_status==="peer"||Boolean(factory);
    const reExportChecked=row.buyer_type!=="re_exporter"||has(row,"re_export_evidence");
    const buyer=!peer && row.role_status==="buyer" && Object.hasOwn(labels,row.buyer_type) && reExportChecked;
    const teamClues=new Set([row.team_website,row.team_directory,row.team_professional].map(value=>text(value)).filter(Boolean));
    const softSize=Math.max(row.size_signal==="yes"?4:0,Math.min(12,teamClues.size*4));
    const qualification=25*registered+20*independent+(small?25:softSize)+20*marketCondition+10*buyer;
    const reasons=[];
    if(au && teamConfirmed && employees!==null && employees>=20) reasons.push("澳洲员工已确认至少 20 人");
    if(au && revenueConfirmed && revenue!==null && revenue>=10000000) reasons.push("澳洲年营业额已确认至少 1,000 万澳元");
    if(!au && localSize==="large" && teamConfirmed) reasons.push("已确认不符合该市场小微目标");
    if(row.registration_status==="inactive") reasons.push("登记注销或已停业");
    if(row.market==="CN"||["group","china_supplier"].includes(row.ownership)) reasons.push("集团或中国供应商");
    if(row.role_status==="irrelevant") reasons.push("已核无关或买家不实");
    const gate=reasons.length?"EXCLUDE":peer?"PEER":qualification===100?"VERIFIED":"PENDING";
    const fit=Number(row.fit)||0, demand=Number(row.demand)||0;
    const size=gate==="VERIFIED"?(employees!==null&&employees<10?25:22):gate==="PENDING"?softSize:0;
    const rolePoints=Number(row.buyer_role)||0;
    const priority=size+fit+demand+(Number(row.contact)||0)+(Number(row.activity)||0)+(reExportChecked?rolePoints:Math.min(5,rolePoints));
    const segment=gate==="EXCLUDE"?"排除":gate==="PEER"?"同行":gate==="PENDING"?(priority>=45?"普通待核":"暂归档"):
        priority>=80&&fit>=15&&demand>=18?"优质买家":priority>=60?"普通线索":"暂归档";
    if(peer) reasons.push(factory?.label||"已标为同行或自营同类生产");
    if(gate==="PENDING") {
        if(!registered) reasons.push("登记");
        if(!independent) reasons.push("独立归属");
        if(!small) reasons.push("员工或小微规模");
        if(!marketCondition) reasons.push(au?"营业额":"经营范围");
        if(!buyer) reasons.push("买家角色");
        if(!reExportChecked) reasons.push("实际转口证据");
    }
    const basis=row.contact_basis;
    const channel=row.contact_channel;
    const acceptable=(channel==="whatsapp"?["express","inbound"]:["express","inbound","invited","lawful_reviewed"]).includes(basis);
    const outreach=acceptable?50+20*Object.hasOwn(channelLabels,channel)+20*has(row,"permission_evidence")+10*(row.scope_match==="yes"):0;
    const outreachStatus=basis==="denied"?"停止触达":outreach<100?(outreach?"缺触达证据":"无触达依据"):
        basis==="inbound"?"仅回复当前询价":basis==="invited"?"仅按邀请范围回应":"按已核范围触达";
    return {qualification,priority,outreach,gate,segment,outreachStatus,reasons,size};
}

export function phoneInfo(raw, market) {
    const entered=text(raw,100).normalize("NFKC").replace(/^[’']/,"").replace(/^tel:/i,"");
    if(!entered) return {e164:"",kind:"",message:""};
    const val=entered.replace(/[٠-٩]/gu, c=>String(c.codePointAt(0)-0x660))
        .replace(/[۰-۹]/gu,c=>String(c.codePointAt(0)-0x6f0));
    const trimmed=val.replace(/(?:\s*x|\s*ext\.?|;ext=|#)\s*\d{1,8}$/i,"").trim();
    if(!/^\+?[\d .()\u2011\u2013-]{6,30}$/.test(trimmed)) return {e164:"",kind:"",message:"请核对号码格式"};
    let digits=trimmed.replace(/\D/g,"");
    const international=trimmed.startsWith("+")||digits.startsWith("00");
    if(!["AU","AE"].includes(market)){
        if(!international) return {e164:"",kind:"",message:"请加国家或地区国际区号"};
        const full=trimmed.startsWith("+")?digits:digits.slice(2);
        return /^[1-9]\d{6,14}$/.test(full)?{e164:"+"+full,kind:"国际号码",message:"国际格式通过；归属和可达待核"}:
            {e164:"",kind:"",message:"请核对国际号码格式"};
    }
    const code=market==="AE"?"971":"61";
    if(!trimmed.startsWith("+")&&digits.startsWith("00")) digits=digits.slice(2);
    if(international&&!digits.startsWith(code)) return {e164:"",kind:"",message:"号码国家码与市场不同"};
    let tail=international?digits.slice(code.length):digits.replace(/^0/,"");
    if(international && tail.startsWith("0") && trimmed.includes("(0)")) tail=tail.slice(1);
    const mobile=(market==="AE"?/^5[024568]\d{7}$/:/^4\d{8}$/).test(tail);
    const landline=(market==="AE"?/^[234679]\d{7}$/:/^[2378]\d{8}$/).test(tail);
    const service=(market==="AE"?/^800\d{3,7}$/:/^(?:13\d{4}|(?:1300|1800)\d{6})$/).test(tail);
    if(!mobile&&!landline&&!service) return {e164:"",kind:"",message:"常见号段未匹配，需要人工复核"};
    const kind=mobile?"手机":landline?"固定电话":"服务号码";
    return {e164:"+"+code+tail,kind,message:kind+" · 格式通过"};
}
export function cleanEmail(raw) {
    const val=String(raw??"").trim().replace(/^mailto:/i,"").split("?")[0];
    if(!/^[^\s@<>]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(val)) return "";
    const i=val.lastIndexOf("@");
    return val.slice(0,i+1)+val.slice(i+1).toLowerCase();
}
export function extractBusiness(raw) {
    const value=String(raw??"").slice(0,250000);
    const pick=(names)=>value.match(new RegExp("^\\s*(?:"+names+")\\s*[:：]\\s*([^\\r\\n]+)","im"))?.[1]?.trim()||"";
    const emails=[...new Set([...value.matchAll(/[A-Z0-9.!#$%&'*+/=?^_~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/gi)].map(match=>cleanEmail(match[0])).filter(Boolean))];
    const website=pick("Website|Official website|官网|网站") || value.match(/https?:\/\/[^\s<>"，。]+/i)?.[0] || "";
    const phone=pick("Mobile|Phone|Telephone|手机|电话") || value.match(/(?:\+61|\+971|04|05)[ \d().-]{7,16}\d/)?.[0]||"";
    const company_name=pick("Company(?: name)?|Legal name|公司(?:名称)?|法定名称") || value.match(/<title[^>]*>\s*([^<]*)<\/title>/i)?.[1]?.split(/\s[|–—]\s/)[0] || "";
    return {company_name,website:safeURL(website.replace(/[).,;]+$/,"")),email:emails[0]||"",phone};
}
const inputFields = [
    "id","market","company_name","website","buyer_type","city","email","phone","source_url","source_date","source_version","checked_at","next_step","notes","stage","next_date",
    "legal_id","registration_status","registration_evidence","ownership","ownership_evidence","role_status",
    "employees_upper","employees_evidence","annual_revenue_aud_upper","revenue_evidence","local_size_status","trade_scope_evidence","size_signal",
    "team_website","team_professional","team_directory","re_export_evidence",
    "fit","demand","contact","activity","buyer_role","contact_basis","contact_channel","permission_evidence","scope_match"
];
export function normalizeLead(raw) {
    if(!raw || typeof raw!=="object") return null;
    const alias={...raw,company_name:raw.company_name??raw.company,phone:raw.phone??raw.mobiles_e164??raw.phones_e164,
        email:raw.email??raw.emails,source_url:raw.source_url??raw.source,local_size_status:raw.local_size_status??raw.uae_size_status};
    const row=Object.fromEntries(inputFields.map(key=>[key,text(alias[key])]));
    row.market=row.market.toUpperCase();
    if(!Object.hasOwn(markets,row.market)||!row.company_name) return null;
    row.company_name=row.company_name.slice(0,200);
    row.id=/^[\w-]{1,80}$/.test(row.id)?row.id:uid();
    row.website=safeURL(row.website); row.source_url=safeURL(row.source_url);
    row.source_date=Number.isFinite(Date.parse(row.source_date))?row.source_date.slice(0,36):"";
    row.checked_at=Number.isFinite(Date.parse(row.checked_at))?row.checked_at.slice(0,36):"";
    row.source_version=row.source_version.slice(0,48);
    row.email=cleanEmail(row.email.replace(/^[’']/,"").split(" | ")[0]);
    row.phone=row.phone.replace(/^[’']/,"").split(" | ")[0].slice(0,100);
    row.stage=inSet(row.stage,Object.keys(stages),"new");
    row.buyer_type=inSet(row.buyer_type,Object.keys(labels));
    row.registration_status=inSet(row.registration_status,["active","inactive","unknown"],"unknown");
    row.ownership=inSet(row.ownership,["independent","group","china_supplier","unknown"],"unknown");
    row.role_status=inSet(row.role_status,["buyer","peer","irrelevant","unknown"],"unknown");
    row.local_size_status=inSet(row.local_size_status,["micro_small","large","unknown"],"unknown");
    row.contact_basis=inSet(row.contact_basis,Object.keys(basisLabels),"unknown");
    row.contact_channel=inSet(row.contact_channel,Object.keys(channelLabels));
    row.size_signal=inSet(row.size_signal,["yes","no"],"no");
    row.scope_match=inSet(row.scope_match,["yes","no"],"no");
    const e=num(row.employees_upper), r=num(row.annual_revenue_aud_upper);
    row.employees_upper=Number.isInteger(e)&&e>=0?e:"";
    row.annual_revenue_aud_upper=r!==null&&Number.isFinite(r)&&r>=0?r:"";
    if(!/^\d{4}-\d{2}-\d{2}$/.test(row.next_date)) row.next_date="";
    for(const [key,options] of Object.entries(pointOptions)) row[key]=inSet(Number(row[key]),options.map(item=>item[0]),0);
    return row;
}
export function normalizeRFQ(raw) {
    if(!raw||typeof raw!=="object") return null;
    const row=Object.fromEntries(["id","market","title","product","quantity","reference","source_url","requirements","status","next_date","posted","notes"].map(key=>[key,text(raw[key])]));
    row.market=row.market.toUpperCase();
    if(!Object.hasOwn(markets,row.market)||!row.title) return null;
    row.title=row.title.slice(0,220);
    row.id=/^[\w-]{1,80}$/.test(row.id)?row.id:uid();
    row.source_url=safeURL(row.source_url);
    row.status=inSet(row.status,["open","verify","quoted","closed"],"verify");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(row.next_date)) row.next_date="";
    return row;
}
const slug=(s)=>s.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(" ")||"";
const legalKey=(row)=>text(row.legal_id).normalize("NFKC").toLowerCase().replace(/\s+/g,"");
function sameCompany(left,right) {
    if(left.market!==right.market) return false;
    const first=legalKey(left),second=legalKey(right);
    if(first && second) return first===second;
    if(!left.website||!right.website||!left.company_name||!right.company_name) return false;
    const host=(url)=>new URL(url).hostname.replace(/^www\./,"");
    const domain=host(left.website);
    return !shareDomains.some(s=>domain===s||domain.endsWith("."+s)) && domain===host(right.website) && slug(left.company_name)===slug(right.company_name);
}
export function mergeLeads(base, incoming) {
    const leads=[...base];
    let skipped=0,added=0,invalid=0;
    for (const raw of incoming) {
        const candidate=normalizeLead(raw);
        if(!candidate){invalid++;continue;}
        const sameIndex=leads.findIndex(existing=>existing.id===candidate.id||sameCompany(existing,candidate));
        if(sameIndex>=0){
            if(candidate.contact_basis==="denied") leads[sameIndex]={...leads[sameIndex],contact_basis:"denied",permission_evidence:candidate.permission_evidence};
            skipped++;
            continue;
        }
        leads.push(candidate); added++;
    }
    return {leads,added,skipped,invalid};
}
export function parseCSV(csv) {
    const source=String(csv??"").replace(/^\uFEFF/,"");
    const records=[];
    let row=[],field="",quoted=false;
    for(let i=0;i<source.length;i++){
        const ch=source[i];
        if(ch==='"'){
            if(quoted&&source[i+1]==='"'){field+='"';i++;}
            else if(quoted||field==="") quoted=!quoted;
            else field+=ch;
        } else if(!quoted&&(ch===","||ch==="\n"||ch==="\r")){
            row.push(field); field="";
            if(ch!==","){
                if(ch==="\r"&&source[i+1]==="\n") i++;
                if(row.some(Boolean)) records.push(row);
                row=[];
            }
        } else field+=ch;
    }
    if(quoted) throw Error("CSV 有未闭合引号。");
    row.push(field);
    if(row.some(Boolean)) records.push(row);
    const header=records.shift()?.map(value=>value.trim());
    if(!header?.includes("market") || !(header.includes("company_name")||header.includes("company"))) throw Error("CSV 需要 market 和 company_name 两列。");
    return records.map(values=>Object.fromEntries(header.map((key,i)=>[key,values[i]||""])));
}
export function leadsCSV(rows) {
    const headers=[...inputFields,"eligibility_score","total_score","contact_basis_score","gate","segment"];
    const encode=(value)=>{
        let cell=String(value??"");
        if(typeof value==="string"&&/^[\s]*[=+@-]/.test(cell)) cell="'"+cell;
        return '"'+cell.replaceAll('"','""')+'"';
    };
    return "\uFEFF"+[headers.map(encode).join(","),...rows.map(row=>{
        const score=scoreLead(row);
        const merged={...row,eligibility_score:score.qualification,total_score:score.priority,contact_basis_score:score.outreach,gate:score.gate,segment:score.segment};
        return headers.map(key=>encode(merged[key])).join(",");
    })].join("\r\n");
}
