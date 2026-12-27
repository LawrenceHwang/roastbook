import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  Coffee,
  History as HistoryIcon,
  Pencil,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import {
  GRAMS_PER_LB,
  GRAMS_PER_OZ,
  LIMITS,
  consumptionWindowStats,
  daily,
  dailyFor,
  fmt,
  num,
  recentConsumptionDays,
  round,
  weeklyNeed,
  weight,
  weightParts,
  type State,
  type Unit,
} from "./model";
import { WeightBox, type Panel } from "./Forms";

type ConsumptionRange = 14 | 30;
type EntryFilter = "all" | "brew" | "rest";

function formatDelta(actual: number, estimate: number, unit: Unit): string {
  const diff = round(actual - estimate);
  if (Math.abs(diff) < 0.05) return "On plan";
  const sign = diff > 0 ? "+" : "−";
  return `${sign}${weight(Math.abs(diff), unit)}`;
}

function ConsumptionChart({
  s,
  today,
  range,
  onRangeChange,
  selectedDate,
  onSelectDate,
}: {
  s: State;
  today: string;
  range: ConsumptionRange;
  onRangeChange: (next: ConsumptionRange) => void;
  selectedDate: string;
  onSelectDate: (date: string) => void;
}) {
  const [focus, setFocus] = useState<number | null>(null);
  const days = useMemo(
    () => recentConsumptionDays(s, today, range),
    [s, today, range],
  );
  const peak = Math.max(
    10,
    daily(s.plan),
    ...days.map((d) => Math.max(d.value, d.estimate)),
  );
  let step: number;
  if (s.unit === "imperial") {
    const peakOz = Math.max(1, peak / GRAMS_PER_OZ);
    if (peakOz <= 4) step = Math.ceil(peakOz) * GRAMS_PER_OZ * 0.25;
    else if (peakOz <= 16) step = Math.ceil(peakOz / 4) * GRAMS_PER_OZ;
    else {
      const stepLb = Math.ceil(peak / GRAMS_PER_LB / 4);
      step = Math.max(0.5, stepLb) * GRAMS_PER_LB;
    }
  } else {
    step =
      peak <= 40
        ? Math.max(5, Math.ceil(peak / 20) * 5)
        : peak <= 120
          ? Math.ceil(peak / 40) * 10
          : peak <= 400
            ? Math.ceil(peak / 100) * 25
            : Math.ceil(peak / 400) * 100;
  }
  const max = 4 * step;
  const maxLabelLen = Math.max(
    ...[0, 1, 2, 3, 4].map((i) => weight(i * step, s.unit).length),
  );
  const plotMarginLeft =
    maxLabelLen <= 5 && s.unit === "metric"
      ? 39
      : Math.max(56, maxLabelLen * 7 + 12);
  const tickStep = Math.ceil(range / 7);
  const info = focus !== null && focus < days.length ? days[focus] : null;
  const target = daily(s.plan);
  const targetPct = Math.min(100, (target / max) * 100);
  const tooltipStyle =
    focus !== null
      ? focus < range / 2
        ? {
            left: `min(calc(${((focus + 1) / range) * 100}% + 10px), max(0px, calc(100% - 178px)))`,
          }
        : {
            right: `min(calc(${((range - focus) / range) * 100}% + 10px), max(0px, calc(100% - 178px)))`,
          }
      : undefined;

  return (
    <section className="forecast consumption-chart">
      <div className="heading">
        <h2>Daily consumption</h2>
        <label className="range">
          <select
            aria-label="Consumption chart period"
            value={range}
            onChange={(e) => {
              onRangeChange(+e.target.value as ConsumptionRange);
              setFocus(null);
            }}
          >
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
          </select>
          <ChevronDown size={15} />
        </label>
      </div>
      <div className="legend" aria-label="Chart legend">
        <span>
          <i />
          Actual logged
        </span>
        <span>
          <i className="estimate-swatch" />
          Plan estimate
        </span>
        <span>
          <i className="off-swatch" />
          Day off (0)
        </span>
        {target > 0 && (
          <span>
            <i className="target-swatch" />
            Target ({weight(target, s.unit)})
          </span>
        )}
      </div>
      <div
        className={"plot" + (range >= 30 ? " dense" : "")}
        onMouseLeave={() => setFocus(null)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setFocus(null);
        }}
        style={{ marginLeft: plotMarginLeft }}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="gridline" style={{ bottom: i * 25 + "%" }}>
            <span>{weight(i * step, s.unit)}</span>
          </div>
        ))}
        {target > 0 && (
          <div
            className="target-line"
            style={{ bottom: targetPct + "%" }}
            aria-hidden="true"
          />
        )}
        {days.map((d, i) => {
          const isLogged = d.actual !== null;
          const isOff = d.actual === 0;
          const isSelected = d.date === selectedDate;
          const heightPct = Math.min(100, (d.value / max) * 100);
          return (
            <button
              type="button"
              key={d.date}
              className={
                "bar consumption-bar" +
                (isSelected ? " active-date" : "") +
                (focus === i ? " selected" : "")
              }
              aria-label={
                fmt(d.date, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                }) +
                ", " +
                (isOff
                  ? "day off, 0 logged"
                  : isLogged
                    ? `${weight(d.actual!, s.unit)} logged`
                    : `${weight(d.estimate, s.unit)} estimated (not logged)`)
              }
              onMouseEnter={() => setFocus(i)}
              onFocus={() => setFocus(i)}
              onClick={() => onSelectDate(d.date)}
            >
              {isOff ? (
                <i className="off-dot" aria-hidden="true" />
              ) : (
                d.value > 0 && (
                  <i
                    className={isLogged ? "actual" : "estimate"}
                    style={{ height: heightPct + "%" }}
                  />
                )
              )}
              {i % tickStep === 0 && (
                <span
                  className={
                    "tick " +
                    ((i / tickStep) % 2 ? "odd" : "even") +
                    (i === 0 ? " first" : "")
                  }
                >
                  {fmt(d.date)}
                </span>
              )}
            </button>
          );
        })}
        {info && (
          <div className="tooltip" style={tooltipStyle}>
            <strong>
              {fmt(info.date, {
                weekday: "short",
                month: "short",
                day: "numeric",
              })}
            </strong>
            <div>
              {info.actual !== null ? "Actual" : "Estimate"}{" "}
              <b>
                {info.actual === 0
                  ? "0 (off)"
                  : weight(info.actual ?? info.estimate, s.unit)}
              </b>
            </div>
            <div>
              Plan <b>{weight(info.estimate, s.unit)}</b>
            </div>
            {info.actual !== null && (
              <div>
                Diff <b>{formatDelta(info.actual, info.estimate, s.unit)}</b>
              </div>
            )}
          </div>
        )}
      </div>
      <p className="hint chart-hint">
        Click any bar to log or edit consumption for that day.
      </p>
    </section>
  );
}

export default function Consumption({
  s,
  today,
  open,
  save,
}: {
  s: State;
  today: string;
  open: (p: Panel) => void;
  save: (data: State, msg: string) => void;
}) {
  const [selectedDate, setSelectedDate] = useState(today);
  const [amount, setAmount] = useState<number>(
    () => s.usage[today] ?? dailyFor(s.plan, today),
  );
  const [error, setError] = useState("");
  const [range, setRange] = useState<ConsumptionRange>(14);
  const [filter, setFilter] = useState<EntryFilter>("all");
  const [showAll, setShowAll] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const estimateFor = (d: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(d) ? dailyFor(s.plan, d) : daily(s.plan);

  useEffect(() => {
    setError("");
    setAmount(s.usage[selectedDate] ?? estimateFor(selectedDate));
  }, [selectedDate, s.usage, s.plan]);

  const selectDate = (date: string, scrollToForm = false) => {
    setSelectedDate(date);
    setError("");
    setAmount(s.usage[date] ?? estimateFor(date));
    if (scrollToForm && window.innerWidth <= 850) {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const todayActual = s.usage[today] ?? null;
  const todayEst = dailyFor(s.plan, today);
  const todayParts = weightParts(todayActual ?? todayEst, s.unit);
  const weekStats = useMemo(
    () => consumptionWindowStats(s, today, 7),
    [s, today],
  );
  const monthStats = useMemo(
    () => consumptionWindowStats(s, today, 30),
    [s, today],
  );
  const weekParts = weightParts(weekStats.total, s.unit);
  const monthParts = weightParts(monthStats.total, s.unit);
  const planDaily = daily(s.plan);
  const planParts = weightParts(planDaily, s.unit);

  const selectedLogged = s.usage[selectedDate];
  const selectedEst = estimateFor(selectedDate);
  const validDate =
    /^\d{4}-\d{2}-\d{2}$/.test(selectedDate) &&
    selectedDate >= "1900-01-01" &&
    selectedDate <= today;
  const validAmount =
    Number.isFinite(amount) && amount >= 0 && amount <= LIMITS.maxDailyUsage;

  const uniqueBrews = useMemo(() => {
    if (s.plan.consumptionMode === "weekly") return [];
    const positives = s.plan.brews.filter((b) => b > 0);
    if (positives.length <= 1) return [];
    return [...new Set(positives.map((b) => round(b)))];
  }, [s.plan]);

  const loggedRows = useMemo(
    () =>
      Object.entries(s.usage)
        .filter(([d]) => d <= today)
        .sort(([a], [b]) => b.localeCompare(a))
        .filter(([, value]) =>
          filter === "all"
            ? true
            : filter === "rest"
              ? value === 0
              : value > 0,
        ),
    [s.usage, today, filter],
  );
  const visibleRows = showAll ? loggedRows : loggedRows.slice(0, 20);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validDate) {
      setError("Choose a valid date up to today.");
      return;
    }
    if (!validAmount) {
      setError(
        `Enter an amount between 0 and ${weight(LIMITS.maxDailyUsage, s.unit)}.`,
      );
      return;
    }
    setError("");
    save(
      { ...s, usage: { ...s.usage, [selectedDate]: round(amount) } },
      "Consumption saved",
    );
  };

  const revertDate = (date: string) => {
    const usage = { ...s.usage };
    delete usage[date];
    save({ ...s, usage }, "Daily estimate restored");
  };

  const weeklyPlan = s.plan.consumptionMode === "weekly";
  const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  return (
    <>
      <div className="pagehead heading">
        <h1>Consumption</h1>
        <div className="row">
          <a href="#history" className="outline">
            <HistoryIcon /> History
          </a>
          <button
            type="button"
            className="outline"
            onClick={() => open({ kind: "plan" })}
          >
            <SlidersHorizontal /> Edit plan
          </button>
        </div>
      </div>

      <section className="page-metrics" aria-label="Consumption summary">
        <div className="metrics">
          <div>
            <span>
              <Coffee />
              {todayActual !== null ? "Today · logged" : "Today · est."}
            </span>
            <b>
              {todayParts.value} <em>{todayParts.unit}</em>
            </b>
            <small>
              {todayActual === 0
                ? "Day off logged"
                : todayActual !== null
                  ? formatDelta(todayActual, todayEst, s.unit) + " vs plan"
                  : "Not logged yet"}
            </small>
          </div>
          <div>
            <span>7-day logged</span>
            <b>
              {weekParts.value} <em>{weekParts.unit}</em>
            </b>
            <small>
              {weekStats.loggedDays
                ? `${weekStats.loggedDays}/7 days · avg ${weight(weekStats.avgLogged!, s.unit)}/d`
                : "No days logged"}
            </small>
          </div>
          <div>
            <span>30-day logged</span>
            <b>
              {monthParts.value} <em>{monthParts.unit}</em>
            </b>
            <small>
              {monthStats.loggedDays
                ? `${monthStats.loggedDays}/30 days${monthStats.restDays ? ` · ${monthStats.restDays} off` : ""}`
                : "No days logged"}
            </small>
          </div>
          <div>
            <span>{weeklyPlan ? "Daily avg plan" : "Daily plan"}</span>
            <b>
              {planParts.value} <em>{planParts.unit}</em>
            </b>
            <small>{weight(weeklyNeed(s.plan), s.unit)} / week</small>
          </div>
        </div>
      </section>

      <div className="plan-grid consumption-grid">
        <form className="box" ref={formRef} noValidate onSubmit={handleSave}>
          <div className="heading">
            <h2>Log day</h2>
            <Coffee size={19} />
          </div>
          <p className="hint form-intro">
            Record actual coffee used to replace the plan estimate. Enter 0 for
            a day away.
          </p>
          <div className="fields">
            <label className="wide">
              Date
              <input
                type="date"
                min="1900-01-01"
                max={today}
                value={selectedDate}
                required
                aria-invalid={!validDate || undefined}
                onChange={(e) => setSelectedDate(e.target.value)}
              />
            </label>
            <div className="wide">
              <WeightBox
                label="Coffee used"
                value={amount}
                unit={s.unit}
                max={LIMITS.maxDailyUsage}
                invalid={!validAmount}
                onChange={setAmount}
              />
            </div>
          </div>

          <div className="presets" role="group" aria-label="Quick amounts">
            <button
              type="button"
              className="chip-btn"
              onClick={() => setAmount(0)}
            >
              Day off (0)
            </button>
            <button
              type="button"
              className="chip-btn"
              onClick={() => setAmount(selectedEst)}
            >
              Plan ({weight(selectedEst, s.unit)})
            </button>
            {uniqueBrews.map((grams) => (
              <button
                type="button"
                key={grams}
                className="chip-btn"
                onClick={() => setAmount(grams)}
              >
                {weight(grams, s.unit)}
              </button>
            ))}
          </div>

          <div className="summary consumption-status">
            {selectedLogged !== undefined ? (
              <>
                Logged:{" "}
                {selectedLogged === 0
                  ? "Day off (0)"
                  : weight(selectedLogged, s.unit)}{" "}
                · {formatDelta(selectedLogged, selectedEst, s.unit)} vs{" "}
                {weight(selectedEst, s.unit)} plan
              </>
            ) : (
              <>
                Not logged · plan estimates {weight(selectedEst, s.unit)} for{" "}
                {validDate
                  ? fmt(selectedDate, {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    })
                  : "this day"}
              </>
            )}
          </div>
          {validDate && selectedDate < s.start && (
            <small className="form-note">
              Before journal start date ({fmt(s.start, { dateStyle: "medium" })}
              ). Recorded in history without altering inventory before start.
            </small>
          )}
          {error && (
            <p className="danger" role="alert">
              {error}
            </p>
          )}
          <footer>
            <button
              type="button"
              className="link"
              disabled={selectedLogged === undefined}
              onClick={() => revertDate(selectedDate)}
            >
              Use estimate
            </button>
            <button className="primary">Save consumption</button>
          </footer>
        </form>

        <div>
          <ConsumptionChart
            s={s}
            today={today}
            range={range}
            onRangeChange={setRange}
            selectedDate={selectedDate}
            onSelectDate={(d) => selectDate(d)}
          />

          <section className="schedule-strip">
            <div className="heading">
              <h3>Default schedule</h3>
              <button
                type="button"
                className="link"
                onClick={() => open({ kind: "plan" })}
              >
                Edit <ArrowRight />
              </button>
            </div>
            {weeklyPlan && s.plan.dailyByDay ? (
              <div className="weekday-strip">
                {dayNames.map((label, i) => {
                  const j = (i + 1) % 7;
                  return (
                    <div key={label} className="weekday-cell">
                      <span>{label}</span>
                      <b>{weight(s.plan.dailyByDay![j], s.unit)}</b>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="schedule-summary">
                <strong>{weight(daily(s.plan), s.unit)}</strong> every day
                {s.plan.brews.length > 1 && (
                  <>
                    {" "}
                    (
                    {s.plan.brews
                      .map((b) => weight(b, s.unit))
                      .join(" + ")}
                    )
                  </>
                )}{" "}
                · {weight(weeklyNeed(s.plan), s.unit)} per week
              </p>
            )}
          </section>
        </div>
      </div>

      <section className="ledger-block consumption-ledger">
        <div className="heading filters">
          <h2>Logged entries</h2>
          <div className="row">
            {(
              [
                ["all", "All"],
                ["brew", "Brew days"],
                ["rest", "Days off"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={filter === k}
                onClick={() => setFilter(k)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {visibleRows.length > 0 ? (
          <>
            <div className="table-wrap">
              <table className="consumption-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Actual</th>
                    <th>Status</th>
                    <th>Plan est.</th>
                    <th>Variance</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map(([date, actual]) => {
                    const est = dailyFor(s.plan, date);
                    const isOff = actual === 0;
                    const delta = round(actual - est);
                    return (
                      <tr
                        key={date}
                        className={
                          date === selectedDate ? "selected-row" : undefined
                        }
                        onClick={() => selectDate(date, true)}
                      >
                        <td>
                          <strong>
                            {fmt(date, {
                              weekday: "short",
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })}
                          </strong>
                          {date === today && (
                            <span className="inline-tag">Today</span>
                          )}
                        </td>
                        <td>
                          {isOff ? "0" : weight(actual, s.unit)}
                        </td>
                        <td>
                          <span
                            className={
                              "status " + (isOff ? "Finished" : "Ready")
                            }
                          >
                            {isOff ? "Day off" : "Logged"}
                          </span>
                        </td>
                        <td>{weight(est, s.unit)}</td>
                        <td
                          className={
                            Math.abs(delta) < 0.05
                              ? "muted-cell"
                              : delta > 0
                                ? "danger"
                                : "olive-text"
                          }
                        >
                          {formatDelta(actual, est, s.unit)}
                        </td>
                        <td>
                          <div
                            className="row row-actions"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className="link"
                              aria-label={`Edit ${fmt(date)}`}
                              onClick={() => selectDate(date, true)}
                            >
                              <Pencil />
                              Edit
                            </button>
                            <button
                              type="button"
                              className="link muted-action"
                              aria-label={`Restore estimate for ${fmt(date)}`}
                              onClick={() => revertDate(date)}
                            >
                              <RotateCcw />
                              Revert
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {loggedRows.length > 20 && (
              <button
                type="button"
                className="link more"
                onClick={() => setShowAll((prev) => !prev)}
              >
                {showAll
                  ? "Show latest 20"
                  : `Show all ${num(loggedRows.length, 0)} entries`}{" "}
                <ArrowRight />
              </button>
            )}
          </>
        ) : (
          <p className="empty-state">
            {Object.keys(s.usage).length
              ? "No entries match this filter."
              : "No actual consumption logged yet. Use the form above to record a day and replace the daily estimate."}
          </p>
        )}
      </section>
    </>
  );
}
