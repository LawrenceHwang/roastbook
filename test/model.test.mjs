import test from "node:test";
import assert from "node:assert/strict";
import {
  GRAMS_PER_LB,
  GRAMS_PER_OZ,
  LIMITS,
  PLANNER_DEFAULTS,
  defaultPlan,
  defaultPlannerState,
  fromGrams,
  initial,
  isValidPlan,
  loadPlannerState,
  plansEqual,
  serializePlannerState,
  stock,
  simulate,
  toGrams,
  updatePlan,
  validatePlan,
  schema,
  add,
  daily,
  dailyFor,
  estimateRoastedWeight,
  freshnessScore,
  freshnessLabel,
  FRESHNESS_STALE_DAYS,
  normalizePlan,
  output,
  localDay,
  weeklyNeed,
  weight,
  weightParts,
  monthKey,
  shiftMonth,
  calendarDays,
  summarizeDay,
  summarizeMonth,
  recentConsumptionDays,
  consumptionWindowStats,
} from "../src/model.ts";
import {
  analyzeKlogBatch,
  applyKlogBatch,
  findDuplicateRoast,
  parseKlog,
} from "../src/klog.ts";
import { sampleJournal } from "../src/sample.ts";

const today = "2030-01-07";
const day = (n) => add(today, n);
function fixture() {
  const s = initial(today);
  s.lots[0].opening = 650;
  Object.assign(s.plan, { days: [0, 2, 0, 0, 1, 0, 0], loss: 15, rest: 2 });
  s.roasts = [1, 2].map((id) => ({
    id,
    lot: s.plan.lot,
    date: today,
    green: 100,
    out: 85,
    rest: 2,
    profile: "Test",
    level: 2,
    notes: "",
    duration: 0,
    crack: 0,
    curve: [],
  }));
  return schema.parse(s);
}

test("a new journal contains no records, notes, balances or sample data", () => {
  const s = initial(today);
  assert.equal(s.start, today);
  assert.deepEqual(s.roasts, []);
  assert.deepEqual(s.deliveries, []);
  assert.deepEqual(s.usage, {});
  assert.equal(stock(s, s.lots[0]), null);
  assert.equal(simulate(s, today).total, 0);
  assert.equal(initial().start, localDay());
});
test("sample data is independent of the saved journal and relative to today", () => {
  const d = sampleJournal(today);
  assert.ok(d.roasts.every((r) => r.curve.length && r.date <= today));
  assert.equal(simulate(d, today).resting, 175);
  d.roasts.pop();
  assert.equal(sampleJournal(today).roasts.length, 3);
  assert.deepEqual(initial(today).roasts, []);
});
test("opening inventory, rest gap and next planned date", () => {
  const s = fixture(),
    x = simulate(s, today);
  assert.equal(stock(s, s.lots[0]), 450);
  assert.equal(x.total, 170);
  assert.equal(x.ready, 0);
  assert.equal(x.nextReady, day(2));
  assert.equal(x.upcoming[0].date, day(3));
  assert.equal(x.days[0].planned, 0);
  assert.equal(
    x.days.slice(0, 7).reduce((n, d) => n + d.short, 0),
    50,
  );
  assert.equal(x.days[2].ready, 145);
  assert.equal(x.days[3].resting, 85);
  assert.equal(daily(s.plan), 25);
  assert.equal(output(s.plan), 85);
});
test("each logged roast deducts its actual green weight and fills a slot", () => {
  const s = fixture();
  s.roasts.pop();
  const x = simulate(s, today);
  assert.equal(stock(s, s.lots[0]), 550);
  assert.equal(x.days[0].planned, 1);
  assert.equal(x.days[0].green, 450);
  s.roasts[0].green = 110;
  assert.equal(stock(s, s.lots[0]), 540);
  s.deliveries.push({ id: "r", date: today, amount: 200, lot: s.plan.lot });
  assert.equal(stock(s, s.lots[0]), 740);
});
test("missed roasts never enter inventory and oldest ready batches go first", () => {
  const x = simulate(fixture(), day(6));
  assert.equal(x.total, 70);
  assert.equal(x.left.get(1), 0);
  assert.equal(x.left.get(2), 70);
  assert.equal(x.days[1].planned, 2);
  assert.equal(x.days[2].short, 5);
});
test("changing dose keeps past estimates and actual overrides", () => {
  const s = fixture();
  s.usage[day(2)] = 0;
  s.usage[day(4)] = 10;
  const edited = updatePlan(s, { ...s.plan, brews: [30, 10] }, day(4));
  const x = simulate(edited, day(4));
  assert.equal(x.total, 135);
  assert.equal(x.days[0].ready, 135);
  assert.equal(x.days[0].consumed, 10);
  assert.equal(x.days[1].consumed, 40);
});
test("green stock limits production and cannot go negative from planning", () => {
  const x = simulate(fixture(), today, 60);
  assert.equal(x.shortage.date, day(14));
  assert.equal(x.shortage.possible, 0);
  assert.equal(x.days.at(-1).green, 50);
  assert.equal(x.days.at(-1).ready, 0);
});
test("a one-off skip only changes that roast date", () => {
  const s = fixture();
  s.plan.overrides[day(3)] = 0;
  const x = simulate(s, today);
  assert.equal(x.days[3].planned, 0);
  assert.equal(x.days[10].planned, 1);
  assert.equal(x.days[8].short, 5);
  assert.equal(x.days[7].green, 250);
});
test("lots are separate and consumption never draws on a resting batch", () => {
  const s = fixture();
  s.lots.push({
    id: "second",
    name: "Lot B",
    process: "Natural",
    opening: 700,
  });
  s.roasts.push({ ...s.roasts[0], id: 3, lot: "second", rest: 0 });
  assert.equal(stock(s, s.lots[0]), 450);
  assert.equal(stock(s, s.lots[1]), 600);
  const x = simulate(s, today);
  assert.equal(x.days[0].ready, 60);
  assert.equal(x.days[0].resting, 170);
  assert.equal(x.days[1].ready, 35);
});
test("backup roundtrip, duplicate validation and leap day", () => {
  const s = fixture();
  assert.deepEqual(schema.parse(JSON.parse(JSON.stringify(s))), s);
  const legacy = JSON.parse(JSON.stringify(s));
  delete legacy.plan.brews;
  legacy.plan.morning = 15;
  legacy.plan.afternoon = 10;
  assert.deepEqual(schema.parse(legacy).plan.brews, [15, 10]);
  legacy.plan.morning = 18;
  legacy.plan.afternoon = 0;
  assert.deepEqual(schema.parse(legacy).plan.brews, [18]);
  s.roasts.push(s.roasts[0]);
  assert.equal(schema.safeParse(s).success, false);
  assert.equal(add("2032-02-28", 1), "2032-02-29");
});
test("Kaffelogic import uses the last crack marker and local calendar date", () => {
  const raw = [
    "log_file_name:log0009.klog",
    "profile_short_name:Test",
    "roasting_level:2",
    "boost_load_size:100",
    "roast_date:01/01/2030 01:00:00 UTC",
    "!first_crack:300",
    "!first_crack:340",
    "!roast_end:440",
  ].join("\n");
  const data = parseKlog(raw);
  assert.equal(
    data.date,
    new Date("2030-01-01T01:00:00Z").toLocaleDateString("sv-SE"),
  );
  assert.equal(data.id, 9);
  assert.equal(data.crack, 340);
  assert.equal(data.green, 100);
  assert.throws(() => parseKlog("incomplete"));
});
test("schema enforces reasonable limits and rejects boundary violations", () => {
  const base = fixture();
  const tryPlan = (patch) =>
    schema.safeParse({ ...base, plan: { ...base.plan, ...patch } }).success;

  assert.equal(tryPlan({ brews: [] }), false);
  assert.equal(tryPlan({ brews: [0] }), true);
  assert.equal(
    tryPlan({ brews: Array(LIMITS.maxBrews).fill(LIMITS.maxBrewGrams) }),
    true,
  );
  assert.equal(tryPlan({ brews: Array(LIMITS.maxBrews + 1).fill(15) }), false);
  assert.equal(tryPlan({ brews: [LIMITS.maxBrewGrams + 0.1] }), false);
  assert.equal(tryPlan({ brews: [-1] }), false);
  assert.equal(tryPlan({ green: LIMITS.maxBatchGreen + 1 }), false);
  assert.equal(tryPlan({ rest: 1.5 }), false);

  const badLegacy = JSON.parse(JSON.stringify(base));
  delete badLegacy.plan.brews;
  badLegacy.plan.morning = -5;
  badLegacy.plan.afternoon = 10;
  assert.equal(schema.safeParse(badLegacy).success, false);

  assert.equal(
    schema.safeParse({
      ...base,
      usage: { [today]: LIMITS.maxDailyUsage + 1 },
    }).success,
    false,
  );
  assert.equal(
    schema.safeParse({
      ...base,
      roasts: [{ ...base.roasts[0], notes: "x".repeat(LIMITS.maxNotesLength + 1) }],
    }).success,
    false,
  );
  assert.equal(
    schema.safeParse({
      ...base,
      lots: [{ ...base.lots[0], opening: LIMITS.maxStock + 1 }],
    }).success,
    false,
  );

  const zeroUse = updatePlan(base, { ...base.plan, brews: [0] }, today);
  assert.equal(daily(zeroUse.plan), 0);
  assert.equal(simulate(zeroUse, today).days[0].consumed, 0);
});
test("metric and imperial weight formatting, conversions and schema defaults", () => {
  const s = initial(today);
  assert.equal(s.unit, "metric");
  const legacy = JSON.parse(JSON.stringify(s));
  delete legacy.unit;
  assert.equal(schema.parse(legacy).unit, "metric");
  assert.equal(schema.parse({ ...s, unit: "imperial" }).unit, "imperial");
  assert.equal(schema.safeParse({ ...s, unit: "stone" }).success, false);

  assert.equal(weight(25, "metric"), "25 g");
  assert.equal(weight(1500, "metric"), "1.5 kg");
  assert.equal(weight(GRAMS_PER_OZ, "imperial"), "1 oz");
  assert.equal(weight(GRAMS_PER_LB, "imperial"), "1 lb");
  assert.equal(weight(GRAMS_PER_LB * 2.5, "imperial"), "2.5 lb");
  assert.deepEqual(weightParts(GRAMS_PER_LB / 2, "imperial", true), {
    value: "0.5",
    unit: "lb",
  });
  assert.equal(fromGrams(GRAMS_PER_OZ * 3.5, "imperial", "small"), 3.5);
  assert.equal(fromGrams(GRAMS_PER_LB * 2, "imperial", "large"), 2);
  assert.equal(
    Math.abs(toGrams(1, "imperial", "small") - GRAMS_PER_OZ) < 0.001,
    true,
  );
  assert.equal(
    Math.abs(toGrams(1, "imperial", "large") - GRAMS_PER_LB) < 0.001,
    true,
  );
});
test("planner settings persist across roundtrips, sanitize stale data, and reset to defaults", () => {
  const s = fixture();
  const defaults = defaultPlan(s.lots[0].id);
  assert.equal(plansEqual(defaults, initial(today).plan), true);
  assert.equal(
    plansEqual(
      { ...defaults, overrides: { [day(2)]: 1, [day(1)]: 0 } },
      { ...defaults, overrides: { [day(1)]: 0, [day(2)]: 1 } },
    ),
    true,
  );
  assert.equal(plansEqual({ ...defaults, green: NaN }, defaults), false);
  assert.equal(isValidPlan(defaults), true);
  assert.equal(isValidPlan({ ...defaults, green: NaN }), false);

  const edited = {
    draft: { ...s.plan, brews: [18, 18], green: 120, overrides: { [day(2)]: 0 } },
    range: 30,
    limit: 60,
    customDay: day(5),
    customCount: 2,
    series: { ready: true, resting: false, short: true },
  };
  const saved = serializePlannerState(edited, s.plan, today);
  assert.equal(typeof saved, "string");
  assert.deepEqual(loadPlannerState(s, today, saved), edited);

  // Returns null when state matches saved plan and default view settings.
  const clean = {
    draft: s.plan,
    range: PLANNER_DEFAULTS.range,
    limit: PLANNER_DEFAULTS.limit,
    customDay: today,
    customCount: PLANNER_DEFAULTS.customCount,
    series: { ready: true, resting: true, short: true },
  };
  assert.equal(serializePlannerState(clean, s.plan, today), null);

  // Toggling a chart series alone still persists.
  const seriesOnly = {
    ...clean,
    series: { ready: false, resting: true, short: true },
  };
  const seriesSaved = serializePlannerState(seriesOnly, s.plan, today);
  assert.equal(typeof seriesSaved, "string");
  assert.deepEqual(loadPlannerState(s, today, seriesSaved), seriesOnly);

  // Skips serialization while draft is temporarily invalid (e.g. cleared input).
  assert.equal(
    serializePlannerState({ ...edited, draft: { ...edited.draft, green: NaN } }, s.plan, today),
    undefined,
  );

  // Sanitizes deleted lot and stale customDay on load.
  const staleLotRaw = JSON.stringify({
    draft: { ...edited.draft, lot: "deleted-lot" },
    range: 60,
    limit: 60,
    customDay: add(today, -2),
    customCount: 1,
  });
  const loaded = loadPlannerState(s, today, staleLotRaw);
  assert.equal(loaded.draft.lot, s.plan.lot);
  assert.equal(loaded.customDay, today);
  assert.equal(loaded.range, 60);
  assert.equal(loaded.limit, 60);
  assert.deepEqual(loaded.series, { ready: true, resting: true, short: true });

  // Falls back safely on corrupt JSON.
  assert.deepEqual(loadPlannerState(s, today, "{not-json"), clean);

  // defaultPlannerState resets plan and view settings to defaults using the first lot.
  const reset = defaultPlannerState(s, today);
  assert.equal(plansEqual(reset.draft, defaults), true);
  assert.equal(reset.range, 14);
  assert.equal(reset.limit, 14);
  assert.equal(reset.customDay, today);
  assert.equal(reset.customCount, 0);
  assert.deepEqual(reset.series, { ready: true, resting: true, short: true });
});
test("day-of-week consumption mode simulates per-weekday amounts while keeping daily mode default", () => {
  // 2030-01-07 is a Monday (weekday === 1).
  const s = fixture();
  assert.equal(s.plan.consumptionMode, "daily");
  assert.equal(weeklyNeed(s.plan), 175);

  // Legacy data without consumptionMode parses as daily mode.
  const legacy = JSON.parse(JSON.stringify(s));
  delete legacy.plan.consumptionMode;
  assert.equal(schema.parse(legacy).plan.consumptionMode, "daily");

  // Weekly mode requires dailyByDay of length 7.
  assert.equal(
    schema.safeParse({
      ...s,
      plan: { ...s.plan, consumptionMode: "weekly" },
    }).success,
    false,
  );

  // Sunday = 25g, Monday = 50g, Tue-Sat = 20g => 175g/week (same 25g average, different daily pattern).
  const weeklyPlan = {
    ...s.plan,
    consumptionMode: "weekly",
    dailyByDay: [25, 50, 20, 20, 20, 20, 20],
  };
  assert.equal(isValidPlan(weeklyPlan), true);
  assert.equal(weeklyNeed(weeklyPlan), 175);
  assert.equal(daily(weeklyPlan), 25);
  assert.equal(dailyFor(weeklyPlan, today), 50); // Monday
  assert.equal(dailyFor(weeklyPlan, day(1)), 20); // Tuesday
  assert.equal(dailyFor(weeklyPlan, day(6)), 25); // Sunday

  // Switching to weekly mode and changing Monday's dose freezes past estimates accurately.
  const updated = updatePlan(s, weeklyPlan, day(4));
  assert.equal(updated.usage[today], 25);
  assert.equal(updated.usage[day(3)], 25);

  // Simulating from day(0) (Monday) with ready stock verifies Mon=50g, Tue=20g, ..., Sun=25g.
  const readyState = schema.parse({
    ...s,
    roasts: [{ ...s.roasts[0], rest: 0, out: 100 }],
    plan: { ...weeklyPlan, days: [0, 0, 0, 0, 0, 0, 0] },
  });
  const sim = simulate(readyState, today, 7);
  assert.equal(sim.days[0].consumed, 50); // Mon: 50g -> 50g left
  assert.equal(sim.days[0].ready, 50);
  assert.equal(sim.days[1].consumed, 20); // Tue: 20g -> 30g left
  assert.equal(sim.days[2].consumed, 20); // Wed: 20g -> 10g left
  assert.equal(sim.days[3].consumed, 10); // Thu: 20g needed, only 10g left -> 10g short
  assert.equal(sim.days[3].short, 10);
  assert.equal(sim.days.filter((d) => d.short > 0).length, 4); // Thu, Fri, Sat, Sun run out

  // Planner persistence roundtrips weekly mode, and normalizePlan cleans inactive fields.
  const plannerSaved = serializePlannerState(
    {
      draft: { ...weeklyPlan, brews: [NaN] },
      range: 14,
      limit: 14,
      customDay: today,
      customCount: 0,
      series: { ready: true, resting: true, short: true },
    },
    s.plan,
    today,
  );
  assert.equal(typeof plannerSaved, "string");
  const reloaded = loadPlannerState(s, today, plannerSaved);
  assert.equal(reloaded.draft.consumptionMode, "weekly");
  assert.deepEqual(reloaded.draft.dailyByDay, [25, 50, 20, 20, 20, 20, 20]);

  const backToDaily = normalizePlan({
    ...weeklyPlan,
    consumptionMode: "daily",
    dailyByDay: [NaN, 50, 20, 20, 20, 20, 20],
  });
  assert.equal(backToDaily.consumptionMode, "daily");
  assert.equal(backToDaily.dailyByDay, undefined);
  assert.equal(plansEqual(backToDaily, s.plan), true);
});
test("validatePlan flags every invalid field with specific messages in metric and imperial", () => {
  const base = defaultPlan();
  assert.equal(validatePlan(base).valid, true);
  assert.equal(validatePlan(base).fields.size, 0);

  // Weekly batch exceeding maxBatchesPerDay (e.g. Wed = 123)
  const badBatch = validatePlan({ ...base, days: [0, 0, 0, 123, 0, 0, 2] });
  assert.equal(badBatch.valid, false);
  assert.equal(badBatch.fields.has("batch-3"), true);
  assert.match(badBatch.errors[0], /Weekly batches \(Wed\).*0 to 20/);

  // Non-integer rest/lead and negative/excess loss & green
  const badRoast = validatePlan(
    { ...base, green: 6000, loss: 100, rest: 1.5, lead: -1 },
    "imperial",
  );
  assert.equal(badRoast.valid, false);
  assert.deepEqual(
    [...badRoast.fields].sort(),
    ["green", "lead", "loss", "rest"],
  );
  assert.ok(badRoast.errors.some((e) => e.includes("176.36 oz")));

  // Invalid brew in daily mode vs invalid weekday in weekly mode
  const badBrew = validatePlan({ ...base, brews: [25, 600] }, "metric");
  assert.equal(badBrew.valid, false);
  assert.equal(badBrew.fields.has("brew-1"), true);
  assert.match(badBrew.errors[0], /Each brew.*500 g/);

  const badWeekly = validatePlan({
    ...base,
    consumptionMode: "weekly",
    dailyByDay: [25, -5, 25, NaN, 25, 25, 25],
  });
  assert.equal(badWeekly.valid, false);
  assert.equal(badWeekly.fields.has("daily-1"), true);
  assert.equal(badWeekly.fields.has("daily-3"), true);
  assert.match(badWeekly.errors[0], /Mon, Wed/);

  // Invalid one-off override count
  const badOverride = validatePlan({
    ...base,
    overrides: { [today]: 25 },
  });
  assert.equal(badOverride.valid, false);
  assert.equal(badOverride.fields.has("overrides"), true);
});
test("freshness starts at 100 after resting, decays monotonically and hits 0 at 14 weeks", () => {
  assert.equal(FRESHNESS_STALE_DAYS, 98);
  assert.equal(freshnessScore(-3), 100);
  assert.equal(freshnessScore(0), 100);
  assert.equal(freshnessScore(98), 0);
  assert.equal(freshnessScore(200), 0);
  let prev = 100;
  for (let d = 1; d <= 98; d++) {
    const v = freshnessScore(d);
    assert.ok(v <= prev && v >= 0, `day ${d}`);
    prev = v;
  }
  assert.ok(freshnessScore(14) > 55 && freshnessScore(14) < 65);
  assert.equal(freshnessLabel(100), "Peak");
  assert.equal(freshnessLabel(40), "Fresh");
  assert.equal(freshnessLabel(15), "Fading");
  assert.equal(freshnessLabel(0), "Stale");

  // Simulation: a ready batch aged 0 days on day 0 gets freshness 100; days with nothing ready get null.
  const s = fixture();
  s.roasts = [{ ...s.roasts[0], rest: 0, green: 600, out: 500 }];
  const x = simulate(schema.parse(s), today, 10);
  assert.equal(x.days[0].freshness, 100);
  assert.equal(x.days[0].brewAge, 0);
  assert.ok(x.days[5].freshness < x.days[0].freshness);
  const empty = simulate(initial(today), today, 3);
  assert.equal(empty.days[0].freshness, null);
});
test("estimateRoastedWeight prioritizes profile/level, profile, lot, then plan default and ignores estimated roasts", () => {
  const s = initial(today);
  s.plan.loss = 14;
  s.lots.push({ id: "lot2", name: "Kenya", process: "Washed", opening: 500 });

  // No measured roasts yet -> plan default (14%)
  const fromPlan = estimateRoastedWeight(s, {
    lot: "default",
    profile: "Light",
    level: 2,
    green: 120,
  });
  assert.equal(fromPlan.loss, 14);
  assert.equal(fromPlan.out, 103.2);
  assert.equal(fromPlan.source, "plan default");

  // Add an estimated roast -> should be ignored for future estimates
  s.roasts.push({
    id: 1,
    lot: "default",
    date: today,
    green: 100,
    out: 80,
    estimated: true,
    rest: 3,
    profile: "Light",
    level: 2,
    notes: "",
    duration: 0,
    crack: 0,
    curve: [],
  });
  assert.equal(schema.safeParse(s).success, true);
  assert.equal(
    estimateRoastedWeight(s, {
      lot: "default",
      profile: "Light",
      level: 2,
      green: 100,
    }).source,
    "plan default",
  );

  // Add a measured roast on the same lot with a different profile (12% loss)
  s.roasts.push({
    ...s.roasts[0],
    id: 2,
    estimated: undefined,
    profile: "Medium",
    level: 3,
    green: 100,
    out: 88,
  });
  const fromLot = estimateRoastedWeight(s, {
    lot: "default",
    profile: "Light",
    level: 2,
    green: 100,
  });
  assert.equal(fromLot.loss, 12);
  assert.equal(fromLot.out, 88);
  assert.equal(fromLot.source, "lot avg");

  // Add a measured roast with the same profile ("light", case-insensitive) at level 4 (16% loss)
  s.roasts.push({
    ...s.roasts[0],
    id: 3,
    lot: "lot2",
    estimated: undefined,
    profile: "light",
    level: 4,
    green: 100,
    out: 84,
  });
  const fromProfile = estimateRoastedWeight(s, {
    lot: "default",
    profile: "Light",
    level: 2,
    green: 100,
  });
  assert.equal(fromProfile.loss, 16);
  assert.equal(fromProfile.out, 84);
  assert.equal(fromProfile.source, "profile avg");

  // Add two measured roasts with the same profile and nearby levels (2.0 -> 11%, 2.4 -> 13% => avg 12%)
  s.roasts.push(
    {
      ...s.roasts[0],
      id: 4,
      lot: "lot2",
      estimated: undefined,
      profile: "Light",
      level: 2.0,
      green: 100,
      out: 89,
    },
    {
      ...s.roasts[0],
      id: 5,
      lot: "lot2",
      estimated: undefined,
      profile: "Light",
      level: 2.4,
      green: 100,
      out: 87,
    },
  );
  const fromProfileAndLevel = estimateRoastedWeight(s, {
    lot: "default",
    profile: "Light",
    level: 2.2,
    green: 120,
  });
  assert.equal(fromProfileAndLevel.loss, 12);
  assert.equal(fromProfileAndLevel.out, 105.6);
  assert.equal(fromProfileAndLevel.source, "2 matching roasts");

  // Excludes own id when editing batch #4
  const editingFour = estimateRoastedWeight(s, {
    id: 4,
    lot: "lot2",
    profile: "Light",
    level: 2.0,
    green: 100,
  });
  assert.equal(editingFour.loss, 13);
  assert.equal(editingFour.out, 87);
  assert.equal(editingFour.source, "matching roast");
});
test("calendar helpers align Monday–Sunday weeks and cross year/leap boundaries", () => {
  assert.equal(monthKey("2026-12-27"), "2026-12");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");

  // Feb 2027 starts on Mon Feb 1 and ends on Sun Feb 28 => exact 28 days
  const feb2027 = calendarDays("2027-02");
  assert.equal(feb2027.length, 28);
  assert.equal(feb2027[0], "2027-02-01");
  assert.equal(feb2027.at(-1), "2027-02-28");

  // Feb 2028 is a leap year starting Tue Feb 1, ending Tue Feb 29 => 35 days
  const feb2028 = calendarDays("2028-02");
  assert.equal(feb2028.length, 35);
  assert.equal(feb2028[0], "2028-01-31");
  assert.equal(feb2028.at(-1), "2028-03-05");
  assert.ok(feb2028.includes("2028-02-29"));
});
test("history and consumption summaries include only actual entries up to today", () => {
  const s = fixture();
  // today is 2030-01-07; add an older roast, a future roast (ignored by summarizeMonth), and usage entries
  s.roasts.push(
    {
      ...s.roasts[0],
      id: 3,
      date: "2030-01-02",
      green: 100,
      out: 80,
      estimated: true,
    },
    {
      ...s.roasts[0],
      id: 4,
      date: "2030-01-12",
      green: 100,
      out: 90,
    },
  );
  s.usage["2030-01-02"] = 30;
  s.usage["2030-01-05"] = 0; // rest day
  s.usage["2030-01-07"] = 20;
  s.usage["2030-01-10"] = 99; // future, excluded from actual summaries
  s.usage["2029-12-30"] = 25;

  const dToday = summarizeDay(s, today);
  assert.equal(dToday.roasts.length, 2);
  assert.equal(dToday.roastGreen, 200);
  assert.equal(dToday.roastOut, 170);
  assert.equal(dToday.hasEstimatedRoast, false);
  assert.equal(dToday.consumption, 20);

  const dUnlogged = summarizeDay(s, "2030-01-03");
  assert.equal(dUnlogged.roasts.length, 0);
  assert.equal(dUnlogged.consumption, null);

  const month = summarizeMonth(s, "2030-01", today);
  assert.equal(month.roastCount, 3);
  assert.equal(month.roastDays, 2);
  assert.equal(month.totalGreen, 300);
  assert.equal(month.totalOut, 250);
  assert.equal(month.hasEstimatedRoast, true);
  assert.equal(month.avgLoss, 16.667);
  assert.equal(month.loggedDays, 3);
  assert.equal(month.restDays, 1);
  assert.equal(month.totalConsumed, 50);
  assert.equal(month.avgConsumed, 16.667);
  assert.deepEqual(month.activeDates, [
    "2030-01-07",
    "2030-01-05",
    "2030-01-02",
  ]);

  const recent7 = recentConsumptionDays(s, today, 7);
  assert.equal(recent7.length, 7);
  assert.equal(recent7[0].date, "2030-01-01");
  assert.equal(recent7[0].actual, null);
  assert.equal(recent7[0].estimate, 25);
  assert.equal(recent7[0].value, 25);
  assert.equal(recent7[1].actual, 30);
  assert.equal(recent7[4].actual, 0);
  assert.equal(recent7[4].value, 0);
  assert.equal(recent7[6].actual, 20);

  const w7 = consumptionWindowStats(s, today, 7);
  assert.equal(w7.loggedDays, 3);
  assert.equal(w7.restDays, 1);
  assert.equal(w7.total, 50);
  assert.equal(w7.avgLogged, 16.667);

  const w30 = consumptionWindowStats(s, today, 30);
  assert.equal(w30.loggedDays, 4);
  assert.equal(w30.total, 75);
});
function makeKlog({
  fileName,
  profile = "Filter Light",
  level = 2,
  green = 100,
  date = "07/01/2030 12:00:00 UTC",
  crack = 340,
  end = 440,
}) {
  return [
    fileName ? `log_file_name:${fileName}` : "",
    `profile_short_name:${profile}`,
    `roasting_level:${level}`,
    `boost_load_size:${green}`,
    `roast_date:${date}`,
    `!first_crack:${crack}`,
    `!roast_end:${end}`,
  ]
    .filter(Boolean)
    .join("\n");
}
test("multi-klog import detects journal and intra-batch duplicates, skips by default, and preserves metadata on override", () => {
  const s = fixture();
  s.roasts = [
    {
      ...s.roasts[0],
      id: 10,
      date: "2030-01-05",
      profile: "Existing",
      level: 2,
      green: 120,
      out: 102,
      notes: "Keep my tasting notes",
      duration: 450,
      crack: 350,
      curve: [],
    },
    {
      ...s.roasts[0],
      id: 11,
      date: "2030-01-06",
      profile: "Fingerprint",
      level: 3,
      green: 100,
      out: 85,
      notes: "Fingerprint match",
      duration: 460,
      crack: 360,
      curve: [],
    },
  ];

  const items = analyzeKlogBatch(
    [
      { name: "log0010.klog", content: makeKlog({ fileName: "log0010.klog", profile: "Updated", level: 2.5, green: 110, date: "05/01/2030 18:00:00 UTC", end: 445 }) },
      { name: "log0010-copy.klog", content: makeKlog({ fileName: "log0010.klog", profile: "Updated", level: 2.5, green: 110, date: "05/01/2030 18:00:00 UTC", end: 445 }) },
      { name: "renamed-fp.klog", content: makeKlog({ profile: "Fingerprint", level: 3, green: 100, date: "06/01/2030 18:00:00 UTC", crack: 360, end: 460 }) },
      { name: "log0020.klog", content: makeKlog({ fileName: "log0020.klog", profile: "NewA", level: 2, green: 100, date: "06/01/2030 15:00:00 UTC", end: 430 }) },
      { name: "log0020-dup.klog", content: makeKlog({ fileName: "log0020.klog", profile: "NewA", level: 2, green: 100, date: "06/01/2030 15:00:00 UTC", end: 430 }) },
      { name: "no-id.klog", content: makeKlog({ profile: "NoId", level: 1.5, green: 100, date: "07/01/2030 15:00:00 UTC", end: 420 }) },
      { name: "future.klog", content: makeKlog({ fileName: "log0099.klog", date: "09/01/2030 18:00:00 UTC", end: 420 }) },
      { name: "broken.klog", content: "not a valid klog" },
    ],
    s,
    today,
  );

  assert.equal(items[0].status, "duplicate");
  assert.equal(items[0].matchId, 10);
  assert.equal(items[0].matchReason, "id");
  assert.equal(items[1].status, "selection-duplicate");
  assert.equal(items[1].duplicateOf, "log0010.klog");
  assert.equal(items[2].status, "duplicate");
  assert.equal(items[2].matchId, 11);
  assert.equal(items[2].matchReason, "match");
  assert.equal(items[3].status, "new");
  assert.equal(items[3].assignedId, 20);
  assert.equal(items[4].status, "selection-duplicate");
  assert.equal(items[4].duplicateOf, "log0020.klog");
  assert.equal(items[5].status, "new");
  assert.equal(items[5].assignedId, 12); // max existing 11 + 1, skips claimed 20
  assert.equal(items[6].status, "error");
  assert.match(items[6].error, /future/i);
  assert.equal(items[7].status, "error");

  // Default: skip duplicates (empty overrideKeys)
  const skippedRun = applyKlogBatch(s, items, {
    lot: s.plan.lot,
    rest: 3,
    today,
    overrideKeys: new Set(),
  });
  assert.equal(skippedRun.added, 2);
  assert.equal(skippedRun.overridden, 0);
  assert.equal(skippedRun.skipped, 4);
  assert.equal(skippedRun.failed, 2);
  assert.equal(schema.safeParse(skippedRun.state).success, true);
  assert.equal(skippedRun.state.roasts.find((r) => r.id === 10).profile, "Existing");
  assert.equal(skippedRun.state.roasts.find((r) => r.id === 11).profile, "Fingerprint");
  assert.ok(skippedRun.state.roasts.find((r) => r.id === 20).estimated);

  // Override selected duplicate (#10) — preserves notes & weighed output when newGreen >= prev.out
  const overrideRun = applyKlogBatch(s, items, {
    lot: s.plan.lot,
    rest: 4,
    today,
    overrideKeys: new Set([items[0].key]),
  });
  assert.equal(overrideRun.added, 2);
  assert.equal(overrideRun.overridden, 1);
  assert.equal(overrideRun.skipped, 3);
  assert.equal(schema.safeParse(overrideRun.state).success, true);
  const replaced = overrideRun.state.roasts.find((r) => r.id === 10);
  assert.equal(replaced.profile, "Updated");
  assert.equal(replaced.level, 2.5);
  assert.equal(replaced.green, 110);
  assert.equal(replaced.out, 102);
  assert.equal(replaced.estimated, undefined);
  assert.equal(replaced.notes, "Keep my tasting notes");
  assert.equal(replaced.rest, s.roasts[0].rest);
  assert.equal(overrideRun.state.roasts.find((r) => r.id === 11).profile, "Fingerprint");

  // Single-file duplicate helper matches ID first
  assert.equal(
    findDuplicateRoast(s, parseKlog(makeKlog({ fileName: "log0010.klog" }))).roast.id,
    10,
  );
  // Override with green smaller than previous weighed out re-estimates safely
  const smallerItems = analyzeKlogBatch(
    [{ name: "log0010.klog", content: makeKlog({ fileName: "log0010.klog", green: 90, date: "05/01/2030 18:00:00 UTC" }) }],
    s,
    today,
  );
  const smallerRes = applyKlogBatch(s, smallerItems, {
    lot: s.plan.lot,
    rest: 3,
    today,
    overrideKeys: new Set([smallerItems[0].key]),
  });
  assert.equal(schema.safeParse(smallerRes.state).success, true);
  const reest = smallerRes.state.roasts.find((r) => r.id === 10);
  assert.equal(reest.estimated, true);
  assert.ok(reest.out <= reest.green);
});
