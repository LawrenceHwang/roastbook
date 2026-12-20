import test from "node:test";
import assert from "node:assert/strict";
import {
  GRAMS_PER_LB,
  GRAMS_PER_OZ,
  LIMITS,
  fromGrams,
  initial,
  stock,
  simulate,
  toGrams,
  updatePlan,
  schema,
  add,
  daily,
  output,
  localDay,
  weight,
  weightParts,
} from "../src/model.ts";
import { parseKlog } from "../src/klog.ts";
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
