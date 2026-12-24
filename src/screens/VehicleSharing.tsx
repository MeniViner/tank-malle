import { useEffect, useState } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import { collection, doc, getDocFromServer, query, where } from "firebase/firestore";
import { useAuth } from "../context/AuthContext";
import { useData } from "../context/DataContext";
import { useAccountScope } from "../components/account/useAccountScope";
import { ScreenHeader } from "../components/AppHeader";
import { db } from "../lib/firebase";
import { vehicleLabel } from "../lib/format";
import { ChevronStart } from "../components/icons";
import {
  approveShareRequest, createShareInvite, decodeShareInvite, decodeShareMember, decodeShareRequest, inviteLink,
  removeShareMember, removeShareRequest, requestSharedVehicle, revokeShareInvite, SHARING_COLLECTIONS, watchSharingRows,
  type VehicleShareInvite, type VehicleShareMember, type VehicleShareRequest,
} from "../lib/vehicleSharing";
import "../vehicle-page-design.css";
import "../vehicle-sharing.css";

function useShareRows<T>(enabled: boolean, name: string, field: string, value: string,
  decode: (id: string, data: Record<string, unknown>) => T | null) {
  const scope = enabled ? [name,field,value].join("/") : "";
  const [state, setState] = useState<{ scope: string; rows: T[] | null; error: boolean }>({scope:"",rows:null,error:false});
  useEffect(() => {
    if (!scope) return;
    let current = true;
    const unsubscribe = watchSharingRows(query(collection(db,name),where(field,"==",value)), decode,
      rows => { if (current) setState({scope,rows,error:false}); },
      () => { if (current) setState({scope,rows:null,error:true}); });
    return () => { current = false; unsubscribe(); };
  }, [scope,name,field,value,decode]);
  return state.scope === scope ? state : {scope,rows:null,error:false};
}

export function VehicleSharing() {
  const { user } = useAuth();
  return user ? <VehicleSharingContent key={user.uid}/> : null;
}
function VehicleSharingContent() {
  const {user} = useAuth();
  const {vehicles, demo,setActiveVehicle} = useData();
  const uid = user?.uid ?? "";
  const location = useLocation(), navigate = useNavigate();
  const captureScope = useAccountScope(uid);
  const token = new URLSearchParams(location.search).get("invite");
  const selected = new URLSearchParams(location.search).get("vehicle");
  const owned = vehicles.filter(v=>!v.sharedAccess&&!v.archived&&!v.deletionPending);
  const [vehicleId,setVehicleId]=useState(selected&&owned.some(v=>v.id===selected)?selected:owned[0]?.id??"");
  const target=owned.find(v=>v.id===vehicleId)??owned[0];
  const [email,setEmail]=useState("");
  const [name,setName]=useState(user?.displayName?.slice(0,60)??"");
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const [pending,setPending]=useState(false);
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),30000);return()=>window.clearInterval(timer);},[]);
  const [link,setLink]=useState<{token:string;url:string}|null>(null);
  const [incoming,setIncoming]=useState<{token:string;invite:VehicleShareInvite|null;error:boolean}|null>(null);
  const ownerInvites=useShareRows(Boolean(uid&&!demo&&target),SHARING_COLLECTIONS.invites,"ownerUid",uid,decodeShareInvite);
  const ownerRequests=useShareRows(Boolean(uid&&!demo&&target),SHARING_COLLECTIONS.requests,"ownerUid",uid,decodeShareRequest);
  const ownerMembers=useShareRows(Boolean(uid&&!demo&&target),SHARING_COLLECTIONS.members,"ownerUid",uid,decodeShareMember);
  const myEmail=useShareRows(Boolean(uid&&!demo&&user?.emailVerified&&user.email),SHARING_COLLECTIONS.invites,"email",user?.email?.toLowerCase()??"",decodeShareInvite);
  const myRequests=useShareRows(Boolean(uid&&!demo),SHARING_COLLECTIONS.requests,"requesterUid",uid,decodeShareRequest);
  const myMemberships=useShareRows(Boolean(uid&&!demo),SHARING_COLLECTIONS.members,"memberUid",uid,decodeShareMember);

  useEffect(() => {
    if(!token||demo||!/^[A-Za-z0-9_-]{1,128}$/.test(token)) return;
    let current=true;
    void getDocFromServer(doc(db,SHARING_COLLECTIONS.invites,token)).then(snapshot => {
      if(!current)return;
      const invite=snapshot.exists()?decodeShareInvite(snapshot.id,snapshot.data()):null;
      setIncoming({token,invite:invite&&invite.expiresAt.toMillis()>Date.now()?invite:null,error:!invite});
    },()=>{if(current)setIncoming({token,invite:null,error:true});});
    return()=>{current=false;};
  },[token,demo,uid]);
  async function perform(action:()=>Promise<void>, success:string) {
    if(pending||demo)return;
    const current=captureScope();
    setError("");setNotice("");setPending(true);
    try {await action();if(current())setNotice(success);}
    catch {if(current())setError("הפעולה לא אושרה. בדקו את החיבור או בקשו הזמנה חדשה.");}
    finally {if(current())setPending(false);}
  }
  const create=(direct:boolean)=>{if(!target)return;void perform(async()=>{
    const id=await createShareInvite(db,{ownerUid:uid,vehicleId:target.id},direct?email:undefined);
    setLink({token:id,url:inviteLink(id)});if(direct)setEmail("");
  },direct?"נוצרה הזמנה לחשבון עם הדוא״ל הזה. לא נשלחה הודעת דוא״ל.":"הקישור מוכן לשיתוף למשך 7 ימים.");};
  const request=(invite:VehicleShareInvite)=>void perform(()=>requestSharedVehicle(db,invite,uid,name),"הבקשה נשלחה. עדיין אין גישה עד שבעל הרכב יאשר.");
  const activeInvites=(ownerInvites.rows??[]).filter(r=>r.vehicleId===target?.id&&r.expiresAt.toMillis()>now);
  const requests=(ownerRequests.rows??[]).filter(r=>r.vehicleId===target?.id);
  const members=(ownerMembers.rows??[]).filter(r=>r.vehicleId===target?.id);
  const emailInvites=(myEmail.rows??[]).filter(r=>r.ownerUid!==uid&&r.expiresAt.toMillis()>now);
  const linked= incoming?.token===token ? incoming.invite:null;
  const visibleInvites=[...(linked&&linked.ownerUid!==uid?[linked]:[]),...emailInvites.filter(r=>r.id!==linked?.id)];
  return <main className="vehicle-page vehicle-v2-page tm-vehicle-sharing pb-safe pt-safe" dir="rtl">
    <ScreenHeader title="שיתוף רכב" onBack={()=>navigate("/settings/vehicles")} backLabel="חזרה לרכבים" backIcon={<ChevronStart size={20} className="rotate-180"/>}/>
    <div className="tm-page">
      {demo?<p className="tm-vehicle-note">שיתוף זמין בחשבון אמיתי בלבד.</p>:<>
      {target?<section className="tm-sharing-section">
        <h2>שיתוף רכב שבבעלותי</h2>
        <label>רכב<select value={target.id} onChange={e=>{setVehicleId(e.target.value);setLink(null);}}>{owned.map(v=><option key={v.id} value={v.id}>{vehicleLabel(v)}</option>)}</select></label>
        <p className="tm-vehicle-note">השותפים יוכלו לקרוא ולערוך את נתוני הרכב, כולל מקומות וזמני תדלוק, יומן, פרטי רישוי וביטוח והוצאות. רק בעל הרכב מנהל הרשאות ומוחק את הרכב. הגישה אינה נפתחת בלי אישור שלך.</p>
        <button className="tm-button tm-button-primary" type="button" disabled={pending} onClick={()=>create(false)}>יצירת קישור לשיתוף</button>
        <form className="tm-sharing-form" onSubmit={e=>{e.preventDefault();create(true);}}>
          <label>הזמנה ישירה לפי דוא״ל<input type="email" dir="ltr" maxLength={254} required value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/></label>
          <button type="submit" className="tm-button tm-button-line" disabled={pending||!email}>יצירת הזמנה</button>
        </form>
        {link?<div className="tm-sharing-link"><input aria-label="קישור להזמנה" readOnly value={link.url} dir="ltr"/>
        <button className="tm-button tm-button-line" type="button" onClick={()=>void navigator.clipboard.writeText(link.url).then(()=>setNotice("הקישור הועתק"),()=>setError("אפשר לסמן ולהעתיק את הקישור ידנית"))}>העתקה</button></div>:null}
        <h3>בקשות שממתינות לאישור</h3>
        {ownerRequests.rows===null?<p role="status">טוענים בקשות…</p>:requests.length===0?<p className="tm-vehicle-note">אין בקשות ממתינות.</p>:requests.map((r:VehicleShareRequest)=><div className="tm-sharing-row" key={r.id}><strong>{r.displayName}</strong><div><button type="button" disabled={pending} onClick={()=>void perform(()=>approveShareRequest(db,uid,r.id),"הגישה אושרה.")}>אישור</button><button type="button" disabled={pending} onClick={()=>void perform(()=>removeShareRequest(db,r.id),"הבקשה נדחתה.")}>דחייה</button></div></div>)}
        <h3>שותפים</h3>
        {ownerMembers.rows===null?<p role="status">טוענים שותפים…</p>:members.length===0?<p className="tm-vehicle-note">עדיין אין שותפים.</p>:members.map((r:VehicleShareMember)=><div className="tm-sharing-row" key={r.id}><strong>{r.displayName}</strong><button type="button" disabled={pending} onClick={()=>{if(window.confirm("להסיר את הגישה לרכב? ההיסטוריה תישאר."))void perform(()=>removeShareMember(db,r.id),"הגישה הוסרה, ההיסטוריה נשמרה.");}}>הסרה</button></div>)}
        {activeInvites.length>0?<><h3>הזמנות פעילות</h3>{activeInvites.map(r=><div className="tm-sharing-row" key={r.id}><span>{r.kind==="link"?"קישור שיתוף":r.email}</span><div><button type="button" onClick={()=>setLink({token:r.id,url:inviteLink(r.id)})}>קישור</button><button type="button" disabled={pending} onClick={()=>void perform(async()=>{await revokeShareInvite(db,r.id);if(link?.token===r.id)setLink(null);},"ההזמנה בוטלה.")}>ביטול</button></div></div>)}</>:null}
      </section>:<p className="tm-vehicle-note">אין רכב פעיל בבעלותך. אפשר לקבל גישה לרכב משותף גם בלי להוסיף רכב משלך.</p>}
      <section className="tm-sharing-section">
        <h2>רכבים ששיתפו איתי</h2>
        {token&&incoming?.token!==token?<p role="status">בודקים את ההזמנה…</p>:token&&!linked?<p role="alert">הקישור אינו זמין, פג תוקף או אינו מיועד לחשבון הזה.</p>:null}
        {visibleInvites.length>0?<><label>השם שיוצג לשותפים ולצד רשומות חדשות<input maxLength={60} value={name} onChange={e=>setName(e.target.value)} placeholder="למשל אבי"/></label>
        <p className="tm-vehicle-note">שם היוצר נשמר בהיסטוריה גם אחרי ביטול הגישה. במחיקת החשבון תווית השם תוסר, והרשומה תישאר אצל בעל הרכב.</p>
        {visibleInvites.filter(r=>!(myRequests.rows??[]).some(q=>q.ownerUid===r.ownerUid&&q.vehicleId===r.vehicleId)&&!(myMemberships.rows??[]).some(q=>q.ownerUid===r.ownerUid&&q.vehicleId===r.vehicleId)).map(r=><div className="tm-sharing-row" key={r.id}><span>הזמנה לרכב משותף</span><button type="button" disabled={pending||!name.trim()} onClick={()=>request(r)}>בקשת גישה</button></div>)}</>:null}
        {(myRequests.rows??[]).map(r=><div className="tm-sharing-row" key={r.id}><span>בקשה ממתינה לאישור · {r.displayName}</span><button type="button" disabled={pending} onClick={()=>void perform(()=>removeShareRequest(db,r.id),"הבקשה בוטלה.")}>ביטול</button></div>)}
        {(myMemberships.rows??[]).map(r=><div className="tm-sharing-row" key={r.id}><span>{vehicleLabel(vehicles.find(v=>v.sharedAccess?.id===r.id)??{make:"רכב",model:"משותף"})} · גישה מאושרת</span><div>{vehicles.some(v=>v.sharedAccess?.id===r.id)?<button type="button" disabled={pending} onClick={()=>void perform(async()=>{const car=vehicles.find(v=>v.sharedAccess?.id===r.id);if(!car)throw Error("הרכב אינו זמין");await setActiveVehicle(car.id);navigate("/");},"הרכב נבחר")}>פתיחת רכב</button>:null}<button type="button" disabled={pending} onClick={()=>{if(window.confirm("לעזוב את הרכב המשותף? הרשומות נשארות ברכב."))void perform(()=>removeShareMember(db,r.id),"עזבת את השיתוף.");}}>עזיבה</button></div></div>)}
        {myMemberships.rows?.length===0&&myRequests.rows?.length===0&&!visibleInvites.length?<p className="tm-vehicle-note">אין הזמנות או רכבים משותפים.</p>:null}
        <Link className="tm-vehicle-chip" to="/settings/vehicles">לרשימת הרכבים</Link>
      </section></>}
      {pending?<p role="status">ממתינים לאישור השרת…</p>:null}
      {notice?<p role="status">{notice}</p>:null}
      {error||[ownerInvites,ownerRequests,ownerMembers,myEmail,myRequests,myMemberships].some(s=>s.error)?<p role="alert" className="tm-vehicle-error">{error||"חלק מנתוני השיתוף לא נטענו. יש לבדוק את החיבור."}</p>:null}
    </div>
  </main>;
}
