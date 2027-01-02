// The contact form. Without JavaScript it posts as a plain form and the server answers with a page. With it, the visitor
// stays where they are. The server checks every message again, and its answer is final.
export type Field = "name" | "reach" | "job";
type Problems = Partial<Record<Field, string>>;

const FIELDS: Field[] = ["name", "reach", "job"];
const EMAIL = /^[^\s@<>,;]+@([^\s@.<>,;]+\.)+[^\s@.<>,;]{2,}$/;

/** The number of characters as the server counts them: an emoji is one. */
const length = (text: string) => [...text].length;

/** What contains an @ is taken for an email address, and anything else with a digit for a phone number. */
function reachProblem(reach: string): string | undefined {
  if (reach.includes("@"))
    return length(reach) > 254 || !EMAIL.test(reach) ? "Enter an email address like name@example.com." : undefined;
  const digits = reach.replace(/[^0-9]/g, "").length;
  if (!digits) return "Enter a phone number or an email address.";
  if (digits < 10 || digits > 15) return "Enter a phone number of 10 to 15 digits, with its area code.";
  if (length(reach) > 40) return "Shorten your phone number to 40 characters.";
}

/** The problem of each field that has one. server/contact.go has the same rules, and tests/contact-cases.json holds both
 * to them. */
export function validate(message: Record<Field, string>): Problems {
  const [name, reach, job] = FIELDS.map((field) => message[field].trim());
  const problems: Problems = {};
  if (!name) problems.name = "Enter your name.";
  else if (length(name) > 120) problems.name = "Shorten your name to 120 characters.";

  const wrongReach = reachProblem(reach);
  if (wrongReach) problems.reach = wrongReach;

  if (!job) problems.job = "Tell me which job eats up your time.";
  else if (length(job) > 4000) problems.job = "Shorten this to 4,000 characters.";
  return problems;
}

/** `replyNote` is the sentence beside the form that says when Nick answers. */
export function initContact(form: HTMLFormElement, replyNote: HTMLElement): void {
  const part = <E extends HTMLElement>(selector: string) => form.querySelector<E>(selector)!;
  const control = (field: Field) => part<HTMLInputElement | HTMLTextAreaElement>(`[name="${field}"]`);
  const status = part("[data-status]");
  const otherWay = part("[data-other-way]");
  const confirmation = part("[data-confirmation]");
  const website = part<HTMLInputElement>('[name="website"]');
  const button = part('button[type="submit"]');
  const started = Date.now();

  const say = (text: string, failed = false, offerEmail = false) => {
    status.textContent = text;
    status.toggleAttribute("data-failed", failed);
    otherWay.hidden = !offerEmail;
    // Nobody answers a message that couldn't be sent. The note keeps its space, so that the form doesn't jump.
    if (offerEmail) replyNote.style.visibility = "hidden";
  };
  const read = () => Object.fromEntries(FIELDS.map((field) => [field, control(field).value])) as Record<Field, string>;
  const isMarked = (field: Field) => control(field).getAttribute("aria-invalid") === "true";
  const mark = (field: Field, problem = "") => {
    control(field).setAttribute("aria-invalid", String(!!problem));
    part(`#c-${field}-problem`).textContent = problem;
  };
  const show = (problems: Problems) => {
    for (const field of FIELDS) mark(field, problems[field]);
    const first = FIELDS.find((field) => problems[field]);
    if (first) control(first).focus();
  };

  // A field stops saying that it is wrong as soon as it is right.
  form.addEventListener("input", () => {
    if (!FIELDS.some(isMarked)) return;
    const problems = validate(read());
    for (const field of FIELDS) if (isMarked(field) && !problems[field]) mark(field);
    if (!FIELDS.some(isMarked)) say("");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    // Not `disabled`, which would drop a keyboard user's place in the page.
    if (button.getAttribute("aria-disabled") === "true") return;
    const message = read();
    const problems = validate(message);
    show(problems);
    say("");
    if (Object.keys(problems).length) {
      // For a screen reader too: when the focus was in the first of them already, nothing else is read out.
      say("Your message isn't sent yet. Check the notes under the fields.", true);
      return;
    }

    button.setAttribute("aria-disabled", "true");
    say("Sending…");
    try {
      const response = await fetch(form.action, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...message, website: website.value, started }),
      });
      // The gateway's own answers aren't JSON.
      const answer = (await response.json().catch(() => ({}))) as { message?: string; problems?: Problems };
      if (response.ok && answer.message) {
        form.reset();
        form.dataset.sent = "";
        replyNote.style.visibility = "hidden"; // the confirmation says it
        say("");
        confirmation.textContent = `${answer.message} ${replyNote.textContent}`;
        confirmation.hidden = false;
        // It is at the top of the form, and the visitor is at the end.
        form.closest("section")!.scrollIntoView();
        confirmation.focus({ preventScroll: true });
      } else {
        show(answer.problems ?? {});
        say(
          answer.message ?? "Your message didn't send. Please try again in a few minutes.",
          true,
          response.status !== 422,
        );
      }
    } catch {
      say("Your message didn't send. Check your connection and try again.", true, true);
    } finally {
      button.removeAttribute("aria-disabled");
    }
  });
}
