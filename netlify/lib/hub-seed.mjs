// Starting content for the partner hub. Written once, the first time the hub loads.
// Nothing here is marked done: the hosts check things off themselves.
export const SEED_VERSION = 1;
// Bump when the keyword list changes. The hub replaces its stored list once per version.
export const KEYWORDS_VERSION = 2;

export const CHECKLIST = [
  "Venue confirmed",
  "Hook or speaker locked",
  "Meetup event posted",
  "LinkedIn Event posted and invites sent",
  "Luma and Eventbrite listings posted",
  "Website next-event block updated",
  "72-hour reminder sent",
  "Day-before text sent",
  "Name tags, door sign and check-in QR ready",
  "15 to 20 photos taken",
  "Photos uploaded to Meetup",
  "LinkedIn recap posted",
  "Thank-you sent with the next date",
];

const at = "2026-12-16T22:00:00.000Z";
let n = 0;
const sid = (prefix) => `${prefix}${String(++n).padStart(3, "0")}`;

function event(date, title, venue, address, hook, notes = "") {
  return {
    id: date,
    date,
    title,
    venue,
    address,
    speaker: "",
    hook,
    status: "Planning",
    notes,
    checklist: CHECKLIST.map((label, i) => ({ id: `c${i + 1}`, label, done: false, by: null, at: null })),
    headcount: null,
    recap: { worked: "", didnt: "", photos: "" },
    comments: [],
    createdAt: at,
    updatedAt: at,
  };
}

const events = [
  event("2027-01-27", "January Meetup", "Number 38", "3560 Chestnut Pl, lounge side, inside to the left",
    "New Year goals night",
    "Confirm Number 38 is still free for Q1. The website already lists Number 38 for this date."),
  event("2027-02-24", "February Meetup", "Number 38 (to confirm)", "3560 Chestnut Pl", "Speaker month + headshot station",
    "Start the bring-a-friend perk this month if the venue agrees to drink tickets."),
  event("2027-03-31", "March Meetup", "Number 38 (to confirm)", "3560 Chestnut Pl", "Hot seat night or a run club co-host",
    "Review the Q1 numbers after this one. Decide the Q2 venue and whether to test a $5 ticket."),
  event("2027-04-28", "April Meetup", "To decide", "", ""),
  event("2027-05-26", "May Meetup", "To decide", "", ""),
  event("2027-06-30", "June Meetup", "To decide", "", ""),
];

function idea(title, body, category, stage = "New") {
  const id = sid("i");
  return { id, title, body, category, stage, author: "Marketing audit", votes: {}, comments: [], createdAt: at, updatedAt: at };
}

const ideas = [
  idea("Own our list", "Every RSVP gets texts 7 days out, 1 day out and day-of, then a thank-you with photos and the next date. Everyone who's ever come hears about the next one without Meetup.", "Marketing"),
  idea("Lock the calendar", "Last Wednesday, 6 to 8 PM, every month. No skips. Post three months at a time and keep one venue for at least a quarter.", "Operations"),
  idea("LinkedIn Event every month", "Post each meetup as a LinkedIn Event from an Upward page. Each of us invites Denver connections, and the speaker co-hosts so they invite theirs.", "Marketing"),
  idea("List every event on Luma and Eventbrite", "Mirror each free listing and submit it to Luma's Denver calendar.", "Marketing"),
  idea("Ask employers with early-career teams to share", "Start with Mogl's new hires and SDR program, then other Denver companies with big early-career sales teams. One email to a team lead can bring five people.", "Partnerships"),
  idea("Get into alumni group roundups", "DU, CU Denver and CU Boulder alumni networks. Ask to be included in their event roundups.", "Partnerships"),
  idea("Give every month a hook in the title", "Not 'September Happy Hour.' Try 'Upward Denver: Buying a Home in Your 20s' or 'LinkedIn Headline Rewrites + Happy Hour.'", "Event Format"),
  idea("Headshot station month", "A photographer takes free headshots. They get leads, attendees get a headshot, and it's a reason to show up.", "Event Format"),
  idea("Green flag / red flag name tags", "Name tags with one thing you are into and one harmless pet peeve. Gives people an easy way to start talking without a game.", "Event Format"),
  idea("Hot seat: 60-second asks", "A few people each get 60 seconds to ask for something (a job, a client, a cofounder) and the room offers intros.", "Event Format"),
  idea("Run club co-host once a quarter", "A short Wednesday run that ends at the venue. Run clubs are already where Denver's 20-somethings meet.", "Partnerships"),
  idea("Bring-a-friend drink ticket", "You and your friend each get a drink ticket. Ask the venue to cover it or find a sponsor.", "Event Format"),
  idea("Pick 3 to 5 regulars as greeters", "Greeters welcome first-timers and introduce them around so nobody stands alone.", "Event Format"),
  idea("Name tags with a 'looking for' line", "Name, what you do and one thing you're looking for. The website now tells people to expect this.", "Event Format"),
  idea("30-second recap videos", "One short recap per event for Instagram and TikTok: who came, one takeaway, the next date. Pick a new handle first, since @upwarddenver is taken.", "Marketing"),
  idea("One sponsor per event", "A headshot photographer, a lender or a recruiter covers drink tickets and gets a two-minute intro. The no-selling rule still applies to everyone else.", "Partnerships"),
  idea("Test a $5 ticket with a drink token", "Paid events have far fewer no-shows. Keep a free option while we build the list.", "Operations", "Parked"),
];

function task(title, owner, due, eventId = "", notes = "") {
  const id = sid("t");
  return { id, title, owner, due, status: "Open", eventId, notes, author: "Setup", comments: [], createdAt: at, updatedAt: at, doneAt: null, doneBy: null };
}

const tasks = [
  task("Review the site refresh on the preview and approve going live", "William", "2026-12-20", "", "Preview: deploy-preview-1--upwarddenver.netlify.app. The hub goes live with it at upwarddenver.com/hub."),
  task("Confirm Number 38 for January 27 and the rest of Q1", "Unassigned", "2026-12-23", "2027-01-27", "The site and the event schema already list Number 38."),
  task("Confirm the hosts photo shows Jack, Conor and William", "Unassigned", "2026-12-20", "", "It's captioned that way on the home page."),
  task("Post Jan 27, Feb 24 and Mar 31 on Meetup", "Unassigned", "2026-12-23"),
  task("Fix the Meetup About to say 'last Wednesday of every month'", "Unassigned", "2026-12-23"),
  task("Turn on email alerts for new RSVPs in Netlify Forms", "William", "2026-12-23", "", "Netlify: Project configuration, Notifications, Emails and webhooks, Form submission notifications."),
  task("Add a GA4 tag inside the Google Tag Manager container", "William", "2026-12-23", "", "The site loads GTM-56XCP8C5. Data only reaches Analytics once a Google tag is set up inside it."),
  task("Set up RSVP reminder texts (7 days, 72 hours, day before)", "William", "2027-01-08", "", "The RSVP form promises reminders. GoHighLevel could send them."),
  task("Submit the sitemap in Google Search Console after launch", "William", "2026-12-30", "", "upwarddenver.com/sitemap.xml"),
  task("Create the Upward Denver LinkedIn page", "Unassigned", "2027-01-04"),
  task("Claim an Instagram handle", "Unassigned", "2027-01-04", "", "@upwarddenver is taken by an unrelated business."),
  task("Post the Jan 27 LinkedIn Event and send invites", "Unassigned", "2027-01-08", "2027-01-27"),
  task("List Jan 27 on Luma and Eventbrite", "Unassigned", "2027-01-08", "2027-01-27"),
  task("Text and email everyone from the 2026 sign-ins", "Unassigned", "2027-01-08", "2027-01-27"),
  task("Ask two employers and two alumni groups to share Jan 27", "Unassigned", "2027-01-15", "2027-01-27"),
  task("Send the 72-hour reminder for Jan 27", "Unassigned", "2027-01-24", "2027-01-27"),
  task("Print name tags with the 'looking for' line and a door sign", "Unassigned", "2027-01-26", "2027-01-27"),
  task("Share one of the new blog guides on LinkedIn", "Unassigned", "2027-01-15", "", "networking-events-denver, how-to-make-friends-in-denver or social-clubs-denver"),
];

function update(title, detail, area = "Website") {
  const id = sid("u");
  return { id, date: "2026-12-16", area, title, detail, author: "William", createdAt: at };
}

const preview = "On the preview now. Goes live with the site refresh.";
const updates = [
  update("New site design", `Rebuilt from the logo colors with the January 27 meetup, address and calendar buttons up top. ${preview}`),
  update("RSVP form on the website", `Name, email, phone, role, how they heard, bring a friend and a text opt-in. Submissions land in Netlify Forms and show up in this hub. ${preview}`),
  update("2027 dates on the site", `Last Wednesday of every month, January to June. ${preview}`),
  update("Google Tag Manager added", `Every page loads GTM-56XCP8C5, and an RSVP sends a generate_lead event. ${preview}`),
  update("Ideas from competitors", `Come solo or bring a friend copy, a name tag prompt (name, what you do, what you're looking for) and an FAQ with 8 questions. ${preview}`, "Website"),
  update("Three blog guides for Denver searches", `Networking events in Denver, how to make friends in Denver and social clubs in Denver. Each targets searches young professionals already make. ${preview}`, "SEO"),
  update("Search basics fixed", `Real 404 page, sitemap.xml and robots.txt. The old setup showed the home page for any URL, which search engines treat as duplicate pages. ${preview}`, "SEO"),
  update("Titles, descriptions and schema", `Every page has its own title, description and share image. Event, FAQ and article schema help Google show richer results. ${preview}`, "SEO"),
  update("Faster images", `Photos compressed from about 25 MB to about 1.2 MB total. ${preview}`),
  update("Speaker form link fixed", `It pointed to the edit view of the Google Form. It now opens the form itself. ${preview}`),
  update("Partner hub started", "Events with checklists, an ideas board, tasks, RSVPs and door check-in, all in one place for the three of us.", "Operations"),
];

const keywords = [
  { term: "meetup denver", searches: "1,300 (US)", page: "Home page" },
  { term: "denver meetups", searches: "1,000", page: "Home page, social clubs guide" },
  { term: "social clubs denver", searches: "320 to 390", page: "Social clubs guide" },
  { term: "networking events denver", searches: "260", page: "Networking events guide" },
  { term: "meetup groups denver", searches: "140", page: "Social clubs guide" },
  { term: "moving to denver", searches: "90", page: "Making friends guide" },
  { term: "how to make friends in denver", searches: "70", page: "Making friends guide" },
  { term: "networking events near me", searches: "70", page: "Networking events guide" },
  { term: "young professionals denver", searches: "50", page: "Home page, networking events guide" },
  { term: "meet people in denver", searches: "30", page: "Making friends guide" },
  { term: "denver networking groups", searches: "30", page: "Networking events guide" },
  { term: "young professionals networking", searches: "30", page: "Home page" },
  { term: "free things to do in denver", searches: "2,900", page: "Free things to do guide" },
  { term: "volunteer opportunities denver", searches: "1,900", page: "Volunteer guide" },
  { term: "denver run clubs", searches: "880", page: "Run clubs guide" },
  { term: "volunteer denver", searches: "720", page: "Volunteer guide" },
  { term: "cost of living in denver", searches: "720", page: "Cost of living guide" },
  { term: "colorado startup week", searches: "720 (peaks in September)", page: "Startup Week guide" },
  { term: "best neighborhoods in denver", searches: "590", page: "Neighborhoods guide" },
  { term: "things to do in denver at night", searches: "480", page: "Denver at night guide" },
  { term: "denver trivia nights", searches: "390", page: "Denver at night guide" },
  { term: "denver startup week", searches: "320", page: "Startup Week guide" },
  { term: "living in denver", searches: "260", page: "Cost of living and neighborhoods guides" },
  { term: "elevator pitch", searches: "22,200 (US)", page: "Elevator pitch guide" },
  { term: "elevator pitch examples", searches: "8,100 (US)", page: "Elevator pitch guide" },
  { term: "linkedin headline examples", searches: "2,900 (US)", page: "LinkedIn headline guide" },
  { term: "how to network", searches: "2,400 (US)", page: "How to network guide" },
  { term: "informational interview questions", searches: "1,600 (US)", page: "Informational interview guide" },
  { term: "how to find a mentor", searches: "1,300 (US)", page: "Mentor guide" },
  { term: "how to ask someone to be your mentor", searches: "260 (US)", page: "Mentor guide" },
  { term: "networking questions to ask", searches: "210 (US)", page: "How to network guide" },
  { term: "networking follow up email", searches: "110 (US)", page: "How to network guide" },
];

export const seed = { events, ideas, tasks, updates, keywords };
