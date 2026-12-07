(()=>{
"use strict";
const assets=window.carStudy.assets;const appSymbols=["t-home","t-journal","t-insights","t-car","t-pump","gauge","wrench","shield","bell"];
document.body.insertAdjacentHTML("afterbegin",window.carStudy.artwork);
document.querySelector(".defs defs").insertAdjacentHTML("beforeend","<symbol id=\"brand-t-home\" viewBox=\"0 0 24 24\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <path d=\"M3.5 11.2 12 4.5l8.5 6.7\"/><path d=\"M6 10v9.5h12V10\"/><path d=\"M10 19.5v-5h4v5\"/>\n  </g></symbol><symbol id=\"brand-t-journal\" viewBox=\"0 0 24 24\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <rect x=\"5\" y=\"3.5\" width=\"14\" height=\"17\" rx=\"2.5\"/><path d=\"M8.5 8h7M8.5 11.5h7M8.5 15h4\"/><path d=\"M15.5 3.5v3l1.3-1 1.2 1v-3\"/>\n  </g></symbol><symbol id=\"brand-t-insights\" viewBox=\"0 0 24 24\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <path d=\"M4 19.5h16\"/><path d=\"M5 14.5 9.5 10l3.5 3 6-6.5\"/><circle cx=\"19\" cy=\"6.5\" r=\"1.9\" fill=\"currentColor\" stroke=\"none\"/>\n  </g></symbol><symbol id=\"brand-t-car\" viewBox=\"0 0 24 24\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <path d=\"M4 13.5 5.7 9a2 2 0 0 1 1.9-1.3h8.8a2 2 0 0 1 1.9 1.3l1.7 4.5\"/><path d=\"M3.5 13.5h17v4a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z\"/><circle cx=\"7.5\" cy=\"16\" r=\"1.1\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"16.5\" cy=\"16\" r=\"1.1\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M8 7.7V6.5M16 7.7V6.5\"/>\n  </g></symbol><symbol id=\"brand-t-pump\" viewBox=\"0 0 24 24\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <rect x=\"4\" y=\"3.5\" width=\"9.5\" height=\"17\" rx=\"2\"/><rect x=\"6.3\" y=\"6.2\" width=\"4.9\" height=\"3.6\" rx=\".8\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M2.8 20.5h12\"/><path d=\"M13.5 9.5h2a1.8 1.8 0 0 1 1.8 1.8v5a1.7 1.7 0 0 0 3.4 0V9.2l-2.4-2.4\"/>\n  </g></symbol><symbol id=\"brand-gauge\" viewBox=\"0 0 24 24\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <path d=\"M4.5 18a9 9 0 1 1 15 0\"/><path d=\"m12 13 4-4\"/>\n  </g></symbol><symbol id=\"brand-wrench\" viewBox=\"0 0 24 24\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <path d=\"M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3z\"/><path d=\"M14.5 6.5 17 4\"/>\n  </g></symbol><symbol id=\"brand-shield\" viewBox=\"0 0 24 24\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <path d=\"M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z\"/><path d=\"m9 12 2 2 4-4\"/>\n  </g></symbol><symbol id=\"brand-bell\" viewBox=\"0 0 24 24\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.85\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n    <path d=\"M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z\"/><path d=\"M10 20.5h4\"/>\n  </g></symbol>");
document.getElementById("system").outerHTML=window.carStudy.systemBar;
"use strict";
const CURRENCY_DISPLAY_FRACTION_DIGITS = 0;
const currencyNumber = new Intl.NumberFormat("he-IL", {
    minimumFractionDigits: CURRENCY_DISPLAY_FRACTION_DIGITS,
    maximumFractionDigits: CURRENCY_DISPLAY_FRACTION_DIGITS,
});
/**
 * Design v3 §5: the number, then a narrow no-break space (U+202F), then ₪.
 * The same string is used inside LTR numeric islands, so the symbol always
 * trails the digits and can never wrap away from them.
 */
const CURRENCY_SEPARATOR = "\u202F";
const CURRENCY_SYMBOL = "₪";
const withCurrency = (digits) => `${digits}${CURRENCY_SEPARATOR}${CURRENCY_SYMBOL}`;
/** 216.77 → "217 ₪" (U+202F). Display only: never use this to calculate or persist money. */
function shekel(value) {
    return Number.isFinite(value) ? withCurrency(currencyNumber.format(Math.abs(value))) : "—";
}
/** Signed whole-shekel delta, sign before the number ("−2 ₪"). Rounded zero has no misleading sign. */
function shekelSigned(value) {
    if (!Number.isFinite(value))
        return "—";
    const sign = Math.round(Math.abs(value)) === 0 ? "" : value < 0 ? "\u2212" : "+";
    return `${sign}${shekel(value)}`;
}
const unitPriceNumber = new Intl.NumberFormat("he-IL", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});
/** 7.35 → "7.35 ₪" (U+202F). A per-litre price is meaningless rounded to the shekel. */
function price(value) {
    return Number.isFinite(value) ? withCurrency(unitPriceNumber.format(value)) : "—";
}

const $=id=>document.getElementById(id);
const ic=(name,cls="")=>'<svg aria-hidden="true" focusable="false" class="ic '+cls+'"><use href="#i-'+name+'"/></svg>';
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const safeNum=(n,dec=0)=>Number(n).toLocaleString("he-IL",{minimumFractionDigits:dec,maximumFractionDigits:dec});
const unit=(n,u,dec=0)=>'<bdi dir="ltr">'+safeNum(n,dec)+'</bdi> '+u;
const cash=(n,dec=0)=>'<bdi dir="ltr">'+safeNum(n,dec)+' ₪</bdi>';
const btn=(act,label,symbol,type="secondary")=>'<button class="'+type+'" data-act="'+act+'">'+ic(symbol)+esc(label)+'</button>';
const stations=window.carStudy.stations;
const byId=new Map(stations.map(s=>[s[0],s]));
const norm=s=>String(s).normalize("NFKD").replace(/[\u0591-\u05c7]/g,"").replace(/["׳״']/g,"").replace(/[^\p{L}\p{N}]+/gu," ").trim().toLowerCase();
const index=new Map(stations.map(s=>[s[0],norm([s[1],s[2],s[3]].join(" "))]));
const visits=[
 ["2026-11-27","1661",34,7.18,44265],["2026-11-18","2554",32,7.24,43775],
 ["2026-11-10","1661",36,7.19,43358],["2026-11-04","950",34,7.11,42912],
 ["2026-10-28","1661",33,7.15,42410],["2026-10-21","1661",35,7.16,42000]
].map(([day,id,liters,price,odo])=>({day,id,liters,price,odo,total:Math.round(liters*price*100)/100,at:Date.parse(day+"T10:00:00Z")}));
const today=Date.parse("2026-12-03T10:00:00Z"),dayLength=86400000;
const daysAgo=r=>Math.round(((state.sample==="after-fill"?visits[0].at:today)-r.at)/dayLength);
const dateLabel=day=>new Intl.DateTimeFormat("he-IL",{day:"numeric",month:"short",timeZone:"Asia/Jerusalem"}).format(new Date(day+"T10:00:00Z"));
function median(values){const v=[...values].sort((a,b)=>a-b),i=Math.floor(v.length/2);return v.length%2?v[i]:(v[i-1]+v[i])/2;}
const typical=median(visits.map(v=>v.liters));
const cadence=median(visits.slice(1).map((v,i)=>(visits[i].at-v.at)/dayLength));
const economy=Number(((visits[0].odo-visits.at(-1).odo)/visits.slice(0,-1).reduce((sum,r)=>sum+r.liters,0)).toFixed(1));
const tank={capacity:50,reserve:.25};
const announcedChange={delta:.12,starts:"4 בדצמבר · 00:00"};
const rates={"1661":7.24,"2139":7.18,"950":6.94,"2554":7.34};
const conditions={"2554":["המסגר 24, תל אביב","כניסה מרחוב חומה ומגדל"],"2668":["צומת קדימה","כביש 4 לכיוון צפון"]};
const state={sample:"city",mode:"drive",night:false,root:"drive",stack:[],sort:"near",modal:null};
const known=()=>state.sample!=="nohistory";
const gps=()=>state.sample!=="offline";
const desert=()=>state.sample==="desert";
const kilometers=s=>companion.kilometers(s);
const distance=s=>!gps()?"":kilometers(s)<1?Math.round(kilometers(s)*1000)+" מ׳ בקו אווירי":safeNum(kilometers(s),1)+" ק״מ בקו אווירי";
const shortAddress=s=>conditions[s[0]]?.[0]||(s[8]?s[8]+", תל אביב":s[3]);
const localReceipts=()=>known()?receipts:[];
const atStation=s=>localReceipts().filter(v=>v.id===s[0]);
function areaPool(){
 if(!gps())return [...new Set(localReceipts().map(v=>v.id))].map(id=>byId.get(id));
 const ordered=desert()||state.sample==="at-pump"?[...stations].sort((a,b)=>kilometers(a)-kilometers(b)):stations;
 const within=ordered.filter(s=>kilometers(s)<=10);
 if(within.length)return within;
 const further=ordered.filter(s=>kilometers(s)<=25);
 return further.length?further:ordered.slice(0,3);
}
function featured(){
 const pool=areaPool();
 return reserveLow() && gps() ? pool[0] : pool.find(s=>atStation(s).length)||pool[0]||null;
}
function personalDiscount(s){return known()&&s[0]==="1661"?.20:0;}
function quote(s,liters=plannedPurchase()){
 const pump=state.sample==="unknown"?undefined:rates[s[0]];
 if(pump===undefined)return null;
 const discount=personalDiscount(s);
 const price=Number((pump-discount).toFixed(2));
 if(!known()||!gps()||!(liters>0))return {pump,discount,price,total:null};
 const detour=kilometers(s)*2/economy*price;
 return {pump,discount,price,fill:price*liters,detour,total:price*liters+detour};
}
function brand(s){const uri=assets.brands[s[2]];return '<span class="brand" aria-hidden="true">'+(uri?'<img src="'+uri+'" alt="">':ic("station"))+'</span>';}
const frame=()=>state.stack.at(-1)||{kind:state.root};
function pinAt(s){const r=Math.PI/180,base=32.091*r,m=6378137*Math.cos(base)/6.15,merc=x=>Math.log(Math.tan(Math.PI/4+x/2));return [348+(s[5]-34.7778)*r*m,361-(merc(s[4]*r)-merc(base))*m];}
const archive = [
  ["2026-05-17", "1735", 32, 7.05, 39120],
  ["2026-04-22", "2430", 35, 7.09, 38420]
].map(([day,id,liters,price,odo]) => ({day,id,liters,price,odo,total:Math.round(liters*price*100)/100,at:Date.parse(day+"T10:00:00Z")}));
const receipts = [...visits, ...archive];
const receiptByDate = new Map(receipts.map(r => [r.day,r]));
const receiptPlaces = new Map([["1661","תל אביב"],["2554","תל אביב"],["950","תל אביב"],["1735","ירושלים"],["2430","חיפה"]]);
const referenceFixture = {day:"2026-11-27", id:"1661", fuel:"95", service:"self", region:"mainland", price:7.36};
const reserveLow = () => state.sample === "low";
const level = () => known() ? companion.trip().liters / tank.capacity : null;
const spaceInTank = () => known() ? tank.capacity - companion.trip().liters : null;
const distanceToReserve = () => Math.round(Math.max(0,level()-tank.reserve)*tank.capacity*economy/5)*5;
function newestReference(r){
  if(!known() || !r || r !== localReceipts()[0] || daysAgo(r)>7 || daysAgo(r)<0) return null;
  const reference=referenceFixture;
  if(r.id!==reference.id || r.day!==reference.day || reference.fuel!=="95" || reference.service!=="self" || reference.region!=="mainland") return null;
  const paid=r.total/r.liters, perLiter=reference.price-paid, saving=reference.price*r.liters-r.total;
  return perLiter>=.01 && saving>=1 ? {reference:reference.price,paid,perLiter,saving} : null;
}
function plannedPurchase(){return known() ? Math.min(typical,Math.round(spaceInTank())) : typical;}
function rankedNearby(liters=plannedPurchase()){
  return areaPool().map(station => ({station,quote:quote(station,liters)}))
    .filter(record => record.quote?.total!=null)
    .sort((a,b) => a.quote.total-b.quote.total || kilometers(a.station)-kilometers(b.station));
}
function newPair(primary=featured()){
  if(!primary||quote(primary)?.total==null)return null;
  const other=rankedNearby().find(record=>record.station[0]!==primary[0]);
  return other ? {kind:"pair", firstId:primary[0], otherId:other.station[0], amount:plannedPurchase()<typical?"fill":"usual", chosen:null} : null;
}
function pairLiters(f){
  if(f.amount==="topup") return 10;
  if(f.amount==="fill") return Math.round(spaceInTank());
  return typical;
}
function pairValues(f){
  const liters=pairLiters(f), stations=[byId.get(f.firstId),byId.get(f.otherId)];
  const [first,other]=stations.map(station=>({station,quote:quote(station,liters)}));
  const gap=other.quote.total-first.quote.total;
  const winner=Math.abs(gap)<.005?null:gap<0?other:first;
  const selected=stations.find(s=>s[0]===f.chosen) || winner?.station || first.station;
  return {first,other,liters,gap,winner,selected};
}
function tippingPoint(a,b){
  const priceGap=a.quote.price-b.quote.price;
  if(Math.abs(priceGap)<.001) return "";
  const cheaper=priceGap>0?b:a;
  const other=priceGap>0?a:b;
  const threshold=(cheaper.quote.detour-other.quote.detour)/Math.abs(priceGap);
  if(threshold<=0 || threshold>=tank.capacity) return "";
  return "מ־"+(Math.floor(threshold+1e-9)+1)+" ל׳, "+cheaper.station[1]+" משתלמת יותר.";
}
const cityStops = [
  {name:"ירושלים",ids:["1735","2058","2351","2439","2385","1720","2168"]},
  {name:"חיפה",ids:["2430","1990","2355","2230","2301","1892","1673"]},
  {name:"תל אביב",ids:["1661","2139","2065","950","2149","2293","2554"]},
  {name:"מצפה רמון",ids:["1893","2789","2851"]},
  {name:"אילת",ids:["2700","2817","2835","2127","1836","1916"]},
  {name:"באר שבע",ids:["1921","2066","2685","2994","2595","2233"]}
];

const family=document.body.dataset.family;
const isTank=family==="tank";
const allTopics=[
 ["consumption","צריכה","t-insights"],["tank","המכל","gauge"],["receipts","קבלות","t-journal"],
 ["spending","הוצאות","layers"],["prices","מחירי דלק","tag"],["travel","מרחקי נסיעה","roads"],
 ["care","טיפולים ותזכורות","wrench"],["ownership","עלות הרכב","shield"],["offers","הנחות בתחנות","fav"],
 ["issues","תקלות","bell"],["peers","השוואת צריכת דלק","dash"],["documents","מסמכי הרכב","shield"],["business","דוח לעסק","t-journal"]
];
const availableTopics=()=>{
 const items=allTopics.filter(t=>t[0]!=="business"||state.sample==="business");
 return isTank?[items.find(t=>t[0]==="ownership"),...items.filter(t=>t[0]!=="ownership")]:items;
};
const pages=[
 ["home","בית","מסך הבית"],["overview","בית","כל התקצירים"],
 ["stations","תחנות","תחנות באזור"],["map","תחנות","מפת התחנות"],["search","תחנות","חיפוש תחנה"],["details","תחנות","פרטי תחנה"],["access","תחנות","כניסה לתחנה"],
 ["versus","תחנות","השוואת עצירות"],["alternative","תחנות","בחירת תחנה להשוואה"],["estimate","תחנות","עלות עצירה"],["method","תחנות","איך חושבה העלות"],["offers","תחנות","הנחות בתחנות"],["handoff","תחנות","ניווט לתחנה"],
 ["consumption","תובנות","צריכת דלק"],["segment","תובנות","צריכה בין שני תדלוקים"],["prices","תובנות","מחירי הדלק ששילמתי"],["spending","תובנות","הוצאות חודשיות"],["peers","תובנות","השוואת צריכת דלק"],["market","תובנות","עדכון מחיר"],
 ["history","יומן","קבלות ויומן הרכב"],["parked","יומן","רישום בעצירה"],["receipt","יומן","קבלת תדלוק"],["month","יומן","סיכום תדלוקים חודשי"],["event","יומן","פרטי רישום"],
 ["vehicle","רכב","הרכב שלי"],["tank","רכב","דלק וטווח נסיעה"],["travel","רכב","מרחקי נסיעה"],["care","רכב","טיפולים ותזכורות"],["service-plan","רכב","פרטי הטיפול הבא"],["ownership","רכב","עלות הרכב"],["policy","רכב","ביטוח ורישוי"],["issues","רכב","תקלות למעקב"],["documents","רכב","מסמכי הרכב"],["business","רכב","דוח חודשי לעסק"]
];
const extraRecords=[
 {id:"cabin",kind:"service",day:"2026-11-21",title:"החלפת מסנן מזגן",place:"מוסך העיר",odometer:43940,total:260,note:"הוחלף מסנן תא הנוסעים.",account:"care"},
 {id:"parking",kind:"expense",day:"2026-11-12",title:"חניה חודשית",place:"חניון מרכז העיר",total:120,note:"מנוי חניה לנובמבר.",account:"other"},
 {id:"inspection",kind:"service",day:"2026-10-24",title:"בדיקת חורף",place:"מוסך העיר",odometer:42200,total:340,note:"נבדקו צמיגים, תאורה ונוזלים.",account:"care"},
 {id:"wash",kind:"expense",day:"2026-10-11",title:"שטיפת רכב",place:"שטיפת השדרה",total:44,note:"שטיפה פנימית וחיצונית.",account:"other"}
];
const annualCosts=[{id:"insurance",name:"ביטוח רכב",value:3480,icon:"shield",start:"1 בינואר 2026",end:"31 בדצמבר 2026"},{id:"license",name:"רישוי שנתי",value:1560,icon:"t-car",start:"1 באפריל 2026",end:"31 במרץ 2027"}];
const peerFigures=[12,12.4,12.8,13.1,13.5,13.7,14.1,14.4];
const dueAt=45000,carName="טויוטה קורולה",plateText="00-347-00";
const segments=visits.slice(0,-1).map((r,i)=>{
 const start=visits[i+1],km=r.odo-start.odo;
 return {day:r.day,from:start.day,km,liters:r.liters,eff:km/r.liters,at:r.at,odo:r.odo};
});
const fleetMean=peerFigures.reduce((a,b)=>a+b)/peerFigures.length;
const sum=(xs,fn)=>xs.reduce((v,x)=>v+fn(x),0);
const countLabel=(n,single,double,many)=>n===1?single:n===2?double:n+" "+many;
const entryCount=n=>countLabel(n,"רישום אחד","שני רישומים","רישומים");
const fillCount=n=>countLabel(n,"תדלוק אחד","שני תדלוקים","תדלוקים");
const fuelReceiptCount=n=>countLabel(n,"קבלה אחת","שתי קבלות","קבלות");
const months=[["2026-11","נובמבר"],["2026-10","אוקטובר"]];
const monthName=id=>months.find(m=>m[0]===id)?.[1]||"נובמבר";
const calendar=day=>dateLabel(day)+" "+day.slice(0,4);
const money=n=>'<bdi dir="ltr" class="money">'+esc(shekel(n))+'</bdi>';
const perLiter=n=>'<bdi dir="ltr" class="money">'+esc(price(n))+'</bdi>';
const litersText=n=>unit(n,"ל׳");
const dataEvents=()=>known()?[...localReceipts().map(r=>({id:r.day,kind:"fuel",day:r.day,title:byId.get(r.id)[1],total:r.total,place:shortAddress(byId.get(r.id)),station:r.id,odometer:r.odo,record:r,account:"fuel"})),...extraRecords].sort((a,b)=>b.day.localeCompare(a.day)):[];
const monthRows=id=>dataEvents().filter(r=>r.day.startsWith(id));
const categoryNames={fuel:"דלק",care:"טיפולים",other:"הוצאות נוספות",insurance:"ביטוח",license:"רישוי"};
function monthParts(id){
 const rr=monthRows(id);return ["fuel","care","other"].map(key=>({key,label:categoryNames[key],value:sum(rr.filter(x=>x.account===key),r=>r.total)}));
}
function ownershipParts(){
 if(!known())return [];
 return ["fuel","care","other"].map((k,i)=>({key:k,label:categoryNames[k],value:sum(months,m=>monthParts(m[0])[i].value)/months.length})).concat(annualCosts.map(c=>({key:c.id,label:categoryNames[c.id],value:c.value/12})));
}
const toText=html=>String(html).replace(/<[^>]*>/g,"");
const reading=(n,u="",precision=0)=>u==="%"?`<span class="reading"><bdi dir="ltr">${safeNum(n,precision)}%</bdi></span>`:`<span class="reading"><bdi dir="ltr">${safeNum(n,precision)}</bdi>${u?` <small>${esc(u)}</small>`:""}</span>`;
const latestKm=()=>known()?visits[0].odo:null;
const trackedKm=visits[0].odo-visits.at(-1).odo,trackedDays=(visits[0].at-visits.at(-1).at)/86400000;
const topicIndex=id=>Math.max(0,availableTopics().findIndex(x=>x[0]===id));
function briefInfo(id){
 const fill=localReceipts()[0],knownData=known(),period="2026-11",sp=monthParts(period),own=ownershipParts(),offer=areaPool().find(s=>personalDiscount(s)>0);
 const empty=(title,description,route=id)=>({value:title,sub:description,route,text:true});
 if(id==="tank")return knownData?{value:reading(Math.round(level()*100),"%"),sub:reserveLow()?"מתחת לסף הדלק הנמוך":toText(unit(distanceToReserve(),"ק״מ"))+" עד סף הדלק הנמוך",route:"tank"}:empty("אין עדיין הערכה","האומדן נבנה מנתוני תדלוק.");
 if(id==="prices")return fill?{value:perLiter(fill.price),sub:"לליטר בקבלה מ־"+dateLabel(fill.day)+" · "+byId.get(fill.id)[1],route:"prices"}:empty("אין מחיר ששולם","מחירי משאבה זמינים בפרטי תחנה כשיש מקור.");
 if(id==="offers")return offer?{value:reading(Math.round(personalDiscount(offer)*100),"אג׳ לליטר"),sub:"ההנחה שלך ב"+offer[1],route:"offers"}:empty("אין הנחה באזור","אפשר לראות תחנות אחרות בקטלוג.");
 if(!knownData)return empty(id==="care"?"אין תזכורות":id==="issues"?"אין תקלות מתועדות":"עדיין אין נתונים",id==="receipts"?"הקבלה הראשונה תופיע כאן.":"הנתון יופיע כשיהיו רישומים מתאימים.",id==="receipts"?"history":id);
 switch(id){
 case "consumption":return {value:reading(segments[0].eff,"ק״מ/ל׳",1),sub:"בין שני התדלוקים האחרונים · "+segments[0].km+" ק״מ",route:"consumption"};
 case "receipts":return {value:money(fill.total),sub:byId.get(fill.id)[1]+" · "+dateLabel(fill.day)+" · "+fill.liters+" ל׳",route:"receipt"};
 case "spending":return {value:money(sum(sp,x=>x.value)),sub:"בנובמבר · דלק, טיפולים והוצאות נוספות",route:"spending"};
 case "travel":return {value:reading(Math.round(trackedKm/trackedDays),"ק״מ ביום"),sub:"מד הקילומטרים "+safeNum(latestKm())+" ק״מ",route:"travel"};
 case "care":return {value:reading(dueAt-latestKm(),"ק״מ עד הטיפול"),sub:"או ב־20 בדצמבר, לפי המוקדם",route:"care"};
 case "ownership":return {value:money(sum(own,x=>x.value)),sub:"ממוצע חודשי · כולל ביטוח ורישוי",route:"ownership"};
 case "documents":return {value:"שני מסמכים",sub:"ביטוח עד 31 בדצמבר · רישוי עד 31 במרץ",route:"documents",text:true};
 case "business":return {value:money(sum(sp,x=>x.value)*.6),sub:"חלק עסקי בנובמבר · 60% מההוצאות המתועדות",route:"business"};
 case "issues":return {value:"תקלה אחת",sub:"רעש ממאוורר המזגן · ממתינה לבדיקה",route:"issues",text:true};
 case "peers":return {value:reading(fleetMean,"ק״מ/ל׳",1),sub:"ממוצע של "+peerFigures.length+" רכבי קורולה בקבוצת ההדגמה",route:"peers"};
 }
}
function appIcon(id){
 if(!appSymbols.includes(id))return ic(id);
 return `<svg class="ic brand-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24"><use href="#brand-${id}"/></svg>`;
}
const routeBtn=(id,t,icon="chev",style="secondary")=>cmd(`data-open="${id}"`,t,icon,style);
const smallTag=(i,t)=>`<span class="topic-label">${appIcon(i)}<span>${esc(t)}</span></span>`;
const plate=()=>`<span class="mini-registration" aria-label="לוחית הדגמה ${plateText}" dir="ltr">${plateText}</span>`;
function factLine(title,value,sub="",attr=""){
 const tag=attr?"button":"div";
 return `<${tag} class="vehicle-fact" ${attr}><span class="vfact-label"><b>${esc(title)}</b>${sub?`<small>${esc(sub)}</small>`:""}</span><i aria-hidden="true"></i><strong>${value}</strong>${attr?ic("chev"):""}</${tag}>`;
}
function fullEmpty(title,body,target){
 const k=target||(frame().kind==="offers"?"stations":frame().kind==="history"?"vehicle":"history");
 const choices={stations:["תחנות בסביבה","pin"],history:["ליומן הרכב","receipt"],vehicle:["לרכב שלי","car"]};
 return layer("blank-pocket",empty(title,body,routeBtn(k,...choices[k],"primary")));
}
function tabset(items,current,field,caption){
 return `<div class="section-tabs" role="group" aria-label="${esc(caption)}">${items.map(([k,t])=>`<button data-${field}="${k}" aria-pressed="${k===current}">${esc(t)}</button>`).join("")}</div>`;
}
function chartLine(values,{compact=false,at=null,unitLabel="ק״מ/ל׳",dates=[]}={}){
 if(!values.length)return "";
 const W=300,H=compact?54:106,min=Math.min(...values)-.35,max=Math.max(...values)+.35;
 const coords=values.map((v,i)=>[10+(W-20)*i/Math.max(1,values.length-1),8+(H-17)*(1-(v-min)/(max-min))]);
 return `<figure class="cons-line ${compact?'is-mini':''}"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(unitLabel)} · ${values.map(v=>safeNum(v,1)).join(' · ')}"><line x1="6" x2="294" y1="${H-5}" y2="${H-5}" class="graph-rule"/><polyline points="${coords.map(p=>p.join(',')).join(' ')}"/>${coords.map(([x,y],i)=>`<circle class="${(at??coords.length-1)===i?'on':''}" cx="${x}" cy="${y}" r="${(at??coords.length-1)===i?4:3}"/>`).join("")}</svg>${!compact&&dates.length?`<figcaption dir="ltr"><span dir="rtl">${esc(dateLabel(dates[0]))}</span><span dir="rtl">${esc(dateLabel(dates.at(-1)))}</span></figcaption>`:""}</figure>`;
}
function stackBar(data){
 const tot=sum(data,x=>x.value);if(!tot)return "";
 return `<div class="ownership-bar" role="img" aria-label="${esc(data.map(x=>x.label+' '+toText(money(x.value))).join(', '))}">${data.filter(x=>x.value>0).map(x=>`<span class="cat-${x.key}" style="flex-grow:${x.value/tot}"></span>`).join('')}</div>`;
}


const region=()=>!gps()?"ללא מיקום":desert()?"אזור מצפה רמון":"צפון תל אביב";
const nearText=s=>!gps()?"ללא מיקום":kilometers(s)<1?unit(Math.round(kilometers(s)*1000),"מ׳"):unit(kilometers(s),"ק״מ",1);
const sample=new URLSearchParams(location.search);
const numLit=n=>unit(n,"ל׳");

const iconBtn=(attr,label,i)=>`<button class="icon-button" ${attr} aria-label="${esc(label)}" title="${esc(label)}">${ic(i)}</button>`;
const cmd=(attr,text,icon="",style="secondary")=>`<button class="control ${style}" ${attr}>${icon?appIcon(icon):""}<span>${esc(text)}</span></button>`;
const act=(k,t,i,style)=>cmd(`data-act="${k}"`,t,i,style);
const go=(s,t)=>cmd(`data-target-nav="${s[0]}"`,t||"ניווט ל"+s[1],"nav","primary");
const detail=(s,label="פרטי התחנה")=>cmd(`data-station="${s[0]}"`,label,"pin");
const receiptButton=(r,t="פתיחת הקבלה",type="secondary")=>cmd(`data-receipt="${r.day}"`,t,"receipt",type);
const actions=(...a)=>`<div class="actions">${a.filter(Boolean).join("")}</div>`;
const label=(t,i="")=>`<div class="label">${i?ic(i):""}<span>${esc(t)}</span></div>`;
const heading=(h,sub="",extra="")=>`<div class="heading"><div><h1 tabindex="-1">${esc(h)}</h1>${sub?`<p>${esc(sub)}</p>`:""}</div>${extra}</div>`;
const sectionTitle=(t,s="")=>`<header class="subhead"><h2>${esc(t)}</h2>${s?`<span>${esc(s)}</span>`:""}</header>`;
const row=(k,v,note="",i="")=>`<div class="fact">${i?ic(i):""}<div class="fact-key"><span>${esc(k)}</span>${note?`<small>${esc(note)}</small>`:""}</div><strong>${v}</strong></div>`;
const readout=(k,v,sub="")=>`<div class="readout"><span>${esc(k)}</span><strong>${v}</strong>${sub?`<small>${esc(sub)}</small>`:""}</div>`;
const flag=(i,t)=>`<span class="flag">${ic(i)}${esc(t)}</span>`;
const layer=(cls,content)=>`<section class="zone ${cls}">${content}</section>`;
const split=(primary,side,cls="")=>`<div class="spread ${cls}">${primary}${side}</div>`;
const sheet=(head,body,cls="")=>`<div class="sheet ${cls}">${head}${body}</div>`;
const source=(t)=>`<p class="source">${esc(t)}</p>`;
const noteLine=(i,t)=>`<p class="note-line">${ic(i)}<span>${esc(t)}</span></p>`;
const meta=(...items)=>items.filter(Boolean).join(" · ");
function scenarioNote(){
 const table={
 "gps-gap":["route","קליטת GPS חלקית במסלול האחרון",'data-open="tank"'],
 "after-fill":["receipt","התדלוק הושלם בטלפון · סיכום הצריכה",'data-open="consumption"'],
 muted:["bell","התראות הכניסה בטלפון כבויות",'data-open="care"'],
 low:["fuel","המכל מתחת לסף הדלק הנמוך",'data-tab="tank"'],
 change:["time","מחצות צפויה עלייה של 12 אג׳ לליטר בדוגמה",'data-act="change"'],
 desert:["here","התחנות הקרובות נמצאות בטווח של עד 25 ק״מ",'data-act="browse"'],
 nohistory:["receipt","עדיין אין קבלות לרכב הזה",'data-act="search"'],
 offline:["gps-off","המיקום אינו זמין. אפשר לבחור תחנה מהקבלות",'data-tab="history"'],
 unknown:["tag","אין מחיר עדכני. אפשר לראות מתי שולם המחיר האחרון",'data-tab="history"']
 };
 const n=table[state.sample];
 const parked=companion.parkedButton();
 return (parked?actions(parked):"")+(n?`<button class="scenario-note" ${n[2]}>${appIcon(n[0])}<span>${n[1]}</span>${ic("chev")}</button>`:"");
}
function pickedStops(){
 const s=featured(),other=rankedNearby().find(x=>x.station[0]!==s[0]);
 return [...new Map([s,other?.station,...areaPool()].filter(Boolean).map(t=>[t[0],t])).values()].slice(0,4);
}
function orderedStops(){
 const pool=[...areaPool()];
 if(state.sort==="cost")return pool.sort((a,b)=>(quote(a)?.total??Infinity)-(quote(b)?.total??Infinity)||(gps()?kilometers(a)-kilometers(b):0));
 if(state.sort==="usual")return pool.filter(s=>atStation(s).length).sort((a,b)=>atStation(b).length-atStation(a).length||atStation(b)[0].at-atStation(a)[0].at);
 return pool;
}
function sortBar(){
 return `<div class="seg" role="group" aria-label="סידור התחנות">${[["near","קרובות"],["cost","לפי עלות"],["usual","מוכרות לי"]].map(([k,t])=>`<button data-sort="${k}" aria-pressed="${state.sort===k}">${t}</button>`).join("")}</div>`;
}
const selected=(list,id)=>list.find(s=>s[0]===id)||list[0];
function stopRows(list,picked,{field="spot",prices=true,byCost=false}={}){
 return list.map((s,i)=>{
  const q=quote(s),r=atStation(s)[0];
  const stopTotal=byCost && q?.total!=null;
  const value=stopTotal?money(q.total):r?perLiter(r.price):q?perLiter(q.price):"";
  const priceTag=stopTotal?"עלות משוערת":r?"שילמת · "+dateLabel(r.day):q?"מחיר לדוגמה":"";
  const unitLabel=!stopTotal ? ' <span class="stop-price-unit">לליטר</span>' : "";
  const line=gps()?meta(distance(s),s[8]||""):shortAddress(s);
  return `<button class="stop-row" data-${field}="${s[0]}" ${field!=="station"?`aria-pressed="${picked?.[0]===s[0]}"`:""}><span class="stop-no">${i+1}</span><span class="row-name"><b>${esc(s[1])}</b><small>${esc(line)}</small></span>${prices&&value?`<span class="row-value"><b>${value}${unitLabel}</b><small>${esc(priceTag)}</small></span>`:""}${field==="station"?ic("chev"):""}</button>`;
 }).join("");
}
const empty=(title,sub,buttons="")=>`<div class="empty"><h2>${esc(title)}</h2><p>${esc(sub)}</p>${buttons}</div>`;
const mapsByKey=new Map(window.carStudy.maps.map(p=>[p.id,p]));
const oldMap={id:"north",title:"צפון תל אביב",w:1024,h:707,mpp:6.15,symbol:"map-tiles"};
function mapXY(s,m){
 if(m.id==="north")return pinAt(s);
 const x=(s[5]+180)/360,y=(1-Math.asinh(Math.tan(s[4]*Math.PI/180))/Math.PI)/2;
 return [(x-m.x0)/m.dw*m.w,(y-m.y0)/m.dh*m.h];
}
function covered(m,list){
 return list.every(s=>{const [x,y]=mapXY(s,m);return x>m.w*.035&&x<m.w*.965&&y>m.h*.035&&y<m.h*.965;});
}
function pickMap(list){
 if(covered(oldMap,list))return oldMap;
 return window.carStudy.maps.find(m=>covered(m,list))||null;
}
function geo(list,picked,{interactive=false,field="spot",caption=true,numbers=null}={}){
 if(!list.length)return layer("geo-empty",empty("אין תחנות במפה הזו","אפשר לשנות את הסינון או לחפש לפי יישוב."));
 const active=picked||list[0],m=pickMap(list);
 if(!m)return gps()?distanceFigure(list,active,interactive,field):layer("no-location",label("כתובת מהקטלוג","pin")+placeIdentitySmall(active));
 const labelText=m.id==="il"?"מפת התחנות":m.title;
 return `<div class="geo" data-map="${m.id}" data-ids="${list.map(s=>s[0]).join(",")}" data-selected="${active[0]}" data-field="${field}" data-numbers="${numbers?.join(',')||''}" data-interactive="${interactive}"><svg class="geo-vector" aria-hidden="true" preserveAspectRatio="none"><use href="#${m.symbol||'tiles-'+m.id}" width="${m.w}" height="${m.h}"/></svg>${field==="home-stop"?`<button class="map-canvas-action" data-home-map="${active[0]}" aria-label="פתיחת המפה המלאה" tabindex="-1"></button>`:""}<div class="geo-overlay"></div><span class="compass" title="צפון"><b>צ</b>▴</span>${caption?`<div class="map-caption">${ic("pin")}${esc(labelText)}</div>`:""}<span class="map-scale"></span><small class="credit" dir="ltr">© OpenStreetMap contributors · OpenFreeMap</small></div>`;
}
function drawMap(el){
 const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;
 const m=el.dataset.map==="north"?oldMap:mapsByKey.get(el.dataset.map);
 const list=el.dataset.ids.split(",").map(id=>byId.get(id)),points=list.map(s=>mapXY(s,m));
 const fix=companion.activeFix(),user=[null,null,null,null,fix.lat,fix.lng],showUser=gps()&&!desert()&&covered(m,[user]);
 const origin=showUser?mapXY(user,m):null,all=origin&&(list.length>1||el.dataset.field==="home-stop")?points.concat([origin]):points;
 const xs=all.map(p=>p[0]),ys=all.map(p=>p[1]),aspect=w/h;
 const spanX=Math.max(...xs)-Math.min(...xs),spanY=Math.max(...ys)-Math.min(...ys);
 const minWidth=m.id==="il"?Math.min(m.w,25000/m.mpp):m.id==="north"?(list.length===1?300:430):(list.length===1?1700:2200)/m.mpp;
 const homeMap=el.dataset.field==="home-stop";
 const fitWidth=homeMap?Math.max(minWidth,spanX/Math.max(.30,1-52/w),spanY*aspect/Math.max(.30,1-54/h)):null;
 let vw=homeMap?fitWidth:Math.max(minWidth,spanX/Math.max(.45,1-90/w),(spanY+18)/Math.max(.43,1-113/h)*aspect),vh=vw/aspect;
 const reduce=Math.min(1,m.w/vw,m.h/vh);vw*=reduce;vh*=reduce;
 const x0=Math.max(0,Math.min(m.w-vw,(Math.min(...xs)+Math.max(...xs)-vw)/2));
 const y0=Math.max(0,Math.min(m.h-vh,(Math.min(...ys)+Math.max(...ys)-vh)/2-(homeMap?0:10*vh/h)));
 el.querySelector("svg").setAttribute("viewBox",[x0,y0,vw,vh].join(" "));
 const where=([x,y])=>`left:${(x-x0)/vw*100}%;top:${(y-y0)/vh*100}%`;
 const choose=el.dataset.interactive==="true",pick=el.dataset.selected,field=el.dataset.field;
 const numbers=(el.dataset.numbers||"").split(",");
 const reserved=[];
 const pix=([x,y])=>[(x-x0)*w/vw,(y-y0)*h/vh];
 for(let i=0;i<points.length;i++){
  const [x,y]=pix(points[i]),sel=list[i][0]===pick;
  reserved.push([x-(sel?66:24),y-(sel?55:26),x+(sel?66:24),y+26]);
 }
 const names=[];
 for(const [x,y,name,place] of m.names||[]){
  const [px,py]=pix([x,y]),half=Math.max(17,name.length*(place?4.5:3.55)+5),hh=place?13:10;
  if(px-half<4||px+half>w-4||py-hh<42||py+hh>h-36)continue;
  const box=[px-half,py-hh,px+half,py+hh];
  if(reserved.some(([l,t,r,b])=>l<box[2]+4&&r>box[0]-4&&t<box[3]+4&&b>box[1]-4))continue;
  reserved.push(box);names.push(`<span class="street-label ${place?'district':''}" style="${where([x,y])}">${esc(name)}</span>`);
 }
 const marks=list.map((s,i)=>{
  const point=points[i],a=s[0]===pick,tag=choose?"button":"span",xFrac=(point[0]-x0)/vw,yFrac=(point[1]-y0)/vh,cls=(xFrac<.24?"near-left":xFrac>.75?"near-right":"")+(yFrac<.18?" label-below":"");
  return `<${tag} class="geo-pin ${a?"chosen":""} ${cls}" style="${where(point)}" ${choose?`data-${field}="${s[0]}" aria-label="בחירת ${esc(s[1])} במפה" aria-pressed="${a}"`:'aria-hidden="true"'}><span>${field==="home-stop"?appIcon("t-pump"):(numbers[i]||i+1)}</span>${a&&field!=="home-stop"?`<b class="pin-label">${esc(s[1])}</b>`:""}</${tag}>`;
 }).join("");
 el.querySelector(".geo-overlay").innerHTML=names.join("")+(origin&&pix(origin).every((n,i)=>n>9&&n<(i?h:w)-9)?`<span class="location-dot" aria-label="המיקום בדוגמה" style="${where(origin)}"></span>`:"")+marks;
 const scale=el.querySelector(".map-scale"),mpp=vw*m.mpp/w,metres=[50,100,200,500,1000,2000,5000,10000,20000,50000].filter(n=>n/mpp<Math.min(104,w*.28)).pop()||20;
 scale.style.setProperty("--ruler",metres/mpp+"px");scale.textContent=metres>=1000?(metres/1000)+" ק״מ":metres+" מ׳";
}


function distanceFigure(list,active,interactive,field){
 const max=Math.max(...list.map(kilometers),1),limit=desert()?Math.max(25,Math.ceil(max/5)*5):Math.ceil(max/10)*10;
 return layer("distance-figure",label("מרחק מהמיקום בדוגמה","route")+`<div class="distance-lines">${list.slice(0,5).map(s=>{const tag=interactive?"button":"div";return `<${tag} class="distance-item" ${interactive?`data-${field}="${s[0]}" aria-pressed="${s[0]===active[0]}"`:""}><span>${esc(s[1])}</span><b>${nearText(s)}</b><i><u style="width:${kilometers(s)/limit*100}%"></u></i></${tag}>`}).join("")}</div><div class="distance-axis"><span>0</span><span>${limit} ק״מ</span></div>`+source("מרחק בקו אווירי"));
}
function rangeGraphic(){
 if(!known())return empty("טרם נמדדה צריכה","האומדן יופיע לאחר תדלוקים מלאים.");
 const n=Math.round(level()*100),cap=tank.capacity,res=Math.round(tank.reserve*100);
 return `<div class="fuel-chart" role="img" aria-label="אומדן ${n} אחוז, רזרבה ${res} אחוז"><div class="fuel-track"><span style="width:${n}%"></span><i style="inset-inline-start:${res}%"></i></div><div class="fuel-axis"><small>ריק</small><small style="inset-inline-start:${res}%">סף ${res}%</small><small>${cap} ל׳</small></div></div>`;
}

function pickedPanel(s){
 const q=quote(s),r=atStation(s)[0],rel=q?.discount?numAg(q.discount)+" הנחה לליטר":r?"תדלקת כאן ב־"+dateLabel(r.day):s[2];
 return `<div class="pick-summary"><div class="pick-summary-head">${brand(s)}<div><strong>${esc(s[1])}</strong><p>${esc(shortAddress(s))}</p></div></div><div class="pick-context">${ic(q?.discount?"tag":r?"past":"pin")}${esc(rel)}</div>${actions(go(s,"ניווט לתחנה"),detail(s,"לפרטים"))}</div>`;
}
function numAg(v){return Math.round(v*100)+" אג׳";}
function mapPage(home=false){
 const pool=home?pickedStops():orderedStops().slice(0,4);
 const kept=!home&&frame().pinnedId&&state.sort==="near"?byId.get(frame().pinnedId):null;
 if(kept&&!pool.includes(kept))pool.splice(Math.max(0,pool.length-1),1,kept);
 const s=selected(pool,state.spot);
 const head=heading(home?"איפה עוצרים?":"מפת התחנות",region());
 const filter=home?act("search","חיפוש תחנה או יישוב","search","search-line"):sortBar();
 const rows=pool.length?stopRows(pool,s,{byCost:!home&&state.sort==="cost"}):empty("אין תחנות מוכרות באזור","אפשר לעבור לתחנות קרובות.",act("browse","תחנות קרובות","pin"));
 const side=layer("panel map-side",head+filter+(home?scenarioNote():"")+`<div class="scroll stop-list" data-scroll="map-list">${rows}</div>`+(s?pickedPanel(s):""));
 const tools=actions(s&&newPair(s)?cmd(`data-compare="${s[0]}"`,"השוואת עלויות","layers","onmap"):"",act(home?"map":"search",home?"הרחבת המפה":"חיפוש ביישוב",home?"expand":"search","onmap"));
 const stage=`<div class="map-area">${geo(pool,s,{interactive:true})}${!home&&family==="cluster"&&s?`<div class="map-readout">${label("מרחק בקו אווירי","route")}<strong>${nearText(s)}</strong></div>`:""}<div class="map-tools">${tools}</div></div>`;
 return sheet("",split(side,stage,"map-spread"),"edge map-view"+(home?' map-home':''));
}
function stationDirectory(){
 const pool=orderedStops().slice(0,18),pinned=state.sort==="near"?byId.get(frame().pinnedId):null;
 if(pinned&&!pool.includes(pinned))pool.push(pinned);
 const s=selected(pool,state.spot);
 const labelText=state.sort==="usual"?"לפי התדלוקים שלך":state.sort==="cost"?(pool.some(s=>quote(s)?.total!=null)?"כולל נסיעה · "+plannedPurchase()+" ל׳":"אין אומדן לעלות העצירה"):desert()?"טווח מורחב · עד 25 ק״מ":gps()?"בטווח 10 ק״מ":"מתוך הקבלות שלך";
 const list=layer("station-index",sortBar()+`<div class="list-label">${esc(labelText)}</div><div class="scroll stop-list" data-scroll="directory">${pool.length?stopRows(pool,s,{byCost:state.sort==="cost"}):empty("עוד אין תחנות מוכרות באזור","אפשר לבחור מכל התחנות בסביבה.",act("browse","תחנות קרובות","pin"))}</div>`);
 if(!s)return sheet(heading("תחנות באזור",region(),act("search","חיפוש תחנה","search")),list);
 const q=quote(s),r=atStation(s)[0];
 let context;
 if(family==="atlas"){
  const plotted=[s,...pool.filter(t=>t!==s).slice(0,2)];
  context=`<div class="directory-map">${geo(plotted,s,{interactive:true,numbers:plotted.map(t=>pool.indexOf(t)+1)})}<div class="map-tools">${act("map","למפה המלאה","map","onmap")}</div></div>`+pickedPanel(s);
 }else if(family==="cluster"){
  context=sectionTitle(s[1],"לתחנה המסומנת")+`<div class="primary-number">${label(q?.total!=null?"עלות משוערת":"מחיר בדוגמה","tag")}<strong>${q?.total!=null?money(q.total):q?perLiter(q.price):"אין מחיר עדכני"}</strong></div>`+row("מרחק בקו אווירי",nearText(s))+row("מחיר לליטר",q?perLiter(q.price):"אין מחיר עדכני")+actions(go(s,"ניווט"),detail(s));
 }else{
  context=label(r?"מהקבלות שלי":"התחנה שנבחרה",r?"receipt":"pin")+heading(s[1],shortAddress(s))+(r?`<div class="journal-excerpt"><h3>בתדלוק ב־${dateLabel(r.day)}</h3>${row("המחיר ששילמתי לליטר",perLiter(r.price))}${row("תדלקתי",numLit(r.liters))}${receiptButton(r,"לקבלה","text-control")}</div>`:noteLine("past","עוד אין קבלה מהתחנה הזו."))+actions(go(s,"ניווט"),detail(s));
 }
 if(newPair(s))context+=cmd(`data-compare="${s[0]}"`,"השוואת עלות מול תחנה אחרת","layers","text-control");
 return sheet(heading("תחנות באזור",region(),act("search","חיפוש תחנה או יישוב","search","search-line")),split(list,layer("index-context "+family+"-context",context),"index-spread"),"directory-page");
}
function placeIdentity(s){
 return `<div class="place-identity">${brand(s)}<div><h1 tabindex="-1">${esc(s[1])}</h1><p>${esc(shortAddress(s))}</p></div></div>`;
}
function stationDetail(s,host=false){
 const q=quote(s),v=atStation(s),r=v[0],entry=conditions[s[0]]?.[1],a=actions(go(s),!host&&q?.total!=null?cmd(`data-cost="${s[0]}"`,"חישוב העלות","layers"):host?act("browse","תחנות נוספות","list"):"");
 const entrance=entry?`<div class="entrance">${ic("in")}<div><small>כניסה לתחנה</small><strong>${esc(entry)}</strong></div></div>`:"";
 const head=placeIdentity(s);
 const values=row("מרחק בקו אווירי",nearText(s),"","route")+row("מחיר לליטר",q?perLiter(q.price):"אין מחיר עדכני",q?.discount?"אחרי הנחה אישית של "+numAg(q.discount):q?"מחיר הדגמה":"","tag");
 const history=r?`<button class="linked-fact" data-receipt="${r.day}">${ic("receipt")}<span><b>התדלוק האחרון כאן</b><small>${dateLabel(r.day)} · ${numLit(r.liters)}</small></span><strong>${perLiter(r.price)} / ל׳</strong>${ic("chev")}</button>`:noteLine("receipt","טרם נשמרה קבלה מהתחנה הזו.");
 if(host||family==="atlas"){
  const copy=layer("place-sheet", (host?label("הדמיית תבנית רכב","panel"):label("התחנה שבחרת","pin"))+head+entrance+`<div class="data-lines">${values}${host?"":history}</div>`+(!host&&r&&q?priceChangeNote(r,q):"")+a);
  return sheet("",split(copy,geo([s],s),host?"host-layout":"place-layout"),host?"host-page":"place-page");
 }
 if(family==="cluster"){
  const dash=layer("station-instrument",label("עלות משוערת לעצירה","layers")+`<div class="readout-lead">${q?.total!=null?money(q.total):"—"}</div>`+source(q?.total!=null?"תדלוק של "+plannedPurchase()+" ל׳ ונסיעה הלוך ושוב.":"נדרשים מחיר, מיקום וצריכת דלק.")+values);
  return sheet(head,split(dash,layer("place-brief",sectionTitle("הגעה לתחנה")+row("כתובת",esc(shortAddress(s)))+entrance+history+a),"station-cluster"),"place-page");
 }
 const last=r?receiptSlip(r,{compact:true}):layer("local-proof",label("רשת התחנה","station")+heading(s[2],shortAddress(s))+source("מתוך קטלוג התחנות."));
 return sheet("",split(layer("editorial-place",label("פרטי התחנה","pin")+head+entrance+values+a),layer("journal-proof",last),"journal-spread"),"place-page");
}
function filterCatalog(q){
 const terms=norm(q).split(" ").filter(Boolean);
 const pool=terms.length?stations.filter(s=>terms.every(t=>index.get(s[0]).includes(t))):areaPool();
 return (desert()&&terms.length?pool.sort((a,b)=>a[7]-b[7]):!gps()&&terms.length?pool.sort((a,b)=>a[1].localeCompare(b[1],"he")):pool).slice(0,10);
}
function keyboard(){
 return `<div class="keyboard" aria-label="מקלדת עברית בחניה" dir="rtl">${["קראטוןםפ","שדגכעיחלךף","זסבהנמצתץ"].map(r=>`<div>${[...r].map(ch=>`<button data-key="${ch}">${ch}</button>`).join("")}</div>`).join("")}<div>${iconBtn('data-act="delete"',"מחיקת תו","keydel")}${cmd('data-key=" "',"רווח","","space")}${act("done","סיום","check")}</div></div>`;
}
function priceChangeNote(r,q){
 const ag=Math.round((r.price-q.price)*100);
 if(!ag)return noteLine("tag","מחיר ההדגמה זהה למחיר ששילמת בביקור האחרון כאן.");
 return noteLine("tag","בהדמיה, המחיר לליטר "+Math.abs(ag)+" אג׳ "+(ag>0?"פחות":"יותר")+" לעומת הקבלה מ־"+dateLabel(r.day)+".");
}

function quantityBar(f){
 const opts=[["topup",10,"השלמה"],["fill",Math.round(spaceInTank()),"עד מלא"],["usual",typical,"רגיל"]];
 return `<div class="quantity-bar" aria-label="כמות הדלק להשוואה" role="group">${opts.map(([k,n,t])=>`<button data-amount="${k}" aria-pressed="${f.amount===k}"><b>${numLit(n)}</b><small>${t}</small></button>`).join("")}</div>`;
}
function candidateHeader(record,v){
 const s=record.station,chosen=s[0]===v.selected[0];
 return `<button class="candidate" data-choose="${s[0]}" aria-pressed="${chosen}" aria-label="בחירת ${esc(s[1])} לניווט"><span class="choose-mark" aria-hidden="true"><svg viewBox="0 0 20 20" focusable="false"><path d="m5.5 10 3 3 6-6"/></svg></span><strong>${esc(s[1])}</strong><small>${nearText(s)} בקו אווירי</small></button>`;
}
function costMatrix(v){
 const records=[v.first,v.other],pairRow=(name,key,last=false)=>`<tr class="${last?"sum-row":""}"><th scope="row">${name}</th>${records.map(x=>`<td>${(key==="price"?perLiter:money)(x.quote[key])}</td>`).join("")}</tr>`;
 return `<table class="matrix"><caption class="sr">השוואה ל־${v.liters} ליטרים</caption><thead><tr><th scope="col">יעד לניווט</th>${records.map(r=>`<th scope="col">${candidateHeader(r,v)}</th>`).join("")}</tr></thead><tbody>${pairRow("מחיר לליטר","price")}${pairRow("תדלוק "+v.liters+" ל׳","fill")}${pairRow("נסיעה הלוך ושוב","detour")}${pairRow("סה״כ לעצירה","total",true)}</tbody></table>`;
}
function comparison(f){
 const v=pairValues(f),gap=money(Math.abs(v.gap)),low=v.winner?.station;
 const title=low?(Math.abs(v.gap)<.5?'הפער קטן משקל':esc(low[1])+' זולה בכ־'+gap):"העלות כמעט זהה";
 const why=tippingPoint(v.first,v.other);
 const picked=v.selected,quantity=quantityBar(f),how=act("pair-method","איך חושבה העלות","info","text-control"),swap=act("other-stations","החלפת תחנה","refresh","text-control");
 const route=actions(go(picked,"ניווט ל"+picked[1]),how);
 const hint=f.amount==="usual"&&typical>spaceInTank()?noteLine("fuel","לפי האומדן, במכל יש כרגע מקום לכ־"+Math.round(spaceInTank())+" ל׳."):"";
 const result=`<div class="comparison-result" aria-live="polite"><span>${esc("ההשוואה ל־"+v.liters+" ל׳")}</span><h2>${title}</h2>${why?`<p>${esc(why)}</p>`:""}</div>`;
 const head=heading("השוואת עצירות","מחיר הדלק ואומדן הנסיעה",quantity);
 if(family==="atlas"){
  const side=layer("compare-copy",result+costMatrix(v)+hint+route);
  const marked=`<div class="map-area">${geo([v.first.station,v.other.station],picked,{interactive:true,field:"choose"})}<div class="map-tools">${act("other-stations","החלפת תחנה","refresh","onmap")}</div></div>`;
  return sheet(head,split(side,marked,"compare-atlas"),"compare-page");
 }
 if(family==="cluster"){
  const col=r=>{const q=r.quote;return `<section class="cost-channel ${picked[0]===r.station[0]?"is-picked":""}">${candidateHeader(r,v)}<div class="channel-total">${label("עלות משוערת")}<strong>${money(q.total)}</strong></div><div class="channel-details">${row("תדלוק "+v.liters+" ל׳",money(q.fill))}${row("נסיעה הלוך ושוב",money(q.detour))}${row("מחיר לליטר",perLiter(q.price))}</div></section>`;};
  return sheet(head,`<div class="cost-channels">${col(v.first)}${col(v.other)}</div><div class="cluster-verdict">${result}${swap}</div>${hint}${route}`,"compare-page cluster-duel");
 }
 const [closer,further]=[v.first,v.other].sort((a,b)=>kilometers(a.station)-kilometers(b.station)),km=2*(kilometers(further.station)-kilometers(closer.station));
 const story=layer("editorial-lead",result+noteLine("route","הנסיעה ל"+further.station[1]+" ארוכה בכ־"+safeNum(km,1)+" ק״מ הלוך ושוב לפי הקו האווירי.")+hint+route);
 return sheet(head,split(story,layer("ledger-panel",costMatrix(v)+swap),"journal-compare"),"compare-page");
}
function alternative(){
 const f=state.stack.findLast(x=>x.kind==="pair")||newPair(),v=pairValues(f),base=v.first;
 const opts=rankedNearby(v.liters).filter(x=>x.station[0]!==base.station[0]);
 const list=layer("choice-list",sectionTitle("בחירת תחנה שנייה",v.liters+" ל׳")+`<div class="scroll" data-scroll="alternatives">${opts.map(({station:s,quote:q})=>`<button class="alternative-row" data-alternative="${s[0]}">${brand(s)}<span class="row-name"><b>${esc(s[1])}</b><small>${nearText(s)} · ${perLiter(q.price)} לליטר</small></span><span class="row-value"><b>${money(q.total)}</b><small>${s[0]===f.otherId?"בהשוואה כעת":"עלות משוערת"}</small></span>${ic("chev")}</button>`).join("")}</div>`);
 const fixed=layer("fixed-stop",label("התחנה הראשונה","pin")+placeIdentitySmall(base.station)+readout("עלות משוערת",money(base.quote.total))+ (family==="atlas"?geo([base.station],base.station,{caption:false}):row("מחיר לליטר",perLiter(base.quote.price))+row("נסיעה הלוך ושוב",money(base.quote.detour))));
 return sheet(heading("החלפת תחנה להשוואה","כמות הדלק תישאר כפי שנבחרה."),split(list,fixed,"alternate-layout"),"alternate-page");
}
function placeIdentitySmall(s){return `<div class="place-small">${brand(s)}<div><h2>${esc(s[1])}</h2><p>${esc(shortAddress(s))}</p></div></div>`;}
function costSummary(q,liters){
 return `<div class="arithmetic">${row("מחיר לליטר",perLiter(q.price),q.discount?"כולל הנחה של "+numAg(q.discount):"מחיר הדגמה לבנזין 95")}${row("כמות לתדלוק",numLit(liters))}${row("עלות הדלק",money(q.fill))}${row("נסיעה משוערת",money(q.detour),"הלוך ושוב לפי המרחק בקו אווירי")}<div class="total-line"><span>סה״כ לעצירה</span><b>${money(q.total)}</b></div></div>`;
}
function costPage(s,method=false){
 const pair=state.stack.findLast(x=>x.kind==="pair"),v=pair?pairValues(pair):null;
 if(method&&v)s=v.selected;
 const liters=method&&v?v.liters:plannedPurchase(),q=quote(s,liters);
 if(known()&&liters===0)return sheet(heading("עלות העצירה",s[1]),empty("המכל מלא לפי האומדן","אחרי הנסיעה הבאה תתעדכן הכמות המשוערת למילוי.",detail(s)));
 if(q?.total==null)return sheet(heading(method?"איך חושבה העלות":"עלות העצירה",s[1]),empty("אין אומדן מלא לעצירה הזו","נדרשים מחיר לתחנה, מיקום וצריכה שנמדדה.",detail(s)));
 const rkm=kilometers(s)*2;
 const facts=sectionTitle(method?"הנתונים לחישוב":"פירוט האומדן")+costSummary(q,liters);
 const formula=`<div class="formula"><span>אומדן הנסיעה</span><strong dir="ltr">${safeNum(rkm,2)} ÷ ${safeNum(economy,1)} × ${safeNum(q.price,2)} ≈ ${toText(money(q.detour))}</strong><small>מרחק הלוך ושוב בק״מ, חלקי ק״מ לליטר, כפול המחיר לליטר.</small></div>`;
 const context=method?formula+noteLine("info","האומדן מבוסס על המרחק בקו אווירי הלוך ושוב. מסלול הכביש והתנועה יכולים לשנות את העלות."):readout("אומדן לתדלוק ולדרך",money(q.total),liters+" ל׳ · "+s[1]);
 const primary=method?act("back",v?"חזרה להשוואה":"חזרה לאומדן","back","primary"):go(s);
 const footer=actions(primary,method?"":cmd(`data-method-id="${s[0]}"`,"איך חושבה העלות","info"));
 const explanatory=layer(isTank?"editorial-cost":"cost-focus",label(method?"לפי התחנה שנבחרה":"התחנה שבחרת",method?"info":"pin")+placeIdentitySmall(s)+context+(family==="atlas"?geo([s],s,{caption:false}):"")+footer);
 return sheet(heading(method?"איך חושבה העלות?":"עלות העצירה",method?"לפי אותה כמות ובאותה תחנה":"בנזין 95 · מחירי הדגמה"),split(family==="cluster"?explanatory:layer("cost-ledger",facts),family==="cluster"?layer("cost-ledger",facts):explanatory,"cost-layout"),"cost-page");
}
function marketPage(){
 const d=announcedChange,typ=known()?typical:10,mode=state.marketVolume||"usual";
 const liters=mode==="topup"?10:mode==="full"&&known()?Math.round(spaceInTank()):typ,s=featured();
 const choices=state.mode==="park"&&known()?`<div class="market-picker" role="group" aria-label="כמות לחישוב שינוי המחיר">${[["topup",10,"השלמה"],["usual",typ,"רגיל"],["full",Math.round(spaceInTank()),"עד מלא"]].map(([k,n,t])=>cmd(`data-market-volume="${k}" aria-pressed="${k===mode}"`,t+" · "+n+" ל׳","","town")).join("")}</div>`:"";
 const hero=layer(family==="cluster"?"station-instrument":"editorial-cost",label("תוספת לתדלוק "+(mode==="usual"&&known()?"הרגיל שלי":"בדוגמה"),"fuel")+`<div class="readout-lead">${money(liters*d.delta)}</div>`+`<div class="price-equation">${readout("כמות דלק",numLit(liters))}<span aria-hidden="true">×</span>${readout("התוספת לליטר",perLiter(d.delta))}</div>`+choices+source("אם מחיר המשאבה יעלה במלוא השינוי.")+actions(act("browse","בחירת תחנה","pin","primary")));
 const times=`<div class="price-schedule"><div><i></i><span>3 בדצמבר · היום</span><b>המחיר לפני העדכון</b></div><div><i></i><span>4 בדצמבר · 00:00</span><b>תוספת של ${numAg(d.delta)} לליטר</b></div></div>`;
 const body=layer("market-facts",sectionTitle("מתי המחיר משתנה?")+times+source("תרחיש הדגמה לבנזין 95 בשירות עצמי.")+(family==="atlas"?geo([s],s,{caption:false}):""));
 return sheet(heading("לפני עדכון המחיר","קורולה · בנזין 95"),split(hero,body,"market-layout"),"market-page");
}

function receiptSlip(r,{compact=false,open=true}={}){
 const s=byId.get(r.id),city=receiptPlaces.get(r.id)||s[2];
 return `<article class="slip ${compact?"short-slip":""}"><div class="slip-top">${ic("receipt")}<b>קבלת תדלוק</b><span>${dateLabel(r.day)} 2026</span></div><div class="slip-id">${brand(s)}<div><h2>${esc(s[1])}</h2><p>${esc(city)} · בנזין 95</p></div></div><div class="slip-lines">${row("כמות",numLit(r.liters))}${row("מחיר לליטר",perLiter(r.price))}${!compact?row("מד הקילומטרים",unit(r.odo,"ק״מ")):""}</div><div class="slip-total"><span>שולם</span><strong>${money(r.total)}</strong></div>${open?receiptButton(r,"פתיחת הקבלה","slip-link"):""}</article>`;
}
function reference(r){
 const ref=newestReference(r);
 if(!ref)return `<div class="reference">${label("התחנה בקבלה","pin")}<h3>${esc(receiptPlaces.get(r.id)||byId.get(r.id)[2])}</h3><p>${esc(shortAddress(byId.get(r.id)))}</p></div>`;
 return `<div class="reference">${label("בהשוואה למחיר המרבי","tag")}<h3>${money(ref.saving)} פחות</h3><div class="reference-pair">${readout("המחיר המרבי לליטר",perLiter(ref.reference))}${readout("המחיר ששילמתי לליטר",perLiter(ref.paid))}</div><p>פער של ${numAg(ref.perLiter)} לליטר × ${numLit(r.liters)}.</p><small>המחיר המרבי בדוגמה ביום התדלוק · 95 בשירות עצמי מחוץ לאילת</small></div>`;
}
function priceTrend(r){
 const group=atStation(byId.get(r.id)).filter(x=>x.at<=r.at).slice(0,4).reverse();
 if(state.mode!=="park"||group.length<3)return "";
 const cents=group.map(x=>Math.round(x.price*100)),bottom=Math.min(...cents)-1,top=Math.max(...cents)+1,middle=(bottom+top)/2;
 const coords=cents.map((n,i)=>[24+i*252/(cents.length-1),107-((n-bottom)/(top-bottom))*86]);
 return `<figure class="receipt-trend"><figcaption>${sectionTitle("מחירי הדלק ששילמתי כאן","₪ לליטר")}</figcaption><svg viewBox="0 0 330 126" preserveAspectRatio="none" aria-hidden="true" dir="ltr">${[[top,21],[middle,64],[bottom,107]].map(([v,y])=>`<line x1="13" x2="287" y1="${y}" y2="${y}"/><text x="327" y="${y+4}" text-anchor="end">${safeNum(v/100,2)}</text>`).join("")}<polyline points="${coords.map(p=>p.join(",")).join(" ")}"/>${coords.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="4"/>`).join("")}</svg><div class="trend-points" dir="ltr" style="grid-template-columns:repeat(${group.length},1fr)">${group.map(v=>`<button data-receipt="${v.day}" ${v.day===r.day?'disabled aria-current="true"':""} aria-label="קבלה מ־${dateLabel(v.day)}, ${safeNum(v.price,2)} לליטר"><b>${safeNum(v.price,2)}</b><small>${Number(v.day.slice(8))}/${Number(v.day.slice(5,7))}</small></button>`).join("")}</div></figure>`;
}
function receiptScreen(r){
 const s=byId.get(r.id),trend=priceTrend(r),sourceId=receiptPlaces.get(r.id)||s[2],foot=actions(go(s,"ניווט לתחנה"),detail(s));
 const head=heading("קבלת תדלוק",dateLabel(r.day)+" 2026 · "+sourceId);
 const readings=layer("receipt-metric",placeIdentitySmall(s)+label("שולם בתחנה","receipt")+`<div class="readout-lead">${money(r.total)}</div>`+`<div class="receipt-units">${readout("כמות",numLit(r.liters))}${readout("מחיר לליטר",perLiter(r.price))}</div>`+row("מד הקילומטרים",unit(r.odo,"ק״מ"))+foot);
 if(family==="cluster")return sheet(head,split(readings,layer("evidence-zone",trend+reference(r)),"receipt-grid"),"receipt-page");
 const ticket=receiptSlip(r,{open:false});
 const side=family==="atlas"&&!trend?layer("geo-receipt",geo([s],s)+reference(r)):layer("evidence-zone",trend+reference(r));
 return sheet(head,split(layer("receipt-paper",ticket+foot),side,"receipt-grid"),"receipt-page");
}
function ledgerRows(items,chosen,{select=false}={}){
 return items.map(v=>{const s=byId.get(v.id),date=new Date(v.at),day=date.getUTCDate(),month=date.toLocaleString("he-IL",{month:"short",timeZone:"UTC"});
  return `<button class="ledger-row" data-${select?"ledger":"receipt"}="${v.day}" ${select?`aria-pressed="${chosen?.day===v.day}"`:""}><span class="date-leaf"><b>${day}</b><small>${esc(month)}</small></span><span class="row-name"><b>${esc(s[1])}</b><small>${esc(receiptPlaces.get(v.id)||s[2])} · ${numLit(v.liters)}</small></span><span class="row-value"><b>${money(v.total)}</b><small>שולם</small></span>${ic("chev")}</button>`;
 }).join("");
}
function monthScreen(){
 const rr=localReceipts().filter(v=>v.day.startsWith("2026-11"));
 if(!rr.length||state.mode!=="park")return historyView();
 const total=rr.reduce((sum,r)=>sum+r.total,0),volume=rr.reduce((sum,r)=>sum+r.liters,0),byStop=new Map();
 rr.forEach(r=>byStop.set(r.id,(byStop.get(r.id)||0)+r.total));
 const items=[...byStop].sort((a,b)=>b[1]-a[1]),key=byStop.has(state.monthId)?state.monthId:items[0][0],s=byId.get(key),entries=rr.filter(r=>r.id===key);
 const chart=`<div class="month-bars">${items.map(([id,v])=>`<button data-month-stop="${id}" aria-pressed="${id===key}"><span>${esc(byId.get(id)[1])}</span><b>${money(v)}</b><i><u style="width:${v/total*100}%"></u></i></button>`).join("")}</div>`;
 const overview=layer("month-overview",label("שולם בנובמבר","receipt")+`<div class="readout-lead">${money(total)}</div>`+source(fuelReceiptCount(rr.length)+" · "+volume+" ליטרים")+sectionTitle("הוצאה לפי תחנה")+chart);
 const drill=layer("month-detail",sectionTitle(s[1],fuelReceiptCount(entries.length))+`<div class="scroll">${ledgerRows(entries)}</div>`+(family==="atlas"?geo([s],s,{caption:false}):row("סה״כ בתחנה",money(byStop.get(key))))+detail(s));
 return sheet(heading("סיכום נובמבר","קורולה · בנזין 95",flag("park","בחניה")),split(overview,drill,"month-layout"),"month-page");
}
function tankPage(){
 const s=featured();
 if(!known())return sheet(heading("המכל שלי","קורולה · בנזין 95"),split(layer("editorial-lead",empty("עדיין אי אפשר לחשב טווח נסיעה","הטווח יחושב לאחר שיירשמו תדלוקים מלאים עם מד הקילומטרים.",act("browse","תחנות באזור","pin","primary"))),geo([s],s),"tank-layout"));
 const liters=Math.round(level()*tank.capacity),range=distanceToReserve(),low=reserveLow();
 const gauges=`<div class="tank-instrument"><div>${label(low?"כמות הדלק שנותרה":"טווח עד סף הדלק הנמוך","fuel")}<div class="readout-lead">${low?numLit(liters):unit(range,"ק״מ")}</div>${source(companion.trip().label)}</div>${family==="cluster"?gaugeDial():""}</div>`;
 const stats=`<div class="tank-stats">${readout("דלק שנותר במכל",numLit(liters))}${readout("מקום פנוי במכל",numLit(Math.round(spaceInTank())))}${readout("קיבולת",numLit(tank.capacity))}</div>`;
 const readings=layer("tank-readings",gauges+rangeGraphic()+stats+row("צריכה שנמדדה",unit(economy,"ק״מ/ל׳",1))+row("תדלוק רגיל",numLit(typical),"חציון ששת התדלוקים האחרונים"));
 const next=layer("tank-stop",sectionTitle("העצירה הקרובה",region())+placeIdentitySmall(s)+(family==="atlas"?geo([s],s,{caption:false}):row("מרחק בקו אווירי",nearText(s))+row("זמן רגיל בין תדלוקים",unit(cadence,"ימים"),"מאז התדלוק האחרון עברו "+daysAgo(visits[0])+" ימים"))+actions(go(s,"ניווט לתחנה"),act("browse","עוד תחנות","pin")));
 return sheet(heading("המכל שלי","קורולה · בנזין 95"),split(readings,next,"tank-layout"),"tank-page");
}


function handoff(s){
 return `<section class="handoff-card"><div class="handoff-location"><div class="handoff-icon">${ic("nav")}</div>${label("תצוגה מקדימה")}<h2 id="nav-title">יעד הניווט</h2><strong id="dest-name">${esc(s[1])}</strong><p id="dest-address">${esc(shortAddress(s))}</p>${conditions[s[0]]?.[1]?noteLine("in",conditions[s[0]][1]):""}<small>ברכב היעד ייפתח באפליקציית הניווט.</small>${act("close-nav","חזרה לטנק מלא","back","primary")}</div><div class="handoff-map">${geo([s],s,{caption:false})}</div></section>`;
}


const companion = window.createCompanionPreview({
 family, state, pumpStation:byId.get("1661"), segment:segments[0], average:safeNum(economy,1),
 ui:{act,actions,appIcon,atStation,brand,dateLabel,distance,empty,esc,factLine,heading,label,layer,perLiter,reading,routeBtn,sectionTitle,sheet,shortAddress,source,split}
});

function navBar(){
 const f=frame(),deep=state.stack.length>0;
 const nearby=["stations","map","station","search","pair","other","estimate","breakdown","template","offers"].includes(f.kind);
 const insight=["consumption","segment","prices","spending","peers","change"].includes(f.kind);
 const journal=["history","receipt","month","event","parked"].includes(f.kind);
 const group=f.kind==="segment"&&f.origin==="travel"?"vehicle":nearby?"stations":insight?"consumption":journal?"history":["tank","travel","care","plan","ownership","issues","policy","vehicle","documents","business"].includes(f.kind)?"vehicle":"drive";
 const all=isTank?[["drive","בית","t-home"],["history","יומן","t-journal"],["stations","תחנות","t-pump"],["consumption","תובנות","t-insights"],["vehicle","רכב","t-car"]]:[["drive","מפה","map"],["stations","תחנות","pin"],["consumption","תובנות","t-insights"],["history","קבלות","receipt"],["vehicle","הרכב","car"]];
 const top=deep?cmd('data-act="back" aria-label="חזרה למסך הקודם"',"חזרה","back","back-control"):`<button class="brand-home" data-tab="drive" aria-label="טנק מלא, מסך הבית"><img alt="" src="${assets.logo}"><span>טנק מלא</span></button>`;
 $("top").innerHTML=top+`<nav class="nav-tabs" aria-label="תפריטי הרכב">${all.map(([id,name,icon])=>`<button data-tab="${id}" ${group===id?'aria-current="page"':''}>${appIcon(icon)}<span>${name}</span></button>`).join('')}</nav>`+(!isTank?`<div class="nav-context">${iconBtn('data-act="search"',"חיפוש תחנה או יישוב","search")}</div>`:"");
}
function deckGraphic(id){
 if(!known())return "";
 if(id==="consumption")return chartLine(segments.map(x=>x.eff).reverse(),{compact:true});
 if(id==="tank")return rangeGraphic();
 if(id==="ownership"||id==="spending"){
  const parts=id==="ownership"?ownershipParts():monthParts("2026-11");
  return stackBar(parts)+`<div class="bar-legend">${parts.map(x=>`<span><i class="cat-${x.key}"></i>${esc(x.label)} <b>${money(x.value)}</b></span>`).join("")}</div>`;
 }
 return cardContext(id);
}
function cardContext(id){
 const last=localReceipts()[0];
 if(!last)return "";
 let facts;
 switch(id){
  case "receipts":
   facts=[["מחיר לליטר",perLiter(last.price)],["מד הקילומטרים בקבלה",reading(last.odo,"ק״מ")]];break;
  case "prices":{
   const ref=newestReference(last);
   if(!ref)return "";
   facts=[["המחיר המרבי ביום התדלוק",perLiter(ref.reference)],["סוג הדלק","בנזין 95"]];break;
  }
  case "travel":
   facts=[["מרחק שנמדד",reading(trackedKm,"ק״מ")],["תקופת המדידה",reading(trackedDays,"ימים")]];break;
  case "care":
   facts=[["קריאה אחרונה",reading(latestKm(),"ק״מ")],["יעד הטיפול",reading(dueAt,"ק״מ")]];break;
  case "offers":{
   const station=areaPool().find(s=>personalDiscount(s)>0),q=station&&quote(station);
   if(!q)return "";
   facts=[["מחיר משאבה",perLiter(q.pump)],["לאחר ההנחה",perLiter(q.price)]];break;
  }
  case "issues":
   facts=[["נפתחה","29 בנובמבר"],["בדיקה בטיפול הבא","20 בדצמבר"]];break;
  case "peers":
   facts=[["הרכב שלי",reading(economy,"ק״מ/ל׳",1)],["הרכב החסכוני בקבוצה",reading(Math.max(...peerFigures),"ק״מ/ל׳",1)]];break;
  case "documents":
   facts=annualCosts.map(c=>[c.id==="insurance"?"ביטוח שנתי":"אגרת רישוי שנתית",money(c.value)]);break;
  case "business":{
   const total=sum(monthRows("2026-11"),r=>r.total);
   facts=[["מתועד ביומן",money(total)],["החלק האישי",money(total*.4)]];break;
  }
  default:return "";
 }
 return `<dl class="brief-context">${facts.map(([key,value])=>`<div><dt>${esc(key)}</dt><dd>${value}</dd></div>`).join("")}</dl>`;
}

const briefLinkLabels={
 consumption:"למדידות הצריכה",tank:"לטווח הנסיעה",receipts:"לפתיחת הקבלה",spending:"לפירוט ההוצאות",
 prices:"למחירים ששילמתי",travel:"למרחקים לפי תאריך",care:"לטיפולים הקרובים",ownership:"לפירוט העלויות",
 offers:"להנחות שלי",issues:"לפרטי התקלה",peers:"להשוואה עם רכבים דומים",documents:"לתוקף המסמכים",business:"לדוח החודשי"
};
function briefLink(id){
 if(known())return briefLinkLabels[id];
 return ({receipts:"ליומן הרכב",issues:"למעקב תקלות",care:"לטיפולים ותזכורות",travel:"למרחקי הנסיעה"})[id]||briefLinkLabels[id];
}
function deck(big=false){
 const topics=availableTopics(),id=state.topic,t=topics[topicIndex(id)],b=briefInfo(id),name=t[1],idx=topicIndex(id);
 const move=(n,title)=>{
  const label=topics[(idx+n+topics.length)%topics.length][1],description=esc(title+', '+label);
  const path=n===1?"M14.5 5.5 8 12l6.5 6.5":"M9.5 5.5 16 12l-6.5 6.5";
  return `<button class="deck-arrow" data-cycle="${n}" aria-label="${description}" title="${description}"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24"><path d="${path}"/></svg></button>`;
 };
 const lanes=`<div class="deck-pages" role="group" aria-label="דפדוף בתקצירים">${move(-1,"התקציר הקודם")}<span class="deck-count" dir="ltr" aria-label="נושא ${idx+1} מתוך ${topics.length}">${idx+1}<i>/</i>${topics.length}</span>${move(1,"התקציר הבא")}</div>`;
 const route=b.route==="receipt"?`data-receipt="${localReceipts()[0].day}"`:`data-open="${b.route}"`;
 const main=`<button class="deck-main" ${route} aria-label="${esc(briefLink(id)+' · '+toText(b.value))}"><span class="deck-name">${appIcon(t[2])}${esc(big&&id==="ownership"?"עלות הרכב בחודש":name)}</span><strong class="deck-number ${b.text?'deck-word':''}">${b.value}</strong><span class="deck-note">${esc(b.sub)}</span>${!big?ic("chev"):""}</button>`;
 if(!big)return `<section class="brief-dock" data-deck="${id}" aria-label="תקציר הרכב"><div class="dock-head"><button class="brief-switch" data-open="overview" aria-label="בחירת נושא לתקציר">${ic("layers")}<span>תקצירי הרכב</span>${ic("down")}</button>${lanes}</div>${main}</section>`;
 return `<section class="brand-deck" data-deck="${id}" aria-label="תקציר הרכב"><div class="deck-head"><button class="brief-switch" data-open="overview" aria-label="בחירת נושא לתקציר">כל התקצירים ${ic("down")}</button>${lanes}</div><div class="brand-deck-content">${main}${deckGraphic(id)}</div><button class="deck-more" ${route}>${esc(briefLink(id))} ${ic("chev")}</button></section>`;
}
function atlasHome(){
 const pool=pickedStops(),s=selected(pool,state.spot);
 const side=layer("panel map-side",heading("איפה עוצרים?",region())+act("search","חיפוש תחנה או יישוב","search","search-line")+scenarioNote()+`<div class="scroll stop-list" data-scroll="map-list">${stopRows(pool,s)}</div>`+pickedPanel(s));
 const stage=`<div class="atlas-canvas"><div class="map-area">${geo(pool,s,{interactive:true})}<div class="map-tools">${actions(newPair()?act("pair","השוואת עצירות","layers","onmap"):"",act("map","הרחבת המפה","expand","onmap"))}</div></div>${deck()}</div>`;
 return sheet("",split(side,stage,"map-spread"),"edge map-view map-home atlas-brief-home");
}
function homeStationChoices(){
 const pool=areaPool(),first=featured();
 if(!first)return [];
 if(!gps())return [first];
 return [first,...pool.filter(s=>s[0]!==first[0])].slice(0,3);
}
function homeStationCard(){
 const options=homeStationChoices(),s=selected(options,state.homeStop);
 if(!s)return layer("brand-stop",empty("אין תחנה להצגה","אפשר לחפש תחנה לפי שם או יישוב.",act("search","חיפוש תחנה","search","primary")));
 const q=quote(s),r=atStation(s)[0],context=gps()?(desert()?"אזור מצפה רמון":"תחנות בסביבה"):"תחנה מהיומן";
 const title=`<header class="home-map-head"><span>${appIcon("t-pump")}${esc(context)}</span>${cmd('data-home-map="'+s[0]+'"',"למפה המלאה","expand","map-expand")}</header>`;
 const map=`<div class="brand-map-slice" aria-label="מפת תחנות">${geo(options,s,{interactive:true,field:"home-stop",caption:false})}</div>`;
 const distanceLabel=gps()?`<span>${ic("pin")}${nearText(s)} בקו אווירי</span>`:"";
 const fuelPrice=q?`<span>${perLiter(q.price)} לליטר</span>`:r?`<span>${perLiter(r.price)} לליטר בקבלה מ־${esc(dateLabel(r.day))}</span>`:`<span>המחיר טרם עודכן</span>`;
 const identity=`<div class="home-station-identity">${brand(s)}<div><h2>${esc(s[1])}</h2><p>${esc(shortAddress(s))}</p></div></div>`;
 const body=`<div class="brand-stop-body"><div class="home-stop-reading" aria-live="polite" aria-atomic="true">${identity}<div class="home-stop-facts">${distanceLabel}${fuelPrice}</div></div>${actions(go(s,"ניווט לתחנה"),cmd('data-home-list="'+s[0]+'"',"כל התחנות","list"))}</div>`;
 return `<section class="brand-stop" aria-label="בחירת תחנת דלק">${title}${map}${body}</section>`;
}


function brandHome(){
 const rows=dataEvents();
 const head=`<header class="car-mast"><div>${smallTag("t-car","הרכב שלי")}<h1 tabindex="-1">${carName}</h1></div>${plate()}</header>`;
 const quick=`<div class="home-facts">${factLine("במכל",known()?reading(Math.round(level()*100),"%"):"—",known()?(reserveLow()?"מתחת לסף הדלק הנמוך":"כמות דלק משוערת"):"ממתין למדידה",'data-open="tank"')}${factLine("הוצאות בנובמבר",known()?money(sum(monthParts("2026-11"),x=>x.value)):"—","לפי יומן הרכב",'data-spend-period="2026-11"')}</div>`;
 const first=layer("brand-overview",head+deck(true)+quick);
 const station=homeStationCard();
 const recent=`<section class="recent-block"><header>${sectionTitle("לאחרונה")}<button data-open-ledger="all">ליומן המלא ${ic("chev")}</button></header>${rows.length?rows.slice(0,2).map(r=>eventLine(r,false)).join(""):source("הרישום הראשון לרכב יופיע כאן.")}</section>`;
 return sheet("",split(first,layer("brand-aside",station+recent),"brand-home-layout")+scenarioNote(),"vehicle-home-sheet");
}
function overviewScreen(){
 const topics=availableTopics(),id=state.topic,t=topics[topicIndex(id)],b=briefInfo(id);
 const group=`<div class="topic-grid scroll" data-scroll="topics">${topics.map(([key,name,icon])=>`<button data-topic="${key}" aria-pressed="${key===id}">${appIcon(icon)}<span>${name}</span>${key===id?ic("check"):""}</button>`).join("")}</div>`;
 const preview=layer("topic-preview",smallTag(t[2],t[1])+`<strong class="feature-number ${b.text?'as-text':''}">${b.value}</strong><p>${esc(b.sub)}</p>`+deckGraphic(id)+actions(routeBtn(b.route,briefLink(id),"chev","primary"),act("brief-home","להציג במסך הבית","panel")));
 return sheet(heading("תקצירי הרכב",carName),split(group,preview,"topic-layout"),"overview-page");
}
function poiSearch(f){
 const park=state.mode==="park";
 const field=park?`<label class="field">${ic("search")}<input id="query" type="search" maxlength="90" autocomplete="off" aria-label="שם תחנה, רשת או יישוב" placeholder="תחנה, רשת או יישוב" value="${esc(f.q)}">${iconBtn('data-act="clear"',"ניקוי החיפוש","close")}</label>`:"";
 const preset=`<div class="poi-presets">${["בסביבה שלי","תל אביב","ירושלים","חיפה","מצפה רמון"].map((a,i)=>`<button data-city="${i?a:'near'}" aria-pressed="${i?f.q===a:!f.q}">${ic(i?"pin":"here")}${a}${ic("chev")}</button>`).join("")}</div>`;
 const input=layer("search-entry",sectionTitle(park?"חיפוש לפי שם":"בחירת אזור לחיפוש")+field+(park&&f.keyboard?keyboard():park?act("keyboard","פתיחת מקלדת","keyboard","text-control"):preset));
 return sheet(heading("חיפוש תחנות",park?"שם תחנה, רשת או יישוב":"לפי אזור או יישוב"),split(input,layer("search-results scroll",`<div id="results">${poiResults(f)}</div>`),"search-layout"),"search-page");
}
function poiResults(f){
 const city=cityStops.find(c=>c.name===f.q),items=city?city.ids.map(id=>byId.get(id)).filter(Boolean):filterCatalog(f.q||"");
 return sectionTitle(f.q?(city?"תחנות ב"+f.q:"תוצאות החיפוש"):"תחנות באזור",f.q&&!city?f.q:"")+ (items.length?stopRows(items,null,{field:"station",prices:false}):empty("לא נמצאו תחנות","אפשר לנסות שם רשת או יישוב אחר."));
}


const insightTabs=[["consumption","צריכה"],["prices","מחירים"],["spending","הוצאות"],["peers","השוואה"]];
const isInsight=key=>insightTabs.some(([id])=>id===key);
function insightHead(title,selected){
 const tabs=insightTabs.map(([id,name])=>`<button type="button" role="tab" id="insight-${id}" data-insight="${id}" aria-selected="${id===selected}" aria-controls="house-insight-panel" tabindex="${id===selected?0:-1}">${name}</button>`).join("");
 return `<header class="house-insight-head">${heading(title,carName)}<div class="insight-nav" role="tablist" aria-label="תובנות הרכב">${tabs}</div></header>`;
}
function insightPage(id,content,style=""){
 return sheet(insightHead("תובנות",id),`<div class="insight-body" id="house-insight-panel" role="tabpanel" aria-labelledby="insight-${id}">${content}</div>`,"insight-page "+style);
}
function panelFilter(title,buttons){
 return `<div class="panel-filter"><span>${esc(title)}</span>${buttons}</div>`;
}


function bigNumber(k,v,sub=""){
 return `<div class="primary-reading"><span>${esc(k)}</span><strong class="feature-number">${v}</strong>${sub?`<p>${esc(sub)}</p>`:""}</div>`;
}
function coverageEmpty(t,b){
 const titles={consumption:"עדיין אין מדידת צריכה",prices:"עדיין אין מחירי תדלוק",spending:"עדיין אין הוצאות ביומן",peers:"עדיין אין צריכה להשוואה"};
 return insightPage(t,fullEmpty(titles[t],b,"history"));
}
const unitSwitch=()=>tabset([["km","ק״מ לליטר"],["hundred","ל׳ ל־100 ק״מ"]],state.measure,"measure","יחידת צריכה");
const showEff=v=>state.measure==="hundred"?reading(100/v,"ל׳ ל־100 ק״מ",1):reading(v,"ק״מ/ל׳",1);
function consumptionScreen(){
 if(!known())return coverageEmpty("consumption","נדרשים שני תדלוקים מלאים עם קריאה של מד הקילומטרים כדי למדוד מקטע נסיעה.");
 const chosen=segments.find(s=>s.day===state.segment)||segments[0],chron=[...segments].reverse(),n=chron.findIndex(x=>x.day===chosen.day),units=state.measure==="hundred"?"ל׳ ל־100 ק״מ":"ק״מ לליטר";
 const panel=layer("analytic-panel",panelFilter("יחידת תצוגה",unitSwitch())+bigNumber("צריכה בין שני תדלוקים",showEff(chosen.eff),dateLabel(chosen.from)+" – "+dateLabel(chosen.day))+chartLine(chron.map(x=>state.measure==="hundred"?100/x.eff:x.eff),{at:n,unitLabel:units,dates:chron.map(x=>x.day)})+factLine("ממוצע מכל המדידות",showEff(economy),"לפי סך הקילומטרים והליטרים בחמש המדידות")+routeBtn("segment","למדידה ולקבלות","chev","primary"));
 const choices=layer("analytic-list",sectionTitle("בין תדלוקים","חמש מדידות")+`<div class="scroll segment-list">${segments.map(x=>`<button data-segment="${x.day}" aria-pressed="${x.day===chosen.day}"><span><b>${dateLabel(x.from)} – ${dateLabel(x.day)}</b><small>${safeNum(x.km)} ק״מ · ${x.liters} ל׳</small></span><strong>${showEff(x.eff)}</strong></button>`).join("")}</div>`);
 return insightPage("consumption",split(panel,choices,"report-spread"));
}
function segmentScreen(){
 if(!known())return coverageEmpty("consumption","פרטי המדידה יופיעו אחרי שני תדלוקים מלאים.");
 const sel=segments.find(s=>s.day===state.segment)||segments[0],r=receiptByDate.get(sel.day),a=receiptByDate.get(sel.from);
 const travel=frame().origin==="travel";
 const basis=layer("analytic-panel",bigNumber(travel?"המרחק בין התדלוקים":"צריכת הדלק בין התדלוקים",travel?reading(sel.km,"ק״מ"):showEff(sel.eff))+(travel?factLine("צריכת הדלק בתקופה",showEff(sel.eff)):factLine("מרחק שנמדד",reading(sel.km,"ק״מ"),"ההפרש בין שתי קריאות מד הקילומטרים"))+factLine("כמות הדלק בתדלוק השני",reading(sel.liters,"ל׳"))+source("בשני התדלוקים המכל מולא עד הסוף."));
 const receipts=layer("analytic-list",sectionTitle("שתי הקבלות ששימשו לחישוב")+[a,r].map((v,i)=>factLine(i?"סיום · "+dateLabel(v.day):"התחלה · "+dateLabel(v.day),reading(v.odo,"ק״מ"),byId.get(v.id)[1],`data-receipt="${v.day}"`)).join(""));
 return sheet(heading(travel?"מרחק בין שני תדלוקים":"פרטי המדידה",periodLabel(sel.from,sel.day)),split(basis,receipts,"report-spread"));
}
function pricesScreen(){
 if(!known())return coverageEmpty("prices","מחירי הקבלות יופיעו לאחר רישום התדלוק הראשון.");
 const ids=[...new Set(localReceipts().map(r=>r.id))],sel=ids.includes(state.priceId)?state.priceId:ids[0],s=byId.get(sel),all=atStation(s),latest=all[0],ref=newestReference(latest);
 const primary=layer("analytic-panel",bigNumber("המחיר ששילמתי לליטר",perLiter(latest.price),s[1]+" · "+calendar(latest.day))+(all.length>1?chartLine([...all].reverse().map(x=>x.price),{unitLabel:"ש״ח לליטר",dates:[...all].reverse().map(x=>x.day)}):"")+(ref?factLine("המחיר המרבי ביום התדלוק",perLiter(ref.reference),"בנזין 95 · שירות עצמי · מחוץ לאילת"):"")+actions(receiptButton(latest,"לקבלה האחרונה","primary"),detail(s)));
 const pool=tabset(ids.map(i=>[i,byId.get(i)[1]]),sel,"price-station","תחנה למחירים");
 const secondary=layer("analytic-list",sectionTitle("הקבלות בתחנה",fillCount(all.length))+`<div class="price-filters house-price-filter"><span>בחירת תחנה</span>${pool}</div>`+`<div class="scroll list-numbers">${all.map(r=>factLine(dateLabel(r.day),perLiter(r.price),r.liters+" ל׳",`data-receipt="${r.day}"`)).join("")}</div>`+act("change","עדכון מחיר בנזין 95","tag","text-control"));
 return insightPage("prices",split(primary,secondary,"report-spread"),"prices-board");
}
function spendScreen(){
 if(!known())return coverageEmpty("spending","כשיתווספו ליומן תדלוק, טיפול או הוצאה, הסכום יופיע כאן.");
 const p=state.period,parts=monthParts(p),rows=monthRows(p),picked=parts.some(x=>x.key===state.costKey)?state.costKey:"fuel",rr=rows.filter(x=>x.account===picked),amount=sum(parts,x=>x.value);
 const overview=layer("analytic-panel",panelFilter("חודש",tabset(months,p,"period","חודש להצגה"))+bigNumber("הוצאות ב"+monthName(p),money(amount),entryCount(rows.length)+" ביומן")+stackBar(parts)+`<div class="cost-categories">${parts.map(x=>`<button data-cost-key="${x.key}" aria-pressed="${x.key===picked}"><i class="cat-${x.key}"></i><span>${x.label}</span><strong>${money(x.value)}</strong>${ic("chev")}</button>`).join("")}</div>`);
 const detailArea=layer("analytic-list",sectionTitle(categoryNames[picked]+" ב"+monthName(p),entryCount(rr.length))+`<div class="scroll">${rr.map(r=>eventLine(r,false)).join("")||source("אין רישומים בקטגוריה בחודש הזה.")}</div>`+cmd(`data-open-ledger="${picked}"`,"לרישומים ביומן","receipt","secondary"));
 return insightPage("spending",split(overview,detailArea,"report-spread"));
}
function peersScreen(){
 if(!known())return coverageEmpty("peers","צריך תחילה מדידת צריכה לרכב כדי להציג השוואה.");
 const measures=[["הרכב שלי",economy],["ממוצע הקבוצה",fleetMean],["הרכב החסכוני בקבוצה",Math.max(...peerFigures)]];
 const hero=layer("analytic-panel",bigNumber("צריכת הדלק שלי",reading(economy,"ק״מ/ל׳",1),"לפי חמש מדידות בין תדלוקים")+factLine("ממוצע הקבוצה",reading(fleetMean,"ק״מ/ל׳",1),peerFigures.length+" רכבי קורולה · בנזין 95 · נתוני הדגמה")+routeBtn("consumption","למדידות הצריכה שלי","chev","primary"));
 const other=layer("analytic-list",sectionTitle("צריכת דלק ברכבים דומים","ק״מ לליטר")+`<div class="peer-bars">${measures.map(([n,v])=>`<div><span>${n}</span><b>${safeNum(v,1)}</b><i><u style="width:${v/16*100}%"></u></i></div>`).join('')}</div>`+source("כל סיכום בקבוצת ההדגמה מייצג רכב אחד מאותו דגם וסוג דלק."));
 return insightPage("peers",split(hero,other,"report-spread"));
}
function discounts(){
 const offers=areaPool().filter(s=>personalDiscount(s)>0),s=offers[0];
 if(!s)return sheet(heading("הנחות בתחנות",region()),fullEmpty("אין הנחה מתאימה באזור","אפשר לחפש תחנות אחרות לפי מיקום או יישוב."));
 const q=quote(s);
 const a=layer("analytic-panel",placeIdentity(s)+bigNumber("הנחה אישית לבנזין 95",reading(Math.round(personalDiscount(s)*100),"אג׳ לליטר"),"בתוקף בדוגמה עד 31 בדצמבר 2026")+(q?factLine("מחיר במשאבה",perLiter(q.pump))+factLine("לאחר ההנחה",perLiter(q.price)) :source("ההנחה שמורה. מחיר המשאבה העדכני חסר."))+actions(go(s),detail(s)));
 return sheet(heading("הנחות בתחנות",region()),split(a,geo([s],s),"report-spread"));
}


const groupLabels={all:"הכול",fuel:"קבלות",service:"טיפולים",expense:"הוצאות"};
const iconByEvent={fuel:"t-pump",service:"wrench",expense:"receipt"};
const eventSelect=r=>r.kind==="fuel"?`data-receipt="${r.id}"`:`data-event="${r.id}"`;
function eventLine(r,select=false,chosen=null){
 const attr=select?`data-preview-event="${r.id}" aria-pressed="${chosen===r.id}"`:eventSelect(r);
 return `<button class="journal-line" ${attr}><span class="entry-symbol ${r.kind}">${appIcon(iconByEvent[r.kind])}</span><span class="entry-name"><b>${esc(r.title)}</b><small>${esc(dateLabel(r.day))} · ${r.kind==="fuel"?r.record.liters+" ל׳":groupLabels[r.kind]}</small></span><strong>${money(r.total)}</strong>${ic("chev")}</button>`;
}
function historyView(){
 const group=state.journalGroup,month=state.journalMonth;
 const evs=dataEvents().filter(x=>(group==="all"||group===x.kind)&&(!month||x.day.startsWith(month)));
 const sel=evs.find(x=>x.id===state.recordId)||evs[0];
 const filter=tabset(Object.entries(groupLabels),group,"journal-group","סוגי רישומים");
 const clear=month?cmd('data-journal-month="all"',monthName(month)+" ×","","text-control"):"";
 const monthly=state.mode==="park"&&known()?routeBtn("month","סיכום התדלוקים","past"):"";
 const head=heading(isTank?"יומן הרכב":"קבלות ויומן",month?monthName(month)+" 2026":carName,state.mode==="park"||clear?actions(clear,monthly,companion.parkedButton()):"");
 const list=layer("journal-index",filter+`<div class="scroll records-list" data-scroll="records">${evs.map(x=>eventLine(x,true,sel?.id)).join('')||empty("אין רישומים בתצוגה הזו","אפשר לעבור לסוג רישום אחר.")}</div>`);
 if(!sel)return sheet(head,split(list,fullEmpty("עדיין אין רישומים להצגה","הקבלות, הטיפולים וההוצאות יופיעו כאן עם פרטי המקור שלהם."),"record-spread"));
 const action=cmd(eventSelect(sel),sel.kind==="fuel"?"פתיחת הקבלה":"פרטי הרישום","chev","primary");
 let preview;
 if(sel.kind==="fuel"){
  const r=sel.record,s=byId.get(r.id);
  preview=isTank?receiptSlip(r,{compact:true,open:false})+actions(action,detail(s)):geo([s],s,{caption:false})+`<div class="journal-glance">${placeIdentitySmall(s)}${factLine(calendar(r.day),money(r.total),r.liters+" ל׳ · "+toText(perLiter(r.price))+" לליטר")}${actions(action,detail(s))}</div>`;
 }else preview=smallTag(iconByEvent[sel.kind],groupLabels[sel.kind])+sectionTitle(sel.title,calendar(sel.day))+bigNumber("שולם",money(sel.total),sel.place)+source(sel.note)+action;
 return sheet(head,split(list,layer("journal-detail "+(sel.kind==="fuel"&&!isTank?"mapped":"paper-brief"),preview),"record-spread"),"journal-page");
}
function eventView(f){
 const r=dataEvents().find(x=>x.id===f.id);
 if(!r)return sheet(heading("פרטי רישום"),fullEmpty("אין רישום זמין","הרישום יופיע לאחר שיתווסף ליומן."));
 const main=layer("analytic-panel",smallTag(iconByEvent[r.kind],groupLabels[r.kind])+bigNumber(r.title,money(r.total),r.place)+factLine("תאריך",esc(calendar(r.day)))+(r.odometer?factLine("מד הקילומטרים",reading(r.odometer,"ק״מ")):"")+source(r.note));
 const same=monthRows(r.day.slice(0,7)).filter(x=>x.id!==r.id).slice(0,3);
 const panel=layer("analytic-list",sectionTitle("עוד באותו חודש")+same.map(x=>eventLine(x)).join("")+cmd(`data-spend-period="${r.day.slice(0,7)}"`,"להוצאות החודש","layers"));
 return sheet(heading("פרטי רישום",carName),split(main,panel,"report-spread"));
}
function homeVehicle(){
 const v=known();
 const mast=layer("vehicle-identity",smallTag("t-car","הרכב הפעיל")+`<h2>${carName}</h2>${plate()}`+factLine("סוג דלק","בנזין 95")+factLine("קיבולת המכל",reading(tank.capacity,"ל׳"))+factLine("מד הקילומטרים",v?reading(latestKm(),"ק״מ"):"—",v?dateLabel(visits[0].day):"טרם נרשם",'data-open="travel"'));
 const links=[["tank","דלק וטווח נסיעה","gauge"],["travel","מרחקי נסיעה","roads"],["care","טיפולים ותזכורות","wrench"],["issues","תקלות למעקב","bell"],["ownership","עלות הרכב","shield"],["documents","מסמכי הרכב","shield"]];
 if(state.sample==="business")links.push(["business","דוח חודשי לעסק","t-journal"]);
 const panel=layer("vehicle-menu",sectionTitle("נתוני הרכב")+`<div class="scroll">${links.map(([k,t,icon])=>{const b=briefInfo(k);return `<button data-open="${k}">${appIcon(icon)}<span>${t}</span><b>${b.value}</b>${ic("chev")}</button>`}).join("")}</div>`);
 return sheet(heading("הרכב שלי"),split(mast,panel,"vehicle-layout"));
}
function periodLabel(first,last){
 const from=first.slice(0,7)===last.slice(0,7)?Number(first.slice(8)):dateLabel(first);
 return "מ־"+from+" עד "+dateLabel(last);
}
function travelView(){
 if(!known())return sheet(heading("מרחקי נסיעה",carName),fullEmpty("עדיין אין קריאה של מד הקילומטרים","אחרי שתי קריאות מתוארכות יהיה אפשר לראות כמה הרכב נסע ביניהן."));
 const latest=visits[0],first=visits.at(-1);
 const summary=layer("analytic-panel",bigNumber("מרחק שנסעתי בתקופה",reading(trackedKm,"ק״מ"),periodLabel(first.day,latest.day)+" · "+trackedDays+" ימים")+
  factLine("ממוצע ליום",reading(trackedKm/trackedDays,"ק״מ"))+
  factLine("מד הקילומטרים בתדלוק האחרון",reading(latest.odo,"ק״מ"),dateLabel(latest.day))+
  companion.distanceRow()+receiptButton(latest,"לקבלה האחרונה","primary"));
 const intervals=segments.map(x=>factLine(periodLabel(x.from,x.day),reading(x.km,"ק״מ"),byId.get(receiptByDate.get(x.day).id)[1],`data-distance="${x.day}"`)).join("");
 const list=layer("analytic-list",sectionTitle("מרחק בין תדלוקים","לפי מד הקילומטרים בקבלות")+`<div class="scroll" data-scroll="distances">${intervals}</div>`);
 return sheet(heading("מרחקי נסיעה",carName),split(summary,list,"report-spread"),"travel-page");
}


function careView(plan=false){
 const data=dataEvents().filter(x=>x.kind==="service");
 if(!known())return sheet(heading("טיפולים ותזכורות"),fullEmpty("אין עדיין תזכורת טיפול","תזכורות ורישומי טיפולים לרכב יופיעו כאן."));
 const lead=layer("analytic-panel",smallTag("wrench","הטיפול הבא")+bigNumber("טיפול תקופתי",reading(dueAt-latestKm(),"ק״מ עד הטיפול"),"לפי הקריאה האחרונה · "+calendar(visits[0].day))+factLine("קילומטראז׳ לטיפול",reading(dueAt,"ק״מ"))+factLine("מועד הטיפול","20 בדצמבר 2026","לפי המוקדם")+(plan?factLine("תדירות","אחת לשנה או כל 15,000 ק״מ"):routeBtn("service-plan","לפרטי התזכורת","chev","primary")));
 const right=layer("analytic-list",companion.reminderRow()+sectionTitle(plan?"טיפולים קודמים":"טיפולים אחרונים")+data.map(r=>eventLine(r)).join("")+cmd('data-open-ledger="care"',"ליומן הטיפולים","receipt"));
 return sheet(heading(plan?"תזכורת לטיפול":"טיפולים ותזכורות",carName),split(lead,right,"report-spread"));
}
function issuesView(){
 if(!known())return sheet(heading("תקלות למעקב"),fullEmpty("אין תקלות מתועדות","תקלה שתירשם לרכב תופיע כאן."));
 const info=layer("analytic-panel",smallTag("bell","פתוחה")+`<h2 class="report-title">רעש ממאוורר המזגן</h2>`+factLine("נפתחה","29 בנובמבר 2026")+factLine("סטטוס","ממתינה לבדיקה")+source("בהפעלה מהירה נשמע רשרוש. נקבע מעקב בטיפול הבא."));
 const next=layer("analytic-list",sectionTitle("המשך הטיפול")+factLine("טיפול תקופתי","20 בדצמבר","או כשהרכב יגיע ל־45,000 ק״מ",'data-open="service-plan"')+cmd('data-event="cabin"',"לרישום החלפת מסנן המזגן","receipt"));
 return sheet(heading("תקלות למעקב",carName),split(info,next,"report-spread"));
}
function ownerView(){
 if(!known())return sheet(heading("עלות הרכב"),fullEmpty("עדיין אין בסיס לחישוב","סכום מחושב מהוצאות ביומן ותשלומים שנתיים."));
 const list=ownershipParts(),m=state.ownerUnit==="year"?12:1;
 const first=layer("analytic-panel",bigNumber("עלות השימוש ברכב",money(sum(list,x=>x.value)*m),m===1?"ממוצע לחודש":"הערכה לשנה")+stackBar(list)+source("דלק, טיפולים והוצאות לפי ממוצע אוקטובר ונובמבר. ביטוח ורישוי נפרסים על 12 חודשים.")+routeBtn("spending","להוצאות ששולמו","layers"));
 const items=layer("analytic-list",sectionTitle("ממה מורכבת העלות")+`<div class="scroll">${list.map(x=>factLine(x.label,money(x.value*m),m===1?"בחודש":"בשנה",x.key==="insurance"||x.key==="license"?`data-policy="${x.key}"`:`data-open-ledger="${x.key}"`)).join("")}</div>`);
 return sheet(heading("עלות הרכב",carName,tabset([["month","בחודש"],["year","בשנה"]],state.ownerUnit,"owner-unit","תקופת העלות")),split(first,items,"report-spread"));
}
function policyView(f){
 if(!known())return ownerView();
 const a=annualCosts.find(p=>p.id===f.id)||annualCosts[0];
 return sheet(heading(a.name,"עלות שנתית בדוגמה"),split(layer("analytic-panel",smallTag(a.icon,"תשלום שנתי")+bigNumber("סכום שנתי",money(a.value))+factLine("עלות לחודש",money(a.value/12))),layer("analytic-list",sectionTitle("תקופת הכיסוי")+factLine("מתאריך",a.start)+factLine("עד תאריך",a.end)+routeBtn("ownership","לעלויות הרכב","layers")),"report-spread"));
}


function documentView(){
 if(!known())return sheet(heading("מסמכי הרכב"),fullEmpty("אין מסמכים לרכב","תאריכי הכיסוי יוצגו כשיתווספו מסמכים."));
 const a=annualCosts.find(x=>x.id===state.docId)||annualCosts[0];
 const list=layer("analytic-list",sectionTitle("מסמכים בתוקף")+tabset(annualCosts.map(x=>[x.id,x.name]),a.id,"doc","מסמך להצגה")+factLine("הרכב",esc(carName))+factLine("לוחית רכב",plate()));
 const details=layer("analytic-panel",smallTag(a.icon,"תוקף המסמך")+bigNumber(a.name,esc(a.end),"בתוקף מ־"+a.start)+factLine("סכום שנתי",money(a.value))+cmd(`data-policy="${a.id}"`,"לפירוט העלות","chev","primary"));
 return sheet(heading("מסמכי הרכב",carName),split(list,details,"report-spread"));
}
function businessView(){
 if(state.sample!=="business")return sheet(heading("דוח חודשי לעסק"),fullEmpty("הרכב בשימוש אישי","דוח הוצאות עסקי מוצג לרכב שמוגדר בשימוש עסקי."));
 const month=state.period,items=monthRows(month),total=sum(items,r=>r.total);
 const left=layer("analytic-panel",smallTag("t-journal","שימוש עסקי · 60%")+bigNumber("החלק העסקי ב"+monthName(month),money(total*.6))+factLine("סה״כ הוצאות מתועדות",money(total))+factLine("שימוש אישי",money(total*.4),"40% מההוצאות המתועדות")+source("החישוב מבוסס על שיעור השימוש שהוגדר לרכב בדוגמה."));
 const right=layer("analytic-list",sectionTitle("הרישומים בדוח",entryCount(items.length))+`<div class="scroll">${items.map(r=>eventLine(r)).join("")}</div>`);
 return sheet(heading("דוח חודשי לעסק",carName,tabset(months,month,"period","חודש הדוח")),split(left,right,"report-spread"));
}


const renderers={drive:()=>isTank?brandHome():atlasHome(),overview:overviewScreen,stations:stationDirectory,map:()=>mapPage(false),search:poiSearch,station:f=>stationDetail(byId.get(f.id)),pair:comparison,other:alternative,estimate:f=>costPage(byId.get(f.id)),breakdown:f=>costPage(byId.get(f.id)||featured(),true),tank:tankPage,history:historyView,parked:companion.parkedPage,receipt:f=>receiptScreen(receiptByDate.get(f.day)),month:monthScreen,event:eventView,change:marketPage,consumption:consumptionScreen,segment:segmentScreen,prices:pricesScreen,spending:spendScreen,peers:peersScreen,offers:discounts,vehicle:homeVehicle,travel:travelView,care:()=>careView(),plan:()=>careView(true),ownership:ownerView,policy:policyView,issues:issuesView,documents:documentView,business:businessView,template:()=>stationDetail(featured(),true)};
const locks={station:"details",pair:"versus",other:"alternative",breakdown:"method",drive:"home",change:"market",plan:"service-plan"};
const board=$("board"),mount=$("mount"),surface=$("surface"),tour=$("tour"),shape=$("shape"),embedded=sample.has("preview");
const defaults={root:"drive",stack:[],spot:null,sort:"near",mode:"drive",sample:"city",night:false,modal:null,topic:isTank?"ownership":"consumption",measure:"km",segment:visits[0].day,priceId:"1661",period:"2026-11",ownerUnit:"month",costKey:"fuel",recordId:null,journalGroup:isTank?"all":"fuel",journalMonth:null,monthId:null,marketVolume:"usual",docId:"insurance",lastInsight:"consumption",homeStop:null};
Object.assign(state,structuredClone(defaults));
if(embedded) state.night = sample.get("night") === "1";
if(embedded)document.body.classList.add("embedded");
function atKey(){
 if(state.modal)return "handoff";
 const f=frame();if(f.kind==="station"&&f.id==="2554")return "access";
 return locks[f.kind]||f.kind;
}
let lastAnimation=0,entryDepth=0,modalOrigin=null,immersiveOrigin=null,returnPair=null,pendingTopic=null;
const storageKey="tank-car-briefs-v2-"+family;
function viewMemory(){
 const focus=document.activeElement;
 let control=null;
 if(focus?.matches("button,input,select,a[href]")){
  const attr=focus.getAttributeNames().find(k=>k.startsWith("data-"));
  const selector=focus.id?"#"+CSS.escape(focus.id):attr?"button["+attr+"="+CSS.escape(focus.getAttribute(attr))+"]":null;
  if(selector){
   const region=focus.closest("#surface,#top,#handoff,.studio");
   if(region){const area=region.id?"#"+region.id:".studio";control={area,selector,at:[...region.querySelectorAll(selector)].indexOf(focus)};}
  }
 }
 const scrolls=[...surface.querySelectorAll(".zone,.scroll")].map(e=>e.scrollTop);
 return {control,scrolls};
}
function applyView(view){
 if(!view)return;
 surface.querySelectorAll(".zone,.scroll").forEach((e,i)=>{e.scrollTop=view.scrolls?.[i]||0;});
 const c=view.control;
 if(!c||state.modal)return;
 const element=document.querySelector(c.area)?.querySelectorAll(c.selector)[c.at];
 if(element?.getClientRects().length)element.focus({preventScroll:true});
}
function paintSurface(f){
 const html=renderers[f.kind](f);
 const header=surface.querySelector(".house-insight-head");
 if(!header||!isInsight(f.kind)){
  surface.innerHTML=html;
  return;
 }
 const tpl=document.createElement("template");tpl.innerHTML=html;
 const incoming=tpl.content.querySelector(".insight-body"),present=surface.querySelector(".insight-body");
 if(!present||!incoming){surface.innerHTML=html;return;}
 header.querySelectorAll("[role=tab]").forEach(button=>{
  const active=button.dataset.insight===f.kind;
  button.setAttribute("aria-selected",String(active));button.tabIndex=active?0:-1;
 });
 header.parentElement.className=tpl.content.firstElementChild.className;
 present.replaceWith(incoming);
}
function selectInsight(k){
 if(!isInsight(k)||frame().kind===k)return;
 if(state.stack.length)state.stack[state.stack.length-1]={kind:k};
 else state.root=k;
 state.lastInsight=k;
 redraw({focus:"#insight-"+k});persist();
}


const historyViewKey=storageKey+"-views";
let currentEntry=null;
const recentViews=new Map();
if(!embedded){
 try{
  const cached=JSON.parse(sessionStorage.getItem(historyViewKey)||"[]");
  if(Array.isArray(cached))for(const [id,view] of cached.slice(-48))recentViews.set(id,view);
 }catch{/* Browser history still works when storage is unavailable. */}
}
function rememberView(data){
 recentViews.delete(data.entry);recentViews.set(data.entry,data);
 if(recentViews.size>48)recentViews.delete(recentViews.keys().next().value);
}
function persist(push=false){
 if(embedded)return;
 const key=atKey(),hash=key==="home"?"":"#"+key;
 const isNew=push||!currentEntry;
 const entry=isNew?(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2)):currentEntry;
 const data={study:storageKey,entry,depth:entryDepth+(push?1:0),value:structuredClone(state),view:viewMemory()};
 const url=companion.viewUrl(hash);
 if(push||location.href!==url||history.state?.entry!==entry){
  try{history[push?"pushState":"replaceState"](data,"",url);}
  catch{if(!currentEntry)return;data.entry=currentEntry;data.depth=entryDepth;}
 }
 currentEntry=data.entry;entryDepth=data.depth;rememberView(data);
}
window.addEventListener("pagehide",()=>{
 if(embedded||!currentEntry)return;
 persist();
 try{sessionStorage.setItem(historyViewKey,JSON.stringify([...recentViews]));}catch{/* Keep in-memory history available. */}
});


function fit(){
 const w=mount.clientWidth,h=mount.clientHeight;if(!w||!h)return;
 const scale=Math.min(1,w/835,h/505);board.style.width=w/scale+"px";board.style.height=h/scale+"px";board.style.transform="scale("+scale+")";
 cancelAnimationFrame(lastAnimation);lastAnimation=requestAnimationFrame(()=>board.querySelectorAll(".geo").forEach(drawMap));
}
function redraw({keep=false,focus="",asPage=false}={}){
 const offsets=keep?[...surface.querySelectorAll(".scroll")].map(e=>e.scrollTop):[],f=frame();
 navBar();board.dataset.night=state.night;board.dataset.mode=state.mode;board.dataset.screen=f.kind;surface.dataset.screen=f.kind;
 paintSurface(f);surface.querySelectorAll(".scroll").forEach((e,i)=>{e.scrollTop=offsets[i]||0;});
 const modal=$("handoff"),active=state.modal&&byId.get(state.modal);
 modal.hidden=!active;modal.innerHTML=active?handoff(active):"";surface.inert=!!active;$("top").inert=!!active;
 $("sample").value=state.sample;tour.value=atKey();
 document.querySelectorAll("button[data-mode]").forEach(e=>e.setAttribute("aria-pressed",String(e.dataset.mode===state.mode)));
 const theme=document.querySelector('[data-act="theme"]');theme.innerHTML=ic(state.night?"sun":"moon");theme.setAttribute("aria-label",state.night?"מעבר למצב יום":"מעבר למצב לילה");
 fit();
 if(active)modal.querySelector("button")?.focus({preventScroll:true});
 else if(focus)surface.querySelector(focus)?.focus({preventScroll:true});
 else if(asPage)surface.querySelector('h1[tabindex],button')?.focus({preventScroll:true});
}
function openFrame(f,selection={}){
 if(!f||!renderers[f.kind])return;
 persist();Object.assign(state,selection);if(isInsight(f.kind))state.lastInsight=f.kind;state.modal=null;state.stack.push(f);redraw({asPage:true});persist(true);
}
function switchRoot(k){
 if(k==="consumption")k=isInsight(state.lastInsight)?state.lastInsight:"consumption";
 if(!renderers[k]||(!state.stack.length&&!state.modal&&frame().kind===k))return;
 persist();state.root=k;state.stack=[];state.modal=null;
 redraw({asPage:true});persist(true);
}
function pageFrame(k){
 const aliases={ask:"history","voice-answer":"history",journal:"history",insights:"consumption",range:"tank",recent:"history",near:"stations",receipts:"receipt"};k=aliases[k]||k;
 if(k==="home")return {kind:"drive"};
 if(k==="details"||k==="access")return {kind:"station",id:k==="access"?"2554":(state.spot||featured()?.[0]||"1661")};
 if(k==="estimate"||k==="method")return {kind:k==="method"?"breakdown":"estimate",id:state.spot||featured()?.[0]||"1661"};
 if(k==="versus")return newPair()||{kind:"stations"};
 if(k==="market")return {kind:"change"};
 if(k==="service-plan")return {kind:"plan"};
 if(k==="policy")return {kind:"policy",id:"insurance"};
 if(k==="event")return known()?{kind:"event",id:"cabin"}:{kind:"history"};
 if(k==="receipt")return localReceipts()[0]?{kind:"receipt",day:localReceipts()[0].day}:{kind:"history"};
 if(k==="search")return {kind:"search",q:"",keyboard:state.mode==="park"};
 if(k==="map")return {kind:"map",pinnedId:state.spot};
 return renderers[k]?{kind:k}:null;
}
function goRoute(k){
 if(k==="overview"&&frame().kind==="drive")return openFrame({kind:"overview",fromHome:true});
 if(isInsight(k)&&isInsight(frame().kind))return selectInsight(k);
 if(k==="handoff")return navTo(state.spot||featured()?.[0]);
 if(k==="alternative"){const pair=newPair();if(!pair)return switchRoot("stations");openFrame(pair);return openFrame({kind:"other",fromPair:true});}
 if(k==="month"&&state.mode!=="park")return openFrame({kind:"spending"});
 const f=pageFrame(k);if(f)openFrame(f);
}
function back(){
 if(!embedded&&entryDepth>0&&history.state?.study===storageKey){history.back();return;}
 if(state.modal){state.modal=null;redraw();(modalOrigin?.isConnected?modalOrigin:surface.querySelector('[data-target-nav]'))?.focus({preventScroll:true});}
 else if(state.stack.length){state.stack.pop();redraw({asPage:true});}
 else{state.root="drive";redraw({asPage:true});}
 persist();
}
function navTo(id){if(!byId.has(id))return;modalOrigin=document.activeElement;persist();state.modal=id;redraw();persist(true);}
function setTopic(id,focus=""){
 if(!availableTopics().some(t=>t[0]===id))return;
 state.topic=id;redraw({keep:true,focus});persist();
}
function cycle(n,focus=""){const topics=availableTopics(),i=(topicIndex(state.topic)+n+topics.length)%topics.length;setTopic(topics[i][0],focus);}
function editSearchKey(key){
 const input=$("query");if(!input)return;
 const value=input.value,end=input.selectionEnd??value.length;
 let start=input.selectionStart??end;
 if(key===null&&start===end){const last=Array.from(value.slice(0,start)).at(-1);start-=last?.length||0;}
 const insert=key||"",next=value.slice(0,start)+insert+value.slice(end);
 searchEdit(next,true,start+insert.length);
}
function searchEdit(v,keyboard=true,caret=v.length){
 const f=frame();if(f.kind!=="search"||state.mode!=="park")return;
 f.q=v.slice(0,90);f.keyboard=keyboard;redraw({focus:keyboard?"#query":""});
 if(keyboard)$("query")?.setSelectionRange?.(Math.min(caret,f.q.length),Math.min(caret,f.q.length));persist();
}
function mode(m){
 if(state.mode===m)return;
 state.mode=m;if(frame().kind==="search")frame().keyboard=m==="park";
 if(m==="drive"){state.marketVolume="usual";if(frame().kind==="month"){if(state.stack.length)state.stack[state.stack.length-1]={kind:"spending"};else state.root="spending";}}
 redraw();persist();
}
function actOn(k){
 const f=frame();
 if(k.startsWith("mark-") && f.kind==="parked"){
  companion.mark(k.slice(5));redraw({keep:true,focus:'[data-act="'+k+'"]'});persist();return;
 }
 if(k==="back"||k==="close-nav")return back();
 if(k==="search"||k==="map"||k==="change")return goRoute(k==="change"?"market":k);
 if(k==="pair")return goRoute("versus");
 if(k==="pair-method")return openFrame({kind:"breakdown"});
 if(k==="other-stations")return openFrame({kind:"other",fromPair:true});
 if(k==="browse"){return openFrame({kind:"stations"},{sort:"near",spot:null});}
 if(k==="usual")return openFrame({kind:"stations"},{sort:"usual",spot:null});
 if(k==="month")return goRoute("month");
 if(k==="brief-home"){
  if(f.fromHome&&!embedded&&entryDepth>0){pendingTopic=state.topic;history.back();return;}
  state.root="drive";state.stack=[];redraw({focus:".brief-switch"});persist(!embedded);return;
 }
 if(k==="clear")return searchEdit("");
 if(k==="delete")return editSearchKey(null);
 if(k==="keyboard")return searchEdit(f.q);
 if(k==="done")return searchEdit(f.q,false);
 if(k==="theme"){state.night=!state.night;redraw();persist();return;}
 if(k==="present"){const val=document.body.classList.toggle("immersive"),exit=document.querySelector(".exit-view");exit.hidden=!val;if(val){immersiveOrigin=document.activeElement;exit.focus();}else immersiveOrigin?.focus();fit();}
}
const setLocal=(key,v,focus)=>{if(state[key]===v)return;state[key]=v;redraw({keep:true,focus});persist();};
const keys="distance compare home-map home-list home-stop tab sort mode act spot station cost method-id receipt amount choose alternative month-stop target-nav market-volume key open topic cycle insight segment measure period owner-unit policy journal-group preview-event event open-ledger spend-period cost-key journal-month price-station city doc".split(" ");
document.addEventListener("click",e=>{
 const b=e.target.closest("button");if(!b||!keys.some(k=>b.hasAttribute("data-"+k)))return;const d=b.dataset,f=frame(),sel=a=>"["+a+"="+CSS.escape(b.getAttribute(a))+"]";
 if(d.distance)return openFrame({kind:"segment",origin:"travel"},{segment:d.distance,measure:"km"});
 if(d.compare){const pair=newPair(byId.get(d.compare));if(pair)openFrame(pair);return;}
 if(d.homeStop){
  if(state.homeStop===d.homeStop)return;
  state.homeStop=d.homeStop;redraw({keep:true});persist();
  requestAnimationFrame(()=>surface.querySelector(".geo-pin"+sel("data-home-stop"))?.focus({preventScroll:true}));return;
 }
 if(d.homeMap||d.homeList){
  const id=d.homeMap||d.homeList;
  return openFrame({kind:d.homeMap?"map":"stations",pinnedId:id},{spot:id,sort:"near"});
 }
 if(d.tab){
  if(d.tab==="history"&&b.matches(".scenario-note"))return openFrame({kind:"history"},{journalGroup:"fuel",journalMonth:null,recordId:null});
  return switchRoot(d.tab);
 }
 if(d.mode)return mode(d.mode);
 if(d.targetNav)return navTo(d.targetNav);
 if(d.open&&d.open!=="overview"&&b.closest("[data-deck],.topic-preview")){
  const selections={
   consumption:{segment:visits[0].day,measure:"km"},prices:{priceId:localReceipts()[0]?.id},
   spending:{period:"2026-11",costKey:"fuel"},business:{period:"2026-11"},ownership:{ownerUnit:"month"},
   peers:{measure:"km"},documents:{docId:"insurance"},receipts:{journalGroup:"fuel",journalMonth:null,recordId:null}
  };
  return openFrame(pageFrame(d.open),selections[state.topic]);
 }
 if(d.open)return goRoute(d.open);
 if(d.act)return actOn(d.act);
 if(d.cycle)return cycle(Number(d.cycle),sel("data-cycle"));
 if(d.topic)return setTopic(d.topic,sel("data-topic"));
 if(d.insight)return selectInsight(d.insight);
 if(d.city){f.q=d.city==="near"?"":d.city;redraw({focus:sel("data-city")});persist();return;}
 if(d.key!==undefined)return editSearchKey(d.key);
 if(d.openLedger){persist();state.journalGroup={fuel:"fuel",care:"service",other:"expense"}[d.openLedger]||"all";state.journalMonth=f.kind==="spending"?state.period:null;state.recordId=null;state.stack.push({kind:"history"});redraw({asPage:true});persist(true);return;}
 if(d.spendPeriod){persist();state.period=d.spendPeriod;state.stack.push({kind:"spending"});redraw({asPage:true});persist(true);return;}
 if(d.sort&&state.sort===d.sort)return;
 if(d.sort){state.sort=d.sort;state.spot=null;delete f.pinnedId;redraw({focus:sel("data-sort")});persist();return;}
 if(d.spot){const chosen=b.classList.contains("geo-pin");state.spot=d.spot;redraw({keep:true,focus:".stop-row"+sel("data-spot")});if(chosen)requestAnimationFrame(()=>surface.querySelector(".geo-pin"+sel("data-spot"))?.focus({preventScroll:true}));persist();return;}
 if(d.station)return openFrame({kind:"station",id:d.station});
 if(d.cost)return openFrame({kind:"estimate",id:d.cost});
 if(d.methodId)return openFrame({kind:"breakdown",id:d.methodId});
 if(d.receipt){if(f.kind==="receipt"&&f.day===d.receipt)return;return openFrame({kind:"receipt",day:d.receipt});}
 if(d.event)return openFrame({kind:"event",id:d.event});
 if(d.policy)return openFrame({kind:"policy",id:d.policy});
 if(d.amount&&f.kind==="pair"){f.amount=d.amount;redraw({keep:true,focus:sel("data-amount")});persist();return;}
 if(d.choose&&f.kind==="pair"){f.chosen=d.choose;redraw({keep:true,focus:"button.candidate"+sel("data-choose")});persist();return;}
 if(d.alternative){
  const p=state.stack.findLast(x=>x.kind==="pair");if(!p||p.firstId===d.alternative)return;
  if(!embedded&&f.fromPair&&entryDepth>0&&history.state?.study===storageKey){returnPair={first:p.firstId,id:d.alternative};history.back();return;}
  state.stack.pop();p.otherId=d.alternative;if(p.chosen!==p.firstId)p.chosen=null;
  redraw({asPage:true});persist();return;
 }
 const fields={"doc":"docId","measure":"measure","segment":"segment","period":"period","owner-unit":"ownerUnit","journal-group":"journalGroup","preview-event":"recordId","cost-key":"costKey","price-station":"priceId","month-stop":"monthId","market-volume":"marketVolume"};
 for(const [a,prop] of Object.entries(fields))if(b.hasAttribute("data-"+a))return setLocal(prop,b.getAttribute("data-"+a),sel("data-"+a));
 if(d.journalMonth)return setLocal("journalMonth",null,"");
});
surface.addEventListener("input",e=>{if(e.target.id==="query"){frame().q=e.target.value;$("results").innerHTML=poiResults(frame());persist();}});
let touchStart=null;
surface.addEventListener("touchstart",e=>{const t=e.touches[0];touchStart=e.target.closest("[data-deck]")?[t.clientX,t.clientY]:null;},{passive:true});
surface.addEventListener("touchend",e=>{if(!touchStart)return;const t=e.changedTouches[0],dx=t.clientX-touchStart[0],dy=t.clientY-touchStart[1];touchStart=null;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.6){if(e.cancelable)e.preventDefault();cycle(dx>0?1:-1);}},{passive:false});
document.addEventListener("keydown",e=>{
 const insight=e.target.closest?.("[role=tab][data-insight]");
 if(insight&&["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){
  e.preventDefault();const i=insightTabs.findIndex(([id])=>id===insight.dataset.insight),l=insightTabs.length;
  const n=e.key==="Home"?0:e.key==="End"?l-1:(i+(e.key==="ArrowLeft"?1:-1)+l)%l;
  selectInsight(insightTabs[n][0]);return;
 }
 if(e.key==="Escape"){if(!state.modal&&frame().kind==="search"&&frame().keyboard){e.preventDefault();return searchEdit(frame().q,false);}if(document.body.classList.contains("immersive")&&!state.modal)actOn("present");else back();return;}
 if(state.modal&&e.key==="Tab"){e.preventDefault();$("handoff").querySelector("button")?.focus();return;}
 if(e.target.closest?.("[data-deck]")&&["ArrowLeft","ArrowRight"].includes(e.key)){e.preventDefault();cycle(e.key==="ArrowLeft"?1:-1,".deck-main");return;}
 if(e.target.id==="query"&&e.key==="Enter"){e.preventDefault();actOn("done");}
});
function jump(raw,push=false,scenario){
 const k=raw||"home",night=state.night,previousMode=state.mode,previousSample=state.sample;
 Object.assign(state,structuredClone(defaults));state.night=night;
 const params = new URLSearchParams(location.search);
 const requested = scenario ?? (push ? previousSample : params.get("scenario"));
 const validScenario = [...$("sample").options].some(option => option.value === requested);
 if (validScenario) state.sample = requested;
 state.mode=["month","paid"].includes(k)||(!push&&params.get("park")==="1")?"park":push?previousMode:"drive";
 if (!validScenario || (push && !scenario)) {
  if (k === "market") state.sample = "change";
  if (k === "business") state.sample = "business";
 }
 if(k==="wide"){shape.value="wide";document.body.dataset.shape="wide";}
 if(k==="alternative"||k==="method"){
  const pair=newPair();
  if(pair)state.stack=[pair,{kind:k==="alternative"?"other":"breakdown"}];
  else if(k==="method")state.stack=[pageFrame("method")];
  else state.root="stations";
 }
 else if(k==="handoff"){state.root="stations";state.stack=[{kind:"station",id:"1661"}];state.modal="1661";}
 else if(k==="paid"){state.root="history";state.stack=[{kind:"receipt",day:visits[0].day}];}
 else{
  const f=pageFrame(k)||{kind:"drive"};
  if(isInsight(f.kind))state.lastInsight=f.kind;
  if(isInsight(f.kind)||["drive","stations","history","vehicle"].includes(f.kind))state.root=f.kind;
  else state.stack=[f];
 }
 redraw();persist(push);
}
function restore(e){
 const raw=e?.state||history.state;
 const h=raw?.study===storageKey?(recentViews.get(raw.entry)||raw):raw;
 currentEntry=h?.study===storageKey?h.entry||null:null;
 if(h?.study===storageKey&&!embedded&&h.value&&renderers[h.value.root]){
  Object.assign(state,structuredClone(defaults),h.value);entryDepth=h.depth;
  if(returnPair){const p=frame();if(p.kind==="pair"&&p.firstId===returnPair.first){p.otherId=returnPair.id;if(p.chosen!==p.firstId)p.chosen=null;}returnPair=null;persist();}
  const confirmed=pendingTopic;pendingTopic=null;
  if(confirmed&&frame().kind==="drive")state.topic=confirmed;
  redraw();if(!state.modal)applyView(h.view);if(confirmed)persist();return;
 }
 entryDepth=0;jump(location.hash.slice(1));
}
window.addEventListener("popstate",restore);
window.addEventListener("hashchange",()=>{if((location.hash.slice(1)||"home")!==atKey())restore();});
tour.addEventListener("change",()=>{persist();jump(tour.value,true);});
$("sample").addEventListener("change",e=>{
 const current=atKey();
 persist();
 jump(current,true,e.target.value);
});
const shapeKey=storageKey+"-shape";
if(!embedded){
 try{
  const saved=sessionStorage.getItem(shapeKey);
  if(["auto","tablet","wide"].includes(saved)){shape.value=saved;document.body.dataset.shape=saved;}
 }catch{/* File previews may have storage disabled. */}
}
shape.addEventListener("change",()=>{
 document.body.dataset.shape=shape.value;fit();
 if(!embedded){try{sessionStorage.setItem(shapeKey,shape.value);}catch{/* The selection still applies for this view. */}}
});
if("ResizeObserver" in window)new ResizeObserver(fit).observe(mount);else window.addEventListener("resize",fit);
document.querySelectorAll("[data-logo]").forEach(el=>el.src=assets.logo);restore();document.fonts.ready.then(fit);


})();
