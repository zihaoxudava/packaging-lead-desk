import {readFile,writeFile} from "node:fs/promises";
import world from "../assets/world-index.mjs";
import {cities,mapEndpoint} from "../assets/geography.mjs";
import {consolidate,directoryCandidates,indexSourceURL,osmCandidates,overpassQuery} from "../assets/discovery.js";
import {excludedGroups} from "../assets/factory.mjs";

const knownIndexes=[{file:"business-AU.json",markets:["AU"]},{file:"business-AE.json",markets:["AE"]},...world];
const rotate=["GB","US","CA","SG","DE","FR","NZ","SE","NL","ES","JP","ZA","SA","QA","BR"];
const days=Math.floor(Date.now()/86_400_000);

async function mapCandidates(market,city){
    const parameters=new URLSearchParams({data:overpassQuery(market,city,"all")});
    try{
        const response=await fetch(mapEndpoint(market)+"?"+parameters,{signal:AbortSignal.timeout(17000)});
        if(!response.ok) throw Error("HTTP "+response.status);
        const result=await response.json();
        if(result.remark&&!result.elements?.length) throw Error("map_timeout");
        return {market,city,ok:true,rows:osmCandidates(result,market,city)};
    }catch{
        return {market,city,ok:false,rows:[]};
    }
}

const focal=[["AU",cities.AU[days%4][0]],["AE",cities.AE[days%4][0]],
    [rotate[days%rotate.length],cities[rotate[days%rotate.length]][0][0]]];
const mapTask=Promise.all(focal.map(([market,city])=>mapCandidates(market,city)));
const indexes=await Promise.all(knownIndexes.map(async ({file,markets})=>{
    const payload=JSON.parse(await readFile(new URL("../assets/"+file,import.meta.url),"utf8"));
    return {release:payload.release,file,rows:markets.flatMap(market=>directoryCandidates(payload,market,""))};
}));
const maps=await mapTask;
const directory=consolidate(indexes.flatMap(item=>item.rows),"all","");
const rows=[...indexes.flatMap(item=>item.rows),...maps.flatMap(item=>item.rows)].filter(row=>row.website)
    .map(row=>({name:row.name,market:row.market,city:row.city,role:row.role,website:row.website,
        source:row.source,source_url:indexSourceURL(row)}));
await writeFile(process.argv[2],JSON.stringify({rows,maps:maps.map(({rows,...item})=>({...item,count:rows.length})),
    exclusions:excludedGroups,releases:[...new Set(indexes.map(item=>item.release))],
    directory:{candidates:directory.length,markets:new Set(directory.map(row=>row.market)).size,
        added:directory.filter(row=>row.indexAddedAt&&Date.parse(row.indexAddedAt)>=Date.now()-7*86400000).length}}));
console.log(JSON.stringify({site_candidates:rows.length,markets:new Set(rows.map(row=>row.market)).size,map_queries:maps.filter(item=>item.ok).length}));
