// Company-claimed production. Domains also catch trading names and local branches.
const reviewedFactories = [
    {market:"AU",name:"Abbe",domains:["abbe.com.au"],source:"https://www.abbe.com.au/abbe-industrial-packaging-pty-ltd/"},
    {market:"AU",name:"Bang Packaging",domains:["bangpackaging.com.au"],source:"https://bangpackaging.com.au/faqs/"},
    {market:"AE",name:"Box By Hand",domains:["boxbyhand.com","fikrah-loun.com"],source:"https://www.fikrah-loun.com/about-us/"},
    {market:"AE",name:"The RPS",domains:["therpsllc.com"],source:"https://therpsllc.com/product/rigid-boxes-printing-supplier-dubai/"},
    {market:"AE",name:"National Polystyrene Packaging Factory",domains:["nppfdubai.com"],source:"https://nppfdubai.com/About-Us/"},
    {market:"FR",name:"Prestige Packaging Industries",domains:["prestige-industries.fr"],source:"https://prestige-industries.fr/fabricant-packaging-luxe/"},
    {market:"IN",name:"Gurgaon Packaging",domains:["gurgaonpackaging.com"],source:"https://www.gurgaonpackaging.com/about"}
];
// Bloomex describes multiple national operations in its corporate profile.
export const excludedGroups=["bockersandpony.com.au","elzit.com","bloomex.com.au","bloomex.ca","bloomex.co.nz","bloomex.com"];
export function groupEvidence(website){
    const domain=hostname(website);
    return excludedGroups.some(value=>domain===value||domain.endsWith("."+value));
}

const packaging=/\b(?:packag(?:ing|es?)|(?:gift|rigid|paper|cardboard|corrugated|presentation|jewell?ery|perfume) box(?:es)?|cartons?|foam inserts?|eva foam)\b|verpackung|kartonagen|emballage|coffret|empaque|embalagem|礼盒|纸箱|包装|包裝|化粧箱|علب|تغليف/iu;
const relatedLine=/\b(?:gift boxes?|rigid boxes?|paper boxes?|cardboard boxes?|corrugated(?: boxes?| cartons?)?|cartons?|foam inserts?|eva foam)\b/iu;
const lineThenFactory=/\b(?:packaging|gift boxes?|rigid boxes?|paper boxes?|cardboard boxes?|corrugated(?: boxes?| cartons?)?|cartons?|foam inserts?|eva foam)\s+(?:manufactur(?:ers?|ing)|factor(?:y|ies)|manufacturing plant|production (?:plant|facility|line))\b/iu;
const factoryThenLine=/\b(?:manufacturers? of|manufacturing of|factory for|producer of)\s+(?:custom\s+)?(?:packaging|(?:gift|rigid|paper|cardboard|corrugated) boxes?|cartons?|foam inserts?|eva foam)\b/iu;
const localProduction=/\b(?:kartonagenfabrik|verpackungshersteller|schachtelhersteller|verpackungsfabrik|fabricant (?:d['’]|de )(?:emballage|bo[iî]tes|coffrets)|f[aá]brica de (?:cajas|cart[oó]n|embalagens|caixas|empaques))|(?:礼盒|紙箱|纸箱|包装|包裝|段ボール)(?:工厂|工廠|製造工場|工場|メーカー|厂家)|مصنع\s+(?:لصناعة\s+)?(?:العلب|علب|التغليف|تغليف)|لصناعة\s+العلب/iu;
const selfRun=/\b(?:our (?:own\s+)?(?:production|manufacturing) (?:facilit(?:y|ies)|plants?|lines?)|our own factor(?:y|ies)|we (?:own|operate|run) (?:an? |our )?(?:packaging |box |manufacturing |production )?(?:factor(?:y|ies)|(?:manufacturing|production) (?:plants?|facilit(?:y|ies)|lines?))|(?:we (?:make|produce|manufacture)\b.{0,125}\bin[- ]house|\bin[- ]house\s+(?:box|carton|packaging|foam insert|eva foam)\s+(?:manufacturing|production)))\b|(?:自有|自设|自設)(?:.{0,10})(?:工厂|工廠|生产线|生產線)/iu;
const manufacturingCategory=/^(?:manufacturer|manufacturing|paper mill|(?:carton|paper(?:board)? packaging|packaging|box|foam insert) manufactur(?:er|ing)|(?:carton|box|packaging) factory)$/iu;
const referral=/\b(?:sourc(?:e|es|ing) from|partner(?:s|ed|ing)? with|our partner(?:s|['’]s)?|third.party|independent supplier|network of|outsource(?:s|d)? to|we (?:do not|don['’]t) (?:own|operate|run|manufacture)|we have no)\b/iu;
const fold=(text)=>String(text??"").normalize("NFKC").toLowerCase();
function hostname(website){
    try {
        const input=String(website??"").trim();
        return new URL(input.includes("://")?input:"https://"+input).hostname.replace(/^www\./,"");
    } catch { return ""; }
}
function reviewedFactory(name,website,market){
    const host=hostname(website);
    const normalized=fold(name).trim().replace(/\b(?:llc|limited|ltd|pty|pvt|inc)\b/g," ").replace(/[^\p{L}\p{N}]+/gu," ").trim();
    return reviewedFactories.find(factory=>
        factory.domains.some(domain=>host===domain||host.endsWith("."+domain))||
        (factory.market===market&&normalized===fold(factory.name)));
}

export function factoryEvidence({name="",category="",website="",market="",description="",industrial=""}={}){
    const reviewed=reviewedFactory(name,website,market);
    if(reviewed) return {label:"官网披露自营包装生产",source:reviewed.source};
    const businessName=fold(name);
    const classification=fold(category).replaceAll("_"," ").trim();
    if(lineThenFactory.test(businessName)||factoryThenLine.test(businessName)||localProduction.test(businessName)){
        return {label:"企业名称有同类生产信号"};
    }
    const context=businessName+" "+classification;
    if((manufacturingCategory.test(classification)&&relatedLine.test(context))||
        (/^(?:factory|manufacturing|packaging)$/i.test(industrial)&&relatedLine.test(context))){
        return {label:"目录或地图标为相关生产企业"};
    }
    // An explicit first-party statement is stronger than mentions of partner factories.
    const text=fold(description);
    for(const sentence of text.split(/[.!?。！？\n]+/u)){
        if(selfRun.test(sentence)&&packaging.test(context+" "+sentence)&&!referral.test(sentence)){
            return {label:"公开简介有自营同类生产信号"};
        }
    }
    return null;
}

const selfFactoryPhrases=["our own factory","our own packaging factory","our own manufacturing facility","自有礼盒工厂"];
export function withFactorySearchExclusions(engine,query,url){
    if(!["Google","Bing"].includes(engine)) return {query,url};
    const extra=selfFactoryPhrases.map(phrase=>(engine==="Google"?'-"':'NOT "')+phrase+'"').join(" ");
    const combined=engine==="Google"?query+" "+extra:extra+" "+query;
    const target=new URL(url);
    target.searchParams.set("q",combined);
    return {query:combined,url:target.href};
}
