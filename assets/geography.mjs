import countryData from "./country-data.mjs";

export const continents = {NA:"北美洲",SA:"南美洲",EU:"欧洲",AS:"亚洲",AF:"非洲",OC:"大洋洲"};
const priority = ["US","GB","DE","AU","AE","CA","FR","JP","SG","SA","NL","NZ","BR","ZA","MX","IN"];
const display = typeof Intl.DisplayNames === "function"?new Intl.DisplayNames(["zh-Hans"],{type:"region"}):null;
const chineseCodes = {AU:"澳大利亚",AE:"阿联酋",US:"美国",GB:"英国",RU:"俄罗斯",KR:"韩国",TW:"中国台湾",HK:"中国香港",MO:"中国澳门"};
const sorted = Object.keys(countryData).sort((a,b)=>{
    const ai=priority.indexOf(a),bi=priority.indexOf(b);
    if(ai>=0||bi>=0) return (ai<0?1000:ai)-(bi<0?1000:bi);
    return (chineseCodes[a]||display?.of(a)||countryData[a][0]).localeCompare(chineseCodes[b]||display?.of(b)||countryData[b][0],"zh");
});
export const markets = Object.fromEntries(sorted.map(code=>[code,chineseCodes[code]||display?.of(code)||countryData[code][0]]));
const cityLabels = {
    "New York City":"纽约","Los Angeles":"洛杉矶","Toronto":"多伦多","Vancouver":"温哥华","London":"伦敦","Manchester":"曼彻斯特","Berlin":"柏林","Hamburg":"汉堡","Paris":"巴黎","Lyon":"里昂","Madrid":"马德里",
    "Milan":"米兰","Warsaw":"华沙","Sydney":"悉尼","Melbourne":"墨尔本","Brisbane":"布里斯班","Perth":"珀斯","Dubai":"迪拜","Abu Dhabi":"阿布扎比","Sharjah":"沙迦","Ajman":"阿治曼","Tokyo":"东京","Seoul":"首尔",
    "Singapore":"新加坡","Riyadh":"利雅得","Jeddah":"吉达","Doha":"多哈","Auckland":"奥克兰","Cape Town":"开普敦","Johannesburg":"约翰内斯堡","Mexico City":"墨西哥城","São Paulo":"圣保罗","Mumbai":"孟买","Shanghai":"上海",
    "New Delhi":"新德里","Kuala Lumpur":"吉隆坡","Bangkok":"曼谷","Nairobi":"内罗毕","Lagos":"拉各斯","Jakarta":"雅加达","Amsterdam":"阿姆斯特丹","Tel Aviv":"特拉维夫","Istanbul":"伊斯坦布尔","Brussels":"布鲁塞尔"
};
const ranges = {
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
const defaultCities = {US:"New York City",GB:"London",DE:"Berlin",SA:"Riyadh",JP:"Tokyo",IN:"Mumbai",BR:"São Paulo",ZA:"Johannesburg"};
export const cities = Object.fromEntries(Object.entries(countryData).map(([code,data])=>{
    const extra=data[2].map(([name,lat,lon])=>[name,cityLabels[name]||name,[lat-.20,lon-.24,lat+.20,lon+.24]
        .map((value,i)=>Math.max(i%2===0?-90:-180,Math.min(i%2===0?90:180,Number(value.toFixed(4)))))]);
    const first=ranges[code]||[];
    const combined=[...first,...extra.filter(row=>!first.some(base=>base[0]===row[0]))];
    const preferred=defaultCities[code];
    if(preferred) combined.sort((a,b)=>(b[0]===preferred)-(a[0]===preferred));
    return [code,combined];
}));
export const marketEnglish=(code)=>countryData[code]?.[0]||"";
export const continentOf=(code)=>countryData[code]?.[1]||"";
export const inMarket=(scope,code)=>scope==="all"||scope===code||scope.startsWith("region:")&&continentOf(code)===scope.slice(7);
export const countryChoices=()=>Object.entries(markets);
export const scopeChoices=()=>[["all","全球多市场"],...Object.entries(continents).map(([code,name])=>["region:"+code,name]),...countryChoices().filter(([code])=>code!=="CN")];
export const scopeName=(scope)=>scope==="all"?"全球":continents[scope.slice(7)]||markets[scope]||scope;
export function mapEndpoint(market){
    const regional = {NA:"na",SA:"sa",EU:"",AS:"as",AF:"af",OC:"oc"};
    const central=["MX","GT","BZ","SV","HN","NI","CR","PA","DO","CU","HT","JM","BS","TT","BB","AG","GD","LC","DM","KN","VC"];
    const continent=continentOf(market);
    if(!continent) return "";
    const suffix=central.includes(market)?"ca":regional[continent];
    const base="https://ovp.dresel.systems/api"+(suffix?"-"+suffix:"");
    return base+"/interpreter";
}
