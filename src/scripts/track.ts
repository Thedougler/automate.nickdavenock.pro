// The coin's way down the page, without the page: lines with round corners, when the coin is where on them, and the keyframes
// that follow. The rail is drawn from the same points as the coin runs on, so the two can't part.
export type Point = { x: number; y: number };

/** One way from a place where the coin rests to the next. */
export type Leg = {
  points: Point[];
  /** The coin's radius where it leaves, where it arrives, and after how much of the way it has the second. */
  from: number;
  to: number;
  within: number;
};

const CORNER = 32;
// The coin gains speed over the first part of a leg, and loses some over as long a part at the end. It lands with the rest.
const RAMP = 0.3;
const LANDING = 0.45;
const FULL = 1 - RAMP + (RAMP * LANDING) / 2; // what it covers at a full speed of 1
const STEP = 6;
const MOST = 400; // keyframes of a leg

const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const between = (a: Point, b: Point, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** The line through the points with its corners rounded, as points so close that it looks like a curve. */
export function rounded(points: Point[]): Point[] {
  const corners = points.filter((p, i) => i === 0 || distance(p, points[i - 1]) > 0.5);
  return corners.flatMap((corner, i) => {
    const before = corners[i - 1];
    const after = corners[i + 1];
    if (!before || !after) return [corner];
    const cut = Math.min(CORNER, distance(before, corner) / 2, distance(corner, after) / 2);
    const start = between(corner, before, cut / distance(before, corner));
    const end = between(corner, after, cut / distance(corner, after));
    return Array.from({ length: 13 }, (_, n) => {
      const t = n / 12;
      return between(between(start, corner, t), between(corner, end, t), t);
    });
  });
}

/** From one column down into another, between two heights: one sweep where the columns are close, or else a bend, a level
 * stretch and a bend. */
export function sweep(from: number, to: number, top: number, bottom: number): Point[] {
  const middle = (top + bottom) / 2;
  if (Math.abs(to - from) > 1.2 * (bottom - top))
    return [
      { x: from, y: middle },
      { x: to, y: middle },
    ];
  return Array.from({ length: 25 }, (_, n) => {
    const t = n / 24;
    const bend = (a: number, b: number, c: number, d: number) =>
      a * (1 - t) ** 3 + 3 * b * t * (1 - t) ** 2 + 3 * c * t ** 2 * (1 - t) + d * t ** 3;
    return { x: bend(from, from, to, to), y: bend(top, middle, middle, bottom) };
  });
}

/** How much of a leg is behind the coin after a share `t` of its time. */
export function eased(t: number): number {
  const slowing = Math.max(0, t - (1 - RAMP));
  const covered = t < RAMP ? (t * t) / (2 * RAMP) : t - RAMP / 2 - ((1 - LANDING) * slowing * slowing) / (2 * RAMP);
  return covered / FULL;
}

/** From which scroll position to which each leg lasts. The coin rests while the middle of a heading is in the middle third of
 * the window. Where headings are too close for that, or the page ends first, it rests for less. */
export function schedule(leave: number, headings: number[], height: number, end: number): [number, number][] {
  const legs = headings.map((heading, i): [number, number] => [
    i ? headings[i - 1] - height / 3 : leave,
    heading - (2 * height) / 3,
  ]);
  const least = Math.min(160, end / legs.length);
  legs.forEach((leg, i) => {
    const middle = (leg[0] + leg[1]) / 2;
    if (i && leg[1] - leg[0] < least) legs[i] = [middle - least / 2, middle + least / 2];
  });
  // From the last back, so that the coin is in the last slot where the page ends. Then from the first on.
  let limit = end;
  for (const leg of [...legs].reverse()) {
    leg[1] = Math.min(leg[1], limit);
    leg[0] = limit = Math.min(leg[0], leg[1] - least);
  }
  limit = 0;
  for (const leg of legs) {
    leg[0] = Math.max(leg[0], limit);
    leg[1] = limit = Math.max(leg[1], leg[0] + least);
  }
  return legs;
}

/** How far along its points the coin is after each share of a leg. A pixel to the side takes `level` as much of the scroll as
 * one down. */
function pace(points: Point[], level: number) {
  const lengths = [0];
  const costs = [0];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    lengths.push(lengths[i - 1] + distance(a, b));
    costs.push(costs[i - 1] + Math.abs(b.y - a.y) + level * Math.abs(b.x - a.x));
  }
  const at = (t: number) => {
    const spent = costs.at(-1)! * eased(t);
    const next = costs.findIndex((cost, i) => i > 0 && cost >= spent);
    const i = next < 0 ? points.length - 1 : next;
    const share = Math.min(1, (spent - costs[i - 1]) / (costs[i] - costs[i - 1] || 1));
    return {
      point: between(points[i - 1], points[i], share),
      gone: lengths[i - 1] + (lengths[i] - lengths[i - 1]) * share,
    };
  };
  return { at, total: lengths.at(-1)!, level };
}

/** The pace at which the coin stays in the window. Where the window is low, it has to be quicker on a level stretch, or the
 * page scrolls away from it. */
function paceInWindow(points: Point[], [start, stop]: [number, number], height: number, radius: number) {
  const stays = ({ at }: ReturnType<typeof pace>) =>
    Array.from({ length: 61 }, (_, i) => at(i / 60).point.y - start - ((stop - start) * i) / 60).every(
      (y) => y > 1.5 * radius && y < height - 1.5 * radius,
    );
  const paces = [1, 0.7, 0.5, 0.35, 0.25, 0.15, 0.1].map((level) => pace(points, level));
  return paces.find(stays) ?? paces.at(-1)!;
}

/** What the coin does over the whole scroll of the page, from 0 to `end`. */
export function keyframes(
  legs: Leg[],
  times: [number, number][],
  { end, height }: { end: number; height: number },
  turn: number,
): Keyframe[] {
  const size = legs[0].from;
  const frames: Keyframe[] = [];
  let angle = turn;
  const put = (scroll: number, { x, y }: Point, radius: number) =>
    frames.push({
      // Never before the one that precedes it, which a browser refuses.
      offset: Math.min(1, Math.max(Number(frames.at(-1)?.offset ?? 0), scroll / end)),
      transform: `translate(${(x - size).toFixed(2)}px,${(y - size).toFixed(2)}px) rotate(${angle.toFixed(4)}rad) scale(${(radius / size).toFixed(4)})`,
    });

  put(0, legs[0].points[0], size);
  legs.forEach(({ points, from, to, within }, leg) => {
    const [start, stop] = times[leg];
    // The sorter is still in the window while the coin is on the first leg.
    const { at, total, level } = leg ? paceInWindow(points, times[leg], height, from) : pace(points, 1);
    // It turns the way it would on a floor.
    const way = points.at(-1)!.x < points[0].x ? -1 : 1;
    const count = Math.min(MOST, Math.ceil(total / level / FULL / STEP));
    let before = 0;
    for (let i = 0; i <= count; i++) {
      const { point, gone } = at(i / count);
      const radius = from + (to - from) * eased(Math.min(1, gone / within));
      angle += (way * (gone - before)) / radius;
      before = gone;
      put(start + ((stop - start) * i) / count, point, radius);
    }
  });
  frames.push({ ...frames.at(-1)!, offset: 1 });
  return frames;
}
