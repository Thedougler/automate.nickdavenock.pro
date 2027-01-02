import { describe, expect, it } from "vitest";
import { keyframes, rounded, schedule, type Leg } from "../../src/scripts/track";

const parse = (frame: Keyframe) => {
  const [x, y, turn, scale] = (frame.transform as string).match(/-?[\d.]+(?=px|rad|\))/g)!.map(Number);
  return { x, y, turn, scale };
};

describe("the coin's way", () => {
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

  it("turns the coin exactly as far as it travels, and not while it rests", () => {
    const frames = keyframes([leg], [[100, 400]], { end: 1000, height: 900 }, 0).map(parse);
    let turned = 0;
    for (const [i, frame] of frames.entries()) {
      if (!i) continue;
      const before = frames[i - 1];
      const moved = Math.hypot(frame.x - before.x, frame.y - before.y);
      const turn = Math.abs(frame.turn - before.turn) * 10;
      expect(Math.abs(turn - moved), `between frames ${i - 1} and ${i}`).toBeLessThan(0.3);
      turned += turn;
    }
    expect(turned).toBeGreaterThan(450);
    expect(frames[0]).toEqual(frames[1]);
    expect(frames.at(-1)).toEqual(frames.at(-2));
  });
});

describe("when the coin rests", () => {
  it("is while the middle of a heading is in the middle third of the window", () => {
    expect(schedule(100, [1200, 2400, 3600], 900, 4000)).toEqual([
      [100, 600],
      [900, 1800],
      [2100, 3000],
    ]);
  });

  it("is at the last heading where a tall window ends the page early, with every leg still in order", () => {
    const end = 500;
    const legs = schedule(60, [1000, 1700, 2300], 2400, end);
    expect(legs.at(-1)![1]).toBe(end);
    const all = legs.flat();
    expect(all).toEqual([...all].sort((a, b) => a - b));
    expect(all[0]).toBeGreaterThanOrEqual(0);
    for (const [from, to] of legs) expect(to).toBeGreaterThan(from);
  });
});
