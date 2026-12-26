import { useEffect, useRef, useState } from "react";
import type { DraftEvaluation, Fillup, Segment } from "../../lib/stats";
import type { Units } from "../../lib/types";
import { consumption, num, price } from "../../lib/format";
import { consumptionComparison } from "../../lib/consumptionPresentation";
import { Sheet } from "../Sheet";
import { Button } from "../Button";
import { NumericInput } from "../NumericInput";
import { CloseIcon, CheckIcon, TireAirIcon, ChevronStart } from "../icons";
import { ConsumptionValue, Distance, Money, NumRun, NumericText, Percent, Quantity } from "../Fmt";

export interface SavedFillupResult {
  written: Readonly<Fillup>;
  evaluation: DraftEvaluation;
  segment: Segment | null;
  average: number | null;
  manufacturer: number | null;
  manufacturerLabel: string;
  personalBest: boolean;
  costKnown: boolean;
  historyComplete: boolean;
}
export type SavedWriteState = "pending" | "accepted" | "attention";
export type PumpWriteState = "idle" | "journaling" | "pending" | "accepted" | "attention";

export interface FillupSavedProps {
  result: SavedFillupResult;
  units: Units;
  showUndo: boolean;
  writeState: SavedWriteState;
  undoBusy: boolean;
  onUndo: (keepDraft: boolean) => void;
  onDone: () => void;
  onReviewWrite: () => void;
  canConfirm: boolean;
  pumpDifferent: boolean;
  pumpPrice: string;
  onPumpPrice: (value: string) => void;
  onSamePrice: () => void;
  onDifferentPrice: () => void;
  onBackToPumpQuestion: () => void;
  onSavePumpPrice: () => void;
  pumpWriteState: PumpWriteState;
  pumpError: string | null;
  pumpScopeKind: "catalog" | "name" | "receipt" | null;
  ruleStatus: "loading" | "ready" | "unavailable";
  tireAirSetup?: { configured: boolean; onOpen: () => void };
}

/** All mutations and their lifetime locks belong to the controller. */
export function FillupSaved({ result, units, showUndo, writeState, undoBusy,
  onUndo, onDone, onReviewWrite, canConfirm, pumpDifferent, pumpPrice, onPumpPrice,
  onSamePrice, onDifferentPrice, onBackToPumpQuestion, onSavePumpPrice, pumpWriteState, pumpError, pumpScopeKind,
  ruleStatus, tireAirSetup,
}: FillupSavedProps) {
  const segment = result.historyComplete ? result.segment : null;
  const comparison = consumptionComparison(segment?.kmPerLiter ?? null, result.average);
  const shown = consumption(segment?.kmPerLiter ?? null, units);
  const busy = pumpWriteState === "journaling" || pumpWriteState === "pending";
  const answered = pumpWriteState === "accepted" || pumpWriteState === "attention";
  const retainedPosted = result.written.postedPricePerLiter != null;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const pumpResultRef = useRef<HTMLParagraphElement>(null);
  const samePriceRef = useRef<HTMLButtonElement>(null);
  const returningToQuestion = useRef(false);
  useEffect(() => {
    if (!pumpDifferent && returningToQuestion.current) {
      returningToQuestion.current = false;
      samePriceRef.current?.focus();
    }
  }, [pumpDifferent]);
  const pumpHadFocus = useRef(false);
  useEffect(() => { headingRef.current?.focus(); }, []);
  useEffect(() => {
    if (answered && pumpHadFocus.current && document.hasFocus() && document.activeElement === document.body) {
      pumpResultRef.current?.focus();
    }
  }, [answered]);

  return <main className="fillup-saved" data-testid="fillup-saved"
    data-write-state={writeState}>
    <div className="fillup-saved-content">
      <header className="fillup-saved-header">
        <div className="fillup-saved-title"><h1 ref={headingRef} tabIndex={-1} className="fillup-saved-stamp"><span><CheckIcon size={18} /></span>נשמר</h1>
          {showUndo && <>
            <span aria-hidden="true">–</span>
            <button type="button" className="fillup-saved-undo" data-testid="fillup-saved-undo" aria-haspopup="dialog"
              disabled={busy || undoBusy} onClick={() => setCancelOpen(true)}>ביטול?</button>
          </>}
        </div>
        <button type="button" className="tm-icon-button" aria-label="סגירת מסך השמירה" onClick={onDone}><CloseIcon size={20} /></button>
      </header>
      <div className="fillup-saved-write-state" data-testid="fillup-saved-status" role="status">
        {writeState === "attention"
          ? <button type="button" onClick={onReviewWrite}>השמירה דורשת בדיקה</button> : ""}
      </div>

      {result.written.energyUnit === "kWh" ? <section className="fillup-saved-hero">
        <p>האנרגיה שנוספה בטעינה</p>
        <strong><NumRun>{num(result.written.liters, 1)}</NumRun> קוט״ש</strong>
        <p><Money value={result.written.totalCost} /> · מד מרחק <Distance value={result.written.odometer} /></p>
      </section> : segment ? <>
        <section className="fillup-saved-hero" data-testid="fillup-saved-segment">
          <NumRun block className="fillup-saved-number">{shown.value}</NumRun>
          <p className="fillup-saved-unit"><NumericText>{units === "kmPerLiter" ? "ק״מ לליטר במקטע שנסגר" : "ל׳ ל-100 ק״מ במקטע שנסגר"}</NumericText></p>
          {result.personalBest ? <p>השיא שלך עד היום</p> : comparison ? <p data-testid="fillup-saved-comparison">
            {comparison.tone === "neutral" ? "בדיוק כמו הרגיל שלך" : <><Percent value={comparison.percent} /> {comparison.tone === "worse" ? "יותר" : "פחות"} דלק לק״מ מהרגיל שלך</>}
          </p> : null}
        </section>
        <dl className="fillup-saved-comparisons">
          {result.average !== null ? <div><dt>הממוצע שלך</dt><dd><ConsumptionValue kmPerLiter={result.average} units={units} /></dd></div> : null}
          {result.manufacturer !== null ? <div><dt>{result.manufacturerLabel}</dt><dd><ConsumptionValue kmPerLiter={result.manufacturer} units={units} /></dd></div> : null}
          <div><dt>המקטע</dt><dd><Distance value={segment.km} /> · <Quantity value={segment.liters} digits={1} /></dd></div>
          <div><dt>עלות לק״מ</dt><dd>{result.costKnown ? <><NumRun>{num(segment.cost / segment.km * 100, 0)}</NumRun> אג׳</> : <NumRun>—</NumRun>}</dd></div>
        </dl>
        {!result.costKnown ? <p className="fillup-saved-note">עלות חסרה באחד התדלוקים במקטע.</p> : null}
      </> : <section className="fillup-saved-hero" data-testid="fillup-saved-open" data-outcome={result.evaluation.outcome}>
        <NumRun block className="fillup-saved-liters">{num(result.written.liters, 1)}</NumRun>
        <p className="fillup-saved-unit">ליטרים · <Money value={result.written.totalCost} /></p>
        <p>{!result.historyComplete ? "ההיסטוריה לא הייתה זמינה במלואה בשמירה הזו."
          : result.evaluation.outcome === "baseline"
            ? result.evaluation.startsNewPeriod ? "נקודת התחלה חדשה נקבעה. במילוי המלא הבא נוכל למדוד שוב." : "נקודת ההתחלה נקבעה. במילוי המלא הבא נדע כמה נסעתם על כל ליטר."
            : result.evaluation.outcome === "partialNoBaseline" ? "תדלוק חלקי נשמר. נתחיל למדוד אחרי מילוי עד הסוף."
              : result.evaluation.outcome === "unknownRetained" ? "התדלוק נשמר בלי בחירה של מצב המיכל."
                : "תדלוק חלקי נשמר. הליטרים יצטרפו לחישוב במילוי המלא הבא."}</p>
      </section>}

      {result.written.energyUnit !== "kWh" && !retainedPosted ? <section className="fillup-pump-question" data-testid="fillup-pump-question" data-state={pumpWriteState} aria-label="מחיר המשאבה"
        onFocusCapture={() => { pumpHadFocus.current = true; }}
        onBlurCapture={event => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) pumpHadFocus.current = false;
        }}>
        {!answered ? <>
          {pumpDifferent ? <div className="fillup-pump-heading">
            <p>מה המחיר שהיה כתוב במשאבה?</p>
            <button type="button" data-testid="fillup-pump-back" disabled={busy}
              onClick={() => { returningToQuestion.current = true; onBackToPumpQuestion(); }}>חזרה</button>
          </div> : <p>המחיר במשאבה היה <NumRun>{price(result.written.pricePerLiter)}</NumRun>?</p>}
          {pumpDifferent ? <div className="fillup-pump-answer">
            <label htmlFor="fillup-pump-price" className="sr-only">מחיר המשאבה</label>
            <span className="fillup-pump-price-field"><NumericInput id="fillup-pump-price" data-testid="fillup-pump-price" dir="ltr" inputMode="decimal"
              autoFocus value={pumpPrice} onChange={event => onPumpPrice(event.currentTarget.value)} placeholder="0.00"
              disabled={busy} aria-invalid={pumpError ? true : undefined} aria-describedby={pumpError ? "fillup-pump-error" : undefined} />
              <span><span className="tm-unit-symbol">₪</span> לליטר</span></span>
            <button type="button" data-testid="fillup-pump-confirm" disabled={!canConfirm || busy || ruleStatus !== "ready"}
              onClick={onSavePumpPrice}>{pumpWriteState === "journaling" ? "שומרים…" : "שמירה"}</button>
          </div> : <div className="fillup-pump-choices">
            <button ref={samePriceRef} type="button" className="fillup-pump-yes" data-testid="fillup-pump-yes" disabled={!canConfirm || busy} onClick={onSamePrice}>כן</button>
            <button type="button" data-testid="fillup-pump-no" disabled={!canConfirm || busy} onClick={onDifferentPrice}>לא, היה אחר</button>
          </div>}
          {pumpDifferent ? <small>ההפרש יירשם כהנחה או התאמה אישית, ולא כמחיר התחנה.</small> : null}
          {pumpDifferent && ruleStatus !== "ready" ? <small role="status">{ruleStatus === "loading" ? "טוענים את ההנחות שלך…" : "ההנחות שלך לא זמינות כרגע. אפשר לסיים ולבדוק בהמשך."}</small> : null}
          {pumpWriteState === "pending" ? <p role="status" data-testid="fillup-pump-pending" className="sr-only">שומרים…</p> : null}
        </> : pumpWriteState === "accepted" ? <p ref={pumpResultRef} tabIndex={-1} className="fillup-pump-result" role="status" data-testid="fillup-pump-confirmed">
          {pumpDifferent ? pumpScopeKind === "receipt" ? "ההתאמה נשמרה לתדלוק הזה בלבד." : "ההתאמה האישית נשמרה לתדלוקים הבאים כאן." : "מחיר המשאבה אושר."}
        </p> : <p ref={pumpResultRef} tabIndex={-1} className="fillup-pump-result" role="status" data-testid="fillup-pump-attention">הבקשה שמורה במכשיר ודורשת בדיקה. <button type="button" onClick={onReviewWrite}>לבדיקה</button></p>}
        {pumpError ? <p id="fillup-pump-error" className="fillup-pump-error" role="alert"><NumericText>{pumpError}</NumericText></p> : null}
      </section> : null}
      {tireAirSetup && <button type="button" className="tire-air-entry" onClick={tireAirSetup.onOpen}>
        <TireAirIcon size={24} /> <span>{tireAirSetup.configured ? "עריכת תזכורת לניפוח צמיגים" : "הגדרת תזכורת לניפוח צמיגים"}</span><ChevronStart size={17} />
      </button>}
    </div>
    <footer className="fillup-bottom-bar fillup-saved-bottom">
      <Button variant="ink" full onClick={onDone} data-testid="fillup-saved-done">סיום</Button>
    </footer>
    <Sheet open={cancelOpen} title="ביטול השמירה" onClose={() => { if (!undoBusy) setCancelOpen(false); }}>
      <div className="fillup-cancel-options">
        <p>{result.written.energyUnit === "kWh" ? "להסיר את הטעינה מהיומן?" : "להסיר את התדלוק מהיומן?"} אפשר לשמור את הפרטים כטיוטה במכשיר ולהמשיך מאוחר יותר.</p>
        {pumpDifferent && pumpWriteState === "accepted" && pumpScopeKind !== "receipt" &&
          <p>ההתאמה האישית שכבר נשמרה לתדלוקים הבאים תישאר בתוקף.</p>}
        <Button full variant="ink" disabled={undoBusy} data-testid="fillup-save-draft" onClick={() => onUndo(true)}>שמירה כטיוטה</Button>
        <Button full variant="danger" disabled={undoBusy} data-testid="fillup-confirm-delete" onClick={() => onUndo(false)}>
          {result.written.energyUnit === "kWh" ? "מחיקת הטעינה" : "מחיקת התדלוק"}
        </Button>
        <Button full variant="ghost" disabled={undoBusy} onClick={() => setCancelOpen(false)}>חזרה לסיכום</Button>
      </div>
    </Sheet>
  </main>;
}
