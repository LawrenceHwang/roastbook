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
  z.object({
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
  }),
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
export const add = (s: string, n: number) =>
  new Date(+dateOf(s) + n * 86400000).toISOString().slice(0, 10);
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
    plan: {
      lot: "default",
      brews: [25],
      green: 100,
      rest: 3,
      loss: 13,
      days: [0, 1, 0, 0, 1, 0, 0],
      lead: 7,
    },
  });

export function stock(s: State, l: Lot) {
  if (l.opening === null) return null;
  return round(
    l.opening +
      sum(s.deliveries.filter((r) => r.lot === l.id).map((r) => r.amount)) -
      sum(s.roasts.filter((r) => r.lot === l.id).map((r) => r.green)),
  );
}
export const daily = (p: Plan) => round(sum(p.brews));
export const output = (p: Plan) => round(p.green * (1 - p.loss / 100));
export const readyOn = (r: Roast) => add(r.date, r.rest);
export const loss = (r: Roast) => 100 * (1 - r.out / r.green);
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
};
type Portion = { ready: string; left: number; id?: number };
function consume(queue: Portion[], date: string, amount: number) {
  for (const portion of queue) {
    if (!amount) break;
    if (portion.ready > date || !portion.left) continue;
    const take = Math.min(portion.left, amount);
    portion.left = round(portion.left - take);
    amount = round(amount - take);
  }
  return amount;
}
// Actual inventory is based only on logged batches. Unlogged past plans never become inventory.
export function simulate(s: State, today: string, horizon = 60) {
  const p = s.plan,
    use = daily(p);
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
    consume(queue, date, s.usage[date] ?? use);
    if (!queue.some((q) => q.left > 0)) break;
  }
  const logged = s.usage[today] !== undefined;
  const todayShort = logged ? consume(queue, today, s.usage[today]) : 0;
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
    const amount = s.usage[date] ?? use;
    const short = i === 0 && logged ? todayShort : consume(queue, date, amount);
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
export function updatePlan(s: State, plan: Plan, today: string) {
  const usage = { ...s.usage };
  if (daily(plan) !== daily(s.plan)) {
    for (let d = s.start; d < today; d = add(d, 1)) usage[d] ??= daily(s.plan);
  }
  return { ...s, usage, plan };
}
