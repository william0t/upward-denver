// Shared storage helpers for the Upward Denver partner hub.
// Data lives in a Netlify Blobs store on the upwarddenver site.
import { createHash, randomUUID } from "node:crypto";
import { getStore } from "@netlify/blobs";

export const PEOPLE = ["William", "Jack", "Conor"];
export const COLLECTIONS = ["events", "ideas", "tasks", "updates"];

export const hubStore = () => getStore({ name: "upward-hub", consistency: "strong" });

export const newId = () => randomUUID().replace(/-/g, "").slice(0, 12);
export const now = () => new Date().toISOString();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function readJSON(store, key, fallback) {
  const value = await store.get(key, { type: "json" });
  return value ?? fallback;
}

// Read, change and write one document, retrying if someone else wrote it first.
export async function mutate(store, key, fallback, change) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = await store.getWithMetadata(key, { type: "json" });
    const data = current ? current.data : structuredClone(fallback);
    const result = await change(data);
    const conditions = current && current.etag ? { onlyIfMatch: current.etag } : current ? {} : { onlyIfNew: true };
    const write = await store.setJSON(key, data, conditions);
    if (!write || write.modified !== false) return { data, result };
    await sleep(40 + Math.random() * 160);
  }
  throw new HttpError(409, "Someone else was saving at the same moment. Try again.");
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Attendee privacy: the hub only ever shows first name and last initial.
export function displayName(raw) {
  const parts = String(raw || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "Guest";
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const first = cap(parts[0].slice(0, 30));
  if (parts.length === 1) return first;
  const last = parts[parts.length - 1];
  return `${first} ${last.charAt(0).toUpperCase()}.`;
}

export const firstNameOnly = (raw) => {
  const first = String(raw || "").trim().split(/\s+/)[0] || "";
  return first.slice(0, 30);
};

export function personKey(email) {
  const clean = String(email || "").trim().toLowerCase();
  if (!clean) return null;
  return createHash("sha256").update("upward-hub:" + clean).digest("hex").slice(0, 24);
}

export const clip = (value, max) => String(value ?? "").trim().slice(0, max);

// Add or update one website RSVP. Emails and phone numbers are never stored here.
export async function addWebsiteRsvp(store, { submissionId, eventId, name, email, role, source, guest, createdAt }) {
  const id = clip(eventId, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(id)) return null;
  const person = personKey(email);
  const record = {
    id: clip(submissionId, 40) || newId(),
    person,
    name: displayName(name),
    role: clip(role, 80),
    source: clip(source, 40) || "Not given",
    guest: firstNameOnly(guest),
    walkIn: false,
    checkedIn: false,
    checkedInBy: null,
    checkedInAt: null,
    createdAt: createdAt || now(),
  };
  await mutate(store, `rsvps/${id}`, [], (list) => {
    const existing = person ? list.find((r) => r.person === person) : null;
    if (existing) {
      Object.assign(existing, { name: record.name, role: record.role, source: record.source, guest: record.guest });
    } else {
      list.push(record);
    }
  });
  return record;
}
