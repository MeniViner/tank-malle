import { getAI, getGenerativeModel, GoogleAIBackend, Schema, ThinkingLevel } from 'firebase/ai';
import { CustomProvider, getToken, initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { cloudPilot, ownerCloudBuild, webAttestationKey } from './cloudPilot';
import { app, auth } from '../firebase';
import prompt from './cloudPrompt.json';
import { getConsoleAccess } from '../ownerConsole';
import { nativeBuild } from '../native/platform';
import type { DisplayKind, ScanContext } from './engine';
import type { Gray } from './engine/image';
import { classify, gate, type CloudEvent, type Outcome } from "./hybrid";
import { transcribe, SCAN_MODEL } from './cloudReading';

async function configureAttestation() {
  let provider;
  if (nativeBuild) {
    const { FirebaseAppCheck } = await import('@capacitor-firebase/app-check');
    await FirebaseAppCheck.initialize({});
    provider = new CustomProvider({ getToken: async () => {
      const { token, expireTimeMillis } = await FirebaseAppCheck.getToken();
      if (!expireTimeMillis) throw new Error('Missing attestation expiry');
      return { token, expireTimeMillis };
    } });
  } else {
    provider = new ReCaptchaEnterpriseProvider(webAttestationKey);
  }
  return initializeAppCheck(app, { provider });
}
let attestation: ReturnType<typeof configureAttestation> | undefined;
const cooldowns = new Map<string, number>();
const ownerService = 'https://tank-malle-owner-scan.meniviner.workers.dev/scan/';


function cropJpeg(crop: Gray) {
  const canvas = document.createElement('canvas');
  canvas.width = crop.width; canvas.height = crop.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const pixels = ctx.createImageData(crop.width, crop.height);
  for (let i = 0; i < crop.data.length; i++) {
    pixels.data.fill(crop.data[i], i * 4, i * 4 + 3);
    pixels.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  const url = canvas.toDataURL('image/jpeg', 0.9);
  return url.startsWith('data:image/jpeg;base64,') ? url.slice(23) : null;
}

export async function requestReading(kind:DisplayKind,crop:Gray,context:ScanContext,signal:AbortSignal,
  emit:(event:CloudEvent)=>void):Promise<Outcome>{
  const user=auth.currentUser;
  if(signal.aborted)return {status:'abort'};
  const blocked=gate({enabled:cloudPilot||ownerCloudBuild,account:!!user,online:navigator.onLine,crop});
  if(!user)return {status:'auth'};
  if(blocked)return {status:blocked};
  const uid=user.uid;
  if(Date.now()<(cooldowns.get(uid)??0))return {status:'rate'};
  let phase:'auth'|'appCheck'|'preparation'|'requested'='auth';
  const current=()=>!signal.aborted&&auth.currentUser===user;
  try{
    const identity=user.emailVerified?await user.getIdTokenResult():undefined;
    const owner=identity?.claims.admin===true && identity.signInProvider==='google.com' &&
      await getConsoleAccess(uid).catch(()=>false);
    if(!current())return {status:'abort'};
    if(!cloudPilot&&!owner)return {status:identity?.claims.admin?'owner':'account'};
    phase='appCheck';
    attestation??=configureAttestation().catch(error=>{attestation=undefined;throw error;});
    const {token:appToken}=await getToken(await attestation);
    if(!appToken)return {status:'appCheck'};
    if(!current())return {status:'abort'};
    phase='preparation';
    const data=cropJpeg(crop);
    if(!data)return {status:'preparation'};
    const parse=(text:string):Outcome=>current()?transcribe(kind,text,context):{status:'abort'};
    if(owner&&identity){
      const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
      phase='requested';emit('requested');
      const result=await fetch(ownerService+kind,{
        method:'POST',signal:AbortSignal.any([signal,AbortSignal.timeout(15000)]),body:bytes,
        headers:{Authorization:'Bearer '+identity.token,'X-Firebase-AppCheck':appToken,'Content-Type':'image/jpeg'},
      });
      if(!current())return {status:'abort'};
      emit('response');
      if(!result.ok)throw {status:result.status};
      return parse(await result.text());
    }
    const digitString = () => Schema.string({ nullable: true });
    const properties: Record<string, ReturnType<typeof digitString>> = kind === 'odometer'
      ? { odometer: digitString() } : { total: digitString(), liters: digitString(), price: digitString() };
    const model = getGenerativeModel(getAI(app, { backend: new GoogleAIBackend() }), {
      model: SCAN_MODEL,
      generationConfig: { responseMimeType: 'application/json', responseSchema: Schema.object({ properties }),
        maxOutputTokens: 256, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
    });
    phase='requested';emit('requested');
    const response = await model.generateContent([
      prompt[kind] + ' ' + prompt.instructions,
      { inlineData: { mimeType: 'image/jpeg', data } },
    ], { signal, timeout: 12000 });
    if(!current())return {status:'abort'};
    emit('response');
    return parse(response.response.text());
  }catch(error){
    if(!current())return {status:'abort'};
    const status=phase==='requested'?classify(error):phase;
    if(status==='rate'||status==='quota')cooldowns.set(uid,Date.now()+60000);
    return {status};
  }
}

// Existing callers without a review UI can only receive safe automatic answers.
export async function cloudScan(kind:DisplayKind,crop:Gray,context:ScanContext,signal:AbortSignal,
  onGenerate:()=>void,observe?:(event:CloudEvent)=>void){
  const outcome=await requestReading(kind,crop,context,signal,event=>{
    if(event==='requested')onGenerate();
    observe?.(event);
  });
  observe?.(outcome.status);
  if(outcome.status!=='candidate')return undefined;
  if(outcome.candidate.review){
    if(!observe)return undefined;
    observe(outcome.candidate.review);
  }
  return outcome.candidate.values;
}
