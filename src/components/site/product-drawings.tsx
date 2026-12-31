"use client";

import { Axis, Callout, Dim, S } from "./diagram-primitives";

/* Front elevations traced from ExEC product photographs, except the fan, stopping plug,
 * telephone, LED spares and spare part, which are general outlines. All of them share the parts below. */

type At = { cx: number; cy: number; o?: number };

/** Hex-socket cover bolt. */
function Bolt({ cx, cy, o = 6, r = 6 }: At & { r?: number }) {
  return <>
    <S as="circle" cx={cx} cy={cy} r={r} f k="detail" o={o} />
    <S as="circle" cx={cx} cy={cy} r={r * 0.43} k="fine" o={o + 0.3} />
  </>;
}

/** Round cover with its pair of side lugs. */
function Cover({ cx, cy, r, o = 1 }: At & { r: number }) {
  return <>
    {[-1, 1].map((side) => <S key={side} as="rect" x={cx + side * (r + 13) - 17} y={cy - 12} width={34} height={24} rx={12} f o={o + 2} />)}
    <S as="circle" cx={cx} cy={cy} r={r} f o={o} />
    <S as="circle" cx={cx} cy={cy} r={r - 8} k="detail" o={o + 2} />
    {[-1, 1].map((side) => <Bolt key={side} cx={cx + side * (r + 16)} cy={cy} o={o + 5} />)}
  </>;
}

/** Cast maker's mark and rating block. */
function Rating({ cx, cy, o = 9 }: At) {
  return <>
    <S as="circle" cx={cx} cy={cy - 32} r={11} k="detail" o={o} />
    <S d={`M${cx - 10} ${cy - 36} L${cx + 10} ${cy - 36} M${cx - 10} ${cy - 28} L${cx + 10} ${cy - 28}`} k="fine" o={o + 0.4} />
    <S d={`M${cx - 38} ${cy - 13} L${cx + 38} ${cy - 13} M${cx - 44} ${cy - 5} L${cx + 44} ${cy - 5}`} k="fine" o={o + 0.6} />
    <S d={`M${cx - 44} ${cy + 8} L${cx - 16} ${cy + 8} M${cx - 44} ${cy + 19} L${cx - 16} ${cy + 19}`} k="fine" o={o + 0.8} />
    <S as="rect" x={cx - 8} y={cy + 3} width={50} height={21} rx={1} k="fine" o={o + 1} />
    <S d={`M${cx - 38} ${cy + 34} L${cx + 38} ${cy + 34} M${cx - 28} ${cy + 43} L${cx + 28} ${cy + 43}`} k="fine" o={o + 1.2} />
  </>;
}

/** Threaded cable entry seen from the front, pointing down. */
function Entry({ cx, y, o = 7 }: { cx: number; y: number; o?: number }) {
  return <>
    <S as="rect" x={cx - 15} y={y} width={30} height={12} rx={2} f o={o} />
    <S as="rect" x={cx - 11} y={y + 12} width={22} height={18} rx={3} f o={o + 0.5} />
    <S d={`M${cx - 11} ${y + 18} L${cx + 11} ${y + 18} M${cx - 11} ${y + 24} L${cx + 11} ${y + 24}`} k="fine" o={o + 1} />
  </>;
}

export function Enclosure() {
  const bolts = [[119, 85], [200, 85], [281, 85], [119, 180], [281, 180], [119, 275], [200, 275], [281, 275]];
  return <g>
    <Axis d="M200 30 L200 370" />
    {[112, 260].map((x) => <S key={x} as="rect" x={x} y={48} width={28} height={22} rx={5} f k="detail" o={3} />)}
    {[126, 274].map((x) => <S key={x} as="circle" cx={x} cy={55} r={2.6} k="fine" o={4} />)}
    <Entry cx={156} y={308} />
    <Entry cx={244} y={308} o={7.4} />
    <S as="rect" x={96} y={62} width={208} height={246} rx={14} f o={1} />
    <S as="rect" x={107} y={73} width={186} height={214} rx={9} o={2} />
    <S as="rect" x={131} y={97} width={138} height={166} rx={6} k="detail" o={4} />
    <S d="M96 298 L304 298" k="detail" o={4.5} />
    {bolts.map(([cx, cy], i) => <Bolt key={i} cx={cx} cy={cy} o={5 + i * 0.2} />)}
    <S as="circle" cx={200} cy={138} r={19} k="detail" o={7} />
    <S d="M183 131 L217 131 M183 145 L217 145" k="fine" o={7.5} />
    <S as="rect" x={156} y={200} width={88} height={40} rx={2} k="detail" o={8} />
    <S d="M164 210 L236 210 M164 220 L196 220 M204 220 L236 220 M164 230 L224 230" k="fine" o={8.5} />
    <Dim x1={96} y1={372} x2={304} y2={372} label="A" o={12} />
    <Dim x1={336} y1={62} x2={336} y2={308} label="B" o={13} />
    <Callout x={119} y={180} lx={82} ly={150} n={1} label="BOLTS" o={14} />
    <Callout x={156} y={228} lx={90} ly={250} n={2} label="NAMEPLATE" o={15} />
    <Callout x={145} y={330} lx={82} ly={344} n={3} label="ENTRY" o={16} />
  </g>;
}

export function Indicator() {
  return <g>
    <Axis d="M200 22 L200 384" />
    <S as="rect" x={150} y={164} width={100} height={70} rx={4} f k="detail" o={1} />
    <S as="rect" x={156} y={194} width={24} height={8} rx={4} k="fine" o={7} />
    <S as="rect" x={220} y={194} width={24} height={8} rx={4} k="fine" o={7} />
    <Entry cx={176} y={330} />
    <Entry cx={224} y={330} o={7.4} />
    <Cover cx={200} cy={116} r={70} />
    <S as="circle" cx={200} cy={116} r={48} o={4} />
    <S as="circle" cx={200} cy={116} r={44} k="fine" o={5} />
    <S as="rect" x={164} y={101} width={72} height={28} rx={2} k="detail" o={6} />
    {[170, 187, 204, 221].map((x, i) => <S key={x} d={`M${x} 106 h9 v9 h-9 Z M${x} 115 v9 h9 v-9`} k="detail" o={7 + i * 0.4} />)}
    <S as="circle" cx={200} cy={144} r={8} k="fine" o={9} />
    <S d="M180 90 Q200 80 220 90" k="fine" o={9} />
    <Cover cx={200} cy={270} r={70} o={2} />
    <Rating cx={200} cy={270} />
    <Dim x1={100} y1={386} x2={300} y2={386} label="A" o={14} />
    <Dim x1={336} y1={46} x2={336} y2={360} label="B" o={15} />
    <Callout x={164} y={112} lx={82} ly={76} n={1} label="DISPLAY" o={16} />
    <Callout x={114} y={270} lx={82} ly={236} n={2} label="LUG" o={17} />
    <Callout x={165} y={352} lx={82} ly={352} n={3} label="ENTRY" o={18} />
  </g>;
}

export function Hooter() {
  return <g>
    <Axis d="M200 14 L200 384" />
    <S as="rect" x={148} y={150} width={104} height={180} rx={6} f k="detail" o={1} />
    <Entry cx={174} y={327} />
    <Entry cx={226} y={327} o={7.4} />
    {[-1, 1].map((side) => <S key={side} as="rect" x={200 + side * 87 - 17} y={144} width={34} height={24} rx={12} f o={4} />)}
    <S d="M122 136 L122 168 Q200 212 278 168 L278 136 Q200 176 122 136 Z" f o={2} />
    <S d="M134 92 L134 140 Q200 174 266 140 L266 92 Z" f o={2.5} />
    <S as="ellipse" cx={200} cy={92} rx={66} ry={24} f o={3} />
    <S as="ellipse" cx={200} cy={92} rx={56} ry={18} k="detail" o={4} />
    <Bolt cx={110} cy={156} o={6} />
    <Bolt cx={290} cy={156} o={6} />
    <S as="rect" x={193} y={72} width={14} height={32} rx={2} f k="detail" o={5} />
    <S d="M128 60 L128 66 Q136 96 200 96 Q264 96 272 66 L272 60 Z" f o={5} />
    <S as="ellipse" cx={200} cy={60} rx={72} ry={30} f o={5.5} />
    {[58, 45, 32].map((rx, i) => <S key={rx} as="ellipse" cx={200} cy={60} rx={rx} ry={rx * 0.42} k={i % 2 ? "fine" : "detail"} o={6.5 + i * 0.4} />)}
    <Cover cx={200} cy={254} r={72} o={3} />
    <Rating cx={200} cy={254} />
    <Dim x1={98} y1={386} x2={302} y2={386} label="A" o={14} />
    <Dim x1={336} y1={30} x2={336} y2={357} label="B" o={15} />
    <Callout x={136} y={52} lx={88} ly={34} n={1} label="SOUNDER" o={16} />
    <Callout x={112} y={254} lx={82} ly={220} n={2} label="LUG" o={17} />
    <Callout x={163} y={350} lx={82} ly={350} n={3} label="ENTRY" o={18} />
  </g>;
}

export function HandLamp() {
  return <g>
    <Axis d="M196 10 L196 384" />
    <S d="M160 88 L143 46 Q138 31 154 29 L238 20 Q255 20 249 36 L230 88 Z" f o={5} />
    <S d="M175 78 L161 52 Q158 45 167 44 L226 37 Q235 37 231 45 L215 78 Q195 64 175 78 Z" k="detail" o={6} />
    <S d="M168 244 L168 300 Q168 338 196 338 Q224 338 224 300 L224 244" k="detail" o={5} />
    <S d="M184 244 L184 286 Q184 304 196 304 Q208 304 208 286 L208 244" k="fine" o={7} />
    <S d="M152 244 L152 312 L176 352 M240 244 L240 312 L216 352 M180 244 L182 353 M212 244 L210 353" o={6} />
    <S d="M151 272 Q196 288 241 272 M151 306 Q196 322 241 306" k="detail" o={7} />
    <S as="ellipse" cx={196} cy={352} rx={21} ry={5} o={8} />
    <S d="M136 252 L136 304 Q136 318 150 316" o={8} />
    <S as="rect" x={244} y={142} width={24} height={36} rx={5} f o={4} />
    <S as="ellipse" cx={261} cy={160} rx={5} ry={12} k="detail" o={6} />
    <S as="rect" x={148} y={108} width={96} height={108} rx={2} f o={1} />
    <S d="M160 114 L160 210 M168 114 L168 210 M224 114 L224 210 M232 114 L232 210" k="detail" o={4} />
    <S as="rect" x={142} y={82} width={108} height={28} rx={8} f o={2} />
    <S d="M142 102 L250 102" k="detail" o={4} />
    <S as="rect" x={140} y={212} width={112} height={34} rx={4} f o={2} />
    <S d="M140 219 L252 219" k="detail" o={4} />
    <S as="circle" cx={196} cy={150} r={13} k="detail" o={7} />
    <S d="M184 145 L208 145 M184 155 L208 155" k="fine" o={7.5} />
    <Dim x1={140} y1={386} x2={252} y2={386} label="A" o={13} />
    <Dim x1={362} y1={20} x2={362} y2={357} label="B" o={14} />
    <Callout x={150} y={62} lx={96} ly={46} n={1} label="HANDLE" o={15} />
    <Callout x={148} y={160} lx={96} ly={160} n={2} label="BODY" o={16} />
    <Callout x={152} y={290} lx={96} ly={330} n={3} label="GUARD" o={17} />
    <Callout x={268} y={160} lx={284} ly={210} n={4} label="ENTRY" o={18} />
  </g>;
}

export function VesselLamp() {
  return <g>
    <Axis d="M200 26 L200 350" />
    <S as="rect" x={112} y={168} width={34} height={42} rx={5} f o={4} />
    <S as="rect" x={254} y={168} width={34} height={42} rx={5} f o={4} />
    <S d="M120 168 L120 210 M280 168 L280 210" k="detail" o={6} />
    <S d="M130 306 L102 306 Q92 306 92 315 L92 324 L308 324 L308 315 Q308 306 298 306 L270 306" f o={3} />
    <S as="rect" x={100} y={312} width={18} height={6} rx={3} k="fine" o={8} />
    <S as="rect" x={282} y={312} width={18} height={6} rx={3} k="fine" o={8} />
    <S as="rect" x={136} y={104} width={128} height={156} rx={3} f o={1} />
    {[150, 170, 190, 210, 230, 250].map((x, i) => <S key={x} d={`M${x - 3} 252 L${x - 3} 124 Q${x} 117 ${x + 3} 124 L${x + 3} 252`} k="detail" o={5 + i * 0.3} />)}
    <S as="rect" x={184} y={226} width={32} height={34} rx={3} f k="detail" o={7} />
    <S d="M152 80 L248 80 Q264 84 264 96 L264 108 L136 108 L136 96 Q136 84 152 80 Z" f o={2} />
    <S d="M136 101 L264 101" k="detail" o={4} />
    <S as="rect" x={150} y={44} width={100} height={38} rx={7} f o={3} />
    <S d="M150 72 L250 72" k="detail" o={5} />
    <S as="rect" x={128} y={258} width={144} height={66} rx={4} f o={2} />
    <S d="M128 266 L272 266" k="detail" o={4} />
    <S as="rect" x={142} y={282} width={116} height={26} rx={2} k="detail" o={8} />
    <S as="circle" cx={155} cy={295} r={7} k="fine" o={9} />
    <S d="M168 290 L250 290 M168 296 L206 296 M212 296 L250 296 M168 302 L238 302" k="fine" o={9} />
    <Dim x1={92} y1={362} x2={308} y2={362} label="A" o={12} />
    <Dim x1={344} y1={44} x2={344} y2={324} label="B" o={13} />
    <Callout x={150} y={62} lx={96} ly={48} n={1} label="CAP" o={14} />
    <Callout x={147} y={140} lx={96} ly={124} n={2} label="FINS" o={15} />
    <Callout x={112} y={190} lx={86} ly={226} n={3} label="ENTRY" o={16} />
    <Callout x={142} y={292} lx={90} ly={270} n={4} label="NAMEPLATE" o={17} />
  </g>;
}

export function Starter() {
  return <g>
    <Axis d="M200 18 L200 384" />
    <S d="M136 180 L264 180 L256 340 L144 340 Z" f k="detail" o={1} />
    <S as="circle" cx={147} cy={222} r={7} k="detail" o={7} />
    <S as="circle" cx={253} cy={222} r={7} k="detail" o={7} />
    <S as="rect" x={134} y={332} width={132} height={20} rx={4} f o={4} />
    <Bolt cx={146} cy={342} r={4} />
    <Bolt cx={254} cy={342} r={4} />
    {[[122, 56], [278, 56], [122, 196], [278, 196]].map(([cx, cy], i) => <g key={i}>
      <S as="circle" cx={cx} cy={cy} r={15} f o={3} />
      <Bolt cx={cx} cy={cy} o={6 + i * 0.2} />
    </g>)}
    <S as="circle" cx={200} cy={126} r={92} f o={1} />
    <S as="circle" cx={200} cy={126} r={84} k="detail" o={3} />
    <S d="M150 104 L146 128 Q146 134 152 133 L158 114" f k="detail" o={7} />
    <S as="circle" cx={164} cy={92} r={23} f o={5} />
    <S as="circle" cx={164} cy={92} r={14} k="detail" o={7} />
    <S as="circle" cx={226} cy={92} r={16} f o={5} />
    <S as="circle" cx={226} cy={92} r={10} k="detail" o={7} />
    <S d="M150 144 L178 144 M210 122 L242 122" k="fine" o={8} />
    <Cover cx={200} cy={276} r={60} o={2} />
    <S as="rect" x={168} y={258} width={64} height={36} rx={2} k="detail" o={8} />
    <S d="M175 267 L225 267 M175 276 L197 276 M203 276 L225 276 M175 285 L217 285" k="fine" o={9} />
    <Dim x1={104} y1={384} x2={296} y2={384} label="A" o={13} />
    <Dim x1={336} y1={34} x2={336} y2={352} label="B" o={14} />
    <Callout x={148} y={80} lx={86} ly={30} n={1} label="STOP" o={15} />
    <Callout x={238} y={86} lx={282} ly={24} n={2} label="START" o={16} />
    <Callout x={118} y={140} lx={82} ly={140} n={3} label="COVER" o={17} />
    <Callout x={168} y={286} lx={90} ly={312} n={4} label="NAMEPLATE" o={18} />
  </g>;
}

export function LimitSwitch() {
  return <g>
    <Axis d="M200 24 L200 372" />
    <S as="rect" x={162} y={326} width={76} height={22} rx={5} f k="detail" o={3} />
    <S as="rect" x={164} y={112} width={72} height={60} rx={4} f o={2} />
    <S d="M164 124 L236 124" k="detail" o={4} />
    <S as="rect" x={170} y={92} width={60} height={22} rx={3} f o={4} />
    <Bolt cx={178} cy={103} r={4} o={7} />
    <Bolt cx={222} cy={103} r={4} o={7} />
    <S as="circle" cx={200} cy={64} r={22} f o={5} />
    <S as="circle" cx={200} cy={64} r={17} k="fine" o={6} />
    <S d="M182 94 L188 60 Q200 48 212 60 L218 94 Z" f o={6} />
    <S as="circle" cx={200} cy={66} r={6} k="detail" o={7} />
    <S as="circle" cx={200} cy={238} r={96} f o={1} />
    <S as="circle" cx={200} cy={238} r={88} k="detail" o={3} />
    {[[118, 222], [118, 246], [252, 222], [252, 246]].map(([x, y], i) => <S key={i} as="rect" x={x} y={y} width={30} height={15} rx={5} k="detail" o={6 + i * 0.3} />)}
    <S as="circle" cx={200} cy={214} r={24} k="detail" o={7} />
    <S d="M178 206 L222 206 M178 222 L222 222" k="fine" o={8} />
    <S d="M168 256 L232 256 M160 268 L240 268 M172 280 L228 280" k="fine" o={8.5} />
    <Dim x1={104} y1={376} x2={296} y2={376} label="A" o={12} />
    <Dim x1={336} y1={42} x2={336} y2={348} label="B" o={13} />
    <Callout x={180} y={56} lx={110} ly={42} n={1} label="ROLLER" o={14} />
    <Callout x={170} y={103} lx={110} ly={96} n={2} label="HEAD" o={15} />
    <Callout x={112} y={274} lx={82} ly={310} n={3} label="COVER" o={16} />
  </g>;
}

export function ExitLight() {
  const tabs = [[132, 184], [200, 184], [268, 184], [132, 336], [200, 336], [268, 336], [108, 226], [108, 296], [292, 226], [292, 296]];
  return <g>
    <Axis d="M200 40 L200 372" />
    {[146, 254].map((cx, n) => <g key={cx}>
      <S as="rect" x={cx - 8} y={138} width={16} height={44} f k="detail" o={3} />
      <S as="rect" x={cx - 12} y={150} width={24} height={12} rx={2} f k="detail" o={4} />
      {[-1, 1].map((side) => <S key={side} as="rect" x={cx + side * 40 - 11} y={91} width={22} height={18} rx={9} f k="detail" o={3} />)}
      <S as="circle" cx={cx} cy={100} r={42} f o={2 + n * 0.4} />
      <S as="circle" cx={cx} cy={100} r={31} o={4} />
      {[-13, 0, 13].flatMap((dx) => [-13, 0, 13].map((dy) => <S key={`${dx} ${dy}`} as="rect" x={cx + dx - 3} y={100 + dy - 3} width={6} height={6} rx={1} k="fine" o={7} />))}
    </g>)}
    {tabs.map(([cx, cy], i) => <S key={i} as="rect" x={cx - 10} y={cy - 10} width={20} height={20} rx={6} f k="detail" o={3} />)}
    <S as="rect" x={104} y={180} width={192} height={160} rx={12} f o={1} />
    <S as="rect" x={118} y={194} width={164} height={132} rx={8} k="detail" o={3} />
    {tabs.map(([cx, cy], i) => <Bolt key={i} cx={cx + (cx === 108 ? 3 : cx === 292 ? -3 : 0)} cy={cy + (cy === 184 ? 3 : cy === 336 ? -3 : 0)} r={4} o={6 + i * 0.1} />)}
    <S as="rect" x={134} y={206} width={132} height={56} rx={3} o={4} />
    <S d="M176 220 H156 V248 H176 M156 234 H172 M184 220 L204 248 M204 220 L184 248 M214 220 V248 M224 220 H246 M235 220 V248" o={6} />
    <S as="circle" cx={200} cy={293} r={16} k="detail" o={7} />
    <S d="M196 280 Q200 274 204 280 L206 306 Q200 312 194 306 Z" f o={8} />
    <Dim x1={98} y1={378} x2={302} y2={378} label="A" o={12} />
    <Dim x1={340} y1={58} x2={340} y2={346} label="B" o={13} />
    <Callout x={124} y={92} lx={82} ly={66} n={1} label="LAMP" o={14} />
    <Callout x={134} y={240} lx={82} ly={256} n={2} label="SIGN" o={15} />
    <Callout x={188} y={300} lx={82} ly={352} n={3} label="SWITCH" o={16} />
  </g>;
}

export function Fan() {
  const spokes = Array.from({ length: 24 }, (_, i) => {
    const a = i * Math.PI / 12, p = (r: number) => `${(200 + r * Math.cos(a)).toFixed(1)} ${(200 + r * Math.sin(a)).toFixed(1)}`;
    return `M${p(34)} L${p(126)}`;
  }).join(" ");
  return <g>
    <Axis d="M200 34 L200 366 M34 200 L366 200" />
    {[0, 90, 180, 270].map((turn) => <g key={turn} transform={`rotate(${turn + 45} 200 200)`}>
      <S as="rect" x={186} y={54} width={28} height={30} rx={6} f o={3} />
      <S as="circle" cx={200} cy={63} r={3.4} k="detail" o={6} />
    </g>)}
    <S as="circle" cx={200} cy={200} r={134} f o={1} />
    <S as="circle" cx={200} cy={200} r={126} k="detail" o={2} />
    {[0, 120, 240].map((turn) => <g key={turn} transform={`rotate(${turn} 200 200)`}>
      <S d="M190 172 C160 150 150 104 178 84 C214 74 248 98 244 132 C240 152 222 160 214 174 Z" o={3} />
      <S d="M200 170 C186 146 186 116 200 92" k="fine" o={6} />
    </g>)}
    <S d={spokes} k="fine" o={6} />
    {[104, 80, 56].map((r, i) => <S key={r} as="circle" cx={200} cy={200} r={r} k="fine" o={7 + i * 0.5} />)}
    <S as="circle" cx={200} cy={200} r={34} f o={5} />
    <S as="circle" cx={200} cy={200} r={26} k="detail" o={7} />
    <S as="circle" cx={200} cy={200} r={7} k="detail" o={8} />
    <Dim x1={66} y1={384} x2={334} y2={384} label="A" o={12} />
    <Callout x={104} y={108} lx={76} ly={40} n={1} label="GUARD" o={13} />
    <Callout x={238} y={112} lx={306} ly={40} n={2} label="BLADE" o={14} />
    <Callout x={176} y={218} lx={76} ly={360} n={3} label="MOTOR" o={15} />
  </g>;
}

export function Plug() {
  return <g>
    <Axis d="M76 200 L338 200" />
    <S d="M108 130 L176 130 L182 140 L182 260 L176 270 L108 270 L100 256 L100 144 Z" o={1} />
    <S d="M100 165 L182 165 M100 235 L182 235" k="detail" o={3} />
    <S d="M108 130 Q101 147 108 165 Q99 200 108 235 Q101 253 108 270" k="fine" o={5} />
    <S as="rect" x={182} y={146} width={14} height={108} rx={2} o={3} />
    <S d="M196 156 L304 156 L314 166 L314 234 L304 244 L196 244 Z" o={2} />
    {Array.from({ length: 11 }, (_, i) => 204 + i * 9).map((x, i) => <S key={x} d={`M${x} 156 L${x + 5} 244`} k="fine" o={5 + i * 0.2} />)}
    <S d="M304 156 L304 244" k="detail" o={7} />
    <Dim x1={100} y1={304} x2={314} y2={304} label="L" o={9} />
    <Dim x1={340} y1={156} x2={340} y2={244} label="ET" o={10} />
    <Callout x={140} y={130} lx={112} ly={92} n={1} label="HEX HEAD" o={11} />
    <Callout x={262} y={156} lx={286} ly={108} n={2} label="THREAD" o={12} />
  </g>;
}

/** Cover ring and bolt: stands for loose spares that have no drawing of their own. */
export function Part() {
  return <g>
    <Axis d="M156 86 L156 314 M42 200 L270 200" />
    <S as="circle" cx={156} cy={200} r={96} o={1} />
    <S as="circle" cx={156} cy={200} r={88} k="detail" o={2} />
    <S as="circle" cx={156} cy={200} r={54} o={2} />
    <S as="circle" cx={156} cy={200} r={48} k="fine" o={4} />
    {Array.from({ length: 8 }, (_, i) => i * Math.PI / 4 + Math.PI / 8).map((a, i) => <Bolt key={i} cx={+(156 + 71 * Math.cos(a)).toFixed(1)} cy={+(200 + 71 * Math.sin(a)).toFixed(1)} r={7} o={5 + i * 0.2} />)}
    <S d="M284 128 L290 122 L334 122 L340 128 L340 150 L284 150 Z M302 122 L302 150 M322 122 L322 150" o={3} />
    <S as="rect" x={280} y={150} width={60} height={7} rx={2} o={4} />
    <S d="M299 157 L299 270 L304 276 L320 276 L325 270 L325 157" o={4} />
    {Array.from({ length: 8 }, (_, i) => 200 + i * 9).map((y, i) => <S key={y} d={`M299 ${y} L325 ${y + 4}`} k="fine" o={6 + i * 0.2} />)}
  </g>;
}

export function Telephone() {
  return <g>
    <Axis d="M200 40 L200 366" />
    {[124, 248].map((x) => <S key={x} as="rect" x={x} y={56} width={28} height={22} rx={5} f k="detail" o={3} />)}
    {[138, 262].map((x) => <S key={x} as="circle" cx={x} cy={63} r={2.6} k="fine" o={4} />)}
    <Entry cx={164} y={320} />
    <Entry cx={236} y={320} o={7.4} />
    <S as="rect" x={110} y={70} width={180} height={250} rx={16} f o={1} />
    <S as="rect" x={119} y={79} width={162} height={232} rx={10} k="detail" o={3} />
    <S d="M154 284 Q154 304 184 302 Q216 300 218 278" k="detail" o={8} />
    <S as="rect" x={143} y={126} width={24} height={130} rx={4} f o={4} />
    <S d="M150 142 L150 240 M160 142 L160 240" k="fine" o={6} />
    <S as="rect" x={132} y={96} width={46} height={42} rx={12} f o={5} />
    <S as="rect" x={132} y={244} width={46} height={42} rx={12} f o={5} />
    <S d="M144 108 L166 108 M144 117 L166 117 M144 126 L166 126 M144 256 L166 256 M144 265 L166 265 M144 274 L166 274" k="fine" o={7} />
    <S as="rect" x={196} y={98} width={70} height={30} rx={3} o={5} />
    <S d="M204 108 L258 108 M204 118 L240 118" k="fine" o={7} />
    {[0, 1, 2, 3].flatMap((row) => [0, 1, 2].map((column) => <S key={`${row} ${column}`} as="circle" cx={208 + column * 23} cy={156 + row * 25} r={8} k="detail" o={7 + row * 0.4} />))}
    <S as="circle" cx={218} cy={270} r={8} f k="detail" o={8} />
    <Dim x1={110} y1={378} x2={290} y2={378} label="A" o={12} />
    <Dim x1={330} y1={70} x2={330} y2={320} label="B" o={13} />
    <Callout x={143} y={190} lx={82} ly={170} n={1} label="HANDSET" o={14} />
    <Callout x={110} y={290} lx={82} ly={262} n={2} label="BODY" o={15} />
    <Callout x={153} y={340} lx={82} ly={346} n={3} label="ENTRY" o={16} />
  </g>;
}

export function LedModule() {
  const places = [138, 179, 221, 262];
  return <g>
    <Axis d="M200 74 L200 366 M74 200 L326 200" />
    <S d="M190 306 L190 340 M210 306 L210 340" o={5} />
    <S as="rect" x={100} y={100} width={200} height={200} rx={12} f o={1} />
    <S as="rect" x={108} y={108} width={184} height={184} rx={7} k="detail" o={2} />
    {[[119, 119], [281, 119], [119, 281], [281, 281]].map(([cx, cy], i) => <Bolt key={i} cx={cx} cy={cy} r={5} o={4 + i * 0.2} />)}
    {places.flatMap((y, row) => places.map((x, column) => <g key={`${x} ${y}`}>
      <S as="rect" x={x - 12} y={y - 12} width={24} height={24} rx={2} o={5 + (row + column) * 0.3} />
      <S as="rect" x={x - 7} y={y - 7} width={14} height={14} rx={1} k="fine" o={7 + (row + column) * 0.3} />
    </g>))}
    <S as="rect" x={178} y={290} width={44} height={18} rx={3} f o={4} />
    <Dim x1={100} y1={372} x2={300} y2={372} label="A" o={11} />
    <Dim x1={334} y1={100} x2={334} y2={300} label="B" o={12} />
    <Callout x={126} y={138} lx={76} ly={96} n={1} label="LED" o={13} />
    <Callout x={178} y={300} lx={82} ly={330} n={2} label="CONNECTOR" o={14} />
  </g>;
}

export function LedDriver() {
  return <g>
    <Axis d="M30 200 L370 200" />
    <S d="M96 166 Q66 166 40 150 M96 178 Q66 180 40 174 M304 222 Q334 220 360 226 M304 234 Q334 234 360 250" o={5} />
    {[70, 302].map((x) => <S key={x} as="rect" x={x} y={186} width={28} height={28} rx={5} f k="detail" o={3} />)}
    {[80, 320].map((x) => <S key={x} as="circle" cx={x} cy={200} r={4} k="fine" o={5} />)}
    <S as="rect" x={92} y={140} width={216} height={120} rx={8} f o={1} />
    <S d="M92 152 L308 152 M92 248 L308 248" k="detail" o={3} />
    <S as="rect" x={86} y={158} width={14} height={28} rx={3} f k="detail" o={4} />
    <S as="rect" x={300} y={214} width={14} height={28} rx={3} f k="detail" o={4} />
    <S as="rect" x={126} y={166} width={148} height={68} rx={3} k="detail" o={6} />
    <S as="circle" cx={146} cy={186} r={10} k="detail" o={7} />
    <S d="M137 182 L155 182 M137 190 L155 190" k="fine" o={7.5} />
    <S d="M166 180 L262 180 M166 191 L236 191 M138 208 L190 208 M200 208 L262 208 M138 220 L176 220 M200 220 L246 220" k="fine" o={8} />
    <Dim x1={92} y1={300} x2={308} y2={300} label="A" o={11} />
    <Callout x={58} y={162} lx={80} ly={108} n={1} label="INPUT" o={12} />
    <Callout x={342} y={234} lx={310} ly={330} n={2} label="OUTPUT" o={13} />
  </g>;
}
