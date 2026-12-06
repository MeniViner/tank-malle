/**
 * The tank model, assembled.
 *
 * Split deliberately into two stages:
 *
 *   fitTankModel  — the expensive part. Depends only on the stored data.
 *   projectTank   — the cheap part. Depends on `now`, and runs on every tick.
 *
 * That split is what lets a screen update the estimate as time passes without
 * refitting seven segments and a weekly travel model every minute.
 *
 * `now` and the timezone are always arguments. Nothing here reads the clock.
 */

import { sortFillups, type Fillup, type Vehicle } from "../stats";
import { resolveCapacity, type ResolvedCapacity } from "./capacity";
import { replayBalance, type BalanceResult } from "./balance";
import {
  CAPACITY_RELATIVE_SD,
  DEFAULT_TIME_ZONE,
  TANK_MODEL_VERSION,
  UNTRUSTED_CAPACITY_SD_FACTOR,
} from "./config";
import { estimateConsumption, type ConsumptionEstimate } from "./consumption";
import type { TripDistance } from "./tripEvidence";
import { forecast, type CurrentEstimate, type ForecastResult } from "./forecast";
import { buildBehaviorSamples, learnHabitProfile, type BehaviorSample, type HabitProfile } from "./habits";
import { estimateMobility, type MobilityEstimate } from "./mobility";
import { buildEventStream, type FillEvent, type TankEvent } from "./observations";
import { buildReasonCodes, chooseNextUpdate, primaryReason, type NextUpdate } from "./quality";
import { isEv } from "../vehicle/v3Fields";
import {
  DEFAULT_TANK_PREFERENCES,
  type NextUpdateKind,
  type PassageResult,
  type ReasonCode,
  type ReconciliationNote,
  type TankObservation,
  type TankPlan,
  type TankPreferences,
} from "./types";

export interface TankModelInput {
  fillups: readonly Fillup[];
  observations: readonly TankObservation[];
  vehicle: Vehicle | null | undefined;
  preferences: TankPreferences;
  /** Coarse clock for recency weighting. Rounding it keeps the fit cacheable. */
  now: number;
  timeZone?: string;
  /** Previous headline level, so the displayed figure does not oscillate. */
  previousDisplayLevel?: number | null;
}

export interface TankModelFit {
  events: TankEvent[];
  capacityLiters: number | null;
  capacityTrusted: boolean;
  /** Where the capacity came from, so the UI can label an approximation. */
  capacity: ResolvedCapacity;
  consumption: ConsumptionEstimate;
  mobility: MobilityEstimate;
  balance: BalanceResult;
  habit: HabitProfile;
  samples: BehaviorSample[];
  timeZone: string;
}

/** The expensive half: everything that depends only on stored data. */
export function fitTankModel(input: TankModelInput): TankModelFit {
  const timeZone = input.timeZone ?? DEFAULT_TIME_ZONE;
  const vehicle = input.vehicle ?? null;
  const fillups = sortFillups([...input.fillups]);

  // A capacity we are less sure of still beats no capacity: a percentage with
  // no litres beside it is most of the feature missing. The uncertainty is
  // carried rather than hidden — an untrusted figure widens every interval
  // derived from it, and `capacityTrusted` still gates the places that must
  // only ever see a number the user stood behind.
  const capacity = resolveCapacity(vehicle, fillups);
  const capacityLiters = capacity.liters;
  const capacityTrusted = capacity.trusted;
  const consumption = estimateConsumption(fillups, vehicle, input.now);
  const mobility = estimateMobility(fillups, input.observations, input.now, timeZone);
  const events = buildEventStream(fillups, input.observations, capacityLiters);

  const balance = replayBalance({
    events,
    capacityLiters,
    consumptionLitersPerKm: consumption.litersPerKm,
    consumptionSd: consumption.sd,
    capacityRelativeSd: capacityTrusted
      ? CAPACITY_RELATIVE_SD
      : CAPACITY_RELATIVE_SD * UNTRUSTED_CAPACITY_SD_FACTOR,
    capacityTrusted,
  });

  const allSamples = buildBehaviorSamples({
    events,
    capacityLiters,
    now: input.now,
    litersPerKm: consumption.litersPerKm,
    kmPerDay: mobility.kmPerDay,
  });

  // A habit reset drops the behaviour evidence and nothing else. Spending,
  // consumption segments and the odometer trail are untouched, because "my
  // habits changed" is not a reason to lose four years of fuel records.
  const resetAt = input.preferences.habitResetAt;
  const samples =
    typeof resetAt === "number" && Number.isFinite(resetAt)
      ? allSamples.filter((sample) => sample.at >= resetAt)
      : allSamples;

  const habit = learnHabitProfile(
    samples,
    input.preferences,
    input.previousDisplayLevel ?? null,
  );

  return {
    events,
    capacityLiters,
    capacityTrusted,
    capacity,
    consumption,
    mobility,
    balance,
    habit,
    samples,
    timeZone,
  };
}

/** What the last recorded refuel left behind, for the "after last fill" row. */
export interface LastRefuelState {
  fillupId: string;
  at: number;
  /** Level after that fill, when it is known. */
  level: number | null;
  endState: FillEvent["endState"];
  confirmed: boolean;
}

export interface TankEstimate {
  modelVersion: number;
  /** Changes whenever the inputs do. Used as a cache key. */
  inputSignature: string;
  /** False when the vehicle or the data cannot support a tank view at all. */
  available: boolean;

  capacityLiters: number | null;
  capacityTrusted: boolean;
  /** Provenance of the capacity, so an approximation can say that it is one. */
  capacity: ResolvedCapacity;

  current: CurrentEstimate;
  lastRefuel: LastRefuelState | null;
  /** Newest level the user actually reported, even without a capacity. */
  lastLevelReport: BalanceResult["lastLevelReport"];
  /** Newest odometer reading of any kind, for the "last seen" line. */
  lastOdometer: BalanceResult["lastOdometer"];

  habit: HabitProfile;
  consumption: ConsumptionEstimate;
  mobility: MobilityEstimate;

  /** When this person is likely to WANT to refuel. */
  expectedRefuel: PassageResult;
  /** When they SHOULD refuel to keep the reserve and cover planned trips. */
  recommendedRefuel: PassageResult;
  reserveLevel: number;
  belowReserve: boolean;
  rangeToReserveKm: number | null;
  tripPullsForward: boolean;

  reasons: ReasonCode[];
  primaryReason: ReasonCode | null;
  nextUpdate: NextUpdate;
  /** Every reconciliation note from the replay, oldest first. */
  notes: ReconciliationNote[];
  /**
   * Notes that still describe the CURRENT state.
   *
   * A disagreement from four tanks ago was resolved the moment a confirmed
   * full re-anchored the balance; keeping it on screen would leave a permanent
   * warning nobody can clear, which is how a warning stops being read. The
   * full list stays available for the details sheet.
   *
   * Never contains a note about the CAPACITY: those are in `capacityNotes`.
   */
  activeNotes: ReconciliationNote[];
  /**
   * Notes that say the capacity figure is what the evidence contradicts.
   *
   * A confirmed full that held more than the estimated tank is not a broken
   * tank state — it is the anchor, and the tank is simply bigger than
   * guessed. Reporting it as "needs checking" until the next full would
   * leave a warning nobody can clear by doing the right thing.
   */
  capacityNotes: ReconciliationNote[];
}

export interface ProjectionInput {
  trips?: readonly TripDistance[];
  fit: TankModelFit;
  vehicle: Vehicle | null | undefined;
  preferences: TankPreferences;
  plans: readonly TankPlan[];
  now: number;
  dismissedPrompts?: Partial<Record<NextUpdateKind, number>>;
  inputSignature: string;
}

/** The cheap half: project the fitted model to `now`. */
export function projectTank(input: ProjectionInput): TankEstimate {
  const { fit, preferences, plans, now } = input;
  const fuelType = input.vehicle?.fuelType ?? "95";
  // Design v3: an explicit battery-electric powertrain has no tank either,
  // even if its fuel type was later edited away from "other".
  const tankless = fuelType === "other" || isEv(input.vehicle);

  const result: ForecastResult =
    tankless
      ? {
          current: {
            level: null,
            rawLevel: null,
            liters: null,
            sd: null,
            asOf: now,
            anchorAgeDays: null,
            stale: false,
            forecastKmSinceOdometer: null,
          },
          expectedRefuel: { ...UNKNOWN, targetLevel: 0 },
          recommendedRefuel: { ...UNKNOWN, targetLevel: 0 },
          tripPullsForward: false,
          belowReserve: false,
          rangeToReserveKm: null,
        }
      : forecast({
          trips: input.trips,
          events: fit.events,
          balance: fit.balance,
          consumption: fit.consumption,
          mobility: fit.mobility,
          habit: fit.habit,
          preferences,
          plans,
          capacityLiters: fit.capacityLiters,
          now,
          timeZone: fit.timeZone,
        });

  const noteGroups = splitNotes(fit.balance);
  const qualityInput = {
    balance: { ...fit.balance, notes: [...noteGroups.activeNotes, ...noteGroups.capacityNotes] },
    consumption: fit.consumption,
    mobility: fit.mobility,
    habit: fit.habit,
    forecast: result,
    capacityTrusted: fit.capacityTrusted,
    capacityKnown: fit.capacityLiters !== null,
    fuelType: tankless ? "other" as const : fuelType,
    now,
  };

  const reasons = buildReasonCodes(qualityInput);

  return {
    modelVersion: TANK_MODEL_VERSION,
    inputSignature: input.inputSignature,
    // An electric or unclassified vehicle is not a petrol tank with missing
    // data. The whole surface is gated rather than filled with plausible
    // numbers about a tank that may not exist.
    available: !tankless,
    capacityLiters: fit.capacityLiters,
    capacityTrusted: fit.capacityTrusted,
    capacity: fit.capacity,
    current: result.current,
    lastRefuel: lastRefuelOf(fit),
    lastLevelReport: fit.balance.lastLevelReport,
    lastOdometer: fit.balance.lastOdometer,
    habit: fit.habit,
    consumption: fit.consumption,
    mobility: fit.mobility,
    expectedRefuel: result.expectedRefuel,
    recommendedRefuel: result.recommendedRefuel,
    reserveLevel: preferences.reserveFraction,
    belowReserve: result.belowReserve,
    rangeToReserveKm: result.rangeToReserveKm,
    tripPullsForward: result.tripPullsForward,
    reasons,
    primaryReason: primaryReason(reasons),
    nextUpdate: chooseNextUpdate(qualityInput, input.dismissedPrompts),
    notes: fit.balance.notes,
    ...noteGroups,
  };
}

/**
 * Current-state problems on one side, capacity findings on the other.
 *
 * A `capacitySuspect` note is always about the capacity. An `overCapacity`
 * note attached to the current confirmed-full anchor is too: the tank was
 * filled, the tank is full, and the only thing the arithmetic can be wrong
 * about is how big "full" is (or the reading before it — either way not the
 * state now).
 */
function splitNotes(balance: BalanceResult): {
  activeNotes: ReconciliationNote[];
  capacityNotes: ReconciliationNote[];
} {
  const anchor = balance.anchor;
  const aboutCapacity = (note: ReconciliationNote): boolean =>
    note.state === "capacitySuspect" ||
    (note.state === "overCapacity" &&
      anchor !== null &&
      anchor.quality === "confirmed-full" &&
      note.sourceId === anchor.sourceId);

  const current = anchor
    ? balance.notes.filter((note) => note.at >= anchor.at)
    : balance.notes;

  return {
    activeNotes: current.filter((note) => {
      if (aboutCapacity(note)) return false;
      // A fresh direct reading/full tank already resolved a fuel mismatch.
      // Odometer ordering errors (no litre residual) still need attention.
      const resolvedByAnchor = anchor && anchor.quality !== 'derived' &&
        note.sourceId === anchor.sourceId && note.at === anchor.at && note.residualLiters !== null;
      return !resolvedByAnchor;
    }),
    capacityNotes: balance.notes.filter(aboutCapacity),
  };
}

const UNKNOWN = {
  status: "unknown" as const,
  days: null,
  daysLow: null,
  daysHigh: null,
  km: null,
};

function lastRefuelOf(fit: TankModelFit): LastRefuelState | null {
  for (let i = fit.events.length - 1; i >= 0; i -= 1) {
    const event = fit.events[i];
    if (event.kind !== "fillup") continue;
    const confirmedFull =
      event.endState === "full" && event.endStateSource === "user-confirmed";
    return {
      fillupId: event.id,
      at: event.at,
      // A confirmed full is full, whatever an older record stored beside it.
      // A stored after-level only speaks for a fill that was not one.
      level: confirmedFull ? 1 : (event.postFill?.level ?? null),
      endState: event.endState,
      confirmed: confirmedFull || Boolean(event.postFill?.confirmed),
    };
  }
  return null;
}

/**
 * A stable signature of everything the model reads.
 *
 * Cheap to compute and cheap to compare, so a cached fit is invalidated by an
 * edit, a delete, an import rollback, a capacity change or a preference change
 * without anybody having to remember to invalidate it by hand.
 */
export function tankInputSignature(input: {
  uid: string | null;
  vehicle: Vehicle | null | undefined;
  fillups: readonly Fillup[];
  observations: readonly TankObservation[];
  plans: readonly TankPlan[];
  preferences: TankPreferences;
}): string {
  const parts: string[] = [
    `v${TANK_MODEL_VERSION}`,
    input.uid ?? "-",
    input.vehicle?.id ?? "-",
    String(input.vehicle?.tankLiters ?? "-"),
    String(input.vehicle?.tankLitersSource ?? "-"),
    String(input.vehicle?.fuelType ?? "-"),
    String(input.vehicle?.powertrain ?? "-"),
    String(input.vehicle?.declaredKmPerLiter ?? "-"),
    String(input.vehicle?.declaredSource ?? "-"),
    `p${input.preferences.reserveFraction}:${input.preferences.refuelLevelOverride ?? "-"}:${input.preferences.usualFillStyle ?? "-"}:${input.preferences.usualRefuelLevel ?? "-"}:${input.preferences.habitResetAt ?? "-"}`,
    `f${input.fillups.length}`,
    `o${input.observations.length}`,
    `t${input.plans.length}`,
  ];

  // Every field the model reads and nothing else: a notes or station edit
  // must not refit, and a provenance-only edit (the level is the same, the
  // source changed) MUST, because provenance decides whether a reading is an
  // anchor or a vote.
  let fold = 0;
  const mix = (text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      fold = (fold * 31 + text.charCodeAt(i)) | 0;
    }
  };
  for (const fillup of input.fillups) {
    mix(
      [
        fillup.id,
        fillup.date,
        fillup.odometer,
        fillup.liters,
        fillup.isFullTank,
        fillup.fillEndState ?? "",
        fillup.fillEndStateSource ?? "",
        fillup.preFillLevel ?? "",
        fillup.preFillLevelSource ?? "",
        fillup.preFillLevelUncertainty ?? "",
        fillup.postFillLevel ?? "",
        fillup.postFillLevelSource ?? "",
        fillup.postFillLevelUncertainty ?? "",
        fillup.refuelReason ?? "",
        fillup.continuityBreakBefore === true,
        fillup.capacityLitersAtEntry ?? "",
        fillup.tankSchemaVersion ?? "",
      ].join("|"),
    );
  }
  for (const observation of input.observations) {
    mix(
      [
        observation.id,
        observation.observedAt,
        observation.odometer ?? "",
        observation.level ?? "",
        observation.levelUncertainty ?? "",
        observation.levelSource ?? "",
        observation.confirmed,
        observation.fillupId ?? "",
        observation.phase ?? "",
      ].join("|"),
    );
  }
  for (const plan of input.plans) {
    mix(`${plan.id}|${plan.date}|${plan.distanceKm}|${plan.mode}|${plan.bufferKm ?? ""}`);
  }

  return `${parts.join("/")}#${(fold >>> 0).toString(36)}`;
}

/** One-shot convenience: fit and project together. Used by tests and backtests. */
export function estimateTank(
  input: TankModelInput & {
    trips?: readonly TripDistance[];
    plans?: readonly TankPlan[];
    uid?: string | null;
    dismissedPrompts?: Partial<Record<NextUpdateKind, number>>;
  },
): TankEstimate {
  const preferences = input.preferences ?? DEFAULT_TANK_PREFERENCES;
  const plans = input.plans ?? [];
  const fit = fitTankModel({ ...input, preferences });
  return projectTank({
    fit,
    vehicle: input.vehicle,
    preferences,
    plans,
    now: input.now,
    trips: input.trips,
    dismissedPrompts: input.dismissedPrompts,
    inputSignature: tankInputSignature({
      uid: input.uid ?? null,
      vehicle: input.vehicle,
      fillups: input.fillups,
      observations: input.observations,
      plans,
      preferences,
    }),
  });
}

export * from "./types";
export { projectAfterFill, derivePreFillLevel, primaryNote } from "./balance";
export {
  EMPTY_TANK_DRAFT,
  draftFromFields,
  effectiveEndChoice,
  hasTankAnswer,
  resolveTankOutcome,
  withEndChoice,
  type PersistedTankFields,
  type TankEndChoice,
  type TankOutcome,
  type TankOutcomeInput,
  type TankOutcomeState,
  type TankStateDraft,
} from "./draft";
export { litersVsCapacity, type LitersVsCapacity } from "./capacityChecks";
export { resolveCapacity, capacityNote, type ResolvedCapacity } from "./capacity";
export { closesInterval, resolveEndState } from "./observations";
export type { HabitProfile } from "./habits";
export { claimsFillsToFull, claimsPartialTopUps } from "./habits";
