import { useEffect, useRef, useState, type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { useLocation, useNavigate, Link } from "react-router-dom";
import { collection, doc, getDocFromServer, query, where } from "firebase/firestore";
import { useAuth } from "../context/AuthContext";
import { useData } from "../context/DataContext";
import { useAccountScope } from "../components/account/useAccountScope";
import { ScreenHeader } from "../components/AppHeader";
import { db } from "../lib/firebase";
import { vehicleLabel } from "../lib/format";
import { CarIcon, ChevronDown, ChevronStart, ClockIcon, PlusIcon, ShieldIcon, UsersIcon } from "../components/icons";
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
  const {vehicles, demo, ready, setActiveVehicle} = useData();
  const native = Capacitor.isNativePlatform();
  const uid = user?.uid ?? "";
  const location = useLocation(), navigate = useNavigate();
  const captureScope = useAccountScope(uid);
  const token = new URLSearchParams(location.search).get("invite");
  const selected = new URLSearchParams(location.search).get("vehicle");
  const owned = vehicles.filter(v=>!v.sharedAccess&&!v.archived&&!v.deletionPending);
  const [vehicleId,setVehicleId]=useState(selected&&owned.some(v=>v.id===selected)?selected:owned[0]?.id??"");
  const [picked, setPicked] = useState<{query: string; id: string} | null>(null);
  const selectedId = native ? vehicleId : (picked?.query === location.search ? picked.id : selected);
  const target=owned.find(v=>v.id===selectedId)??owned[0];
  const [view, setView] = useState<{search: string; tab: "owner" | "guest"} | null>(null);
  const [composer, setComposer] = useState<{vehicleId: string; query: string} | null>(null);
  const [inviteMode, setInviteMode] = useState<"link" | "email">("link");
  const inviteButton = useRef<HTMLButtonElement>(null);
  const composerTitle = useRef<HTMLHeadingElement>(null);
  const [email,setEmail]=useState("");
  const [name,setName]=useState(user?.displayName?.slice(0,60)??"");
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const [pending,setPending]=useState(false);
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),30000);return()=>window.clearInterval(timer);},[]);
  const [link,setLink]=useState<{token:string;url:string;vehicleId?:string}|null>(null);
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
    const current = captureScope();
    const id=await createShareInvite(db,{ownerUid:uid,vehicleId:target.id},direct?email:undefined);
    if (!current()) return;
    setLink({token:id,url:inviteLink(id),vehicleId:target.id});if(direct)setEmail("");
  },direct?"נוצרה הזמנה לחשבון עם הדוא״ל הזה. לא נשלחה הודעת דוא״ל.":"הקישור מוכן לשיתוף למשך 7 ימים.");};
  const request=(invite:VehicleShareInvite)=>void perform(()=>requestSharedVehicle(db,invite,uid,name),native ? "הבקשה נשלחה. עדיין אין גישה עד שבעל הרכב יאשר." : "בקשת הגישה נשלחה.");
  const activeInvites=(ownerInvites.rows??[]).filter(r=>r.vehicleId===target?.id&&r.expiresAt.toMillis()>now);
  const requests=(ownerRequests.rows??[]).filter(r=>r.vehicleId===target?.id);
  const members=(ownerMembers.rows??[]).filter(r=>r.vehicleId===target?.id);
  const emailInvites=(myEmail.rows??[]).filter(r=>r.ownerUid!==uid&&r.expiresAt.toMillis()>now);
  const linked= incoming?.token===token ? incoming.invite:null;
  const visibleInvites=[...(linked&&linked.ownerUid!==uid?[linked]:[]),...emailInvites.filter(r=>r.id!==linked?.id)];
  if (!native) {
    const guestView = (view?.search === location.search && view.tab) || (token || ready && !target ? "guest" : "owner");
    const composing = guestView === "owner" && Boolean(composer && composer.vehicleId === target?.id && composer.query === location.search && !demo);
    const webLink = link?.vehicleId === target?.id ? link : null;
    const linkedNow = linked && linked.expiresAt.toMillis() > now ? linked : null;
    const received = [...(linkedNow && linkedNow.ownerUid !== uid ? [linkedNow] : []), ...emailInvites.filter(r => r.id !== linkedNow?.id)];
    const waiting = myRequests.rows ?? [];
    const grants = myMemberships.rows ?? [];
    const fresh = received.filter((r, i) => {
      const matches = (q: {ownerUid: string; vehicleId: string}) => q.ownerUid === r.ownerUid && q.vehicleId === r.vehicleId;
      return received.findIndex(matches) === i && !waiting.some(matches) && !grants.some(matches);
    });
    const guestLoading = Boolean(!myRequests.rows && !myRequests.error || !myMemberships.rows && !myMemberships.error ||
      user?.emailVerified && user.email && !myEmail.rows && !myEmail.error);
    const guestError = myRequests.error || myMemberships.error || myEmail.error;
    const inviteChecking = Boolean(token && /^[A-Za-z0-9_-]{1,128}$/.test(token) && incoming?.token !== token);
    const changeTab = (tab: "owner" | "guest") => {
      setView({search: location.search, tab});
      setNotice(""); setError("");
    };
    const exitComposer = () => {
      setComposer(null); setLink(null); setEmail(""); setNotice(""); setError("");
      requestAnimationFrame(() => inviteButton.current?.focus());
    };
    const copyLink = (url: string) => {
      setError(""); setNotice("");
      if (!navigator.clipboard) { setError("אפשר לסמן ולהעתיק את הקישור ידנית."); return; }
      void navigator.clipboard.writeText(url).then(() => setNotice("הקישור הועתק"),
        () => setError("אפשר לסמן ולהעתיק את הקישור ידנית."));
    };
    const linkField = webLink ? <div className="vs-link">
      <input aria-label="קישור להזמנה" readOnly value={webLink.url} dir="ltr" onFocus={e => e.currentTarget.select()}/>
      <button className="vs-button" type="button" onClick={() => copyLink(webLink.url)}>העתקה</button>
    </div> : null;
    return <main className="vs-page pb-safe pt-safe" dir="rtl">
      <div className="vs-wrap">
        <header className="vs-top">
          {composing ? <button className="vs-back" type="button" disabled={pending} onClick={exitComposer}><ChevronStart size={17} className="rotate-180"/>חזרה לשיתוף</button> :
            <Link className="vs-back" to="/settings/vehicles"><ChevronStart size={17} className="rotate-180"/>לרשימת הרכבים</Link>}
          <span className="vs-brand"><span><CarIcon size={16}/></span>טנק מלא</span>
        </header>
        <div className="vs-heading">
          <svg className="vs-road" viewBox="0 0 120 80" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M-5 65C23 76 30 60 50 37L74 11C85 0 96 3 119 8M-5 78c33 6 42-15 60-35L80 19c8-8 18-4 39 0"/><circle cx="75" cy="10" r="5" fill="currentColor" stroke="none"/>
          </svg>
          <h1 ref={composerTitle} tabIndex={composing ? -1 : undefined}>{composing ? "הזמנה לשיתוף" : "שיתוף רכב"}</h1>
          <p>{composing && target ? <><bdi>{vehicleLabel(target)}</bdi> · רכב בבעלותך</> : "היומן של אותו רכב, עם מי שבחרת לשתף."}</p>
        </div>
        {demo ? <p className="vs-info">שיתוף זמין בחשבון אמיתי בלבד.</p> : composing && target ?
          <form className="vs-card vs-composer" onSubmit={e => { e.preventDefault(); create(inviteMode === "email"); }}>
            <fieldset>
              <legend>איך להזמין?</legend>
              <label className="vs-choice" data-selected={inviteMode === "link"}>
                <ShareIcon kind="link"/><span><strong>קישור לשיתוף</strong><small>תקף ל־7 ימים. משתפים אותו בעצמך.</small></span>
                <input type="radio" name="sharing-invite-mode" checked={inviteMode === "link"} disabled={pending}
                  onChange={() => {setInviteMode("link"); setLink(null); setNotice(""); setError("");}}/>
              </label>
              <label className="vs-choice" data-selected={inviteMode === "email"}>
                <ShareIcon kind="mail"/><span><strong>הזמנה לפי כתובת דוא״ל</strong><small>מופיעה באפליקציה בחשבון המאומת. לא נשלח מייל.</small></span>
                <input type="radio" name="sharing-invite-mode" checked={inviteMode === "email"} disabled={pending}
                  onChange={() => {setInviteMode("email"); setLink(null); setNotice(""); setError("");}}/>
              </label>
            </fieldset>
            {inviteMode === "email" ? <label className="vs-field">כתובת דוא״ל
              <input type="email" dir="ltr" maxLength={254} required value={email} onChange={e => setEmail(e.target.value)}
                placeholder="name@example.com" autoComplete="email"/>
            </label> : null}
            <p className="vs-info"><ShieldIcon size={17}/>הזמנה לא נותנת גישה. רק אחרי שבעל הרכב מאשר את הבקשה אפשר לפתוח את הרכב.</p>
            {inviteMode === "link" && linkField ? linkField : <button className="vs-button vs-primary" type="submit"
              disabled={pending || inviteMode === "email" && !email.trim()}><ShareIcon kind={inviteMode === "link" ? "link" : "mail"}/>
              {inviteMode === "link" ? "יצירת קישור" : "יצירת הזמנה"}
            </button>}
          </form> : <>
          <div className="vs-segments" role="group" aria-label="סוג השיתוף">
            <button type="button" aria-pressed={guestView === "owner"} disabled={pending} onClick={() => changeTab("owner")}>רכבים שלי</button>
            <button type="button" aria-pressed={guestView === "guest"} disabled={pending} onClick={() => changeTab("guest")}>שיתפו איתי</button>
          </div>
          {guestView === "owner" ? target ? <>
            <section className="vs-owner" aria-label="הרכב שנבחר">
              <label className="vs-picker"><span className="vs-icon"><CarIcon size={22}/></span><span>
                <small>הרכב שנבחר</small><select value={target.id} disabled={pending} onChange={e => {
                  setPicked({query:location.search, id:e.target.value}); setLink(null); setEmail(""); setNotice(""); setError("");
                }}>{owned.map(v => <option key={v.id} value={v.id}>{vehicleLabel(v)}</option>)}</select></span><ChevronDown size={17}/>
              </label>
              <p>רק אחרי אישור שלך תהיה לשותפים גישה לרכב.</p>
              <button ref={inviteButton} className="vs-button vs-primary" type="button" disabled={pending} onClick={() => {
                setInviteMode("link"); setLink(null); setEmail(""); setNotice(""); setError(""); setComposer({vehicleId:target.id, query:location.search});
                requestAnimationFrame(() => composerTitle.current?.focus());
              }}><PlusIcon size={16}/>הזמנה לשיתוף</button>
              <details className="vs-permissions"><summary><ShieldIcon size={17}/>מה השותפים יוכלו לראות ולערוך?<ChevronDown size={15}/></summary>
                <p>השותפים יוכלו לקרוא ולערוך את נתוני הרכב, כולל מקומות וזמני תדלוק, יומן, פרטי רישוי וביטוח והוצאות. רק בעל הרכב מנהל הרשאות ומוחק את הרכב. הגישה אינה נפתחת בלי אישור שלך.</p>
              </details>
            </section>
            <section className="vs-card" aria-label="בקשות גישה">
              <div className="vs-card-title"><h2>בקשות גישה</h2>{ownerRequests.rows && <span className="vs-pill" data-tone="pending">{requests.length} {requests.length === 1 ? "ממתינה" : "ממתינות"}</span>}</div>
              <ShareRows loading={ownerRequests.rows === null} failed={ownerRequests.error} empty={requests.length === 0} label="בקשות" emptyLabel="אין בקשות ממתינות.">
                {requests.map(r => <div className="vs-action-row" key={r.id}>
                  <div className="vs-person"><span className="vs-avatar" aria-hidden="true">{Array.from(r.displayName.trim())[0] || "?"}</span>
                    <span><strong><bdi>{r.displayName}</bdi></strong><small>בקשת גישה לרכב</small></span></div>
                  <div className="vs-actions"><button className="vs-button vs-primary" type="button" disabled={pending}
                    onClick={() => void perform(() => approveShareRequest(db, uid, r.id), "הגישה אושרה.")}>אישור</button>
                  <button className="vs-button" type="button" disabled={pending}
                    onClick={() => void perform(() => removeShareRequest(db, r.id), "הבקשה נדחתה.")}>דחייה</button></div>
                </div>)}
              </ShareRows>
            </section>
            <div className="vs-folds" key={target.id}>
              <details><summary><UsersIcon size={20}/><strong>שותפים עם גישה</strong>{ownerMembers.rows && <span className="vs-pill">{members.length}</span>}<ChevronDown size={16}/></summary>
                <div><ShareRows loading={ownerMembers.rows === null} failed={ownerMembers.error} empty={members.length === 0} label="שותפים" emptyLabel="עדיין אין שותפים.">
                  {members.map(r => <div className="vs-action-row" key={r.id}><strong><bdi>{r.displayName}</bdi></strong>
                    <button className="vs-button" type="button" disabled={pending} onClick={() => {
                      if (window.confirm("להסיר את הגישה לרכב? ההיסטוריה תישאר."))
                        void perform(() => removeShareMember(db, r.id), "הגישה הוסרה, ההיסטוריה נשמרה.");
                    }}>הסרה</button></div>)}
                </ShareRows></div>
              </details>
              <details><summary><ShareIcon kind="link"/><strong>הזמנות פעילות</strong>{ownerInvites.rows && <span className="vs-pill">{activeInvites.length}</span>}<ChevronDown size={16}/></summary>
                <div><ShareRows loading={ownerInvites.rows === null} failed={ownerInvites.error} empty={activeInvites.length === 0} label="הזמנות" emptyLabel="אין הזמנות פעילות.">
                  {activeInvites.map(r => <div className="vs-action-row" key={r.id}><span><bdi>{r.kind === "link" ? "קישור שיתוף" : r.email}</bdi></span><div className="vs-actions">
                    <button className="vs-button" type="button" disabled={pending} onClick={() => {
                      setNotice(""); setError(""); setLink({token:r.id, url:inviteLink(r.id), vehicleId:target.id});
                    }}>קישור</button>
                    <button className="vs-button" type="button" disabled={pending} onClick={() => void perform(async () => {
                      await revokeShareInvite(db, r.id); setLink(previous => previous?.token === r.id ? null : previous);
                    }, "ההזמנה בוטלה.")}>ביטול</button></div></div>)}
                </ShareRows>
                {webLink && activeInvites.some(r => r.id === webLink.token) ? linkField : null}</div>
              </details>
            </div>
          </> : !ready ? <p role="status" className="vs-info">טוענים רכבים…</p> : <p className="vs-info">אין רכב פעיל בבעלותך. אפשר לקבל גישה לרכב משותף גם בלי להוסיף רכב משלך.</p>
            : <>
              {inviteChecking ? <p role="status" className="vs-info">בודקים את ההזמנה…</p> : token && !linkedNow ?
                <p role="alert" className="vs-info vs-error">הקישור אינו זמין, פג תוקף או אינו מיועד לחשבון הזה.</p> : null}
              {guestLoading ? <p role="status" className="vs-info">טוענים נתוני שיתוף…</p> : null}
              {!guestLoading && !guestError && fresh.map(r => <section className="vs-card" key={r.id}>
                <ShareHeading icon="mail" title="הזמנה לרכב משותף" state="הזמנה חדשה"/>
                <p>שליחת בקשה לא פותחת גישה. בעל הרכב צריך לאשר אותה.</p>
                <label className="vs-field">השם שיוצג לשותפים ולצד רשומות חדשות
                  <input maxLength={60} value={name} onChange={e => setName(e.target.value)} autoComplete="name"/>
                </label>
                <p className="vs-attribution">שם היוצר נשמר בהיסטוריה גם אחרי ביטול הגישה. במחיקת החשבון תווית השם תוסר, והרשומה תישאר אצל בעל הרכב.</p>
                <button className="vs-button vs-primary" type="button" disabled={pending || !name.trim()} onClick={() => request(r)}><ShareIcon kind="key"/>בקשת גישה</button>
              </section>)}
              {waiting.map(r => <section className="vs-card" key={r.id}>
                <ShareHeading icon="clock" title="בקשה לרכב משותף" state="ממתינה לאישור"/>
                <p>בקשה ממתינה לאישור · <bdi>{r.displayName}</bdi></p>
                <button className="vs-button vs-plain" type="button" disabled={pending}
                  onClick={() => void perform(() => removeShareRequest(db, r.id), "הבקשה בוטלה.")}>ביטול הבקשה</button>
              </section>)}
              {grants.map(r => {
                const car = vehicles.find(v => v.sharedAccess?.id === r.id);
                return <section className="vs-card" key={r.id}>
                  <ShareHeading icon="car" title={car ? vehicleLabel(car) : "רכב משותף"} state="גישה מאושרת" approved/>
                  <div className="vs-grant-actions">
                    {car ? <button className="vs-button vs-primary" type="button" disabled={pending} onClick={() => void perform(async () => {
                      const current = captureScope();
                      await setActiveVehicle(car.id);
                      if (current()) navigate("/");
                    }, "הרכב נבחר")}><ChevronStart size={18}/>פתיחת רכב</button> :
                      <p className="vs-attribution">{ready ? "הרכב אינו זמין לפתיחה כרגע." : "טוענים את הרכב…"}</p>}
                    <details className="vs-manage"><summary>ניהול גישה</summary>
                      <button className="vs-button" type="button" disabled={pending} onClick={() => {
                        if (window.confirm("לעזוב את הרכב המשותף? הרשומות נשארות ברכב."))
                          void perform(() => removeShareMember(db, r.id), "עזבת את השיתוף.");
                      }}>עזיבה</button>
                    </details>
                  </div>
                </section>;
              })}
              {!token && !guestLoading && !guestError && !fresh.length && !waiting.length && !grants.length ? <p className="vs-info">אין הזמנות או רכבים משותפים.</p> : null}
              {grants.length > 0 ? <p className="vs-info"><ShieldIcon size={17}/>אפשר לעזוב רכב משותף. הרשומות שכבר הוספת נשארות ביומן הרכב.</p> : null}
            </>}
        </>}
        <p role="status" className="vs-feedback" hidden={!pending && !notice}>{pending ? "ממתינים לאישור השרת…" : notice}</p>
        {error || (!demo && (guestView === "guest" && guestError || guestView === "owner" && !composing && [ownerInvites,ownerRequests,ownerMembers].some(s => s.error))) ?
          <p role="alert" className="vs-feedback vs-error">{error || "חלק מנתוני השיתוף לא נטענו. יש לבדוק את החיבור."}</p> : null}
      </div>
    </main>;
  }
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

function ShareRows({loading, failed, empty, label, emptyLabel, children}: {
  loading: boolean; failed: boolean; empty: boolean; label: string; emptyLabel: string; children: ReactNode;
}) {
  if (failed) return <p>לא ניתן לטעון {label} כרגע.</p>;
  if (loading) return <p role="status">טוענים {label}…</p>;
  return empty ? <p>{emptyLabel}</p> : <>{children}</>;
}

type ShareGlyph = "mail" | "clock" | "car" | "link" | "key";
function ShareHeading({icon, title, state, approved}: {icon: ShareGlyph; title: string; state: string; approved?: boolean}) {
  return <div className="vs-card-title vs-guest-title">
    <span className="vs-icon"><ShareIcon kind={icon}/></span><h2><bdi>{title}</bdi></h2>
    <span className="vs-pill" data-tone={approved ? "approved" : "pending"}>{state}</span>
  </div>;
}

function ShareIcon({kind}: {kind: ShareGlyph}) {
  if (kind === "car") return <CarIcon size={18}/>;
  if (kind === "clock") return <ClockIcon size={18}/>;
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {kind === "mail" ? <path d="M3 5h18v14H3z M3 6l9 7 9-7"/> : kind === "link" ?
      <path d="M10 13a5 5 0 0 0 7 0l3-3a4 4 0 0 0-6-6l-2 2m2 5a5 5 0 0 0-7 0l-3 3a4 4 0 0 0 6 6l2-2"/> :
      <path d="M15.5 3a5.5 5.5 0 0 0-5 7.8L3 18.3V22h4v-2.5h2.5V17l3.7-3.7a5.5 5.5 0 1 0 2.3-10.3z"/>}
  </svg>;
}
