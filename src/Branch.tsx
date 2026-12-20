// Pen strokes are defined in the local coordinates of each leaf.
const f = (x: number) => Math.round(x * 10) / 10;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const ink = "#3b3628",
  paper = "#F6F1E7";
function Leaf({
  x,
  y,
  angle,
  length,
  width,
  bend,
  flip = 1,
}: {
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  bend: number;
  flip?: number;
}) {
  function pt(t: number, u: number) {
    const w =
      width *
      Math.sin(Math.PI * t) ** 0.8 *
      (1 + 0.06 * Math.sin(31 * t + u) + 0.16 * Math.sin(5 * t));
    return f(t * length) + " " + f(bend * Math.sin(Math.PI * t) + w * u);
  }
  const edge = [1, -1].map((side) =>
    range(81)
      .map((i) => pt(i / 80, side))
      .join("L"),
  );
  const vein = (t: number, s: number, h: number) => {
    const b = (1 - t) * 0.26;
    return (
      "M" +
      pt(t, s * h) +
      " Q" +
      pt(t + b * 0.18, s * (h + (1 - h) * 0.65)) +
      " " +
      pt(t + b, s * 0.99)
    );
  };
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${angle}) scale(1 ${flip})`}
      stroke={ink}
      strokeLinejoin="round"
      fill="none"
    >
      <path d={"M" + edge[0] + "Z"} stroke="none" fill={paper} />
      <path d={"M" + edge[1] + "Z"} stroke="none" fill={paper} />
      <path d={"M" + edge[0] + "M" + edge[1]} strokeWidth="1.35" />
      <path
        d={
          "M" +
          range(65)
            .map((i) => pt(i / 64, 0))
            .join("L")
        }
        strokeWidth="1.45"
      />
      {[1, -1].map((s) => (
        <g key={s}>
          <path
            d={range(12)
              .map((i) => vein(0.016 + i * 0.081, s, 0))
              .join("")}
            strokeWidth=".9"
          />
          <path
            d={range(86)
              .map((i) =>
                vein(
                  0.008 + i * 0.0114,
                  s,
                  (s < 0 ? 0.12 : 0.46) + 0.28 * Math.sin(i * 0.88) ** 2,
                ),
              )
              .join("")}
            strokeWidth={s < 0 ? 0.5 : 0.42}
          />
          <path
            d={range(57)
              .map((i) => {
                const t = (i + 1) / 60;
                return (
                  "M" +
                  pt(t, 0.04 * s) +
                  " Q" +
                  pt(t + 0.008, s * 0.21) +
                  " " +
                  pt(t + 0.025, s * (0.25 + 0.23 * Math.sin(i) ** 2))
                );
              })
              .join("")}
            strokeWidth=".45"
          />
        </g>
      ))}
    </g>
  );
}
function Cherry({
  x,
  y,
  angle,
  r = 1,
}: {
  x: number;
  y: number;
  angle: number;
  r?: number;
}) {
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${angle}) scale(${r})`}
      stroke="#51291c"
      strokeWidth="1.2"
      fill="none"
    >
      <path
        d="M0 -19C-10 -20 -17 -10 -16 1S-9 20 1 20C12 19 17 9 16 -3S9 -19 0 -19Z"
        fill="#b65332"
      />
      <path
        d={range(19)
          .map((i) => {
            const u = i / 19;
            return `M${f(-14 + u * 22)} ${f(8 + Math.sin(u * 3) * 10)} Q${f(4 + u * 19)} 15 ${f(13 - u * 3)} ${f(-8 - u * 6)}`;
          })
          .join("")}
        strokeWidth=".58"
      />
      <path
        d="M-12 -1Q-12 -11 -4 -14M-10 0Q-10 -8 -4 -12M-8 -3Q-7 -7 -2 -11M-6 -4L-4 -7"
        stroke="#f0c5a1"
        strokeWidth="1.1"
      />
      <path d="M-3 17l-1 -3 3 1 2 -3 1 3 4 -1 -3 3 -2 1z" fill={ink} />
      <path
        d={range(28)
          .map(
            (i) =>
              "M" +
              f(Math.cos(i * 8) * (5 + (i % 8))) +
              " " +
              f(Math.sin(i * 3) * (8 + (i % 7))) +
              "l.35 -.55",
          )
          .join("")}
        strokeWidth=".7"
      />
    </g>
  );
}
export default function Branch() {
  return (
    <svg
      className="branch"
      viewBox="0 0 430 207"
      fill="none"
      aria-hidden="true"
    >
      <Leaf x={256} y={85} angle={-28} length={147} width={27} bend={-13} />
      <Leaf x={258} y={87} angle={-73} length={79} width={18} bend={-4} />
      <Leaf x={180} y={108} angle={-146} length={166} width={31} bend={15} />
      <Leaf
        x={179}
        y={104}
        angle={-79}
        length={95}
        width={22}
        bend={-8}
        flip={-1}
      />
      <Leaf
        x={269}
        y={88}
        angle={4}
        length={155}
        width={31}
        bend={-17}
        flip={-1}
      />
      <Leaf x={262} y={94} angle={32} length={153} width={30} bend={-4} />
      <path
        d="M22 168Q107 129 174 107L253 85Q297 74 337 74Q282 82 252 91L177 114Q98 139 24 172Z"
        fill="#65513c"
        stroke={ink}
        strokeWidth="1.5"
      />
      <path
        d="M23 170Q122 126 178 111L249 89M151 117L167 94M175 107L153 85M213 98L230 73M275 85L297 66"
        stroke={ink}
        strokeWidth="2"
      />
      <Leaf x={161} y={115} angle={185} length={153} width={29} bend={15} />
      <Leaf
        x={230}
        y={100}
        angle={58}
        length={120}
        width={27}
        bend={-12}
        flip={-1}
      />
      <Leaf
        x={167}
        y={115}
        angle={144}
        length={138}
        width={25}
        bend={13}
        flip={-1}
      />
      <path
        d="M160 115L186 175M185 112L209 149M166 113L140 135M249 90L238 63M247 98L274 105"
        stroke={ink}
        strokeWidth="4"
      />
      <Cherry x={235} y={61} angle={172} r={0.92} />
      <Cherry x={267} y={70} angle={-150} r={0.88} />
      <Cherry x={218} y={82} angle={-160} r={0.85} />
      <Cherry x={247} y={86} angle={39} />
      <Cherry x={275} y={102} angle={-45} r={0.95} />
      <Cherry x={247} y={119} angle={-12} r={1.03} />
      <Cherry x={157} y={88} angle={144} r={0.86} />
      <Cherry x={185} y={87} angle={-165} r={0.9} />
      <Cherry x={170} y={111} angle={12} />
      <Cherry x={202} y={110} angle={-30} r={0.91} />
      <Cherry x={142} y={133} angle={46} r={0.94} />
      <Cherry x={175} y={146} angle={25} r={1.07} />
      <Cherry x={208} y={143} angle={-4} r={1.03} />
      <Cherry x={185} y={173} angle={21} r={0.88} />
    </svg>
  );
}
