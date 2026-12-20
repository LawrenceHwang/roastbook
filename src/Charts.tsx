import { useState } from "react";
import { ChevronDown, Info, SlidersHorizontal } from "lucide-react";
import {
  GRAMS_PER_LB,
  GRAMS_PER_OZ,
  fmt,
  num,
  time,
  weight,
  sum,
  type Simulation,
  type Roast,
  type Unit,
} from "./model";

export function Forecast({
  sim,
  unit = "metric",
  edit,
}: {
  sim: Simulation;
  unit?: Unit;
  edit?: () => void;
}) {
  const [range, setRange] = useState(14);
  const [focus, setFocus] = useState<number | null>(null);
  const days = sim.days.slice(0, range);
  const peak = Math.max(100, ...days.map((d) => d.ready + d.resting));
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
    short = sum(days.map((d) => d.short));
  const stock = days[0].green;
  const info = focus === null ? null : days[focus];
  return (
    <section className="forecast">
      <div className="heading">
        <h2>Supply forecast</h2>
        <div className="row">
          {edit && (
            <button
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
                setRange(+e.target.value);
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
      <div className="legend">
        <span>
          <i />
          Ready to brew
        </span>
        <span>
          <i className="rest" />
          Resting
        </span>
      </div>
      <div
        className="plot"
        onMouseLeave={() => setFocus(null)}
        onBlur={() => setFocus(null)}
        style={{ marginLeft: unit === "imperial" || max > 999 ? 56 : 39 }}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="gridline" style={{ bottom: i * 25 + "%" }}>
            <span>{weight(i * step, unit)}</span>
          </div>
        ))}
        {days.map((d, i) => (
          <button
            key={i}
            className={"bar " + (focus === i ? "selected" : "")}
            aria-label={
              fmt(d.date) +
              ", " +
              weight(d.ready, unit) +
              " ready, " +
              weight(d.resting, unit) +
              " resting, " +
              weight(d.short, unit) +
              " short"
            }
            onMouseEnter={() => setFocus(i)}
            onFocus={() => setFocus(i)}
            onClick={() => setFocus(i)}
          >
            <i
              className="rest"
              style={{ height: (d.resting / max) * 100 + "%" }}
            />
            <i style={{ height: (d.ready / max) * 100 + "%" }} />
            {i % Math.ceil(range / 7) === 0 && (
              <span
                className={
                  "tick " + ((i / Math.ceil(range / 7)) % 2 ? "odd" : "even")
                }
              >
                {fmt(d.date)}
              </span>
            )}
          </button>
        ))}
        {info && (
          <div
            className="tooltip"
            style={{
              left:
                "clamp(83px, " +
                ((focus! + 0.5) / range) * 100 +
                "%, 100% - 83px)",
            }}
          >
            <strong>
              {fmt(info.date, {
                weekday: "short",
                month: "short",
                day: "numeric",
              })}{" "}
              · day end
            </strong>
            <div>
              Ready <b>{weight(info.ready, unit)}</b>
            </div>
            <div>
              Resting <b>{weight(info.resting, unit)}</b>
            </div>
            <div>
              Used <b>{weight(info.consumed, unit)}</b>
            </div>
            {!!info.short && (
              <div>
                Uncovered <b>{weight(info.short, unit)}</b>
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
          {short > 0
            ? sim.nextReady &&
              days.every((d) => !d.short || d.date < sim.nextReady)
              ? weight(short, unit) +
                " needed before " +
                fmt(sim.nextReady) +
                " while your coffee rests."
              : weight(short, unit) +
                " of demand uncovered over " +
                range +
                " days."
            : "Your plan covers all " + range + " days."}{" "}
          {stock === null && "Assumes enough green beans."}
        </span>
      </div>
    </section>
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
