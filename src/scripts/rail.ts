// Takes the coin of the sorter down the page. The scroll only lets it go: from then on it falls by itself, whether the visitor
// scrolls on or not, until it lies in the slot.
import { fly, placeAt, releases, rounded, sweep, track, type Leg, type Moment, type Point, type Track } from "./track";

const TURN = (35 * Math.PI) / 180; // how a coin lies in the sorter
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

  // While the coin rolls in the sorter it is the sorter's. After that it is the rail's.
  let rolling = true;
  let way: Track | undefined;
  let lets: ReturnType<typeof releases> = [];
  // Where the coin lies or is on its way to: 0 is the sorter, and then the headings.
  let goal = 0;
  let flight: { animation: Animation; moments: Moment[]; down: boolean } | undefined;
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

  const halt = () => {
    flight?.animation.cancel();
    rebound?.cancel();
    flight = undefined;
    way = undefined;
    goal = 0;
    light(-1);
  };

  /** Lights the slot that the coin lies in, and the headings as far as it has come. */
  const light = (slot: number, lit = slot) =>
    stops.forEach((stop, i) => {
      stop.toggleAttribute("data-full", i === slot);
      stop.closest("h2")!.toggleAttribute("data-lit", i <= lit);
    });

  const look = ({ x, y, angle, radius }: Moment["place"]) => {
    const size = way!.places[0].radius;
    return `translate(${(x - size).toFixed(2)}px,${(y - size).toFixed(2)}px) rotate(${angle.toFixed(4)}rad) scale(${(radius / size).toFixed(4)})`;
  };

  /** Where the coin is now, and how fast it goes. */
  const now = () => {
    if (!flight) return { gone: way!.rests[goal], speed: 0 };
    const time = Number(flight.animation.currentTime) / 1000;
    const { moments } = flight;
    const i = moments.findIndex((moment) => moment.time >= time);
    if (i <= 0) return { gone: moments.at(i)!.place.gone, speed: moments.at(i)!.speed };
    const [a, b] = [moments[i - 1], moments[i]];
    const t = (time - a.time) / (b.time - a.time);
    return { gone: a.place.gone + (b.place.gone - a.place.gone) * t, speed: a.speed + (b.speed - a.speed) * t };
  };

  const land = (down: boolean) => {
    runner.style.transform = look(placeAt(way!, way!.rests[goal]));
    flight?.animation.cancel();
    flight = undefined;
    light(goal - 1);
    if (!down || !goal) return;
    const height = 0.45 * stops[goal - 1].firstElementChild!.getBoundingClientRect().width;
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

  /** Lets the coin go to its goal from where it is, with the speed that it has if it goes on the same way. */
  const launch = ({ gone, speed }: { gone: number; speed: number }) => {
    const to = way!.rests[goal];
    const down = to > gone;
    const moments = fly(way!, gone, to, flight?.down === down ? speed : 0);
    const { time } = moments.at(-1)!;
    rebound?.cancel();
    const last = flight?.animation;
    if (!time) return land(false);
    // What it has passed stays lit, and what it goes back from doesn't.
    light(-1, way!.rests.findLastIndex((rest) => rest <= Math.min(gone, to) + 1) - 1);
    const animation = runner.animate(
      moments.map((moment) => ({ offset: Math.min(1, moment.time / time), transform: look(moment.place) })),
      { duration: time * 1000, fill: "forwards" },
    );
    flight = { animation, moments, down };
    last?.cancel();
    animation.finished.then(
      () => flight?.animation === animation && land(down),
      () => {},
    );
  };

  /** Sends the coin to where the scroll wants it. */
  const aim = () => {
    if (!way) return;
    let next = goal;
    while (next < lets.length && scrollY >= lets[next].down) next++;
    while (next > 0 && scrollY < lets[next - 1].up) next--;
    if (next === goal) return;
    const from = now();
    goal = next;
    launch(from);
  };

  const lay = () => {
    const page = measure();
    const { origin, wraps, headings } = page;
    const { coin, drawn, way: start, within } = first(page);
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
    if (still.matches || end < 1) {
      delete main.dataset.run;
      return halt();
    }
    main.dataset.run = rolling ? "sorter" : "rail";
    if (rolling) return halt();

    const legs = [start, ...rest].map((line, i): Leg => {
      const points = rounded(line);
      return i
        ? { points, from: headings[i - 1].radius, to: headings[i].radius, within: 1 }
        : { points, from: coin.radius, to: headings[0].radius, within };
    });
    runner.style.width = runner.style.height = `${2 * coin.radius}px`;
    // Where it was, as a share of its leg, is where it is on the new way.
    const before = way && { ...now(), rests: way.rests };
    way = track(legs, TURN);
    lets = releases(
      headings.map(({ y }) => y),
      // The visitor can use the sorter until its jobs begin to leave the window.
      { home: coin.y, ready: page.box(one('[role="radiogroup"]')).top, height: scroller.clientHeight, end },
    );
    if (before && flight) {
      const leg = Math.max(
        1,
        before.rests.findIndex((place) => place >= before.gone),
      );
      const share = (before.gone - before.rests[leg - 1]) / (before.rests[leg] - before.rests[leg - 1]);
      launch({ gone: way.rests[leg - 1] + share * (way.rests[leg] - way.rests[leg - 1]), speed: before.speed });
    } else {
      runner.style.transform = look(placeAt(way, way.rests[goal]));
      light(goal - 1);
    }
    aim();
  };

  const motions = () => coinInSorter().getAnimations({ subtree: true });
  const settle = () => {
    if (!rolling) return;
    rolling = false;
    // Its way starts from where it comes to lie.
    for (const motion of motions()) motion.finish();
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
  addEventListener("scroll", aim, { passive: true });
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
