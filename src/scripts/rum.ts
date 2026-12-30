// Real user monitoring (RUM), for this site's own server alone and without cookies: one page view, then each Web Vital as
// the browser settles it. server/rum.go makes metrics of them.
// Context7: /googlechrome/web-vitals, "onLCP onINP onCLS onFCP onTTFB sendBeacon"
import { type Metric, onCLS, onFCP, onINP, onLCP, onTTFB } from "web-vitals";

type Report =
  { kind: "view"; referrer: string } | { kind: "vital"; name: Metric["name"]; value: number; rating: Metric["rating"] };

/** The site a visitor came from, or nothing when it is this one or the browser doesn't tell. */
export function referrerHost(referrer: string, ownHost: string): string {
  if (!referrer) return "";
  const host = new URL(referrer).hostname;
  return host === ownHost ? "" : host;
}

export function startRum(): void {
  const width = window.innerWidth;
  const send = (report: Report) => navigator.sendBeacon("/api/rum", JSON.stringify({ ...report, width }));
  send({ kind: "view", referrer: referrerHost(document.referrer, location.hostname) });
  for (const onVital of [onLCP, onINP, onCLS, onFCP, onTTFB])
    onVital(({ name, value, rating }: Metric) => send({ kind: "vital", name, value, rating }));
}
