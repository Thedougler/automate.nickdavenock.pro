// The coin's way down the page, without the page: lines with round corners, how it falls along them, and when it is let go. The rail is drawn from the same points as the coin runs on, so the two can't part.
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
const STEP = 5;
// In pixels and seconds. What is level counts as a gentle slope, as in the sorter, or a coin that starts on it would stay.
const GRAVITY = 2400;
const SLOPE = 0.3;
const FASTEST = 1500;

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

/** A place on the way, `gone` pixels from its start. */
type Place = Point & { gone: number; radius: number; angle: number };
export type Track = {
  places: Place[];
  /** How far along the way the coin rests: in the sorter, and then at the end of each leg. */
  rests: number[];
};

/** The whole way, with how big the coin is at each place and how far it has turned. */
export function track(legs: Leg[], turn: number): Track {
  const places: Place[] = [{ ...legs[0].points[0], gone: 0, radius: legs[0].from, angle: turn }];
  const rests = [0];
  for (const { points, from, to, within } of legs) {
    const start = places.at(-1)!.gone;
    // It turns the way it would on a floor.
    const way = points.at(-1)!.x < points[0].x ? -1 : 1;
    for (let i = 1; i < points.length; i++) {
      const count = Math.ceil(distance(points[i - 1], points[i]) / STEP);
      for (let n = 1; n <= count; n++) {
        const last = places.at(-1)!;
        const point = between(points[i - 1], points[i], n / count);
        const moved = distance(last, point);
        const shrunk = Math.min(1, (last.gone + moved - start) / within);
        const radius = from + (to - from) * shrunk * (2 - shrunk);
        places.push({ ...point, gone: last.gone + moved, radius, angle: last.angle + (way * moved) / radius });
      }
    }
    rests.push(places.at(-1)!.gone);
  }
  return { places, rests };
}

export function placeAt({ places }: Track, gone: number): Place {
  const i = places.findIndex((place) => place.gone >= gone);
  if (i <= 0) return places.at(i)!;
  const [a, b] = [places[i - 1], places[i]];
  const t = (gone - a.gone) / (b.gone - a.gone);
  const mix = (from: number, to: number) => from + (to - from) * t;
  return { ...between(a, b, t), gone, radius: mix(a.radius, b.radius), angle: mix(a.angle, b.angle) };
}

/** Where the coin is, and how fast it goes, after so many seconds. */
export type Moment = { time: number; place: Place; speed: number };

/** The coin's way from one place to another. Down, it falls: it gains speed with each pixel of height, and keeps it where the
 * rail is level. Up, it goes as if thrown, and arrives as it runs out of speed. */
export function fly(way: Track, from: number, to: number, speed = 0): Moment[] {
  const down = to > from;
  const between = way.places.filter(({ gone }) => gone > Math.min(from, to) && gone < Math.max(from, to));
  const stretch = [placeAt(way, from), ...(down ? between : between.reverse()), placeAt(way, to)];
  const moments: Moment[] = [{ time: 0, place: stretch[0], speed }];
  const length = Math.abs(to - from);
  for (const place of stretch.slice(1)) {
    const last = moments.at(-1)!;
    const moved = Math.abs(place.gone - last.place.gone);
    if (!moved) continue;
    const drop = Math.max(0, place.y - last.place.y) + SLOPE * Math.abs(place.x - last.place.x);
    const left = Math.abs(to - place.gone);
    const next = Math.min(
      FASTEST,
      down ? Math.sqrt(last.speed ** 2 + 2 * GRAVITY * drop) : Math.sqrt(2 * GRAVITY * Math.min(length - left, left)),
    );
    const mean = Math.max(40, (last.speed + next) / 2);
    moments.push({ time: last.time + moved / mean, place, speed: next });
  }
  return moments;
}

/** At which positions of the scroll the coin is let go to each heading, and called back from it. It falls once its slot is in
 * the window, and returns once the place before is, so that the visitor sees it land. */
export function releases(
  slots: number[],
  { home, ready, height, end }: { home: number; ready: number; height: number; end: number },
): { down: number; up: number }[] {
  const gap = Math.min(40, end / (slots.length + 1));
  const downs = slots.map((slot) => slot - 0.82 * height);
  downs[0] = Math.max(downs[0], ready);
  // The page can end before a slot is that high, and can start with it there.
  for (let i = downs.length - 1; i >= 0; i--)
    downs[i] = Math.min(downs[i], end - gap * (downs.length - 1 - i) - gap / 2);
  for (let i = 0; i < downs.length; i++) downs[i] = Math.max(downs[i], i ? downs[i - 1] + gap : gap / 2);
  return downs.map((down, i) => ({
    down,
    up: Math.max(1, Math.min((i ? slots[i - 1] : home) - 0.15 * height, slots[i] - 0.95 * height, down - gap / 3)),
  }));
}
