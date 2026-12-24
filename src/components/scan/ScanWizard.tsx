import { bits } from '../../lib/scan/sampleStats';
import { measure } from '../../lib/scan/diagnostics';
import { useRef, useState, useEffect, useId, useLayoutEffect } from 'react';
import type { Diagnostic } from '../../lib/scan/confirmation';
import { useAuth } from '../../context/AuthContext';
import { getConsoleAccess } from '../../lib/ownerConsole';
import { cloudPilot, ownerCloudBuild } from '../../lib/scan/cloudPilot';
import { Sheet } from '../Sheet';
import { CheckIcon, GaugeIcon, InfoIcon, PencilIcon, PumpIcon } from '../icons';
import { PhotoReader, type PhotoReaderControls } from './PhotoReader';
import { acceptScanReading, type AcceptedScanDraft, type ScanDraft, type ScanField } from '../../lib/scan/draft';
import type { Accept, DisplayKind, DisplayReading, ScanContext } from '../../lib/scan/engine';
import { loadScanAccept, type ScanAttempt } from '../../lib/scan/samples';
import { Money, NumRun } from '../Fmt';
import type { PhotoMetadata } from '../../lib/scan/photoMetadata';

type ScanWizardProps = {
  initial:ScanDraft;protectedFields:readonly ScanField[];onClose:()=>void;
  onApply:(draft:ScanDraft,acceptedFields:readonly ScanField[])=>void;
  onDiagnostic?:(event:Diagnostic)=>void;
  onManual:(kind:DisplayKind)=>void;
  /** Last odometer and tank capacity: what the reader may use to choose between rows. */
  context?:ScanContext;
  /**
   * Records attempts after opt-in. `labelable` is false when the display's numbers were
   * already typed by hand: the reading is not applied, so the saved numbers say nothing about it.
   */
  onAttempt?:(attempt:ScanAttempt,labelable:boolean)=>void;
  /** EXIF time and position of a photo chosen from the device. */
  onPhotoMetadata?:(metadata:PhotoMetadata,kind:DisplayKind,live?:boolean)=>void;
};

const FIELDS:Record<ScanAttempt['kind'],readonly ScanField[]>={pump:['total','liters'],odometer:['odometer']};

export function ScanWizard({ onDiagnostic,initial,protectedFields,onClose,onApply,onManual,context,onAttempt,onPhotoMetadata }: ScanWizardProps) {
  const { user, isAdmin } = useAuth();
  const [ownerUid, setOwnerUid] = useState<string | null>(null);
  useEffect(() => {
    if (!ownerCloudBuild || !user?.emailVerified || !isAdmin) return;
    let live = true;
    void user.getIdTokenResult().then(async token => {
      if (token.signInProvider === 'google.com' && await getConsoleAccess(user.uid) && live) setOwnerUid(user.uid);
    }).catch(() => {});
    return () => { live = false; };
  }, [user, isAdmin]);
  const cloudEnabled = cloudPilot || Boolean(ownerCloudBuild && user && isAdmin && user.uid === ownerUid);
  const [accept,setAccept]=useState<Partial<Accept>|null>(null);
  // Scanning always shares samples (terms §3, privacy §6): there is no switch. Someone who does not
  // want that types the numbers in the form instead. The explanation sits behind a small icon.
  const [infoOpen, setInfoOpen] = useState(false);
  const sampleDisclosure = useId();
  useEffect(()=>{let live=true;void loadScanAccept().then(value=>{if(live)setAccept(value);});return()=>{live=false;};},[]);
  function attempt(entry:ScanAttempt) {
    const mask=FIELDS[entry.kind].reduce((n,k)=>protectedFields.includes(k)?n|bits[k]:n,0);
    onAttempt?.({...entry,protected:mask},mask===0);
  }
  const currentStep=useRef<HTMLButtonElement>(null);
  const reader=useRef<PhotoReaderControls>(null);
  const session=useRef<AcceptedScanDraft>({draft:{...initial},acceptedFields:[]});
  const closed=useRef(false);
  const [step,setStep]=useState(0),[live,setLive]=useState(false);
  const [pump,setPump]=useState<{total:string;liters:string}|null>(null);
  useLayoutEffect(()=>{closed.current=false;return()=>{closed.current=true;};},[]);
  useEffect(()=>{currentStep.current?.focus({preventScroll:true});},[step]);
  function close() {
    if(closed.current)return;
    closed.current=true;
    const {draft,acceptedFields}=session.current;
    if(acceptedFields.length){measure("applied",acceptedFields.length);onApply(draft,acceptedFields);}else onClose();
  }
  function read(values:DisplayReading,fromCamera:boolean) {
    if(closed.current)return;
    // Preserve human-authored values. The ordinary fill-up form is the single
    // place to review/correct numbers and explicitly save a record.
    session.current=acceptScanReading(session.current,values,protectedFields);
    if('total' in values){setPump(values);setLive(fromCamera);setStep(1);}else close();
  }
  function backToPump() { setStep(0); setLive(false); }
  function back() {
    if (reader.current?.closeCamera()) return;
    if (step === 1) backToPump();
    else close();
  }
  return <Sheet open onClose={close} onBack={back} title="תדלוק בשני צילומים" className="scan-sheet">
    <nav className="scan-steps" aria-label="שלבי הוספת תדלוק">
      {['משאבה','קילומטראז׳'].map((name, i) => {
        const active = step === i;
        const Icon = i === 0 ? PumpIcon : GaugeIcon;
        return <button key={name} type="button" ref={active ? currentStep : undefined}
          aria-current={active ? 'step' : undefined}
          aria-label={active ? name : i === 0 ? 'חזרה למשאבה' : 'דילוג לקילומטראז׳'}
          onClick={() => { if (!active) { setLive(false); setStep(i); } }}>
          <Icon size={17}/>{name}
        </button>;
      })}
    </nav>
    {step === 1 ? <div className="scan-success" role="status">{pump && <><CheckIcon size={15}/>
      <span>המשאבה נקראה</span><Money value={Number(pump.total)}/> · <span className="tm-number-with-unit"><NumRun>{pump.liters}</NumRun><span className="unit">ליטר</span></span>
      </>}
      <span>עכשיו צלמו את מד המרחק ברכב או בחרו תמונה שלו מהגלריה</span>
    </div> : null}
    <PhotoReader onDiagnostic={onDiagnostic} cloudEnabled={cloudEnabled} key={JSON.stringify([step,user?.uid])} kind={step===0?'pump':'odometer'} autoOpen={live} onRead={read} onPhotoMetadata={onPhotoMetadata} context={context} onAttempt={onAttempt ? attempt : undefined} accept={accept} controlsRef={reader}/>
    <div className="scan-footer">
      <button type="button" onClick={() => { reader.current?.manual(); close(); onManual(step === 0 ? 'pump' : 'odometer'); }}>
        <PencilIcon size={15}/>מילוי ידני
      </button>
      {onAttempt || cloudEnabled ? <button type="button" aria-label="על שיתוף דוגמאות לשיפור הזיהוי" aria-expanded={infoOpen} aria-controls={sampleDisclosure}
        onClick={() => setInfoOpen(open => !open)}><InfoIcon size={16}/></button> : null}
    </div>
    {infoOpen ? <div id={sampleDisclosure} role="note" className="scan-disclosure">
      {onAttempt && <p>דוגמאות מהצילום, תוצאות הזיהוי והמספרים ששמרתם נשלחים ל־Firebase של Google ומשויכים לחשבון לשיפור הזיהוי. הדוגמאות כוללות חיתוכי ספרות או תמונה מוקטנת.</p>}
      {cloudEnabled && <p>לקריאת ספרות, חיתוך הצג עשוי להישלח ל־Google Gemini.</p>}
    </div> : null}
  </Sheet>;
}
