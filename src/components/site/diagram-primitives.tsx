"use client";

import { createContext, useContext, type ReactNode, type SVGProps } from "react";
import { motion } from "motion/react";

/* The strokes, sizes and callouts every product drawing is built from. */

type Ctx = { shown: boolean; reduce: boolean; labels: boolean; speed: number };
export const DiagramContext = createContext<Ctx>({ shown: true, reduce: false, labels: true, speed: 1 });
const EASE = [0.65, 0, 0.35, 1] as const;

type StrokeKind = "main" | "detail" | "fine" | "dim" | "accent" | "cad" | "cadfine";
type ShapeTag = "path" | "circle" | "rect" | "line" | "ellipse" | "polyline";
const shapes = { path: motion.path, circle: motion.circle, rect: motion.rect, line: motion.line, ellipse: motion.ellipse, polyline: motion.polyline };

type StrokeProps = { as?: ShapeTag; o?: number; k?: StrokeKind; /** Solid: filled with the backdrop colour so it hides lines behind it. */ f?: boolean } & Omit<SVGProps<SVGElement>, "ref" | "as">;

/** A single self-drawing stroke. */
export function S({ as = "path", o = 0, k = "main", f = false, ...rest }: StrokeProps) {
  const { shown, reduce, speed } = useContext(DiagramContext);
  const Shape = shapes[as] as unknown as React.ComponentType<Record<string, unknown>>;
  const duration = (k === "cad" ? 2.4 : k === "cadfine" ? 2 : k === "main" || k === "accent" ? 1.25 : k === "dim" ? 0.7 : 0.85) * speed;
  const delay = o * 0.075 * speed;
  return <Shape {...rest} className={f ? `d-${k} d-bg` : `d-${k}`}
    initial={reduce ? false : { pathLength: 0, opacity: 0 }}
    animate={shown || reduce ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }}
    transition={{ pathLength: { duration, delay, ease: EASE }, opacity: { duration: 0.2, delay } }} />;
}

/** Dash-dot centre line; fades rather than draws (dashes and path length can't share). */
export function Axis({ d, o = 0 }: { d: string; o?: number }) {
  const { shown, reduce, speed } = useContext(DiagramContext);
  return <motion.path d={d} className="d-axis" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: shown || reduce ? 0.55 : 0 }} transition={{ duration: 0.8, delay: o * 0.075 * speed }} />;
}

export function T({ x, y, children, o = 0, anchor = "middle", className, size }: { x: number; y: number; children: ReactNode; o?: number; anchor?: "start" | "middle" | "end"; className?: string; size?: number }) {
  const { shown, reduce, labels, speed } = useContext(DiagramContext);
  if (!labels) return null;
  return <motion.text x={x} y={y} textAnchor={anchor} className={className} style={size ? { fontSize: size } : undefined} initial={reduce ? false : { opacity: 0, y: 4 }} animate={shown || reduce ? { opacity: 1, y: 0 } : { opacity: 0, y: 4 }} transition={{ duration: 0.5, delay: o * 0.075 * speed + 0.25 }}>{children}</motion.text>;
}

/** Straight dimension line with extension ticks and arrowheads. */
export function Dim({ x1, y1, x2, y2, label, o = 0 }: { x1: number; y1: number; x2: number; y2: number; label: string; o?: number }) {
  const { labels } = useContext(DiagramContext);
  if (!labels) return null;
  const horizontal = y1 === y2;
  const a = 5, t = 7;
  const ticks = horizontal
    ? `M${x1} ${y1 - t} L${x1} ${y1 + t} M${x2} ${y2 - t} L${x2} ${y2 + t}`
    : `M${x1 - t} ${y1} L${x1 + t} ${y1} M${x2 - t} ${y2} L${x2 + t} ${y2}`;
  const heads = horizontal
    ? `M${x1 + a} ${y1 - a * 0.6} L${x1} ${y1} L${x1 + a} ${y1 + a * 0.6} M${x2 - a} ${y2 - a * 0.6} L${x2} ${y2} L${x2 - a} ${y2 + a * 0.6}`
    : `M${x1 - a * 0.6} ${y1 + a} L${x1} ${y1} L${x1 + a * 0.6} ${y1 + a} M${x2 - a * 0.6} ${y2 - a} L${x2} ${y2} L${x2 + a * 0.6} ${y2 - a}`;
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  return <g>
    <S k="dim" o={o} d={`M${x1} ${y1} L${x2} ${y2}`} />
    <S k="dim" o={o + 1} d={ticks} />
    <S k="dim" o={o + 2} d={heads} />
    {horizontal
      ? <T x={mx} y={my - 7} o={o + 3} className="d-dim-text">{label}</T>
      : <g transform={`rotate(-90 ${mx - 8} ${my})`}><T x={mx - 8} y={my + 3} o={o + 3} className="d-dim-text">{label}</T></g>}
  </g>;
}

/** Leader line from a point on the part to a labelled tag. */
export function Callout({ x, y, lx, ly, label, n, o = 0 }: { x: number; y: number; lx: number; ly: number; label: string; n: number; o?: number }) {
  const { shown, reduce, labels, speed } = useContext(DiagramContext);
  if (!labels) return null;
  const right = lx > x;
  const end = right ? lx + 12 : lx - 12;
  return <g>
    <motion.circle cx={x} cy={y} r={2.6} className="d-accent-fill" initial={reduce ? false : { scale: 0 }} animate={{ scale: shown || reduce ? 1 : 0 }} transition={{ duration: 0.4, delay: o * 0.075 * speed }} style={{ transformOrigin: `${x}px ${y}px` }} />
    <S k="dim" o={o} d={`M${x} ${y} L${lx} ${ly} L${end} ${ly}`} />
    <T x={right ? end + 4 : end - 4} y={ly + 3} o={o + 2} anchor={right ? "start" : "end"} className="d-callout-text">{`${String(n).padStart(2, "0")} ${label}`}</T>
  </g>;
}
