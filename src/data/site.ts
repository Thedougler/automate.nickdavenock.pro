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

// What the first screen says: the promise, the offer in one sentence, and how Nick goes about it.
export const promise = "Never think about that job again";
const offerIn = (place: string) => `I help small businesses in ${place} get repetitive jobs to look after themselves.`;
export const offer = offerIn(townList);
export const approach = "Sometimes that takes software, sometimes a simple timer. Often it doesn't need AI.";

// What a search result and a shared link say. They show about 60 characters of the title and 160 of the description.
export const title = `Small-business automation in ${towns[0]} and ${region}`;
export const description = `${offerIn(region)} I work in ${townList}. The first visit is free.`;

// Jobs with Nick's answer to each. They show how he thinks, and none describes a client.
export const examples = [
  {
    job: "Remind customers about appointments",
    answer: "Turn on what you have",
    why: "Many booking tools already do it",
  },
  {
    job: "Copy web orders into the accounts",
    answer: "Ordinary software, no AI",
    why: "The fields are the same every time",
  },
  { job: "Switch off the lights and signs at closing", answer: "A timer", why: "No software to break" },
  { job: "Answer customer emails", answer: "AI can draft, you still check", why: "That's help, not automation" },
  {
    job: "Price custom work from photos",
    answer: "Keep doing it yourself",
    why: "One bad quote can wipe out the savings",
  },
];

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
