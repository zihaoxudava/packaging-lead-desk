import {safeURL} from "./core.mjs";

const host=(url)=>{
    try{return new URL(safeURL(url)).hostname.toLowerCase().replace(/^www\./,"");}
    catch{return "";}
};
const company=(name)=>String(name??"").normalize("NFKC").toLowerCase()
    .replace(/\b(?:pty|ltd|llc|limited|fze|fzco|llp)\b/gi," ")
    .replace(/(?:\bl\.l\.c\b|\bp\.t\.y\b)/gi," ")
    .replace(/[^\p{L}\p{N}]+/gu," ").trim();
export function auditFor(row,records=[]){
    const comparable=records.filter(record=>record.market===row.market);
    const website=host(row.website);
    const name=company(row.name);
    return comparable.find(record=>Boolean(website)&&website===record.host) ||
        comparable.find(record=>record.status!=="open"&&Boolean(name)&&name===company(record.name)) || null;
}
export function officialOpen(record,today=new Date().toISOString().slice(0,10)){
    if(!record||record.status!=="open"||record.ownership!=="buyer"||!record.item?.trim()||!record.summary?.trim()) return false;
    if(!record.host || host(record.url)!==record.host) return false;
    return !record.deadline || (/^\d{4}-\d{2}-\d{2}$/.test(record.deadline)&&record.deadline>=today);
}
export function platformToRFQ(item){
    return {
        id:"public-rfq-"+item.reference,
        market:item.market,title:item.product,product:item.product,quantity:item.quantity,
        reference:item.reference,source_url:item.url,requirements:item.specs,posted:item.posted,
        status:"verify",notes:item.platform+" · "+item.buyer+"。原帖是否仍收报价待核。"
    };
}
