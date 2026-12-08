const shopScenes = {
    fragrance: ["香水与试香套装", '"perfume" "discovery set" "independent"', "niche perfume studio"],
    candles: ["香薰与手作蜡烛", '"hand poured" "candle" "gift set"', "hand poured candle shop"],
    jewellery: ["首饰与文创小店", '"handmade jewellery" "gift box"', "independent jewellery studio"],
    chocolate: ["巧克力与精品食品", '"small batch" "chocolate" "gift boxes"', "artisan chocolate gift shop"],
    gifting: ["礼篮与本地礼品店", '"gift hampers" "small business" "corporate"', "independent gift hamper shop"],
    beauty: ["护肤和手作洗护", '"small batch" "skincare" "gift set"', "independent skincare gift sets"],
};
export {shopScenes};
const sceneClues = {
    fragrance:/perfum|fragrance|attar|oud|عطور/i,
    candles:/candle|wax melts|home fragrance|شموع/i,
    jewellery:/jewel|jewell|silver studio|earring|مجوهرات/i,
    chocolate:/chocolat|confection|bonbon|artisan food|شوكولاتة/i,
    gifting:/gift shop|gifting|hamper|gift basket|هدايا/i,
    beauty:/skin care|skincare|cosmetic|beauty|handmade soap|صابون/i,
};

export const matchesShopScene = (scene,text) => scene==="all"
    ? Object.values(sceneClues).some(clue=>clue.test(text))
    : Boolean(sceneClues[scene]?.test(text));

export function shopSearchLinks(scene, market, negatives) {
    const selected = shopScenes[scene];
    if (!selected) return [];
    const where = market ? ' "'+market+'"' : "";
    const exclusion = [...new Set([...negatives,'"box manufacturer"','"foam manufacturer"','"packaging manufacturer"'])];
    const links = ["Google","Bing"].map(engine=>{
        const google=engine==="Google";
        const terms=exclusion.map(value=>(google?"-":"NOT ")+value).join(" ");
        const q=selected[1]+where+" "+terms;
        return [engine,(google?"https://www.google.com/search?q=":"https://www.bing.com/search?q=")+encodeURIComponent(q)];
    });
    const mapTerms=[selected[2],market,...exclusion.map(value=>"-"+value)].filter(Boolean).join(" ");
    return [...links,["Google Maps","https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(mapTerms)]];
}
