// Upward Denver partner hub. No sign-in: each device picks a name once.
const API = '/api/hub';
const PEOPLE = ['William', 'Jack', 'Conor'];
const SOURCES = ['LinkedIn', 'Meetup', 'A friend or coworker', 'Instagram', 'Luma or Eventbrite', 'Google', 'Walk-in', 'Other'];
const TARGETS = { rsvps: 40, showRate: 0.6, repeat: 0.25 };

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const dialog = document.getElementById('who-dialog');

const state = {
  data: null,
  me: loadMe(),
  route: [],
  open: {},
  ideaFilter: 'Active',
  query: '',
  rsvps: {},
  showWalkin: false,
  poll: null,
};

/* ---------- Helpers ---------- */
function loadMe() {
  try { const v = localStorage.getItem('upwardHubMe'); return PEOPLE.includes(v) ? v : null; } catch { return null; }
}
function saveMe(v) {
  try { localStorage.setItem('upwardHubMe', v); } catch { /* private mode: keep it for this visit */ }
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
const pct = (n) => (Number.isFinite(n) ? Math.round(n * 100) + '%' : '-');

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const asDate = (iso) => new Date(iso + 'T12:00:00');
const fmt = (iso, opts) => (iso ? asDate(iso).toLocaleDateString('en-US', opts) : '');
const fmtLong = (iso) => fmt(iso, { weekday: 'long', month: 'long', day: 'numeric' });
const fmtShort = (iso) => fmt(iso, { weekday: 'short', month: 'short', day: 'numeric' });
const fmtStamp = (ts) => {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
};

async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(API + path, {
      method,
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Couldn't reach the hub. Check your connection and try again.");
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw new Error((data && data.error) || `The hub didn't respond (${res.status}). Try again.`);
  return data;
}

let toastTimer;
function toast(message, isError = false) {
  toastEl.textContent = message;
  toastEl.className = 'toast show' + (isError ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.className = 'toast'; }, isError ? 5000 : 2200);
}

function put(col, rec) {
  const list = state.data[col];
  const i = list.findIndex((x) => x.id === rec.id);
  if (i >= 0) list[i] = rec; else list.push(rec);
}
function drop(col, id) {
  state.data[col] = state.data[col].filter((x) => x.id !== id);
}
const find = (col, id) => state.data[col].find((x) => x.id === id);

function requireMe() {
  if (state.me) return true;
  openWho();
  toast('Pick who you are first.');
  return false;
}

function nextEvent() {
  const t = todayISO();
  const live = state.data.events.filter((e) => e.status !== 'Canceled');
  return live.find((e) => e.date >= t) || live[live.length - 1] || null;
}
function lastEventWithData() {
  const t = todayISO();
  const past = state.data.events.filter((e) => e.date < t && e.status !== 'Canceled');
  for (let i = past.length - 1; i >= 0; i--) {
    const s = state.data.rsvpSummary[past[i].id];
    if (s && (s.checkedIn || s.rsvps)) return past[i];
  }
  return null;
}
const summaryFor = (id) => state.data.rsvpSummary[id] || { rsvps: 0, walkIns: 0, checkedIn: 0, rsvpsCheckedIn: 0, returningCheckedIn: 0, returningRsvps: 0, guests: 0, sources: {} };
const doneCount = (ev) => ev.checklist.filter((c) => c.done).length;
const voteCount = (idea) => Object.keys(idea.votes || {}).length;

/* ---------- Shared bits ---------- */
function commentsBlock(col, rec) {
  const list = rec.comments || [];
  return `
    <div class="comments">
      <h3>Comments</h3>
      ${list.length ? list.map((c) => `
        <div class="comment">
          <div class="comment-head"><b>${esc(c.author)}</b><span class="muted">${esc(fmtStamp(c.at))}</span>
            ${c.author === state.me ? `<button class="link-btn quiet small" data-action="delete-comment" data-col="${col}" data-id="${esc(rec.id)}" data-cid="${esc(c.id)}">Delete</button>` : ''}
          </div>
          <p>${esc(c.body)}</p>
        </div>`).join('') : '<p class="empty">No comments yet.</p>'}
      <form class="comment-form" data-form="comment" data-col="${col}" data-id="${esc(rec.id)}">
        <label class="f"><span>Add a Comment</span><textarea name="body" required placeholder="${state.me ? `Commenting as ${esc(state.me)}` : 'Pick who you are first'}"></textarea></label>
        <div><button class="btn btn-small" type="submit">Post Comment</button></div>
      </form>
    </div>`;
}

function statusDot(value) {
  return `<span class="dot ${esc(value)}">${esc(value)}</span>`;
}

function options(list, selected) {
  return list.map((v) => `<option${v === selected ? ' selected' : ''}>${esc(v)}</option>`).join('');
}

function eventOptions(selected) {
  return '<option value="">No event</option>' + state.data.events.map((e) =>
    `<option value="${esc(e.id)}"${e.id === selected ? ' selected' : ''}>${esc(fmtShort(e.date))}: ${esc(e.title)}</option>`).join('');
}

/* ---------- Home ---------- */
function homePage() {
  const ev = nextEvent();
  const me = state.me;
  let next = '<div class="sheet"><p class="empty">No meetups on the calendar yet. <a href="#/events">Add one</a>.</p></div>';
  if (ev) {
    const s = summaryFor(ev.id);
    const done = doneCount(ev);
    const total = ev.checklist.length || 1;
    next = `
      <section class="sheet next-sheet" aria-labelledby="next-title">
        <div class="next">
          <div class="big-date" aria-hidden="true">${esc(String(asDate(ev.date).getDate()))}<small>${esc(fmt(ev.date, { month: 'long' }))}</small></div>
          <div>
            <h2 id="next-title">Next Up: ${esc(ev.title)}</h2>
            <div class="facts">
              <p><b>${esc(fmtLong(ev.date))}</b>, 6 to 8 PM</p>
              <p>${esc(ev.venue || 'Venue to decide')}${ev.address ? `, ${esc(ev.address)}` : ''}</p>
              ${ev.hook ? `<p>Hook: ${esc(ev.hook)}</p>` : ''}
              ${ev.speaker ? `<p>Speaker: ${esc(ev.speaker)}</p>` : ''}
              <p>${statusDot(ev.status)}</p>
            </div>
            <div class="progress">
              <div class="progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}" aria-label="Prep checklist"><div class="progress-fill" style="width:${Math.round((done / total) * 100)}%"></div></div>
              <p>${done} of ${ev.checklist.length} prep items done</p>
            </div>
            <div class="actions">
              <a class="btn" href="#/events/${esc(ev.id)}">Open Event</a>
              <a class="btn btn-ghost" href="#/checkin/${esc(ev.id)}">Door Check-In</a>
            </div>
          </div>
        </div>
        <div class="stats">
          <div><strong>${s.rsvps}</strong><span>website RSVPs</span></div>
          <div><strong>${s.guests}</strong><span>bringing a friend</span></div>
          <div><strong>${s.returningRsvps}</strong><span>came before</span></div>
        </div>
      </section>`;
  }

  const open = state.data.tasks.filter((t) => t.status === 'Open');
  const mine = me ? open.filter((t) => t.owner === me || t.owner === 'Group') : [];
  const unassigned = open.filter((t) => t.owner === 'Unassigned').length;
  const t = todayISO();
  const taskList = me
    ? (mine.length ? `<ul class="rows">${mine.slice(0, 7).map((task) => `
        <li><a href="#/tasks">${esc(task.title)}</a><div class="tag">${task.due ? (task.due < t ? `<span class="overdue">Overdue, due ${esc(fmtShort(task.due))}</span>` : `Due ${esc(fmtShort(task.due))}`) : 'No due date'}</div></li>`).join('')}</ul>`
        : '<p class="empty">Nothing assigned to you right now.</p>')
    : '<p class="empty"><button class="link-btn" data-action="pick-person">Pick who you are</button> to see your tasks.</p>';

  const ideas = state.data.ideas.filter((i) => !['Done', 'Parked'].includes(i.stage))
    .sort((a, b) => voteCount(b) - voteCount(a) || String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 5);

  const last = lastEventWithData();
  let lastBlock = `<p class="muted">Check people in at the door on the night and this fills in on its own. Q1 targets: ${TARGETS.rsvps}+ RSVPs, ${pct(TARGETS.showRate)}+ show rate and ${pct(TARGETS.repeat)}+ of the room coming back.</p>`;
  if (last) {
    const s = summaryFor(last.id);
    const head = last.headcount ?? s.checkedIn;
    lastBlock = `
      <p class="muted">${esc(fmtLong(last.date))}. Q1 targets: ${TARGETS.rsvps}+ RSVPs, ${pct(TARGETS.showRate)}+ show rate, ${pct(TARGETS.repeat)}+ returning.</p>
      <div class="stats four">
        <div><strong>${s.rsvps}</strong><span>website RSVPs</span></div>
        <div><strong>${head}</strong><span>in the room</span></div>
        <div><strong>${s.rsvps ? pct(s.rsvpsCheckedIn / s.rsvps) : '-'}</strong><span>show rate</span></div>
        <div><strong>${s.checkedIn ? pct(s.returningCheckedIn / s.checkedIn) : '-'}</strong><span>came before</span></div>
      </div>`;
  }

  return `
    <div class="page-head">
      <div>
        <h1>${me ? `Hey ${esc(me)}` : 'Upward Hub'}</h1>
        <p>Plan meetups, track who's coming and keep ideas and to-dos in one place.</p>
      </div>
    </div>
    <div class="split">
      <div>
        ${next}
        <section class="sheet">
          <h2>How the Last Meetup Went</h2>
          ${lastBlock}
        </section>
      </div>
      <div>
        <section class="sheet">
          <div class="sheet-head"><h2>Your Open Tasks</h2><a class="small" href="#/tasks">All tasks</a></div>
          ${taskList}
          ${unassigned ? `<p class="small muted" style="margin-top:10px">${plural(unassigned, 'task')} still need an owner. <a href="#/tasks">Grab one</a>.</p>` : ''}
        </section>
        <section class="sheet">
          <div class="sheet-head"><h2>Top Ideas</h2><a class="small" href="#/ideas">All ideas</a></div>
          ${ideas.length ? `<ul class="rows">${ideas.map((i) => `<li><a href="#/ideas/${esc(i.id)}">${esc(i.title)}</a><div class="tag">${plural(voteCount(i), 'vote')}, ${plural((i.comments || []).length, 'comment')}</div></li>`).join('')}</ul>` : '<p class="empty">No open ideas.</p>'}
        </section>
      </div>
    </div>`;
}

/* ---------- Events ---------- */
function eventRow(ev, past) {
  const s = summaryFor(ev.id);
  return `
    <li>
      <a class="event-row${past ? ' past' : ''}" href="#/events/${esc(ev.id)}">
        <div class="date-box"><span class="m">${esc(fmt(ev.date, { month: 'short' }))}</span><span class="d">${esc(String(asDate(ev.date).getDate()))}</span></div>
        <div>
          <div class="ev-title">${esc(ev.title)}</div>
          <div class="ev-sub">${esc(ev.venue || 'Venue to decide')}${ev.hook ? `. ${esc(ev.hook)}` : ''}</div>
        </div>
        <div>${statusDot(ev.status)}</div>
        <div class="hide-sm small"><span class="num">${doneCount(ev)}</span> of ${ev.checklist.length} prep done</div>
        <div class="hide-sm small"><span class="num">${s.rsvps}</span> RSVPs${s.checkedIn ? `, <span class="num">${s.checkedIn}</span> in` : ''}</div>
      </a>
    </li>`;
}

function eventsPage() {
  const t = todayISO();
  const upcoming = state.data.events.filter((e) => e.date >= t);
  const past = state.data.events.filter((e) => e.date < t).reverse();
  return `
    <div class="page-head">
      <div><h1>Events</h1><p>Every meetup with its prep checklist, RSVPs and recap.</p></div>
      <button class="btn" data-action="toggle-open" data-key="new-event">Add Event</button>
    </div>
    ${state.open['new-event'] ? `
      <section class="sheet">
        <h2>Add an Event</h2>
        <form class="form-grid" data-form="new-event">
          <label class="f"><span>Date</span><input type="date" name="date" required /></label>
          <label class="f"><span>Title</span><input type="text" name="title" placeholder="March Meetup" /></label>
          <label class="f"><span>Venue</span><input type="text" name="venue" /></label>
          <label class="f"><span>Hook or Theme</span><input type="text" name="hook" /></label>
          <div class="full actions"><button class="btn" type="submit">Add Event</button><button class="btn btn-ghost" type="button" data-action="toggle-open" data-key="new-event">Cancel</button></div>
        </form>
      </section>` : ''}
    <section class="sheet">
      <h2>Coming Up</h2>
      ${upcoming.length ? `<ul class="rows">${upcoming.map((e) => eventRow(e, false)).join('')}</ul>` : '<p class="empty">Nothing on the calendar. Add the next meetup.</p>'}
    </section>
    ${past.length ? `<section class="sheet"><h2>Past Meetups</h2><ul class="rows">${past.map((e) => eventRow(e, true)).join('')}</ul></section>` : ''}`;
}

function eventPage(id) {
  const ev = find('events', id);
  if (!ev) return `<div class="sheet"><p class="empty">That event doesn't exist anymore. <a href="#/events">Back to events</a>.</p></div>`;
  const done = doneCount(ev);
  return `
    <p class="small"><a href="#/events">All events</a></p>
    <div class="event-hero">
      <div class="big-date" aria-hidden="true">${esc(String(asDate(ev.date).getDate()))}<small>${esc(fmt(ev.date, { month: 'long' }))}</small></div>
      <div>
        <h1>${esc(ev.title)}</h1>
        <p class="muted" style="margin-top:6px">${esc(fmtLong(ev.date))}, 6 to 8 PM. ${esc(ev.venue || 'Venue to decide')}</p>
        <p style="margin-top:6px">${statusDot(ev.status)}</p>
      </div>
      <div class="actions"><a class="btn" href="#/checkin/${esc(ev.id)}">Door Check-In</a></div>
    </div>
    <div class="split">
      <div>
        <section class="sheet">
          <h2>Details</h2>
          <form class="form-grid" data-form="event-details" data-id="${esc(ev.id)}">
            <label class="f"><span>Title</span><input type="text" name="title" value="${esc(ev.title)}" /></label>
            <label class="f"><span>Status</span><select name="status">${options(state.data.enums.eventStatus, ev.status)}</select></label>
            <label class="f"><span>Venue</span><input type="text" name="venue" value="${esc(ev.venue)}" /></label>
            <label class="f"><span>Address</span><input type="text" name="address" value="${esc(ev.address)}" /></label>
            <label class="f"><span>Speaker</span><input type="text" name="speaker" value="${esc(ev.speaker)}" /></label>
            <label class="f"><span>Hook or Theme</span><input type="text" name="hook" value="${esc(ev.hook)}" /></label>
            <label class="f full"><span>Notes</span><textarea name="notes">${esc(ev.notes)}</textarea></label>
            <div class="full"><button class="btn" type="submit">Save Details</button></div>
          </form>
        </section>
        <section class="sheet">
          <h2>RSVPs</h2>
          <div id="rsvp-panel"><p class="muted">Loading RSVPs...</p></div>
        </section>
        <section class="sheet">
          <h2>Recap</h2>
          <p class="muted small" style="margin-bottom:12px">Fill this in the day after. Five minutes now saves guessing in March.</p>
          <form class="form-grid" data-form="event-recap" data-id="${esc(ev.id)}">
            <label class="f"><span>Headcount <small class="muted">(if different from check-ins)</small></span><input type="number" min="0" name="headcount" value="${ev.headcount ?? ''}" /></label>
            <label class="f"><span>Photos Link</span><input type="url" name="photos" value="${esc(ev.recap.photos)}" placeholder="https://" /></label>
            <label class="f full"><span>What Worked</span><textarea name="worked">${esc(ev.recap.worked)}</textarea></label>
            <label class="f full"><span>What Didn't</span><textarea name="didnt">${esc(ev.recap.didnt)}</textarea></label>
            <div class="full"><button class="btn" type="submit">Save Recap</button></div>
          </form>
        </section>
      </div>
      <div>
        <section class="sheet">
          <div class="sheet-head"><h2>Prep Checklist</h2><span class="small muted">${done} of ${ev.checklist.length} done</span></div>
          <ul class="checklist">
            ${ev.checklist.map((c) => `
              <li>
                <input type="checkbox" id="ck-${esc(c.id)}" data-change="check-item" data-event="${esc(ev.id)}" data-item="${esc(c.id)}"${c.done ? ' checked' : ''} />
                <label for="ck-${esc(c.id)}"><span class="${c.done ? 'done-label' : ''}">${esc(c.label)}</span>${c.done ? `<br><span class="by">${esc(c.by || '')}, ${esc(fmtStamp(c.at))}</span>` : ''}</label>
                <button class="x-btn" data-action="delete-check" data-event="${esc(ev.id)}" data-item="${esc(c.id)}" aria-label="Remove ${esc(c.label)} from the checklist" title="Remove">&times;</button>
              </li>`).join('')}
          </ul>
          <form class="inline-form" style="margin-top:12px" data-form="add-check" data-id="${esc(ev.id)}">
            <input type="text" name="label" placeholder="Add a checklist item" aria-label="New checklist item" required />
            <button class="btn btn-small btn-ghost" type="submit">Add</button>
          </form>
        </section>
        <section class="sheet">
          ${commentsBlock('events', ev)}
        </section>
        <p style="margin-top:16px"><button class="link-btn quiet small" data-action="delete" data-col="events" data-id="${esc(ev.id)}">Delete this event</button></p>
      </div>
    </div>`;
}

function rsvpPanel(id) {
  const entry = state.rsvps[id];
  if (!entry) return '<p class="muted">Loading RSVPs...</p>';
  const s = entry.summary || summaryFor(id);
  const list = entry.rsvps;
  const sources = Object.entries(s.sources || {}).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...sources.map((x) => x[1]));
  return `
    <div class="stats four" style="margin-top:0">
      <div><strong>${s.rsvps}</strong><span>website RSVPs</span></div>
      <div><strong>${s.checkedIn}</strong><span>checked in${s.walkIns ? `, ${s.walkIns} walk-in` : ''}</span></div>
      <div><strong>${s.rsvps ? pct(s.rsvpsCheckedIn / s.rsvps) : '-'}</strong><span>show rate</span></div>
      <div><strong>${s.returningRsvps}</strong><span>came before</span></div>
    </div>
    ${sources.length ? `
      <h3 style="margin:20px 0 10px">Where They Heard About Us</h3>
      <ul class="bars">${sources.map(([k, v]) => `<li><span>${esc(k)}</span><span class="track"><span class="fill" style="display:block;width:${Math.round((v / max) * 100)}%"></span></span><span class="num">${v}</span></li>`).join('')}</ul>` : ''}
    <h3 style="margin:20px 0 6px">Who's Coming</h3>
    ${list.length ? `<ul class="people">${list.map((r) => `
      <li>${esc(r.name)}${r.guest ? ` <span class="muted">+ ${esc(r.guest)}</span>` : ''}${r.returning ? '<span class="r">Came before</span>' : ''}${r.checkedIn ? ' <span class="muted small">(in)</span>' : ''}
        ${r.role ? `<br><span class="tag">${esc(r.role)}</span>` : ''}</li>`).join('')}</ul>`
      : '<p class="empty">No RSVPs yet. Website RSVPs show up here on their own. Meetup RSVPs stay on Meetup.</p>'}
    <p class="small muted" style="margin-top:12px">Only first names and last initials show here. Emails and phone numbers stay in Netlify Forms.</p>`;
}

async function loadRsvps(id, quiet = false) {
  try {
    const data = await api('/rsvps/' + encodeURIComponent(id));
    state.rsvps[id] = data;
    if (data.summary) state.data.rsvpSummary[id] = data.summary;
    paintRsvpViews(id);
  } catch (e) {
    if (!quiet) toast(e.message, true);
  }
}

function paintRsvpViews(id) {
  const [a, b] = state.route;
  if (b !== id) return;
  if (a === 'events') {
    const el = document.getElementById('rsvp-panel');
    if (el) el.innerHTML = rsvpPanel(id);
  }
  if (a === 'checkin') paintDoor(id);
}

/* ---------- Door check-in ---------- */
function checkinPage(id) {
  const ev = find('events', id);
  if (!ev) return `<div class="sheet"><p class="empty">That event doesn't exist. <a href="#/events">Back to events</a>.</p></div>`;
  return `
    <p class="small"><a href="#/events/${esc(ev.id)}">Back to ${esc(ev.title)}</a></p>
    <div class="checkin-top">
      <h1>Door Check-In</h1>
      <div class="checkin-count" id="door-count" aria-live="polite"></div>
      <div class="checkin-search">
        <input type="search" id="door-search" placeholder="Search a name" aria-label="Search RSVPs by name" value="${esc(state.query)}" autocomplete="off" />
        <button class="btn btn-ghost" data-action="toggle-walkin">${state.showWalkin ? 'Close' : 'Add Walk-In'}</button>
      </div>
      ${state.showWalkin ? `
        <form class="sheet walkin form-grid" data-form="walkin" data-id="${esc(ev.id)}">
          <label class="f"><span>Name</span><input type="text" name="name" required autocomplete="off" /></label>
          <label class="f"><span>What They Do</span><input type="text" name="role" autocomplete="off" /></label>
          <label class="f full"><span>How They Heard About Us</span><select name="source">${options(SOURCES, 'Walk-in')}</select></label>
          <div class="full"><button class="btn" type="submit">Check In Walk-In</button></div>
        </form>` : ''}
    </div>
    <ul class="door" id="door-list"><li><p class="empty" style="padding:16px">Loading RSVPs...</p></li></ul>
    <p class="small muted" style="margin-top:12px">Tap a name to check them in. Tap again to undo. The list refreshes every 15 seconds so two people can work the door.</p>`;
}

function paintDoor(id) {
  const entry = state.rsvps[id];
  const listEl = document.getElementById('door-list');
  const countEl = document.getElementById('door-count');
  if (!entry || !listEl) return;
  const s = entry.summary || summaryFor(id);
  countEl.innerHTML = `<strong>${s.checkedIn}</strong><span>checked in, from ${plural(s.rsvps, 'website RSVP')}${s.walkIns ? ` plus ${plural(s.walkIns, 'walk-in')}` : ''}</span>`;
  const q = state.query.trim().toLowerCase();
  const rows = entry.rsvps.filter((r) => !q || r.name.toLowerCase().includes(q) || (r.role || '').toLowerCase().includes(q));
  if (!entry.rsvps.length) {
    listEl.innerHTML = '<li><p class="empty" style="padding:16px">No website RSVPs yet. Add walk-ins as they arrive.</p></li>';
    return;
  }
  if (!rows.length) {
    listEl.innerHTML = `<li><p class="empty" style="padding:16px">No one matches "${esc(state.query)}". Add them as a walk-in.</p></li>`;
    return;
  }
  listEl.innerHTML = rows.map((r) => `
    <li class="${r.checkedIn ? 'is-in' : ''}">
      <button class="person" data-action="door-toggle" data-event="${esc(id)}" data-rid="${esc(r.id)}" aria-pressed="${r.checkedIn}">
        <span class="circle" aria-hidden="true">${r.checkedIn ? '&#10003;' : ''}</span>
        <span>
          <span class="nm">${esc(r.name)}</span>${r.guest ? ` <span class="sub">+ ${esc(r.guest)}</span>` : ''}
          <span class="sub" style="display:block">${esc(r.role || '')}${r.returning ? `${r.role ? '. ' : ''}Came before` : ''}${r.walkIn ? `${r.role || r.returning ? '. ' : ''}Walk-in` : ''}</span>
        </span>
        <span class="state">${r.checkedIn ? 'Checked in' : 'Tap to check in'}</span>
      </button>
    </li>`).join('');
}

/* ---------- Ideas ---------- */
const IDEA_FILTERS = ['Active', 'New', 'Discussing', 'Doing', 'Parked', 'Done', 'All'];
function ideasPage() {
  const f = state.ideaFilter;
  const list = state.data.ideas
    .filter((i) => f === 'All' || (f === 'Active' ? ['New', 'Discussing', 'Doing'].includes(i.stage) : i.stage === f))
    .sort((a, b) => voteCount(b) - voteCount(a) || String(b.createdAt).localeCompare(String(a.createdAt)));
  return `
    <div class="page-head">
      <div><h1>Ideas</h1><p>Post anything worth trying. Vote on what you'd do first, talk it through, then move it along.</p></div>
      <button class="btn" data-action="toggle-open" data-key="new-idea">New Idea</button>
    </div>
    ${state.open['new-idea'] ? `
      <section class="sheet">
        <h2>New Idea</h2>
        <form class="form-grid" data-form="new-idea">
          <label class="f full"><span>Idea</span><input type="text" name="title" required /></label>
          <label class="f"><span>Category</span><select name="category">${options(state.data.enums.ideaCategory, 'Marketing')}</select></label>
          <label class="f"><span>Stage</span><select name="stage">${options(state.data.enums.ideaStage, 'New')}</select></label>
          <label class="f full"><span>Details</span><textarea name="body" placeholder="What is it, and why might it help?"></textarea></label>
          <div class="full actions"><button class="btn" type="submit">Post Idea</button><button class="btn btn-ghost" type="button" data-action="toggle-open" data-key="new-idea">Cancel</button></div>
        </form>
      </section>` : ''}
    <div class="filters" role="group" aria-label="Filter ideas by stage" style="margin-bottom:16px">
      ${IDEA_FILTERS.map((x) => `<button data-action="idea-filter" data-filter="${x}" aria-pressed="${x === f}">${x}</button>`).join('')}
    </div>
    <section class="sheet">
      ${list.length ? `<ul class="rows">${list.map(ideaRow).join('')}</ul>` : '<p class="empty">No ideas here yet.</p>'}
    </section>`;
}

function ideaRow(i) {
  const key = 'idea-' + i.id;
  const isOpen = state.open[key];
  const voted = state.me && i.votes && i.votes[state.me];
  const voters = Object.keys(i.votes || {});
  return `
    <li>
      <div class="idea">
        <button class="vote" data-action="vote" data-id="${esc(i.id)}" aria-pressed="${Boolean(voted)}" aria-label="${voted ? 'Remove your vote' : 'Vote for this idea'}${voters.length ? `. Votes from ${esc(voters.join(', '))}` : ''}">
          <strong>${voteCount(i)}</strong><span>${voted ? 'Voted' : 'Vote'}</span>
        </button>
        <div>
          <button class="idea-title" id="idea-${esc(i.id)}" data-action="toggle-open" data-key="${key}" aria-expanded="${Boolean(isOpen)}">${esc(i.title)}</button>
          <div class="idea-meta">
            ${statusDot(i.stage)}
            <span class="tag">${esc(i.category)}</span>
            <span class="tag">by ${esc(i.author)}</span>
            <span class="tag">${plural((i.comments || []).length, 'comment')}</span>
            ${voters.length ? `<span class="tag">Votes: ${esc(voters.join(', '))}</span>` : ''}
          </div>
          ${isOpen ? '' : `<p class="idea-preview">${esc(i.body || 'No details yet.')}</p>`}
          <button class="link-btn see-more" data-action="toggle-open" data-key="${key}" aria-expanded="${Boolean(isOpen)}">${isOpen ? 'Hide Details' : 'See More Details'}</button>
          ${isOpen ? `
            <div class="idea-body">
              ${state.open['edit-' + i.id] ? `
                <form class="form-grid" data-form="edit-idea" data-id="${esc(i.id)}">
                  <label class="f full"><span>Idea</span><input type="text" name="title" value="${esc(i.title)}" required /></label>
                  <label class="f full"><span>Details</span><textarea name="body">${esc(i.body)}</textarea></label>
                  <div class="full actions"><button class="btn btn-small" type="submit">Save</button><button class="btn btn-small btn-ghost" type="button" data-action="toggle-open" data-key="edit-${esc(i.id)}">Cancel</button></div>
                </form>` : `<p>${esc(i.body || 'No details yet.')}</p>`}
              <div class="idea-controls">
                <label class="f"><span>Stage</span><select data-change="idea-field" data-field="stage" data-id="${esc(i.id)}">${options(state.data.enums.ideaStage, i.stage)}</select></label>
                <label class="f"><span>Category</span><select data-change="idea-field" data-field="category" data-id="${esc(i.id)}">${options(state.data.enums.ideaCategory, i.category)}</select></label>
                ${state.open['edit-' + i.id] ? '' : `<button class="btn btn-small btn-ghost" data-action="toggle-open" data-key="edit-${esc(i.id)}">Edit</button>`}
                <button class="link-btn quiet small" data-action="delete" data-col="ideas" data-id="${esc(i.id)}">Delete idea</button>
              </div>
              ${commentsBlock('ideas', i)}
            </div>` : ''}
        </div>
      </div>
    </li>`;
}

/* ---------- Tasks ---------- */
function taskRow(task) {
  const key = 'task-' + task.id;
  const isOpen = state.open[key];
  const t = todayISO();
  const ev = task.eventId ? find('events', task.eventId) : null;
  const bits = [];
  if (task.status === 'Done') bits.push(`Done by ${esc(task.doneBy || 'someone')}${task.doneAt ? `, ${esc(fmtStamp(task.doneAt))}` : ''}`);
  else if (task.due && task.due < t) bits.push(`<span class="overdue">Overdue</span>`);
  if (ev) bits.push(`For ${esc(fmtShort(ev.date))}`);
  if ((task.comments || []).length) bits.push(plural(task.comments.length, 'comment'));
  return `
    <li>
      <div class="task${task.status === 'Done' ? ' is-done' : ''}">
        <input type="checkbox" data-change="task-done" data-id="${esc(task.id)}"${task.status === 'Done' ? ' checked' : ''} aria-label="Mark ${esc(task.title)} done" />
        <div>
          <button class="task-title" data-action="toggle-open" data-key="${key}" aria-expanded="${Boolean(isOpen)}">${esc(task.title)}</button>
          ${bits.length ? `<div class="tag">${bits.join('. ')}</div>` : ''}
        </div>
        <select data-change="task-field" data-field="owner" data-id="${esc(task.id)}" aria-label="Owner">${options(state.data.enums.owners, task.owner)}</select>
        <input type="date" data-change="task-field" data-field="due" data-id="${esc(task.id)}" value="${esc(task.due)}" aria-label="Due date" />
        ${isOpen ? `
          <div class="task-more">
            <form class="form-grid" data-form="task-notes" data-id="${esc(task.id)}">
              <label class="f full"><span>Task</span><input type="text" name="title" value="${esc(task.title)}" required /></label>
              <label class="f"><span>For Event</span><select name="eventId">${eventOptions(task.eventId)}</select></label>
              <label class="f full"><span>Notes</span><textarea name="notes">${esc(task.notes)}</textarea></label>
              <div class="full actions"><button class="btn btn-small" type="submit">Save</button>
                <button class="link-btn quiet small" type="button" data-action="delete" data-col="tasks" data-id="${esc(task.id)}">Delete task</button></div>
            </form>
            ${commentsBlock('tasks', task)}
          </div>` : ''}
      </div>
    </li>`;
}

function tasksPage() {
  const me = state.me;
  const open = state.data.tasks.filter((t) => t.status === 'Open')
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const done = state.data.tasks.filter((t) => t.status === 'Done')
    .sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt))).slice(0, 20);
  const groups = [];
  if (me) {
    groups.push(['Yours', open.filter((t) => t.owner === me)]);
    PEOPLE.filter((p) => p !== me).forEach((p) => groups.push([p, open.filter((t) => t.owner === p)]));
  } else {
    PEOPLE.forEach((p) => groups.push([p, open.filter((t) => t.owner === p)]));
  }
  groups.push(['Group (All Three of Us)', open.filter((t) => t.owner === 'Group')]);
  groups.push(['Needs an Owner', open.filter((t) => t.owner === 'Unassigned')]);
  return `
    <div class="page-head">
      <div><h1>Tasks</h1><p>Who's doing what, by when. Check it off when it's done.</p></div>
    </div>
    <section class="sheet">
      <h2>Add a Task</h2>
      <form class="add-row" data-form="new-task" style="margin-top:12px">
        <label class="f grow"><span>Task</span><input type="text" name="title" required /></label>
        <label class="f"><span>Owner</span><select name="owner">${options(state.data.enums.owners, me || 'Unassigned')}</select></label>
        <label class="f"><span>Due</span><input type="date" name="due" /></label>
        <label class="f"><span>For Event</span><select name="eventId">${eventOptions('')}</select></label>
        <button class="btn" type="submit">Add</button>
      </form>
    </section>
    <section class="sheet">
      ${groups.map(([name, list]) => `
        <h2 class="group-title">${esc(name)} <span class="muted small">(${list.length})</span></h2>
        ${list.length ? `<ul class="rows">${list.map(taskRow).join('')}</ul>` : '<p class="empty">Nothing here.</p>'}`).join('')}
      <h2 class="group-title">Recently Done</h2>
      ${done.length ? `<ul class="rows">${done.map(taskRow).join('')}</ul>` : '<p class="empty">Nothing checked off yet.</p>'}
    </section>`;
}

/* ---------- Updates ---------- */
function updatesPage() {
  const byDate = {};
  state.data.updates.forEach((u) => { (byDate[u.date] = byDate[u.date] || []).push(u); });
  const dates = Object.keys(byDate).sort().reverse();
  return `
    <div class="page-head">
      <div><h1>Updates</h1><p>A dated log of what changed on the site and in our marketing, so we can line it up against attendance.</p></div>
      <button class="btn" data-action="toggle-open" data-key="new-update">Log an Update</button>
    </div>
    ${state.open['new-update'] ? `
      <section class="sheet">
        <h2>Log an Update</h2>
        <form class="form-grid" data-form="new-update">
          <label class="f"><span>Date</span><input type="date" name="date" value="${todayISO()}" required /></label>
          <label class="f"><span>Area</span><select name="area">${options(state.data.enums.updateArea, 'Marketing')}</select></label>
          <label class="f full"><span>What Changed</span><input type="text" name="title" required /></label>
          <label class="f full"><span>Details</span><textarea name="detail"></textarea></label>
          <div class="full actions"><button class="btn" type="submit">Save Update</button><button class="btn btn-ghost" type="button" data-action="toggle-open" data-key="new-update">Cancel</button></div>
        </form>
      </section>` : ''}
    <section class="sheet">
      ${dates.length ? dates.map((d) => `
        <h2 class="update-date">${esc(fmtLong(d))}</h2>
        <ul class="rows">${byDate[d].map((u) => `
          <li class="update">
            <span class="tag">${esc(u.area)}</span>
            <div><b style="color:var(--ink)">${esc(u.title)}</b>${u.detail ? `<p class="small" style="margin-top:3px">${esc(u.detail)}</p>` : ''}</div>
            <button class="link-btn quiet small" data-action="delete" data-col="updates" data-id="${esc(u.id)}">Delete</button>
          </li>`).join('')}</ul>`).join('') : '<p class="empty">Nothing logged yet.</p>'}
    </section>
    <section class="sheet">
      <h2>Search Terms We're Targeting</h2>
      <p class="muted small" style="margin-bottom:12px">Monthly Google searches in Colorado (December 2026), or across the US where it says (US), and the page on our site built to show up for each.</p>
      <div style="overflow-x:auto">
        <table class="kw">
          <thead><tr><th scope="col">Search Term</th><th scope="col">Monthly Searches</th><th scope="col">Our Page</th></tr></thead>
          <tbody>${(state.data.keywords || []).map((k) => `<tr><td>${esc(k.term)}</td><td>${esc(k.searches)}</td><td>${esc(k.page)}</td></tr>`).join('')}</tbody>
        </table>
      </div>
    </section>`;
}

/* ---------- Render and routing ---------- */
// Moves each page's heading into a dark band with the mountain edge, the same look as the website.
const RIDGE = '<svg class="ridge" viewBox="0 0 1440 60" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M0 0 L1440 0 L1440 22 L1350 40 L1240 18 L1130 46 L1020 24 L930 52 L820 20 L720 44 L610 16 L520 38 L400 12 L300 42 L190 20 L90 46 L0 26 Z" fill="#26313A" /></svg>';
function liftHeading() {
  const page = app.querySelector('.page');
  const head = page && page.querySelector(':scope > .page-head, :scope > .event-hero');
  if (!head) return;
  const band = document.createElement('div');
  band.className = 'head-band';
  const inner = document.createElement('div');
  inner.className = 'head-inner';
  const back = head.previousElementSibling;
  if (back && back.matches('p.small')) inner.appendChild(back);
  inner.appendChild(head);
  band.appendChild(inner);
  band.insertAdjacentHTML('beforeend', RIDGE);
  app.insertBefore(band, page);
}

function render() {
  if (!state.data) return;
  const [a, b] = state.route;
  document.querySelectorAll('.tabs a').forEach((el) => {
    const tab = el.dataset.tab;
    const current = (tab === 'home' && !a) || tab === a || (tab === 'events' && a === 'checkin');
    if (current) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
  });
  const whoBtn = document.getElementById('who-button');
  whoBtn.textContent = state.me ? `You're ${state.me}` : 'Who are you?';

  let html;
  if (!a) html = homePage();
  else if (a === 'events' && b) html = eventPage(b);
  else if (a === 'events') html = eventsPage();
  else if (a === 'checkin' && b) html = checkinPage(b);
  else if (a === 'ideas') html = ideasPage();
  else if (a === 'tasks') html = tasksPage();
  else if (a === 'updates') html = updatesPage();
  else html = '<div class="sheet"><p class="empty">That page doesn\'t exist. <a href="#/">Go to the hub home</a>.</p></div>';

  app.innerHTML = `<div class="page">${html}</div>`;
  liftHeading();

  if ((a === 'events' && b) || (a === 'checkin' && b)) {
    if (state.rsvps[b]) paintRsvpViews(b);
    else loadRsvps(b);
  }
}

function onRoute() {
  const prev = state.route.join('/');
  state.route = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const now = state.route.join('/');
  clearInterval(state.poll);
  state.poll = null;
  if (now !== prev) {
    state.query = '';
    state.showWalkin = false;
    window.scrollTo(0, 0);
  }
  const [a, b] = state.route;
  if ((a === 'events' || a === 'checkin') && b) delete state.rsvps[b];
  if (a === 'checkin' && b) state.poll = setInterval(() => { if (!document.hidden) loadRsvps(b, true); }, 15000);
  if (a === 'ideas' && b) { state.open['idea-' + b] = true; state.ideaFilter = 'All'; }
  render();
  if (now !== prev) app.focus({ preventScroll: true });
  if (a === 'ideas' && b) document.getElementById('idea-' + b)?.scrollIntoView({ block: 'center' });
}

/* ---------- Person picker ---------- */
function openWho() {
  const box = document.getElementById('who-choices');
  box.innerHTML = PEOPLE.map((p) => `<button type="button" data-action="choose-person" data-person="${p}" aria-pressed="${p === state.me}">${p}</button>`).join('');
  if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
}

/* ---------- Actions ---------- */
async function save(fn, success) {
  try {
    await fn();
    if (success) toast(success);
    render();
  } catch (e) {
    toast(e.message, true);
    render();
  }
}

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;

  if (action === 'pick-person') { openWho(); return; }
  if (action === 'choose-person') {
    state.me = el.dataset.person;
    saveMe(state.me);
    if (dialog.open) dialog.close(); else dialog.removeAttribute('open');
    toast(`Got it, ${state.me}.`);
    render();
    return;
  }
  if (action === 'toggle-open') { state.open[el.dataset.key] = !state.open[el.dataset.key]; render(); return; }
  if (action === 'idea-filter') { state.ideaFilter = el.dataset.filter; render(); return; }
  if (action === 'toggle-walkin') {
    state.showWalkin = !state.showWalkin;
    render();
    if (state.showWalkin) document.querySelector('[data-form="walkin"] input[name="name"]')?.focus();
    return;
  }

  if (action === 'vote') {
    if (!requireMe()) return;
    const idea = find('ideas', el.dataset.id);
    const on = !(idea.votes && idea.votes[state.me]);
    await save(async () => put('ideas', await api(`/ideas/${encodeURIComponent(idea.id)}/vote`, { method: 'POST', body: { person: state.me, on } })));
    return;
  }

  if (action === 'delete') {
    const { col, id } = el.dataset;
    const rec = find(col, id);
    const label = col === 'events' ? `the ${rec ? rec.title : 'event'} event` : `"${rec ? rec.title : 'this'}"`;
    if (!window.confirm(`Delete ${label}? This can't be undone.`)) return;
    await save(async () => {
      await api(`/${col}/${encodeURIComponent(id)}`, { method: 'DELETE' });
      drop(col, id);
      if (col === 'events') location.hash = '#/events';
    }, 'Deleted.');
    return;
  }

  if (action === 'delete-comment') {
    const { col, id, cid } = el.dataset;
    if (!window.confirm('Delete this comment?')) return;
    await save(async () => put(col, await api(`/${col}/${encodeURIComponent(id)}/comments/${encodeURIComponent(cid)}`, { method: 'DELETE' })), 'Comment deleted.');
    return;
  }

  if (action === 'delete-check') {
    const { event, item } = el.dataset;
    await save(async () => put('events', await api(`/events/${encodeURIComponent(event)}/checklist/${encodeURIComponent(item)}`, { method: 'DELETE' })));
    return;
  }

  if (action === 'door-toggle') {
    if (!requireMe()) return;
    const { event, rid } = el.dataset;
    const entry = state.rsvps[event];
    const r = entry && entry.rsvps.find((x) => x.id === rid);
    if (!r) return;
    const next = !r.checkedIn;
    r.checkedIn = next;
    const s = entry.summary;
    if (s) {
      s.checkedIn += next ? 1 : -1;
      if (!r.walkIn) s.rsvpsCheckedIn += next ? 1 : -1;
    }
    paintDoor(event);
    try {
      await api(`/rsvps/${encodeURIComponent(event)}/${encodeURIComponent(rid)}/checkin`, { method: 'POST', body: { checkedIn: next, by: state.me } });
      toast(next ? `${r.name} is checked in.` : `${r.name} is no longer checked in.`);
      loadRsvps(event, true);
    } catch (err) {
      toast(err.message, true);
      loadRsvps(event, true);
    }
  }
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  const kind = el.dataset && el.dataset.change;
  if (!kind) return;

  if (kind === 'check-item') {
    if (!requireMe()) { el.checked = !el.checked; return; }
    const { event, item } = el.dataset;
    await save(async () => put('events', await api(`/events/${encodeURIComponent(event)}/checklist/${encodeURIComponent(item)}`, { method: 'PATCH', body: { done: el.checked, by: state.me } })));
    return;
  }
  if (kind === 'task-done') {
    const status = el.checked ? 'Done' : 'Open';
    await save(async () => put('tasks', await api(`/tasks/${encodeURIComponent(el.dataset.id)}`, { method: 'PATCH', body: { status, by: state.me || 'Someone' } })), el.checked ? 'Nice. Marked done.' : 'Reopened.');
    return;
  }
  if (kind === 'task-field') {
    await save(async () => put('tasks', await api(`/tasks/${encodeURIComponent(el.dataset.id)}`, { method: 'PATCH', body: { [el.dataset.field]: el.value } })), 'Saved.');
    return;
  }
  if (kind === 'idea-field') {
    await save(async () => put('ideas', await api(`/ideas/${encodeURIComponent(el.dataset.id)}`, { method: 'PATCH', body: { [el.dataset.field]: el.value } })), 'Saved.');
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'door-search') {
    state.query = e.target.value;
    const [, b] = state.route;
    paintDoor(b);
  }
});

document.addEventListener('submit', async (e) => {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  const kind = form.dataset.form;
  const id = form.dataset.id;
  const v = Object.fromEntries(new FormData(form).entries());
  const button = form.querySelector('button[type="submit"]');
  if (button) button.disabled = true;
  const enc = encodeURIComponent;

  try {
    if (kind === 'comment') {
      if (!requireMe()) return;
      put(form.dataset.col, await api(`/${form.dataset.col}/${enc(id)}/comments`, { method: 'POST', body: { author: state.me, body: v.body } }));
      toast('Comment posted.');
    } else if (kind === 'event-details') {
      put('events', await api(`/events/${enc(id)}`, { method: 'PATCH', body: v }));
      toast('Details saved.');
    } else if (kind === 'event-recap') {
      put('events', await api(`/events/${enc(id)}`, { method: 'PATCH', body: { headcount: v.headcount, recap: { worked: v.worked, didnt: v.didnt, photos: v.photos } } }));
      toast('Recap saved.');
    } else if (kind === 'add-check') {
      put('events', await api(`/events/${enc(id)}/checklist`, { method: 'POST', body: { label: v.label } }));
      toast('Added to the checklist.');
    } else if (kind === 'new-event') {
      const rec = await api('/events', { method: 'POST', body: v });
      put('events', rec);
      state.data.events.sort((a, b) => a.date.localeCompare(b.date));
      state.open['new-event'] = false;
      toast('Event added.');
      location.hash = '#/events/' + rec.id;
      return;
    } else if (kind === 'new-idea') {
      const rec = await api('/ideas', { method: 'POST', body: { ...v, author: state.me || 'Someone' } });
      state.data.ideas.unshift(rec);
      state.open['new-idea'] = false;
      if (!['Active', 'All', rec.stage].includes(state.ideaFilter)) state.ideaFilter = 'All';
      toast('Idea posted.');
    } else if (kind === 'edit-idea') {
      put('ideas', await api(`/ideas/${enc(id)}`, { method: 'PATCH', body: { title: v.title, body: v.body } }));
      state.open['edit-' + id] = false;
      toast('Idea saved.');
    } else if (kind === 'new-task') {
      const rec = await api('/tasks', { method: 'POST', body: { ...v, author: state.me || 'Someone' } });
      state.data.tasks.push(rec);
      toast('Task added.');
    } else if (kind === 'task-notes') {
      put('tasks', await api(`/tasks/${enc(id)}`, { method: 'PATCH', body: { title: v.title, notes: v.notes, eventId: v.eventId } }));
      toast('Task saved.');
    } else if (kind === 'new-update') {
      const rec = await api('/updates', { method: 'POST', body: { ...v, author: state.me || 'Someone' } });
      state.data.updates.unshift(rec);
      state.open['new-update'] = false;
      toast('Update logged.');
    } else if (kind === 'walkin') {
      if (!requireMe()) return;
      await api(`/rsvps/${enc(id)}/walkin`, { method: 'POST', body: { name: v.name, role: v.role, source: v.source, by: state.me } });
      toast(`${v.name} is checked in.`);
      state.showWalkin = false;
      state.query = '';
      render();
      await loadRsvps(id);
      return;
    }
    render();
  } catch (err) {
    toast(err.message, true);
  } finally {
    if (button && button.isConnected) button.disabled = false;
  }
});

dialog.addEventListener('cancel', (e) => { if (!state.me) e.preventDefault(); });
window.addEventListener('hashchange', onRoute);
window.addEventListener('focus', async () => {
  if (!state.data || state.route[0] === 'checkin') return;
  const active = document.activeElement;
  if (active && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)) return;
  try { state.data = await api('/bootstrap'); render(); } catch { /* keep what we have */ }
});

/* ---------- Start ---------- */
(async function start() {
  try {
    state.data = await api('/bootstrap');
  } catch (e) {
    app.innerHTML = `<div class="page"><div class="sheet"><h1>The Hub Didn't Load</h1><p style="margin-top:10px">${esc(e.message)}</p><p style="margin-top:14px"><button class="btn" onclick="location.reload()">Try Again</button></p></div></div>`;
    return;
  }
  onRoute();
  if (!state.me) openWho();
})();
