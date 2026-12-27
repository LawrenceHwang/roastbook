import { z } from "zod";

export const LIMITS = {
  maxBrews: 10,
  maxBrewGrams: 500,
  maxDailyUsage: 5000,
  maxBatchGreen: 5000,
  maxDelivery: 100000,
  maxStock: 250000,
  maxBatchesPerDay: 20,
  maxRestDays: 90,
  maxLeadDays: 365,
  maxLossPct: 99,
  maxRoastLevel: 10,
  maxBatchId: 999999,
  maxDurationSec: 7200,
  maxNotesLength: 2000,
  maxCurvePoints: 10000,
  maxTextLength: 150,
} as const;

const finiteGrams = (max: number) => z.number().min(0).max(max);
const day = z.iso.date().refine((s) => s >= "1900-01-01" && s < "9999-01-01");
const text = z.string().trim().min(1).max(LIMITS.maxTextLength);
const batch = z
  .object({
    id: z.int().positive().max(LIMITS.maxBatchId),
    lot: text,
    date: day,
    green: finiteGrams(LIMITS.maxBatchGreen).positive(),
    out: finiteGrams(LIMITS.maxBatchGreen).positive(),
    estimated: z.boolean().optional(),
    rest: z.int().min(0).max(LIMITS.maxRestDays),
    profile: text,
    level: z.number().min(0).max(LIMITS.maxRoastLevel),
    notes: z.string().max(LIMITS.maxNotesLength),
    duration: finiteGrams(LIMITS.maxDurationSec),
    crack: finiteGrams(LIMITS.maxDurationSec),
    curve: z
      .array(z.array(z.number()).length(3))
      .max(LIMITS.maxCurvePoints),
  })
  .refine((r) => r.out <= r.green && (!r.crack || r.crack < r.duration));
const bean = z.object({
  id: text,
  name: text,
  process: text,
  opening: z
    .number()
    .min(-LIMITS.maxStock)
    .max(LIMITS.maxStock)
    .nullable(),
});
const delivery = z.object({
  id: text,
  lot: text,
  date: day,
  amount: finiteGrams(LIMITS.maxDelivery).positive(),
});
const plan = z.preprocess(
  (raw) => {
    if (
      raw &&
      typeof raw === "object" &&
      !("brews" in raw) &&
      ("morning" in raw || "afternoon" in raw)
    ) {
      const { morning, afternoon, ...rest } = raw as Record<string, unknown>;
      const entries = [morning, afternoon].filter((v) => v !== undefined);
      if (
        entries.length > 0 &&
        entries.every(
          (v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0,
        )
      ) {
        const positive = entries.filter((v) => v > 0);
        return { ...rest, brews: positive.length ? positive : [0] };
      }
    }
    return raw;
  },
  z
    .object({
      overrides: z
        .record(day, z.int().min(0).max(LIMITS.maxBatchesPerDay))
        .default({}),
      lot: text,
      days: z.array(z.int().min(0).max(LIMITS.maxBatchesPerDay)).length(7),
      green: finiteGrams(LIMITS.maxBatchGreen).positive(),
      rest: z.int().min(0).max(LIMITS.maxRestDays),
      loss: z.number().min(0).max(LIMITS.maxLossPct),
      lead: z.int().min(0).max(LIMITS.maxLeadDays),
      brews: z
        .array(finiteGrams(LIMITS.maxBrewGrams))
        .min(1)
        .max(LIMITS.maxBrews),
      consumptionMode: z.enum(["daily", "weekly"]).default("daily"),
      dailyByDay: z
        .array(finiteGrams(LIMITS.maxDailyUsage))
        .length(7)
        .optional(),
    })
    .refine(
      (p) => p.consumptionMode !== "weekly" || p.dailyByDay !== undefined,
    ),
);
export const GRAMS_PER_OZ = 28.349523125;
export const GRAMS_PER_LB = 453.59237;
export type Unit = "metric" | "imperial";
export type WeightScale = "small" | "large";

export const schema = z
  .object({
    version: z.literal(1),
    unit: z.enum(["metric", "imperial"]).default("metric"),
    start: day,
    plan,
    lots: z.array(bean).min(1),
    roasts: z.array(batch),
    deliveries: z.array(delivery),
    usage: z.record(day, finiteGrams(LIMITS.maxDailyUsage)),
  })
  .refine((s) => {
    const ids = new Set(s.lots.map((l) => l.id));
    return (
      ids.has(s.plan.lot) &&
      ids.size === s.lots.length &&
      [...s.roasts, ...s.deliveries].every((r) => ids.has(r.lot)) &&
      new Set(s.roasts.map((r) => r.id)).size === s.roasts.length &&
      new Set(s.deliveries.map((r) => r.id)).size === s.deliveries.length
    );
  });
export type State = z.infer<typeof schema>;
export type Roast = z.infer<typeof batch>;
export type Lot = z.infer<typeof bean>;
export type Delivery = z.infer<typeof delivery>;
export type Plan = z.infer<typeof plan>;
export const num = (n: number, d = 1) =>
  n.toLocaleString("en-US", { maximumFractionDigits: d });
export const weightFactor = (unit: Unit, scale: WeightScale = "small") =>
  unit === "metric" ? 1 : scale === "large" ? GRAMS_PER_LB : GRAMS_PER_OZ;
export const unitSymbol = (unit: Unit, scale: WeightScale = "small") =>
  unit === "metric" ? "g" : scale === "large" ? "lb" : "oz";
export const fromGrams = (
  g: number,
  unit: Unit,
  scale: WeightScale = "small",
) => {
  if (!Number.isFinite(g)) return NaN;
  const v = g / weightFactor(unit, scale);
  return unit === "metric" ? round(v) : Math.round(v * 100) / 100;
};
export const toGrams = (
  v: number,
  unit: Unit,
  scale: WeightScale = "small",
) => (Number.isFinite(v) ? round(v * weightFactor(unit, scale)) : NaN);
export const weightParts = (
  n: number,
  unit: Unit = "metric",
  forceLarge = false,
): { value: string; unit: string } => {
  if (unit === "imperial") {
    if (forceLarge || Math.abs(n) >= GRAMS_PER_LB)
      return { value: num(n / GRAMS_PER_LB, 2), unit: "lb" };
    return { value: num(n / GRAMS_PER_OZ, 2), unit: "oz" };
  }
  if (forceLarge || Math.abs(n) >= 1000)
    return {
      value: num(n / 1000, forceLarge ? 4 : 3),
      unit: "kg",
    };
  return { value: num(n), unit: "g" };
};
export const weight = (n: number, unit: Unit = "metric") => {
  const { value, unit: u } = weightParts(n, unit);
  return `${value} ${u}`;
};
export const sum = (a: number[]) => a.reduce((n, x) => n + x, 0);
export const round = (v: number) => Math.round(v * 1000) / 1000;
export const dateOf = (s: string) => new Date(s + "T12:00:00Z");
export const daysBetween = (from: string, to: string) =>
  Math.round((+dateOf(to) - +dateOf(from)) / 86400000);
export const add = (s: string, n: number) =>
  new Date(+dateOf(s) + n * 86400000).toISOString().slice(0, 10);
export const FRESHNESS_STALE_DAYS = 98; // 14 weeks after resting
const FRESHNESS_DECAY_K = Math.LN2 / 21; // ~3-week volatile aroma half-life
const FRESHNESS_TAIL = Math.exp(-FRESHNESS_DECAY_K * FRESHNESS_STALE_DAYS);
export function freshnessScore(daysSinceReady: number): number {
  if (daysSinceReady <= 0) return 100;
  if (daysSinceReady >= FRESHNESS_STALE_DAYS) return 0;
  const raw =
    (Math.exp(-FRESHNESS_DECAY_K * daysSinceReady) - FRESHNESS_TAIL) /
    (1 - FRESHNESS_TAIL);
  return round(Math.max(0, Math.min(100, raw * 100)));
}
export function freshnessLabel(score: number): string {
  if (score >= 60) return "Peak";
  if (score >= 30) return "Fresh";
  if (score >= 10) return "Fading";
  return "Stale";
}
export const weekday = (s: string) => dateOf(s).getUTCDay();
export const fmt = (
  s: string,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
) => dateOf(s).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
export function localDay(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
export function time(s: number) {
  return (
    Math.floor(Math.round(s) / 60) +
    ":" +
    String(Math.round(s) % 60).padStart(2, "0")
  );
}
export type ForecastSeries = {
  ready: boolean;
  resting: boolean;
  short: boolean;
};
export const DEFAULT_FORECAST_SERIES: ForecastSeries = {
  ready: true,
  resting: true,
  short: true,
};
export const seriesEqual = (a: ForecastSeries, b: ForecastSeries) =>
  a.ready === b.ready && a.resting === b.resting && a.short === b.short;
export const PLANNER_DEFAULTS = {
  range: 14 as const,
  limit: 14 as const,
  customCount: 0,
  series: DEFAULT_FORECAST_SERIES,
};
export type ForecastRange = 7 | 14 | 30 | 60;
export type BalanceLimit = 14 | 60;
export type PlannerState = {
  draft: Plan;
  range: ForecastRange;
  limit: BalanceLimit;
  customDay: string;
  customCount: number;
  series: ForecastSeries;
};
export type ConsumptionMode = "daily" | "weekly";
export const defaultPlan = (lot = "default"): Plan => ({
  overrides: {},
  lot,
  days: [0, 1, 0, 0, 1, 0, 0],
  green: 100,
  rest: 3,
  loss: 13,
  lead: 7,
  brews: [25],
  consumptionMode: "daily",
});
export function plansEqual(a: Plan, b: Plan): boolean {
  const modeA = a.consumptionMode ?? "daily";
  const modeB = b.consumptionMode ?? "daily";
  if (
    modeA !== modeB ||
    a.lot !== b.lot ||
    a.green !== b.green ||
    a.rest !== b.rest ||
    a.loss !== b.loss ||
    a.lead !== b.lead ||
    a.days.length !== b.days.length
  )
    return false;
  if (a.days.some((v, i) => v !== b.days[i])) return false;
  if (modeA === "weekly") {
    if (
      !a.dailyByDay ||
      !b.dailyByDay ||
      a.dailyByDay.length !== 7 ||
      b.dailyByDay.length !== 7
    )
      return false;
    if (a.dailyByDay.some((v, i) => v !== b.dailyByDay![i])) return false;
  } else {
    if (a.brews.length !== b.brews.length) return false;
    if (a.brews.some((v, i) => v !== b.brews[i])) return false;
  }
  const aKeys = Object.keys(a.overrides);
  const bKeys = Object.keys(b.overrides);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((k) => a.overrides[k] === b.overrides[k]);
}
const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

function maxWeightLabel(
  grams: number,
  unit: Unit,
  scale: WeightScale = "small",
) {
  const sym = unitSymbol(unit, scale);
  if (unit === "metric") return `${num(grams, 1)} ${sym}`;
  const maxDisplay = Math.floor((grams / weightFactor(unit, scale)) * 100) / 100;
  return `${num(maxDisplay, 2)} ${sym}`;
}

export type PlanValidation = {
  valid: boolean;
  errors: string[];
  fields: Set<string>;
};

export function validatePlan(
  p: Plan,
  unit: Unit = "metric",
): PlanValidation {
  const errors: string[] = [];
  const fields = new Set<string>();

  if (p.consumptionMode === "weekly") {
    const badDays: string[] = [];
    for (const j of WEEK_ORDER) {
      const v = p.dailyByDay?.[j];
      if (
        typeof v !== "number" ||
        !Number.isFinite(v) ||
        v < 0 ||
        v > LIMITS.maxDailyUsage
      ) {
        fields.add(`daily-${j}`);
        badDays.push(DAY_LABELS[j]);
      }
    }
    if (badDays.length) {
      errors.push(
        `Daily consumption (${badDays.join(", ")}) must be between 0 and ${maxWeightLabel(LIMITS.maxDailyUsage, unit)}.`,
      );
    }
  } else {
    let badBrew = false;
    if (p.brews.length === 0 || p.brews.length > LIMITS.maxBrews) {
      badBrew = true;
    } else {
      p.brews.forEach((v, i) => {
        if (!Number.isFinite(v) || v < 0 || v > LIMITS.maxBrewGrams) {
          fields.add(`brew-${i}`);
          badBrew = true;
        }
      });
    }
    if (badBrew) {
      const label = p.brews.length > 1 ? "Each brew" : "Daily total";
      errors.push(
        `${label} must be between 0 and ${maxWeightLabel(LIMITS.maxBrewGrams, unit)}.`,
      );
    }
  }

  if (
    !Number.isFinite(p.green) ||
    p.green <= 0 ||
    p.green > LIMITS.maxBatchGreen
  ) {
    fields.add("green");
    errors.push(
      `Green per batch must be greater than 0 and at most ${maxWeightLabel(LIMITS.maxBatchGreen, unit)}.`,
    );
  }
  if (!Number.isFinite(p.loss) || p.loss < 0 || p.loss > LIMITS.maxLossPct) {
    fields.add("loss");
    errors.push(`Weight loss must be between 0% and ${LIMITS.maxLossPct}%.`);
  }
  if (
    !Number.isInteger(p.rest) ||
    p.rest < 0 ||
    p.rest > LIMITS.maxRestDays
  ) {
    fields.add("rest");
    errors.push(
      `Rest days must be a whole number from 0 to ${LIMITS.maxRestDays}.`,
    );
  }
  if (
    !Number.isInteger(p.lead) ||
    p.lead < 0 ||
    p.lead > LIMITS.maxLeadDays
  ) {
    fields.add("lead");
    errors.push(
      `Restock lead must be a whole number from 0 to ${LIMITS.maxLeadDays}.`,
    );
  }

  const badBatchDays: string[] = [];
  for (const j of WEEK_ORDER) {
    const v = p.days[j];
    if (!Number.isInteger(v) || v < 0 || v > LIMITS.maxBatchesPerDay) {
      fields.add(`batch-${j}`);
      badBatchDays.push(DAY_LABELS[j]);
    }
  }
  if (badBatchDays.length) {
    errors.push(
      `Weekly batches (${badBatchDays.join(", ")}) must be a whole number from 0 to ${LIMITS.maxBatchesPerDay}.`,
    );
  }

  const badOverrides = Object.entries(p.overrides).some(
    ([d, n]) =>
      !/^\d{4}-\d{2}-\d{2}$/.test(d) ||
      d < "1900-01-01" ||
      d >= "9999-01-01" ||
      !Number.isInteger(n) ||
      n < 0 ||
      n > LIMITS.maxBatchesPerDay,
  );
  if (badOverrides) {
    fields.add("overrides");
    errors.push(
      `One-off batch overrides must be whole numbers from 0 to ${LIMITS.maxBatchesPerDay}.`,
    );
  }

  return { valid: errors.length === 0, errors, fields };
}

export function isValidPlan(p: Plan): boolean {
  return validatePlan(p).valid;
}
export function normalizePlan(p: Plan): Plan {
  if (p.consumptionMode === "weekly" && p.dailyByDay) {
    const brewsValid =
      p.brews.length > 0 &&
      p.brews.length <= LIMITS.maxBrews &&
      p.brews.every(
        (n) => Number.isFinite(n) && n >= 0 && n <= LIMITS.maxBrewGrams,
      );
    const avg = Math.min(LIMITS.maxBrewGrams, round(sum(p.dailyByDay) / 7));
    return {
      ...p,
      consumptionMode: "weekly",
      brews: brewsValid ? p.brews : [Number.isFinite(avg) ? avg : 0],
    };
  }
  const { dailyByDay: _, ...rest } = p;
  return { ...rest, consumptionMode: "daily" };
}
const seriesSchema = z
  .object({
    ready: z.boolean().default(true),
    resting: z.boolean().default(true),
    short: z.boolean().default(true),
  })
  .default(DEFAULT_FORECAST_SERIES);
const plannerSchema = z.object({
  draft: plan.nullable().default(null),
  range: z
    .union([z.literal(7), z.literal(14), z.literal(30), z.literal(60)])
    .default(PLANNER_DEFAULTS.range),
  limit: z
    .union([z.literal(14), z.literal(60)])
    .default(PLANNER_DEFAULTS.limit),
  customDay: day.optional(),
  customCount: z
    .int()
    .min(0)
    .max(LIMITS.maxBatchesPerDay)
    .default(PLANNER_DEFAULTS.customCount),
  series: seriesSchema,
});
export function defaultPlannerState(s: State, today: string): PlannerState {
  return {
    draft: defaultPlan(s.lots[0].id),
    range: PLANNER_DEFAULTS.range,
    limit: PLANNER_DEFAULTS.limit,
    customDay: today,
    customCount: PLANNER_DEFAULTS.customCount,
    series: { ...DEFAULT_FORECAST_SERIES },
  };
}
export function loadPlannerState(
  s: State,
  today: string,
  raw?: string | null,
): PlannerState {
  const base: PlannerState = {
    draft: s.plan,
    range: PLANNER_DEFAULTS.range,
    limit: PLANNER_DEFAULTS.limit,
    customDay: today,
    customCount: PLANNER_DEFAULTS.customCount,
    series: { ...DEFAULT_FORECAST_SERIES },
  };
  if (!raw) return base;
  try {
    const parsed = plannerSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return base;
    const { draft, range, limit, customDay, customCount, series } = parsed.data;
    const validLot = draft && s.lots.some((l) => l.id === draft.lot);
    return {
      draft: draft ? (validLot ? draft : { ...draft, lot: s.plan.lot }) : s.plan,
      range,
      limit,
      customDay:
        customDay && customDay >= today && customDay <= add(today, 365)
          ? customDay
          : today,
      customCount,
      series,
    };
  } catch {
    return base;
  }
}
export function serializePlannerState(
  planner: PlannerState,
  savedPlan: Plan,
  today: string,
): string | null | undefined {
  const validDraft = plan.safeParse(normalizePlan(planner.draft));
  if (!validDraft.success) return undefined;
  const draft = plansEqual(validDraft.data, savedPlan) ? null : validDraft.data;
  const customDay =
    planner.customDay >= today && planner.customDay <= add(today, 365)
      ? planner.customDay
      : today;
  const customCount =
    Number.isInteger(planner.customCount) &&
    planner.customCount >= 0 &&
    planner.customCount <= LIMITS.maxBatchesPerDay
      ? planner.customCount
      : PLANNER_DEFAULTS.customCount;
  const series = planner.series ?? DEFAULT_FORECAST_SERIES;
  if (
    draft === null &&
    planner.range === PLANNER_DEFAULTS.range &&
    planner.limit === PLANNER_DEFAULTS.limit &&
    customDay === today &&
    customCount === PLANNER_DEFAULTS.customCount &&
    seriesEqual(series, DEFAULT_FORECAST_SERIES)
  ) {
    return null;
  }
  return JSON.stringify({
    draft,
    range: planner.range,
    limit: planner.limit,
    ...(customDay !== today ? { customDay } : {}),
    customCount,
    ...(!seriesEqual(series, DEFAULT_FORECAST_SERIES) ? { series } : {}),
  });
}
export const initial = (today = localDay()): State =>
  schema.parse({
    version: 1,
    start: today,
    roasts: [],
    lots: [
      { id: "default", name: "First lot", process: "Washed", opening: null },
    ],
    deliveries: [],
    usage: {},
    plan: defaultPlan(),
  });

export function stock(s: State, l: Lot) {
  if (l.opening === null) return null;
  return round(
    l.opening +
      sum(s.deliveries.filter((r) => r.lot === l.id).map((r) => r.amount)) -
      sum(s.roasts.filter((r) => r.lot === l.id).map((r) => r.green)),
  );
}
export const dailyForWeekday = (p: Plan, dayOfWeek: number) =>
  p.consumptionMode === "weekly" && p.dailyByDay
    ? round(p.dailyByDay[dayOfWeek])
    : round(sum(p.brews));
export const dailyFor = (p: Plan, date: string) =>
  dailyForWeekday(p, weekday(date));
export const weeklyNeed = (p: Plan) =>
  p.consumptionMode === "weekly" && p.dailyByDay
    ? round(sum(p.dailyByDay))
    : round(7 * sum(p.brews));
export const daily = (p: Plan) =>
  p.consumptionMode === "weekly" && p.dailyByDay
    ? round(sum(p.dailyByDay) / 7)
    : round(sum(p.brews));
export const output = (p: Plan) => round(p.green * (1 - p.loss / 100));
export const readyOn = (r: Roast) => add(r.date, r.rest);
export const loss = (r: Roast) => 100 * (1 - r.out / r.green);
export type RoastedEstimate = {
  out: number;
  loss: number;
  source: string;
};
export function estimateRoastedWeight(
  s: State,
  draft: {
    id?: number;
    lot: string;
    profile: string;
    level: number;
    green: number;
  },
): RoastedEstimate {
  const profileKey = draft.profile.trim().toLowerCase();
  const measured = s.roasts.filter(
    (b) => b.id !== draft.id && !b.estimated && b.green > 0 && b.out > 0,
  );
  const avgLoss = (list: Roast[]) =>
    round(sum(list.map((b) => loss(b))) / list.length);

  let estLoss: number;
  let source: string;

  const sameProfile = profileKey
    ? measured.filter((b) => b.profile.trim().toLowerCase() === profileKey)
    : [];
  const sameProfileAndLevel = Number.isFinite(draft.level)
    ? sameProfile.filter((b) => Math.abs(b.level - draft.level) <= 0.5)
    : [];
  const sameLot = measured.filter((b) => b.lot === draft.lot);

  if (sameProfileAndLevel.length) {
    estLoss = avgLoss(sameProfileAndLevel);
    source =
      sameProfileAndLevel.length === 1
        ? "matching roast"
        : `${sameProfileAndLevel.length} matching roasts`;
  } else if (sameProfile.length) {
    estLoss = avgLoss(sameProfile);
    source = "profile avg";
  } else if (sameLot.length) {
    estLoss = avgLoss(sameLot);
    source = "lot avg";
  } else {
    estLoss = s.plan.loss;
    source = "plan default";
  }

  estLoss = Math.min(LIMITS.maxLossPct, Math.max(0, estLoss));
  const rawOut = draft.green * (1 - estLoss / 100);
  const minOut = Math.min(draft.green, 0.1);
  const out = Math.min(
    draft.green,
    Math.max(minOut, Math.round(rawOut * 10) / 10),
  );
  return { out, loss: round(estLoss), source };
}
export const roastOrder = (a: Roast, b: Roast) =>
  a.date.localeCompare(b.date) || a.id - b.id;
export type Day = {
  date: string;
  ready: number;
  resting: number;
  consumed: number;
  short: number;
  planned: number;
  possible: number;
  green: number | null;
  freshness: number | null;
  brewAge: number | null;
};
type Portion = { ready: string; left: number; id?: number };
type ConsumeResult = {
  short: number;
  freshness: number | null;
  age: number | null;
};
function consume(
  queue: Portion[],
  date: string,
  amount: number,
): ConsumeResult {
  let taken = 0;
  let weightedFresh = 0;
  let weightedAge = 0;
  for (const portion of queue) {
    if (!amount) break;
    if (portion.ready > date || !portion.left) continue;
    const take = Math.min(portion.left, amount);
    const age = Math.max(0, daysBetween(portion.ready, date));
    weightedFresh += take * freshnessScore(age);
    weightedAge += take * age;
    taken = round(taken + take);
    portion.left = round(portion.left - take);
    amount = round(amount - take);
  }
  return {
    short: amount,
    freshness: taken > 0 ? round(weightedFresh / taken) : null,
    age: taken > 0 ? round(weightedAge / taken) : null,
  };
}
function readyFreshness(queue: Portion[], date: string) {
  let total = 0;
  let weightedFresh = 0;
  let weightedAge = 0;
  for (const portion of queue) {
    if (portion.ready > date || !portion.left) continue;
    const age = Math.max(0, daysBetween(portion.ready, date));
    weightedFresh += portion.left * freshnessScore(age);
    weightedAge += portion.left * age;
    total = round(total + portion.left);
  }
  return {
    freshness: total > 0 ? round(weightedFresh / total) : null,
    age: total > 0 ? round(weightedAge / total) : null,
  };
}
// Actual inventory is based only on logged batches. Unlogged past plans never become inventory.
export function simulate(s: State, today: string, horizon = 60) {
  const p = s.plan;
  const lot = s.lots.find((l) => l.id === p.lot)!;
  let green = stock(s, lot);
  const queue: Portion[] = s.roasts
    .toSorted(roastOrder)
    .map((r) => ({ ready: readyOn(r), left: r.out, id: r.id }));
  const firstReady = queue.map((q) => q.ready).sort()[0];
  for (
    let date = firstReady && firstReady > s.start ? firstReady : s.start;
    date < today;
    date = add(date, 1)
  ) {
    consume(queue, date, s.usage[date] ?? dailyFor(p, date));
    if (!queue.some((q) => q.left > 0)) break;
  }
  const logged = s.usage[today] !== undefined;
  const todayConsume = logged ? consume(queue, today, s.usage[today]) : null;
  const left = new Map(queue.map((q) => [q.id!, q.left]));
  const ready = round(
    sum(queue.filter((q) => q.ready <= today).map((q) => q.left)),
  );
  const total = round(sum(queue.map((q) => q.left)));
  const nextReady = queue
    .filter((q) => q.ready > today && q.left > 0)
    .map((q) => q.ready)
    .sort()[0];
  const days: Day[] = [];
  for (let i = 0; i < horizon; i++) {
    const date = add(today, i);
    const done =
      i === 0
        ? s.roasts.filter((r) => r.date === date && r.lot === p.lot).length
        : 0;
    const planned = Math.max(
      0,
      (p.overrides[date] ?? p.days[weekday(date)]) - done,
    );
    const possible =
      green === null
        ? planned
        : Math.min(planned, Math.max(0, Math.floor((green + 1e-7) / p.green)));
    if (possible) {
      if (green !== null) green = round(green - possible * p.green);
      queue.push({
        ready: add(date, p.rest),
        left: round(possible * output(p)),
      });
    }
    const amount = s.usage[date] ?? dailyFor(p, date);
    const res =
      i === 0 && todayConsume ? todayConsume : consume(queue, date, amount);
    const short = res.short;
    const fallbackFresh =
      res.freshness === null ? readyFreshness(queue, date) : null;
    const freshness = res.freshness ?? fallbackFresh!.freshness;
    const brewAge = res.age ?? fallbackFresh!.age;
    const ready = round(
      sum(queue.filter((q) => q.ready <= date).map((q) => q.left)),
    );
    const resting = round(
      sum(queue.filter((q) => q.ready > date).map((q) => q.left)),
    );
    days.push({
      date,
      ready,
      resting,
      green,
      short,
      consumed: round(amount - short),
      planned,
      possible,
      freshness,
      brewAge,
    });
  }
  return {
    days,
    ready,
    total,
    nextReady,
    left,
    lot,
    resting: round(total - ready),
    upcoming: days.filter((d) => d.planned > 0),
    shortage: days.find((d) => d.possible < d.planned),
  };
}
export type Simulation = ReturnType<typeof simulate>;
function consumptionChanged(a: Plan, b: Plan): boolean {
  for (let w = 0; w < 7; w++) {
    if (dailyForWeekday(a, w) !== dailyForWeekday(b, w)) return true;
  }
  return false;
}
export function updatePlan(s: State, nextPlan: Plan, today: string) {
  const normalized = normalizePlan(nextPlan);
  const usage = { ...s.usage };
  if (consumptionChanged(normalized, s.plan)) {
    for (let d = s.start; d < today; d = add(d, 1))
      usage[d] ??= dailyFor(s.plan, d);
  }
  return { ...s, usage, plan: normalized };
}

export const monthKey = (date: string) => date.slice(0, 7);

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function fmtMonth(month: string): string {
  return dateOf(month + "-01").toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Returns ISO dates covering complete Monday–Sunday weeks for the given YYYY-MM month. */
export function calendarDays(month: string): string[] {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const last = new Date(Date.UTC(y, m, 0));
  const startOffset = (first.getUTCDay() + 6) % 7; // Monday = 0
  const endOffset = 6 - ((last.getUTCDay() + 6) % 7);
  const total = startOffset + last.getUTCDate() + endOffset;
  const startIso = new Date(Date.UTC(y, m - 1, 1 - startOffset))
    .toISOString()
    .slice(0, 10);
  return Array.from({ length: total }, (_, i) => add(startIso, i));
}

export type DayHistory = {
  date: string;
  roasts: Roast[];
  roastGreen: number;
  roastOut: number;
  hasEstimatedRoast: boolean;
  /** Actual logged consumption in grams, or null when not logged. */
  consumption: number | null;
};

export function summarizeDay(s: State, date: string): DayHistory {
  const roasts = s.roasts
    .filter((r) => r.date === date)
    .toSorted((a, b) => a.id - b.id);
  const roastGreen = round(sum(roasts.map((r) => r.green)));
  const roastOut = round(sum(roasts.map((r) => r.out)));
  const hasEstimatedRoast = roasts.some((r) => Boolean(r.estimated));
  const consumption =
    s.usage[date] !== undefined ? round(s.usage[date]) : null;
  return {
    date,
    roasts,
    roastGreen,
    roastOut,
    hasEstimatedRoast,
    consumption,
  };
}

export type MonthSummary = {
  month: string;
  roastCount: number;
  roastDays: number;
  totalGreen: number;
  totalOut: number;
  hasEstimatedRoast: boolean;
  avgLoss: number | null;
  loggedDays: number;
  restDays: number;
  totalConsumed: number;
  avgConsumed: number | null;
  activeDates: string[];
};

export function summarizeMonth(
  s: State,
  month: string,
  today: string,
): MonthSummary {
  const inMonthPast = (d: string) => d.startsWith(month + "-") && d <= today;
  const roasts = s.roasts.filter((r) => inMonthPast(r.date));
  const roastDateSet = new Set(roasts.map((r) => r.date));
  const totalGreen = round(sum(roasts.map((r) => r.green)));
  const totalOut = round(sum(roasts.map((r) => r.out)));
  const hasEstimatedRoast = roasts.some((r) => Boolean(r.estimated));
  const avgLoss =
    totalGreen > 0 ? round(100 * (1 - totalOut / totalGreen)) : null;

  const usageDates = Object.keys(s.usage).filter(inMonthPast);
  const totalConsumed = round(sum(usageDates.map((d) => s.usage[d])));
  const restDays = usageDates.filter((d) => s.usage[d] === 0).length;
  const loggedDays = usageDates.length;
  const avgConsumed =
    loggedDays > 0 ? round(totalConsumed / loggedDays) : null;

  const activeDates = [...new Set([...roastDateSet, ...usageDates])].sort(
    (a, b) => b.localeCompare(a),
  );
  return {
    month,
    roastCount: roasts.length,
    roastDays: roastDateSet.size,
    totalGreen,
    totalOut,
    hasEstimatedRoast,
    avgLoss,
    loggedDays,
    restDays,
    totalConsumed,
    avgConsumed,
    activeDates,
  };
}

export type ConsumptionDay = {
  date: string;
  actual: number | null;
  estimate: number;
  value: number;
};

export function recentConsumptionDays(
  s: State,
  today: string,
  count: number,
): ConsumptionDay[] {
  return Array.from({ length: count }, (_, i) => {
    const date = add(today, -(count - 1 - i));
    const actual = s.usage[date] !== undefined ? round(s.usage[date]) : null;
    const estimate = dailyFor(s.plan, date);
    return { date, actual, estimate, value: actual ?? estimate };
  });
}

export function consumptionWindowStats(
  s: State,
  today: string,
  windowDays: number,
) {
  const start = add(today, -(windowDays - 1));
  const dates = Object.keys(s.usage).filter(
    (d) => d >= start && d <= today,
  );
  const total = round(sum(dates.map((d) => s.usage[d])));
  const restDays = dates.filter((d) => s.usage[d] === 0).length;
  const loggedDays = dates.length;
  return {
    windowDays,
    loggedDays,
    restDays,
    total,
    avgLogged: loggedDays > 0 ? round(total / loggedDays) : null,
  };
}
