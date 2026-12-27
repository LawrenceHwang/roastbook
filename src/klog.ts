import {
  LIMITS,
  estimateRoastedWeight,
  localDay,
  type Roast,
  type State,
} from "./model.ts";

export type ParsedKlog = ReturnType<typeof parseKlog>;

export type DuplicateMatch = {
  roast: Roast;
  reason: "id" | "match";
};

export type KlogImportItem = {
  key: string;
  fileName: string;
  status: "new" | "duplicate" | "selection-duplicate" | "error";
  parsed?: ParsedKlog;
  assignedId?: number;
  matchId?: number;
  matchReason?: "id" | "match";
  duplicateOf?: string;
  error?: string;
};

function curvesMatch(a: number[][], b: number[][]): boolean {
  if (a.length !== b.length) return false;
  if (a.length === 0) return true;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].length !== b[i].length ||
      a[i][0] !== b[i][0] ||
      a[i][1] !== b[i][1] ||
      a[i][2] !== b[i][2]
    ) {
      return false;
    }
  }
  return true;
}

function sameRoastFingerprint(
  a: {
    date?: string;
    profile: string;
    level: number;
    duration: number;
    crack: number;
    curve: number[][];
  },
  b: {
    date?: string;
    profile: string;
    level: number;
    duration: number;
    crack: number;
    curve: number[][];
  },
): boolean {
  if (!a.date || !b.date || a.date !== b.date) return false;
  if (a.duration <= 0 || a.duration !== b.duration) return false;
  if (a.crack !== b.crack) return false;
  if (a.level !== b.level) return false;
  if (a.profile.trim().toLowerCase() !== b.profile.trim().toLowerCase())
    return false;
  if (a.curve.length > 0 && b.curve.length > 0)
    return curvesMatch(a.curve, b.curve);
  return true;
}

export function findDuplicateRoast(
  s: State,
  parsed: ParsedKlog,
): DuplicateMatch | undefined {
  if (parsed.id !== undefined) {
    const byId = s.roasts.find((r) => r.id === parsed.id);
    if (byId) return { roast: byId, reason: "id" };
  }
  const byFingerprint = s.roasts.find((r) => sameRoastFingerprint(r, parsed));
  if (byFingerprint) return { roast: byFingerprint, reason: "match" };
  return undefined;
}

function validateParsedKlog(
  data: ParsedKlog,
  today: string,
): string | undefined {
  if (data.date && data.date > today)
    return `Roast date (${data.date}) is in the future.`;
  if (data.date && data.date < "1900-01-01")
    return `Roast date (${data.date}) is out of range.`;
  if (data.id !== undefined && (!Number.isInteger(data.id) || data.id < 1 || data.id > LIMITS.maxBatchId))
    return `Batch #${data.id} is out of range.`;
  if (data.profile.trim().length === 0 || data.profile.trim().length > LIMITS.maxTextLength)
    return "Profile name is missing or too long.";
  if (data.level < 0 || data.level > LIMITS.maxRoastLevel)
    return `Roast level (${data.level}) is out of range.`;
  if (data.green !== undefined && (data.green <= 0 || data.green > LIMITS.maxBatchGreen))
    return `Green weight (${data.green}) is out of range.`;
  if (data.crack && data.crack >= data.duration)
    return "First crack must be before roast end.";
  if (data.curve.length > LIMITS.maxCurvePoints)
    return "Curve has too many data points.";
  return undefined;
}

export function analyzeKlogBatch(
  files: Array<{ name: string; content?: string; error?: string }>,
  s: State,
  today: string,
): KlogImportItem[] {
  const existingIds = new Set(s.roasts.map((r) => r.id));
  const claimedIds = new Set<number>();
  const claimedFingerprints: Array<{ fileName: string; parsed: ParsedKlog }> = [];
  const claimedIdFiles = new Map<number, string>();
  let nextAutoId = Math.max(0, ...existingIds) + 1;

  const allocId = () => {
    while (existingIds.has(nextAutoId) || claimedIds.has(nextAutoId)) {
      nextAutoId++;
    }
    const id = nextAutoId++;
    claimedIds.add(id);
    return id;
  };

  return files.map((file, index) => {
    const key = `${index}-${file.name}`;
    if (file.error || file.content === undefined) {
      return {
        key,
        fileName: file.name,
        status: "error",
        error: file.error ?? "Could not read this file.",
      };
    }

    let parsed: ParsedKlog;
    try {
      parsed = parseKlog(file.content);
    } catch {
      return {
        key,
        fileName: file.name,
        status: "error",
        error: "Not a completed Kaffelogic .klog file.",
      };
    }

    const validationError = validateParsedKlog(parsed, today);
    if (validationError) {
      return {
        key,
        fileName: file.name,
        status: "error",
        parsed,
        error: validationError,
      };
    }

    // Catch duplicates within the same uploaded selection first.
    if (parsed.id !== undefined && claimedIdFiles.has(parsed.id)) {
      return {
        key,
        fileName: file.name,
        status: "selection-duplicate",
        parsed,
        assignedId: parsed.id,
        duplicateOf: claimedIdFiles.get(parsed.id),
      };
    }
    const fpPrev = claimedFingerprints.find((prev) =>
      sameRoastFingerprint(prev.parsed, parsed),
    );
    if (fpPrev) {
      return {
        key,
        fileName: file.name,
        status: "selection-duplicate",
        parsed,
        assignedId: parsed.id,
        duplicateOf: fpPrev.fileName,
      };
    }

    // Check against existing roasts in the journal.
    const dup = findDuplicateRoast(s, parsed);
    if (dup) {
      claimedIds.add(dup.roast.id);
      claimedIdFiles.set(dup.roast.id, file.name);
      if (parsed.id !== undefined && parsed.id !== dup.roast.id) {
        claimedIdFiles.set(parsed.id, file.name);
      }
      claimedFingerprints.push({ fileName: file.name, parsed });
      return {
        key,
        fileName: file.name,
        status: "duplicate",
        parsed,
        assignedId: dup.roast.id,
        matchId: dup.roast.id,
        matchReason: dup.reason,
      };
    }

    const assignedId = parsed.id !== undefined ? parsed.id : allocId();
    claimedIds.add(assignedId);
    claimedIdFiles.set(assignedId, file.name);
    claimedFingerprints.push({ fileName: file.name, parsed });

    return {
      key,
      fileName: file.name,
      status: "new",
      parsed,
      assignedId,
    };
  });
}

export function applyKlogBatch(
  s: State,
  items: KlogImportItem[],
  options: {
    lot: string;
    rest: number;
    today: string;
    overrideKeys: Set<string>;
  },
): {
  state: State;
  added: number;
  overridden: number;
  skipped: number;
  failed: number;
} {
  const byId = new Map(s.roasts.map((r) => [r.id, r]));
  let added = 0;
  let overridden = 0;
  let skipped = 0;
  let failed = 0;

  for (const item of items) {
    if (item.status === "error") {
      failed++;
      continue;
    }
    if (item.status === "selection-duplicate") {
      skipped++;
      continue;
    }
    const parsed = item.parsed!;
    if (item.status === "duplicate") {
      if (!item.matchId || !options.overrideKeys.has(item.key)) {
        skipped++;
        continue;
      }
      const prev = byId.get(item.matchId);
      if (!prev) {
        skipped++;
        continue;
      }
      const green = parsed.green ?? prev.green;
      const date = parsed.date ?? prev.date;
      const canKeepOut = !prev.estimated && prev.out > 0 && prev.out <= green;
      const est = canKeepOut
        ? null
        : estimateRoastedWeight(s, {
            id: prev.id,
            lot: prev.lot,
            profile: parsed.profile,
            level: parsed.level,
            green,
          });
      const updated: Roast = {
        ...prev,
        date,
        profile: parsed.profile.trim(),
        level: parsed.level,
        green,
        out: canKeepOut ? prev.out : est!.out,
        duration: parsed.duration,
        crack: parsed.crack,
        curve: parsed.curve,
      };
      if (canKeepOut) delete updated.estimated;
      else updated.estimated = true;
      byId.set(prev.id, updated);
      overridden++;
      continue;
    }

    const id = item.assignedId!;
    const green = parsed.green ?? s.plan.green;
    const date = parsed.date ?? options.today;
    const est = estimateRoastedWeight(s, {
      lot: options.lot,
      profile: parsed.profile,
      level: parsed.level,
      green,
    });
    byId.set(id, {
      id,
      lot: options.lot,
      date,
      green,
      out: est.out,
      estimated: true,
      rest: options.rest,
      profile: parsed.profile.trim(),
      level: parsed.level,
      notes: "",
      duration: parsed.duration,
      crack: parsed.crack,
      curve: parsed.curve,
    });
    added++;
  }

  return {
    state: { ...s, roasts: [...byId.values()] },
    added,
    overridden,
    skipped,
    failed,
  };
}

export function parseKlog(contents: string) {
  const lines = contents.split(/\r?\n/);
  const fields = Object.fromEntries(
    lines
      .filter((l) => l.includes(":"))
      .map((l) => [
        l.slice(0, l.indexOf(":")),
        l.slice(l.indexOf(":") + 1).trim(),
      ]),
  );
  const duration = Number(fields["!roast_end"]);
  const crack = Number(fields["!first_crack"]) || 0;
  const date = fields.roast_date?.match(
    /(\d\d)\/(\d\d)\/(\d{4}) (\d\d:\d\d:\d\d) UTC/,
  );
  const id = Number(fields.log_file_name?.match(/log(\d+)\.klog/i)?.[1]);
  const profile = fields.profile_short_name;
  const green = Number(fields.boost_load_size);
  const level = Number(fields["!roasting_level"] ?? fields.roasting_level);
  if (!(duration > 0 && duration < 7200) || !profile || !Number.isFinite(level))
    throw Error("Choose a completed Kaffelogic .klog file.");
  const offsets = lines
    .find((l) => l.startsWith("offsets\t"))
    ?.split("\t")
    .map(Number);
  const keys =
    lines
      .find((l) => l.startsWith("time\t"))
      ?.replace(/[#=^]/g, "")
      .split("\t") ?? [];
  const temp = keys.indexOf("mean_temp"),
    ror = keys.indexOf("actual_ROR"),
    power = keys.indexOf("power_kW");
  const rows = lines
    .filter((l) => /^-?\d.*\t/.test(l))
    .map((l) => l.trim().split("\t").map(Number))
    .filter((r) => power < 0 || r[power] > 0);
  const curve: number[][] = [];
  if (offsets && temp > 0 && ror > 0 && rows.length) {
    const shift = Math.round(offsets[temp] - offsets[ror]);
    for (let i = 0; i < rows.length; i += 2) {
      const row = rows[i],
        t = Math.round(row[0] + offsets[temp]),
        rate = rows[i + shift]?.[ror];
      if (t >= 0 && t <= duration && Number.isFinite(row[temp])) {
        curve.push([
          t,
          Math.round(row[temp] * 10) / 10,
          Number.isFinite(rate) ? Math.round(rate * 10) / 10 : 0,
        ]);
      }
    }
    // Last aligned RoR readings would include cooling. Keep the temperature only.
    while (curve.length && curve.at(-1)![0] > duration - 12) curve.pop();
  }
  return {
    profile,
    level,
    crack,
    duration,
    curve,
    ...(id ? { id } : {}),
    ...(green ? { green } : {}),
    ...(date
      ? {
          date: localDay(
            new Date(
              date[3] + "-" + date[2] + "-" + date[1] + "T" + date[4] + "Z",
            ),
          ),
        }
      : {}),
  };
}
