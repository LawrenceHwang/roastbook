import { localDay } from "./model.ts";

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
