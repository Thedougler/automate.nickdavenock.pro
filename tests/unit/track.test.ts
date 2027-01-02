import { describe, expect, it } from "vitest";
import { fly, releases, rounded, track, type Leg } from "../../src/scripts/track";

// Down 300 pixels, and then level for 200.
const leg: Leg = {
  points: rounded([
    { x: 0, y: 0 },
    { x: 0, y: 300 },
    { x: 200, y: 300 },
  ]),
  from: 10,
  to: 10,
  within: 1,
};
const way = track([leg], 0);
const end = way.rests[1];

describe("the coin's fall", () => {
  it("gains speed with the height that it falls, and doesn't stop before it is there", () => {
    const fall = fly(way, 0, end);
    const at = (y: number) => fall.find(({ place }) => place.y >= y)!;
    // The square of the speed grows with the height.
    const pull = ({ speed, place }: (typeof fall)[number]) => speed ** 2 / place.y;
    expect(pull(at(240)) / pull(at(60))).toBeCloseTo(1, 6);
    for (const [i, { speed }] of fall.entries()) if (i) expect(speed).toBeGreaterThanOrEqual(fall[i - 1].speed);
    expect(fall.at(-1)!.place.gone).toBe(end);
  });

  it("goes on with the speed that it has, and up it runs out of speed as it arrives", () => {
    expect(fly(way, 100, end, 500)[0].speed).toBe(500);
    const up = fly(way, end, 0);
    expect(up.at(-1)!.place.gone).toBe(0);
    expect(up.at(-1)!.speed).toBe(0);
  });

  it("turns the coin exactly as far as it travels", () => {
    for (const [i, place] of way.places.entries()) {
      if (!i) continue;
      const before = way.places[i - 1];
      expect(Math.abs(place.angle - before.angle) * 10).toBeCloseTo(place.gone - before.gone, 6);
    }
  });
});

describe("when the coin is let go", () => {
  const order = (lets: { down: number; up: number }[], end: number) => {
    for (const [i, { down, up }] of lets.entries()) {
      expect(up, "it is in the sorter at the top of the page").toBeGreaterThan(0);
      expect(up, "a scroll to and fro doesn't throw it about").toBeLessThan(down);
      expect(down).toBeLessThan(end);
      if (i) expect(down).toBeGreaterThan(lets[i - 1].down);
    }
  };

  it("is once the next slot is in the window, and not while the sorter is in use", () => {
    const lets = releases([1200, 2400, 3600], { home: 700, ready: 500, height: 1000, end: 4000 });
    expect(lets.map(({ down }) => down)).toEqual([500, 1580, 2780]);
    order(lets, 4000);
  });

  it("is before the page ends, in a window that is almost as tall", () => {
    order(releases([1000, 1700, 2300], { home: 700, ready: 60, height: 2400, end: 30 }), 30);
  });
});
