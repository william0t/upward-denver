// Receives RSVPs from the GoHighLevel sign-up form (sent by a GHL workflow webhook)
// and adds them to the hub's door check-in list for the next meetup.
// Only a display name, how they heard about us and a friend's first name are kept.
// Emails are used once to spot repeat RSVPs and are never stored.
import { hubStore, addWebsiteRsvp, readJSON, clip } from "../lib/hub-store.mjs";

export const config = { path: "/api/ghl-rsvp" };

const ok = (msg) => new Response(msg, { status: 200, headers: { "X-Robots-Tag": "noindex" } });

// GHL sends custom fields under their field names, and anything added as
// "Custom Data" in the webhook action under customData. Look in both.
function findValue(payload, pattern) {
  const pools = [payload.customData || {}, payload];
  for (const pool of pools) {
    for (const [key, value] of Object.entries(pool)) {
      if (pattern.test(key) && typeof value === "string" && value.trim()) return value;
      if (pattern.test(key) && Array.isArray(value) && value.length) return value.join(", ");
    }
  }
  return "";
}

function denverToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver" }).format(new Date());
}

export default async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const key = new URL(req.url).searchParams.get("key") || "";
  if (!process.env.GHL_HUB_KEY || key !== process.env.GHL_HUB_KEY) return new Response("Forbidden", { status: 403 });

  const text = await req.text();
  if (text.length > 300000) return new Response("Too large", { status: 413 });
  let payload = {};
  try { payload = JSON.parse(text || "{}"); } catch { return new Response("Bad request", { status: 400 }); }
  const custom = payload.customData || {};

  const email = clip(payload.email || custom.email, 200);
  const name = clip(payload.full_name || custom.name || [payload.first_name, payload.last_name].filter(Boolean).join(" "), 120);
  if (!email && !name) return ok("ignored");

  const store = hubStore();
  let eventId = clip(custom.event, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventId)) {
    const events = Object.values(await readJSON(store, "col/events", {}));
    const today = denverToday();
    const next = events
      .filter((e) => e.date >= today && e.status !== "Canceled")
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    if (!next) return ok("no upcoming event");
    eventId = next.date;
  }

  try {
    await addWebsiteRsvp(store, {
      submissionId: clip(payload.contact_id || payload.id, 40),
      eventId,
      name,
      email,
      role: clip(custom.role || findValue(payload, /what do you do/i), 80),
      source: clip(custom.source || findValue(payload, /hear/i), 40),
      guest: clip(custom.guest || findValue(payload, /friend|guest/i), 120),
    });
  } catch (err) {
    console.error("Couldn't add the GHL RSVP to the hub", err);
    return new Response("Error", { status: 500 });
  }
  return ok("ok");
};
