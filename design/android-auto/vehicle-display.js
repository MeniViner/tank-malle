(()=>{
"use strict";
const assets=window.carStudy.assets;
document.body.insertAdjacentHTML("afterbegin",window.carStudy.artwork);
document.getElementById("system").outerHTML=window.carStudy.systemBar;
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
 ["2026-11-27","1661",34,7.18,44265],["2026-11-18","2554",32,7.24,43809],
 ["2026-11-10","1661",36,7.19,43380],["2026-11-04","950",34,7.11,42898],
 ["2026-10-28","1661",33,7.15,42442],["2026-10-21","1661",35,7.16,42000]
].map(([day,id,liters,price,odo])=>({day,id,liters,price,odo,total:Math.round(liters*price*100)/100,at:Date.parse(day+"T10:00:00Z")}));
const today=Date.parse("2026-12-03T10:00:00Z"),dayLength=86400000;
const daysAgo=r=>Math.round((today-r.at)/dayLength);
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
const kilometers=s=>s[desert()?7:6]/1000;
const distance=s=>!gps()?"":kilometers(s)<1?Math.round(kilometers(s)*1000)+" מ׳ בקו אווירי":safeNum(kilometers(s),1)+" ק״מ בקו אווירי";
const shortAddress=s=>conditions[s[0]]?.[0]||(s[8]?s[8]+", תל אביב":s[3]);
const localReceipts=()=>known()?receipts:[];
const atStation=s=>localReceipts().filter(v=>v.id===s[0]);
function areaPool(){
 if(!gps())return [...new Set(localReceipts().map(v=>v.id))].map(id=>byId.get(id));
 const ordered=desert()?[...stations].sort((a,b)=>a[7]-b[7]):stations;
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
 if(!known()||!gps())return {pump,discount,price,total:null};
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
const level = () => reserveLow() ? .20 : .40;
const spaceInTank = () => (1-level())*tank.capacity;
const distanceToReserve = () => Math.round(Math.max(0,level()-tank.reserve)*tank.capacity*economy/5)*5;
function newestReference(r){
  if(!known() || !r || r !== localReceipts()[0] || daysAgo(r)>7 || daysAgo(r)<0) return null;
  const reference=referenceFixture;
  if(r.id!==reference.id || r.day!==reference.day || reference.fuel!=="95" || reference.service!=="self" || reference.region!=="mainland") return null;
  const paid=r.total/r.liters, perLiter=reference.price-paid, saving=reference.price*r.liters-r.total;
  return perLiter>=.01 && saving>=1 ? {reference:reference.price,paid,perLiter,saving} : null;
}
function plannedPurchase(){return Math.min(typical,Math.round(spaceInTank()));}
function rankedNearby(liters=plannedPurchase()){
  return areaPool().map(station => ({station,quote:quote(station,liters)}))
    .filter(record => record.quote?.total!=null)
    .sort((a,b) => a.quote.total-b.quote.total || kilometers(a.station)-kilometers(b.station));
}
function newPair(){
  const primary=featured();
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
const ordinaryWords = new Set(norm("איפה איפהו מה מתי אני לי יש שלי את של זה זו זוּ כאן שם בה הכי יותר אפשר עכשיו בדרך קרוב קרובה קרובות קרובים אלי אליי אלינו לידי באזור בסביבה בקרבתי הקרובה הקרובות לרכב לקורולה קורולה מצא תמצא למצוא איפשהו הייתה היתה היה היו איזו איזה מהי המיקום דרך קודמת האחרונים תדלוקים ביקרתי שביקרתי רכב בנזין ליד אתמול בעבר כבר בבקשה הם הן ליד התחנה תחנה בתחנה תחנת תחנות התחנות תדלוק התדלוק לתדלוק לתדלק התדלקתי תדלקתי שתדלקתי תידלקתי מילאתי מתדלק מתדלקת בפעם פעם הפעם בפעם הפעם האחרונה האחרון אחרונה אחרון אחרונות בקבלה קבלה הקבלה קבלות הקבלות עם ליטר שילמתי שעלתה עלתה ליּ זול זולה זולות הזולה משתלם משתלמת המשתלמת כדאי תעלה עולה העלות הנחה ההנחה הנחות ההנחות אישית אישי האישית המקומית תוכל למצוא מחפש חפש חיפוש רשת עיר בעיר היישוב").split(" "));
function queryClues(query){
  return norm(query).split(" ").filter(word=>word && !ordinaryWords.has(word));
}
function matchesClues(text,clues){
  const words=norm(text).split(" ");
  return clues.every(clue=>{
    const forms=[clue];
    if(clue.length>=3 && /^[בלמוהש]/.test(clue))forms.push(clue.slice(1));
    return forms.some(form=>words.some(word=>word===form || (form.length>=3 && word.startsWith(form))));
  });
}
function voiceAnswer(query){
  const clean=norm(query),terms=queryClues(query),local=areaPool(),city=namedCity(query);
  const matches=station=>(!city||city.ids.includes(station[0])||receiptPlaces.get(station[0])===city.name)&&matchesClues(index.get(station[0])+" "+(receiptPlaces.get(station[0])||city?.name||""),terms);
  const places=()=>catalogAnswers(terms,city).slice(0,4);
  if(/הנח/.test(clean)){
    const stop=local.find(s=>personalDiscount(s)>0 && matches(s));
    if(stop)return {type:"offer",stop};
    return {type:"none",heading:known()?"אין הנחה מתאימה באזור החיפוש":"עדיין אין הנחות לרכב הזה",places:places()};
  }
  if(/משתלמ|משתלם|זול|כדאי|עלות/.test(clean)){
    const option=rankedNearby().find(x=>matches(x.station));
    if(option)return {type:"cost",stop:option.station,quote:option.quote};
    const heading=!gps()?"צריך מיקום כדי לחשב עלות נסיעה":!known()?"צריך צריכה שנמדדה לרכב כדי להשוות עצירות":"אין מחיר מתאים להשוואה באזור החיפוש";
    return {type:"none",heading,places:places()};
  }
  if(/ת(?:י)?דלקתי|מילאתי|שילמתי|קבל[הות]|אחרונ|תדלוק|ביקרתי/.test(clean)){
    const record=localReceipts().find(r=>matches(byId.get(r.id)));
    if(record)return {type:"visit",stop:byId.get(record.id),record};
    return {type:"none",heading:known()?"לא נמצאה קבלה שמתאימה לשאלה":"אין עדיין קבלות לרכב הזה",places:places()};
  }
  return {type:"places",heading:"תחנות שמתאימות לחיפוש",places:places()};
}
const cityStops = [
  {name:"ירושלים",ids:["1735","2058","2351","2439","2385","1720","2168"]},
  {name:"חיפה",ids:["2430","1990","2355","2230","2301","1892","1673"]},
  {name:"תל אביב",ids:["1661","2139","2065","950","2149","2293","2554"]},
  {name:"מצפה רמון",ids:["1893","2789","2851"]},
  {name:"אילת",ids:["2700","2817","2835","2127","1836","1916"]},
  {name:"באר שבע",ids:["1921","2066","2685","2994","2595","2233"]}
];
function namedCity(query){
  const words=norm(query).split(" ");
  return cityStops.find(city=>{
    const name=city.name.split(" ");
    return words.some((word,i)=>
      (word===name[0] || /^[בלמ]/.test(word) && word.slice(1)===name[0]) &&
      name.slice(1).every((next,j)=>words[i+j+1]===next));
  });
}
function catalogAnswers(words,city){
  const candidates=city?city.ids.map(id=>byId.get(id)).filter(Boolean):words.length?stations:areaPool();
  const filtered=candidates.filter(s=>matchesClues(index.get(s[0])+" "+(city?.name||""),words));
  if(gps())return filtered.sort((a,b)=>kilometers(a)-kilometers(b));
  return filtered.sort((a,b)=>a[1].localeCompare(b[1],"he"));
}

const plans=[["home","בדרך","מסך הבית","מה כדאי לעשות עכשיו?","בחירת סיכה מחברת בין המיקום, המחיר והיציאה לניווט.","טווח הרזרבה קובע את סדר הקריאה. בחירת התחנה נעשית ליד חלופות המחיר.","השאלה על העיר והקבלה שעונה עליה ניצבות זו מול זו."],["stations","תחנות","התחנות באזור","איזו תחנה מתאימה לי?","הרשימה והמפה חולקות בחירה אחת. הסינון שומר על הקשר גאוגרפי.","רשימת המועמדות ליד תחשיב חי של התחנה המסומנת.","בצד הרשימה מופיע הביקור האישי בתחנה שנבחרה."],["map","תחנות","בחירה במפה","איפה התחנה ביחס אליי?","המפה מקבלת את רוב הרוחב, והרשימה נשארת קריאה.","המרחק והמחיר של הסיכה הנבחרת מוצמדים לבחירה.","שם התחנה והביקור האחרון מלווים את המיקום שנבחר."],["search","תחנות","חיפוש תחנה או יישוב","איך מוצאים תחנה מסוימת?","בחניה, המקלדת והתוצאות מופיעות זו לצד זו. בנסיעה החיפוש מתחיל מבחירה מוכנה.","ההתאמות מופיעות לצד אמצעי החיפוש כדי לשמור על רצף הבחירה.","החיפוש מקשר בין שם המקום לתחנות שנמצאו בקטלוג."],["ask","חיפוש","שאלות בדרך","מה אני רוצה לברר?","אפשר לבחור שאלה ולראות לאיזו תחנה היא מתייחסת.","כל שאלה צמודה לסוג הנתון שייתן לה תשובה.","השאלה הנבחרת מקבלת עמוד משלה לצד מקור התשובה."],["voice-answer","חיפוש","תשובה על תדלוק","על איזה ביקור מסתמכת התשובה?","שם התחנה מוצמד למיקומה ולמרחק, והקבלה זמינה ליד התשובה.","הסכום ששולם הוא הקריאה הראשית, והתחנה והתאריך מאמתים אותה.","תשובה קצרה לצד הקבלה המסוימת שממנה הגיעה."],["details","תחנה","פרטי תחנה","כדאי לעצור כאן?","הכתובת, המפה והניווט מתייחסים לאותה תחנה.","מחיר נטו, כמות ועלות הגעה מופיעים באותו תחשיב.","הביקור האחרון נותן הקשר למחיר של היום."],["access","תחנה","כניסה לתחנה","מאיזה רחוב נכנסים?","הנחיית הכניסה נמצאת עם כתובת היעד.","הגישה לתחנה צמודה לפעולת הניווט.","כתובת המרשם והכניסה בפועל מקבלות שורות נפרדות."],["estimate","עלות","עלות העצירה","מה כלול במחיר שאשלם?","האומדן מחובר למרחק שהוליד את רכיב הנסיעה.","מחיר לליטר, ליטרים ודרך מסתכמים לסכום אחד.","הפירוט נקרא כמו חשבון, עם סיכום לידו."],["versus","עלות","השוואת עצירות","איזו עצירה משתלמת לכמות שבחרתי?","שתי התחנות ממוקמות יחד והבחירה לניווט גלויה.","שתי עמודות מספריות משתמשות באותן שורות מדידה.","המסקנה כתובה קודם, ואחריה המספרים שתומכים בה."],["alternative","עלות","החלפת חלופה","מול איזו תחנה להשוות?","המפה מסמנת את התחנה הקבועה ואת החלופה המוצעת.","עלות החלופה מוצגת מול אותה כמות בתחנה הקבועה.","התחנה שמחליפים נשארת מזוהה עד לאישור הבחירה."],["method","עלות","אופן החישוב","מאיפה הגיע ההפרש?","המרחק בקו אווירי מוצג ליד רכיב הנסיעה שמחושב ממנו.","הנוסחה משתמשת בכמות ובמחירים מההשוואה הפתוחה.","דוגמה מספרית מחברת בין הסבר החישוב לתוצאה."],["tank","הרכב","המכל והרזרבה","מתי כדאי לחשוב על עצירה?","האומדן והתחנה הקרובה חולקים מסך אחד.","המפלס, סף הרזרבה והטווח מוצגים על אותו מכשיר.","הערכה קצרה נשענת על דפוס התדלוק של הרכב."],["history","קבלות","יומן התדלוקים","איך מוצאים קבלה קודמת?","בחירה ביומן מציגה את מקום התדלוק מיד.","הכמות, המחיר והסכום משתנים עם השורה שנבחרה.","ציר התאריכים והקבלה שנבחרה נקראים ככפולה אחת."],["receipt","קבלות","קבלת תדלוק","כמה שילמתי ובאיזו תחנה?","הקבלה והמקום שבו שולמה נשארים יחד.","הסכום ששולם הוא הנתון הראשי, ליד הכמות ומחיר היחידה.","הפרטים מסודרים כקבלה אחת מול הסבר מחיר הייחוס."],["prices","קבלות","מחירים ששילמתי · חניה","איך המחיר כאן השתנה בין ביקורים?","היסטוריית המחירים מחליפה את המפה כשמשווים קבלות.","הציר והתאריכים מאפשרים להשוות את מחירי היחידה.","הקבלה שנבחרה נקראת מול רישומים קודמים מאותה התחנה."],["month","קבלות","סיכום נובמבר · חניה","על אילו תחנות יצא הכסף החודש?","פירוט לפי תחנה מחבר בין הסכום לרישומים המרכיבים אותו.","ההוצאה הכוללת מפורקת לפי תחנות על קנה מידה משותף.","סיכום החודש עומד מול הקבלות של התחנה שבוחרים."],["market","הדרך","שינוי במחיר","כמה ישנה עדכון המחיר בתדלוק שלי?","משמעות העדכון מוצמדת לאפשרות לבחור תחנה.","השינוי לליטר מוכפל בכמות הרגילה, מול תוצאת החישוב.","מועד השינוי וההשפעה על התדלוק נקראים יחד."],["template","הרכב","הדמיית תבנית רכב","מה נשאר במסך תחנה מצומצם?","רשימת פרטי המקום והיעד נשענים על אותה בחירה.","עלויות אישיות מופיעות רק כשיש די נתונים לחישוב.","שם המקום, הכתובת והפעולה מובילים את הקריאה."],["handoff","הדרך","מסירת יעד לניווט","לאן בדיוק נשלח היעד?","המיקום והכתובת מאשרים שהסיכה הנכונה נבחרה.","השם והכתובת מאשרים את הבחירה לפני חזרה למסך.","פרטי המקום מוצגים כיעד אחד ברור."]];
const family=document.body.dataset.family;
const profile={
 atlas:{name:"על המפה",home:"מפה",icon:"map"},
 cluster:{name:"לוח המחוונים",home:"לוח הרכב",icon:"dash"},
 journal:{name:"שאלה בדרך",home:"בדרך",icon:"mic"}
}[family];
const majorQuestion="איפה תדלקתי בפעם האחרונה בירושלים?";
const region=()=>!gps()?"ללא מיקום":desert()?"אזור מצפה רמון":"צפון תל אביב";
const nearText=s=>!gps()?"ללא מיקום":kilometers(s)<1?unit(Math.round(kilometers(s)*1000),"מ׳"):unit(kilometers(s),"ק״מ",1);
const sample=new URLSearchParams(location.search);
const numLit=n=>unit(n,"ל׳");
const money=n=>cash(n,2);
const iconBtn=(attr,label,i)=>`<button class="icon-button" ${attr} aria-label="${esc(label)}" title="${esc(label)}">${ic(i)}</button>`;
const cmd=(attr,text,icon="",style="secondary")=>`<button class="control ${style}" ${attr}>${icon?ic(icon):""}<span>${esc(text)}</span></button>`;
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
function navBar(){
 const f=frame(),deep=state.stack.length>0,group={map:"stations",search:"stations",station:"stations",estimate:"stations",pair:"stations",other:"stations",breakdown:"stations",receipt:"history",month:"history"}[f.kind]||state.root;
 const buttons=[["drive",profile.home,profile.icon],["stations","תחנות","pin"],["tank","המכל","fuel"],["history","קבלות","receipt"]];
 const mark=`<button class="brand-home" data-tab="drive" aria-label="טנק מלא, מסך הבית"><img src="${assets.logo}" alt=""><span>טנק מלא</span></button>`;
 const nav=`<nav class="nav-tabs" aria-label="מסכי הרכב">${buttons.map(([k,n,i])=>`<button data-tab="${k}" ${group===k?'aria-current="page"':""}>${ic(i)}<span>${n}</span></button>`).join("")}</nav>`;
 const lead=deep?cmd('data-act="back" aria-label="חזרה למסך הקודם"',"חזרה","back","back-control"):mark;
 const speak=cmd('data-act="ask"',"שאלות","mic","nav-voice");
 $("top").innerHTML=family==="cluster"?lead+nav+speak:lead+nav+`<div class="nav-context">${speak}</div>`;

}
function scenarioNote(){
 const table={
 low:["fuel","המכל מתחת לסף הרזרבה",'data-tab="tank"'],
 change:["time","מחצות צפויה עלייה של 12 אג׳ לליטר בדוגמה",'data-act="change"'],
 desert:["here","החיפוש הורחב ל־25 ק״מ",'data-act="browse"'],
 nohistory:["receipt","עדיין אין קבלות לרכב הזה",'data-act="search"'],
 offline:["gps-off","המיקום אינו זמין. אפשר לבחור תחנה מהקבלות",'data-tab="history"'],
 unknown:["tag","אין מחיר עדכני. המחיר בקבלה מוצג עם תאריך",'data-tab="history"']
 };
 const n=table[state.sample];return n?`<button class="scenario-note" ${n[2]}>${ic(n[0])}<span>${n[1]}</span>${ic("chev")}</button>`:"";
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
  const q=quote(s),r=atStation(s)[0],value=byCost&&q?.total!=null?money(q.total):q?money(q.price):r?money(r.price):"";
  const priceTag=byCost&&q?.total!=null?"אומדן לעצירה":q?"לליטר בדוגמה":r?"בקבלה · "+dateLabel(r.day):"";
  const line=gps()?meta(distance(s),s[8]||""):shortAddress(s);
  return `<button class="stop-row" data-${field}="${s[0]}" ${field!=="station"?`aria-pressed="${picked?.[0]===s[0]}"`:""}><span class="stop-no">${i+1}</span><span class="row-name"><b>${esc(s[1])}</b><small>${esc(line)}</small></span>${prices&&value?`<span class="row-value"><b>${value}</b><small>${esc(priceTag)}</small></span>`:""}${field==="station"?ic("chev"):""}</button>`;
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
 return `<div class="geo" data-map="${m.id}" data-ids="${list.map(s=>s[0]).join(",")}" data-selected="${active[0]}" data-field="${field}" data-numbers="${numbers?.join(',')||''}" data-interactive="${interactive}"><svg class="geo-vector" aria-hidden="true" preserveAspectRatio="none"><use href="#${m.symbol||'tiles-'+m.id}" width="${m.w}" height="${m.h}"/></svg><div class="geo-overlay"></div><span class="compass" title="צפון"><b>צ</b>▴</span>${caption?`<div class="map-caption">${ic("pin")}${esc(labelText)}</div>`:""}<span class="map-scale"></span><small class="credit" dir="ltr">© OpenStreetMap contributors · OpenFreeMap</small></div>`;
}
function drawMap(el){
 const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;
 const m=el.dataset.map==="north"?oldMap:mapsByKey.get(el.dataset.map);
 const list=el.dataset.ids.split(",").map(id=>byId.get(id)),points=list.map(s=>mapXY(s,m));
 const user=[null,null,null,null,32.091,34.7778],showUser=gps()&&!desert()&&covered(m,[user]);
 const origin=showUser?mapXY(user,m):null,all=origin&&list.length>1?points.concat([origin]):points;
 const xs=all.map(p=>p[0]),ys=all.map(p=>p[1]),aspect=w/h;
 const spanX=Math.max(...xs)-Math.min(...xs),spanY=Math.max(...ys)-Math.min(...ys);
 const minWidth=m.id==="il"?Math.min(m.w,25000/m.mpp):m.id==="north"?(list.length===1?300:430):(list.length===1?1700:2200)/m.mpp;
 let vw=Math.max(minWidth,spanX/Math.max(.45,1-90/w),(spanY+18)/Math.max(.43,1-113/h)*aspect),vh=vw/aspect;
 const reduce=Math.min(1,m.w/vw,m.h/vh);vw*=reduce;vh*=reduce;
 const x0=Math.max(0,Math.min(m.w-vw,(Math.min(...xs)+Math.max(...xs)-vw)/2));
 const y0=Math.max(0,Math.min(m.h-vh,(Math.min(...ys)+Math.max(...ys)-vh)/2-10*vh/h));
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
  return `<${tag} class="geo-pin ${a?"chosen":""} ${cls}" style="${where(point)}" ${choose?`data-${field}="${s[0]}" aria-label="בחירה במפה, ${esc(s[1])}" aria-pressed="${a}"`:'aria-hidden="true"'}><span>${numbers[i]||i+1}</span>${a?`<b class="pin-label">${esc(s[1])}</b>`:""}</${tag}>`;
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
function gaugeDial(){
 if(!known())return empty("אין אומדן מכל","עדיין אין נתוני צריכה.");
 const pct=Math.round(level()*100),r=68,point=(a,rad=r)=>[90+Math.cos(a)*rad,88+Math.sin(a)*rad];
 const start=Math.PI*.78,sweep=Math.PI*1.44,seg=Array.from({length:32},(_,i)=>{const a=start+i*sweep/32,p=point(a+.013),q=point(a+sweep/32-.013);return `<path class="${i<Math.round(pct/100*32)?"on":"off"}" d="M${p.join(" ")} A${r} ${r} 0 0 1 ${q.join(" ")}"/>`}).join("");
 const a=start+tank.reserve*sweep,b=point(a,56),c=point(a,75);
 return `<svg class="dial" viewBox="0 0 180 160" role="img" aria-label="${pct}% דלק משוער"><g>${seg}</g><path class="threshold" d="M${b.join(" ")} L${c.join(" ")}"/><text class="percent" x="90" y="90">${pct}%</text><text class="dial-unit" x="90" y="112">אומדן מכל</text></svg>`;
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
 const tools=actions(home&&newPair()?act("pair","השוואת עצירות","layers","onmap"):"",act(home?"map":"search",home?"הרחבת המפה":"חיפוש ביישוב",home?"expand":"search","onmap"));
 const stage=`<div class="map-area">${geo(pool,s,{interactive:true})}${!home&&family==="cluster"&&s?`<div class="map-readout">${label("מרחק בקו אווירי","route")}<strong>${nearText(s)}</strong></div>`:""}<div class="map-tools">${tools}</div></div>`;
 return sheet("",split(side,stage,"map-spread"),"edge map-view"+(home?' map-home':''));
}
function clusterHome(){
 const stops=pickedStops().slice(0,2),s=selected(stops,state.spot),rr=localReceipts()[0];
 const hero=!known()?`<div class="first-tank">${label("אומדן טווח","fuel")}<h2>כמה אפשר לנסוע?</h2><p>כדי לחשב טווח לקורולה, צריך שני תדלוקים מלאים עם קריאת מד אוץ.</p>${act("browse","לתחנות באזור","pin","text-control")}</div>`:`<div class="instrument-hero"><div class="distance-read">${label(reserveLow()?"אומדן דלק שנותר":"טווח עד הרזרבה","route")}<strong>${known()?(reserveLow()?unit(tank.capacity*level(),"ל׳"):unit(distanceToReserve(),"ק״מ")):"—"}</strong><p>${!known()?"הטווח יופיע כשתימדד צריכה":reserveLow()?"מתחת לסף של 25%":"לפי הצריכה שנמדדה בקורולה"}</p></div><button class="dial-open" data-tab="tank" aria-label="פתיחת נתוני המכל">${gaugeDial()}${known()?`<small class="reserve-key">סף רזרבה 25%</small>`:""}</button></div>`;
 const measured=known()?`<div class="instrument-specs">${readout("מקום למילוי",numLit(Math.round(spaceInTank())))}${readout("צריכה שנמדדה",unit(economy,"ק״מ/ל׳",1))}</div>`:"";
 const car=layer("instrument-zone",heading("מצב הדלק","קורולה · בנזין 95")+hero+measured+(rr?`<button class="last-fill" data-receipt="${rr.day}">${ic("receipt")}<span><b>התדלוק האחרון</b><small>${esc(byId.get(rr.id)[1])} · ${dateLabel(rr.day)}</small></span><strong>${numLit(rr.liters)}</strong>${ic("chev")}</button>`:""));
 const st=layer("panel dispatch-zone",sectionTitle("בחירת עצירה",region())+`<div class="dispatch-options">${stops.map((t,i)=>{const q=quote(t),base=quote(stops[0]),extra=gps()&&i?kilometers(t)-kilometers(stops[0]):0,saving=i&&q?.total!=null&&base?.total!=null?base.total-q.total:0;
   const evidence=i&&extra>0&&saving>.005?`עוד ${safeNum(extra,1)} ק״מ לכיוון · חיסכון של ${safeNum(saving,2)} ₪`:q?.discount?`${numAg(q.discount)} הנחה לליטר`:atStation(t)[0]?"תדלוק אחרון כאן ב־"+dateLabel(atStation(t)[0].day):"";
   return `<button class="dispatch" data-spot="${t[0]}" aria-pressed="${s[0]===t[0]}"><div class="dispatch-caption">${ic(i?"tag":"here")}${i?(q?.total!=null?"חלופת מחיר":"תחנה נוספת"):(gps()?"הקרובה מבין המוצגות":"מהתדלוקים שלי")}</div><div class="dispatch-line">${brand(t)}<strong>${esc(t[1])}</strong></div><div class="dispatch-price"><span>${nearText(t)}</span><b>${q?.total!=null?money(q.total):q?money(q.price)+" / ל׳":"מחיר חסר"}</b></div>${evidence?`<small class="dispatch-evidence">${esc(evidence)}</small>`:""}</button>`}).join("")}</div>`+source(known()&&gps()&&rankedNearby().length?"אומדן לעצירה של "+plannedPurchase()+" ל׳, כולל נסיעה הלוך ושוב.":"הכתובת זמינה בפרטי התחנה.")+actions(go(s,"ניווט ל"+s[1]),newPair()?act("pair","השוואה","layers"):act("browse","כל התחנות","list")));
 return sheet("",split(car,st,"instrument-layout")+scenarioNote(),"home-cluster");
}
function journalHome(){
 const city=state.town||"ירושלים",r=localReceipts().find(r=>receiptPlaces.get(r.id)===city),s=featured();
 const emptyHist=!known(),local=desert()||reserveLow()||emptyHist;
 const q=reserveLow()?"איפה כדאי לתדלק עכשיו?":desert()?"חפש תחנות במצפה רמון":emptyHist?"חפש תחנות בתל אביב":"איפה תדלקתי בפעם האחרונה ב"+city+"?";
 const relevant=local?voiceAnswer(q):null,choice=relevant?.stop||relevant?.places?.[0]||s;
 const townBar=!local?`<div class="towns" role="group" aria-label="עיר שבה תדלקתי">${["ירושלים","חיפה","תל אביב"].map(t=>cmd(`data-town="${t}" aria-pressed="${city===t}"`,t,"","town")).join("")}</div>`:"";
 const main=layer("editorial-lead",label(local?"חיפוש בדרך":"מהיומן של הקורולה",local?"pin":"past")+`<h1 class="question-title" tabindex="-1">${esc(q)}</h1>`+townBar+actions(cmd(`data-utterance="${esc(q)}"`,local?"הצגת תחנה":"לתשובה מהיומן","mic","primary")));
 const proof=r&&!local?receiptSlip(r,{compact:true}):layer("local-proof",label("תחנה מהקטלוג","pin")+heading(choice[1],shortAddress(choice))+row("מרחק בקו אווירי",nearText(choice))+detail(choice));
 const foot=`<div class="related-questions">${sectionTitle("עוד שאלות בדרך")}${cmd('data-utterance="איפה יש לי הנחה?"',"איפה יש לי הנחה?","tag","question-tile")}${cmd('data-utterance="איפה הכי משתלם לתדלק?"',"איזו עצירה משתלמת יותר?","layers","question-tile")}${act("ask","כל השאלות","mic","text-control")}</div>`;
 return sheet("",split(main,layer("journal-proof",proof),"journal-spread")+foot+scenarioNote(),"home-journal");
}
function stationDirectory(){
 const pool=orderedStops().slice(0,18),s=selected(pool,state.spot);
 const labelText=state.sort==="usual"?"לפי התדלוקים שלך":state.sort==="cost"?(pool.some(s=>quote(s)?.total!=null)?"כולל נסיעה · "+plannedPurchase()+" ל׳":"אין אומדן מלא לעלות העצירה"):desert()?"טווח מורחב · עד 25 ק״מ":gps()?"בטווח 10 ק״מ":"מתוך הקבלות שלך";
 const list=layer("station-index",sortBar()+`<div class="list-label">${esc(labelText)}</div><div class="scroll stop-list" data-scroll="directory">${pool.length?stopRows(pool,s,{byCost:state.sort==="cost"}):empty("עוד אין תחנות מוכרות באזור","אפשר לבחור מכל התחנות בסביבה.",act("browse","תחנות קרובות","pin"))}</div>`);
 if(!s)return sheet(heading("תחנות באזור",region(),act("search","חיפוש בקטלוג","search")),list);
 const q=quote(s),r=atStation(s)[0];
 let context;
 if(family==="atlas"){
  const plotted=[s,...pool.filter(t=>t!==s).slice(0,2)];
  context=`<div class="directory-map">${geo(plotted,s,{interactive:true,numbers:plotted.map(t=>pool.indexOf(t)+1)})}<div class="map-tools">${act("map","למפה המלאה","map","onmap")}</div></div>`+pickedPanel(s);
 }else if(family==="cluster"){
  context=sectionTitle(s[1],"לתחנה המסומנת")+`<div class="primary-number">${label(q?.total!=null?"אומדן לעצירה":"מחיר בדוגמה","tag")}<strong>${q?.total!=null?money(q.total):q?money(q.price):"מחיר חסר"}</strong></div>`+row("מרחק בקו אווירי",nearText(s))+row("מחיר לליטר",q?money(q.price):"מחיר חסר")+actions(go(s,"ניווט"),detail(s));
 }else{
  context=label(r?"מהקבלות שלי":"התחנה שנבחרה",r?"receipt":"pin")+heading(s[1],shortAddress(s))+(r?`<div class="journal-excerpt"><h3>בתדלוק ב־${dateLabel(r.day)}</h3>${row("שילמתי לליטר",money(r.price))}${row("תדלקתי",numLit(r.liters))}${receiptButton(r,"לקבלה","text-control")}</div>`:noteLine("past","עוד אין קבלה מהתחנה הזו."))+actions(go(s,"ניווט"),detail(s));
 }
 return sheet(heading("תחנות באזור",region(),act("search","חיפוש תחנה או יישוב","search","search-line")),split(list,layer("index-context "+family+"-context",context),"index-spread"),"directory-page");
}
function placeIdentity(s){
 return `<div class="place-identity">${brand(s)}<div><h1 tabindex="-1">${esc(s[1])}</h1><p>${esc(shortAddress(s))}</p></div></div>`;
}
function stationDetail(s,host=false){
 const q=quote(s),v=atStation(s),r=v[0],entry=conditions[s[0]]?.[1],a=actions(go(s),!host&&q?.total!=null?cmd(`data-cost="${s[0]}"`,"חישוב העלות","layers"):host?act("browse","תחנות נוספות","list"):"");
 const entrance=entry?`<div class="entrance">${ic("in")}<div><small>כניסה לתחנה</small><strong>${esc(entry)}</strong></div></div>`:"";
 const head=placeIdentity(s);
 const values=row("מרחק בקו אווירי",nearText(s),"","route")+row("מחיר לליטר",q?money(q.price):"אין מחיר עדכני",q?.discount?"אחרי הנחה אישית של "+numAg(q.discount):q?"מחיר הדגמה":"","tag");
 const history=r?`<button class="linked-fact" data-receipt="${r.day}">${ic("receipt")}<span><b>התדלוק האחרון כאן</b><small>${dateLabel(r.day)} · ${numLit(r.liters)}</small></span><strong>${money(r.price)} / ל׳</strong>${ic("chev")}</button>`:noteLine("receipt","טרם נשמרה קבלה מהתחנה הזו.");
 if(host||family==="atlas"){
  const copy=layer("place-sheet", (host?label("הדמיית תבנית רכב","panel"):label("התחנה שבחרת","pin"))+head+entrance+`<div class="data-lines">${values}${host?"":history}</div>`+(!host&&r&&q?priceChangeNote(r,q):"")+a);
  return sheet("",split(copy,geo([s],s),host?"host-layout":"place-layout"),host?"host-page":"place-page");
 }
 if(family==="cluster"){
  const dash=layer("station-instrument",label("עלות משוערת לעצירה","layers")+`<div class="readout-lead">${q?.total!=null?money(q.total):"—"}</div>`+source(q?.total!=null?"תדלוק של "+plannedPurchase()+" ל׳ ונסיעה הלוך ושוב.":"נדרשים מחיר, מיקום וצריכת דלק.")+values);
  return sheet(head,split(dash,layer("place-brief",sectionTitle("הגעה לתחנה")+row("כתובת",esc(shortAddress(s)))+entrance+history+a),"station-cluster"),"place-page");
 }
 const last=r?receiptSlip(r,{compact:true}):layer("local-proof",label("רשת התחנה","station")+heading(s[2],shortAddress(s))+source("מתוך קטלוג התחנות."));
 return sheet("",split(layer("editorial-place",label("תחנה בדרך","pin")+head+entrance+values+a),layer("journal-proof",last),"journal-spread"),"place-page");
}
function filterCatalog(q){
 const terms=norm(q).split(" ").filter(Boolean);
 const pool=terms.length?stations.filter(s=>terms.every(t=>index.get(s[0]).includes(t))):areaPool();
 return (desert()&&terms.length?pool.sort((a,b)=>a[7]-b[7]):!gps()&&terms.length?pool.sort((a,b)=>a[1].localeCompare(b[1],"he")):pool).slice(0,10);
}
function resultRows(f){
 const items=filterCatalog(f.q);
 return `<div class="list-label">${f.q?"תוצאות החיפוש":"הצעות באזור"}</div>`+(items.length?stopRows(items,null,{field:"station",prices:false}):empty("לא נמצאו התאמות","כדאי לנסות שם תחנה, רשת או יישוב אחר."));
}
function keyboard(){
 return `<div class="keyboard" aria-label="מקלדת עברית בחניה" dir="rtl">${["קראטוןםפ","שדגכעיחלךף","זסבהנמצתץ"].map(r=>`<div>${[...r].map(ch=>`<button data-key="${ch}">${ch}</button>`).join("")}</div>`).join("")}<div>${iconBtn('data-act="delete"',"מחיקת תו","keydel")}${cmd('data-key=" "',"רווח","","space")}${act("done","סיום","check")}</div></div>`;
}
function searchScreen(f){
 const park=state.mode==="park",input=park?`<label class="field">${ic("search")}<input id="query" type="search" maxlength="100" autocomplete="off" aria-label="חיפוש לפי תחנה או יישוב" placeholder="תחנה, רשת או יישוב" value="${esc(f.q)}">${iconBtn('data-act="clear"',"ניקוי החיפוש","close")}</label>`:"";
 const prompts=`<div class="query-examples">${["חפש את פז ירמיהו","חפש תחנות בירושלים","חפש תחנות במצפה רמון"].map(q=>cmd(`data-utterance="${q}"`,q,"mic","phrase")).join("")}</div>`;
 const searchBody=layer("search-entry",label(park?"הקלדה בחניה":"חיפוש קולי בנסיעה",park?"keyboard":"mic")+ (park?input+(f.keyboard?keyboard():act("keyboard","פתיחת מקלדת","keyboard","text-control")):heading("איזו תחנה לחפש?","בחר משפט להדמיית החיפוש.")+prompts)+act("ask","שאלה על התדלוקים שלי","past","text-control"));
 return sheet(park?heading("חיפוש בקטלוג","לפי תחנה, רשת או יישוב"):"",split(searchBody,layer("search-results scroll",`<div id="results">${resultRows(f)}</div>`),"search-layout"),"search-page");
}


function priceChangeNote(r,q){
 const ag=Math.round((r.price-q.price)*100);
 if(!ag)return noteLine("tag","מחיר ההדגמה זהה למחיר ששילמת בביקור האחרון כאן.");
 return noteLine("tag","היום בדוגמה, ליטר עולה "+Math.abs(ag)+" אג׳ "+(ag>0?"פחות":"יותר")+" מבקבלה מ־"+dateLabel(r.day)+".");
}

function quantityBar(f){
 const opts=[["topup",10,"השלמה"],["fill",Math.round(spaceInTank()),"עד מלא"],["usual",typical,"רגיל"]];
 return `<div class="quantity-bar" aria-label="כמות הדלק להשוואה" role="group">${opts.map(([k,n,t])=>`<button data-amount="${k}" aria-pressed="${f.amount===k}"><b>${numLit(n)}</b><small>${t}</small></button>`).join("")}</div>`;
}
function candidateHeader(record,v){
 const s=record.station,chosen=s[0]===v.selected[0];
 return `<button class="candidate" data-choose="${s[0]}" aria-pressed="${chosen}" aria-label="בחירת ${esc(s[1])} לניווט"><span class="choose-mark">${chosen?ic("check"):""}</span><span><strong>${esc(s[1])}</strong><small>${nearText(s)} בקו אווירי</small></span></button>`;
}
function costMatrix(v){
 const records=[v.first,v.other],pairRow=(name,key,last=false)=>`<tr class="${last?"sum-row":""}"><th scope="row">${name}</th>${records.map(x=>`<td>${money(x.quote[key])}</td>`).join("")}</tr>`;
 return `<table class="matrix"><caption class="sr">השוואה ל־${v.liters} ליטרים</caption><thead><tr><th scope="col">יעד לניווט</th>${records.map(r=>`<th scope="col">${candidateHeader(r,v)}</th>`).join("")}</tr></thead><tbody>${pairRow("מחיר לליטר","price")}${pairRow("תדלוק "+v.liters+" ל׳","fill")}${pairRow("נסיעה הלוך ושוב","detour")}${pairRow("סה״כ לעצירה","total",true)}</tbody></table>`;
}
function comparison(f){
 const v=pairValues(f),gap=money(Math.abs(v.gap)),low=v.winner?.station;
 const title=low?esc(low[1])+' זולה ב־'+gap:"העלות כמעט זהה";
 const why=tippingPoint(v.first,v.other);
 const picked=v.selected,quantity=quantityBar(f),how=act("pair-method","אופן החישוב","info","text-control"),swap=act("other-stations","החלפת תחנה","refresh","text-control");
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
  const col=r=>{const q=r.quote;return `<section class="cost-channel ${picked[0]===r.station[0]?"is-picked":""}">${candidateHeader(r,v)}<div class="channel-total">${label("עלות משוערת")}<strong>${money(q.total)}</strong></div><div class="channel-details">${row("תדלוק "+v.liters+" ל׳",money(q.fill))}${row("נסיעה הלוך ושוב",money(q.detour))}${row("מחיר לליטר",money(q.price))}</div></section>`;};
  return sheet(head,`<div class="cost-channels">${col(v.first)}${col(v.other)}</div><div class="cluster-verdict">${result}${swap}</div>${hint}${route}`,"compare-page cluster-duel");
 }
 const [closer,further]=[v.first,v.other].sort((a,b)=>kilometers(a.station)-kilometers(b.station)),km=2*(kilometers(further.station)-kilometers(closer.station));
 const story=layer("editorial-lead",result+noteLine("route","הנסיעה ל"+further.station[1]+" ארוכה בכ־"+safeNum(km,1)+" ק״מ הלוך ושוב לפי הקו האווירי.")+hint+route);
 return sheet(head,split(story,layer("ledger-panel",costMatrix(v)+swap),"journal-compare"),"compare-page");
}
function alternative(){
 const f=state.stack.findLast(x=>x.kind==="pair")||newPair(),v=pairValues(f),base=v.first;
 const opts=rankedNearby(v.liters).filter(x=>x.station[0]!==base.station[0]);
 const list=layer("choice-list",sectionTitle("אפשר להשוות מול",v.liters+" ל׳")+`<div class="scroll" data-scroll="alternatives">${opts.map(({station:s,quote:q})=>`<button class="alternative-row" data-alternative="${s[0]}">${brand(s)}<span class="row-name"><b>${esc(s[1])}</b><small>${nearText(s)} · ${money(q.price)} לליטר</small></span><span class="row-value"><b>${money(q.total)}</b><small>${s[0]===f.otherId?"החלופה הנוכחית":"אומדן לעצירה"}</small></span>${ic("chev")}</button>`).join("")}</div>`);
 const fixed=layer("fixed-stop",label("התחנה שנשארת בהשוואה","pin")+placeIdentitySmall(base.station)+readout("אומדן לעצירה",money(base.quote.total))+ (family==="atlas"?geo([base.station],base.station,{caption:false}):row("מחיר לליטר",money(base.quote.price))+row("נסיעה הלוך ושוב",money(base.quote.detour))));
 return sheet(heading("החלפת תחנה להשוואה","בחירה בתחנה מחזירה להשוואה עם אותה כמות דלק."),split(list,fixed,"alternate-layout"),"alternate-page");
}
function placeIdentitySmall(s){return `<div class="place-small">${brand(s)}<div><h2>${esc(s[1])}</h2><p>${esc(shortAddress(s))}</p></div></div>`;}
function costSummary(q,liters){
 return `<div class="arithmetic">${row("מחיר לליטר",money(q.price),q.discount?"כולל הנחה של "+numAg(q.discount):"מחיר הדגמה לבנזין 95")}${row("כמות לתדלוק",numLit(liters))}${row("עלות הדלק",money(q.fill))}${row("נסיעה משוערת",money(q.detour),"הלוך ושוב לפי המרחק בקו אווירי")}<div class="total-line"><span>סה״כ לעצירה</span><b>${money(q.total)}</b></div></div>`;
}
function costPage(s,method=false){
 const pair=state.stack.findLast(x=>x.kind==="pair"),v=pair?pairValues(pair):null;
 if(method&&v)s=v.selected;
 const liters=method&&v?v.liters:plannedPurchase(),q=quote(s,liters);
 if(q?.total==null)return sheet(heading(method?"אופן החישוב":"עלות העצירה",s[1]),empty("אין אומדן מלא לעצירה הזו","נדרשים מחיר לתחנה, מיקום וצריכה שנמדדה.",detail(s)));
 const rkm=kilometers(s)*2;
 const facts=sectionTitle(method?"הנתונים לחישוב":"פירוט האומדן")+costSummary(q,liters);
 const formula=`<div class="formula"><span>אומדן הנסיעה</span><strong dir="ltr">${safeNum(rkm,2)} ÷ ${safeNum(economy,1)} × ${safeNum(q.price,2)} ≈ ${safeNum(q.detour,2)} ₪</strong><small>מרחק הלוך ושוב בק״מ, חלקי ק״מ לליטר, כפול המחיר לליטר.</small></div>`;
 const context=method?formula+noteLine("info","האומדן מבוסס על כפל המרחק בקו אווירי. מסלול הכביש והתנועה יכולים לשנות את העלות."):readout("אומדן לתדלוק ולדרך",money(q.total),liters+" ל׳ · "+s[1]);
 const primary=method?act("back",v?"חזרה להשוואה":"חזרה לאומדן","back","primary"):go(s);
 const footer=actions(primary,method?"":cmd(`data-method-id="${s[0]}"`,"אופן החישוב","info"));
 const explanatory=layer(family==="journal"?"editorial-cost":"cost-focus",label(method?"לפי התחנה שנבחרה":"התחנה שבחרת",method?"info":"pin")+placeIdentitySmall(s)+context+(family==="atlas"?geo([s],s,{caption:false}):"")+footer);
 return sheet(heading(method?"איך חושבה העלות?":"עלות העצירה",method?"לפי אותה כמות ובאותה תחנה":"בנזין 95 · מחירי הדגמה"),split(family==="cluster"?explanatory:layer("cost-ledger",facts),family==="cluster"?layer("cost-ledger",facts):explanatory,"cost-layout"),"cost-page");
}
function marketPage(){
 const d=announcedChange,typ=known()?typical:10,mode=state.marketVolume||"usual";
 const liters=mode==="topup"?10:mode==="full"&&known()?Math.round(spaceInTank()):typ,s=featured();
 const choices=state.mode==="park"&&known()?`<div class="market-picker" role="group" aria-label="כמות לחישוב שינוי המחיר">${[["topup",10,"השלמה"],["usual",typ,"רגיל"],["full",Math.round(spaceInTank()),"עד מלא"]].map(([k,n,t])=>cmd(`data-market-volume="${k}" aria-pressed="${k===mode}"`,t+" · "+n+" ל׳","","town")).join("")}</div>`:"";
 const hero=layer(family==="cluster"?"station-instrument":"editorial-cost",label("תוספת לתדלוק "+(mode==="usual"&&known()?"הטיפוסי שלי":"בדוגמה"),"fuel")+`<div class="readout-lead">${money(liters*d.delta)}</div>`+`<div class="price-equation">${readout("כמות דלק",numLit(liters))}<span aria-hidden="true">×</span>${readout("התוספת לליטר",money(d.delta))}</div>`+choices+source("אם מחיר המשאבה יעלה במלוא השינוי.")+actions(act("browse","בחירת תחנה","pin","primary")));
 const times=`<div class="price-schedule"><div><i></i><span>3 בדצמבר · היום</span><b>המחיר לפני העדכון</b></div><div><i></i><span>4 בדצמבר · 00:00</span><b>תוספת של ${numAg(d.delta)} לליטר</b></div></div>`;
 const body=layer("market-facts",sectionTitle("מתי המחיר משתנה?")+times+source("תרחיש הדגמה לבנזין 95 בשירות עצמי.")+(family==="atlas"?geo([s],s,{caption:false}):""));
 return sheet(heading("לפני עדכון המחיר","קורולה · בנזין 95"),split(hero,body,"market-layout"),"market-page");
}

function receiptSlip(r,{compact=false,open=true}={}){
 const s=byId.get(r.id),city=receiptPlaces.get(r.id)||s[2];
 return `<article class="slip ${compact?"short-slip":""}"><div class="slip-top">${ic("receipt")}<b>קבלת תדלוק</b><span>${dateLabel(r.day)} 2026</span></div><div class="slip-id">${brand(s)}<div><h2>${esc(s[1])}</h2><p>${esc(city)} · בנזין 95</p></div></div><div class="slip-lines">${row("כמות",numLit(r.liters))}${row("מחיר לליטר",money(r.price))}${!compact?row("מד אוץ",unit(r.odo,"ק״מ")):""}</div><div class="slip-total"><span>שולם</span><strong>${money(r.total)}</strong></div>${open?receiptButton(r,"פתיחת הקבלה","slip-link"):""}</article>`;
}
function reference(r){
 const ref=newestReference(r);
 if(!ref)return `<div class="reference">${label("התחנה בקבלה","pin")}<h3>${esc(receiptPlaces.get(r.id)||byId.get(r.id)[2])}</h3><p>${esc(shortAddress(byId.get(r.id)))}</p></div>`;
 return `<div class="reference">${label("לעומת מחיר הייחוס","tag")}<h3>${money(ref.saving)} פחות</h3><div class="reference-pair">${readout("מחיר ייחוס לליטר",money(ref.reference))}${readout("שילמתי לליטר",money(ref.paid))}</div><p>פער של ${numAg(ref.perLiter)} לליטר × ${numLit(r.liters)}.</p><small>המחיר המרבי בדוגמה ביום התדלוק · 95 בשירות עצמי מחוץ לאילת</small></div>`;
}
function priceTrend(r){
 const group=atStation(byId.get(r.id)).filter(x=>x.at<=r.at).slice(0,4).reverse();
 if(state.mode!=="park"||group.length<3)return "";
 const cents=group.map(x=>Math.round(x.price*100)),bottom=Math.min(...cents)-1,top=Math.max(...cents)+1,middle=(bottom+top)/2;
 const coords=cents.map((n,i)=>[24+i*252/(cents.length-1),107-((n-bottom)/(top-bottom))*86]);
 return `<figure class="receipt-trend"><figcaption>${sectionTitle("המחירים ששילמתי כאן","₪ לליטר")}</figcaption><svg viewBox="0 0 330 126" preserveAspectRatio="none" aria-hidden="true" dir="ltr">${[[top,21],[middle,64],[bottom,107]].map(([v,y])=>`<line x1="13" x2="287" y1="${y}" y2="${y}"/><text x="327" y="${y+4}" text-anchor="end">${safeNum(v/100,2)}</text>`).join("")}<polyline points="${coords.map(p=>p.join(",")).join(" ")}"/>${coords.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="4"/>`).join("")}</svg><div class="trend-points" dir="ltr" style="grid-template-columns:repeat(${group.length},1fr)">${group.map(v=>`<button data-receipt="${v.day}" aria-label="קבלה מ־${dateLabel(v.day)}, ${safeNum(v.price,2)} לליטר"><b>${safeNum(v.price,2)}</b><small>${Number(v.day.slice(8))}/${Number(v.day.slice(5,7))}</small></button>`).join("")}</div></figure>`;
}
function receiptScreen(r){
 const s=byId.get(r.id),trend=priceTrend(r),sourceId=receiptPlaces.get(r.id)||s[2],foot=actions(go(s,"ניווט לתחנה"),detail(s));
 const head=heading(trend?"המחירים בתחנה":"קבלת תדלוק",dateLabel(r.day)+" 2026 · "+sourceId);
 const readings=layer("receipt-metric",placeIdentitySmall(s)+label("שולם בתחנה","receipt")+`<div class="readout-lead">${money(r.total)}</div>`+`<div class="receipt-units">${readout("כמות",numLit(r.liters))}${readout("מחיר לליטר",money(r.price))}</div>`+row("מד אוץ",unit(r.odo,"ק״מ"))+foot);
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
function historyScreen(){
 const all=localReceipts();
 if(!all.length)return sheet(heading("יומן התדלוקים"),empty("עדיין אין קבלות לקורולה","אפשר כבר לבחור תחנת דלק באזור או לחפש לפי יישוב.",actions(act("browse","תחנות באזור","pin","primary"),act("search","חיפוש ביישוב","search"))));
 const r=all.find(r=>r.day===state.ledgerDay)||all[0],s=byId.get(r.id),count=new Set(all.map(x=>x.id)).size;
 const head=heading(family==="journal"?"יומן התדלוקים":"הקבלות שלי",all.length+" תדלוקים · "+count+" תחנות",state.mode==="park"?act("month","סיכום נובמבר","past"):act("usual","תחנות מוכרות","past","text-control"));
 const ledger=layer("ledger scroll",ledgerRows(all,r,{select:true}));
 let preview;
 if(family==="atlas")preview=geo([s],s,{caption:false})+`<div class="receipt-glance">${placeIdentitySmall(s)}${row(dateLabel(r.day)+" · "+numLit(r.liters),money(r.total))}${receiptButton(r,"לפתיחת הקבלה","primary")}</div>`;
 else if(family==="cluster")preview=placeIdentitySmall(s)+label("שולם לפי הקבלה","receipt")+`<div class="readout-lead">${money(r.total)}</div>`+row("כמות",numLit(r.liters))+row("מחיר לליטר",money(r.price))+receiptButton(r,"פתיחת הקבלה","primary");
 else preview=receiptSlip(r);
 return sheet(head,split(ledger,layer("ledger-preview "+family+"-preview",preview),"history-layout"),"history-page");
}
function monthScreen(){
 const rr=localReceipts().filter(v=>v.day.startsWith("2026-11"));
 if(!rr.length||state.mode!=="park")return historyScreen();
 const total=rr.reduce((sum,r)=>sum+r.total,0),volume=rr.reduce((sum,r)=>sum+r.liters,0),byStop=new Map();
 rr.forEach(r=>byStop.set(r.id,(byStop.get(r.id)||0)+r.total));
 const items=[...byStop].sort((a,b)=>b[1]-a[1]),key=byStop.has(state.monthId)?state.monthId:items[0][0],s=byId.get(key),entries=rr.filter(r=>r.id===key);
 const chart=`<div class="month-bars">${items.map(([id,v])=>`<button data-month-stop="${id}" aria-pressed="${id===key}"><span>${esc(byId.get(id)[1])}</span><b>${money(v)}</b><i><u style="width:${v/total*100}%"></u></i></button>`).join("")}</div>`;
 const overview=layer("month-overview",label("שולם בנובמבר","receipt")+`<div class="readout-lead">${money(total)}</div>`+source(rr.length+" קבלות · "+volume+" ליטרים")+sectionTitle("הוצאה לפי תחנה")+chart);
 const drill=layer("month-detail",sectionTitle(s[1],entries.length===1?"קבלה אחת":entries.length+" קבלות")+`<div class="scroll">${ledgerRows(entries)}</div>`+(family==="atlas"?geo([s],s,{caption:false}):row("סה״כ בתחנה",money(byStop.get(key))))+detail(s));
 return sheet(heading("סיכום נובמבר","קורולה · בנזין 95",flag("park","בחניה")),split(overview,drill,"month-layout"),"month-page");
}
function tankPage(){
 const s=featured();
 if(!known())return sheet(heading("המכל שלי","קורולה · בנזין 95"),split(layer("editorial-lead",empty("האומדן מחכה לנתוני צריכה","הטווח יחושב לאחר שיירשמו תדלוקים מלאים עם מד אוץ.",act("browse","תחנות באזור","pin","primary"))),geo([s],s),"tank-layout"));
 const liters=Math.round(level()*tank.capacity),range=distanceToReserve(),low=reserveLow();
 const gauges=`<div class="tank-instrument"><div>${label(low?"אומדן דלק שנותר":"טווח עד סף הרזרבה","fuel")}<div class="readout-lead">${low?numLit(liters):unit(range,"ק״מ")}</div>${source(low?"מתחת לסף שהוגדר לרכב.":"לפי הצריכה שנמדדה לקורולה.")}</div>${family==="cluster"?gaugeDial():""}</div>`;
 const stats=`<div class="tank-stats">${readout("אומדן במכל",numLit(liters))}${readout("מקום למילוי",numLit(Math.round(spaceInTank())))}${readout("קיבולת",numLit(tank.capacity))}</div>`;
 const readings=layer("tank-readings",gauges+rangeGraphic()+stats+row("צריכה שנמדדה",unit(economy,"ק״מ/ל׳",1))+row("תדלוק טיפוסי",numLit(typical),"חציון ששת התדלוקים האחרונים"));
 const next=layer("tank-stop",sectionTitle("העצירה הקרובה",region())+placeIdentitySmall(s)+(family==="atlas"?geo([s],s,{caption:false}):row("מרחק בקו אווירי",nearText(s))+row("מרווח טיפוסי בין תדלוקים",unit(cadence,"ימים"),"מאז התדלוק האחרון עברו "+daysAgo(visits[0])+" ימים"))+actions(go(s,"ניווט לתחנה"),act("browse","עוד תחנות","pin")));
 return sheet(heading("המכל שלי","קורולה · בנזין 95"),split(readings,next,"tank-layout"),"tank-page");
}


const prompts=[
 {id:"recall",topic:"קבלות",icon:"receipt",q:majorQuestion},
 {id:"offer",topic:"הנחות",icon:"tag",q:"איפה יש לי הנחה באזור?"},
 {id:"cost",topic:"עלות עצירה",icon:"layers",q:"איפה הכי משתלם לתדלק?"},
 {id:"place",topic:"מקום",icon:"pin",q:"חפש תחנות במצפה רמון"}
];
function actualAnswer(f){
 const a=voiceAnswer(f.question);
 const s=a.stop,r=a.record;
 if(!s)return {a};
 const price=a.type==="visit"?money(r.total):a.type==="offer"?numAg(personalDiscount(s)):money(a.quote.total);
 const key=a.type==="visit"?"שולם בתדלוק":a.type==="offer"?"הנחה לליטר":"עלות עצירה משוערת";
 const reason=a.type==="visit"?"לפי הקבלה מ־"+dateLabel(r.day)+" 2026":a.type==="offer"?"לבנזין 95 בתחנה הזו עד 31.12.26":"לפי מחיר ההדגמה, הצריכה שנמדדה והמרחק בקו אווירי.";
 return {a,s,r,price,key,reason};
}
function askPage(){
 const p=prompts.find(p=>p.id===state.promptId)||prompts[0],response=actualAnswer({question:p.q}),park=state.mode==="park";
 const choices=`<div class="ask-options">${prompts.map(x=>`<button data-prompt="${x.id}" aria-pressed="${x.id===p.id}">${ic(x.icon)}<span><small>${esc(x.topic)}</small><b>${esc(x.q)}</b></span>${ic("chev")}</button>`).join("")}</div>`;
 const form=park?`<form id="spoken-form" class="spoken-form"><input id="spoken" aria-label="שאלה משלך" maxlength="140" placeholder="שאלה משלך בחניה"><button type="submit" aria-label="חיפוש השאלה">${ic("search")}</button></form>`:"";
 const left=layer("ask-index",sectionTitle("בחר שאלה")+choices+form);
 const s=response.s||response.a.places?.[0],sourceText=response.reason||(s?"מתוך קטלוג תחנות הדלק":response.a.heading);
 const preview=layer("ask-preview",label("מקור לתשובה",p.icon)+`<h2>${esc(s?.[1]||response.a.heading)}</h2><p class="body-copy">${esc(sourceText)}</p>`+(family==="atlas"&&s?geo([s],s,{caption:false}):response.s?readout(response.key,response.price):source("אפשר להמשיך לחיפוש לפי יישוב."))+actions(cmd(`data-utterance="${esc(p.q)}"`,"פתיחת התשובה","mic","primary"),s?cmd(`data-target-nav="${s[0]}"`,"ניווט לתחנה","nav","secondary"):""));
 return sheet(heading("שאלות בדרך","הדמיית חיפוש קולי"),split(left,preview,"ask-layout"),"ask-page");
}
function answerPage(f){
 const {a,s,r,price,key,reason}=actualAnswer(f),head=heading("תשובה בדרך",f.question,act("ask-again","שאלה אחרת","mic","text-control"));
 if(!s){
  const list=a.places||[],first=list[0];
  return sheet(head,split(layer("answer-places",sectionTitle(a.heading)+`<div class="scroll">${list.length?stopRows(list,null,{field:"station",prices:false}):source("אפשר לבדוק איות או לבחור יישוב אחר.")}</div>`+act("search","חיפוש לפי שם או יישוב","search","primary")),first?geo(list,first):layer("answer-help",label("חיפוש בקטלוג","pin")+sectionTitle("שם תחנה, יישוב או רשת")+act("browse","תחנות בקרבתי","here")),"answer-layout"),"answer-page");
 }
 const foot=actions(go(s,"ניווט לתחנה"),a.type==="visit"?receiptButton(r):a.type==="cost"?act("pair","השוואת עצירות","layers"):detail(s));
 const text=layer("answer-copy",label(a.type==="visit"?"התדלוק שנמצא":a.type==="offer"?"הנחה אישית":"העלות הנמוכה באזור",a.type==="visit"?"past":"pin")+`<h2 class="answer-name">${esc(s[1])}</h2><p class="body-copy">${esc(reason)}</p>`+(family!=="journal"||!r?readout(key,price):noteLine("here",shortAddress(s)))+foot);
 let side;
 if(family==="atlas")side=geo([s],s,{caption:false});
 else if(family==="journal"&&r)side=layer("journal-proof",receiptSlip(r,{compact:true,open:false}));
 else side=layer("answer-evidence",sectionTitle(a.type==="visit"?"פרטי הקבלה":"פרטי התחנה")+(r?row("כמות",numLit(r.liters))+row("מחיר לליטר",money(r.price))+row("תאריך",esc(dateLabel(r.day)+" 2026")):row("מחיר תחנה לליטר",quote(s)?money(quote(s).pump):"מחיר חסר")+row("מרחק בקו אווירי",nearText(s)))+row("כתובת",esc(shortAddress(s))));
 return sheet(head,split(text,side,"answer-layout"),"answer-page");
}
function handoff(s){
 return `<section class="handoff-card"><div class="handoff-location"><div class="handoff-icon">${ic("nav")}</div>${label("העברת יעד · הדמיה")}<h2 id="nav-title">היעד מוכן לניווט</h2><strong id="dest-name">${esc(s[1])}</strong><p id="dest-address">${esc(shortAddress(s))}</p>${conditions[s[0]]?.[1]?noteLine("in",conditions[s[0]][1]):""}<small>ברכב, אפליקציית הניווט תקבל את מיקום התחנה.</small>${act("close-nav","חזרה לטנק מלא","back","primary")}</div><div class="handoff-map">${geo([s],s,{caption:false})}</div></section>`;
}


const screens={drive:()=>family==="atlas"?mapPage(true):family==="cluster"?clusterHome():journalHome(),stations:stationDirectory,map:()=>mapPage(false),search:searchScreen,station:f=>stationDetail(byId.get(f.id)),estimate:f=>costPage(byId.get(f.id)),pair:comparison,other:alternative,breakdown:f=>costPage(byId.get(f.id)||featured(),true),tank:tankPage,history:historyScreen,receipt:f=>receiptScreen(receiptByDate.get(f.day)),month:monthScreen,ask:askPage,answer:answerPage,change:marketPage,template:()=>stationDetail(featured(),true)};
const hashFor={drive:"home",station:"details",pair:"versus",other:"alternative",breakdown:"method",answer:"voice-answer",change:"market"};
const shape=$("shape"),tour=$("tour"),board=$("board"),mount=$("mount"),surface=$("surface");
let frameRequest,modalOrigin,presentOrigin;
state.night=family==="cluster";state.town="ירושלים";
const embedded=sample.has("preview");
if(embedded)document.body.classList.add("embedded");
function activeTour(){
 if(state.modal)return "handoff";
 const f=frame();
 if(f.kind==="station"&&f.id==="2554")return "access";
 if(f.kind==="receipt"&&state.mode==="park"&&priceTrend(receiptByDate.get(f.day)))return "prices";
 return hashFor[f.kind]||f.kind;
}
function fit(){
 const w=mount.clientWidth,h=mount.clientHeight;
 if(!w||!h)return;
 const scale=Math.min(1,w/835,h/505);
 board.style.width=(w/scale)+"px";board.style.height=(h/scale)+"px";board.style.transform="scale("+scale+")";
 cancelAnimationFrame(frameRequest);frameRequest=requestAnimationFrame(()=>document.querySelectorAll("#board .geo").forEach(drawMap));
}
function render(focus=false,hold=false,selector=""){
 const offsets=hold?[...surface.querySelectorAll(".scroll")].map(e=>e.scrollTop):[],f=frame();
 navBar();board.dataset.night=String(state.night);board.dataset.screen=f.kind;surface.dataset.screen=f.kind;surface.innerHTML=screens[f.kind](f);
 $("sample").value=state.sample;tour.value=activeTour();
 document.querySelectorAll("[data-mode]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.mode===state.mode)));
 const theme=document.querySelector('[data-act="theme"]');theme.innerHTML=ic(state.night?"sun":"moon");theme.setAttribute("aria-label",state.night?"מעבר למצב יום":"מעבר למצב לילה");
 surface.querySelectorAll(".scroll").forEach((e,i)=>e.scrollTop=offsets[i]||0);
 fit();
 if(selector){const node=surface.querySelector(selector);if(node)node.focus({preventScroll:true});}
 else if(focus)(surface.querySelector("h1[tabindex]")||surface.querySelector("button"))?.focus({preventScroll:true});
}
function root(k,sort=state.sort){dismiss(false);state.root=k;state.sort=sort;state.stack=[];state.spot=null;render(true);}
function push(f){state.stack.push(f);render(true);}
function back(){if(state.modal)return dismiss();if(state.stack.length)state.stack.pop();else return root("drive");render(true);}
function navigate(s){
 if(!s)return;modalOrigin=document.activeElement;state.modal=s;
 const m=$("handoff");m.innerHTML=handoff(s);m.hidden=false;surface.inert=true;$("top").inert=true;tour.value="handoff";m.querySelector("button").focus({preventScroll:true});fit();
}
function dismiss(focus=true){
 if(!state.modal)return;state.modal=null;$("handoff").hidden=true;$("handoff").innerHTML="";surface.inert=false;$("top").inert=false;tour.value=activeTour();
 if(focus)(modalOrigin?.isConnected?modalOrigin:surface.querySelector("button"))?.focus({preventScroll:true});
}
function searchEdit(q,keyboard=true){
 const f=frame();if(f.kind!=="search"||state.mode!=="park")return;
 f.q=q.slice(0,100);f.keyboard=keyboard;render(false,false,keyboard?"#query":"");
 if(keyboard)$("query")?.setSelectionRange?.($("query").value.length,$("query").value.length);
}
function ask(q){q=String(q||"").trim().slice(0,140);if(q)push({kind:"answer",question:q});}
function openPair(){const f=newPair();if(f)push(f);else root("stations","near");}
function dispatch(k){
 const f=frame(),s=featured();
 switch(k){
  case "home":return root("drive");
  case "back":return back();
  case "close-nav":return dismiss();
  case "ask":if(f.kind!=="ask")return push({kind:"ask"});return;
  case "ask-again":if(state.stack.at(-2)?.kind==="ask")return back();state.stack.pop();return push({kind:"ask"});
  case "pair":return openPair();
  case "other-stations":return push({kind:"other"});
  case "pair-method":return push({kind:"breakdown"});
  case "browse":return root("stations","near");
  case "usual":return root("stations","usual");
  case "search":return push({kind:"search",q:"",keyboard:state.mode==="park"});
  case "map":return push({kind:"map",pinnedId:state.spot||s?.[0]});
  case "month":if(state.mode==="park"&&known())return push({kind:"month"});return;
  case "change":return push({kind:"change"});
  case "latest":if(localReceipts()[0])return push({kind:"receipt",day:localReceipts()[0].day});return;
  case "clear":return searchEdit("");
  case "delete":return searchEdit(f.q.slice(0,-1));
  case "keyboard":return searchEdit(f.q,true);
  case "done":return searchEdit(f.q,false);
  case "theme":state.night=!state.night;render();return;
  case "present":{
   const on=document.body.classList.toggle("immersive"),b=document.querySelector(".exit-view");b.hidden=!on;
   if(on){presentOrigin=document.activeElement;b.focus();}else presentOrigin?.focus?.();fit();return;
  }
 }
}
function setMode(mode){
 state.mode=mode;const f=frame();if(f.kind==="search")f.keyboard=mode==="park";if(mode==="drive")state.marketVolume="usual";if(mode==="drive"&&f.kind==="month")return root("history");render();
}
const attrs=["tab","sort","mode","act","spot","station","cost","method-id","receipt","ledger","amount","choose","alternative","month-stop","utterance","prompt","town","target-nav","market-volume","key"];
document.addEventListener("click",e=>{
 const b=e.target.closest(attrs.map(k=>"[data-"+k+"]").join(","));if(!b)return;const d=b.dataset,f=frame();
 if(d.mode)return setMode(d.mode);
 if(d.targetNav)return navigate(byId.get(d.targetNav));
 if(d.tab)return root(d.tab,d.tab==="stations"?"near":state.sort);
 if(d.sort){state.sort=d.sort;state.spot=null;delete f.pinnedId;return render(false,false,`[data-sort="${d.sort}"]`);}
 if(d.spot){state.spot=d.spot;const fromMap=b.classList.contains("geo-pin");
  render(false,true,`.stop-row[data-spot="${d.spot}"], .dispatch[data-spot="${d.spot}"]`);
  if(fromMap)requestAnimationFrame(()=>surface.querySelector(`.geo-pin[data-spot="${d.spot}"]`)?.focus({preventScroll:true}));return;}
 if(d.station)return push({kind:"station",id:d.station});
 if(d.cost)return push({kind:"estimate",id:d.cost});
 if(d.methodId)return push({kind:"breakdown",id:d.methodId});
 if(d.receipt){if(f.kind==="receipt"&&f.day===d.receipt)return;return push({kind:"receipt",day:d.receipt});}
 if(d.ledger){state.ledgerDay=d.ledger;return render(false,true,`[data-ledger="${d.ledger}"]`);}
 if(d.amount&&f.kind==="pair"){f.amount=d.amount;return render(false,true,`[data-amount="${d.amount}"]`);}
 if(d.choose&&f.kind==="pair"){f.chosen=d.choose;return render(false,true,`button.candidate[data-choose="${d.choose}"]`);}
 if(d.alternative){const pair=state.stack.findLast(x=>x.kind==="pair");if(pair&&d.alternative!==pair.firstId){pair.otherId=d.alternative;if(pair.chosen!==pair.firstId)pair.chosen=null;back();}return;}
 if(d.marketVolume){state.marketVolume=d.marketVolume;return render(false,true,`[data-market-volume="${d.marketVolume}"]`);}
 if(d.monthStop){state.monthId=d.monthStop;return render(false,true,`[data-month-stop="${d.monthStop}"]`);}
 if(d.utterance)return ask(d.utterance);
 if(d.prompt){state.promptId=d.prompt;return render(false,true,`[data-prompt="${d.prompt}"]`);}
 if(d.town){state.town=d.town;return render(false,true,`[data-town="${d.town}"]`);}
 if(d.key!==undefined)return searchEdit(f.q+d.key);
 if(d.act)return dispatch(d.act);
});
document.addEventListener("input",e=>{if(e.target.id==="query"){const f=frame();f.q=e.target.value;$("results").innerHTML=resultRows(f);}});
document.addEventListener("submit",e=>{if(e.target.id==="spoken-form"){e.preventDefault();if(state.mode==="park")ask($("spoken").value);}});
document.addEventListener("keydown",e=>{
 if(state.modal&&e.key==="Tab"){e.preventDefault();$("handoff").querySelector("button")?.focus();return;}
 if(e.key==="Escape"){if(state.modal)dismiss();else if(document.body.classList.contains("immersive"))dispatch("present");else back();}
 if(e.target.id==="query"&&e.key==="Enter"){e.preventDefault();dispatch("done");}
});
function jump(key){
 dismiss(false);Object.assign(state,{root:"drive",stack:[],sample:"city",sort:"near",spot:null,ledgerDay:null,monthId:null});
 if(embedded)state.mode=key==="month"||key==="prices"?"park":"drive";
 const p=newPair(),r=visits[0],station={kind:"station",id:"1661"};
 switch(key){
 case "wide":shape.value="wide";document.body.dataset.shape="wide";break;
 case "stations":case "near":state.root="stations";break;
 case "compare":state.root="stations";state.sort="cost";break;
 case "map":state.root="stations";state.stack=[{kind:"map"}];break;
 case "details":case "access":state.root="stations";state.stack=[{kind:"station",id:key==="access"?"2554":"1661"}];break;
 case "estimate":state.root="stations";state.stack=[station,{kind:"estimate",id:"1661"}];break;
 case "versus":state.stack=[p];break;
 case "alternative":state.stack=[p,{kind:"other"}];break;
 case "method":state.stack=[p,{kind:"breakdown"}];break;
 case "tank":case "range":state.root="tank";break;
 case "history":case "recent":state.root="history";break;
 case "receipt":case "prices":state.root="history";if(key==="prices")state.mode="park";state.stack=[{kind:"receipt",day:r.day}];break;
 case "month":state.mode="park";state.root="history";state.stack=[{kind:"month"}];break;
 case "market":state.sample="change";state.stack=[{kind:"change"}];break;
 case "ask":state.stack=[{kind:"ask"}];break;
 case "voice-answer":state.stack=[{kind:"ask"},{kind:"answer",question:majorQuestion}];break;
 case "search":state.root="stations";state.stack=[{kind:"search",q:"",keyboard:state.mode==="park"}];break;
 case "template":state.stack=[{kind:"template"}];break;
 case "handoff":state.root="stations";state.stack=[station];break;
 case "desert":state.sample="desert";break;case "reserve":state.sample="low";break;
 }
 render();if(key==="handoff")navigate(byId.get("1661"));
}
tour.addEventListener("change",()=>{const h="#"+tour.value;if(location.hash===h)jump(tour.value);else location.hash=h;});
$("sample").addEventListener("change",e=>{state.sample=e.target.value;state.ledgerDay=null;state.monthId=null;root("drive","near");});
shape.addEventListener("change",()=>{document.body.dataset.shape=shape.value;fit();});
document.querySelectorAll("[data-logo]").forEach(el=>el.src=assets.logo);
if("ResizeObserver" in window)new ResizeObserver(fit).observe(mount);else window.addEventListener("resize",fit);
window.addEventListener("hashchange",()=>jump(location.hash.slice(1)));jump(location.hash.slice(1));document.fonts.ready.then(fit);


})();
