import { useEffect, useRef, useState } from "react";
import { ChevronDown, Info, Leaf, SlidersHorizontal, X } from "lucide-react";
import {
  DEFAULT_FORECAST_SERIES,
  FRESHNESS_STALE_DAYS,
  GRAMS_PER_LB,
  GRAMS_PER_OZ,
  PLANNER_DEFAULTS,
  fmt,
  freshnessLabel,
  freshnessScore,
  num,
  round,
  time,
  weight,
  sum,
  type ForecastRange,
  type ForecastSeries,
  type Simulation,
  type Roast,
  type Unit,
} from "./model";

export function Forecast({
  sim,
  unit = "metric",
  edit,
  range: controlledRange,
  onRangeChange,
  series: controlledSeries,
  onSeriesChange,
  notice,
}: {
  sim: Simulation;
  unit?: Unit;
  edit?: () => void;
  range?: ForecastRange;
  onRangeChange?: (range: ForecastRange) => void;
  series?: ForecastSeries;
  notice?: string;
  onSeriesChange?: (series: ForecastSeries) => void;
}) {
  const [localRange, setLocalRange] = useState<ForecastRange>(
    PLANNER_DEFAULTS.range,
  );
  const [localSeries, setLocalSeries] = useState<ForecastSeries>(
    DEFAULT_FORECAST_SERIES,
  );
  const range = controlledRange ?? localRange;
  const setRange = onRangeChange ?? setLocalRange;
  const show = controlledSeries ?? localSeries;
  const setShow = onSeriesChange ?? setLocalSeries;
  const toggle = (key: keyof ForecastSeries) =>
    setShow({ ...show, [key]: !show[key] });
  const [focus, setFocus] = useState<number | null>(null);
  const [freshnessOpen, setFreshnessOpen] = useState(false);
  const days = sim.days.slice(0, range);
  const peak = Math.max(
    100,
    ...days.map(
      (d) => (show.ready ? d.ready : 0) + (show.resting ? d.resting : 0),
    ),
  );
  let step: number;
  if (unit === "imperial") {
    const peakOz = Math.max(4, peak / GRAMS_PER_OZ);
    if (peakOz <= 16) {
      step = Math.ceil(peakOz / 4) * GRAMS_PER_OZ;
    } else {
      const peakLb = peak / GRAMS_PER_LB;
      const stepLb =
        peakLb <= 2 ? 0.5 : peakLb <= 4 ? 1 : Math.ceil(peakLb / 4);
      step = stepLb * GRAMS_PER_LB;
    }
  } else {
    step =
      peak <= 400 ? Math.ceil(peak / 100) * 25 : Math.ceil(peak / 400) * 100;
  }
  const max = 4 * step,
    short = round(sum(days.map((d) => d.short))),
    shortDays = days.filter((d) => d.short > 0).length;
  const stock = days[0]?.green ?? null;
  const info = focus !== null && focus < days.length ? days[focus] : null;
  const allHidden =
    !show.ready && !show.resting && (!show.short || shortDays === 0);
  const maxLabelLen = Math.max(
    ...[0, 1, 2, 3, 4].map((i) => weight(i * step, unit).length),
  );
  const plotMarginLeft =
    maxLabelLen <= 5 && unit === "metric"
      ? 39
      : Math.max(56, maxLabelLen * 7 + 12);
  const tickStep = Math.ceil(range / 7);
  const tooltipStyle =
    focus !== null
      ? focus < range / 2
        ? {
            left: `min(calc(${((focus + 1) / range) * 100}% + 10px), max(0px, calc(100% - 168px)))`,
          }
        : {
            right: `min(calc(${((range - focus) / range) * 100}% + 10px), max(0px, calc(100% - 168px)))`,
          }
      : undefined;
  return (
    <section className="forecast">
      <div className="heading">
        <h2>Supply forecast</h2>
        <div className="row">
          <button
            type="button"
            className="freshness-btn"
            onClick={() => setFreshnessOpen(true)}
            title="Estimated cup freshness over time (approximate guide)"
          >
            <Leaf size={14} />
            Freshness
          </button>
          {edit && (
            <button
              type="button"
              className="icon"
              title="Edit forecast settings"
              onClick={edit}
            >
              <SlidersHorizontal />
            </button>
          )}
          <label className="range">
            <select
              aria-label="Forecast period"
              value={range}
              onChange={(e) => {
                setRange(+e.target.value as ForecastRange);
                setFocus(null);
              }}
            >
              {[7, 14, 30, 60].map((n) => (
                <option key={n} value={n}>
                  {n} days
                </option>
              ))}
            </select>
            <ChevronDown size={15} />
          </label>
        </div>
      </div>
      <div className="legend" role="group" aria-label="Forecast layers">
        <button
          type="button"
          aria-pressed={show.ready}
          onClick={() => toggle("ready")}
        >
          <i />
          Ready to brew
        </button>
        <button
          type="button"
          aria-pressed={show.resting}
          onClick={() => toggle("resting")}
        >
          <i className="rest" />
          Resting
        </button>
        {shortDays > 0 && (
          <button
            type="button"
            className="short-label"
            aria-pressed={show.short}
            onClick={() => toggle("short")}
          >
            <i className="short" />
            Out of coffee · {shortDays} {shortDays === 1 ? "day" : "days"}
          </button>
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
            <span>{weight(i * step, unit)}</span>
          </div>
        ))}
        {days.map((d, i) => {
          const isShortDay = show.short && d.short > 0;
          const hasReady = show.ready && d.ready > 0;
          const hasResting = show.resting && d.resting > 0;
          return (
            <button
              type="button"
              key={d.date}
              className={
                "bar" +
                (isShortDay ? " short-day" : "") +
                (focus === i ? " selected" : "")
              }
              aria-label={
                fmt(d.date) +
                ", " +
                weight(d.ready, unit) +
                " ready, " +
                weight(d.resting, unit) +
                " resting" +
                (d.short > 0
                  ? ", out of coffee (" + weight(d.short, unit) + " short)"
                  : "")
              }
              onMouseEnter={() => setFocus(i)}
              onFocus={() => setFocus(i)}
              onClick={() => setFocus(i)}
            >
              {hasResting && (
                <i
                  className={"rest" + (hasReady ? " stacked" : "")}
                  style={{ height: (d.resting / max) * 100 + "%" }}
                />
              )}
              {hasReady && (
                <i style={{ height: (d.ready / max) * 100 + "%" }} />
              )}
              {isShortDay && <i className="short" aria-hidden="true" />}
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
        {notice && (
          <div className="plot-notice" role="status">
            {notice}
          </div>
        )}
        {allHidden && (
          <div className="plot-empty">
            Select a layer above to display the forecast.
          </div>
        )}
        {info && (
          <div className="tooltip" style={tooltipStyle}>
            <strong>
              {fmt(info.date, {
                weekday: "short",
                month: "short",
                day: "numeric",
              })}{" "}
              · day end
            </strong>
            <div className={!show.ready ? "muted" : undefined}>
              Ready <b>{weight(info.ready, unit)}</b>
            </div>
            <div className={!show.resting ? "muted" : undefined}>
              Resting <b>{weight(info.resting, unit)}</b>
            </div>
            <div>
              Used <b>{weight(info.consumed, unit)}</b>
            </div>
            {!!info.short && (
              <div
                className={
                  "tooltip-short" + (!show.short ? " muted" : "")
                }
              >
                Short <b>{weight(info.short, unit)}</b>
              </div>
            )}
            {!!info.planned && (
              <div>
                Roasts{" "}
                <b>
                  {info.possible} of {info.planned}
                </b>
              </div>
            )}
            {info.green !== null && (
              <div>
                Green <b>{weight(info.green, unit)}</b>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="forecast-note">
        <Info size={15} />
        <span>
          {short > 0 ? (
            sim.nextReady &&
            days.every((d) => !d.short || d.date < sim.nextReady) ? (
              <>
                <strong className="danger">
                  {shortDays} {shortDays === 1 ? "day" : "days"} out of coffee
                </strong>{" "}
                ({weight(short, unit)} short) before {fmt(sim.nextReady)} while
                your coffee rests.
              </>
            ) : (
              <>
                <strong className="danger">
                  {shortDays} of {range} days out of coffee
                </strong>{" "}
                ({weight(short, unit)} short).
              </>
            )
          ) : (
            <>Your plan covers all {range} days.</>
          )}{" "}
          {stock === null && "Assumes enough green beans."}
        </span>
      </div>
      {freshnessOpen && (
        <FreshnessModal
          sim={sim}
          initialRange={range}
          onClose={() => setFreshnessOpen(false)}
        />
      )}
    </section>
  );
}

function FreshnessModal({
  sim,
  initialRange,
  onClose,
}: {
  sim: Simulation;
  initialRange: ForecastRange;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"forecast" | "model">("forecast");
  const [range, setRange] = useState<ForecastRange>(initialRange);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);

  const days = sim.days.slice(0, range);
  const scored = days.filter((d) => d.freshness !== null);
  const avgFresh = scored.length
    ? round(sum(scored.map((d) => d.freshness!)) / scored.length)
    : null;
  const minDay = scored.length
    ? scored.reduce((min, d) => (d.freshness! < min.freshness! ? d : min))
    : null;
  const aged = days.filter((d) => d.brewAge !== null);
  const avgAge = aged.length
    ? round(sum(aged.map((d) => d.brewAge!)) / aged.length)
    : null;

  const padL = 40,
    padR = 48,
    padT = 14,
    padB = 30;
  const width = 560,
    height = 220;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const yOf = (pct: number) => padT + plotH * (1 - pct / 100);

  // Build forecast segments (breaking across days with no ready coffee).
  const xForecast = (i: number) =>
    days.length <= 1 ? padL + plotW / 2 : padL + (i / (days.length - 1)) * plotW;
  const segments: Array<Array<{ i: number; x: number; y: number }>> = [];
  let current: Array<{ i: number; x: number; y: number }> = [];
  days.forEach((d, i) => {
    if (d.freshness !== null) {
      current.push({ i, x: xForecast(i), y: yOf(d.freshness) });
    } else if (current.length) {
      segments.push(current);
      current = [];
    }
  });
  if (current.length) segments.push(current);

  // Build 0–14 week reference decay curve points.
  const modelDays = Array.from(
    { length: FRESHNESS_STALE_DAYS + 1 },
    (_, d) => ({
      day: d,
      score: freshnessScore(d),
    }),
  );
  const xModel = (d: number) => padL + (d / FRESHNESS_STALE_DAYS) * plotW;
  const modelLine = modelDays
    .map((pt) => `${xModel(pt.day)},${yOf(pt.score)}`)
    .join(" ");
  const modelArea = `${padL},${yOf(0)} ${modelLine} ${padL + plotW},${yOf(0)}`;

  const forecastTickStep = Math.ceil(range / 6);
  const hoveredDay =
    tab === "forecast" && hoverIdx !== null && hoverIdx < days.length
      ? days[hoverIdx]
      : null;
  const hoveredModel =
    tab === "model" && hoverIdx !== null && hoverIdx <= FRESHNESS_STALE_DAYS
      ? modelDays[hoverIdx]
      : null;

  return (
    <dialog
      ref={ref}
      className="freshness-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-label="Freshness forecast"
    >
      <div className="freshness-card">
        <div className="heading modal-head">
          <div>
            <h2>Freshness forecast</h2>
            <small>Approximate guide · secondary view</small>
          </div>
          <button
            type="button"
            aria-label="Close"
            className="icon"
            onClick={onClose}
          >
            <X />
          </button>
        </div>

        <p className="freshness-note">
          Freshness is subjective and varies by roast level, origin, storage,
          and brew method. This estimate scores beans at <strong>100%</strong>{" "}
          right after resting and follows an exponential aroma-decay curve to{" "}
          <strong>0% (stale)</strong> after <strong>14 weeks</strong> (98 days).
        </p>

        <div className="freshness-bar">
          <div
            className="mode-toggle"
            role="group"
            aria-label="Freshness view"
          >
            <button
              type="button"
              aria-pressed={tab === "forecast"}
              onClick={() => {
                setTab("forecast");
                setHoverIdx(null);
              }}
            >
              Your forecast
            </button>
            <button
              type="button"
              aria-pressed={tab === "model"}
              onClick={() => {
                setTab("model");
                setHoverIdx(null);
              }}
            >
              Decay curve (0–14 wks)
            </button>
          </div>
          <label className={"range" + (tab === "forecast" ? "" : " off")}>
            <select
              aria-label="Freshness period"
              disabled={tab !== "forecast"}
              value={range}
              onChange={(e) => {
                setRange(+e.target.value as ForecastRange);
                setHoverIdx(null);
              }}
            >
              {[7, 14, 30, 60].map((n) => (
                <option key={n} value={n}>
                  {n} days
                </option>
              ))}
            </select>
            <ChevronDown size={15} />
          </label>
        </div>

        {tab === "forecast" ? (
          <dl className="freshness-stats">
            <div>
              <dt>Average</dt>
              <dd>
                {avgFresh !== null
                  ? `${num(avgFresh, 0)}% · ${freshnessLabel(avgFresh)}`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt>Lowest</dt>
              <dd>
                {minDay
                  ? `${num(minDay.freshness!, 0)}% · ${fmt(minDay.date)}`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt>Avg age in cup</dt>
              <dd>
                {avgAge !== null ? `${num(avgAge, 1)}d post-rest` : "—"}
              </dd>
            </div>
          </dl>
        ) : (
          <dl className="freshness-stats">
            <div>
              <dt>Peak (60–100%)</dt>
              <dd>0–2 weeks post-rest</dd>
            </div>
            <div>
              <dt>Fresh (30–60%)</dt>
              <dd>2–5 weeks post-rest</dd>
            </div>
            <div>
              <dt>Fading → Stale</dt>
              <dd>5–14 weeks (0%)</dd>
            </div>
          </dl>
        )}

        <div className="freshness-chart">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={
              tab === "forecast"
                ? "Projected cup freshness over the forecast period"
                : "Coffee freshness decay curve from 0 to 14 weeks after resting"
            }
            onPointerLeave={() => setHoverIdx(null)}
            onPointerMove={(e) => {
              const b = e.currentTarget.getBoundingClientRect();
              const xSvg = ((e.clientX - b.left) * width) / b.width;
              const frac = Math.max(0, Math.min(1, (xSvg - padL) / plotW));
              if (tab === "forecast") {
                setHoverIdx(Math.round(frac * Math.max(0, days.length - 1)));
              } else {
                setHoverIdx(Math.round(frac * FRESHNESS_STALE_DAYS));
              }
            }}
          >
            {/* Freshness phase bands */}
            <rect
              x={padL}
              y={yOf(100)}
              width={plotW}
              height={yOf(60) - yOf(100)}
              fill="#5d694f"
              fillOpacity="0.09"
            />
            <rect
              x={padL}
              y={yOf(30)}
              width={plotW}
              height={yOf(10) - yOf(30)}
              fill="#c4833f"
              fillOpacity="0.09"
            />
            <rect
              x={padL}
              y={yOf(10)}
              width={plotW}
              height={yOf(0) - yOf(10)}
              fill="#9a3412"
              fillOpacity="0.11"
            />

            {/* Phase labels on right margin */}
            {(
              [
                [80, "Peak"],
                [45, "Fresh"],
                [20, "Fading"],
                [5, "Stale"],
              ] as const
            ).map(([pct, label]) => (
              <text
                key={label}
                x={padL + plotW + 7}
                y={yOf(pct) + 3.5}
                className="phase-label"
              >
                {label}
              </text>
            ))}

            {/* Horizontal gridlines */}
            {[0, 25, 50, 75, 100].map((pct) => (
              <g key={pct}>
                <line
                  x1={padL}
                  x2={padL + plotW}
                  y1={yOf(pct)}
                  y2={yOf(pct)}
                  stroke={pct === 0 ? "#aa9d88" : "var(--rule)"}
                  strokeDasharray={pct === 0 ? undefined : "3,3"}
                />
                <text x={padL - 7} y={yOf(pct) + 3.5} textAnchor="end">
                  {pct}%
                </text>
              </g>
            ))}

            {tab === "forecast" ? (
              <>
                {segments.map((seg, idx) =>
                  seg.length >= 2 ? (
                    <g key={idx}>
                      <polygon
                        points={`${seg[0].x},${yOf(0)} ${seg.map((pt) => `${pt.x},${pt.y}`).join(" ")} ${seg.at(-1)!.x},${yOf(0)}`}
                        fill="var(--olive)"
                        fillOpacity="0.14"
                      />
                      <polyline
                        points={seg.map((pt) => `${pt.x},${pt.y}`).join(" ")}
                        fill="none"
                        stroke="var(--olive)"
                        strokeWidth="2.4"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    </g>
                  ) : (
                    <circle
                      key={idx}
                      cx={seg[0].x}
                      cy={seg[0].y}
                      r="3.5"
                      fill="var(--olive)"
                    />
                  ),
                )}
                {days.map(
                  (d, i) =>
                    d.freshness === null && (
                      <circle
                        key={d.date}
                        cx={xForecast(i)}
                        cy={yOf(0)}
                        r={range >= 30 ? 2 : 2.8}
                        fill="var(--accent)"
                      />
                    ),
                )}
                {days.map((d, i) =>
                  i % forecastTickStep === 0 ? (
                    <text
                      key={d.date}
                      x={xForecast(i)}
                      y={height - 8}
                      textAnchor={i === 0 ? "start" : "middle"}
                    >
                      {fmt(d.date)}
                    </text>
                  ) : null,
                )}
                {hoveredDay && hoverIdx !== null && (
                  <g>
                    <line
                      x1={xForecast(hoverIdx)}
                      x2={xForecast(hoverIdx)}
                      y1={padT}
                      y2={yOf(0)}
                      stroke="var(--ink)"
                      strokeOpacity="0.45"
                      strokeDasharray="2,3"
                    />
                    <circle
                      cx={xForecast(hoverIdx)}
                      cy={
                        hoveredDay.freshness !== null
                          ? yOf(hoveredDay.freshness)
                          : yOf(0)
                      }
                      r="4.2"
                      fill={
                        hoveredDay.freshness !== null
                          ? "var(--olive)"
                          : "var(--accent)"
                      }
                      stroke="var(--bg)"
                      strokeWidth="1.8"
                    />
                  </g>
                )}
              </>
            ) : (
              <>
                <polygon
                  points={modelArea}
                  fill="var(--olive)"
                  fillOpacity="0.14"
                />
                <polyline
                  points={modelLine}
                  fill="none"
                  stroke="var(--olive)"
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                />
                {[0, 2, 4, 6, 8, 10, 12, 14].map((wk) => (
                  <text
                    key={wk}
                    x={xModel(wk * 7)}
                    y={height - 8}
                    textAnchor={
                      wk === 0 ? "start" : wk === 14 ? "end" : "middle"
                    }
                  >
                    {wk}w
                  </text>
                ))}
                {hoveredModel && (
                  <g>
                    <line
                      x1={xModel(hoveredModel.day)}
                      x2={xModel(hoveredModel.day)}
                      y1={padT}
                      y2={yOf(0)}
                      stroke="var(--ink)"
                      strokeOpacity="0.45"
                      strokeDasharray="2,3"
                    />
                    <circle
                      cx={xModel(hoveredModel.day)}
                      cy={yOf(hoveredModel.score)}
                      r="4.2"
                      fill="var(--olive)"
                      stroke="var(--bg)"
                      strokeWidth="1.8"
                    />
                  </g>
                )}
              </>
            )}
          </svg>
          {tab === "forecast" && scored.length === 0 && (
            <div className="plot-empty">
              No ready coffee in this period. Log a roast or schedule batches to
              preview freshness.
            </div>
          )}
        </div>

        <div className="freshness-readout">
          {tab === "forecast" ? (
            hoveredDay ? (
              hoveredDay.freshness !== null ? (
                <>
                  <strong>
                    {fmt(hoveredDay.date, {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    })}
                  </strong>{" "}
                  · {num(hoveredDay.freshness, 0)}% (
                  {freshnessLabel(hoveredDay.freshness)})
                  {hoveredDay.brewAge !== null &&
                    ` · ${num(hoveredDay.brewAge, 1)}d after rest`}
                </>
              ) : (
                <>
                  <strong>
                    {fmt(hoveredDay.date, {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    })}
                  </strong>{" "}
                  ·{" "}
                  <span className="danger">
                    {hoveredDay.short > 0
                      ? "Out of coffee (no ready beans)"
                      : "No ready coffee"}
                  </span>
                </>
              )
            ) : (
              "Hover or drag across the chart to inspect daily cup freshness. Terracotta dots on the baseline mark days with no ready coffee."
            )
          ) : hoveredModel ? (
            <>
              <strong>
                Day {hoveredModel.day} after rest (Week{" "}
                {num(hoveredModel.day / 7, 1)})
              </strong>{" "}
              · {num(hoveredModel.score, 1)}% (
              {freshnessLabel(hoveredModel.score)})
            </>
          ) : (
            "Hover or drag across the curve to inspect freshness from day 0 after resting through 14 weeks (98 days)."
          )}
        </div>
      </div>
    </dialog>
  );
}

export function Curve({ r }: { r: Roast }) {
  const [read, setRead] = useState<number>();
  if (!r.curve.length || !r.duration) return null;
  const max = Math.max(
    240,
    Math.ceil(Math.max(...r.curve.map((c) => c[1])) / 60) * 60,
  );
  const scaleX = (t: number) => (t / r.duration) * 460 + 37;
  const scaleY = (v: number, m: number) => 187 - (164 * v) / m;
  const dot = read === undefined ? undefined : r.curve[read];
  return (
    <div className="curve">
      <div className="heading">
        <h3>Roast curve</h3>
      </div>
      <div className="legend">
        <span>
          <i />
          Mean temp °C
        </span>
        <span>
          <i className="ror" />
          RoR °C/min
        </span>
      </div>
      <svg
        viewBox="0 0 536 221"
        role="img"
        aria-label="Temperature and rate of rise during heating"
        onPointerLeave={() => setRead(undefined)}
        onPointerMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          const t =
            ((((e.clientX - b.left) * 536) / b.width - 37) / 460) * r.duration;
          setRead(r.curve.findIndex((c) => c[0] >= t));
        }}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <path d={`M37 ${187 - i * 41}h460`} stroke="var(--rule)" />
            <text x={29} y={191 - i * 41} textAnchor="end">
              {(max * i) / 4}
            </text>
            <text x={505} y={191 - i * 41}>
              {i * 25}
            </text>
          </g>
        ))}
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <text
            key={i}
            x={scaleX((i * r.duration) / 5)}
            y="209"
            textAnchor="middle"
          >
            {time((i * r.duration) / 5)}
          </text>
        ))}
        {[1, 2].map((j) => (
          <polyline
            key={j}
            points={r.curve
              .map(
                (c) => scaleX(c[0]) + "," + scaleY(c[j], j === 1 ? max : 100),
              )
              .join(" ")}
            stroke={j === 1 ? "var(--olive)" : "var(--accent)"}
            strokeWidth={j === 1 ? 2.6 : 1.5}
            fill="none"
          />
        ))}
        {r.crack > 0 && (
          <g>
            <path
              d={`M${scaleX(r.crack)} 22v165`}
              stroke="var(--ink)"
              strokeDasharray="3,4"
            />
            <text x={scaleX(r.crack)} y={15} textAnchor="middle">
              FC
            </text>
          </g>
        )}
        {dot && <path d={`M${scaleX(dot[0])} 22v165`} stroke="var(--ink)" />}
      </svg>
      <small>
        {dot
          ? time(dot[0]) +
            "  ·  " +
            num(dot[1]) +
            " °C  ·  " +
            num(dot[2]) +
            " °C/min"
          : "Aligned heating samples only. Cooling excluded."}
      </small>
    </div>
  );
}
