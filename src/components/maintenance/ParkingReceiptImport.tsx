import { useEffect, useRef, useState } from 'react';
import { Sheet } from '../Sheet';
import { Button } from '../Button';
import { Field } from '../Field';
import { CivilDateField } from '../CivilDateField';
import { parseCivilDay, formatCivilDay } from '../../lib/civilDate';
import { localDay } from '../../lib/maintenance/model';
import { parseParkingReceipt, receiptFields, type ParkingReceipt } from '../../lib/maintenance/parking';
import { useAppUpdateBlocker } from '../../hooks/useAppUpdateBlocker';
import { trackUsage } from '../../lib/monitoring/usage';

export default function ParkingReceiptImport({onClose,onApply}: {onClose:()=>void;onApply:(value:ParkingReceipt)=>void}) {
  const [text,setText]=useState(''),[candidate,setCandidate]=useState<ParkingReceipt|null>(null);
  const [day,setDay]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [preview,setPreview]=useState<string|null>(null);
  useAppUpdateBlocker(busy);
  const controller=useRef<AbortController|null>(null);
  const generation=useRef(0);
  useEffect(()=>()=>{generation.current++;controller.current?.abort();},[]);
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
  const reset=()=>{generation.current++;controller.current?.abort();setCandidate(null);setDay('');setError('');setBusy(false);};
  const parse=(value:string)=>{
    const fields=parseParkingReceipt(value);
    setCandidate(fields);setDay(formatCivilDay(fields.day));
  };
  async function read(file:File|undefined,kind:'image'|'pdf') {
    if(!file)return;
    reset();setText('');setPreview(null);
    if(kind==='image'&&(!/^image\/(jpeg|png|webp)$/i.test(file.type)||file.size>12_000_000)){setError('בחרו תמונת JPEG, PNG או WebP עד 12 MB.');return;}
    setPreview(kind==='image'?URL.createObjectURL(file):null);setBusy(true);
    trackUsage('parking_receipt_started');
    const token=generation.current;
    const abort=new AbortController();controller.current=abort;
    try {
      const value=kind==='pdf' ? await (await import('../../lib/import/receiptPdf')).extractReceiptPdf(file,abort.signal) :
        await (await import('../../lib/maintenance/parkingOcr')).extractParkingPhoto(file,abort.signal);
      if(token!==generation.current)return;
      setText(value);parse(value);
    } catch(e) {if(token===generation.current){setError(e instanceof Error?e.message:'לא ניתן לקרוא את הקבלה');trackUsage('parking_receipt_failed');}}
    finally{if(token===generation.current)setBusy(false);}
  }
  const patch=(value:Partial<ParkingReceipt>)=>setCandidate(previous=>previous?{...previous,...value}:null);
  const sourceInput=(label:string,kind:'image'|'pdf',camera=false)=><label className="tm-button tm-button-line">
    {label}<input className="sr-only" aria-label={label} type="file" accept={kind==='image'?'image/jpeg,image/png,image/webp':'application/pdf,.pdf'}
      capture={camera?'environment':undefined} disabled={busy} onChange={e=>{void read(e.target.files?.[0],kind);e.target.value='';}}/>
  </label>;
  return <Sheet open onClose={onClose} title="סריקת קבלת חניה">
    <div className="flex flex-col gap-3" data-testid="parking-receipt">
      <p className="care-quiet-note">הקריאה מתבצעת במכשיר, בעברית ובאנגלית. תמונה או מסמך לא נשלחים ולא נשמרים ביומן. תמיד בדקו את הסכום והתאריך.</p>
      <div className="grid grid-cols-2 gap-2">{sourceInput('צילום קבלה','image',true)}{sourceInput('בחירת תמונה','image')}{sourceInput('בחירת PDF','pdf')}</div>
      {preview?<img src={preview} alt="הקבלה שנבחרה" className="max-h-48 w-full object-contain rounded-md"/>:null}
      {busy?<><p role="status">קוראים את הקבלה במכשיר…</p><Button variant="ghost" onClick={reset}>ביטול קריאה</Button></>:null}
      <details open={!preview&&!busy&&!candidate?true:undefined}><summary>טקסט הקבלה</summary>
        <label className="flex flex-col gap-2"><span className="sr-only">טקסט הקבלה</span><textarea aria-label="טקסט הקבלה" data-testid="parking-receipt-text" dir="auto" rows={5} maxLength={100000} value={text} disabled={busy} onChange={e=>{reset();setText(e.target.value);}}/></label>
        <Button variant="line" disabled={busy||!text.trim()} onClick={()=>{reset();trackUsage('parking_receipt_started');try{parse(text);}catch(e){setError((e as Error).message);trackUsage('parking_receipt_failed');}}}>חילוץ נתונים</Button>
      </details>
      {error?<p role="alert" className="text-danger">{error}</p>:null}
      {candidate?<>
        <p className="care-quiet-note">שדות שלא זוהו נשארו ריקים ולא יחליפו פרטים שכבר הוזנו.</p>
        <Field label="סכום ששולם" inputMode="decimal" suffix="₪" value={candidate.total} onChange={e=>patch({total:e.target.value})}/>
        <CivilDateField label="תאריך הקבלה" draftText={day} onDraftTextChange={setDay}/>
        <Field label="עיר" value={candidate.city} maxLength={120} onChange={e=>patch({city:e.target.value})}/>
        <Field label="חניון / מקום" value={candidate.place} maxLength={120} onChange={e=>patch({place:e.target.value})}/>
        <Button data-testid="parking-receipt-apply" onClick={()=>{
          const value=receiptFields({...candidate,day});
          if((candidate.total.trim()&&!value.total)||(day.trim()&&(!parseCivilDay(day)||value.day>localDay()))){setError('בדקו את הסכום ואת התאריך לפני העברה לטופס.');return;}
          if(!Object.values(value).some(Boolean)){setError('לא זוהו פרטים. אפשר להזין אותם ידנית.');return;}
          onApply(value);
        }}>בדקתי · העברה לטופס</Button>
      </>:null}
      <Button variant="ghost" onClick={onClose}>חזרה לטופס החניה</Button>
    </div>
  </Sheet>;
}
