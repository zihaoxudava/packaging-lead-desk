import {marketEnglish,scopeName} from "./geography.mjs";

const personas=[
    ["企业礼品公司",'"corporate gifts" "custom gift boxes"',"有企业礼赠方案的独立小型公司"],
    ["促销品经销商",'"promotional merchandise" "presentation boxes"',"负责客户活动或品牌礼赠的促销经销商"],
    ["小众消费品牌",'"niche fragrance" "gift set packaging"',"经营香氛、珠宝或独立消费品系列的品牌"],
    ["零售商家",'"gift boutique" "custom packaging"',"经营礼物店、自营礼品系列或季节礼盒的商家"],
    ["包装进口商",'"packaging importer" "rigid gift box"',"外采纸盒并服务当地品牌的包装贸易商"],
    ["转口贸易商",'"re-export" "gift packaging"',"有礼品包装渠道且有待核的转口商"],
];
export function globalSearchTemplates(market,negatives=[]){
    const location=marketEnglish(market)||"international";
    const where=location==="international"?"":' "'+location+'"';
    const engines=["Google","Bing"];
    return personas.flatMap(([label,terms,intent],i)=>engines.map(engine=>{
        const google=engine==="Google";
        const blacklist=negatives.map(word=>(google?"-":"NOT ")+word).join(" ");
        const query=google?terms+where+" "+blacklist:blacklist+" "+terms+where;
        const url=(google?"https://www.google.com/search?q=":"https://www.bing.com/search?q=")+encodeURIComponent(query);
        return ["global-"+i+"-"+engine,engine,label,intent+"。官网还需核身份与采购。",query,url];
    }));
}
export function globalNative(market){
    const region=marketEnglish(market)||"";
    return [
        ["Google Maps","corporate gifts "+region,"本地企业礼赠、定制包装与活动供应商"],
        ["Google Maps","gift box packaging "+region,"查看经营定制礼盒和包装的本地实体"],
        ["Google Maps","promotional products "+region,"查促销品渠道是否设有礼品组合或包装业务"],
        ["LinkedIn 职务","\"founder\" OR \"buyer\" OR \"procurement manager\"","小众品牌、礼品经销和实际采购角色"],
        ["Facebook 企业主页","custom gift boxes "+region,"查看本地礼盒业务和买家公开发布的消息"],
        ["Instagram","custom gift box "+region,"发现品牌礼品方案并回官网核验"]
    ];
}
