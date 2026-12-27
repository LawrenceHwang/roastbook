import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import {
  X,
  Plus,
  Upload,
  Download,
  Trash2,
  Pencil,
  Coffee,
  ArrowRight,
  AlertTriangle,
} from "lucide-react";
import {
  LIMITS,
  fromGrams,
  round,
  add,
  daily,
  dailyFor,
  estimateRoastedWeight,
  fmt,
  loss,
  num,
  output,
  readyOn,
  schema,
  stock,
  sum,
  time,
  toGrams,
  unitSymbol,
  updatePlan,
  validatePlan,
  weeklyNeed,
  weight,
  weightFactor,
  type ConsumptionMode,
  type PlanValidation,
  type State,
  type Roast,
  type Lot,
  type Delivery,
  type Plan,
  type Simulation,
  type Unit,
  type WeightScale,
} from "./model";
import {
  analyzeKlogBatch,
  applyKlogBatch,
  findDuplicateRoast,
  parseKlog,
  type KlogImportItem,
} from "./klog";
import { Curve } from "./Charts";

type Field = { label: string; children: ReactNode; wide?: boolean };
export function Label({ label, children, wide }: Field) {
  return (
    <label className={wide ? "wide" : ""}>
      {label}
      {children}
    </label>
  );
}
type Numeric = {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  step?: number;
  invalid?: boolean;
};
export function NumberBox({
  label,
  value,
  onChange,
  min = 0,
  max = 1000000,
  step = 0.1,
  invalid,
}: Numeric) {
  return (
    <Label label={label}>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        required
        aria-invalid={invalid || undefined}
        value={Number.isNaN(value) ? "" : value}
        onChange={(e) => onChange(e.target.valueAsNumber)}
      />
    </Label>
  );
}
function WeightInput({
  value,
  unit,
  scale = "small",
  min = 0,
  max,
  onChange,
  inputRef,
  invalid,
  required = true,
  placeholder,
}: {
  value: number;
  unit: Unit;
  scale?: WeightScale;
  min?: number;
  max: number;
  onChange: (grams: number) => void;
  inputRef?: Ref<HTMLInputElement>;
  invalid?: boolean;
  required?: boolean;
  placeholder?: string;
}) {
  const factor = weightFactor(unit, scale);
  const step = unit === "metric" ? 0.1 : 0.01;
  const maxDisplay =
    unit === "metric" ? max : Math.floor((max / factor) * 100) / 100;
  const minDisplay =
    unit === "metric"
      ? min
      : min > 0
        ? Math.max(0.01, Math.ceil((min / factor) * 100) / 100)
        : 0;
  const format = (g: number) =>
    Number.isFinite(g) ? String(fromGrams(g, unit, scale)) : "";
  const [text, setText] = useState(() => format(value));
  const lastUnit = useRef(unit);
  useEffect(() => {
    const unitChanged = lastUnit.current !== unit;
    lastUnit.current = unit;
    if (unitChanged) {
      setText(format(value));
      return;
    }
    const parsed = text.trim() === "" ? NaN : Number(text);
    const tolerance = unit === "metric" ? 0.001 : 0.006 * factor;
    const matches =
      (Number.isNaN(value) && Number.isNaN(parsed)) ||
      (Number.isFinite(value) &&
        Number.isFinite(parsed) &&
        Math.abs(toGrams(parsed, unit, scale) - value) < tolerance);
    if (!matches) setText(format(value));
  }, [value, unit, scale, factor]);
  return (
    <input
      ref={inputRef}
      type="number"
      min={minDisplay}
      max={maxDisplay}
      step={step}
      required={required}
      placeholder={placeholder}
      aria-invalid={invalid || undefined}
      value={text}
      onChange={(e) => {
        const next = e.target.value;
        setText(next);
        onChange(
          next.trim() === "" ? NaN : toGrams(e.target.valueAsNumber, unit, scale),
        );
      }}
    />
  );
}
export function WeightBox({
  label,
  value,
  unit,
  scale = "small",
  min = 0,
  max,
  onChange,
  invalid,
  required = true,
  placeholder,
}: {
  label: string;
  value: number;
  unit: Unit;
  scale?: WeightScale;
  min?: number;
  max: number;
  onChange: (grams: number) => void;
  invalid?: boolean;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <Label label={`${label} (${unitSymbol(unit, scale)})`}>
      <WeightInput
        value={value}
        unit={unit}
        scale={scale}
        min={min}
        max={max}
        onChange={onChange}
        invalid={invalid}
        required={required}
        placeholder={placeholder}
      />
    </Label>
  );
}
export function Lots({
  s,
  value,
  set,
}: {
  s: State;
  value: string;
  set: (id: string) => void;
}) {
  return (
    <Label label="Coffee lot" wide>
      <select value={value} onChange={(e) => set(e.target.value)}>
        {s.lots.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name} · {l.process}
          </option>
        ))}
      </select>
    </Label>
  );
}
export function PlanFields({
  s,
  p,
  set,
  validation: providedValidation,
}: {
  s: State;
  p: Plan;
  set: (p: Plan) => void;
  validation?: PlanValidation;
}) {
  const validation = providedValidation ?? validatePlan(p, s.unit);
  const bad = (field: string) => validation.fields.has(field);
  const change = (id: keyof Plan) => (n: number) => set({ ...p, [id]: n });
  const focusNext = useRef(false);
  const lastBrew = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusNext.current) {
      focusNext.current = false;
      lastBrew.current?.focus();
      lastBrew.current?.select();
    }
  }, [p.brews.length]);
  const setBrew = (index: number, value: number) =>
    set({ ...p, brews: p.brews.map((n, i) => (i === index ? value : n)) });
  const addBrew = () => {
    if (p.brews.length >= LIMITS.maxBrews) return;
    focusNext.current = true;
    set({ ...p, brews: [...p.brews, 0] });
  };
  const removeBrew = (index: number) => {
    if (p.brews.length <= 1) return;
    set({ ...p, brews: p.brews.filter((_, i) => i !== index) });
  };
  const weeklyMode = p.consumptionMode === "weekly";
  const rawDaily = sum(p.brews);
  const baseDaily = Number.isFinite(rawDaily)
    ? Math.min(LIMITS.maxDailyUsage, Math.max(0, round(rawDaily)))
    : 0;
  const dayAmounts =
    p.dailyByDay && p.dailyByDay.length === 7
      ? p.dailyByDay
      : Array<number>(7).fill(baseDaily);
  const setMode = (mode: ConsumptionMode) => {
    if (mode === p.consumptionMode) return;
    if (mode === "weekly") {
      set({
        ...p,
        consumptionMode: "weekly",
        dailyByDay:
          p.dailyByDay && p.dailyByDay.length === 7
            ? p.dailyByDay
            : Array<number>(7).fill(baseDaily),
      });
    } else {
      set({ ...p, consumptionMode: "daily" });
    }
  };
  const setDayAmount = (dayIndex: number, value: number) => {
    set({
      ...p,
      consumptionMode: "weekly",
      dailyByDay: dayAmounts.map((n, k) => (k === dayIndex ? value : n)),
    });
  };
  const multi = p.brews.length > 1;
  const smallUnit = unitSymbol(s.unit, "small");
  const consumptionValid = weeklyMode
    ? !dayAmounts.some((_, j) => bad(`daily-${j}`))
    : !p.brews.some((_, i) => bad(`brew-${i}`));
  return (
    <>
      <div className="heading subhead">
        <h3>Daily consumption</h3>
        {!weeklyMode && (
          <button
            type="button"
            className="link"
            onClick={addBrew}
            disabled={p.brews.length >= LIMITS.maxBrews}
          >
            <Plus />
            Add brew
          </button>
        )}
      </div>
      <div
        className="mode-toggle"
        role="group"
        aria-label="Consumption schedule mode"
      >
        <button
          type="button"
          aria-pressed={!weeklyMode}
          onClick={() => setMode("daily")}
        >
          Every day
        </button>
        <button
          type="button"
          aria-pressed={weeklyMode}
          onClick={() => setMode("weekly")}
        >
          By day of week
        </button>
      </div>
      {weeklyMode ? (
        <>
          <div className="week-dose">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d, i) => {
              const j = (i + 1) % 7;
              return (
                <Label label={`${d} (${smallUnit})`} key={d}>
                  <WeightInput
                    value={dayAmounts[j]}
                    unit={s.unit}
                    min={0}
                    max={LIMITS.maxDailyUsage}
                    invalid={bad(`daily-${j}`)}
                    onChange={(v) => setDayAmount(j, v)}
                  />
                </Label>
              );
            })}
          </div>
          {consumptionValid && Number.isFinite(weeklyNeed(p)) && (
            <div className="brew-total">
              Total: {weight(weeklyNeed(p), s.unit)} / week · avg{" "}
              {weight(daily(p), s.unit)} / day
            </div>
          )}
        </>
      ) : (
        <>
          <div className="fields">
            {p.brews.map((grams, i) => (
              <label className={multi ? "" : "wide"} key={i}>
                <span className="field-head">
                  <span>
                    {multi
                      ? `Brew ${i + 1} (${smallUnit})`
                      : `Daily total (${smallUnit})`}
                  </span>
                  {multi && (
                    <button
                      type="button"
                      className="remove-brew"
                      aria-label={`Remove brew ${i + 1}`}
                      onClick={() => removeBrew(i)}
                    >
                      <X />
                    </button>
                  )}
                </span>
                <WeightInput
                  inputRef={i === p.brews.length - 1 ? lastBrew : undefined}
                  value={grams}
                  unit={s.unit}
                  min={0}
                  max={LIMITS.maxBrewGrams}
                  invalid={bad(`brew-${i}`)}
                  onChange={(v) => setBrew(i, v)}
                />
              </label>
            ))}
          </div>
          {multi && consumptionValid && Number.isFinite(daily(p)) && (
            <div className="brew-total">
              Total: {weight(daily(p), s.unit)} / day
            </div>
          )}
        </>
      )}
      <h3>Roast settings</h3>
      <div className="fields">
        <Lots s={s} value={p.lot} set={(lot) => set({ ...p, lot })} />
        <WeightBox
          label="Green per batch"
          value={p.green}
          unit={s.unit}
          min={0.1}
          max={LIMITS.maxBatchGreen}
          invalid={bad("green")}
          onChange={change("green")}
        />
        <NumberBox
          label="Weight loss (%)"
          value={p.loss}
          max={LIMITS.maxLossPct}
          step={0.001}
          invalid={bad("loss")}
          onChange={change("loss")}
        />
        <NumberBox
          label="Rest (days)"
          min={0}
          max={LIMITS.maxRestDays}
          step={1}
          value={p.rest}
          invalid={bad("rest")}
          onChange={change("rest")}
        />
        <NumberBox
          label="Restock lead (days)"
          min={0}
          max={LIMITS.maxLeadDays}
          step={1}
          value={p.lead}
          invalid={bad("lead")}
          onChange={change("lead")}
        />
      </div>
      <h3>Weekly batches</h3>
      <div className="week">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d, i) => {
          const j = (i + 1) % 7;
          return (
            <Label label={d} key={d}>
              <input
                type="number"
                min={0}
                max={LIMITS.maxBatchesPerDay}
                step={1}
                required
                aria-invalid={bad(`batch-${j}`) || undefined}
                value={Number.isNaN(p.days[j]) ? "" : p.days[j]}
                onChange={(e) =>
                  set({
                    ...p,
                    days: p.days.map((n, k) =>
                      k === j ? e.target.valueAsNumber : n,
                    ),
                  })
                }
              />
            </Label>
          );
        })}
      </div>
      <div className="plan-slot">
        {validation.valid ? (
          <div className="summary">
            {weight(sum(p.days) * output(p), s.unit)} roasted ·{" "}
            {weight(weeklyNeed(p), s.unit)} needed per week
          </div>
        ) : (
          <div className="field-errors" role="alert">
            {validation.errors.map((msg) => (
              <p key={msg}>{msg}</p>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
export type Panel =
  | { kind: "roast"; roast?: Roast; date?: string }
  | { kind: "details"; roast?: Roast }
  | { kind: "beans"; lot?: Lot }
  | { kind: "delivery"; lot?: Lot; entry?: Delivery }
  | { kind: "use"; date?: string }
  | { kind: "settings" | "plan" };
type Props = {
  demo: boolean;
  s: State;
  today: string;
  sim: Simulation;
  panel: Panel;
  open: (p: Panel | null) => void;
  save: (s: State, message: string) => void;
  notify?: (message: string) => void;
};
const parseTime = (t: string) => {
  const clean = t.trim();
  if (!clean) return 0;
  if (!/^\d{1,3}:[0-5]\d$/.test(clean))
    throw Error("Enter times as minutes and seconds, for example 5:49.");
  const [m, s] = clean.split(":").map(Number);
  const total = 60 * m + s;
  if (total > LIMITS.maxDurationSec)
    throw Error("Roast times must be 120:00 or less.");
  return total;
};
export default function Forms({
  demo,
  s,
  today,
  sim,
  panel,
  open,
  save,
  notify,
}: Props) {
  const existing =
    panel.kind === "roast" || panel.kind === "details"
      ? panel.roast
      : undefined;
  const editing = panel.kind === "beans" ? panel.lot : undefined;
  const delivery = panel.kind === "delivery" ? panel.entry : undefined;
  const [error, setError] = useState("");
  const [pending, setPending] = useState<{
    label: string;
    action: () => void;
  }>();
  const [p, setP] = useState(s.plan);
  const [lot, setLot] = useState<Lot>(
    editing ?? {
      id: crypto.randomUUID(),
      name: "",
      process: "Washed",
      opening: 0,
    },
  );
  const [onHand, setOnHand] = useState<number>(
    editing ? (stock(s, editing) ?? NaN) : NaN,
  );
  const [entry, setEntry] = useState<Delivery>(
    delivery ?? {
      id: crypto.randomUUID(),
      amount: 1000,
      date: today,
      lot: panel.kind === "delivery" && panel.lot ? panel.lot.id : p.lot,
    },
  );
  const initialDate =
    (panel.kind === "use" || (panel.kind === "roast" && !existing)) &&
    panel.date &&
    panel.date <= today
      ? panel.date
      : today;
  const [date, setDate] = useState(initialDate);
  const estimateFor = (d: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(d) ? dailyFor(p, d) : daily(p);
  const [use, setUse] = useState(
    s.usage[initialDate] ?? estimateFor(initialDate),
  );
  const [r, setR] = useState<Roast>(
    existing
      ? panel.kind === "roast" && existing.estimated
        ? { ...existing, out: NaN }
        : existing
      : {
          id: Math.max(0, ...s.roasts.map((r) => r.id)) + 1,
          lot: p.lot,
          green: p.green,
          out: NaN,
          date: initialDate,
          profile: s.roasts.at(-1)?.profile ?? "Standard",
          level: s.roasts.at(-1)?.level ?? 2,
          notes: "",
          duration: 0,
          crack: 0,
          rest: p.rest,
          curve: [],
        },
  );
  const [crack, setCrack] = useState(r.crack ? time(r.crack) : "");
  const [end, setEnd] = useState(r.duration ? time(r.duration) : "");
  const [imported, setImported] = useState("");
  const [batchItems, setBatchItems] = useState<KlogImportItem[] | null>(null);
  const [batchLot, setBatchLot] = useState(p.lot);
  const [batchRest, setBatchRest] = useState(p.rest);
  const [overrideKeys, setOverrideKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const [singleDup, setSingleDup] = useState<{
    matchId: number;
    reason: "id" | "match";
  } | null>(null);
  const [singleOverride, setSingleOverride] = useState(false);
  const overrideAllRef = useRef<HTMLInputElement>(null);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  const dupItems = batchItems
    ? batchItems.filter((item) => item.status === "duplicate")
    : [];
  const overriddenDupCount = dupItems.filter((item) =>
    overrideKeys.has(item.key),
  ).length;
  useEffect(() => {
    if (!overrideAllRef.current) return;
    overrideAllRef.current.indeterminate =
      overriddenDupCount > 0 && overriddenDupCount < dupItems.length;
  }, [overriddenDupCount, dupItems.length]);
  const close = () => open(null);
  const commit = (next: State, msg: string) => {
    const result = schema.safeParse(next);
    if (!result.success)
      throw Error("Check the dates, values and required fields.");
    save(result.data, msg);
  };
  const chooseFile = async (file?: File) => {
    if (!file) return;
    setError("");
    try {
      if (file.size > 15000000) throw Error("Choose a file under 15 MB.");
      const raw = await file.text();
      if (panel.kind === "settings") {
        const restored = schema.parse(JSON.parse(raw));
        if (
          [...restored.roasts, ...restored.deliveries].some(
            (a) => a.date > today,
          ) ||
          restored.start > today
        )
          throw Error("Future dates");
        setPending({
          label:
            "Replace local data with " +
            restored.roasts.length +
            " roasts and " +
            restored.lots.length +
            " lots?",
          action: () => commit(restored, "Backup restored"),
        });
      } else {
        const data = parseKlog(raw);
        if (!existing) {
          const dup = findDuplicateRoast(s, data);
          if (dup) {
            const prev = dup.roast;
            const nextGreen = data.green ?? prev.green;
            const keepOut =
              !prev.estimated && prev.out > 0 && prev.out <= nextGreen;
            setR({
              ...prev,
              ...data,
              id: prev.id,
              green: nextGreen,
              out: keepOut ? prev.out : NaN,
              lot: prev.lot,
              rest: prev.rest,
              notes: prev.notes,
              date: data.date ?? prev.date,
            });
            setSingleDup({ matchId: prev.id, reason: dup.reason });
            setSingleOverride(false);
          } else {
            setR({ ...r, ...data });
            setSingleDup(null);
            setSingleOverride(false);
          }
        } else {
          setR({ ...r, ...data });
        }
        setBatchItems(null);
        setOverrideKeys(new Set());
        setCrack(data.crack ? time(data.crack) : "");
        setEnd(time(data.duration));
        setImported(file.name);
      }
    } catch {
      setError(
        panel.kind === "settings"
          ? "Select a valid Roastbook JSON backup without future entries."
          : "Could not read this log. Choose a completed Kaffelogic .klog file.",
      );
    }
  };
  const chooseRoastFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (fileList.length === 1) {
      await chooseFile(fileList[0]);
      return;
    }
    setError("");
    const files = Array.from(fileList);
    const loaded = await Promise.all(
      files.map(async (file) => {
        if (file.size > 15000000) {
          return { name: file.name, error: "File exceeds 15 MB limit." };
        }
        try {
          return { name: file.name, content: await file.text() };
        } catch {
          return { name: file.name, error: "Could not read this file." };
        }
      }),
    );
    const items = analyzeKlogBatch(loaded, s, today);
    setBatchItems(items);
    setOverrideKeys(new Set());
    setSingleDup(null);
    setSingleOverride(false);
    setImported("");
  };
  const inputFile = (backup = false) =>
    demo ? null : (
      <label className="outline file">
        <Upload />
        {backup ? "Restore backup" : "Import .klog"}
        <input
          type="file"
          accept={backup ? ".json" : ".klog"}
          multiple={!backup && panel.kind === "roast" && !existing}
          onChange={(e) => {
            if (!backup && panel.kind === "roast" && !existing) {
              chooseRoastFiles(e.target.files);
            } else {
              chooseFile(e.target.files?.[0]);
            }
            e.target.value = "";
          }}
        />
      </label>
    );
  const confirmRemove = (label: string, action: () => void) => (
    <button
      type="button"
      className="link danger"
      onClick={() => setPending({ label, action })}
    >
      <Trash2 /> Delete
    </button>
  );
  const dateField = (
    value: string,
    set: (v: string) => void,
    label = "Date",
    min = "1900-01-01",
  ) => (
    <Label label={label}>
      <input
        type="date"
        min={min}
        max={today}
        value={value}
        required
        onChange={(e) => set(e.target.value)}
      />
    </Label>
  );
  let title = "",
    body: ReactNode = null,
    submit = "",
    submitDisabled = false,
    submitNoValidate = false,
    remove: ReactNode = null,
    action = () => {};
  switch (panel.kind) {
    case "plan": {
      const planCheck = validatePlan(p, s.unit);
      title = "Edit plan";
      submit = "Save plan";
      body = <PlanFields s={s} p={p} set={setP} validation={planCheck} />;
      action = () => {
        if (!planCheck.valid) throw Error(planCheck.errors[0]);
        commit(updatePlan(s, p, today), "Plan updated");
      };
      break;
    }
    case "use":
      title = "Log consumption";
      submit = "Save consumption";
      body = (
        <>
          <p>
            Enter the total used for this day. This replaces the{" "}
            {weight(estimateFor(date), s.unit)} daily estimate. Enter 0 for a
            day off.
          </p>
          <div className="fields">
            {dateField(
              date,
              (d) => {
                setDate(d);
                setUse(s.usage[d] ?? estimateFor(d));
              },
              "Date",
            )}
            <WeightBox
              label="Coffee used"
              value={use}
              unit={s.unit}
              max={LIMITS.maxDailyUsage}
              onChange={setUse}
            />
          </div>
          <small>
            {date < s.start
              ? "Before journal start date — recorded in history only. "
              : ""}
            Ready batches are used oldest first. Any excess is counted as coffee
            from outside the log.
          </small>
        </>
      );
      if (s.usage[date] !== undefined)
        remove = (
          <button
            type="button"
            className="link"
            onClick={() => {
              const usage = { ...s.usage };
              delete usage[date];
              commit({ ...s, usage }, "Daily estimate restored");
            }}
          >
            Use estimate
          </button>
        );
      action = () =>
        commit(
          { ...s, usage: { ...s.usage, [date]: use } },
          "Consumption saved",
        );
      break;
    case "delivery":
      title = delivery ? "Edit restock" : "Restock beans";
      submit = delivery ? "Save changes" : "Add stock";
      body = (
        <>
          <p>
            Enter the green beans received. This amount is added to the current
            balance.
          </p>
          <div className="fields">
            <Lots
              s={s}
              value={entry.lot}
              set={(lot) => setEntry({ ...entry, lot })}
            />
            {dateField(
              entry.date,
              (date) => setEntry({ ...entry, date }),
              "Received",
            )}
            <WeightBox
              label="Added weight"
              value={entry.amount}
              unit={s.unit}
              scale="large"
              min={0.1}
              max={LIMITS.maxDelivery}
              onChange={(amount) => setEntry({ ...entry, amount })}
            />
          </div>
          {s.lots.find((l) => l.id === entry.lot)?.opening === null && (
            <small>
              Opening stock is unset. This delivery will start the balance at{" "}
              {weight(entry.amount > 0 ? entry.amount : 0, s.unit)}.
            </small>
          )}
        </>
      );
      if (delivery)
        remove = confirmRemove(
          "Delete this restock and subtract it from inventory?",
          () =>
            commit(
              {
                ...s,
                deliveries: s.deliveries.filter((e) => e.id !== entry.id),
              },
              "Restock deleted",
            ),
        );
      action = () =>
        commit(
          {
            ...s,
            lots: s.lots.map((l) =>
              l.id === entry.lot && l.opening === null
                ? { ...l, opening: -stock(s, { ...l, opening: 0 })! }
                : l,
            ),
            deliveries: [
              ...s.deliveries.filter((e) => e.id !== entry.id),
              entry,
            ],
          },
          "Inventory updated",
        );
      break;
    case "beans":
      title = editing ? "Edit coffee lot" : "New coffee lot";
      submit = editing ? "Save lot" : "Add lot";
      body = (
        <>
          <div className="fields">
            <Label label="Coffee name" wide>
              <input
                required
                maxLength={150}
                value={lot.name}
                placeholder="e.g. Ethiopia Guji"
                onChange={(e) => setLot({ ...lot, name: e.target.value })}
              />
            </Label>
            <Label label="Process">
              <input
                required
                maxLength={150}
                value={lot.process}
                onChange={(e) => setLot({ ...lot, process: e.target.value })}
              />
            </Label>
            <WeightBox
              label="On hand now"
              value={onHand}
              unit={s.unit}
              scale="large"
              max={LIMITS.maxStock}
              onChange={setOnHand}
            />
          </div>
          <small>
            Use the weight left after all logged roasts. New roasts will
            automatically deduct their green weight.
          </small>
        </>
      );
      if (
        editing &&
        p.lot !== lot.id &&
        ![...s.roasts, ...s.deliveries].some((e) => e.lot === lot.id)
      )
        remove = confirmRemove("Remove this empty lot?", () =>
          commit(
            { ...s, lots: s.lots.filter((l) => l.id !== lot.id) },
            "Lot removed",
          ),
        );
      action = () => {
        if (!lot.name.trim() || !lot.process.trim())
          throw Error("Enter both a coffee name and process.");
        const updated = {
          ...lot,
          opening: round(onHand - stock(s, { ...lot, opening: 0 })!),
        };
        commit(
          {
            ...s,
            lots: editing
              ? s.lots.map((l) => (l.id === lot.id ? updated : l))
              : [...s.lots, updated],
          },
          "Coffee lot saved",
        );
      };
      break;
    case "roast": {
      if (batchItems && !existing) {
        const newCount = batchItems.filter((i) => i.status === "new").length;
        const selDupCount = batchItems.filter(
          (i) => i.status === "selection-duplicate",
        ).length;
        const errorCount = batchItems.filter((i) => i.status === "error").length;
        const skippedCount =
          dupItems.length - overriddenDupCount + selDupCount;
        const willApplyCount = newCount + overriddenDupCount;
        const allDupsChecked =
          dupItems.length > 0 && overriddenDupCount === dupItems.length;
        const dupIdsLabel = dupItems
          .map((i) => "#" + i.matchId)
          .join(", ");

        const toggleOverride = (itemKey: string, checked: boolean) => {
          setOverrideKeys((prev) => {
            const next = new Set(prev);
            if (checked) next.add(itemKey);
            else next.delete(itemKey);
            return next;
          });
        };
        const toggleAllOverrides = (checked: boolean) => {
          setOverrideKeys(
            checked ? new Set(dupItems.map((i) => i.key)) : new Set(),
          );
        };

        title = "Import roasts";
        submit =
          willApplyCount > 0
            ? newCount === 0 && overriddenDupCount > 0
              ? `Override ${overriddenDupCount} ${overriddenDupCount === 1 ? "roast" : "roasts"}`
              : `Import ${willApplyCount} ${willApplyCount === 1 ? "roast" : "roasts"}`
            : skippedCount > 0
              ? "Skip & close"
              : "Nothing to import";
        submitDisabled = willApplyCount === 0 && skippedCount === 0;
        submitNoValidate = willApplyCount === 0 && skippedCount > 0;

        body = (
          <>
            <div className="row upload batch-upload">
              {inputFile()}
              <small>
                {batchItems.length} files selected
              </small>
              <button
                type="button"
                className="link batch-back"
                onClick={() => {
                  setBatchItems(null);
                  setOverrideKeys(new Set());
                  setError("");
                }}
              >
                Back to manual
              </button>
            </div>

            {newCount > 0 && (
              <div className="fields batch-defaults">
                <Lots s={s} value={batchLot} set={setBatchLot} />
                <NumberBox
                  label="Rest for new roasts (days)"
                  value={batchRest}
                  min={0}
                  max={LIMITS.maxRestDays}
                  step={1}
                  onChange={setBatchRest}
                />
              </div>
            )}

            {dupItems.length > 0 && (
              <div className="dup-banner" role="alert">
                <div className="dup-banner-head">
                  <AlertTriangle size={16} />
                  <strong>
                    {dupItems.length}{" "}
                    {dupItems.length === 1
                      ? "duplicate detected"
                      : "duplicates detected"}{" "}
                    ({dupIdsLabel})
                  </strong>
                </div>
                <p>
                  Duplicates are skipped by default. Check Override to replace
                  roaster data (date, profile, level, green weight, curve) while
                  keeping existing lot, weighed output, rest days, and notes.
                </p>
                <label className="dup-check">
                  <input
                    ref={overrideAllRef}
                    type="checkbox"
                    checked={allDupsChecked}
                    onChange={(e) => toggleAllOverrides(e.target.checked)}
                  />
                  <span>
                    Override existing{" "}
                    {dupItems.length === 1 ? "duplicate" : "duplicates"} (
                    {dupItems.length})
                  </span>
                </label>
              </div>
            )}

            <ul className="batch-list" aria-label="Selected .klog files">
              {batchItems.map((item) => {
                const isDup = item.status === "duplicate";
                const isOverriding = isDup && overrideKeys.has(item.key);
                const prev = item.matchId
                  ? s.roasts.find((b) => b.id === item.matchId)
                  : undefined;
                const prevLot = prev
                  ? s.lots.find((l) => l.id === prev.lot)
                  : undefined;
                const green = item.parsed?.green ?? prev?.green ?? s.plan.green;
                const est =
                  item.status === "new" && item.parsed
                    ? estimateRoastedWeight(s, {
                        lot: batchLot,
                        profile: item.parsed.profile,
                        level: item.parsed.level,
                        green,
                      })
                    : null;
                return (
                  <li
                    key={item.key}
                    className={
                      "batch-item " +
                      item.status +
                      (isOverriding ? " overriding" : "")
                    }
                  >
                    <div className="batch-item-main">
                      <div className="batch-item-top">
                        {item.assignedId !== undefined && (
                          <span className="mono batch-tag">
                            #{item.assignedId}
                          </span>
                        )}
                        <strong>{item.fileName}</strong>
                        <span
                          className={
                            "batch-badge " +
                            (item.status === "new"
                              ? "new"
                              : item.status === "error"
                                ? "err"
                                : isOverriding
                                  ? "override"
                                  : "skip")
                          }
                        >
                          {item.status === "new"
                            ? "New"
                            : item.status === "error"
                              ? "Error"
                              : item.status === "selection-duplicate"
                                ? "Skipped · in batch"
                                : isOverriding
                                  ? "Will override"
                                  : "Will skip"}
                        </span>
                      </div>
                      {item.status === "error" ? (
                        <small className="danger">{item.error}</small>
                      ) : (
                        <>
                          <small>
                            {item.parsed!.date
                              ? fmt(item.parsed!.date, { dateStyle: "medium" })
                              : "No date (uses today)"}{" "}
                            · {item.parsed!.profile} · {item.parsed!.level} ·{" "}
                            {weight(green, s.unit)}
                            {est && ` → ~${weight(est.out, s.unit)}`}
                          </small>
                          {item.status === "selection-duplicate" && (
                            <small className="dup-note">
                              Same roast as {item.duplicateOf} in this
                              selection.
                            </small>
                          )}
                          {isDup && prev && (
                            <small className="dup-note">
                              {item.matchReason === "match"
                                ? `Matches existing batch #${prev.id}: `
                                : "Existing: "}
                              {fmt(prev.date, { dateStyle: "medium" })} ·{" "}
                              {prevLot?.name} · {prev.profile} ·{" "}
                              {weight(prev.green, s.unit)} →{" "}
                              {prev.estimated ? "~" : ""}
                              {weight(prev.out, s.unit)}
                            </small>
                          )}
                        </>
                      )}
                    </div>
                    {isDup && (
                      <label className="dup-row-check">
                        <input
                          type="checkbox"
                          checked={isOverriding}
                          onChange={(e) =>
                            toggleOverride(item.key, e.target.checked)
                          }
                        />
                        <span>Override</span>
                      </label>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="summary batch-summary">
              {[
                newCount > 0 && `${newCount} new`,
                overriddenDupCount > 0 && `${overriddenDupCount} override`,
                skippedCount > 0 && `${skippedCount} skipped`,
                errorCount > 0 && `${errorCount} invalid`,
              ]
                .filter(Boolean)
                .join(" · ") || "No files ready to import"}
            </div>
            {newCount > 0 && (
              <small className="batch-hint">
                Roasted weights for new roasts are estimated (marked ~) from
                your history or plan default. Click any saved batch later to
                record weighed output or tasting notes.
              </small>
            )}
          </>
        );

        action = () => {
          if (willApplyCount === 0) {
            if (skippedCount > 0) {
              notify?.(
                `Skipped ${skippedCount} duplicate ${skippedCount === 1 ? "roast" : "roasts"}`,
              );
              close();
            }
            return;
          }
          if (
            newCount > 0 &&
            (!Number.isInteger(batchRest) ||
              batchRest < 0 ||
              batchRest > LIMITS.maxRestDays)
          ) {
            throw Error(
              `Rest days must be a whole number from 0 to ${LIMITS.maxRestDays}.`,
            );
          }
          const result = applyKlogBatch(s, batchItems, {
            lot: batchLot,
            rest: batchRest,
            today,
            overrideKeys,
          });
          const msgParts: string[] = [];
          if (result.added > 0) {
            msgParts.push(
              `Imported ${result.added} ${result.added === 1 ? "roast" : "roasts"}`,
            );
          }
          if (result.overridden > 0) {
            msgParts.push(
              result.added > 0
                ? `overrode ${result.overridden}`
                : `Overrode ${result.overridden} ${result.overridden === 1 ? "roast" : "roasts"}`,
            );
          }
          if (result.skipped > 0) {
            msgParts.push(`skipped ${result.skipped}`);
          }
          commit(result.state, msgParts.join(" · ") || "Import complete");
        };
        break;
      }

      const activeSingleDup =
        !existing &&
        singleDup &&
        (singleDup.reason === "match" || r.id === singleDup.matchId)
          ? s.roasts.find((b) => b.id === singleDup.matchId)
          : undefined;
      const activeDupLot = activeSingleDup
        ? s.lots.find((l) => l.id === activeSingleDup.lot)
        : undefined;
      const hasGreen = r.green > 0 && r.green <= LIMITS.maxBatchGreen;
      const keepExistingEstimate =
        Boolean(existing?.estimated) &&
        r.green === existing!.green &&
        r.lot === existing!.lot &&
        r.level === existing!.level &&
        r.profile.trim().toLowerCase() ===
          existing!.profile.trim().toLowerCase();
      const estimate = hasGreen
        ? keepExistingEstimate
          ? {
              out: existing!.out,
              loss: round(loss(existing!)),
              source: "kept estimate",
            }
          : estimateRoastedWeight(s, {
              id: existing?.id ?? activeSingleDup?.id,
              lot: r.lot,
              profile: r.profile,
              level: r.level,
              green: r.green,
            })
        : null;
      const hasOut = !Number.isNaN(r.out);
      title = existing ? "Edit roast" : "Log roast";
      submit = existing
        ? "Save changes"
        : activeSingleDup
          ? singleOverride
            ? `Replace batch #${activeSingleDup.id}`
            : "Skip & close"
          : "Save roast";
      submitNoValidate = Boolean(activeSingleDup && !singleOverride);
      body = (
        <>
          <div className="row upload">
            {inputFile()}
            <small>
              {demo
                ? "Sample only. File imports are disabled."
                : imported ||
                  (existing
                    ? "Kaffelogic Nano 7 · optional"
                    : "Kaffelogic Nano 7 · select one or more")}
            </small>
          </div>
          {activeSingleDup && (
            <div className="dup-banner" role="alert">
              <div className="dup-banner-head">
                <AlertTriangle size={16} />
                <strong>
                  Duplicate batch #{activeSingleDup.id} already exists
                </strong>
              </div>
              <p>
                Existing: {fmt(activeSingleDup.date, { dateStyle: "medium" })} ·{" "}
                {activeDupLot?.name} · {activeSingleDup.profile} ·{" "}
                {weight(activeSingleDup.green, s.unit)} →{" "}
                {activeSingleDup.estimated ? "~" : ""}
                {weight(activeSingleDup.out, s.unit)}. Skipped by default unless
                you check Override below (or change the batch number).
              </p>
              <label className="dup-check">
                <input
                  type="checkbox"
                  checked={singleOverride}
                  onChange={(e) => setSingleOverride(e.target.checked)}
                />
                <span>Override existing batch #{activeSingleDup.id}</span>
              </label>
            </div>
          )}
          <div className="fields">
            <NumberBox
              label="Batch number"
              value={r.id}
              min={1}
              max={LIMITS.maxBatchId}
              step={1}
              onChange={(id) => setR({ ...r, id })}
            />
            {dateField(r.date, (date) => setR({ ...r, date }), "Roast date")}
            <Lots s={s} value={r.lot} set={(lot) => setR({ ...r, lot })} />
            <Label label="Profile" wide>
              <input
                required
                maxLength={LIMITS.maxTextLength}
                value={r.profile}
                onChange={(e) => setR({ ...r, profile: e.target.value })}
              />
            </Label>
            <WeightBox
              label="Green weight"
              value={r.green}
              unit={s.unit}
              min={0.1}
              max={LIMITS.maxBatchGreen}
              onChange={(green) => setR({ ...r, green })}
            />
            <WeightBox
              label="Roasted weight"
              value={r.out}
              unit={s.unit}
              min={0.1}
              max={
                r.green > 0
                  ? Math.min(r.green, LIMITS.maxBatchGreen)
                  : LIMITS.maxBatchGreen
              }
              required={false}
              placeholder={
                estimate ? `Est. ${weight(estimate.out, s.unit)}` : "Optional"
              }
              onChange={(out) => setR({ ...r, out })}
            />
            <NumberBox
              label="Roast level"
              value={r.level}
              max={LIMITS.maxRoastLevel}
              onChange={(level) => setR({ ...r, level })}
            />
            <NumberBox
              label="Rest (days)"
              value={r.rest}
              max={LIMITS.maxRestDays}
              step={1}
              onChange={(rest) => setR({ ...r, rest })}
            />
            <Label label="First crack">
              <input
                placeholder="m:ss"
                value={crack}
                onChange={(e) => setCrack(e.target.value)}
              />
            </Label>
            <Label label="Duration">
              <input
                placeholder="m:ss"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </Label>
            <Label label="Tasting notes" wide>
              <textarea
                rows={3}
                maxLength={LIMITS.maxNotesLength}
                placeholder="Sweetness, texture, finish…"
                value={r.notes}
                onChange={(e) => setR({ ...r, notes: e.target.value })}
              />
            </Label>
          </div>
          {hasGreen &&
            r.date &&
            r.rest >= 0 &&
            r.rest <= LIMITS.maxRestDays &&
            (hasOut && r.out > 0 && r.out <= r.green && Number.isFinite(loss(r)) ? (
              <div className="summary">
                {num(loss(r), 2)}% loss · Ready {fmt(add(r.date, r.rest))}
              </div>
            ) : !hasOut && estimate ? (
              <div className="summary">
                Est. {weight(estimate.out, s.unit)} (~{num(estimate.loss, 2)}%
                loss · {estimate.source}) · Ready {fmt(add(r.date, r.rest))}
              </div>
            ) : null)}
        </>
      );
      if (existing)
        remove = confirmRemove(
          "Delete batch #" + existing.id + " and restore its green weight?",
          () =>
            commit(
              { ...s, roasts: s.roasts.filter((b) => b.id !== existing.id) },
              "Roast deleted",
            ),
        );
      action = () => {
        if (activeSingleDup && !singleOverride) {
          notify?.(`Skipped duplicate batch #${activeSingleDup.id}`);
          close();
          return;
        }
        if (!r.profile.trim()) throw Error("Enter a roast profile name.");
        if (!hasGreen) throw Error("Enter a valid green weight.");
        if (hasOut && (r.out <= 0 || r.out > LIMITS.maxBatchGreen))
          throw Error(
            "Enter a valid roasted weight, or leave it blank to estimate.",
          );
        if (hasOut && r.out > r.green)
          throw Error("Roasted weight cannot exceed green weight.");
        const replaceId =
          existing?.id ?? (activeSingleDup && singleOverride ? activeSingleDup.id : undefined);
        const others = s.roasts.filter((b) => b.id !== replaceId);
        if (others.some((b) => b.id === r.id))
          throw Error("This batch number is already in the log.");
        const { estimated: _prevEst, ...restRoast } = r;
        const data: Roast = {
          ...restRoast,
          out: hasOut ? r.out : estimate!.out,
          ...(hasOut ? {} : { estimated: true }),
          crack: crack === time(r.crack) ? r.crack : parseTime(crack),
          duration: end === time(r.duration) ? r.duration : parseTime(end),
        };
        if (data.crack && data.crack >= data.duration)
          throw Error("First crack must be before roast end.");
        commit(
          { ...s, roasts: [...others, data] },
          activeSingleDup && singleOverride
            ? "Replaced batch #" + r.id
            : "Batch #" + r.id + " saved",
        );
      };
      break;
    }
    case "details": {
      const coffee = s.lots.find((l) => l.id === r.lot)!;
      title = "Batch #" + r.id;
      body = (
        <>
          <div className="coffee-name">
            <h3>{coffee.name}</h3>
            <span>
              {coffee.process} ·{" "}
              {fmt(r.date, { month: "long", day: "numeric", year: "numeric" })}
            </span>
          </div>
          <dl className="spec">
            {[
              ["Profile", r.profile + " · " + r.level],
              [
                "Green → roasted",
                weight(r.green, s.unit) +
                  " → " +
                  (r.estimated ? "~" : "") +
                  weight(r.out, s.unit) +
                  (r.estimated ? " (est.)" : ""),
              ],
              [
                "Loss",
                (r.estimated ? "~" : "") +
                  num(loss(r), 2) +
                  "%" +
                  (r.estimated ? " (est.)" : ""),
              ],
              ["Ready", fmt(readyOn(r)) + " · " + r.rest + "d rest"],
              ["Remaining", weight(sim.left.get(r.id) ?? 0, s.unit)],
              ["First crack", r.crack ? time(r.crack) : "—"],
              ["Duration", r.duration ? time(r.duration) : "—"],
              [
                "Development",
                r.crack
                  ? time(r.duration - r.crack) +
                    " · " +
                    num((1 - r.crack / r.duration) * 100) +
                    "%"
                  : "—",
              ],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <Curve r={r} />
          <h3>Tasting notes</h3>
          <p className="notes">{r.notes || "No tasting notes yet."}</p>
          <button
            type="button"
            className="outline"
            onClick={() => open({ kind: "roast", roast: r })}
          >
            <Pencil /> Edit roast
          </button>
        </>
      );
      break;
    }
    case "settings":
      title = "Settings & data";
      body = (
        <>
          <h3>Weight units</h3>
          <div className="unit-toggle full" role="group" aria-label="Weight units">
            {(
              [
                ["metric", "Metric (g / kg)"],
                ["imperial", "Imperial (oz / lb)"],
              ] as const
            ).map(([u, label]) => (
              <button
                key={u}
                type="button"
                aria-pressed={s.unit === u}
                onClick={() =>
                  s.unit !== u &&
                  commit(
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
          <h3>Roastbook</h3>
          <p>
            {demo
              ? "This sample journal uses fictional batches. It never reads or changes your saved journal. Reload to reset the sample."
              : "Dates use your device’s local time. Your data stays in this browser. Export a backup before changing browsers or clearing site data."}
          </p>
          <button
            type="button"
            className="link"
            onClick={() => open({ kind: "plan" })}
          >
            Consumption and roast plan <ArrowRight />
          </button>
          {!demo && (
            <>
              {" "}
              <h3>Backup</h3>
              <div className="row upload">
                <button
                  type="button"
                  className="outline"
                  onClick={() => {
                    const a = document.createElement("a");
                    a.download = "roastbook-" + today + ".json";
                    a.href = URL.createObjectURL(
                      new Blob([JSON.stringify(s)], {
                        type: "application/json",
                      }),
                    );
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
                  }}
                >
                  <Download /> Export JSON
                </button>
                {inputFile(true)}
              </div>
            </>
          )}
          <h3>Inventory rules</h3>
          <p>
            Each day since {fmt(s.start, { dateStyle: "medium" })}, your daily
            amount is deducted from rested batches, oldest first. Today’s
            estimate is deducted at day end unless you log consumption.
            Uncovered demand doesn’t carry over.
          </p>
          <p>
            Forecasts use the weekly schedule. Only logged roasts affect actual
            inventory. A lot with no opening balance is assumed to have enough
            beans until you set its stock.
          </p>
          <button
            className="link"
            type="button"
            onClick={() => open({ kind: "use" })}
          >
            <Coffee /> Log consumption
          </button>
        </>
      );
  }
  return (
    <dialog
      ref={ref}
      className={batchItems && !existing ? "batch-dialog" : undefined}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      aria-label={title}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            if (pending) pending.action();
            else action();
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <div className="heading modal-head">
          <h2>{title}</h2>
          <button
            type="button"
            aria-label="Close"
            className="icon"
            onClick={close}
          >
            <X />
          </button>
        </div>
        {pending ? <p>{pending.label}</p> : body}
        {error && (
          <p className="danger" role="alert">
            {error}
          </p>
        )}
        {(submit || pending) && (
          <footer>
            {!pending && remove}
            <button
              type="button"
              className="link"
              onClick={() => (pending ? setPending(undefined) : close())}
            >
              Cancel
            </button>
            <button
              className="primary"
              disabled={!pending && submitDisabled}
              formNoValidate={!pending && submitNoValidate}
            >
              {pending ? "Confirm" : submit}
            </button>
          </footer>
        )}
      </form>
    </dialog>
  );
}
