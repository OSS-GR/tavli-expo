/**
 * The game's flights (`features/board/flights.ts`) for the 3D board (parity
 * C4, C7, R6, P6): when each checker leaves, its stops on the way and how
 * long each leg takes. The screen decides the timing (a hit's delay, the
 * other player's slower turn, fast forward); the 3D board flies its checkers
 * on it instead of its own easing. Pure: no three.js here.
 *
 * A checker that moves twice in one turn (a double) has two flights, the
 * second starting where the first lands. They join into one chain, so one
 * checker flies both.
 */
import type { PlayerId } from '@tavli/engine';

/** A point on the board, in model points. */
export interface ModelPoint {
  readonly x: number;
  readonly y: number;
}

/** One flight, in model points. */
export interface Flight3D {
  readonly id: string;
  readonly owner: PlayerId;
  readonly from: ModelPoint;
  readonly to: ModelPoint;
  readonly via: readonly ModelPoint[];
  /** When it leaves, ms after the flights arrive. */
  readonly delay: number;
  /** The time of one leg, ms. */
  readonly legMs: number;
}

/** One straight leg: from `from` to `to`, starting `start` ms after the flights arrive. */
export interface Leg {
  readonly start: number;
  readonly ms: number;
  readonly from: ModelPoint;
  readonly to: ModelPoint;
}

/** The legs one checker flies, in order, and where it lands last. */
export interface Chain {
  readonly owner: PlayerId;
  readonly ids: readonly string[];
  readonly legs: readonly Leg[];
  readonly to: ModelPoint;
}

/** How near two points must be to be the same place, model points. */
const SAME_PLACE = 1;

function near(a: ModelPoint, b: ModelPoint): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) < SAME_PLACE;
}

function legsOf(f: Flight3D): Leg[] {
  const stops = [f.from, ...f.via, f.to];
  return stops.slice(1).map((to, i) => ({
    start: f.delay + i * f.legMs,
    ms: f.legMs,
    from: stops[i]!,
    to,
  }));
}

/** The flights joined into one chain per checker, in the order they leave. */
export function chainFlights(flights: readonly Flight3D[]): Chain[] {
  const chains: { owner: PlayerId; ids: string[]; legs: Leg[] }[] = [];
  const order = [...flights].sort((a, b) => a.delay - b.delay);
  for (const f of order) {
    const legs = legsOf(f);
    const first = legs[0];
    if (!first) continue;
    // The checker that landed where this one leaves, before it leaves.
    const before = chains.find((c) => {
      const last = c.legs[c.legs.length - 1]!;
      return c.owner === f.owner && near(last.to, f.from) && last.start + last.ms <= first.start;
    });
    if (before) {
      before.ids.push(f.id);
      before.legs.push(...legs);
    } else {
      chains.push({ owner: f.owner, ids: [f.id], legs });
    }
  }
  return chains.map((c) => ({ ...c, to: c.legs[c.legs.length - 1]!.to }));
}

/** Ease in and out over a leg (0..1). */
export function legEase(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
}

/** Where a chain is `elapsed` ms in: the leg under way and how far along it (0..1), or waiting. */
export function chainAt(
  legs: readonly Leg[],
  elapsed: number,
): { leg: number; t: number } | { done: true } {
  for (let i = 0; i < legs.length; i += 1) {
    const leg = legs[i]!;
    // Waiting for this leg: at its start (the last leg's end).
    if (elapsed < leg.start) return { leg: i, t: 0 };
    if (elapsed < leg.start + leg.ms) return { leg: i, t: (elapsed - leg.start) / leg.ms };
  }
  return { done: true };
}
