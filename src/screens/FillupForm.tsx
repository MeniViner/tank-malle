import { useTireAir } from "../components/fillup/tireAirContext";
import { bits, type Origins } from '../lib/scan/sampleStats';
import { savedOrigins } from '../lib/scan/provenance';
import "../fillup-design.css";
import "./drive-stop.css";
import { beginFillupSave, trackUsage } from '../lib/monitoring/usage';
import { isDemoVehicleId } from '../lib/demo/demo';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useData, type FillupSubmission } from "../context/DataContext";
import { useToast } from "../context/ToastContext";
import { useAccountScope } from "../components/account/useAccountScope";
import { useAppUpdateBlocker } from "../hooks/useAppUpdateBlocker";
import { useBackGuard, useBackLayer } from "../lib/backNavigation";
import { useStats } from "../hooks/useStats";
import { fillupDraftKey, readFillupDraft, writeFillupDraft, removeFillupDraft } from "../lib/fillupDraft";
import { decodeParkedStop, finishStop, odometerSuffix, type ParkedStop } from "../lib/native/parkedStops";
import { RECEIPT_SOURCE, type ReceiptImport as ImportIdentity } from "../lib/import/receiptText";
import { evaluateDraft, hardBlock, odometerBounds, softWarnings, type Fillup } from "../lib/stats";
import { resolveCapacity } from "../lib/tank/capacity";
import { relativeDate, time, vehicleShort } from "../lib/format";
import { parseNumberInput } from "../lib/numeric";
import { clearReceiptPriceSuggestion, receiptConflict, receiptNumbers, suggestReceiptPrice, typeReceiptField, type ReceiptState } from "../lib/receipt";
import { fillupFromPayload, serializeFillupPatch, toEpochMillis, validateFillupInput, type FieldError, type FillupWrite } from "../lib/fillupSerializer";
import { OutboxStorageError, type OutboxOperation } from "../lib/outbox";
import { distanceMeters, findNearby, loadStationCatalog, locateStations, stationKey, toStation, type GeoResult, type NearbyStation } from "../lib/stations";
import { photoJustTaken, photoTimeUsable, type PhotoMetadata } from "../lib/scan/photoMetadata";
import type { DisplayKind } from "../lib/scan/engine";
import type { FuelType, Station } from "../lib/types";
import { adaptLegacyConfig } from "../lib/prices/regulated";
import { resolveStationPrice } from "../lib/prices/resolver";
import { buildPumpRuleScope, createPumpPriceRule, publicPriceStationId, reusableStationName, suggestFillupPrice, type PumpRuleScope } from "../lib/fillupPricing";
import { effectiveEndChoice, hasTankAnswer, withEndChoice, type TankStateDraft } from "../lib/tank/draft";
import { Button } from "../components/Button";
import { Card, Skeleton } from "../components/Card";
import { ConfirmDialog } from "../components/Sheet";
import { NumericText, NumRun } from "../components/Fmt";
import { CameraIcon, ClockIcon, CloseIcon, DocumentIcon, PinIcon, TrashIcon } from "../components/icons";
import { isEv } from "../lib/vehicle/v3Fields";
import { FillupEssentials } from "../components/fillup/FillupEssentials";
import { FillupMore } from "../components/fillup/FillupMore";
import { ChargeFields } from "../components/fillup/ChargeFields";
import { FillupSaved, type PumpWriteState, type SavedFillupResult, type SavedWriteState } from "../components/fillup/FillupSaved";
import { StationSheet } from "../components/fillup/StationSheet";
import { DateSheet } from "../components/fillup/DateSheet";
import { savedFillupResult } from "../components/fillup/savedResult";
import { resolveEditedTank, selectTankDraft, selectTankOriginal } from "../components/fillup/tankEdit";
const ReceiptImport = lazy(() => import("../components/ReceiptImport").then(module => ({ default: module.ReceiptImport })));
import { newScanBook, readScanBook, recordScanSample, scheduleScanLabels, type ScanBook } from "../lib/scan/samples";
const ScanWizard = lazy(() => import("../components/scan/ScanWizard").then(module => ({ default: module.ScanWizard })));
type PumpAnswer = "unanswered" | "same" | "discount" | "different" | "unknown";

/**
 * Add / edit fill-up (designs 10–13).
 *
 * The route component resolves WHAT is being edited before any field state
 * exists: a record still loading, a record that does not exist, a history
 * that failed to load and an unsynced operation being corrected are four
 * different screens, and none of them may silently become "a new record".
 * The editor itself is keyed on the record, so its state is created once
 * from a resolved record and never re-initialised underneath a typing user.
 */
export function FillupForm() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { fillupId } = useParams();
  const [openedAt] = useState(Date.now);
  const handoff = useLocation().state as {scope?:string;stop?:ParkedStop}|null;
  const [search] = useSearchParams();
  const opId = search.get("op");
  const { activeVehicle, fillups, loadingFillups, fillupsError, malformedFillups, outbox, outboxReady, sharedSelectionPending, selectedSharedId } = useData();
  const draft = !fillupId && !opId && search.get('parked') === '1' && user && activeVehicle
    && handoff?.scope === user.uid + '/' + activeVehicle.id ? decodeParkedStop(handoff.stop, openedAt) : undefined;
  const stop = draft?.kind === 'fillup' ? draft : undefined;
  // Never rebind an open guest editor to a different vehicle after revocation
  // (the owner's fallback may coincidentally have the same record ID).
  const [openedGuest,setOpenedGuest]=useState(()=>selectedSharedId??(activeVehicle?.sharedAccess?activeVehicle.id:null));
  // Bumped when the user chooses to reload a record another device changed.
  const [reloads, setReloads] = useState(0);

  if(sharedSelectionPending)return <EditState kind="loading" />;
  if(!openedGuest&&activeVehicle?.sharedAccess)setOpenedGuest(activeVehicle.id);
  if(openedGuest&&activeVehicle?.id!==openedGuest)return <EditState kind="not-found" title="הגישה לרכב המשותף אינה זמינה" body="חזרו לרשימת הרכבים. לא בוצעה שמירה ברכב אחר." onBack={()=>navigate("/settings/vehicles",{replace:true})}/>;
  if (opId && !outboxReady) return <EditState kind="loading" />;

  if (!fillupId) {
    // A new record — possibly a corrected copy of an unsynced operation.
    const operation = opId ? outbox.find((entry) => entry.opId === opId) ?? null : null;
    if (opId && !operation) {
      return (
        <EditState
          kind="not-found"
          title="הפעולה כבר לא קיימת"
          body="ייתכן שהיא סונכרנה או נמחקה במכשיר אחר."
          onBack={() => navigate("/settings/unsynced", { replace: true })}
        />
      );
    }
    const initial =
      operation?.payload ? fillupFromPayload(operation.docId, { ...(operation.opType === "update" ? operation.beforeImage ?? {} : {}), ...operation.payload }) : null;
    return (
      <FillupEditor
        key={`${user?.uid ?? "none"}:${activeVehicle?.id ?? "none"}:${opId ?? stop?.id ?? "new"}`}
        stop={stop}
        mode={operation?.opType === "update" ? "edit" : "new"}
        baseRecord={operation?.opType === "update" && operation.beforeImage ? fillupFromPayload(operation.docId, operation.beforeImage) : null}
        initial={initial}
        operation={operation}
      />
    );
  }

  // A failed UPDATE being corrected: the editor opens the REJECTED input,
  // not whatever the server holds under that id, and re-sends under the
  // same operation. The base version is the one the rejected edit was made
  // against, so the server's version check still applies to the re-send.
  const failedUpdate = opId
    ? outbox.find((entry) => entry.opId === opId && entry.docId === fillupId && (entry.kind === "fillup.update" || entry.kind === "fillup.add" && entry.opType === "update")) ?? null
    : null;
  if (opId && failedUpdate?.payload) {
    const base = failedUpdate.beforeImage ? fillupFromPayload(fillupId, failedUpdate.beforeImage) : null;
    const rejected = fillupFromPayload(fillupId, { ...(failedUpdate.beforeImage ?? {}), ...failedUpdate.payload });
    return (
      <FillupEditor
        key={`${user?.uid ?? "none"}:${activeVehicle?.id ?? "none"}:${fillupId}:${opId}`}
        mode="edit"
        initial={rejected ?? base}
        baseRecord={base}
        operation={failedUpdate}
      />
    );
  }
  if (opId && !failedUpdate) {
    const anyOp = outbox.find((entry) => entry.opId === opId) ?? null;
    if (!anyOp) {
      return (
        <EditState
          kind="not-found"
          title="הפעולה כבר לא קיימת"
          body="ייתכן שהיא סונכרנה או נמחקה במכשיר אחר."
          onBack={() => navigate("/settings/unsynced", { replace: true })}
        />
      );
    }
  }

  const editing = fillups.find((entry) => entry.id === fillupId) ?? null;
  if (editing) {
    return (
      <FillupEditor
        key={`${user?.uid ?? "none"}:${activeVehicle?.id ?? "none"}:${fillupId}:${reloads}`}
        mode="edit"
        initial={editing}
        onReload={() => setReloads((value) => value + 1)}
      />
    );
  }

  const malformed = malformedFillups.find((entry) => entry.id === fillupId) ?? null;
  if (malformed) {
    return (
      <FillupEditor
        key={`${user?.uid ?? "none"}:${activeVehicle?.id ?? "none"}:${fillupId}:malformed`}
        mode="edit"
        initial={malformedAsFillup(malformed.id, malformed.raw)}
        malformedReason={malformed.reason}
      />
    );
  }

  // A create that the server rejected: the record is not in the history, but
  // the user's input is in the outbox and can be corrected from here.
  const rejected =
    outbox.find((entry) => entry.docId === fillupId && entry.vehicleId === activeVehicle?.id && entry.kind === "fillup.add" && entry.opType === "set") ?? null;
  if (rejected?.payload) {
    return (
      <FillupEditor
        key={`${user?.uid ?? "none"}:${activeVehicle?.id ?? "none"}:${fillupId}:op`}
        mode="new"
        initial={fillupFromPayload(rejected.docId, rejected.payload)}
        operation={rejected}
      />
    );
  }

  if (loadingFillups) return <EditState kind="loading" />;
  if (fillupsError) {
    return (
      <EditState
        kind="failed"
        title="ההיסטוריה לא נטענה"
        body={fillupsError}
        onBack={() => navigate(-1)}
      />
    );
  }
  return (
    <EditState
      kind="not-found"
      title="הרשומה לא נמצאה"
      body="ייתכן שנמחקה, או שהיא שייכת לרכב אחר."
      onBack={() => navigate("/history", { replace: true })}
    />
  );
}

/** The four non-editing states of the route, each stated for what it is. */
function EditState({
  kind,
  title,
  body,
  onBack,
  action,
}: {
  kind: "loading" | "not-found" | "failed";
  title?: string;
  body?: string;
  onBack?: () => void;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <main className="flex min-h-dvh flex-1 flex-col gap-3 px-5 pt-safe" data-edit-state={kind}>
      <header className="flex items-center justify-between py-3">
        <h1 className="font-display text-[40px] font-normal text-ink">עריכת תדלוק</h1>
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            aria-label="סגירה"
            className="tm-icon-button"
          >
            <CloseIcon size={17} />
          </button>
        ) : null}
      </header>
      {kind === "loading" ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-[120px] rounded-card" />
          <Skeleton className="h-[180px] rounded-card" />
          <Skeleton className="h-[120px] rounded-card" />
        </div>
      ) : (
        <Card className="flex flex-col gap-2 p-5">
          <span className="text-[16px] font-bold text-ink"><NumericText>{title ?? ""}</NumericText></span>
          <span className="text-[14px] leading-relaxed text-muted"><NumericText>{body ?? ""}</NumericText></span>
          {action ? (
            <Button onClick={action.onClick}><NumericText>{action.label}</NumericText></Button>
          ) : null}
        </Card>
      )}
    </main>
  );
}

/** A stored record this client could not read, rebuilt as far as it goes. */
function malformedAsFillup(id: string, raw: Record<string, unknown>): Fillup {
  const number = (value: unknown, fallback: number) =>
    typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return {
    id,
    // The date is exactly the field that could not be read; the editor asks
    // for it explicitly and refuses to save until it is set.
    date: Number.NaN,
    odometer: number(raw.odometer, 0),
    liters: number(raw.liters, 0),
    pricePerLiter: number(raw.pricePerLiter, 0),
    totalCost: number(raw.totalCost, 0),
    ...(raw.energyUnit === "kWh" ? { energyUnit: "kWh" as const } : {}),
    isFullTank: raw.isFullTank !== false,
    station: (raw.station as Station | null | undefined) ?? null,
    notes: typeof raw.notes === "string" ? raw.notes : null,
    continuityBreakBefore: raw.continuityBreakBefore === true,
    fullTankSource: raw.fullTankSource === "legacy-assumption" ? "legacy-assumption" : "user",
    postedPricePerLiter: typeof raw.postedPricePerLiter === "number" ? raw.postedPricePerLiter : null,
    fuelType: (raw.fuelType as Fillup["fuelType"]) ?? null,
  };
}

interface SavedSession {
  submission: FillupSubmission;
  result: SavedFillupResult;
  vehicleId: string;
  fuelType: FuelType;
  deadline: number;
  lock: { action: "idle" | "undo" | "pump"; transferred: boolean };
  /** The scan labels waiting for the undo window to pass. */
  labels: { cancel: () => void; flush: () => void };
}

function FillupEditor({
  stop,
  mode,
  initial,
  baseRecord = null,
  operation = null,
  malformedReason = null,
  onReload,
}: {
  stop?: ParkedStop;
  mode: "new" | "edit";
  /** The resolved record for an edit, or a prefilled draft for a new one. */
  initial: Fillup | null;
  /**
   * For a failed update being corrected: the record as it was when the
   * rejected edit was made (the version base). Otherwise the edit's own
   * `initial` is the base.
   */
  baseRecord?: Fillup | null;
  /** The unsynced operation this editor corrects, when it does. */
  operation?: OutboxOperation | null;
  malformedReason?: string | null;
  onReload?: () => void;
}) {
  const navigate = useNavigate();
  const { showToast, dismissToast } = useToast();
  const {
    activeVehicle,
    fillups,
    prices,
    settings,
    addFillup,
    updateFillup,
    deleteFillup,
    discardOperation,
    setActiveVehicle,
    vehicles,
    loadingFillups, fillupsError, malformedFillups,
    rawPriceRules, eligiblePriceRules, priceRulesStatus, savePriceRule, fillupPriceKnown,
  } = useData();

  const { user } = useAuth();
  const captureUi = useAccountScope(`${user?.uid ?? "none"}:${activeVehicle?.id ?? "none"}`);
  const electric = initial?.energyUnit === "kWh" || isEv(activeVehicle);
  const [{ key: draftKey, draft: restoredDraft, metered }] = useState(() => {
    const id = operation?.opId ?? initial?.id ?? (stop ? "stop-" + stop.id : "new");
    const originalKey = fillupDraftKey(user?.uid ?? "none", activeVehicle?.id ?? "none", id);
    const originalDraft = activeVehicle?.sharedAccess ? null : readFillupDraft(originalKey);
    if (!electric || initial || operation) return { key: originalKey, draft: originalDraft, metered: initial?.energyUnit === "kWh" };
    // A draft from a previous version may contain litres. Let its owner finish it in the original unit.
    const chargeKey = fillupDraftKey(user?.uid ?? "none", activeVehicle?.id ?? "none", id + "-charge");
    const chargeDraft = activeVehicle?.sharedAccess ? null : readFillupDraft(chargeKey);
    return originalDraft && !chargeDraft ? { key: originalKey, draft: originalDraft, metered: false }
      : { key: chargeKey, draft: chargeDraft, metered: true };
  });
  const measureNewFillup = mode === 'new' && !operation && !!activeVehicle && !isDemoVehicleId(activeVehicle.id);
  const opened = useRef(false);
  useEffect(() => {
    if (measureNewFillup && !opened.current) {
      opened.current = true;
      trackUsage('fillup_started');
    }
  }, [measureNewFillup]);
  const draftCleared = useRef(false);
  const [scanParams] = useSearchParams();
  const parked = mode === "new" && !operation && scanParams.get("parked") === "1";
  const [suffix,setSuffix] = useState("");
  const [scanOpen, setScanOpen] = useState(() => !electric && mode === "new" && !operation && !initial && !parked && (settings.quickEntry === true || scanParams.get("scan") === "1"));
  const [scanCompleted,setScanCompleted] = useState(false);
  const [importOpen,setImportOpen] = useState(false);
  const [receiptImport,setReceiptImport] = useState<ImportIdentity|null>(restoredDraft?.receiptImport ?? null);
  const [draftStorageFailed, setDraftStorageFailed] = useState(false);

  // An operation belongs to the vehicle it was journaled for. Editing it
  // under another active vehicle would write to the wrong subtree.
  const wrongVehicle =
    operation !== null && operation.vehicleId !== null && activeVehicle?.id !== operation.vehicleId
      ? operation.vehicleId
      : null;

  // Whole-history statistics for this vehicle, used only for the best-value
  // station ranking — which needs a real measured consumption or nothing.
  const vehicleStats = useStats();

  const isEdit = mode === "edit";
  // The displayed snapshot is separate from an update's CAS base. Keeping it
  // in the local draft preserves both measurements and metadata on reload.
  const [tankOriginal] = useState(() => selectTankOriginal({ initial, restored: restoredDraft, correctingOperation: operation !== null }));
  /**
   * The record as it was when this editor OPENED, captured once.
   *
   * `initial` is a prop that follows the live listener: if another device
   * writes while the form is open, the prop moves to the newer version. The
   * edit must stay based on what the user actually saw — otherwise its
   * version base would silently follow the other write and the server would
   * accept an overwrite nobody reviewed. The live record is compared against
   * this snapshot only to WARN (see `changedElsewhere`).
   */
  const [openedRecord] = useState(operation ? tankOriginal ?? initial : restoredDraft?.base ?? initial);
  const [openedOperationVersion] = useState(operation?.version);
  const [openedOperationPriceKnown] = useState(() => Object.hasOwn(operation?.payload ?? {}, "pricePerLiter") && typeof operation?.payload?.pricePerLiter === "number" && Number.isFinite(operation.payload.pricePerLiter) && operation.payload.pricePerLiter >= 0);
  const editing = isEdit ? openedRecord : null;
  /** The record an edit is based on: the opened snapshot, or the rejected edit's base. */
  const [editBase] = useState<Fillup | null>(() => restoredDraft?.base ?? baseRecord ?? editing);
  const [operationDateInvalid] = useState(() => operation !== null && toEpochMillis(Object.hasOwn(operation.payload ?? {}, "date")
    ? operation.payload?.date : operation.beforeImage?.date) === null);
  const dateWasInvalid = openedRecord !== null && !Number.isFinite(openedRecord.date) || operationDateInvalid;

  const [date, setDate] = useState<number>(() =>
    restoredDraft?.date ?? (initial && Number.isFinite(initial.date) ? initial.date : stop?.at ?? Date.now()),
  );
  // A record whose date could not be read is saved only once the user has
  // deliberately set one.
  const [dateConfirmed, setDateConfirmed] = useState(restoredDraft?.dateConfirmed ?? !dateWasInvalid);
  const [odometer, setOdometer] = useState(() =>
    restoredDraft?.odometer ?? (initial && initial.odometer > 0 ? String(initial.odometer) : ""),
  );

  /**
   * The receipt: litres, price, total, and WHO set each.
   *
   * On an existing record the litres and the price are the measured facts and
   * count as authored. The total counts as authored only when it DISAGREES
   * with litres × price — a receipt with a discount on it — so editing the
   * litres of an ordinary record recomputes its total instead of turning the
   * stored total into a conflict. On a new record the price arrives as a
   * suggestion and only ever fills the one field nobody has typed.
   */
  const originalPriceKnown = openedRecord !== null && (openedRecord.pricePerLiter > 0 || (operation
    ? openedOperationPriceKnown : fillupPriceKnown.get(openedRecord.id) === true));
  const priceInteracted = useRef(!!restoredDraft);
  const [receipt, setReceipt] = useState<ReceiptState>(() => {
    if (restoredDraft) return restoredDraft.receipt;
    if (!initial) return { liters: "", pricePerLiter: "", totalCost: "", authored: [] };
    const expected = initial.liters * initial.pricePerLiter;
    const knownTotal = !initial.totalCostUnknown && Number.isFinite(initial.totalCost) && initial.totalCost >= 0;
    const totalIsOwn = knownTotal && (initial.totalCost === 0 || Math.abs(initial.totalCost - expected) > Math.max(1, expected * 0.01));
    return {
      liters: initial.liters > 0 ? String(initial.liters) : "",
      pricePerLiter: originalPriceKnown ? String(initial.pricePerLiter) : "",
      totalCost: knownTotal ? String(initial.totalCost) : "",
      authored: [
        ...(initial.liters > 0 ? (["liters"] as const) : []),
        ...(originalPriceKnown ? (["pricePerLiter"] as const) : []),
        ...(totalIsOwn ? (["totalCost"] as const) : []),
      ],
    };
  });

  const [tankDraft, setTankDraft] = useState<TankStateDraft>(() => {
    const draft = selectTankDraft(tankOriginal, restoredDraft?.tankDraft);
    return initial?.energyUnit === "kWh" && !restoredDraft
      ? withEndChoice(draft, initial.isFullTank ? "full" : initial.fillEndState === "partial" ? "partial" : null)
      : draft;
  });

  const [continuityBreak, setContinuityBreak] = useState(
    restoredDraft?.continuityBreak ?? initial?.continuityBreakBefore === true,
  );

  /**
   * Whether the price paid was also the price on the pump.
   *
   * On an edit the answer is reconstructed from what is STORED: a posted
   * price equal to the paid one was "same"; a different one was "different",
   * with that price — never "same" by default, which used to overwrite a
   * distinct pump price with the paid one on any re-save.
   */
  const [pumpAnswer] = useState<PumpAnswer>(() => {
    if (restoredDraft) return restoredDraft.pumpAnswer;
    if (initial?.postedPricePerLiter == null) return "unanswered";
    return Math.abs(initial.postedPricePerLiter - initial.pricePerLiter) < 1e-9 ? "same" : "different";
  });
  const [pumpPrice] = useState(() =>
    restoredDraft?.pumpPrice ?? (initial?.postedPricePerLiter != null ? String(initial.postedPricePerLiter) : ""),
  );
  const [pumpTouched] = useState(restoredDraft?.pumpTouched ?? false);
  const [clearStoredPosted, setClearStoredPosted] = useState(() => (restoredDraft as { clearStoredPosted?: unknown } | null)?.clearStoredPosted === true);
  const [station, setStation] = useState<Station | null>(restoredDraft ? restoredDraft.station : initial?.station ?? stop?.station ?? null);
  const [stationAuto, setStationAuto] = useState(restoredDraft?.stationAuto ?? !!stop?.station);
  const [notes, setNotes] = useState(restoredDraft?.notes ?? initial?.notes ?? "");

  const [stationSheetOpen, setStationSheetOpen] = useState(false);
  const [dateSheetOpen, setDateSheetOpen] = useState(false);
  // The latest allowed date, sampled when the sheet is opened (an event), so
  // the render itself never reads the clock.
  const [dateSheetNow, setDateSheetNow] = useState(() => Date.now());
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [shaking, setShaking] = useState(false);
  const totalInput = useRef<HTMLInputElement>(null);
  const saveLock = useRef(false);
  /** This form's scan attempts; the saved numbers become their label. Kept in the draft, so a reload does not lose them. */
  const [scanBook, setScanBook] = useState<ScanBook>(() => readScanBook(restoredDraft?.scan) ?? newScanBook());
  const origins=useRef<Partial<Origins>>({});
  const scanBookRef = useRef(scanBook);
  const recordScanAttempt = useCallback((attempt: Parameters<typeof recordScanSample>[1], labelable: boolean) => {
    if (!user||activeVehicle?.sharedAccess) return;
    const book = scanBookRef.current, count = Math.min(99, book[attempt.kind] + 1);
    const entry = recordScanSample({ uid: user.uid, session: book.session, attempt: count }, attempt);
    const partial=entry?.origin && attempt.kind==='pump' && !labelable && attempt.protected!==3;
    const keep=entry && (partial || (labelable && (!attempt.confirmed || entry.origin)));
    const next = { ...book, [attempt.kind]: count, samples: keep ? [...book.samples, {...entry,partial:!!partial}].slice(-50) : book.samples };
    scanBookRef.current = next; setScanBook(next);
  }, [user,activeVehicle?.sharedAccess]);
  const tireAir = useTireAir();
  const [saved, setSaved] = useState<SavedSession | null>(null);
  const committedSaved = useRef<SavedSession | null>(null);
  useLayoutEffect(() => { committedSaved.current = saved; }, [saved]);
  const [undoExpired, setUndoExpired] = useState(false);
  const [writeState, setWriteState] = useState<SavedWriteState>("pending");
  const [undoBusy, setUndoBusy] = useState(false);
  const [pumpDifferent, setPumpDifferent] = useState(false);
  const [confirmedPumpPrice, setConfirmedPumpPrice] = useState("");
  const [pumpWriteState, setPumpWriteState] = useState<PumpWriteState>("idle");
  const [pumpError, setPumpError] = useState<string | null>(null);
  const [pumpScopeKind, setPumpScopeKind] = useState<PumpRuleScope["kind"] | null>(null);
  const historyComplete = !loadingFillups && !fillupsError && malformedFillups.length === 0;

  const draft = useMemo(() => ({ base: editBase, tankOriginal, receiptImport, date, dateConfirmed, odometer, receipt, tankDraft,
    continuityBreak, pumpAnswer, pumpPrice, pumpTouched, clearStoredPosted, station, stationAuto, notes, scan: scanBook }),
    [editBase, tankOriginal, receiptImport, date, dateConfirmed, odometer, receipt, tankDraft, continuityBreak, pumpAnswer, pumpPrice, pumpTouched, clearStoredPosted, station, stationAuto, notes, scanBook]);
  const initialDraft = useRef(draft);
  const humanInput = odometer.trim() || receipt.liters.trim() || receipt.authored.length > 0 ||
    notes.trim() || hasTankAnswer(tankDraft) || pumpTouched || clearStoredPosted || date !== initialDraft.current.date ||
    continuityBreak !== initialDraft.current.continuityBreak ||
    (!stationAuto && JSON.stringify(station) !== JSON.stringify(initialDraft.current.station));
  const draftDirty = !!restoredDraft || (!!humanInput && JSON.stringify(draft) !== JSON.stringify(initialDraft.current));
  useAppUpdateBlocker((draftStorageFailed && draftDirty && !saved) || saving || pumpWriteState === "journaling");
  useEffect(() => {
    if (draftCleared.current) return;
    if(activeVehicle?.sharedAccess){setDraftStorageFailed(Boolean(draftDirty));return;}
    if (!draftDirty) { removeFillupDraft(draftKey); return; }
    setDraftStorageFailed(!writeFillupDraft(draftKey, draft));
  }, [draft, draftDirty, draftKey,activeVehicle?.sharedAccess]);
  useEffect(() => {
    if (!draftStorageFailed || !draftDirty) return;
    const preventLoss = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [draftStorageFailed, draftDirty]);
  function canLeaveDraft() {
    return !draftStorageFailed || !draftDirty || window.confirm("לא ניתן לשמור טיוטה במכשיר. לצאת ולאבד את הפרטים?");
  }
  useBackGuard(true, () => !saveLock.current && !undoBusy && pumpWriteState !== "journaling" && (saved !== null || canLeaveDraft()));
  // These loading placeholders are visible before the lazy sheet registers.
  useBackLayer(importOpen, () => setImportOpen(false));
  useBackLayer(scanOpen, () => setScanOpen(false));

  // A recovered create can already be visible under the same document id.
  // Every form evaluates one candidate, never its listener copy a second time.
  const candidateId = openedRecord?.id ?? operation?.docId ?? null;
  const others = useMemo(
    () => (candidateId ? fillups.filter((f) => f.id !== candidateId) : fillups),
    [fillups, candidateId],
  );

  /* ---------- concurrent edits ---------- */

  /**
   * The record as it was when this editor opened. If a later snapshot brings
   * a DIFFERENT version (another tab, another device), the user is told and
   * offered a reload; their typing is never overwritten underneath them.
   */
  const comparisonBase = operation ? editBase : editing;
  const baseline = useMemo(
    () => (comparisonBase ? JSON.stringify(serializeFillupPatch(comparisonBase)) : null),
    // Both comparison bases are immutable opening snapshots in this keyed editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const live = comparisonBase ? fillups.find((entry) => entry.id === comparisonBase.id) ?? null : null;
  const changedElsewhere =
    baseline !== null && live !== null && JSON.stringify(serializeFillupPatch(live)) !== baseline;
  const deletedElsewhere = baseline !== null && live === null && !dateWasInvalid;

  /* ---------- price chain ---------- */

  const [priceScope, setPriceScope] = useState<PumpRuleScope | null>(null);
  useEffect(() => {
    let current = true;
    setPriceScope(null);
    if (activeVehicle && priceRulesStatus === "ready") {
      void buildPumpRuleScope({ vehicleId: activeVehicle.id, fuelType: activeVehicle.fuelType,
        station, occupiedRules: rawPriceRules }).then(result => {
          if (current) setPriceScope(result.ok ? result.scope : null);
        });
    }
    return () => { current = false; };
  }, [activeVehicle, station, rawPriceRules, priceRulesStatus]);
  const publicPrice = useMemo(() => resolveStationPrice({
    stationId: publicPriceStationId(station), fuelType: activeVehicle?.fuelType ?? "95",
    regulated: adaptLegacyConfig(prices), now: date,
  }), [station, activeVehicle?.fuelType, prices, date]);
  const resolved = useMemo(() => electric ? { price: null, label: "" } : activeVehicle ? suggestFillupPrice({
    publicResolved: publicPrice, date, now: Date.now(), vehicle: activeVehicle, station,
    config: prices, scope: priceScope, eligibleRules: eligiblePriceRules,
    lastPaid: others.filter(fill => fill.pricePerLiter > 0 || fill.pricePerLiter === 0 && fillupPriceKnown.get(fill.id) === true)
      .map(fill => ({ ...fill, vehicleId: activeVehicle.id })),
  }) : { price: null, label: "בחרו רכב כדי להמשיך" },
  [electric, publicPrice, date, activeVehicle, station, prices, priceScope, eligiblePriceRules, others, fillupPriceKnown]);

  useEffect(() => {
    if (!openedRecord || openedRecord.pricePerLiter !== 0 || !originalPriceKnown || priceInteracted.current) return;
    const current = fillups.find(fill => fill.id === openedRecord.id);
    if (!operation && current && current.pricePerLiter !== 0) return;
    setReceipt(current => current.pricePerLiter.trim() === "" && !current.authored.includes("pricePerLiter")
      ? { ...current, pricePerLiter: "0", authored: [...current.authored, "pricePerLiter"] } : current);
  }, [openedRecord, originalPriceKnown, fillups, operation]);

  // A suggestion fills the price only while nobody has typed it, and never
  // moves a typed litres or total (see receipt.ts). Runs again when the date
  // moves to a different effective price or a late price arrives.
  useEffect(() => {
    setReceipt(current => {
      if (metered) return current;
      // A normalized legacy zero is not evidence of a price. Await raw proof or explicit typing.
      if (openedRecord?.pricePerLiter === 0) return current;
      if (resolved.price === 0 && !current.authored.includes("pricePerLiter") &&
          !(current.authored.includes("liters") && current.authored.includes("totalCost"))) {
        return { ...current, pricePerLiter: "0",
          ...(!current.authored.includes("liters") ? { liters: "" } : {}),
          ...(!current.authored.includes("totalCost") ? { totalCost: "" } : {}) };
      }
      if (resolved.price !== null) return suggestReceiptPrice(current, resolved.price);
      return clearReceiptPriceSuggestion(current);
    });
  }, [resolved.price, openedRecord?.pricePerLiter, metered]);

  const { liters: litersValue, pricePerLiter: receiptPrice, totalCost: totalValue } = receiptNumbers(receipt);
  const priceValue = metered && litersValue > 0 && Number.isFinite(totalValue) ? totalValue / litersValue : receiptPrice;
  const conflict = receiptConflict(receipt);

  /* ---------- geolocation → station suggestion ---------- */

  const pastStations = useMemo(() => {
    const map = new Map<string, Station>();
    for (const fillup of [...fillups].sort((a, b) => b.date - a.date)) {
      const name = fillup.station?.name?.trim();
      if (!name || !fillup.station) continue;
      const key = stationKey(fillup.station);
      if (!map.has(key)) map.set(key, fillup.station);
    }
    return [...map.values()];
  }, [fillups]);
  const pastStationsRef = useRef(pastStations);
  useLayoutEffect(() => { pastStationsRef.current = pastStations; }, [pastStations]);

  const lastPaidByStation = useMemo(() => {
    const map = new Map<string, { price: number; observedAt: number }>();
    for (const fillup of [...fillups].sort((a, b) => b.date - a.date)) {
      if (fillup.date > date || fillup.fuelType !== activeVehicle?.fuelType || !Number.isFinite(fillup.pricePerLiter) ||
          fillup.pricePerLiter < 0 || fillup.pricePerLiter === 0 && fillupPriceKnown.get(fillup.id) !== true) continue;
      const entry = { price: fillup.pricePerLiter, observedAt: fillup.date };
      const id = publicPriceStationId(fillup.station);
      const name = reusableStationName(fillup.station?.name);
      const key = id ? `id:${id}` : !fillup.station?.stationId && name ? `name:${name}` : null;
      if (key && !map.has(key)) map.set(key, entry);
    }
    return map;
  }, [fillups, date, activeVehicle?.fuelType, fillupPriceKnown]);

  const [geo, setGeo] = useState<GeoResult>({ status: "idle", position: null, nearby: [] });
  const geoRequested = useRef(false);
  const geoRequest = useRef(0);
  const stationSelection = useRef(0);

  /** A station the driver used before within 300 m wins over the catalog's nearest. */
  const nearestStation = useCallback((here: { lat: number; lng: number }, nearby: readonly NearbyStation[]): Station | null => {
    let bestPast: Station | null = null;
    let bestPastDistance = Number.POSITIVE_INFINITY;
    // The list as it is now: fill-ups often arrive while the position is still being found.
    for (const candidate of pastStationsRef.current) {
      if (candidate.lat === undefined || candidate.lng === undefined) continue;
      const distance = distanceMeters({ lat: candidate.lat, lng: candidate.lng }, here);
      if (distance < bestPastDistance) {
        bestPastDistance = distance;
        bestPast = candidate;
      }
    }
    return bestPast && bestPastDistance <= 300 ? bestPast : nearby[0] ? toStation(nearby[0]) : null;
  }, []);

  const detectStation = useCallback(
    async (manual = false) => {
      if (!manual && geoRequested.current) return;
      geoRequested.current = true;
      const stillMounted = captureUi();
      const request = geoRequest.current + 1;
      geoRequest.current = request;
      const selection = stationSelection.current;
      setGeo((current) => ({ ...current, status: "locating" }));

      const result = await locateStations();
      // The account or vehicle changed while locating, or React re-ran the effects of a
      // form that opened with its vehicle already loaded: discard this answer and, when
      // the form is still on screen, ask again for the scope it has now.
      if (!stillMounted()) {
        if (!manual && request === geoRequest.current) { geoRequested.current = false; if (captureUi()()) void detectStation(); }
        return;
      }
      if (request !== geoRequest.current) return;
      setGeo(result);
      if (selection !== stationSelection.current) return;
      if (result.status !== "ok" || result.position === null) return;

      const chosen = nearestStation(result.position, result.nearby);
      if (!chosen) return;
      setStation(chosen);
      setStationAuto(true);
    },
    [captureUi, nearestStation],
  );

  // A photo chosen from the device says where and when it was taken: the station nearest to
  // that spot and that time fill the form, unless the driver already chose them by hand.
  const stationRef = useRef(station), stationAutoRef = useRef(stationAuto);
  useLayoutEffect(() => { stationRef.current = station; stationAutoRef.current = stationAuto; }, [station, stationAuto]);
  const dateTouched = useRef(Boolean(restoredDraft) || isEdit || operation !== null);
  const [dateFromPhoto, setDateFromPhoto] = useState(false);
  const dateFromPhotoRef = useRef(false);
  const stationFromPhoto = useRef(false);
  const applyPhotoMetadata = useCallback(async (metadata: PhotoMetadata, kind: DisplayKind, live = false) => {
    if (isEdit || operation) return;
    if (metadata.takenAt !== null && !dateTouched.current && photoTimeUsable(metadata.takenAt, Date.now())) {
      // The pump photo is the fill-up; an odometer photo only fills a time the pump photo did not.
      if (kind === "pump" || !dateFromPhotoRef.current) { setDate(metadata.takenAt); setDateConfirmed(true); setDateFromPhoto(true); dateFromPhotoRef.current = true; }
    }
    // The odometer is often photographed later, at home: it never moves a station the pump photo chose.
    if (kind === "odometer" && stationFromPhoto.current) return;
    if (stationRef.current && !stationAutoRef.current) return;   // a station chosen by hand stays
    if (!metadata.position) {
      // No position in the file (phone pickers strip it), or read live from the camera: a photo
      // taken just now was taken here, so the device's current location stands in.
      if (!(live || photoJustTaken(metadata.takenAt, Date.now())) || stationRef.current) return;
      const permission = await navigator.permissions?.query({ name: "geolocation" }).then(state => state.state).catch(() => "prompt");
      if (permission !== "denied") void detectStation(true);
      return;
    }
    const stillMounted = captureUi();
    const selection = stationSelection.current;
    const request = geoRequest.current + 1;
    geoRequest.current = request; geoRequested.current = true;
    const catalog = await loadStationCatalog().catch(() => null);
    if (!stillMounted() || selection !== stationSelection.current) return;
    const nearby = findNearby(catalog, metadata.position, 400);
    if (request === geoRequest.current) setGeo({ status: nearby.length > 0 ? "ok" : "none", position: metadata.position, nearby });
    const chosen = nearestStation(metadata.position, nearby);
    if (!chosen) return;
    if (stationRef.current && !stationAutoRef.current) return;   // a station chosen by hand stays
    setStation(chosen); setStationAuto(true); stationFromPhoto.current = true;
  }, [isEdit, operation, captureUi, nearestStation, detectStation]);

  // Explicit proximity sorting refreshes location without choosing a station.
  // Invalidate an earlier automatic suggestion before requesting a fresh fix.
  const locateForOrdering = useCallback(async (): Promise<GeoResult | null> => {
    geoRequested.current = true;
    const stillMounted = captureUi();
    const request = geoRequest.current + 1;
    geoRequest.current = request;
    const selection = stationSelection.current;
    setGeo(current => ({ ...current, status: "locating" }));

    const result = await locateStations(400, { maximumAge: 0 });
    if (!stillMounted() || request !== geoRequest.current) return null;
    setGeo(current => result.position ? result : { ...current, status: result.status });
    if (selection !== stationSelection.current) return null;
    return result;
  }, [captureUi]);

  // Suggest a station automatically only when location permission already exists.
  // The station picker explains the use of location before the first request.
  useEffect(() => {
    if (electric || isEdit || station || operation || stop || !activeVehicle) return;
    let active = true;
    void navigator.permissions?.query({ name: "geolocation" }).then(permission => {
      if (active && permission.state === "granted") void detectStation();
    }).catch(() => undefined);
    return () => { active = false; };
  }, [electric, isEdit, station, operation, stop, detectStation, activeVehicle]);

  /* ---------- validation ---------- */

  const odometerParsed = parseNumberInput(odometer, "odometer");
  const odometerValue = odometerParsed.value;
  const litersParsed = parseNumberInput(receipt.liters, "liters");
  const priceParsed = parseNumberInput(receipt.pricePerLiter, "price");

  const bounds = useMemo(() => odometerBounds(others, date), [others, date]);
  const suggestedOdometer = odometerSuffix(bounds.min,bounds.max,suffix);

  const blockMessage = useMemo(() => {
    if (!odometer) return null;
    return hardBlock({ date, odometer: odometerValue }, others);
  }, [odometer, odometerValue, date, others]);

  /**
   * Capacity, from the same ladder the rest of the app uses, with its
   * provenance. `capacityLitersAtEntry` records which revision every
   * derivation on this record was made against.
   */
  const capacity = useMemo(() => resolveCapacity(activeVehicle, fillups), [activeVehicle, fillups]);

  // New physical answers use the protected resolver. Untouched measurements
  // retain their provenance; a quantity edit updates only dependent evidence.
  const tankState = useMemo(
    () =>
      resolveEditedTank({
        original: tankOriginal,
        draft: tankDraft,
        litersAdded: Number.isFinite(litersValue) && litersValue > 0 ? litersValue : null,
        capacity,
      }),
    [tankOriginal, tankDraft, litersValue, capacity],
  );
  const endChoice = effectiveEndChoice(tankDraft);
  const isFullTank = tankState.isFullTank;
  const effectiveFillEndState = tankState.endState;

  const warnings = useMemo(() => {
    if (electric || !odometer || !receipt.liters) return [];
    return softWarnings(
      {
        date,
        odometer: odometerValue,
        liters: litersValue,
        pricePerLiter: priceValue,
        isFullTank,
        fillEndState: effectiveFillEndState,
        continuityBreakBefore: continuityBreak,
      },
      others,
      activeVehicle,
      undefined,
      capacity,
    );
  }, [
    electric,
    odometer,
    receipt.liters,
    date,
    odometerValue,
    litersValue,
    priceValue,
    isFullTank,
    effectiveFillEndState,
    continuityBreak,
    others,
    activeVehicle,
    capacity,
  ]);

  const draftEvaluation = useMemo(() => {
    if (!Number.isFinite(odometerValue) || !Number.isFinite(litersValue)) return null;
    return evaluateDraft(
      {
        date,
        odometer: odometerValue,
        liters: litersValue,
        pricePerLiter: priceValue,
        totalCost: Number.isFinite(totalValue) ? totalValue : undefined,
        isFullTank,
        fillEndState: effectiveFillEndState,
        continuityBreakBefore: continuityBreak,
      },
      others,
      editing?.id,
    );
  }, [
    date,
    odometerValue,
    litersValue,
    priceValue,
    totalValue,
    isFullTank,
    effectiveFillEndState,
    continuityBreak,
    others,
    editing,
  ]);

  /**
   * The document exactly as it will be written, built from the same
   * serializer every write goes through, and validated against the same
   * bounds the server enforces — so a doomed write never leaves the device.
   */
  const nextRecord = useMemo<FillupWrite | null>(() => {
    if (!activeVehicle) return null;
    if (!Number.isFinite(odometerValue) || !Number.isFinite(litersValue)) return null;
    if (!Number.isFinite(priceValue)) return null;

    return {
      date,
      odometer: odometerValue,
      liters: litersValue,
      pricePerLiter: priceValue,
      totalCost: totalValue,
      isFullTank,
      // The boolean is a projection of the user's stated end state; the real
      // provenance lives in the tank fields. An edit keeps what was stored.
      fullTankSource: openedRecord?.fullTankSource ?? "user",
      continuityBreakBefore: continuityBreak,
      ...(metered ? {
        energyUnit: "kWh" as const,
        isFullTank: endChoice === "full",
        fillEndState: endChoice === "full" ? "full" as const : endChoice === "partial" ? "partial" as const : "unknown" as const,
        fillEndStateSource: endChoice === "full" || endChoice === "partial" ? "user-confirmed" as const : "unknown" as const,
      } : tankState.fields),
      // Only ever set from an explicit answer; an untouched question on an
      // edit keeps the stored pump price exactly, including a distinct one.
      postedPricePerLiter: clearStoredPosted ? null : openedRecord?.postedPricePerLiter ?? null,
      fuelType: openedRecord?.fuelType ?? activeVehicle.fuelType,
      station: station ?? null,
      notes: notes.trim() || null,
      // Import provenance and creation metadata travel unchanged.
      importSource: openedRecord?.importSource ?? (receiptImport ? RECEIPT_SOURCE : undefined),
      importBatchId: openedRecord?.importBatchId ?? receiptImport?.textHash,
      importRowHash: openedRecord?.importRowHash ?? receiptImport?.hash,
      schemaVersion: openedRecord?.schemaVersion,
      createdAt: openedRecord?.createdAt ?? null,
    };
  }, [
    activeVehicle,
    receiptImport,
    odometerValue,
    litersValue,
    priceValue,
    totalValue,
    date,
    isFullTank,
    openedRecord,
    continuityBreak,
    tankState.fields,
    metered,
    endChoice,
    clearStoredPosted,
    station,
    notes,
  ]);

  const fieldErrors = useMemo<FieldError[]>(
    () => (nextRecord ? validateFillupInput({ ...nextRecord, notes }) : []),
    [nextRecord, notes],
  );
  const errorFor = (field: FieldError["field"]) =>
    fieldErrors.find((entry) => entry.field === field)?.message ?? null;

  const canSave =
    nextRecord !== null &&
    odometerValue > 0 &&
    litersValue > 0 &&
    priceValue >= 0 &&
    Number.isFinite(totalValue) && totalValue >= 0 &&
    !blockMessage &&
    fieldErrors.length === 0 &&
    dateConfirmed &&
    !saving;

  const visibleErrors: Partial<Record<FieldError["field"], string>> = {};
  if (submitAttempted) {
    for (const entry of fieldErrors) visibleErrors[entry.field] ??= entry.message;
    if (!Number.isFinite(totalValue) || totalValue < 0) visibleErrors.totalCost ??= "חסר סכום תקין";
    if (!Number.isFinite(litersValue) || litersValue <= 0) visibleErrors.liters ??= "חסרים ליטרים";
    if (!Number.isFinite(priceValue) || priceValue < 0) visibleErrors.pricePerLiter ??= "חסר מחיר לליטר";
    if (!Number.isFinite(odometerValue) || odometerValue <= 0) visibleErrors.odometer ??= "חסר קילומטראז׳";
  }

  useEffect(() => {
    if (!shaking) return;
    const timer = setTimeout(() => setShaking(false), 420);
    return () => clearTimeout(timer);
  }, [shaking]);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setUndoExpired(true), Math.max(0, saved.deadline - Date.now()));
    const stillMounted = captureUi();
    void saved.submission.receipt.settled.then(accepted => {
      if (stillMounted() && saved.submission.isCurrent()) setWriteState(accepted ? "accepted" : "attention");
    });
    return () => clearTimeout(timer);
  }, [saved, captureUi]);

  function clearDraft() {
    draftCleared.current = true;
    removeFillupDraft(draftKey);
  }
  function openDate() {
    setDateSheetNow(Date.now());
    setDateSheetOpen(true);
  }
  function chooseStation(next: Station | null) {
    stationSelection.current = stationSelection.current + 1;
    setStation(next);
    setStationAuto(false);
    setStationSheetOpen(false);
  }
  function attemptInvalidSave() {
    setSubmitAttempted(true);
    setShaking(true);
    if (errorFor("notes")) setMoreOpen(true);
    requestAnimationFrame(() => {
      const first = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        '[data-testid="fillup-form"] [aria-invalid="true"]',
      );
      if (!dateConfirmed) document.querySelector<HTMLButtonElement>('[data-testid="fillup-date"]')?.focus();
      else (first ?? totalInput.current)?.focus();
    });
  }

  const undoSaved = useCallback(async (session: SavedSession, leaveSaved: boolean) => {
    if (Date.now() >= session.deadline || session.lock.action !== "idle" || !session.submission.isCurrent() || !session.submission.undoCreation) return;
    session.lock.action = "undo";
    session.labels.cancel();
    const stillMounted = captureUi();
    if (stillMounted()) setUndoBusy(true);
    try {
      const receipt = await session.submission.undoCreation();
      if (!session.submission.isCurrent()) return;
      void receipt.settled.then(accepted => {
        if (!session.submission.isCurrent()) return;
        showToast({ tone: accepted ? "success" : "info", title: accepted ? "התדלוק בוטל" : "בקשת הביטול דורשת בדיקה",
          detail: accepted ? undefined : "הנתונים שמורים בשינויים שעוד לא עלו לענן" });
      });
      if (leaveSaved && stillMounted()) navigate("/", { replace: true });
    } catch (error) {
      if (!session.submission.isCurrent()) return;
      session.lock.action = "idle";
      session.labels.flush();
      if (stillMounted()) setUndoBusy(false);
      showToast({ tone: "error", title: error instanceof Error ? error.message : "הביטול לא נשמר", detail: "התדלוק נשאר כמו שנשמר" });
    }
  }, [captureUi, navigate, showToast]);

  const transferRemainingUndo = useCallback((session: SavedSession) => {
    if (!session.submission.isCurrent()) return;
    const remaining = session.deadline - Date.now();
    if (remaining > 0 && session.lock.action === "idle" && !session.lock.transferred) {
      session.lock.transferred = true;
      showToast({ tone: "info", title: "תדלוק חדש", duration: remaining,
        undoLabel: "ביטול", onUndo: () => undoSaved(session, false) });
    }
  }, [showToast, undoSaved]);
  useEffect(() => () => {
    // Browser Back has the same remaining Undo as Done. The provider guard
    // rejects account/vehicle changes; StrictMode's initial cleanup has no save.
    const session = committedSaved.current;
    if (session) transferRemainingUndo(session);
  }, [transferRemainingUndo]);

  function finishSaved() {
    if (!saved || !saved.submission.isCurrent()) return;
    const leave = () => {
      if (!saved.submission.isCurrent()) return;
      transferRemainingUndo(saved);
      navigate("/", { replace: true });
    };
    const { written } = saved.result;
    if (writeState !== "attention" && written.energyUnit !== "kWh" && !written.importSource && !written.importBatchId
      && tireAir?.presentAtFinish(written.id, leave)) return;
    leave();
  }

  async function save() {
    if (saveLock.current) return;
    if (!canSave || !activeVehicle || !nextRecord) { attemptInvalidSave(); return; }
    saveLock.current = true;
    setSubmitAttempted(true);
    setSaving(true);
    const stillMounted = captureUi();
    const vehicle = { ...activeVehicle };
    const history = others.map(fill => ({ ...fill, station: fill.station ? { ...fill.station } : null }));
    const submitted: { current: FillupSubmission | null; at: number } = { current: null, at: 0 };
    const finishMeasurement = measureNewFillup ? beginFillupSave() : () => {};
    const onSubmitted = (entry: FillupSubmission) => {
      submitted.current = entry;
      submitted.at = Date.now();
    };
    // Labelled once the undo window has passed; an undone save labels nothing.
    const labelScans = () => {
      const book=scanBookRef.current;
      const fields=savedOrigins(receipt,origins.current,restoredDraft?'restored':editing?'protected':'unknown');
      const entries=book.samples.map(e=>e.applied===undefined?e:{...e,
        provenance:{...fields,applied:e.applied,multiple:book[e.kind]>1}});
      scanBookRef.current = { ...scanBookRef.current, samples: [] };
      return scheduleScanLabels(user?.uid ?? "", entries, { total: String(nextRecord.totalCost), liters: String(nextRecord.liters), odometer: String(nextRecord.odometer) });
    };
    try {
      if (editing && (!operation || operation.opType === "update" || operation.kind === "fillup.update")) {
        const previous: Fillup = { ...(editBase ?? editing), station: (editBase ?? editing).station ? { ...(editBase ?? editing).station! } : null };
        await updateFillup(editing.id, nextRecord, previous, {
          replaceOpId: operation?.opId ?? null, replaceVersion: openedOperationVersion, vehicleId: operation?.vehicleId ?? vehicle.id, onSubmitted,
        });
        const labels = labelScans();
        const submission = submitted.current;
        void submission?.receipt.settled.then(ok=>{if(!ok)labels.cancel();});
        clearDraft();
        if (!stillMounted() || !submission?.isCurrent()) return;
        const undoDeadline = Date.now() + 5000;
        let undoUsed = false;
        const undoEdit = !submission.undoEdit ? undefined : async () => {
          if (!submission.isCurrent()) return;
          undoUsed = true;
          labels.cancel();
          try {
            const receipt = await submission.undoEdit!();
            if (!(await receipt.settled) && submission.isCurrent()) {
              showToast({ tone: "error", title: "הביטול לא אושר", detail: "הבקשה נשמרה לבדיקה" });
            }
          }
          catch (error) { labels.flush(); if (submission.isCurrent()) showToast({ tone: "error", title: error instanceof Error ? error.message : "הביטול לא נשמר" }); }
        };
        // Keep Undo available during handoff without claiming a server receipt.
        const undoToast = undoEdit ? showToast({ tone: "info", title: "עריכת תדלוק", duration: 5000,
          undoLabel: "ביטול", onUndo: undoEdit }) : undefined;
        void submission.receipt.settled.then(accepted => {
          if (!submission.isCurrent() || undoUsed) return;
          if (!accepted) {
            showToast({ tone: "error", title: "שמירת התדלוק דורשת בדיקה", detail: "אפשר לבדוק בשינויים שעוד לא עלו לענן." });
            return;
          }
          if (undoToast !== undefined) dismissToast(undoToast);
          const remaining = undoDeadline - Date.now();
          showToast({ tone: "success", title: "התדלוק עודכן", duration: remaining > 0 ? remaining : 5000,
            undoLabel: remaining > 0 && undoEdit ? "ביטול" : undefined,
            onUndo: remaining > 0 ? undoEdit : undefined });
        });
        navigate(operation ? "/settings/unsynced" : "/", { replace: true });
      } else {
        const queuedId = await addFillup(nextRecord, { replaceOpId: operation?.opId ?? null, replaceVersion: openedOperationVersion,
          vehicleId: operation?.vehicleId ?? vehicle.id, parkedStopId:stop?.id, onSubmitted });
        if (queuedId && parked) trackUsage('parked_record_saved');
        if (queuedId && stop) void finishStop((user?.uid ?? '') + '/' + vehicle.id,stop.id).catch(()=>{});
        finishMeasurement(!!queuedId);
        const labels = labelScans();
        const submission = submitted.current;
        void submission?.receipt.settled.then(ok=>{if(!ok)labels.cancel();});
        clearDraft();
        if (!stillMounted() || !submission?.isCurrent()) return;
        const session: SavedSession = { labels,
          submission, result: savedFillupResult(submission.written, history, vehicle, prices, historyComplete),
          vehicleId: vehicle.id, fuelType: submission.written.fuelType ?? vehicle.fuelType,
          deadline: submitted.at + 5000, lock: { action: "idle", transferred: false },
        };
        if (operation) {
          if (submission.undoCreation) showToast({ tone: "info", title: "שליחה מחדש",
            duration: Math.max(1, session.deadline - Date.now()),
            undoLabel: "ביטול", onUndo: () => undoSaved(session, false) });
          navigate("/settings/unsynced", { replace: true });
        } else {
          setUndoExpired(Date.now() >= session.deadline);
          setWriteState("pending");
          setSaved(session);
          window.scrollTo({ top: 0, behavior: "instant" });
        }
      }
    } catch (error) {
      finishMeasurement(false);
      if (!stillMounted()) return;
      showToast({ tone: "error", title: error instanceof Error ? error.message : "השמירה נכשלה",
        detail: error instanceof OutboxStorageError ? "הפרטים נשארו בטופס. פנו מקום ונסו שוב." : "הפרטים נשארו בטופס", duration: 8000 });
    } finally {
      saveLock.current = false;
      if (stillMounted()) setSaving(false);
    }
  }

  async function remove() {
    if (!editing || saveLock.current) return;
    saveLock.current = true;
    setSaving(true);
    setConfirmDelete(false);
    const stillMounted = captureUi();
    const snapshot: Fillup = { ...editing, station: editing.station ? { ...editing.station } : null };
    const submitted: { current: FillupSubmission | null } = { current: null };
    try {
      await deleteFillup(snapshot, { vehicleId: activeVehicle?.id, onSubmitted: entry => { submitted.current = entry; } });
      const submission = submitted.current;
      clearDraft();
      if (!stillMounted() || !submission?.isCurrent()) return;
      void submission.receipt.settled.then(accepted => {
        if (!submission.isCurrent()) return;
        showToast({ tone: accepted ? "success" : "info", title: accepted ? "התדלוק נמחק" : "המחיקה דורשת בדיקה",
          detail: accepted ? undefined : "בקשת המחיקה שמורה במכשיר", duration: 5000,
          undoLabel: accepted && submission.restoreDeleted ? "שחזור" : undefined,
          onUndo: accepted && submission.restoreDeleted ? async () => {
            if (!submission.isCurrent()) return;
            try {
              const receipt = await submission.restoreDeleted!();
              if (!submission.isCurrent()) return;
              const restored = await receipt.settled;
              if (submission.isCurrent()) showToast({ tone: restored ? "success" : "info", title: restored ? "התדלוק שוחזר" : "בקשת השחזור דורשת בדיקה" });
            } catch (error) { if (submission.isCurrent()) showToast({ tone: "error", title: error instanceof Error ? error.message : "השחזור לא נשמר" }); }
          } : undefined,
        });
      });
      navigate("/history", { replace: true });
    } catch (error) {
      if (stillMounted()) showToast({ tone: "error", title: error instanceof Error ? error.message : "המחיקה לא נשמרה" });
    } finally {
      saveLock.current = false;
      if (stillMounted()) setSaving(false);
    }
  }

  function confirmationAllowed(session: SavedSession) {
    return session.submission.isCurrent() &&
      writeState === "accepted" && session.lock.action === "idle";
  }
  async function confirmSamePrice() {
    if (!saved || !confirmationAllowed(saved)) return;
    saved.lock.action = "pump";
    const stillMounted = captureUi();
    setPumpError(null);
    setPumpWriteState("journaling");
    const submitted: { current: FillupSubmission | null } = { current: null };
    try {
      const previous = { ...saved.submission.written };
      await updateFillup(previous.id, { ...previous, postedPricePerLiter: previous.pricePerLiter }, previous, {
        vehicleId: saved.vehicleId, onSubmitted: entry => { submitted.current = entry; },
      });
      const mutation = submitted.current;
      if (!stillMounted() || !saved.submission.isCurrent()) return;
      if (!mutation) throw new Error("האישור לא נרשם. נסו שוב.");
      setPumpWriteState("pending");
      const accepted = await mutation.receipt.settled;
      if (stillMounted() && saved.submission.isCurrent()) setPumpWriteState(accepted ? "accepted" : "attention");
    } catch (error) {
      if (!stillMounted() || !saved.submission.isCurrent()) return;
      saved.lock.action = "idle";
      setPumpWriteState("idle");
      setPumpError(error instanceof Error ? error.message : "האישור לא נשמר");
    }
  }
  function showDifferentPrice() {
    if (!saved || !confirmationAllowed(saved)) return;
    setPumpDifferent(true);
    setPumpError(null);
  }
  async function confirmDifferentPrice() {
    if (!saved || !confirmationAllowed(saved) || priceRulesStatus !== "ready") return;
    const typed = parseNumberInput(confirmedPumpPrice, "price").value;
    if (!Number.isFinite(typed)) { setPumpError("הזינו את המחיר שהיה במשאבה"); return; }
    saved.lock.action = "pump";
    const stillMounted = captureUi();
    const raw = rawPriceRules;
    setPumpError(null);
    setPumpWriteState("journaling");
    try {
      const scoped = await buildPumpRuleScope({ vehicleId: saved.vehicleId, fuelType: saved.fuelType,
        station: saved.submission.written.station ?? null, receiptId: saved.submission.written.id,
        occupiedRules: raw });
      if (!saved.submission.isCurrent()) return;
      if (!scoped.ok) throw new Error(scoped.reason === "hash-unavailable"
        ? "לא ניתן לזהות את התחנה כרגע. המחיר שהקלדתם נשאר כאן."
        : "ההתאמה לא נרשמה כדי לא להחליף כלל אחר. המחיר נשאר כאן.");
      const created = createPumpPriceRule({ scope: scoped.scope, savedPaidPricePerLiter: saved.submission.written.pricePerLiter, typedPumpPrice: typed });
      if (!created.ok) throw new Error(created.reason === "difference-out-of-range" ? "ההפרש גדול מדי. בדקו את מחיר המשאבה." : "הזינו מחיר משאבה תקין");
      const receipt = await savePriceRule(created.rule, { expected: raw.get(created.rule.id) ?? null });
      if (!saved.submission.isCurrent()) return;
      if (stillMounted()) {
        setPumpScopeKind(created.scope.kind);
        setPumpWriteState("pending");
      }
      const accepted = await receipt.settled;
      if (stillMounted() && saved.submission.isCurrent()) setPumpWriteState(accepted ? "accepted" : "attention");
    } catch (error) {
      if (!saved.submission.isCurrent()) return;
      saved.lock.action = "idle";
      if (stillMounted()) {
        setPumpWriteState("idle");
        setPumpError(error instanceof Error ? error.message : "ההתאמה לא נשמרה");
      } else showToast({ tone: "error", title: "ההתאמה לא נשמרה", detail: error instanceof Error ? error.message : undefined });
    }
  }

  if (wrongVehicle) {
    const owner = vehicles.find(entry => entry.id === wrongVehicle);
    return <EditState kind="not-found" title="הפעולה שייכת לרכב אחר"
      body={owner ? `יש לעבור ל${owner.make} ${owner.model} כדי לתקן אותה.` : "הרכב אינו זמין במכשיר הזה."}
      onBack={() => navigate("/settings/unsynced", { replace: true })}
      action={owner ? { label: `מעבר ל${owner.make} ${owner.model}`, onClick: () => void setActiveVehicle(owner.id) } : undefined} />;
  }
  if (!activeVehicle) return <EditState kind="not-found" title="בחרו רכב לתדלוק"
    onBack={() => navigate("/vehicle", { replace: true })} action={{ label: "לבחירת רכב", onClick: () => navigate("/vehicle") }} />;
  if (saved) return <FillupSaved result={saved.result} units={settings.units} deadline={saved.deadline}
    showUndo={!undoExpired && !!saved.submission.undoCreation && saved.lock.action !== "pump"} writeState={writeState}
    tireAirSetup={tireAir?.enabled && saved.result.written.energyUnit !== "kWh" ? {
      configured: tireAir.configured, onOpen: () => tireAir.openSetup(saved.result.written.id),
    } : undefined}
    undoBusy={undoBusy} onUndo={() => void undoSaved(saved, true)} onDone={finishSaved}
    onReviewWrite={() => navigate("/settings/unsynced")} canConfirm={writeState === "accepted" && saved.lock.action === "idle"}
    pumpDifferent={pumpDifferent} pumpPrice={confirmedPumpPrice} onPumpPrice={value => { setConfirmedPumpPrice(value); setPumpError(null); }}
    onBackToPumpQuestion={() => {
      if (saved.lock.action !== "idle") return;
      setPumpDifferent(false);
      setConfirmedPumpPrice("");
      setPumpError(null);
    }}
    onSamePrice={() => void confirmSamePrice()} onDifferentPrice={showDifferentPrice} onSavePumpPrice={() => void confirmDifferentPrice()}
    pumpWriteState={pumpWriteState} pumpError={pumpError} pumpScopeKind={pumpScopeKind} ruleStatus={priceRulesStatus} />;

  return <main className="fillup-form" data-parked={parked || undefined} data-testid="fillup-form" data-powertrain={electric ? "ev" : undefined}>
    <header className="fillup-header">
      <button type="button" className="tm-icon-button" aria-label="סגירה" onClick={() => { if (canLeaveDraft()) navigate(-1); }}><CloseIcon size={20} /></button>
      <h1>{operation ? (electric ? "תיקון טעינה" : "תיקון תדלוק") : isEdit ? (electric ? "עריכת טעינה" : "עריכת תדלוק") : stop ? (electric ? "טעינה מהעצירה" : "תדלוק מהעצירה") : electric ? "טעינה חדשה" : "תדלוק חדש"}</h1>
      <div className="fillup-header-actions">
        {!electric && !isEdit && !operation ? <button type="button" className="tm-icon-button" data-testid="fillup-import-receipt"
          aria-label="ייבוא קבלה מקובץ או טקסט" aria-haspopup="dialog" onClick={() => setImportOpen(true)}><DocumentIcon size={20} /></button> : null}
        {!electric && <button type="button" className="tm-icon-button" aria-label="צילום המשאבה ולוח הקילומטרים" data-testid="fillup-camera" onClick={() => setScanOpen(true)}><CameraIcon size={21} /></button>}
      </div>
    </header>
    <div className="fillup-content" data-testid="fillup-scroll">
      {activeVehicle?.sharedAccess?<p className="fillup-warning" data-testid="shared-fillup-online">רכב משותף · השמירה מתבצעת בחיבור לשרת בלבד</p>:null}
      <div className="fillup-chips fillup-context-chips">
        <button type="button" className="tm-chip" data-testid="fillup-date" onClick={openDate}
          aria-invalid={submitAttempted && !dateConfirmed ? true : undefined}
          aria-describedby={submitAttempted && !dateConfirmed ? "fillup-date-error" : undefined}>
          <ClockIcon size={16} /><span className="fillup-meta-value">{parked && <small>מועד העצירה</small>}{dateConfirmed ? <><NumericText>{relativeDate(date)}</NumericText>, <NumRun>{time(date)}</NumRun>{dateFromPhoto ? <small> · לפי התמונה</small> : null}</> : "בחירת תאריך"}</span>
        </button>
        {!metered && <button type="button" className="tm-chip" data-testid="fillup-station" onClick={() => setStationSheetOpen(true)}
          aria-invalid={visibleErrors.station ? true : undefined}
          aria-describedby={visibleErrors.station ? "fillup-station-error" : undefined}>
          <PinIcon size={16} /><span className="fillup-meta-value">{parked && <small>{stationAuto && stop?.station?.name === station?.name ? "התחנה שסומנה ברכב" : "תחנת דלק"}</small>}
            <NumericText>{station?.name ?? "בחירת תחנה"}</NumericText>{stationAuto && !parked ? <small> · לפי מיקום</small> : null}</span>
        </button>}
      </div>
      {restoredDraft || draftStorageFailed ? <div className="fillup-draft-status" role="status" data-testid="fillup-draft-status"
        data-draft-state={draftStorageFailed ? "failed" : "restored"}>
        <span>{draftStorageFailed ? "הטיוטה לא נשמרה במכשיר. השאירו את הטופס פתוח." : "הטיוטה שלכם שוחזרה"}</span>
        <button type="button" onClick={() => {
          if (window.confirm("למחוק את הטיוטה ולהתחיל מחדש?")) { clearDraft(); window.location.reload(); }
        }}>מחיקת טיוטה</button>
      </div> : null}
      {operation ? <div className="fillup-warning" data-testid="fillup-recovered-operation">
        <span><b>שמירה שדורשת בדיקה</b>{operation.error ? <span className="block"><NumericText>{operation.error.message}</NumericText></span> : null}
          <small>הפרטים שמורים במכשיר. שליחה מחדש לא תוסיף תדלוק כפול.</small></span>
      </div> : null}
      {malformedReason ? <div className="fillup-warning"><NumericText>{`הרשומה נקראה חלקית: ${malformedReason}`}</NumericText></div> : null}
      {deletedElsewhere ? <div className="fillup-warning">הרשומה נמחקה במכשיר אחר. שמירה תישאר במכשיר לבדיקה.</div>
        : changedElsewhere ? <div className="fillup-warning fillup-concurrent-warning">
          <b>הרשומה השתנתה במכשיר אחר</b><span>מה שהקלדתם נשאר כאן. השמירה תיבדק מול הגרסה שפתחתם.</span>
          {onReload ? <button type="button" className="tm-chip" onClick={() => { clearDraft(); onReload(); }}>טעינת הגרסה החדשה</button> : null}
        </div> : null}
      {scanCompleted ? <p role="status" className="fillup-small-status">הנתונים מהצילום נוספו לטופס.</p> : null}
      {receiptImport ? <p role="status" className="fillup-small-status">הקבלה הועברה לבדיקה. השלימו קילומטראז׳ ובחרו מצב מיכל.</p> : null}
      {parked && !odometer && bounds.min !== null && <section className="parked-meter" aria-labelledby="parked-meter-heading">
        <div><h2 id="parked-meter-heading">השלמת מד המרחק</h2>
          <p>בפעם הקודמת <bdi>{bounds.min.toLocaleString("he-IL")}</bdi> ק״מ</p></div>
        <label className="parked-suffix"><span>שלוש הספרות האחרונות</span>
          <input aria-label="שלוש ספרות אחרונות במד המרחק" inputMode="numeric" autoComplete="off" maxLength={3} dir="ltr" value={suffix}
            onChange={e => setSuffix(e.target.value.replace(/[^0-9]/g, ""))} placeholder="···" />
        </label>
        {suggestedOdometer !== null ? <button type="button" className="parked-meter-confirm" onClick={() => setOdometer(String(suggestedOdometer))}>
          אישור <bdi>{suggestedOdometer.toLocaleString("he-IL")}</bdi> ק״מ</button>
          : <small>נסעתם אלף ק״מ או יותר? הזינו את הקריאה המלאה בשדה הקילומטראז׳.</small>}
      </section>}
      {electric && !metered && <p className="fillup-small-status">ברישום הישן הזה לא צוינה יחידת אנרגיה. הוא נשמר ביומן ההוצאות.</p>}
      {metered ? <ChargeFields kwh={receipt.liters} total={receipt.totalCost} odometer={odometer}
        onKwh={liters => setReceipt(current => ({ ...current, liters, authored: ["liters", "totalCost"] }))}
        onTotal={totalCost => setReceipt(current => ({ ...current, totalCost, authored: ["liters", "totalCost"] }))}
        onOdometer={setOdometer} previous={bounds.min} station={station?.name ?? ""}
        onStation={name => setStation(name ? { name } : null)} full={endChoice === "full"}
        onFull={full => setTankDraft(current => withEndChoice(current, full ? "full" : "partial"))}
        gap={continuityBreak} onGap={setContinuityBreak} errors={visibleErrors} odometerError={blockMessage} /> : <FillupEssentials receipt={receipt} onReceiptChange={(field, value) => { origins.current[field==="totalCost"?"total":field==="pricePerLiter"?"price":"liters"]="manual"; if (field === "pricePerLiter") priceInteracted.current = true; setReceipt(current => typeReceiptField(current, field, value)); }}
        odometer={odometer} odometerValue={odometerValue} onOdometerChange={value=>{origins.current.odometer='manual';setOdometer(value);}} bounds={bounds}
        errors={visibleErrors} odometerError={blockMessage} priceCaption={<NumericText>{resolved.label}</NumericText>} priceValue={priceValue}
        conflict={conflict} receiptBlocked={fieldErrors.some(error => ["totalCost", "pricePerLiter", "liters"].includes(error.field))} warnings={warnings} evaluation={draftEvaluation} units={settings.units} endChoice={endChoice}
        onEndChoice={choice => setTankDraft(current => withEndChoice(current, choice))}
        shaking={shaking} totalRef={totalInput} autoFocus={!scanOpen && !isEdit && !parked} historyComplete={historyComplete} tankFields={!electric}
        continuityBreak={continuityBreak} onContinuityChange={setContinuityBreak}
        onReviewCapacity={() => { if (canLeaveDraft()) navigate("/vehicle?tab=details"); }} />}
      {(odometerParsed.ambiguous && odometerParsed.interpretation) || (litersParsed.ambiguous && litersParsed.interpretation) || (priceParsed.ambiguous && priceParsed.interpretation)
        ? <p className="fillup-small-status"><NumericText>{[odometerParsed.interpretation, litersParsed.interpretation, priceParsed.interpretation].filter(Boolean).join(" · ")}</NumericText></p> : null}
      <FillupMore open={moreOpen} onOpenChange={setMoreOpen} notes={notes} onNotesChange={setNotes}
        notesError={visibleErrors.notes}
        storedPostedPrice={openedRecord?.postedPricePerLiter ?? null} clearStoredPosted={clearStoredPosted}
        onClearStoredPosted={setClearStoredPosted} postedPriceError={visibleErrors.postedPricePerLiter} />
      {isEdit && !dateWasInvalid && !activeVehicle?.sharedAccess ? <Button full variant="danger" size="sm" onClick={() => setConfirmDelete(true)} disabled={saving} data-testid="fillup-delete">
        <TrashIcon size={18} />מחיקת התדלוק
      </Button> : null}
      {operation ? <button type="button" className="fillup-text-action fillup-danger-action" onClick={async () => {
        const stillMounted = captureUi();
        try { await discardOperation(operation.opId); if (stillMounted()) { clearDraft(); navigate("/settings/unsynced", { replace: true }); } }
        catch (error) { if (stillMounted()) showToast({ tone: "error", title: error instanceof Error ? error.message : "הפעולה לא הוסרה" }); }
      }}>הסרת הפעולה מהרשימה המקומית</button> : null}
      {visibleErrors.station ? <p id="fillup-station-error" className="fillup-error" role="alert"><NumericText>{visibleErrors.station}</NumericText></p> : null}
      {submitAttempted && !dateConfirmed ? <p id="fillup-date-error" className="fillup-error" role="alert">בחרו תאריך ושעה לפני השמירה</p> : null}
      <p className="sr-only">{vehicleShort(activeVehicle)}</p>
    </div>
    <footer className="fillup-bottom-bar">
      {!canSave&&!saving && <p className="fillup-error" id="fillup-save-reason" data-testid="fillup-save-reason">{!dateConfirmed ? "בחרו תאריך ושעה" : blockMessage || fieldErrors[0]?.message || (!Number.isFinite(odometerValue)||odometerValue<=0 ? "הזינו קילומטראז׳" : !Number.isFinite(litersValue)||litersValue<=0 ? "הזינו כמות" : "השלימו פרטי תדלוק תקינים")}</p>}
      <Button full onClick={() => void save()} loading={saving} aria-describedby={!canSave&&!saving ? "fillup-save-reason" : undefined} data-testid="fillup-save">
        {operation ? "שמירה ושליחה מחדש" : isEdit ? "שמירת שינויים" : electric ? "שמירת טעינה" : "שמירת תדלוק"}
      </Button>
    </footer>
    <StationSheet fuelType={activeVehicle.fuelType} kmPerLiter={vehicleStats.avgKmPerLiter}
      litersToBuy={Number.isFinite(litersValue) && litersValue > 0 ? litersValue : 40} prices={prices}
      open={stationSheetOpen} onClose={() => setStationSheetOpen(false)} stations={pastStations} lastPaid={lastPaidByStation}
      nearby={geo.nearby} geoStatus={geo.status} onLocate={locateForOrdering} current={station} onPick={chooseStation} />
    <DateSheet open={dateSheetOpen} onClose={() => setDateSheetOpen(false)} value={date} maxDate={dateSheetNow} bounds={bounds}
      onChange={next => { dateTouched.current = true; setDateFromPhoto(false); setDate(next); setDateConfirmed(true); }} />
    <ConfirmDialog open={confirmDelete} title="למחוק את התדלוק?" body="אחרי שהמחיקה תאושר, אפשר יהיה לשחזר מיד."
      confirmLabel="מחיקה" onConfirm={() => void remove()} onCancel={() => setConfirmDelete(false)} />
    {importOpen ? <Suspense fallback={<p role="status">טוענים ייבוא קבלה…</p>}><ReceiptImport fillups={fillups}
      hasAuthored={receipt.authored.length > 0 || date !== initialDraft.current.date} onClose={() => setImportOpen(false)}
      onApply={(candidate, identity) => {
        Object.assign(origins.current,{total:'import',liters:'import'});
        setReceipt(previous => typeReceiptField(typeReceiptField(previous, "totalCost", candidate.total), "liters", candidate.liters));
        dateTouched.current = true; setDateFromPhoto(false);
        setDate(new Date(`${candidate.day}T${candidate.time}:00`).getTime()); setDateConfirmed(true);
        setReceiptImport(identity); setImportOpen(false);
      }} /></Suspense> : null}
    {scanOpen ? <Suspense fallback={<p role="status">טוענים מצלמה…</p>}><ScanWizard
      initial={{ total: receipt.totalCost, liters: receipt.liters, odometer }} onClose={() => setScanOpen(false)}
      onManual={kind => requestAnimationFrame(() => {
        const field = kind === "pump" ? totalInput.current : document.getElementById("fillup-odometer");
        field?.focus();
      })}
      context={{ lastOdometer: bounds.min, tankCapacity: capacity.liters, pricePerLiter: resolved.price && resolved.price > 0 ? resolved.price : null }}
      onAttempt={recordScanAttempt}
      onPhotoMetadata={(metadata, kind, live) => { void applyPhotoMetadata(metadata, kind, live); }}
      protectedFields={[
        ...(receipt.authored.includes("totalCost") ? ["total" as const] : []),
        ...(receipt.authored.includes("liters") ? ["liters" as const] : []),
        ...(odometer.trim() ? ["odometer" as const] : []),
      ]}
      onApply={(scan, acceptedFields) => {
        const book=scanBookRef.current;
        const samples=book.samples.map(e=>({...e}));
        for(const key of new Set(acceptedFields.map(k=>k==='odometer'?'odometer':'total'))){
          const kind=key==='odometer'?'odometer':'pump';
          const owner=[...samples].reverse().find(e=>e.kind===kind&&e.origin&&e.applied===0);
          if(owner){
            owner.applied=acceptedFields.reduce((mask,k)=>((k==='odometer')===(kind==='odometer'))?mask|bits[k]:mask,0);
            for(const field of acceptedFields)if(owner.applied&bits[field])origins.current[field]=owner.origin;
          }
        }
        scanBookRef.current={...book,samples};setScanBook(scanBookRef.current);
        setScanCompleted(acceptedFields.length > 0);
        setReceipt(previous => {
          let next = previous;
          if (acceptedFields.includes("total")) next = typeReceiptField(next, "totalCost", scan.total);
          if (acceptedFields.includes("liters")) next = typeReceiptField(next, "liters", scan.liters);
          return next;
        });
        if (acceptedFields.includes("odometer")) setOdometer(scan.odometer);
        setScanOpen(false);
      }} /></Suspense> : null}
  </main>;
}
