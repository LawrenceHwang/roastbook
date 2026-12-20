import { add, initial, schema, type State } from "./model.ts";

// Illustrative curves, generated without machine logs.
export function sampleJournal(today: string): State {
  const state = initial(today);
  state.start = add(today, -5);
  state.lots = [
    { id: "sample", name: "Example Blend", process: "Natural", opening: 1800 },
  ];
  state.plan.lot = "sample";
  state.roasts = [5, 2, 1].map((age, index) => {
    const duration = 450 + index * 10;
    const curve = Array.from(
      { length: Math.floor(duration / 5) + 1 },
      (_, i) => {
        const t = 5 * i;
        const decay = Math.exp(-t / 155);
        return [
          t,
          Math.round(20 + 205 * (1 - decay)),
          Math.round((60 * 205 * decay) / 155),
        ];
      },
    );
    return {
      id: index + 1,
      lot: "sample",
      profile: "Example",
      level: 2,
      green: 100,
      out: 86 + index,
      rest: 3,
      date: add(today, -age),
      notes: "Fictional example with a simulated curve.",
      duration,
      crack: duration - 80,
      curve,
    };
  });
  return schema.parse(state);
}
