// API for the Upward Denver partner hub (upwarddenver.com/hub).
import {
  PEOPLE, COLLECTIONS, HttpError, hubStore, mutate, readJSON, newId, now, clip, displayName,
} from "../lib/hub-store.mjs";
import { seed, SEED_VERSION, KEYWORDS_VERSION, CHECKLIST } from "../lib/hub-seed.mjs";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ENUMS = {
  eventStatus: ["Planning", "Confirmed", "Done", "Canceled"],
  ideaStage: ["New", "Discussing", "Doing", "Parked", "Done"],
  ideaCategory: ["Marketing", "Event Format", "Partnerships", "Operations", "Speaker", "Venue", "Other"],
  taskStatus: ["Open", "Done"],
  owners: [...PEOPLE, "Group", "Unassigned"],
  updateArea: ["Website", "SEO", "Marketing", "Operations", "Event"],
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" },
  });

const oneOf = (value, list, fallback) => (list.includes(value) ? value : fallback);
const dateOrEmpty = (v) => (DATE.test(String(v || "")) ? String(v) : "");
const author = (v) => clip(v, 40) || "Someone";
const byDate = (a, b) => String(a.date || a.due || "").localeCompare(String(b.date || b.due || ""));
const byNewest = (a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""));

// Only known fields get saved, trimmed to sensible lengths.
const FIELDS = {
  events: {
    title: (v) => clip(v, 120),
    venue: (v) => clip(v, 120),
    address: (v) => clip(v, 200),
    speaker: (v) => clip(v, 120),
    hook: (v) => clip(v, 200),
    status: (v) => oneOf(v, ENUMS.eventStatus, "Planning"),
    notes: (v) => clip(v, 4000),
    headcount: (v) => (v === "" || v === null || v === undefined ? null : Math.max(0, Math.min(5000, parseInt(v, 10) || 0))),
    recap: (v) => ({ worked: clip(v?.worked, 2000), didnt: clip(v?.didnt, 2000), photos: clip(v?.photos, 500) }),
  },
  ideas: {
    title: (v) => clip(v, 160),
    body: (v) => clip(v, 4000),
    category: (v) => oneOf(v, ENUMS.ideaCategory, "Other"),
    stage: (v) => oneOf(v, ENUMS.ideaStage, "New"),
  },
  tasks: {
    title: (v) => clip(v, 200),
    owner: (v) => oneOf(v, ENUMS.owners, "Unassigned"),
    due: dateOrEmpty,
    status: (v) => oneOf(v, ENUMS.taskStatus, "Open"),
    eventId: dateOrEmpty,
    notes: (v) => clip(v, 4000),
  },
  updates: {
    date: dateOrEmpty,
    area: (v) => oneOf(v, ENUMS.updateArea, "Website"),
    title: (v) => clip(v, 160),
    detail: (v) => clip(v, 2000),
  },
};

function pick(col, body) {
  const out = {};
  for (const [key, clean] of Object.entries(FIELDS[col])) {
    if (Object.prototype.hasOwnProperty.call(body, key)) out[key] = clean(body[key]);
  }
  return out;
}

async function ensureKeywords(store) {
  const kv = await store.get("meta/keywords-version", { type: "json" });
  if (kv && kv.version >= KEYWORDS_VERSION) return;
  await store.setJSON("meta/keywords", seed.keywords);
  await store.setJSON("meta/keywords-version", { version: KEYWORDS_VERSION, at: now() });
}

async function ensureSeed(store) {
  await ensureKeywords(store);
  const done = await store.get("meta/seed", { type: "json" });
  if (done) return;
  const byId = (list) => Object.fromEntries(list.map((r) => [r.id, r]));
  await Promise.all([
    ...COLLECTIONS.map((c) => store.setJSON(`col/${c}`, byId(seed[c]), { onlyIfNew: true })),
    store.setJSON("meta/keywords", seed.keywords, { onlyIfNew: true }),
  ]);
  await store.setJSON("meta/seed", { version: SEED_VERSION, at: now() });
}

// Works out RSVP counts, show rate and repeat attendees for every event.
async function rsvpData(store, eventsMap) {
  const events = Object.values(eventsMap).sort(byDate);
  const lists = await Promise.all(events.map((e) => readJSON(store, `rsvps/${e.id}`, [])));
  const attended = new Set();
  const summary = {};
  const annotated = {};
  events.forEach((ev, i) => {
    const list = lists[i];
    const sources = {};
    let rsvps = 0, walkIns = 0, checkedIn = 0, rsvpsCheckedIn = 0, returningCheckedIn = 0, returningRsvps = 0, guests = 0;
    annotated[ev.id] = list.map((r) => {
      const returning = Boolean(r.person && attended.has(r.person));
      if (r.walkIn) walkIns++; else rsvps++;
      if (r.checkedIn) checkedIn++;
      if (r.checkedIn && !r.walkIn) rsvpsCheckedIn++;
      if (r.checkedIn && returning) returningCheckedIn++;
      if (!r.walkIn && returning) returningRsvps++;
      if (r.guest) guests++;
      sources[r.source || "Not given"] = (sources[r.source || "Not given"] || 0) + 1;
      return {
        id: r.id, name: r.name, role: r.role, source: r.source, guest: r.guest, walkIn: r.walkIn,
        checkedIn: r.checkedIn, checkedInBy: r.checkedInBy, checkedInAt: r.checkedInAt, createdAt: r.createdAt, returning,
      };
    });
    list.forEach((r) => { if (r.checkedIn && r.person) attended.add(r.person); });
    summary[ev.id] = { rsvps, walkIns, checkedIn, rsvpsCheckedIn, returningCheckedIn, returningRsvps, guests, sources };
  });
  return { summary, annotated };
}

async function bootstrap(store) {
  await ensureSeed(store);
  const [events, ideas, tasks, updates] = await Promise.all(COLLECTIONS.map((c) => readJSON(store, `col/${c}`, {})));
  const keywords = await readJSON(store, "meta/keywords", []);
  const { summary } = await rsvpData(store, events);
  return {
    people: PEOPLE,
    enums: ENUMS,
    events: Object.values(events).sort(byDate),
    ideas: Object.values(ideas).sort(byNewest),
    tasks: Object.values(tasks).sort(byDate),
    updates: Object.values(updates).sort((a, b) => String(b.date).localeCompare(String(a.date)) || byNewest(a, b)),
    keywords,
    rsvpSummary: summary,
    serverTime: now(),
  };
}

async function updateRecord(store, col, id, change) {
  const { result } = await mutate(store, `col/${col}`, {}, (doc) => {
    const rec = doc[id];
    if (!rec) throw new HttpError(404, "That item no longer exists. Refresh to see the latest.");
    const out = change(rec, doc);
    rec.updatedAt = now();
    return out ?? rec;
  });
  return result;
}

async function route(req) {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/hub\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  const method = req.method.toUpperCase();
  let body = {};
  if (["POST", "PATCH", "PUT", "DELETE"].includes(method)) {
    const text = await req.text();
    if (text.length > 20000) throw new HttpError(413, "That's too long to save.");
    if (text) {
      try { body = JSON.parse(text); } catch { throw new HttpError(400, "Couldn't read that request."); }
    }
  }
  const store = hubStore();
  const [a, b, c, d] = parts;

  if (method === "GET" && a === "bootstrap") return json(await bootstrap(store));

  // RSVPs and check-in
  if (a === "rsvps") {
    if (!DATE.test(b || "")) throw new HttpError(400, "Unknown event.");
    if (method === "GET" && !c) {
      const events = await readJSON(store, "col/events", {});
      const { summary, annotated } = await rsvpData(store, events);
      const list = (annotated[b] || []).sort((x, y) => x.name.localeCompare(y.name));
      return json({ eventId: b, rsvps: list, summary: summary[b] || null, serverTime: now() });
    }
    if (method === "POST" && c === "walkin") {
      const name = clip(body.name, 80);
      if (!name) throw new HttpError(400, "Add a name for the walk-in.");
      const rec = {
        id: newId(), person: null, name: displayName(name), role: clip(body.role, 80), source: clip(body.source, 40) || "Walk-in",
        guest: "", walkIn: true, checkedIn: true, checkedInBy: author(body.by), checkedInAt: now(), createdAt: now(),
      };
      await mutate(store, `rsvps/${b}`, [], (list) => { list.push(rec); });
      return json({ ok: true, id: rec.id });
    }
    if (method === "POST" && c && d === "checkin") {
      await mutate(store, `rsvps/${b}`, [], (list) => {
        const r = list.find((x) => x.id === c);
        if (!r) throw new HttpError(404, "Couldn't find that RSVP. Refresh the list.");
        r.checkedIn = Boolean(body.checkedIn);
        r.checkedInBy = r.checkedIn ? author(body.by) : null;
        r.checkedInAt = r.checkedIn ? now() : null;
      });
      return json({ ok: true });
    }
    if (method === "DELETE" && c) {
      await mutate(store, `rsvps/${b}`, [], (list) => {
        const i = list.findIndex((x) => x.id === c);
        if (i === -1) return;
        if (!list[i].walkIn) throw new HttpError(400, "Only walk-ins can be removed here.");
        list.splice(i, 1);
      });
      return json({ ok: true });
    }
    throw new HttpError(404, "Not found.");
  }

  if (!COLLECTIONS.includes(a)) throw new HttpError(404, "Not found.");
  const col = a;

  // Create
  if (method === "POST" && !b) {
    const fields = pick(col, body);
    const stamp = now();
    let rec;
    if (col === "events") {
      const date = dateOrEmpty(body.date);
      if (!date) throw new HttpError(400, "Pick a date for the event.");
      rec = {
        id: date, date, title: "", venue: "", address: "", speaker: "", hook: "", status: "Planning", notes: "",
        checklist: CHECKLIST.map((label, i) => ({ id: `c${i + 1}`, label, done: false, by: null, at: null })),
        headcount: null, recap: { worked: "", didnt: "", photos: "" }, comments: [], ...fields, createdAt: stamp, updatedAt: stamp,
      };
      if (!rec.title) rec.title = new Date(date + "T12:00:00Z").toLocaleString("en-US", { month: "long", timeZone: "UTC" }) + " Meetup";
    } else {
      if (!fields.title) throw new HttpError(400, "Add a title first.");
      rec = { id: newId(), ...fields, author: author(body.author), createdAt: stamp, updatedAt: stamp };
      if (col === "ideas") Object.assign(rec, { stage: fields.stage || "New", category: fields.category || "Other", votes: {}, comments: [] });
      if (col === "tasks") Object.assign(rec, { owner: fields.owner || "Unassigned", status: "Open", comments: [], doneAt: null, doneBy: null });
      if (col === "updates") Object.assign(rec, { date: fields.date || stamp.slice(0, 10), area: fields.area || "Website" });
    }
    await mutate(store, `col/${col}`, {}, (doc) => {
      if (doc[rec.id]) throw new HttpError(409, "There's already an event on that date.");
      doc[rec.id] = rec;
    });
    return json(rec, 201);
  }

  if (!b) throw new HttpError(404, "Not found.");

  // Edit
  if (method === "PATCH" && !c) {
    const fields = pick(col, body);
    const rec = await updateRecord(store, col, b, (r) => {
      const wasDone = r.status === "Done";
      Object.assign(r, fields);
      if (col === "tasks" && fields.status) {
        if (fields.status === "Done" && !wasDone) { r.doneAt = now(); r.doneBy = author(body.by); }
        if (fields.status === "Open") { r.doneAt = null; r.doneBy = null; }
      }
    });
    return json(rec);
  }

  // Delete
  if (method === "DELETE" && !c) {
    await mutate(store, `col/${col}`, {}, (doc) => { delete doc[b]; });
    return json({ ok: true });
  }

  // Comments
  if (c === "comments") {
    if (method === "POST") {
      const text = clip(body.body, 3000);
      if (!text) throw new HttpError(400, "Write a comment first.");
      const rec = await updateRecord(store, col, b, (r) => {
        r.comments = r.comments || [];
        r.comments.push({ id: newId(), author: author(body.author), body: text, at: now() });
      });
      return json(rec);
    }
    if (method === "DELETE" && d) {
      const rec = await updateRecord(store, col, b, (r) => { r.comments = (r.comments || []).filter((x) => x.id !== d); });
      return json(rec);
    }
  }

  // Votes on ideas
  if (col === "ideas" && c === "vote" && method === "POST") {
    if (!PEOPLE.includes(body.person)) throw new HttpError(400, "Pick who you are first.");
    const rec = await updateRecord(store, col, b, (r) => {
      r.votes = r.votes || {};
      if (body.on) r.votes[body.person] = true; else delete r.votes[body.person];
    });
    return json(rec);
  }

  // Event checklists
  if (col === "events" && c === "checklist") {
    if (method === "POST" && !d) {
      const label = clip(body.label, 160);
      if (!label) throw new HttpError(400, "Name the checklist item.");
      return json(await updateRecord(store, col, b, (r) => { r.checklist.push({ id: newId(), label, done: false, by: null, at: null }); }));
    }
    if (method === "PATCH" && d) {
      return json(await updateRecord(store, col, b, (r) => {
        const item = r.checklist.find((x) => x.id === d);
        if (!item) throw new HttpError(404, "That checklist item is gone. Refresh to see the latest.");
        if (typeof body.label === "string" && body.label.trim()) item.label = clip(body.label, 160);
        if (typeof body.done === "boolean") {
          item.done = body.done;
          item.by = body.done ? author(body.by) : null;
          item.at = body.done ? now() : null;
        }
      }));
    }
    if (method === "DELETE" && d) {
      return json(await updateRecord(store, col, b, (r) => { r.checklist = r.checklist.filter((x) => x.id !== d); }));
    }
  }

  throw new HttpError(404, "Not found.");
}

export default async (req) => {
  try {
    return await route(req);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status === 500) console.error(err);
    return json({ error: status === 500 ? "Something went wrong saving that. Try again in a moment." : err.message }, status);
  }
};

export const config = { path: ["/api/hub", "/api/hub/*"] };
