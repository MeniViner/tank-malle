import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ACCOUNT_ACTIVITY, ACTIVITY_RETURN_STATE } from "../../lib/accountRoutes";
import { useAuth } from "../../context/AuthContext";
import { fullDate, loginMoment, num, price, time } from "../../lib/format";
import { vehicleMoney } from "../../lib/vehicle/format";
import { EXCLUDED_LABEL } from "../../lib/vehicle/ownership";
import { Avatar } from "../Avatar";
import { GroupRow, Pill } from "../DesignPrimitives";
import { Fact, FactsStrip } from "../FactsStrip";
import { NumericText, NumRun } from "../Fmt";
import { ChevronStart, GaugeIcon, ShieldIcon, UserIcon } from "../icons";
import { Sheet } from "../Sheet";
import type { AccountSummary } from "./useAccountSummary";

export function AccountIdentity({ summary }: { summary: AccountSummary }) {
  const { user, isAdmin, previousLoginAt } = useAuth();
  const [identityOpen, setIdentityOpen] = useState(false);
  const location = useLocation(), navigate = useNavigate();
  const activity = new URLSearchParams(location.search).get('sheet') === 'activity';
  const openActivity = () => navigate(ACCOUNT_ACTIVITY, {state:{...location.state, activityEntry:true}});
  const close = () => {
    if (!activity) { setIdentityOpen(false); return; }
    if (location.state?.activityEntry && window.history.state?.idx > 0) navigate(-1);
    else navigate(location.pathname, {replace:true, state:location.state});
  };
  const joined = user?.metadata.creationTime ? new Date(user.metadata.creationTime).getTime() : null;
  const joinedAt = joined !== null && Number.isFinite(joined) ? joined : null;
  const { records, snapshot, liveReady, incomplete, activeVehicle, vehicles } = summary;
  const active = vehicles.filter(vehicle => !vehicle.archived);
  const avgPrice = records && records.unknownFuelCosts === 0 && records.totalLiters > 0
    ? records.fuelCost / records.totalLiters : null;

  return <>
    <button type="button" className="account-identity settings-profile-card" data-testid="settings-profile-card"
      aria-label={`${user?.displayName || "החשבון שלי"}, ${user?.email || ""} · הפעילות שלי`} aria-haspopup="dialog" onClick={openActivity}>
      <span className="account-avatar"><Avatar name={user?.displayName} photoURL={user?.photoURL} size={56} /></span>
      <span className="account-identity-copy">
        <span className="account-name"><NumericText>{user?.displayName || "החשבון שלי"}</NumericText></span>
        <bdi dir="ltr" className="account-email">{user?.email}</bdi>
        {isAdmin ? <Pill><ShieldIcon size={14} />מנהל מערכת</Pill> : null}
      </span>
      <ChevronStart size={18}/><span className="sr-only">פתיחת הפעילות שלי</span>
    </button>
    <section className="account-section"><h2 className="account-section-title">פרטי חשבון</h2><div className="tm-group">
      <GroupRow title="פרטי החשבון" icon={<UserIcon/>} testId="account-identity" onClick={() => setIdentityOpen(true)}/>
      <GroupRow title="הפעילות שלי" icon={<GaugeIcon/>} subtitle="בכל הרכבים, כולל הארכיון" testId="account-activity" onClick={openActivity}/>
    </div></section>
    <Sheet open={identityOpen || activity} onClose={close} title={activity ? 'הפעילות שלי' : 'פרטי החשבון'}>
      <div data-testid="account-summary" className="account-sheet-stack">
        {identityOpen && !activity && <FactsStrip label="פרטי החשבון" testId="account-identity-facts">
          <Fact label="חבר מאז" valueKind="text" value={joinedAt === null ? null : fullDate(joinedAt)} />
          <Fact label="התחברות קודמת" valueKind="text" value={previousLoginAt === undefined ? "טוענים…" : previousLoginAt === null
            ? "זו ההתחברות הראשונה" : `נכנס לאחרונה ${loginMoment(previousLoginAt)}`} muted={previousLoginAt === undefined} />
          {isAdmin ? <Fact label="הרשאות" valueKind="text" value="מנהל מערכת" /> : null}
        </FactsStrip>}
        {activity && <section data-testid="profile-summary" className="account-sheet-stack">
          <p className="account-note">כל הרכבים, כולל הארכיון</p>
          <FactsStrip label="הפעילות שלי בכל הרכבים" testId="account-activity-facts">
            <Fact to="/settings/vehicles" linkState={ACTIVITY_RETURN_STATE} testId="activity-vehicles-link" label="רכבים" value={num(vehicles.length, 0)} sub={vehicles.length > active.length
              ? <><NumRun>{num(active.length, 0)}</NumRun> פעילים · <NumRun>{num(vehicles.length - active.length, 0)}</NumRun> בארכיון</>
              : active.length === 1 ? <NumericText>{active[0].nickname?.trim() || `${active[0].make} ${active[0].model}`.trim()}</NumericText> : undefined} />
            <Fact to="/history?kind=fuel" linkState={ACTIVITY_RETURN_STATE} testId="activity-fuel-link" label="תדלוקים" value={records ? num(records.fillupCount, 0) : null}
              sub={<><NumRun>{records ? num(records.totalLiters, 0) : "—"}</NumRun> ליטר בסך הכול</>} />
            <Fact to="/vehicle?tab=costs" linkState={ACTIVITY_RETURN_STATE} testId="activity-expenses-link" label="סה״כ הוצאה" value={records ? vehicleMoney(Math.round(records.totalCost * 100)) : null}
              sub={records?.unknownCosts ? <><NumRun>{num(records.unknownCosts, 0)}</NumRun> רשומות עם עלות חסרה לא נכללו</>
                : avgPrice !== null ? <>כולל תחזוקה והוצאות · ממוצע דלק <NumRun>{price(avgPrice)}</NumRun> לליטר</>
                  : "רכישות דלק, טיפולים והוצאות פחות החזרים"} />
            {records?.excludedCount ? <Fact to="/history?kind=expense&excluded=1" linkState={ACTIVITY_RETURN_STATE} label={EXCLUDED_LABEL} muted value={vehicleMoney(records.excludedAgorot)} testId="account-excluded"
              sub={<><NumRun>{num(records.excludedCount, 0)}</NumRun> {records.excludedCount === 1 ? "רשומה" : "רשומות"} · מחוץ לסה״כ ההוצאה</>} /> : null}
            <Fact to="/history?kind=mileage" linkState={ACTIVITY_RETURN_STATE} testId="activity-mileage-link" valueTestId="activity-mileage-value"
              label="ק״מ שתועדו" value={records?.distanceKnown ? num(records.totalKm, 0) : null} unit="ק״מ"
              sub={!records ? 'ממתינים לנתוני הרכבים' : records.distanceKnown === 0 ? 'אין מרחק שניתן לחשב מקריאות הק״מ' : records.distanceUnknown
                ? <>מרחק מתועד ב־<NumRun>{num(records.distanceKnown, 0)}</NumRun> מתוך <NumRun>{num(records.distanceKnown + records.distanceUnknown, 0)}</NumRun> רכבים</>
                : 'המרחק שתועד בכל הרכבים'} />
          </FactsStrip>
          <p className="account-note">
            {snapshot ? <>נתוני שאר הרכבים נכונים ל־<NumRun>{time(snapshot.at)}</NumRun>. </> : "טוענים את סיכום החשבון. "}
            {liveReady ? incomplete ? "נתוני הרכב הפעיל כוללים מידע מקומי או שטרם סונכרן." : "הרכב הפעיל מתעדכן בזמן אמת."
              : activeVehicle ? "הרכב הפעיל יוצג לפי תמונת השרת עד השלמת הטעינה." : ""}
          </p>
          {summary.error ? <p role="alert" className="account-error">{summary.error}</p> : null}
          <button type="button" className="account-text-action" disabled={summary.loading || !summary.canRefresh} onClick={summary.refresh}>
            {summary.loading ? "מרעננים…" : "רענון הסיכום"}
          </button>
        </section>}
      </div>
    </Sheet>
  </>;
}
