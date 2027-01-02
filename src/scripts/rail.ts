// Takes the coin of the sorter down the page. The browser moves it with the scroll by itself: this only says beforehand where
// the coin is at each position, and says it again when the layout or the coin changes.
import { keyframes, rounded, schedule, sweep, type Leg, type Point } from "./track";

const TURN = (35 * Math.PI) / 180; // how a coin lies in the sorter
const PULL = 9; // how hard a coin that is behind is drawn to where the visitor is, each second
const GLOW = 28; // pixels of scroll in which a slot lights up, before the coin lies in it
const DAWN = 140; // and its heading
// What is left of the fall: up and down again, and then a quarter as high in half of the time.
const REBOUND_MS = 390;
const RISE = "cubic-bezier(0.3333, 0.6667, 0.6667, 1)";
const FALL = "cubic-bezier(0.3333, 0, 0.6667, 0.3333)";

const textOf = (element: Element) => {
  const text = document.createRange();
  text.selectNodeContents(element);
  return text;
};

export function startRail(main: HTMLElement): void {
  const one = (selector: string) => main.querySelector<HTMLElement>(selector)!;
  const all = (selector: string) => [...main.querySelectorAll<HTMLElement>(selector)];
  const scroller = document.documentElement;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const level = matchMedia("(min-width: 60rem)");
  const path = one("[data-track] path");
  const runner = one("[data-runner]");
  const machine = one("[data-machine]");
  const stops = all("[data-stop]");

  let run: Animation[] = [];
  // While the coin rolls in the sorter it is the sorter's. After that it is the rail's, from this position of the scroll on.
  let rolling = true;
  let settledAt = 0;
  // The position of the scroll that the coin is at, while it is behind the visitor.
  let behind: number | undefined;
  // Between which positions the coin lies in each slot, and in which of them it does.
  let rests: [number, number][] = [];
  let lying = -1;
  let rebound: Animation | undefined;

  const coinInSorter = () => {
    const { value } = main.querySelector<HTMLInputElement>('[name="example"]:checked')!;
    return one(`[data-coin][data-job="${value}"]`);
  };

  /** Where everything is, from the top left corner of `main`. */
  const measure = () => {
    const origin = main.getBoundingClientRect();
    const box = (element: Element | Range) => {
      const { left, right, top, bottom, width, height } = element.getBoundingClientRect();
      return {
        left: left - origin.left,
        right: right - origin.left,
        top: top - origin.top,
        bottom: bottom - origin.top,
        x: left - origin.left + width / 2,
        y: top - origin.top + height / 2,
        radius: width / 2,
      };
    };
    const wraps = all("section > .wrap").map(box);
    const headings = stops.map((stop, i) => {
      const heading = stop.closest("h2")!;
      const hole = box(stop);
      const coin = box(stop.firstElementChild!);
      const lines = [...textOf(heading).getClientRects()].filter((line) => line.bottom - origin.top < hole.top);
      const longest = Math.max(0, ...lines.map((line) => line.right - origin.left));
      return {
        ...coin,
        middle: box(heading).y,
        /** The rail comes down into the slot, or beside it where an earlier line of the heading is longer. */
        over: Math.max(coin.x, longest + hole.radius + 6),
        /** The space between this section and the one before, in which the rail changes sides. */
        gap: [wraps[i].bottom + 10, box(heading).top - 6] as const,
      };
    });
    return { box, origin, wraps, headings };
  };

  /** From the sorter to the first heading: the drawn line, and the way of the coin that lies there now. */
  const first = ({ box, headings: [heading] }: ReturnType<typeof measure>) => {
    const coin = box(coinInSorter());
    const rail = box(one("[data-rail]"));
    const arrive = (x: number) => [
      ...sweep(x, heading.over, ...heading.gap),
      { x: heading.over, y: heading.y },
      heading,
    ];
    if (!level.matches) {
      // The rail stands on end, and only runs on.
      const x = rail.right - 1;
      return {
        coin,
        drawn: [[{ x, y: rail.bottom - 1 }, ...arrive(x)]],
        way: [coin, { x, y: coin.y }, ...arrive(x)],
        within: heading.gap[0] - coin.y,
      };
    }
    // The slots open below on a line that runs under all of them, and down between two of the layers' names. The coin that no
    // slot takes rolls on to where the same line leaves the sorter's rail.
    const slots = all("[data-slot]").map(box);
    const names = all("[data-name]").map(box);
    const under = (slots[0].bottom + names[0].top) / 2;
    const lane = names[2].left - 14;
    const end = names[5].left + (names[5].left - names[4].left) * 0.72;
    const edge = { x: end, y: rail.top + ((rail.bottom - rail.top) * (end - rail.left)) / (rail.right - rail.left) };
    const turn = { x: end, y: under };
    const down = [{ x: lane, y: under }, ...arrive(lane)];
    const out = slots.map((slot) => [{ x: slot.x, y: slot.bottom }, { x: slot.x, y: under }, ...down]);
    const slot = slots.findIndex(({ x }) => Math.abs(x - coin.x) < 2);
    return {
      coin,
      drawn: [[edge, turn, ...down], ...out],
      way: slot < 0 ? [coin, edge, turn, ...down] : [coin, ...out[slot]],
      within: slot < 0 ? 120 : under - coin.y,
    };
  };

  const stop = (animations: Animation[]) => animations.forEach((animation) => animation.cancel());
  const halt = () => {
    rests = [];
    rebound?.cancel();
    stop(run);
    run = []; // which ends a chase too
  };

  const slotAt = (place: number) => rests.findIndex(([lands, leaves]) => place >= lands && place <= leaves);
  /** The scroll can't give the coin weight, because it stops with the visitor. So the coin settles on its own as it lands. */
  const land = (place: number) => {
    const slot = slotAt(place);
    if (slot === lying) return;
    lying = slot;
    rebound?.cancel();
    if (slot < 0) return;
    const height = 0.9 * stops[slot].firstElementChild!.getBoundingClientRect().width * 0.5;
    rebound = runner.animate(
      [
        { translate: "0 0", easing: RISE },
        { translate: `0 ${-height}px`, easing: FALL, offset: 1 / 3 },
        { translate: "0 0", easing: RISE, offset: 2 / 3 },
        { translate: `0 ${-height / 4}px`, easing: FALL, offset: 5 / 6 },
        { translate: "0 0" },
      ],
      REBOUND_MS,
    );
  };

  const lay = () => {
    const page = measure();
    const { origin, wraps, headings } = page;
    const { coin, drawn, way, within } = first(page);
    const margin = (wraps[0].right + origin.width) / 2;
    // On a wide page the rail goes down between the jobs in the table and what does them.
    const table = page.box(one("table"));
    const jobsEnd = Math.max(...all("tbody th").map((job) => page.box(textOf(job)).right)) + headings[0].radius + 10;
    const rest = headings.slice(1).map((to, i): Point[] => {
      const from = headings[i];
      if (level.matches) {
        const beside = i ? from.x : Math.max(from.x, jobsEnd);
        return [
          from,
          ...sweep(from.x, beside, from.y + from.radius, i ? to.gap[0] : table.top),
          ...sweep(beside, to.over, ...to.gap),
          { x: to.over, y: to.y },
          to,
        ];
      }
      return [from, { x: margin, y: from.y }, ...sweep(margin, to.over, ...to.gap), { x: to.over, y: to.y }, to];
    });
    path.setAttribute(
      "d",
      [...drawn, ...rest]
        .map(
          (line) =>
            `M${rounded(line)
              .map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`)
              .join("L")}`,
        )
        .join(""),
    );

    const end = scroller.scrollHeight - scroller.clientHeight;
    if (still.matches || !("ScrollTimeline" in window) || end < 1) {
      delete main.dataset.run;
      return halt();
    }
    main.dataset.run = rolling ? "sorter" : "rail";
    if (rolling) return halt();

    // The coin waits until the visitor has the whole sorter in the window, and its jobs begin to leave it.
    const jobs = page.box(one('[role="radiogroup"]'));
    const ready = Math.max(jobs.top, page.box(machine).bottom - scroller.clientHeight, settledAt);
    const times = schedule(
      ready,
      headings.map(({ middle }) => middle),
      scroller.clientHeight,
      end,
    );
    const legs = [way, ...rest].map((line, i): Leg => {
      const points = rounded(line);
      return i
        ? { points, from: headings[i - 1].radius, to: headings[i].radius, within: 1 }
        : { points, from: coin.radius, to: headings[0].radius, within };
    });
    runner.style.width = runner.style.height = `${2 * coin.radius}px`;
    const frames = keyframes(legs, times, { end, height: scroller.clientHeight }, TURN);
    const lit = { boxShadow: "inset 0 0 0 1.5px var(--gold)" };
    const unlit = { boxShadow: "inset 0 0 0 1.5px var(--rail)" };
    const play = (timing: KeyframeAnimationOptions) => {
      const at = (scroll: number) => Math.min(1, Math.max(0, scroll / end));
      return [
        runner.animate(frames, { ...timing, fill: "both" }),
        ...stops.map((stop, i) => {
          const [lands, leaves] = rests[i];
          const after = leaves < end ? unlit : lit;
          const rim = [
            { offset: 0, ...unlit },
            { offset: at(lands - GLOW), ...unlit },
            { offset: at(lands), ...lit },
            { offset: at(leaves), ...lit },
            { offset: at(leaves + GLOW), ...after },
            { offset: 1, ...after },
          ];
          return stop.animate(rim, { ...timing, fill: "both" });
        }),
        // A heading waits in the colour of quiet text, and stays lit once its point is made.
        ...stops.map((stop, i) =>
          stop.closest("h2")!.animate(
            [
              { offset: 0, color: "var(--muted)" },
              { offset: at(rests[i][0] - DAWN), color: "var(--muted)" },
              { offset: at(rests[i][0]), color: "var(--ink)" },
              { offset: 1, color: "var(--ink)" },
            ],
            { ...timing, fill: "both" },
          ),
        ),
      ];
    };
    rests = times.map(([, lands], i) => [lands, times[i + 1]?.[0] ?? Infinity]);
    lying = slotAt(behind ?? scrollY);
    const before = run;
    const follow = () => {
      const last = run;
      // Context7: /mdn/content, "ScrollTimeline constructor with Element.animate"
      run = play({ timeline: new ScrollTimeline({ source: scroller }) });
      // They start with the next frame, and until then the ones before them hold the coin.
      Promise.all(run.map(({ ready }) => ready)).then(
        () => stop(last),
        () => stop(last),
      );
    };
    if (behind === undefined) return follow();

    // It gains speed towards where the visitor is now, loses it as it gets there, and goes with them from then on.
    let place = Math.max(behind, times[0][0]);
    let speed = 0;
    let then = performance.now();
    const chase = play({ duration: 1000 });
    chase.forEach((animation) => animation.pause());
    run = chase;
    const step = (now: number) => {
      if (run !== chase) return;
      const seconds = Math.min(0.03, Math.max(0, now - then) / 1000);
      then = now;
      speed += ((scrollY - place) * PULL * PULL - 2 * PULL * speed) * seconds;
      place += speed * seconds;
      if (Math.abs(scrollY - place) < 0.5 || Math.max(scrollY, place) <= times[0][0]) {
        behind = undefined;
        return follow();
      }
      behind = place;
      for (const animation of chase) animation.currentTime = (1000 * place) / end;
      land(place);
      requestAnimationFrame(step);
    };
    step(then);
    stop(before);
  };

  const motions = () => coinInSorter().getAnimations({ subtree: true });
  const settle = () => {
    if (!rolling) return;
    rolling = false;
    // Its way starts from where it comes to lie.
    for (const motion of motions()) motion.finish();
    settledAt = scrollY;
    behind = 0;
    lay();
  };
  const roll = () => {
    rolling = true;
    lay();
    // Another job cancels them, and then the new coin is the one to wait for.
    Promise.all(motions().map(({ finished }) => finished)).then(settle, () => {});
  };

  one('[role="radiogroup"]').addEventListener("change", roll);
  still.addEventListener("change", roll);
  addEventListener("resize", () => lay());
  addEventListener("scroll", () => behind === undefined && land(scrollY), { passive: true });
  // The form grows when it names a problem.
  new ResizeObserver(() => lay()).observe(main);
  // A visitor who is past the sorter doesn't wait for its coin. What is below the window counts as in it.
  new IntersectionObserver(
    ([{ isIntersecting }]) => {
      if (!isIntersecting) settle();
    },
    { rootMargin: "0px 0px 100000px 0px" },
  ).observe(machine);
  roll();
}
