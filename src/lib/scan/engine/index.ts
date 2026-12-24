import { deskewSale } from './deskew';
import { printedSale,tripLabel,narrowFlag } from './print';
import { luma } from './image';
import { rectify } from './proposals';
import { bands, magnify, strongInk, tintRetry } from './bands';
import { readStrip } from './decode';
import { choosePump, oneApart, skipsVolumeRow, wordsOf } from './read';
import { black } from '../capture';
import { odometerSuggestions } from './odometerSuggestions';
/**
 * The app's one display reader. Code only: no trained model, no network.
 * It answers only when it is confident; otherwise the person types the number.
 */
import { sameRowOf, scanPhoto, stripOf, type ScanContext, type ScanKind, type Word } from './read';
import { displayCloudCrop } from './cloudCrop';
import type { Gray, RGBA } from './image';

export type DisplayKind = ScanKind;
export type { ScanContext };
export type DisplayReading = { total: string; liters: string } | { odometer: string };
export { ENGINE_VERSION } from './version';
import { acceptOdometer, tunedAccept, type Accept } from './accept';
export { ACCEPT, ACCEPT_RANGE, acceptOdometer, tunedAccept, type Accept } from './accept';

export type SampleRole = 'odometer' | 'total' | 'liters' | 'price';
/** A row the engine read, cut upright: what a later version (or a person) needs to see why a reading went wrong. */
export type SampleStrip = { role: SampleRole; text: string; confidence: number; width: number; height: number; data: Uint8Array };
/** What one reading attempt looked like to the engine; collected to measure and improve it (see `samples.ts`). */
export type DisplaySample = {
  /** The best guess, shown or not. */
  guess: DisplayReading | null; confidence: number | null; ms: number; width: number; height: number;
  strips: SampleStrip[];
  /** A small grey copy of the whole picture, only when nothing was read. */
  thumb: Gray | null;
};
/** Where a row that was read sits in the picture, as fractions of its width and height (for showing it). */
export type FoundRegion = { cx: number; cy: number; angle: number; width: number; height: number };
export type DisplayResult = ({ status: 'read'; values: DisplayReading; confidence: number; review?: 'rival'|'uncertain'|'arithmetic'; regions?: FoundRegion[] } | { status: 'unreadable'; pumpDetected?: true; candidates?: number; failure?: 'timeout'|'invalid'|'worker'|'cancelled' }) & { sample?: DisplaySample; localCandidate?:DisplayReading; odometerChoices?:string[]; cloudCrop?: Gray };
export type DisplayOptions = { sample?: boolean; cloudCrop?: boolean; accept?: Partial<Accept> | null };

/** Largest picture the engine is given, in pixels. */
export const MAX_PIXELS = 16_000_000;

function regionOf(word: Word, width: number, height: number): FoundRegion {
  const { cx, cy, ux, uy, length, height: digit } = word.line;
  return { cx: cx / width, cy: cy / height, angle: Math.atan2(uy, ux) * 180 / Math.PI, width: (length + digit * .5) / width, height: digit * 1.8 / height };
}

export function recognizeDisplay(image: RGBA, kind: DisplayKind, context: ScanContext = {}, options: DisplayOptions = {}): DisplayResult {
  const { width, height, data } = image;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 32 || height < 32 || width * height > MAX_PIXELS || data.length !== width * height * 4 || black(data)) return { status: 'unreadable', failure: 'invalid' };
  const started=Date.now(),accept=tunedAccept(options.accept);
  const gray=kind==='pump'?luma(image):undefined;
  if(gray){
    const printed=printedSale(gray,context);
    if(printed&&printed.confidence>=accept.pump){
      const answer:DisplayResult={status:'read',values:printed.values,confidence:printed.confidence,review:printed.review};
      if(options.sample)answer.sample={guess:printed.values,confidence:printed.confidence,
        width,height,ms:Date.now()-started,strips:[],thumb:null};
      return answer;
    }
  }
  const result=scanPhoto(image,kind,context,gray);
  let answer: DisplayResult = { status: 'unreadable' }, guess: DisplayReading | null = null, confidence: number | null = null;
  let skippedVolume=false;
  const rows: { role: SampleRole; word: Word; text: string; confidence: number }[] = [];
  if (kind === 'odometer') {
    answer.candidates = result.odometer.length;
    const best = result.odometer[0];
    // A second photo of the sale often contains unrelated digits (including
    // screenshot chrome). Reuse the decoded rows, never submit these as mileage.
    if (!best || !acceptOdometer(best.confidence, context, accept)) {
      const decimals = result.words.filter(w => w.dot != null && w.fit >= .8);
      const sale = decimals.length >= 2 ? choosePump(decimals, context)[0] : undefined;
      if (sale && sale.confidence >= accept.pump && sale.words.total.text === sale.total &&
          sale.words.liters.text === sale.liters && !skipsVolumeRow(sale, result.words)) {
        return { status: 'unreadable', candidates: result.odometer.length, pumpDetected: true };
      }
    }
    if (best) { guess = { odometer: best.text }; confidence = best.confidence; }
    if (best && acceptOdometer(best.confidence, context, accept)) answer = { status: 'read', values: { odometer: best.text }, confidence: best.confidence, regions: [regionOf(best.word, width, height)] };
    if(answer.status==='read' && result.odometer.some(other=>other!==best &&
      !sameRowOf(other.word,best.word) && other.confidence>=best.confidence*.5))answer.review='rival';
    // Several ambiguous cells can repeat the same error under a reflection.
    // Keep the candidate and its raw confidence, but request human review.
    if(answer.status==='read' && best.word.fit<.85 &&
      best.word.cells.filter(cell=>cell.options[0].p<.8).length>=2)answer.review='uncertain';
    if(answer.status==='read'&&!answer.review){
      const word=best.word;
      const disputed=[64,102].some(height=>{
        const ink=strongInk(rectify(result.levels,word.line,height,word.flipped,height===64?3:2),word.line.polarity==='light');
        const second=ink&&readStrip(ink,word.line.polarity);
        return second&&wordsOf(second.cells,second.dots,word.line,word.flipped)
          .some(w=>w.fit>=.8&&w.digits.length===word.digits.length&&(w.digits!==word.digits||w.dot!=null));
      });
      if(word.digits.replace(/^0+/,'')!==best.text||disputed)answer.review='uncertain';
    }
    // A smaller heading directly above the left edge may be a TRIP
    // selector. Do not pretend to distinguish its letters from ODO.
    if(answer.status==='read'&&!answer.review&&Math.abs(best.word.line.uy)<.1){
      const {cx,cy,length,height:h}=best.word.line;
      const labels=h>=40?bands(result.levels[0]).filter(b=>b.height<h*.45&&b.width<length*.45&&
        Math.abs(b.x-(cx-length/2))<h&&cy-b.y-b.height>h*.65&&cy-b.y<h*1.6):[];
      if(labels.some(label=>tripLabel(result.levels[0],label)))return {status:'unreadable',candidates:result.odometer.length};
      if(labels.length)answer.review='uncertain';
    }
    if(answer.status==='read'&&!answer.review&&best.word.refined&&best.word.digits===best.text){
      const w=best.word,first=w.cells[0];
      // Resampling changes segment scores. Check the stem independently
      // before the probability-based veto, even for a confident seven.
      if(first.options[0].digit==='7'){
        const one=first.options.find(o=>o.digit==='1');
        const strip=rectify(result.levels,w.line,64,w.flipped,4,1.7);
        if(one&&narrowFlag(strip,first.x0,first.x1,w.line.polarity==='light')){
          guess={odometer:'1'+best.text.slice(1)};
          answer={...answer,values:guess,review:'uncertain'};
        }else if(one&&one.p>.12)answer.review='uncertain';
      }
    }
    if(answer.status==='read'&&best.word.digits.includes('8')&&answer.review!=='rival'&&guess&&'odometer' in guess&&guess.odometer===best.text){
      const line=best.word.line;
      const x=Math.max(0,Math.floor(line.cx-line.length/2-line.height));
      const y=Math.max(0,Math.floor(line.cy-line.height));
      const box={x,y,width:Math.min(width-x,Math.ceil(line.length+2*line.height)),height:Math.min(height-y,Math.ceil(2*line.height))};
      const retry=Math.abs(line.uy)<.08&&tintRetry(image,result.levels[0],box);
      if(retry){
        const alt=scanPhoto(retry,'odometer',context).odometer[0];
        if(alt&&alt.text!==best.text&&oneApart(alt.text,best.text)&&alt.text.length===best.text.length&&alt.text===alt.word.digits&&
          acceptOdometer(alt.confidence,context,accept)){
          guess={odometer:alt.text};confidence=alt.confidence;
          answer={...answer,values:guess,confidence,review:'uncertain'};
        }
      }
    }
    // A partial run can include stray ink as a full digit while losing
    // an end cell. The mean score can conceal that single poor fit.
    if(answer.status==='read' && !answer.review && best.word.adjacentInk &&
      best.word.line.count<best.word.cells.length && best.word.cells.some(cell=>cell.fit<.7))
      answer.review='uncertain';
    if(answer.status==='unreadable'){
      const regions=bands(result.levels[0]);
      if(regions.length===1&&regions[0].height<=32){
        const retry=scanPhoto(magnify(image,regions[0]),kind,context).odometer[0];
        if(retry&&acceptOdometer(retry.confidence,context,accept)&&retry.text===retry.word.digits){
          guess={odometer:retry.text};confidence=retry.confidence;
          answer={status:'read',values:guess,confidence,review:'uncertain'};
        }
      }
    }
    if (answer.status==='unreadable'||answer.review|| (context.lastOdometer && guess && 'odometer' in guess &&
      (Number(guess.odometer)<context.lastOdometer || Number(guess.odometer)>context.lastOdometer+5000))) {
      const choices=odometerSuggestions(result.odometer,context.lastOdometer);
      if(choices.length)answer.odometerChoices=choices;
    }
    for (const o of result.odometer) if (rows.length < 3 && !rows.some(r => sameRowOf(r.word, o.word))) rows.push({ role: 'odometer', word: o.word, text: o.text, confidence: o.confidence });
  } else {
    answer.candidates=result.pump.length;
    const best = result.pump[0];
    if (best) {
      guess = { total: best.total, liters: best.liters }; confidence = best.confidence;
      rows.push({ role: 'total', word: best.words.total, text: best.total, confidence: best.confidence }, { role: 'liters', word: best.words.liters, text: best.liters, confidence: best.confidence });
      if (best.words.price && best.price) rows.push({ role: 'price', word: best.words.price, text: best.price, confidence: best.confidence });
      skippedVolume=best.confidence>=accept.pump && skipsVolumeRow(best,result.words);
      if (best.confidence >= accept.pump && !skippedVolume) answer = { status: 'read', values: { total: best.total, liters: best.liters }, confidence: best.confidence, regions: [best.words.total, best.words.liters].map(word => regionOf(word, width, height)) };
      if(answer.status==='read'){
        const unit=best.price?Number(best.price):Math.round(+best.total/+best.liters*100)/100;
        const tolerance=.005+unit*.5*10**-(best.liters.split('.')[1]?.length??0);
        if(Math.abs(+best.total-unit*Number(best.liters))>tolerance+1e-8)answer.review='arithmetic';
        else if(best.caution)answer.review=best.caution;
        else if(best.words.total.dot==null||best.words.liters.dot==null)answer.review='uncertain';
      }
    } else {
      const aligned=gray && deskewSale(gray,context);
      if(aligned && aligned.confidence>=accept.pump){
        guess=aligned.values;
        confidence=aligned.confidence;
        answer={status:'read',values:guess,confidence,review:aligned.review};
      }
      // No coherent sale: keep the rows that look most like prices, so a person can see what was there.
      if(answer.status==='unreadable')for (const w of result.words.filter(w => w.dot != null).sort((a, b) => b.fit * b.digits.length - a.fit * a.digits.length)) if (rows.length < 3 && !rows.some(r => sameRowOf(r.word, w))) rows.push({ role: 'total', word: w, text: w.text, confidence: w.fit });
    }
  }
  // Derive one display crop from digit geometry. Never send a thumbnail or a whole frame.
  if (options.cloudCrop && !skippedVolume && answer.status === 'unreadable') {
    if(guess)answer.localCandidate=guess;
    if((result.pump[0]?.priorPeak??0)<accept.pump)answer.cloudCrop = displayCloudCrop(image, result, rows[0]?.word);
  }
  if (!options.sample) return answer;
  try {
    const strips = rows.map(r => { const g = stripOf(result.levels, r.word); return { role: r.role, text: r.text, confidence: r.confidence, width: g.width, height: g.height, data: g.data }; });
    const thumb = answer.status === 'read' ? null : result.levels.find(l => Math.max(l.width, l.height) <= 320) ?? null;
    return { ...answer, sample: { guess, confidence, ms: Date.now()-started, width, height, strips, thumb } };
  } catch {
    // Optional sample extraction must never discard an accepted result.
    return answer;
  }
}
