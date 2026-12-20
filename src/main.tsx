import { useState, useEffect, useMemo } from "react";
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
} from "lucide-react";
import {
  LIMITS,
  add,
  daily,
  fmt,
  initial,
  localDay,
  loss,
  num,
  readyOn,
  roastOrder,
  schema,
  simulate,
  stock,
  sum,
  updatePlan,
  weight,
  weightParts,
  type Plan,
  type Simulation,
  type State,
} from "./model";
import { sampleJournal } from "./sample";
import Branch from "./Branch";
import { Forecast } from "./Charts";
import Forms, { PlanFields, type Panel } from "./Forms";
import "./style.css";

const demo = new URLSearchParams(location.search).get("demo") === "1";
const exitDemoUrl = (() => {
  const url = new URL(location.href);
  url.searchParams.delete("demo");
  return url.pathname + url.search;
})();
const key = "roastbook-v1";
const pages = ["Overview", "Planner", "Roast log", "Green beans"];
const routes = ["overview", "planner", "roast-log", "green-beans"];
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
                <td>
                  {weight(r.green, s.unit)} → {weight(r.out, s.unit)}
                </td>
                <td>{loss(r).toFixed(2)}%</td>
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
  today,
  open,
}: {
  s: State;
  today: string;
  open: (p: Panel) => void;
}) {
  const defaultPlan = useMemo(() => initial(today).plan, [today]);
  const planDone = JSON.stringify(s.plan) !== JSON.stringify(defaultPlan);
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
            <button onClick={() => open({ kind: "plan" })}>
              <span>
                <Coffee />
                Daily use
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
      {showGuide && <GettingStarted s={s} today={today} open={open} />}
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
}: View & { save: (data: State, msg: string) => void }) {
  const [draft, setDraft] = useState<Plan>(s.plan);
  const valid =
    Number.isFinite(
      sum(draft.days) +
        draft.green +
        draft.loss +
        draft.rest +
        daily(draft) +
        draft.lead,
    ) &&
    draft.green > 0 &&
    draft.green <= LIMITS.maxBatchGreen &&
    Number.isInteger(draft.rest) &&
    draft.rest >= 0 &&
    draft.rest <= LIMITS.maxRestDays &&
    draft.loss >= 0 &&
    draft.loss <= LIMITS.maxLossPct &&
    Number.isInteger(draft.lead) &&
    draft.lead >= 0 &&
    draft.lead <= LIMITS.maxLeadDays &&
    draft.brews.length > 0 &&
    draft.brews.length <= LIMITS.maxBrews &&
    draft.brews.every(
      (n) => Number.isFinite(n) && n >= 0 && n <= LIMITS.maxBrewGrams,
    ) &&
    draft.days.every(
      (n) => Number.isInteger(n) && n >= 0 && n <= LIMITS.maxBatchesPerDay,
    );
  const sim = useMemo(
    () => simulate(updatePlan(s, valid ? draft : s.plan, today), today, 60),
    [draft, s, today, valid],
  );
  const dirty = JSON.stringify(draft) !== JSON.stringify(s.plan);
  const [limit, setLimit] = useState(14);
  const [customDay, setDay] = useState(today);
  const [customCount, setCount] = useState(0);
  function override(date: string, count?: number) {
    const overrides = { ...draft.overrides };
    if (count === undefined) delete overrides[date];
    else overrides[date] = count;
    setDraft({ ...draft, overrides });
  }
  return (
    <>
      <div className="pagehead heading">
        <h1>Planner</h1>
        <button className="outline" onClick={() => open({ kind: "use" })}>
          <Coffee />
          Log consumption
        </button>
      </div>
      <div className="plan-grid">
        <form
          className="box"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) save(updatePlan(s, draft, today), "Plan saved");
          }}
        >
          <div className="heading">
            <h2>Weekly plan</h2>
            <SlidersHorizontal size={19} />
          </div>
          <PlanFields p={draft} set={setDraft} s={s} />
          <details
            className="exceptions"
            open={
              Object.keys(draft.overrides).some((d) => d >= today) || undefined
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
                  max={add(today, 365)}
                  onChange={(e) => setDay(e.target.value)}
                />
              </label>
              <label>
                Batches
                <input
                  type="number"
                  min="0"
                  max={LIMITS.maxBatchesPerDay}
                  value={Number.isNaN(customCount) ? "" : customCount}
                  onChange={(e) => setCount(e.target.valueAsNumber)}
                />
              </label>
            </div>
            <button
              type="button"
              className="outline"
              disabled={
                !customDay ||
                customDay < today ||
                customDay > add(today, 365) ||
                !Number.isInteger(customCount) ||
                customCount < 0 ||
                customCount > LIMITS.maxBatchesPerDay
              }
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
              Reset
            </button>
            <button className="primary" disabled={!dirty || !valid}>
              Save plan
            </button>
          </footer>
        </form>
        <div>
          <Forecast sim={sim} unit={s.unit} />
          <div className="heading daily">
            <h2>Daily balance</h2>
            <span className="mono">{dirty ? "Preview" : "Saved plan"}</span>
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
            onClick={() => setLimit(limit === 14 ? 60 : 14)}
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
  const [page, setPage] = useState(pageNumber);
  const [panel, open] = useState<Panel | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(
    loadError
      ? "Unable to read saved data. Showing initial values. Restore a backup before editing."
      : "",
  );
  const sim = useMemo(() => simulate(s, today, 365), [s, today]);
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
        set(load());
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
    if (notice) {
      const t = setTimeout(() => setNotice(""), 2800);
      return () => clearTimeout(t);
    }
  }, [notice]);
  function save(next: State, msg: string) {
    try {
      if (loadError && msg !== "Backup restored") throw Error();
      const data = schema.parse(next);
      if (!demo) localStorage.setItem(key, JSON.stringify(data));
      loadError = false;
      set(data);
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
          <nav>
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
        ) : routes[page] === "planner" ? (
          <Planner {...props} save={save} key={JSON.stringify(s.plan)} />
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
          key={panel.kind}
          panel={panel}
          {...props}
          save={save}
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
