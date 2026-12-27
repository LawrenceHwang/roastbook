import {
  useState,
  useEffect,
  useMemo,
  useRef,
  type Dispatch,
  type SetStateAction,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Plus,
  Settings2,
  ArrowRight,
  ChevronRight,
  CalendarDays,
  Bean,
  Coffee,
  Clock3,
  Pencil,
  PackageOpen,
  SlidersHorizontal,
  Check,
  Search,
  Archive,
  ArrowUpRight,
  CalendarClock,
  Heart,
  RotateCcw,
} from "lucide-react";
import {
  LIMITS,
  PLANNER_DEFAULTS,
  add,
  daily,
  defaultPlan,
  defaultPlannerState,
  fmt,
  initial,
  isValidPlan,
  loadPlannerState,
  localDay,
  loss,
  num,
  plansEqual,
  readyOn,
  roastOrder,
  schema,
  serializePlannerState,
  seriesEqual,
  simulate,
  stock,
  sum,
  updatePlan,
  validatePlan,
  weight,
  weightParts,
  type Plan,
  type PlannerState,
  type Simulation,
  type State,
} from "./model";
import { sampleJournal } from "./sample";
import Branch from "./Branch";
import { Forecast } from "./Charts";
import Consumption from "./Consumption";
import Forms, { PlanFields, type Panel } from "./Forms";
import History from "./History";
import "./style.css";

const demo = new URLSearchParams(location.search).get("demo") === "1";
const exitDemoUrl = (() => {
  const url = new URL(location.href);
  url.searchParams.delete("demo");
  return url.pathname + url.search;
})();
const key = "roastbook-v1";
const plannerKey = "roastbook-planner-v1";
const pages = [
  "Overview",
  "Consumption",
  "Roast log",
  "History",
  "Planner",
  "Green beans",
];
const routes = [
  "overview",
  "consumption",
  "roast-log",
  "history",
  "planner",
  "green-beans",
];
const pageNumber = () => Math.max(0, routes.indexOf(location.hash.slice(1)));
let loadError = false;
function load() {
  if (demo) return sampleJournal(localDay());
  try {
    const saved = localStorage.getItem(key);
    return saved ? schema.parse(JSON.parse(saved)) : initial();
  } catch {
    loadError = true;
    return initial();
  }
}
function loadPlanner(s: State, today: string): PlannerState {
  if (demo) return loadPlannerState(s, today);
  try {
    return loadPlannerState(s, today, localStorage.getItem(plannerKey));
  } catch {
    return loadPlannerState(s, today);
  }
}
type View = {
  s: State;
  sim: Simulation;
  today: string;
  open: (p: Panel) => void;
};
function Schedule({ sim, s }: { sim: Simulation; s: State }) {
  return (
    <section className="schedule">
      <div className="heading">
        <h2>Upcoming roasts</h2>
        <CalendarDays size={20} />
      </div>
      {sim.upcoming.slice(0, 3).map((d, i) => (
        <a href="#planner" key={d.date} className="schedule-item">
          <div className={"stamp " + (!i ? "next" : "")}>
            <span>{fmt(d.date, { month: "short" })}</span>
            {+d.date.slice(-2)}
          </div>
          <div>
            <strong>{fmt(d.date, { weekday: "long" })}</strong>
            <small>
              {d.planned} batch{d.planned === 1 ? "" : "es"} ·{" "}
              {weight(d.planned * s.plan.green, s.unit)} green
            </small>
            {d.planned > d.possible && (
              <small className="danger">Restock needed</small>
            )}
          </div>
          <ChevronRight size={17} />
        </a>
      ))}
      {!sim.upcoming.length && (
        <p>No roasts planned. Set your weekly batches in the planner.</p>
      )}
      <a className="link" href="#planner">
        Open planner <ArrowRight />
      </a>
    </section>
  );
}
function Ledger({
  s,
  today,
  sim,
  open,
  brief = false,
}: View & { brief?: boolean }) {
  const [filter, setFilter] = useState("All"),
    [query, setQuery] = useState("");
  const rows = s.roasts
    .toSorted((a, b) => roastOrder(b, a))
    .map((r) => {
      const lot = s.lots.find((l) => l.id === r.lot)!;
      const status = !sim.left.get(r.id)
        ? "Finished"
        : readyOn(r) > today
          ? "Resting"
          : "Ready";
      return { r, lot, status };
    })
    .filter(
      ({ r, lot, status }) =>
        (filter === "All" || filter === status) &&
        [lot.name, lot.process, r.profile, "#" + r.id, r.notes]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
    );
  return (
    <section className="ledger">
      {brief ? (
        <div className="heading">
          <h2>Recent roasts</h2>
          <a href="#roast-log" className="link">
            View full log <ArrowRight />
          </a>
        </div>
      ) : (
        <div className="heading filters">
          <div className="row">
            {["All", "Resting", "Ready", "Finished"].map((k) => (
              <button
                key={k}
                aria-pressed={filter === k}
                onClick={() => setFilter(k)}
              >
                {k}
              </button>
            ))}
          </div>
          <label className="search">
            <Search size={16} />
            <input
              type="search"
              aria-label="Search roasts"
              placeholder="Search roasts"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {[
                "Batch",
                "Coffee",
                "Roasted",
                "Profile",
                "Green → Out",
                "Loss",
                "Ready on",
                "Status",
                "",
              ].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, brief ? 4 : undefined).map(({ r, lot, status }) => (
              <tr
                key={r.id}
                onClick={() => open({ kind: "details", roast: r })}
              >
                <td>
                  <button className="batch" aria-label={"View batch " + r.id}>
                    #{r.id}
                  </button>
                </td>
                <td>
                  <strong>{lot.name}</strong>
                  <small>{lot.process}</small>
                </td>
                <td>{fmt(r.date)}</td>
                <td>
                  {r.profile} · {r.level}
                </td>
                <td title={r.estimated ? "Estimated roasted weight" : undefined}>
                  {weight(r.green, s.unit)} → {r.estimated ? "~" : ""}
                  {weight(r.out, s.unit)}
                </td>
                <td title={r.estimated ? "Estimated weight loss" : undefined}>
                  {r.estimated ? "~" : ""}
                  {loss(r).toFixed(2)}%
                </td>
                <td>{fmt(readyOn(r))}</td>
                <td>
                  <span className={"status " + status}>{status}</span>
                </td>
                <td>
                  <ChevronRight size={17} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && (
        <p>
          {s.roasts.length
            ? "No matching roasts."
            : "Log your first roast or import a Kaffelogic file to begin."}
        </p>
      )}
    </section>
  );
}
function GettingStarted({
  s,
  open,
}: {
  s: State;
  open: (p: Panel) => void;
}) {
  const planDone = !plansEqual(s.plan, defaultPlan(s.lots[0].id));
  const beansDone =
    s.lots.some((l) => l.opening !== null) || s.deliveries.length > 0;
  const steps = [
    {
      title: "Set your weekly plan",
      desc: "Adjust your daily brews and roasting days.",
      done: planDone,
      href: "#planner",
      action: "Open planner",
    },
    {
      title: "Add your green beans",
      desc: "Name your first lot and set stock on hand.",
      done: beansDone,
      onClick: () => open({ kind: "beans", lot: s.lots[0] }),
      action: "Set stock",
    },
    {
      title: "Log your first roast",
      desc: "Record a batch or import a .klog file.",
      done: false,
      onClick: () => open({ kind: "roast" }),
      action: "Log roast",
    },
  ];
  const nextIndex = steps.findIndex((step) => !step.done);
  return (
    <section className="guide" aria-label="Getting started">
      <div className="heading">
        <div>
          <h2>Get started</h2>
          <p>Three quick steps to bring your roast forecast to life.</p>
        </div>
        <a className="link" href="?demo=1">
          Explore sample journal <ArrowRight />
        </a>
      </div>
      <ol className="guide-steps">
        {steps.map((step, i) => {
          const current = i === nextIndex;
          return (
            <li
              key={step.title}
              className={
                "guide-step" +
                (step.done ? " done" : current ? " next" : "")
              }
            >
              <span className="step-badge" aria-hidden="true">
                {step.done ? <Check /> : i + 1}
              </span>
              <div className="step-body">
                <strong>{step.title}</strong>
                <small>{step.desc}</small>
                {step.href ? (
                  <a className="link" href={step.href}>
                    {step.action} <ArrowRight />
                  </a>
                ) : (
                  <button
                    type="button"
                    className="link"
                    onClick={step.onClick}
                  >
                    {step.action} <ArrowRight />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
function Overview(props: View & { showGuide?: boolean }) {
  const { s, sim, today, open, showGuide } = props;
  const use = daily(s.plan),
    green = sum(s.lots.map((l) => stock(s, l) ?? 0));
  const roasted = weightParts(sim.total, s.unit);
  const dailyParts = weightParts(use, s.unit);
  const stockParts = weightParts(green, s.unit, true);
  return (
    <>
      <section className="hero">
        <div>
          <div className="eyebrow">
            <span />
            {fmt(today, {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </div>
          <h1>Coffee overview</h1>
          <div className="metrics">
            <a href="#roast-log">
              <span>
                <Bean />
                Roasted
              </span>
              <b>
                {roasted.value} <em>{roasted.unit}</em>
              </b>
            </a>
            <a href="#planner" title="Total supply including resting batches">
              <span>
                <Clock3 />
                Supply
              </span>
              <b>
                {use ? num(sim.total / use) : "∞"} <em>days</em>
              </b>
            </a>
            <button
              onClick={() => open({ kind: "plan" })}
              title={
                s.plan.consumptionMode === "weekly"
                  ? "Average daily consumption across the week"
                  : undefined
              }
            >
              <span>
                <Coffee />
                {s.plan.consumptionMode === "weekly"
                  ? "Daily avg"
                  : "Daily use"}
              </span>
              <b>
                {dailyParts.value} <em>{dailyParts.unit}</em>
              </b>
            </button>
            <button
              onClick={() =>
                s.lots.length === 1
                  ? open({ kind: "beans", lot: s.lots[0] })
                  : (location.hash = "green-beans")
              }
            >
              <span>
                <PackageOpen />
                Green stock
              </span>
              <b>
                {s.lots.every((l) => l.opening === null) ? (
                  <em>Set stock</em>
                ) : (
                  <>
                    {stockParts.value} <em>{stockParts.unit}</em>
                  </>
                )}
              </b>
            </button>
          </div>
        </div>
        <Branch />
      </section>
      {showGuide && <GettingStarted s={s} open={open} />}
      <div className="split">
        <Forecast sim={sim} unit={s.unit} edit={() => open({ kind: "plan" })} />
        <Schedule s={s} sim={sim} />
      </div>
      <Ledger {...props} brief />
    </>
  );
}
function Beans({ s, sim, today, open }: View) {
  const shortage = sim.shortage;
  const buy = shortage ? add(shortage.date, -s.plan.lead) : null;
  return (
    <>
      <div className="pagehead heading">
        <h1>Green beans</h1>
        <div className="row">
          <button className="outline" onClick={() => open({ kind: "beans" })}>
            <Plus /> Add lot
          </button>
          <button
            className="primary"
            onClick={() => open({ kind: "delivery" })}
          >
            <PackageOpen /> Restock
          </button>
        </div>
      </div>
      <section className="message">
        <CalendarClock />
        <div>
          <strong>
            {buy
              ? (buy <= today ? "Order now" : "Order by " + fmt(buy)) +
                " · " +
                sim.lot.name
              : "No restock due in the next 365 days"}
          </strong>
          <p>
            {shortage
              ? "The first uncovered roast is " +
                fmt(shortage.date, { dateStyle: "medium" }) +
                ". Allow " +
                s.plan.lead +
                " days for delivery."
              : "Based on the next 365 days."}{" "}
            The current plan uses{" "}
            {weight(sum(s.plan.days) * s.plan.green, s.unit)} of{" "}
            {sim.lot.name} each week.
          </p>
        </div>
        <a href="#planner" className="link">
          Edit plan <ArrowRight />
        </a>
      </section>
      <div className="heading">
        <h2>On hand</h2>
        <span>
          {weight(sum(s.lots.map((l) => stock(s, l) ?? 0)), s.unit)} total
        </span>
      </div>
      {s.lots.map((l) => {
        const on = stock(s, l);
        return (
          <div key={l.id} className="stock-row">
            <div>
              <h3>{l.name}</h3>
              <small>
                {l.process}
                {l.id === s.plan.lot ? " · In plan" : ""}
              </small>
            </div>
            <div className="mono">
              {on === null ? "Unset" : weight(on, s.unit)}
              <small>
                {on !== null &&
                  (on < 0
                    ? "Check inventory"
                    : Math.floor(on / s.plan.green) +
                      " × " +
                      weight(s.plan.green, s.unit) +
                      " batches")}
              </small>
            </div>
            <div className="row">
              <button
                className="link"
                onClick={() => open({ kind: "beans", lot: l })}
              >
                <Pencil />
                Edit
              </button>
              <button
                className="outline"
                onClick={() => open({ kind: "delivery", lot: l })}
              >
                <Plus />
                Restock
              </button>
            </div>
          </div>
        );
      })}
      <section className="history">
        <h2>Restock history</h2>
        {!s.deliveries.length && (
          <p>
            Opening balances are included above. New purchases will appear here.
          </p>
        )}
        {s.deliveries
          .toSorted((a, b) => b.date.localeCompare(a.date))
          .map((entry) => (
            <button
              className="history-row"
              key={entry.id}
              onClick={() => open({ kind: "delivery", entry })}
            >
              <span>{fmt(entry.date, { dateStyle: "medium" })}</span>
              <strong>{s.lots.find((l) => l.id === entry.lot)?.name}</strong>
              <span>+{weight(entry.amount, s.unit)}</span>
              <ChevronRight />
            </button>
          ))}
      </section>
    </>
  );
}
function Planner({
  s,
  today,
  open,
  save,
  planner,
  setPlanner,
  lastValidPlan,
  resetPlanner,
}: View & {
  save: (data: State, msg: string) => void;
  planner: PlannerState;
  setPlanner: Dispatch<SetStateAction<PlannerState>>;
  lastValidPlan: Plan;
  resetPlanner: () => void;
}) {
  const draft = s.lots.some((l) => l.id === planner.draft.lot)
    ? planner.draft
    : { ...planner.draft, lot: s.plan.lot };
  const setDraft = (next: Plan) =>
    setPlanner((prev) => ({ ...prev, draft: next }));
  const validation = useMemo(
    () => validatePlan(draft, s.unit),
    [draft, s.unit],
  );
  const valid = validation.valid;
  const fallbackPlan = s.lots.some((l) => l.id === lastValidPlan.lot)
    ? lastValidPlan
    : { ...lastValidPlan, lot: s.plan.lot };
  const previewPlan = valid ? draft : fallbackPlan;
  const sim = useMemo(
    () => simulate(updatePlan(s, previewPlan, today), today, 60),
    [previewPlan, s, today],
  );
  const dirty = !plansEqual(draft, s.plan);
  const defaults = defaultPlan(s.lots[0].id);
  const isDefault =
    plansEqual(draft, defaults) &&
    planner.range === PLANNER_DEFAULTS.range &&
    planner.limit === PLANNER_DEFAULTS.limit &&
    planner.customDay === today &&
    planner.customCount === PLANNER_DEFAULTS.customCount &&
    seriesEqual(planner.series, PLANNER_DEFAULTS.series);
  const { range, limit, customDay, customCount, series } = planner;
  const maxOverrideDay = add(today, 365);
  const badCustomDay =
    !customDay || customDay < today || customDay > maxOverrideDay;
  const badCustomCount =
    !Number.isInteger(customCount) ||
    customCount < 0 ||
    customCount > LIMITS.maxBatchesPerDay;
  function override(date: string, count?: number) {
    setPlanner((prev) => {
      const overrides = { ...prev.draft.overrides };
      if (count === undefined) delete overrides[date];
      else overrides[date] = count;
      return { ...prev, draft: { ...prev.draft, overrides } };
    });
  }
  return (
    <>
      <div className="pagehead heading">
        <h1>Planner</h1>
        <div className="row">
          <button
            type="button"
            className="outline"
            onClick={resetPlanner}
            disabled={isDefault}
          >
            <RotateCcw />
            Reset to default
          </button>
          <button className="outline" onClick={() => open({ kind: "use" })}>
            <Coffee />
            Log consumption
          </button>
        </div>
      </div>
      <div className="plan-grid">
        <form
          className="box"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) save(updatePlan(s, draft, today), "Plan saved");
          }}
        >
          <div className="heading">
            <h2>Weekly plan</h2>
            <SlidersHorizontal size={19} />
          </div>
          <PlanFields p={draft} set={setDraft} s={s} validation={validation} />
          <details
            className="exceptions"
            open={
              Object.keys(draft.overrides).some((d) => d >= today) ||
              customDay !== today ||
              customCount !== PLANNER_DEFAULTS.customCount ||
              undefined
            }
          >
            <summary>One-off changes</summary>
            <p className="hint">
              Override a day’s batch count. Set it to zero to skip that date.
            </p>
            <div className="row">
              <label>
                Date
                <input
                  type="date"
                  value={customDay}
                  min={today}
                  max={maxOverrideDay}
                  aria-invalid={badCustomDay || undefined}
                  onChange={(e) =>
                    setPlanner((prev) => ({
                      ...prev,
                      customDay: e.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Batches
                <input
                  type="number"
                  min={0}
                  max={LIMITS.maxBatchesPerDay}
                  step={1}
                  aria-invalid={badCustomCount || undefined}
                  value={Number.isNaN(customCount) ? "" : customCount}
                  onChange={(e) =>
                    setPlanner((prev) => ({
                      ...prev,
                      customCount: e.target.valueAsNumber,
                    }))
                  }
                />
              </label>
            </div>
            {(badCustomDay || badCustomCount) && (
              <div className="field-errors compact" role="alert">
                {badCustomDay && (
                  <p>Choose a date from today up to 365 days ahead.</p>
                )}
                {badCustomCount && (
                  <p>
                    Batches must be a whole number from 0 to{" "}
                    {LIMITS.maxBatchesPerDay}.
                  </p>
                )}
              </div>
            )}
            <button
              type="button"
              className="outline"
              disabled={badCustomDay || badCustomCount}
              onClick={() => override(customDay, customCount)}
            >
              Apply to preview
            </button>
            {Object.entries(draft.overrides)
              .filter(([d]) => d >= today)
              .sort()
              .map(([d, n]) => (
                <div className="heading" key={d}>
                  <span>
                    {fmt(d, { dateStyle: "medium" })} · {n} planned
                  </span>
                  <button
                    type="button"
                    className="link"
                    onClick={() => override(d)}
                  >
                    Remove
                  </button>
                </div>
              ))}
          </details>
          <footer>
            <button
              type="button"
              className="link"
              onClick={() => setDraft(s.plan)}
              disabled={!dirty}
            >
              Revert
            </button>
            <button className="primary" disabled={!dirty || !valid}>
              Save plan
            </button>
          </footer>
        </form>
        <div>
          <Forecast
            sim={sim}
            unit={s.unit}
            notice={
              valid ? undefined : "Preview paused — fix highlighted fields"
            }
            range={range}
            onRangeChange={(next) =>
              setPlanner((prev) => ({ ...prev, range: next }))
            }
            series={series}
            onSeriesChange={(next) =>
              setPlanner((prev) => ({ ...prev, series: next }))
            }
          />
          <div className="heading daily">
            <h2>Daily balance</h2>
            <span className={"mono" + (!valid ? " danger" : "")}>
              {!valid ? "Preview paused" : dirty ? "Preview" : "Saved plan"}
            </span>
          </div>
          <p className="hint">
            Day-end forecast, oldest ready batches first. Use Log consumption to
            replace an estimate.
          </p>
          <div className="table-wrap">
            <table className="balance">
              <thead>
                <tr>
                  {[
                    "Day",
                    "Roast",
                    "Ready",
                    "Resting",
                    "Used",
                    "Short",
                    "Green",
                  ].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sim.days.slice(0, limit).map((d) => (
                  <tr key={d.date}>
                    <td>
                      {d.date === today ? (
                        <button
                          className="link"
                          onClick={() => open({ kind: "use" })}
                        >
                          Today <Pencil />
                        </button>
                      ) : previewPlan.consumptionMode === "weekly" ? (
                        fmt(d.date, {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                        })
                      ) : (
                        fmt(d.date)
                      )}
                    </td>
                    <td>
                      {d.planned
                        ? d.planned === d.possible
                          ? d.planned + "×"
                          : d.possible + "/" + d.planned
                        : "—"}
                    </td>
                    <td>{weight(d.ready, s.unit)}</td>
                    <td>{weight(d.resting, s.unit)}</td>
                    <td>{weight(d.consumed, s.unit)}</td>
                    <td className="danger">
                      {d.short ? weight(d.short, s.unit) : "—"}
                    </td>
                    <td>{d.green === null ? "—" : weight(d.green, s.unit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            className="link more"
            onClick={() =>
              setPlanner((prev) => ({
                ...prev,
                limit: prev.limit === 14 ? 60 : 14,
              }))
            }
          >
            {limit === 14 ? "Show 60 days" : "Show 14 days"} <ArrowRight />
          </button>
        </div>
      </div>
    </>
  );
}
function App() {
  const [s, set] = useState(load);
  const [today, setToday] = useState(() => localDay());
  const [planner, setPlanner] = useState<PlannerState>(() =>
    loadPlanner(s, today),
  );
  const [lastValidPlan, setLastValidPlan] = useState<Plan>(() =>
    isValidPlan(planner.draft) ? planner.draft : s.plan,
  );
  const [page, setPage] = useState(pageNumber);
  const [panel, open] = useState<Panel | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(
    loadError
      ? "Unable to read saved data. Showing initial values. Restore a backup before editing."
      : "",
  );
  const sim = useMemo(() => simulate(s, today, 365), [s, today]);
  useEffect(() => {
    if (isValidPlan(planner.draft)) {
      const lotOk = s.lots.some((l) => l.id === planner.draft.lot);
      setLastValidPlan(
        lotOk ? planner.draft : { ...planner.draft, lot: s.plan.lot },
      );
    }
  }, [planner.draft, s.lots, s.plan.lot]);
  useEffect(() => {
    function navigate() {
      setPage(pageNumber());
      open(null);
      window.scrollTo(0, 0);
    }
    const refresh = () => setToday(localDay());
    const timer = setInterval(refresh, 30000);
    const sync = (e: StorageEvent) => {
      if (e.key === key) {
        const next = load();
        set(next);
        setPlanner((prev) => ({ ...prev, draft: next.plan }));
        setLastValidPlan(next.plan);
        open(null);
      }
    };
    addEventListener("hashchange", navigate);
    if (!demo) addEventListener("storage", sync);
    return () => {
      removeEventListener("hashchange", navigate);
      removeEventListener("storage", sync);
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    setPlanner((prev) =>
      prev.customDay && prev.customDay < today
        ? { ...prev, customDay: today }
        : prev,
    );
  }, [today]);
  useEffect(() => {
    if (demo || loadError) return;
    try {
      const serialized = serializePlannerState(planner, s.plan, today);
      if (serialized === null) localStorage.removeItem(plannerKey);
      else if (serialized !== undefined)
        localStorage.setItem(plannerKey, serialized);
    } catch {
      // Ignore storage errors for planner settings persistence.
    }
  }, [planner, s.plan, today]);
  useEffect(() => {
    const active = navRef.current?.querySelector<HTMLAnchorElement>(
      'a[aria-current="page"]',
    );
    active?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [page]);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => setNotice(""), 2800);
      return () => clearTimeout(t);
    }
  }, [notice]);
  function resetPlanner() {
    const next = defaultPlannerState(s, today);
    setPlanner(next);
    setNotice(
      plansEqual(next.draft, s.plan)
        ? "Planner reset to default"
        : "Default settings loaded — save plan to apply",
    );
  }
  function save(next: State, msg: string) {
    try {
      if (loadError && msg !== "Backup restored") throw Error();
      const data = schema.parse(next);
      if (!demo) localStorage.setItem(key, JSON.stringify(data));
      loadError = false;
      set(data);
      setPlanner((prev) => {
        if (msg === "Backup restored" || !plansEqual(data.plan, s.plan)) {
          return { ...prev, draft: data.plan };
        }
        if (!data.lots.some((l) => l.id === prev.draft.lot)) {
          return { ...prev, draft: { ...prev.draft, lot: data.plan.lot } };
        }
        return prev;
      });
      setError("");
      open(null);
      setNotice(demo ? "Sample updated for this session" : msg);
    } catch {
      const message =
        "Could not save. Check browser storage and the entered values.";
      if (panel) throw Error(message);
      setError(message);
    }
  }
  const props = { s, today, sim, open };
  return (
    <>
      <header>
        <div className="container mast">
          <a className="brand" href="#overview">
            <img
              src={`${import.meta.env.BASE_URL}bean.svg`}
              width="36"
              height="36"
              alt=""
            />
            Roastbook
          </a>
          <nav ref={navRef}>
            {pages.map((label, i) => (
              <a
                href={"#" + routes[i]}
                key={i}
                aria-current={page === i ? "page" : undefined}
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="actions">
            <div className="unit-toggle" role="group" aria-label="Weight units">
              {(
                [
                  ["metric", "g", "Metric (g / kg)"],
                  ["imperial", "oz", "Imperial (oz / lb)"],
                ] as const
              ).map(([u, label, tip]) => (
                <button
                  key={u}
                  type="button"
                  title={tip}
                  aria-pressed={s.unit === u}
                  onClick={() =>
                    s.unit !== u &&
                    save(
                      { ...s, unit: u },
                      u === "metric"
                        ? "Switched to metric (g / kg)"
                        : "Switched to imperial (oz / lb)",
                    )
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              className="icon"
              title="Settings and backup"
              aria-label="Settings and backup"
              onClick={() => open({ kind: "settings" })}
            >
              <Settings2 />
            </button>
            <button className="primary" onClick={() => open({ kind: "roast" })}>
              <Plus /> Log roast
            </button>
          </div>
        </div>
      </header>
      <main className="container">
        {demo && (
          <div className="demo-banner" role="status">
            <span>
              Sample journal · Fictional data · Changes reset on reload
            </span>
            <a className="link" href={exitDemoUrl}>
              Exit sample <ArrowRight />
            </a>
          </div>
        )}
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
        {routes[page] === "overview" ? (
          <Overview {...props} showGuide={!demo && !s.roasts.length && !error} />
        ) : routes[page] === "roast-log" ? (
          <>
            <div className="pagehead heading">
              <h1>Roast log</h1>
              <button className="outline" onClick={() => open({ kind: "use" })}>
                <Coffee /> Log consumption
              </button>
            </div>
            <Ledger {...props} />
          </>
        ) : routes[page] === "planner" ? (
          <Planner
            {...props}
            save={save}
            planner={planner}
            setPlanner={setPlanner}
            lastValidPlan={lastValidPlan}
            resetPlanner={resetPlanner}
          />
        ) : routes[page] === "consumption" ? (
          <Consumption s={s} today={today} open={open} save={save} />
        ) : routes[page] === "history" ? (
          <History s={s} sim={sim} today={today} open={open} save={save} />
        ) : (
          <Beans {...props} />
        )}
        <div className="bottom">
          <span className="colophon">
            <span>Roastbook · Home roasting journal</span>
            <span className="sep" aria-hidden="true">
              ·
            </span>
            <span className="credit">
              Built with <Heart className="heart" aria-label="love" /> in
              Vancouver
            </span>
          </span>
          <button className="link" onClick={() => open({ kind: "settings" })}>
            <Archive /> Data & backup <ArrowUpRight />
          </button>
        </div>
      </main>
      {panel && (
        <Forms
          demo={demo}
          key={
            panel.kind +
            ("date" in panel && panel.date ? "-" + panel.date : "") +
            ("roast" in panel && panel.roast ? "-r" + panel.roast.id : "") +
            ("lot" in panel && panel.lot ? "-l" + panel.lot.id : "") +
            ("entry" in panel && panel.entry ? "-e" + panel.entry.id : "")
          }
          panel={panel}
          {...props}
          save={save}
          notify={setNotice}
        />
      )}
      {notice && (
        <div className="toast" role="status">
          <Check />
          {notice}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
