// Runs each time Netlify verifies a form submission on upwarddenver.com.
// Copies website RSVPs into the partner hub, without emails or phone numbers.
import { hubStore, addWebsiteRsvp } from "../lib/hub-store.mjs";

export default async (req) => {
  let body = {};
  try { body = await req.json(); } catch { return new Response("ignored", { status: 200 }); }
  const payload = body.payload || body;
  if (!payload || payload.form_name !== "rsvp") return new Response("ignored", { status: 200 });
  const data = payload.data || {};
  if (data["company-website"]) return new Response("ignored", { status: 200 });
  try {
    await addWebsiteRsvp(hubStore(), {
      submissionId: payload.id,
      eventId: data.event,
      name: data.name,
      email: data.email,
      role: data.role,
      source: data.source,
      guest: data.guest,
      createdAt: payload.created_at,
    });
  } catch (err) {
    console.error("Couldn't add RSVP to the hub", err);
  }
  return new Response("ok", { status: 200 });
};
