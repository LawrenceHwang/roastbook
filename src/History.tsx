import { useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Coffee,
  Flame,
  Pencil,
  Plus,
  RotateCcw,
} from "lucide-react";
import {
  add,
  calendarDays,
  dailyFor,
  fmt,
  fmtMonth,
  loss,
  monthKey,
  num,
  readyOn,
  round,
  shiftMonth,
  summarizeDay,
  summarizeMonth,
  weight,
  weightParts,
  type Simulation,
  type State,
} from "./model";
import type { Panel } from "./Forms";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const compactWeight = (n: number, unit: State["unit"]) =>
  weight(n, unit).replace(" ", "");

function formatDiff(actual: number, estimate: number, unit: State["unit"]) {
  const diff = round(actual - estimate);
  if (Math.abs(diff) < 0.05) return "Matches plan estimate";
  const sign = diff > 0 ? "+" : "−";
  return `${sign}${weight(Math.abs(diff), unit)} vs ${weight(estimate, unit)} plan`;
}

export default function History({
  s,
  sim,
  today,
  open,
  save,
}: {
  s: State;
  sim: Simulation;
  today: string;
  open: (p: Panel) => void;
  save: (data: State, msg: string) => void;
}) {
  const currentMonth = monthKey(today);
  const [month, setMonth] = useState(currentMonth);
  const [selected, setSelected] = useState(today);
  const calendarRef = useRef<HTMLDivElement>(null);

  const days = useMemo(() => calendarDays(month), [month]);
  const dayData = useMemo(
    () => new Map(days.map((d) => [d, summarizeDay(s, d)])),
    [days, s],
  );
  const summary = useMemo(
    () => summarizeMonth(s, month, today),
    [s, month, today],
  );
  const selectedDay = useMemo(
    () => summarizeDay(s, selected),
    [s, selected],
  );
  const selectedEst = dailyFor(s.plan, selected);

  const canGoNext = month < currentMonth;
  const isAtToday = month === currentMonth && selected === today;

  const chooseDate = (date: string) => {
    if (date > today) return;
    setSelected(date);
    const m = monthKey(date);
    if (m !== month) setMonth(m);
  };

  const jumpToMonth = (nextMonth: string) => {
    if (nextMonth > currentMonth) return;
    setMonth(nextMonth);
    if (monthKey(selected) !== nextMonth) {
      const candidate =
        nextMonth === currentMonth ? today : nextMonth + "-01";
      setSelected(candidate);
    }
  };

  const jumpToToday = () => {
    setMonth(currentMonth);
    setSelected(today);
  };

  const handleGridKeyDown = (e: React.KeyboardEvent, date: string) => {
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    const delta = offsets[e.key];
    if (!delta) return;
    e.preventDefault();
    const target = add(date, delta);
    if (target > today) return;
    chooseDate(target);
    requestAnimationFrame(() => {
      calendarRef.current
        ?.querySelector<HTMLButtonElement>(`[data-date="${target}"]`)
        ?.focus();
    });
  };

  const revertConsumption = (date: string) => {
    const usage = { ...s.usage };
    delete usage[date];
    save({ ...s, usage }, "Daily estimate restored");
  };

  const outParts = weightParts(summary.totalOut, s.unit);
  const consumedParts = weightParts(summary.totalConsumed, s.unit);
  const selectedConsumedParts =
    selectedDay.consumption !== null
      ? weightParts(selectedDay.consumption, s.unit)
      : null;

  const relativeTag =
    selected === today
      ? "Today"
      : selected === add(today, -1)
        ? "Yesterday"
        : fmt(selected, { weekday: "long" });

  return (
    <>
      <div className="pagehead heading">
        <div>
          <h1>History</h1>
          <p className="page-subtitle">
            Actual logged roasts and consumption only. Scheduled plans are not
            shown here.
          </p>
        </div>
        <div className="row">
          <button
            type="button"
            className="outline"
            disabled={isAtToday}
            onClick={jumpToToday}
          >
            Today
          </button>
          <button
            type="button"
            className="outline"
            onClick={() => open({ kind: "use", date: selected })}
          >
            <Coffee /> Log consumption
          </button>
        </div>
      </div>

      <section
        className="page-metrics"
        aria-label={`${fmtMonth(month)} actual summary`}
      >
        <div className="metrics">
          <div>
            <span>
              <Flame />
              Roasts · {fmt(month + "-01", { month: "short" })}
            </span>
            <b>
              {summary.roastCount}{" "}
              <em>{summary.roastCount === 1 ? "batch" : "batches"}</em>
            </b>
            <small>
              {summary.roastDays
                ? `Across ${summary.roastDays} ${summary.roastDays === 1 ? "day" : "days"}`
                : "No roasts logged"}
            </small>
          </div>
          <div>
            <span>Roasted output</span>
            <b>
              {summary.hasEstimatedRoast ? "~" : ""}
              {outParts.value} <em>{outParts.unit}</em>
            </b>
            <small>
              {summary.totalGreen > 0
                ? `${weight(summary.totalGreen, s.unit)} green · ${summary.hasEstimatedRoast ? "~" : ""}${num(summary.avgLoss!, 1)}% loss`
                : "Actual weighed output"}
            </small>
          </div>
          <div>
            <span>
              <Coffee />
              Consumed
            </span>
            <b>
              {consumedParts.value} <em>{consumedParts.unit}</em>
            </b>
            <small>Actual logged entries</small>
          </div>
          <div>
            <span>Days logged</span>
            <b>
              {summary.loggedDays}{" "}
              <em>{summary.loggedDays === 1 ? "day" : "days"}</em>
            </b>
            <small>
              {summary.loggedDays
                ? `Avg ${weight(summary.avgConsumed!, s.unit)}/d${summary.restDays ? ` · ${summary.restDays} off` : ""}`
                : "None logged this month"}
            </small>
          </div>
        </div>
      </section>

      <div className="history-grid">
        <section className="calendar-card" aria-label="Monthly activity calendar">
          <div className="heading cal-head">
            <div className="cal-nav">
              <button
                type="button"
                className="icon cal-arrow"
                aria-label="Previous month"
                onClick={() => jumpToMonth(shiftMonth(month, -1))}
              >
                <ChevronLeft />
              </button>
              <h2>{fmtMonth(month)}</h2>
              <button
                type="button"
                className="icon cal-arrow"
                aria-label="Next month"
                disabled={!canGoNext}
                onClick={() => jumpToMonth(shiftMonth(month, 1))}
              >
                <ChevronRight />
              </button>
            </div>
            <span className="mono cal-count">
              {summary.activeDates.length} active{" "}
              {summary.activeDates.length === 1 ? "day" : "days"}
            </span>
          </div>

          <div className="cal-legend" aria-label="Calendar indicators">
            <span>
              <i className="ind-roast" />
              Roast logged
            </span>
            <span>
              <i className="ind-use" />
              Consumption logged
            </span>
            <span>
              <i className="ind-off" />
              Day off (0)
            </span>
            <span>
              <i className="ind-today" />
              Today
            </span>
            <span>
              <i className="ind-selected" />
              Selected
            </span>
          </div>

          <div className="cal-weekdays" aria-hidden="true">
            {WEEKDAYS.map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>

          <div className="cal-grid" ref={calendarRef} role="grid">
            {days.map((d) => {
              const info = dayData.get(d)!;
              const inMonth = monthKey(d) === month;
              const isFuture = d > today;
              const isToday = d === today;
              const isSelected = d === selected;
              const hasRoast = info.roasts.length > 0;
              const hasUse = info.consumption !== null && info.consumption > 0;
              const hasOff = info.consumption === 0;
              const parts: string[] = [
                fmt(d, {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                }),
              ];
              if (isToday) parts.push("Today");
              if (isFuture) {
                parts.push("Future date — actuals unavailable");
              } else {
                if (hasRoast) {
                  parts.push(
                    `${info.roasts.length} ${info.roasts.length === 1 ? "roast" : "roasts"} (${info.hasEstimatedRoast ? "~" : ""}${weight(info.roastOut, s.unit)})`,
                  );
                }
                if (hasUse) {
                  parts.push(`${weight(info.consumption!, s.unit)} consumed`);
                } else if (hasOff) {
                  parts.push("Day off (0 logged)");
                }
                if (!hasRoast && !hasUse && !hasOff) {
                  parts.push("No entries logged");
                }
              }

              return (
                <button
                  type="button"
                  key={d}
                  data-date={d}
                  disabled={isFuture}
                  aria-label={parts.join(", ")}
                  aria-pressed={isSelected}
                  title={isFuture ? "Future date — view plans in Planner" : undefined}
                  className={
                    "cal-day" +
                    (!inMonth ? " outside" : "") +
                    (isFuture ? " future" : "") +
                    (isToday ? " today" : "") +
                    (isSelected ? " selected" : "") +
                    (hasRoast ? " has-roast" : "") +
                    (hasUse ? " has-use" : "") +
                    (hasOff ? " has-off" : "")
                  }
                  onClick={() => chooseDate(d)}
                  onKeyDown={(e) => handleGridKeyDown(e, d)}
                >
                  <span className="cal-day-top">
                    <span className="cal-num">{+d.slice(-2)}</span>
                    {isToday && <span className="cal-today-tag">Today</span>}
                  </span>
                  {!isFuture && (hasRoast || hasUse || hasOff) && (
                    <>
                      <span className="cal-indicators" aria-hidden="true">
                        {hasRoast && (
                          <span className="cal-chip roast">
                            <Flame size={10} />
                            <span>
                              {info.roasts.length > 1
                                ? `${info.roasts.length}× `
                                : ""}
                              {info.hasEstimatedRoast ? "~" : ""}
                              {compactWeight(info.roastOut, s.unit)}
                            </span>
                          </span>
                        )}
                        {hasUse && (
                          <span className="cal-chip use">
                            <Coffee size={10} />
                            <span>{compactWeight(info.consumption!, s.unit)}</span>
                          </span>
                        )}
                        {hasOff && (
                          <span className="cal-chip off">
                            <span>Off · 0</span>
                          </span>
                        )}
                      </span>
                      <span className="cal-dots" aria-hidden="true">
                        {hasRoast && (
                          <span className="dot-roast">
                            {info.roasts.length > 1 ? info.roasts.length : ""}
                          </span>
                        )}
                        {hasUse && <span className="dot-use" />}
                        {hasOff && <span className="dot-off" />}
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <aside className="box day-detail" aria-label="Selected day details">
          <div className="day-detail-head">
            <span className="mono">{relativeTag}</span>
            <h2>
              {fmt(selected, {
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </h2>
            <div className="row day-detail-actions">
              <button
                type="button"
                className="outline"
                onClick={() => open({ kind: "roast", date: selected })}
              >
                <Plus /> Log roast
              </button>
              <button
                type="button"
                className="outline"
                onClick={() => open({ kind: "use", date: selected })}
              >
                <Coffee />
                {selectedDay.consumption !== null ? "Edit use" : "Log use"}
              </button>
            </div>
          </div>

          <section className="detail-section">
            <div className="heading">
              <h3>
                <Flame size={16} className="accent-icon" /> Actual roasts
              </h3>
              {selectedDay.roasts.length > 0 && (
                <span className="mono">
                  {selectedDay.roasts.length}× ·{" "}
                  {selectedDay.hasEstimatedRoast ? "~" : ""}
                  {weight(selectedDay.roastOut, s.unit)}
                </span>
              )}
            </div>
            {selectedDay.roasts.length > 0 ? (
              <div className="detail-roast-list">
                {selectedDay.roasts.map((r) => {
                  const lot = s.lots.find((l) => l.id === r.lot)!;
                  const status = !sim.left.get(r.id)
                    ? "Finished"
                    : readyOn(r) > today
                      ? "Resting"
                      : "Ready";
                  return (
                    <button
                      type="button"
                      key={r.id}
                      className="detail-roast-card"
                      onClick={() => open({ kind: "details", roast: r })}
                    >
                      <div className="detail-roast-top">
                        <span className="mono batch-tag">#{r.id}</span>
                        <strong>{lot.name}</strong>
                        <span className={"status " + status}>{status}</span>
                      </div>
                      <div className="detail-roast-meta">
                        <span>
                          {r.profile} · {r.level}
                        </span>
                        <span className="mono">
                          {weight(r.green, s.unit)} →{" "}
                          {r.estimated ? "~" : ""}
                          {weight(r.out, s.unit)} ({r.estimated ? "~" : ""}
                          {num(loss(r), 1)}%)
                        </span>
                      </div>
                      <div className="detail-roast-foot">
                        <small>
                          {lot.process} · Ready {fmt(readyOn(r))}
                        </small>
                        <ChevronRight size={15} />
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="detail-empty">
                <p>No roasts logged on this date.</p>
              </div>
            )}
          </section>

          <section className="detail-section">
            <div className="heading">
              <h3>
                <Coffee size={16} className="olive-icon" /> Actual consumption
              </h3>
              {selectedDay.consumption !== null && (
                <span
                  className={
                    "status " +
                    (selectedDay.consumption === 0 ? "Finished" : "Ready")
                  }
                >
                  {selectedDay.consumption === 0 ? "Day off" : "Logged"}
                </span>
              )}
            </div>
            {selectedDay.consumption !== null ? (
              <div className="detail-use-card">
                <div className="detail-use-val">
                  <b>
                    {selectedDay.consumption === 0
                      ? "0"
                      : selectedConsumedParts!.value}{" "}
                    <em>
                      {selectedDay.consumption === 0
                        ? s.unit === "imperial"
                          ? "oz"
                          : "g"
                        : selectedConsumedParts!.unit}
                    </em>
                  </b>
                  <small>
                    {selectedDay.consumption === 0
                      ? "Recorded day away · "
                      : ""}
                    {formatDiff(selectedDay.consumption, selectedEst, s.unit)}
                  </small>
                </div>
                <div className="row detail-use-actions">
                  <button
                    type="button"
                    className="link"
                    onClick={() => open({ kind: "use", date: selected })}
                  >
                    <Pencil /> Edit
                  </button>
                  <button
                    type="button"
                    className="link muted-action"
                    onClick={() => revertConsumption(selected)}
                  >
                    <RotateCcw /> Revert
                  </button>
                </div>
              </div>
            ) : (
              <div className="detail-empty">
                <p>
                  Not logged. Plan estimate is {weight(selectedEst, s.unit)}
                  {" "}(not counted as actual consumption).
                </p>
              </div>
            )}
          </section>
        </aside>
      </div>

      <section className="ledger-block month-activity">
        <div className="heading">
          <h2>Activity in {fmtMonth(month)}</h2>
          <span className="mono">{summary.activeDates.length} dates</span>
        </div>
        {summary.activeDates.length > 0 ? (
          <div className="table-wrap">
            <table className="activity-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Actual roasts</th>
                  <th>Actual consumption</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {summary.activeDates.map((d) => {
                  const info = summarizeDay(s, d);
                  return (
                    <tr
                      key={d}
                      className={d === selected ? "selected-row" : undefined}
                      onClick={() => chooseDate(d)}
                    >
                      <td>
                        <strong>
                          {fmt(d, {
                            weekday: "short",
                            month: "short",
                            day: "numeric",
                          })}
                        </strong>
                        {d === today && (
                          <span className="inline-tag">Today</span>
                        )}
                      </td>
                      <td>
                        {info.roasts.length > 0 ? (
                          <span className="activity-pill roast">
                            <Flame size={12} />
                            {info.roasts.map((r) => "#" + r.id).join(", ")} ·{" "}
                            {weight(info.roastGreen, s.unit)} →{" "}
                            {info.hasEstimatedRoast ? "~" : ""}
                            {weight(info.roastOut, s.unit)}
                          </span>
                        ) : (
                          <span className="muted-cell">—</span>
                        )}
                      </td>
                      <td>
                        {info.consumption !== null ? (
                          info.consumption === 0 ? (
                            <span className="activity-pill off">
                              Day off · 0
                            </span>
                          ) : (
                            <span className="activity-pill use">
                              <Coffee size={12} />
                              {weight(info.consumption, s.unit)}
                            </span>
                          )
                        ) : (
                          <span className="muted-cell">Not logged</span>
                        )}
                      </td>
                      <td>
                        <ChevronRight size={17} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty-state">
            No actual roasts or consumption recorded in {fmtMonth(month)}.
          </p>
        )}
      </section>
    </>
  );
}
