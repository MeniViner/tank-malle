import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { Spinner } from "../components/Button";
import { NumericText } from "../components/Fmt";
import { CheckIcon, ChevronEnd, GoogleMark, TabPumpIcon } from "../components/icons";
import { nativeBuild } from "../lib/native/platform";
import signInBrand from "../assets/tank-signin-brand.webp";
import "../entry-design.css";

import { measurementPreference, setMeasurement, subscribeMeasurement, trackUsage } from "../lib/monitoring/usage";

const termsLabel = "קראתי ואני מסכים/ה לתקנון ולמדיניות הפרטיות";
const sharingLabel = "ולשיתוף נתוני שימוש וביצועים עם Google לשיפור האפליקציה";

export function SignIn() {
  const { signIn, signInEmail, signingIn, error } = useAuth();
  const [emailOpen, setEmailOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [credentialsInvalid, setCredentialsInvalid] = useState(false);
  const [consent, setConsent] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [shake, setShake] = useState(false);
  const checkbox = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const consentId = useId();
  const invalidConsent = attempted && !consent;

  const preference = useSyncExternalStore(subscribeMeasurement, measurementPreference, () => false);
  const [firstChoiceOnThisVisit] = useState(preference === null);
  const offerMeasurement = firstChoiceOnThisVisit && preference !== false;
  const measuring = preference === true;
  const viewReported = useRef(false);
  useEffect(() => {
    if (measuring && !viewReported.current) trackUsage('signin_viewed');
    viewReported.current = measuring;
  }, [measuring]);

  function acceptTerms(accepted: boolean, shareUsage = accepted) {
    if (offerMeasurement) {
      // Another tab may have saved an opt-out since this form was rendered.
      const saved = measurementPreference();
      if (saved !== false && saved !== shareUsage) setMeasurement(shareUsage);
    }
    setConsent(accepted);
    setShake(false);
  }

  function submit(withEmail = false) {
    if (submitting.current || signingIn) return;
    if (!consent) {
      setAttempted(true);
      setShake(true);
      checkbox.current?.focus();
      return;
    }
    if (withEmail && (!email.trim() || !password)) {
      setCredentialsInvalid(true);
      return;
    }
    // Keep the actual popup call in this user gesture, including installed Safari.
    submitting.current = true;
    trackUsage('signin_started');
    void (withEmail ? signInEmail(email, password) : signIn()).finally(() => {
      submitting.current = false;
      setPassword("");
    });
  }

  const displayedTermsLabel = nativeBuild ? termsLabel : "קראתי ואני מסכים לתקנון, למדיניות הפרטיות";
  const measurementOption = offerMeasurement && <>
    <label htmlFor={consentId}>{sharingLabel}.</label>{" "}
    <button type="button" className="entry-consent-without" disabled={signingIn}
      onClick={() => { acceptTerms(true, false); checkbox.current?.focus(); }}>אישור ללא מדידה</button>
  </>;

  const consentControls = <>
    <div className={"entry-consent" + (shake ? " entry-consent-shake" : "")}
        onAnimationEnd={() => setShake(false)}>
        <label className="entry-consent-control" htmlFor={consentId}>
          <input ref={checkbox} id={consentId} type="checkbox" data-testid="signin-consent"
            checked={consent} disabled={signingIn} aria-invalid={invalidConsent || undefined}
            aria-label={offerMeasurement ? `${displayedTermsLabel} ${sharingLabel}` : displayedTermsLabel}
            aria-describedby={invalidConsent ? consentId + "-error" : undefined}
            onChange={event => acceptTerms(event.currentTarget.checked)}/>
          <span aria-hidden="true"><CheckIcon size={19}/></span>
        </label>
        <div className={"entry-consent-copy" + (offerMeasurement ? " entry-consent-choice" : "")}>
          {nativeBuild ? <>
            <label htmlFor={consentId}>קראתי ואני מסכים/ה</label>{" "}
            <Link to="/legal/terms">לתקנון</Link>{" "}
            <Link to="/legal/privacy">ולמדיניות הפרטיות</Link>
            {offerMeasurement && <>{" "}{measurementOption}</>}
          </> : <>
            <div className="entry-consent-legal">
              <label htmlFor={consentId}>קראתי ואני מסכים</label>{" "}
              <Link to="/legal/terms">לתקנון</Link><span className="entry-consent-comma">,</span>{" "}
              <Link to="/legal/privacy">למדיניות הפרטיות</Link>
            </div>
            {offerMeasurement && <div className="entry-consent-measurement">{measurementOption}</div>}
          </>}
        </div>
      </div>
      {invalidConsent ? <p id={consentId + "-error"} data-testid="signin-consent-error" className="entry-error" role="alert">
        צריך לסמן את התיבה כדי להמשיך
      </p> : null}
  </>;
  return <main className={`entry-page entry-signin${nativeBuild ? "" : " entry-signin-dashboard"}`} data-testid="signin">
    {nativeBuild ? <>
      <div className="entry-brand"><span className="entry-brand-mark"><TabPumpIcon size={22}/></span><span>טנק מלא</span></div>
      <h1 className="entry-signin-title" data-testid="signin-title">כל מה שהרכב עולה. במקום אחד.</h1>
      <p className="entry-intro">דלק או חשמל, טיפולים, ביטוח וטסט; צריכה אמיתית ותזכורות. לרכב פרטי ולרכב של העסק, גם בלי קליטה.</p>
      <div className="entry-signin-space"/>
    </> : <header className="entry-signin-hero">
      <SignInGauge />
      <div className="entry-brand"><img src={signInBrand} width="44" height="44" alt=""/><span>טנק מלא</span></div>
      <h1 className="entry-signin-title" data-testid="signin-title">כמה הרכב <span>באמת עולה?</span></h1>
      <p className="entry-intro">מדלק וחניה ועד ביטוח וטיפולים.</p>
    </header>}
    <form className="entry-signin-form" noValidate onSubmit={event => { event.preventDefault(); submit(emailOpen); }}>
      {nativeBuild ? consentControls : <h2 className="entry-signin-heading" data-testid="signin-heading">כניסה לחשבון</h2>}
      <div className={nativeBuild ? "entry-signin-native-actions" : "entry-signin-actions"}>
      <button type={emailOpen ? "button" : "submit"} onClick={emailOpen ? () => submit() : undefined} className="entry-google" data-testid="signin-google" disabled={signingIn} aria-busy={signingIn || undefined}>
        {signingIn ? <Spinner/> : <GoogleMark size={22}/>}
        <span>{signingIn ? "מתחברים…" : <>{nativeBuild ? "התחברות עם" : "כניסה עם"} <bdi dir="ltr">Google</bdi></>}</span>
      </button>
      <button type="button" className="entry-email-toggle" data-testid="signin-email-toggle" aria-expanded={emailOpen} aria-controls={consentId + "-email"} disabled={signingIn}
        onClick={() => { setEmailOpen(open => !open); setPassword(""); setCredentialsInvalid(false); }}>
        {emailOpen ? "סגירת כניסה באימייל" : nativeBuild ? "התחברות עם אימייל וסיסמה" : "כניסה עם אימייל וסיסמה"}
        {!nativeBuild && <span aria-hidden="true"><ChevronEnd size={16}/></span>}
      </button>
      {emailOpen ? <div id={consentId + "-email"} className="entry-email-fields">
        <label>אימייל<input type="email" name="email" dir="ltr" autoComplete="username" autoCapitalize="none" spellCheck={false} value={email} disabled={signingIn}
          onChange={event => { setEmail(event.currentTarget.value); setCredentialsInvalid(false); }}/></label>
        <label>סיסמה<input type="password" name="password" dir="ltr" autoComplete="current-password" value={password} disabled={signingIn}
          onChange={event => { setPassword(event.currentTarget.value); setCredentialsInvalid(false); }}/></label>
        {credentialsInvalid ? <p className="entry-error" role="alert">יש להזין אימייל וסיסמה.</p> : null}
        <button type="submit" className="entry-email-submit" data-testid="signin-email-submit" disabled={signingIn}>{signingIn ? "מתחברים…" : "כניסה"}</button>
        <p className="entry-trust">לחשבון קיים עם סיסמה. אפשר גם להמשיך עם Google.</p>
      </div> : null}
      {error ? <p data-testid="signin-auth-error" className="entry-error" role="alert"><NumericText>{error}</NumericText></p> : null}
      <p className="entry-trust">{!nativeBuild && <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3.75" y="7" width="8.5" height="6.5" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>} הנתונים נשמרים בחשבון שלכם.</p>
      </div>
      {!nativeBuild && <div className="entry-signin-footer">{consentControls}</div>}
    </form>
  </main>;
}

const gaugeTicks = Array.from({length:23},(_,index)=>({angle:-142+index*13,major:index%4===0}));
function SignInGauge(){
  return <svg className="entry-signin-gauge" viewBox="0 0 200 200" aria-hidden="true">
    <circle cx="100" cy="100" r="76" fill="none" stroke="#b39b62" opacity=".19"/>
    <circle cx="100" cy="100" r="65" fill="none" stroke="#b39b62" opacity=".12"/>
    {gaugeTicks.map(({angle,major})=><path key={angle} d={`M100 7v${major ? 12 : 5}`} stroke={angle < -5 ? "#daba63" : "#8d7d56"} strokeWidth={major?2:1} opacity={angle < -5 ? .48 : .27} transform={`rotate(${angle} 100 100)`}/>)}
    <path d="m94 101 57-66-43 75z" fill="#e0ac44" opacity=".62"/><circle cx="100" cy="104" r="8.5" fill="#282216" stroke="#d4a33c" strokeWidth="2.2"/>
  </svg>;
}
