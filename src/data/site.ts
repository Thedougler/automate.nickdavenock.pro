// The site facts: what the page, its metadata and the tests say about Nick's offer, each defined once. PRODUCT.md has the
// facts Nick confirmed; nothing else goes here. tests/unit/facts.test.ts fails when another file repeats the rate, a town,
// the email address or the time to answer.
export const rate = "$95 an hour";
export const towns = ["Courtenay", "Comox", "Cumberland"];
export const email = "automate@nickdavenock.pro";
export const replyTime = "within one working day";

// "A, B and C": British English has no comma before "and".
export const townList = new Intl.ListFormat("en-GB").format(towns);
// "A, B or C".
const eitherTown = new Intl.ListFormat("en-GB", { type: "disjunction" }).format(towns);

// It suits a visitor who left only a phone number too.
export const reply = `I'll get back to you ${replyTime}.`;

// The region the towns are in, by the name people search for.
const region = "the Comox Valley";

// What the first screen says: the promise, and who Nick is and what he does about it.
export const promise = "Never think about that job again";
export const offer = `I'm Nick, an AI and automation consultant for small businesses in ${townList}. I find the simplest thing that gets a job to look after itself.`;

// What a search result and a shared link say. They show about 60 characters of the title and 160 of the description.
export const title = `AI and automation consultant, ${towns[0]} and ${region}`;
export const description = `I help small businesses in ${region} get repetitive jobs to look after themselves. I work in ${townList}. The first visit is free.`;

// The layers, from the simplest up, and then what remains when none of them can do the job.
export const layers = ["Change the setup", "A device", "A setting", "Software", "AI", "None of them"];

// Jobs, each with a line for every layer up to the one that fits: why the earlier ones fall short, and last why this one
// works. They show how Nick thinks, and none describes a client.
export const examples = [
  { job: "Notice that stock is low", lines: ["Two bins. When the front one is empty, reorder."] },
  {
    job: "Turn off the lights and signs",
    lines: ["Someone still has to remember.", "A timer. No software to break."],
  },
  {
    job: "Remind customers about appointments",
    lines: [
      "A note still needs someone to read it.",
      "It can't know who's booked.",
      "Your booking tool may already do it. Turn it on.",
    ],
  },
  {
    job: "Copy web orders into the accounts",
    lines: [
      "Someone still types them in.",
      "No device can read an order.",
      "Your two programs don't talk.",
      "The fields are the same every time, so fixed rules can copy them.",
    ],
  },
  {
    job: "Type in supplier invoices",
    lines: [
      "Someone still types them in.",
      "No device can read an invoice.",
      "Your accounts can't read them.",
      "Every supplier's looks different.",
      "AI reads them. Fixed rules check that the totals add up.",
    ],
  },
  {
    job: "Price custom work from photos",
    lines: [
      "Every job is different.",
      "Every job is different.",
      "Nothing you own can judge it.",
      "No rule covers it.",
      "It can guess, and be wrong.",
      "Keep doing it yourself. One bad quote can wipe out the savings.",
    ],
  },
];
// The one that is picked when the page opens.
export const openingExample = examples[3];

// Nick's own systems, as proof of what he can do. He chose these five and their order. PRODUCT.md, "Own systems", has the
// limit of each claim.
export const ownSystems = [
  { job: "Get your message to me", setUp: "The form on this page reaches my phone", ai: false },
  {
    job: "Restart a frozen server",
    setUp: "Most of mine restart themselves. If one stays down, its work moves to another",
    ai: false,
  },
  {
    job: "Undo a bad update",
    setUp: "Where an app allows it, a new version is tried first. If it fails, the old one stays",
    ai: false,
  },
  { job: "Write and test software", setUp: "AI agents do the work. Fixed rules decide what ships", ai: true },
  {
    job: "Spot a cat at the food dish",
    setUp: "A camera recognises the cat, saves a clip, and the house can comment on it aloud",
    ai: true,
  },
];

// What happens from the free visit on, in order.
export const steps = [
  {
    title: "A free visit",
    text: `I come to you in ${eitherTown}, or we talk by phone. We go through up to three jobs.`,
  },
  {
    title: "A written answer",
    text: "One page: the cheapest thing that will work and last, what to leave alone, and why. It's yours, whoever you hire.",
  },
  { title: "You choose", text: "I give you a written estimate with a cap before any paid work starts." },
  {
    title: "You own it, and forget it",
    text: "It runs in your accounts and tells you if it ever stops. You get instructions your staff can follow.",
  },
];
