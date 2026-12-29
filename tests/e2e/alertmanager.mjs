// The relay for the browser tests: a fake Alertmanager that takes each message as an alert and delivers it nowhere. A job
// that says `simulate relay failure` gets a 500. The failure travels with the message, so tests that run at once don't
// disturb each other.
import { createServer } from "node:http";

createServer(async (request, response) => {
  if (request.method === "GET" && request.url === "/") return response.end(); // Playwright asks whether it is ready
  if (request.method !== "POST" || request.url !== "/api/v2/alerts") return response.writeHead(404).end();
  const alerts = JSON.parse((await request.toArray()).join(""));
  const fails = alerts.some((alert) => alert.annotations.description.includes("simulate relay failure"));
  response.writeHead(fails ? 500 : 200).end();
}).listen(4282, "127.0.0.1");
