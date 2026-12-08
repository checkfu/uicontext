import type { Actor } from "../../../domain/Actor.ts"
import type { ActivityEntry } from "../../../domain/Activity.ts"
import { sampleNow } from "../../shared/clock.ts"
import {
	type Article,
	type ChannelId,
	type Customer,
	type Macro,
	type Org,
	type Post,
	type Priority,
	type Satisfaction,
	sections,
	type Settings,
	type Status,
	team,
	type Ticket,
	type TicketFact,
} from "../domain/Helpdesk.ts"

// The sample desk: Fernhill's support team, who answer the owners and staff of small service
// businesses (clinics, studios, salons, schools) that book and bill their clients with Fernhill.
// Times are written as minutes before `sampleNow`; the service moves them to the moment it starts,
// so the queue always reads as if it were happening now. One urgent ticket is a few seconds from
// its first-reply target when the page opens, so the clock can be seen to break.

/** A stored ticket: everything but the SLA clock, which the service works out from its policy. */
export type StoredTicket = Omit<Ticket, "sla" | "preview" | "messages" | "updatedAt">

export interface DeskState {
	readonly orgs: ReadonlyArray<Org>
	readonly customers: ReadonlyArray<Customer>
	readonly tickets: ReadonlyArray<StoredTicket>
	readonly posts: ReadonlyArray<Post>
	readonly events: ReadonlyArray<ActivityEntry & { readonly ticket: string }>
	readonly articles: ReadonlyArray<Article>
	readonly settings: Settings
	/** tickets from before the sample's open ones, reduced to what reports count */
	readonly facts: ReadonlyArray<TicketFact>
	/** teammates on a ticket now: the sample's collision */
	readonly viewers: ReadonlyArray<{ readonly ticket: string; readonly agent: string }>
}

/** How the service moves a time written against `sampleNow`. */
export interface Shift {
	readonly instant: (iso: string) => string
	readonly day: (date: string) => string
}

const MINUTE = 60_000
const at = (shift: Shift, minutesAgo: number) => shift.instant(new Date(Date.parse(sampleNow) - minutesAgo * MINUTE).toISOString())

// --- orgs and people ---------------------------------------------------------------------------------

const orgRows: ReadonlyArray<readonly [string, string, string, Org["plan"], number, number, string, string]> = [
	["o1", "Juniper Dental Studio", "juniperdental.example", "business", 18, 21480, "2023-03-14", "Two locations. Front desk handles most tickets; the owner joins for billing."],
	["o2", "Brightwater Physio", "brightwaterphysio.example", "team", 9, 6840, "2024-01-09", ""],
	["o3", "Copper & Comb Barbers", "copperandcomb.example", "starter", 3, 1188, "2024-06-21", "Walk-ins heavy; uses chat from the shop tablet."],
	["o4", "Northfield Veterinary", "northfieldvet.example", "business", 24, 31200, "2022-09-02", "Renewal in February. Asked about SSO twice."],
	["o5", "Little Oak Music School", "littleoakmusic.example", "team", 6, 3960, "2024-02-17", ""],
	["o6", "Saltmarsh Yoga", "saltmarshyoga.example", "starter", 2, 576, "2025-04-03", ""],
	["o7", "Harbor Lane Clinic", "harborlaneclinic.example", "business", 40, 52800, "2022-05-11", "Largest account. Their IT lead, Wes, prefers email and full detail."],
	["o8", "Redwood Pet Grooming", "redwoodgrooming.example", "team", 5, 2700, "2024-11-30", ""],
	["o9", "Maple Street Tutoring", "maplestreettutoring.example", "starter", 2, 840, "2025-01-15", ""],
	["o10", "Bluebird Massage", "bluebirdmassage.example", "team", 7, 4410, "2024-03-28", ""],
	["o11", "Kiln & Clay Studio", "kilnandclay.example", "starter", 1, 228, "2025-08-19", ""],
	["o12", "Summit Climbing Gym", "summitclimbing.example", "business", 15, 14400, "2023-07-07", "Runs class packs and memberships; heavy on payments."],
	["o13", "Lakeside Family Law", "lakesidefamilylaw.example", "team", 8, 7200, "2023-11-01", "Confidentiality matters: never paste client details into notes."],
	["o14", "Fernwood Florist", "fernwoodflorist.example", "free", 1, 0, "2026-10-02", ""],
	["o15", "Atlas Driving School", "atlasdriving.example", "team", 10, 8100, "2023-05-23", ""],
	["o16", "Wren Photography", "wrenphoto.example", "starter", 1, 456, "2025-06-12", ""],
	["o17", "Ironbark Fitness", "ironbarkfitness.example", "business", 22, 19800, "2023-01-30", ""],
	["o18", "Cedar Hollow Spa", "cedarhollowspa.example", "team", 12, 9360, "2023-09-14", ""],
	["o19", "Orchard Hill Pediatrics", "orchardhillpeds.example", "business", 30, 38400, "2022-11-18", "Strict about reminder wording; parents get the texts."],
	["o20", "Tidepool Swim School", "tidepoolswim.example", "team", 6, 3240, "2024-04-08", ""],
	["o21", "Pinecone Daycare", "pineconedaycare.example", "starter", 4, 1152, "2025-02-26", ""],
	["o22", "Marigold Nail Bar", "marigoldnails.example", "starter", 3, 864, "2025-05-30", ""],
	["o23", "Quarry Road Auto", "quarryroadauto.example", "team", 5, 2850, "2024-07-19", ""],
	["o24", "Hearth Counseling", "hearthcounseling.example", "team", 9, 6480, "2023-12-05", ""],
]

const personRows: ReadonlyArray<readonly [string, string, string, string, string, string]> = [
	// id, name, org, title, time zone, city
	["c1", "Rosa Delgado", "o1", "Office manager", "America/Phoenix", "Tempe"],
	["c2", "Martin Okafor", "o1", "Owner", "America/Phoenix", "Tempe"],
	["c3", "Hannah Becker", "o2", "Front desk", "America/Chicago", "Madison"],
	["c4", "Luis Ferreira", "o3", "Owner", "America/New_York", "Providence"],
	["c5", "Grace Whitfield", "o4", "Practice manager", "America/Denver", "Boulder"],
	["c6", "Samir Haddad", "o4", "Vet tech lead", "America/Denver", "Boulder"],
	["c7", "Nora Lindqvist", "o5", "Director", "America/Los_Angeles", "Portland"],
	["c8", "Tess Morgan", "o6", "Owner", "Europe/London", "Brighton"],
	["c9", "Wes Abernathy", "o7", "IT lead", "America/New_York", "Baltimore"],
	["c10", "Priscilla Nwosu", "o7", "Billing coordinator", "America/New_York", "Baltimore"],
	["c11", "Jae-won Kim", "o7", "Scheduling lead", "America/New_York", "Baltimore"],
	["c12", "Carmen Ruiz", "o8", "Owner", "America/Los_Angeles", "Sacramento"],
	["c13", "Owen Fletcher", "o9", "Tutor and owner", "America/Chicago", "St. Louis"],
	["c14", "Imani Brooks", "o10", "Owner", "America/New_York", "Atlanta"],
	["c15", "Ida Sorensen", "o11", "Potter and owner", "Europe/Copenhagen", "Aarhus"],
	["c16", "Diego Alvarez", "o12", "Operations", "America/Denver", "Salt Lake City"],
	["c17", "Kate Summers", "o12", "Front desk", "America/Denver", "Salt Lake City"],
	["c18", "Ruth Adeyemi", "o13", "Office administrator", "America/Chicago", "Minneapolis"],
	["c19", "Felix Navarro", "o14", "Owner", "America/Los_Angeles", "Eugene"],
	["c20", "Bridget Hall", "o15", "Scheduling", "Australia/Sydney", "Parramatta"],
	["c21", "Mei Tanaka", "o16", "Photographer", "America/Los_Angeles", "Oakland"],
	["c22", "Tom Reilly", "o17", "General manager", "Europe/Dublin", "Dublin"],
	["c23", "Aisha Rahman", "o17", "Membership lead", "Europe/Dublin", "Dublin"],
	["c24", "Elena Popescu", "o18", "Spa manager", "America/Chicago", "Austin"],
	["c25", "Dr. Paul Whitaker", "o19", "Medical director", "America/New_York", "Raleigh"],
	["c26", "Yvonne Castillo", "o19", "Front office lead", "America/New_York", "Raleigh"],
	["c27", "Ben Carver", "o20", "Owner", "America/Los_Angeles", "San Diego"],
	["c28", "Lucy Pham", "o21", "Director", "America/Chicago", "Omaha"],
	["c29", "Zara Ellison", "o22", "Owner", "America/New_York", "Newark"],
	["c30", "Victor Mendes", "o23", "Service advisor", "America/Chicago", "Tulsa"],
	["c31", "Hollis Grant", "o24", "Practice owner", "America/Los_Angeles", "Seattle"],
	["c32", "Amara Osei", "o24", "Intake coordinator", "America/Los_Angeles", "Seattle"],
	["c33", "Jonas Weber", "o2", "Physiotherapist", "America/Chicago", "Madison"],
	["c34", "Sofia Marino", "o18", "Front desk", "America/Chicago", "Austin"],
	["c35", "Kwame Asante", "o15", "Owner", "Australia/Sydney", "Parramatta"],
	["c36", "Lily Chen", "o5", "Office", "America/Los_Angeles", "Portland"],
]

const slugOf = (name: string) => name.toLowerCase().replace(/^dr\.\s+/u, "").split(/\s+/u)[0]!.replace(/[^a-z]/gu, "")

const orgsOf = (): ReadonlyArray<Org> =>
	orgRows.map(([id, name, domain, plan, seats, lifetimeValue, since, notes]) => ({ id, name, domain, plan, seats, lifetimeValue, since, notes }))

const customersOf = (): ReadonlyArray<Customer> =>
	personRows.map(([id, name, org, title, timeZone, city], i) => ({
		id, name, org, title, timeZone, city,
		email: `${slugOf(name)}@${orgRows.find((o) => o[0] === org)![2]}`,
		phone: i % 3 === 0 ? null : `+1 555 01${String(10 + i).padStart(2, "0")}`,
	}))

// --- tickets -----------------------------------------------------------------------------------------

/** One post in a ticket's conversation: who wrote it (`c` is the customer), how long ago, and what. */
type Line = readonly [kind: "c" | "r" | "n", who: string, minutesAgo: number, body: string]

interface TicketRow {
	readonly id: string
	readonly customer: string
	readonly subject: string
	readonly channel: ChannelId
	readonly priority: Priority
	readonly status: Status
	readonly assignee: string | null
	readonly group: string | null
	readonly tags: ReadonlyArray<string>
	readonly lines: ReadonlyArray<Line>
	readonly due?: number
	readonly rating?: readonly ["good" | "bad" | null, string]
	readonly attachments?: ReadonlyArray<{ readonly name: string; readonly size: number; readonly type: string }>
}

const H = 60
const D = 24 * 60

/** The sample's open questions, newest first. */
const ticketRows: ReadonlyArray<TicketRow> = [
	{ id: "4820", customer: "c16", subject: "Online payments fail for every client since this morning", channel: "chat", priority: "urgent", status: "new", assignee: null, group: "technical", tags: ["payments", "outage"], lines: [
		["c", "c16", 59.4, "Hi, since about an hour ago our booking page says **“Payment couldn’t be processed”** for every client. We have a full day of classes and people are paying at the desk instead. Can someone look right away?"],
	] },
	{ id: "4819", customer: "c10", subject: "Charged twice for the December invoice", channel: "email", priority: "high", status: "new", assignee: null, group: "billing", tags: ["billing", "refund"], lines: [
		["c", "c10", 26, "Hello,\n\nOur card was charged **$1,320 twice** this morning for the Business plan. The invoices are FH-20931 and FH-20932. Could you refund the duplicate? Our finance team closes the month on Friday.\n\nThank you,\nPriscilla"],
	], attachments: [{ name: "statement-nov-30.pdf", size: 184_320, type: "application/pdf" }] },
	{ id: "4818", customer: "c1", subject: "Reminder texts go out an hour early", channel: "email", priority: "high", status: "open", assignee: "theo", group: "technical", tags: ["reminders", "time-zones"], lines: [
		["c", "c1", 3 * H, "Hi there,\n\nSince last week our reminder texts arrive an hour early. A patient booked for 2:00 got “See you at 1:00 today”. Three people showed up early yesterday. We haven’t changed anything on our side.\n\nRosa"],
		["n", "theo", 2 * H + 10, "Their business time zone is Mountain, but both locations are in Arizona, which doesn’t change clocks. Checking whether the location’s own zone is used for reminder jobs."],
		["r", "theo", 1 * H + 50, "Hi Rosa,\n\nThanks for the detail, and sorry for the early arrivals. It looks like reminders use your business time zone (Mountain) instead of your locations’ zone (Arizona). I’m confirming that now and will update you by the end of the day.\n\nTheo"],
		["c", "c1", 40, "Thanks Theo. Two more clients came an hour early this morning, so the sooner the better."],
	] },
	{ id: "4817", customer: "c22", subject: "Can we add 6 more staff seats before January?", channel: "email", priority: "normal", status: "new", assignee: null, group: "billing", tags: ["seats", "upgrade"], lines: [
		["c", "c22", 48, "Hi team, we’re hiring six coaches for January. Can we add the seats now and only pay from January 1? And is there a discount past 25 seats?\n\nCheers,\nTom"],
	] },
	{ id: "4816", customer: "c1", subject: "SMS reminder times wrong", channel: "form", priority: "normal", status: "new", assignee: null, group: null, tags: ["reminders"], lines: [
		["c", "c1", 2 * H + 40, "Reminder texts are going out one hour before they should. Location: Mill Avenue. Started around last Monday."],
	] },
	{ id: "4815", customer: "c4", subject: "Locked out after losing my phone", channel: "chat", priority: "high", status: "open", assignee: "dana", group: "support", tags: ["2fa", "account"], lines: [
		["c", "c4", 5 * H + 20, "I dropped my phone in the sink and now I can’t get the two-step code. I’m the only admin. Shop opens at 9 and I can’t see today’s bookings."],
		["r", "dana", 5 * H + 5, "Hi Luis, I can help you get back in. For your security, please reply from the email on the account with the last four digits of the card on file, and I’ll reset two-step verification."],
		["c", "c4", 4 * H + 10, "Sent from my email just now. Card ends 4417."],
	] },
	{ id: "4814", customer: "c25", subject: "Parents get reminders with the wrong clinic address", channel: "email", priority: "high", status: "open", assignee: "lena", group: "technical", tags: ["reminders", "locations"], lines: [
		["c", "c25", 9 * H, "Good morning,\n\nSeveral parents booked at our **Cary** office received reminders listing the **Raleigh** address. One family drove to the wrong office with a sick toddler. This needs to be fixed today.\n\nDr. Whitaker"],
		["r", "lena", 8 * H + 20, "Dr. Whitaker, I’m very sorry about that family’s morning. I’ve found the cause: appointments booked through the shared link take the first location’s address. I’ve corrected the template for your account and I’m checking every reminder due tomorrow."],
		["n", "lena", 8 * H, "Engineering ticket ENG-2291 filed for the shared-link location bug. Workaround applied manually for this account."],
		["c", "c26", 3 * H, "Hi Lena, this is Yvonne from the front office. Tomorrow’s reminders look right now, thank you. Can you confirm it won’t come back when we add the new Apex office next month?"],
	] },
	{ id: "4813", customer: "c9", subject: "Calendar sync stopped for three providers", channel: "email", priority: "normal", status: "open", assignee: "theo", group: "technical", tags: ["calendar-sync", "integrations"], lines: [
		["c", "c9", 22 * H, "Hello,\n\nSince yesterday three of our providers (Dr. Ames, Dr. Kaur, Dr. Liu) no longer see Fernhill bookings in their work calendars. Everyone else is fine. We rotated our calendar service password on Sunday, if that matters.\n\nWes Abernathy\nIT lead, Harbor Lane Clinic"],
		["r", "theo", 20 * H, "Hi Wes,\n\nThe password change explains it: the three connections were made with the old credentials. Each provider needs to reconnect under **Settings → Integrations → Calendar**. It takes a minute and keeps their existing events.\n\nTheo"],
		["c", "c9", 7 * H + 30, "Dr. Ames and Dr. Kaur reconnected and they’re fine. Dr. Liu gets “Access denied” when reconnecting. Screenshot attached."],
	], attachments: [{ name: "reconnect-access-denied.png", size: 412_880, type: "image/png" }] },
	{ id: "4812", customer: "c12", subject: "How do I offer a 10% discount for first-time clients?", channel: "chat", priority: "low", status: "pending", assignee: "marcus", group: "support", tags: ["how-to", "discounts"], lines: [
		["c", "c12", 26 * H, "Hi! Is there a way to give new clients 10% off their first groom automatically?"],
		["r", "marcus", 25 * H + 40, "Hi Carmen! Yes: create a promo code under **Payments → Discounts**, set it to 10%, and tick “First booking only”. Want me to walk you through it, or does that do it?"],
	] },
	{ id: "4811", customer: "c18", subject: "Need a data processing agreement signed", channel: "email", priority: "normal", status: "hold", assignee: "ana", group: "billing", tags: ["legal", "privacy"], lines: [
		["c", "c18", 3 * D, "Hello, our firm needs a signed data processing agreement before our annual compliance review on December 15. Could you send yours for signature?\n\nRuth Adeyemi"],
		["r", "ana", 3 * D - 60, "Hi Ruth, of course. I’ve asked our legal team for a countersigned copy and will send it as soon as I have it. I’ll make sure you have it well before the 15th."],
		["n", "ana", 3 * D - 70, "Waiting on legal (Maren). Due date set for Dec 10 to leave a buffer."],
	], due: -10 * D },
	{ id: "4810", customer: "c17", subject: "Class pack credits disappeared from a member’s account", channel: "chat", priority: "high", status: "open", assignee: null, group: "support", tags: ["memberships", "bug"], lines: [
		["c", "c17", 6 * H, "One of our members bought a 10-class pack on Saturday and today it shows 0 credits left. She has only been to one class. She’s at the front desk right now, pretty upset."],
		["r", "dana", 5 * H + 50, "Hi Kate, I’m sorry, let’s sort this out. Could you send me the member’s email? Meanwhile you can check her in manually and I’ll restore the credits once I see what happened."],
		["c", "c17", 5 * H + 30, "It’s j.oyelaran@mailbox.example. I checked her in manually, thanks."],
	] },
	{ id: "4809", customer: "c3", subject: "Export all appointments for our accountant", channel: "email", priority: "low", status: "solved", assignee: "marcus", group: "support", tags: ["export", "how-to"], lines: [
		["c", "c3", 2 * D, "Hi, our accountant needs a list of every appointment this year with the price. Can I export that?"],
		["r", "marcus", 2 * D - 45, "Hi Hannah, yes. Go to **Reports → Bookings**, set the date range to this year, and click **Export CSV**. It includes the service, the provider and the price paid. Here’s the guide: [Export bookings and clients](https://help.fernhill.example/articles/a8-export-bookings-and-clients)."],
		["c", "c3", 2 * D - 120, "Perfect, got it. Thanks Marcus!"],
	], rating: ["good", "Quick and clear."] },
	{ id: "4808", customer: "c24", subject: "Gift card balance not applying at checkout", channel: "form", priority: "normal", status: "open", assignee: "priya", group: "billing", tags: ["gift-cards", "payments"], lines: [
		["c", "c24", 28 * H, "A client tried to use a $150 gift card for a $120 facial. Checkout says the card has no balance, but our dashboard shows $150 left. Card code GC-7741."],
		["r", "priya", 27 * H, "Hi Elena, thanks for the code. The card was issued at your Lamar location and checkout is looking at South Congress. I can make it usable at both. Shall I?"],
		["c", "c34", 4 * H, "Hi, Sofia here from the front desk. Yes please, both locations. The client is coming back Thursday."],
	] },
	{ id: "4807", customer: "c14", subject: "Cancel our subscription at the end of the month", channel: "email", priority: "normal", status: "pending", assignee: "priya", group: "billing", tags: ["cancellation", "retention"], lines: [
		["c", "c14", 2 * D + 3 * H, "Hello, we’re closing our second location and want to cancel at the end of this billing period. How do I make sure we aren’t charged again?"],
		["r", "priya", 2 * D + 2 * H, "Hi Imani, I’m sorry to hear about the location. You don’t have to cancel the whole account: I can drop you to the Starter plan for your remaining studio, which keeps your client history and costs $39 a month. Would that help, or would you still like to cancel?"],
	] },
	{ id: "4806", customer: "c31", subject: "Intake forms show the wrong practitioner name", channel: "email", priority: "normal", status: "open", assignee: "dana", group: "support", tags: ["forms", "bug"], lines: [
		["c", "c31", 10 * H, "Our new intake form shows “Dr. Sample Provider” at the top instead of the counselor the client booked with. It started after we duplicated the form last week."],
	] },
	{ id: "4805", customer: "c7", subject: "Recurring lessons skip a week after the holidays", channel: "email", priority: "normal", status: "pending", assignee: "lena", group: "technical", tags: ["recurring", "calendar"], lines: [
		["c", "c7", 4 * D, "When I set weekly piano lessons to resume January 6, the series skips January 13 for some students. Is that a holiday setting?"],
		["r", "lena", 4 * D - 3 * H, "Hi Nora, yes: January 13 is set as a closure day under **Settings → Hours → Closures**, so weekly series skip it. If you remove the closure, the lessons fill in. Can you check whether that closure is meant to be there?"],
	] },
	{ id: "4804", customer: "c20", subject: "Instructors can see each other’s earnings", channel: "email", priority: "high", status: "open", assignee: "ana", group: "support", tags: ["permissions", "privacy"], lines: [
		["c", "c20", 13 * H, "Hi, our instructors can open the payouts report and see what everyone earned. That’s not okay for us. How do I restrict it?"],
		["r", "ana", 12 * H, "Hi Bridget, you can limit that today: under **Settings → Staff → Roles**, untick “View payouts” for the Instructor role. They’ll still see their own earnings on their profile. I’ve also asked our product team why it was on by default for your account."],
		["c", "c35", 2 * H, "Kwame here, owner. I unticked it but one instructor can still see the report. Could it be cached on her phone?"],
	] },
	{ id: "4803", customer: "c29", subject: "Card reader won’t pair with the new tablet", channel: "chat", priority: "normal", status: "new", assignee: null, group: "support", tags: ["card-reader", "hardware"], lines: [
		["c", "c29", 7 * H + 30, "New tablet, latest app version. The card reader shows a blinking blue light and never appears in the app. Tried restarting both."],
	] },
	{ id: "4802", customer: "c13", subject: "Can students book two sessions back to back?", channel: "form", priority: "low", status: "solved", assignee: "marcus", group: "support", tags: ["how-to", "booking-rules"], lines: [
		["c", "c13", 3 * D, "Some students want a double session. Right now the booking page only lets them pick one hour."],
		["r", "marcus", 3 * D - 2 * H, "Hi Owen, turn on **Allow multiple slots** for the service under **Services → Tutoring → Booking rules**. Students can then pick two consecutive hours in one go."],
	], rating: ["good", ""] },
	{ id: "4801", customer: "c5", subject: "Payout for November 26 hasn’t arrived", channel: "email", priority: "high", status: "open", assignee: "priya", group: "billing", tags: ["payouts"], lines: [
		["c", "c5", 30 * H, "Hello, the payout scheduled for November 26 ($8,412.50) isn’t in our bank account yet. Every other payout arrives in two days."],
		["r", "priya", 28 * H, "Hi Grace, I see the payout left us on the 26th. The bank returned it because the account number changed on the 25th. Could you confirm the new account ends in 0381? Once you do, I’ll resend it."],
		["c", "c5", 3 * H + 15, "Yes, 0381 is our new account. We switched banks. Please resend."],
	] },
	{ id: "4800", customer: "c32", subject: "Clients can’t reschedule from the reminder link", channel: "email", priority: "normal", status: "open", assignee: null, group: "support", tags: ["reminders", "rescheduling"], lines: [
		["c", "c32", 8 * H + 30, "Clients click “Reschedule” in their reminder and get a page that says the link expired. It happens even for reminders sent this morning."],
	] },
	{ id: "4799", customer: "c19", subject: "What’s included in the Starter plan?", channel: "chat", priority: "low", status: "solved", assignee: "dana", group: "support", tags: ["pricing", "sales"], lines: [
		["c", "c19", 4 * D, "Hi, I’m on the free plan. What would I get on Starter? Mostly I want text reminders."],
		["r", "dana", 4 * D - 20, "Hi Felix! Starter adds text reminders (500 a month), online payments and a second staff login, for $19 a month. You can try it free for 14 days from **Settings → Plan**."],
		["c", "c19", 4 * D - 30, "Great, trying it now."],
	], rating: ["good", "Dana was lovely."] },
	{ id: "4798", customer: "c23", subject: "Member import stopped at row 412", channel: "email", priority: "normal", status: "hold", assignee: "theo", group: "technical", tags: ["import", "escalated"], lines: [
		["c", "c23", 5 * D, "We’re importing 1,900 members from our old system. The import stops at row 412 with “Something went wrong” and no detail."],
		["r", "theo", 5 * D - 3 * H, "Hi Aisha, thanks for the file. Row 412 has a birth date in a format the importer doesn’t read (31.02.1990, which isn’t a real date). I’ve asked engineering to show the row and the reason instead of a generic error. In the meantime, fixing that row lets the rest import."],
		["n", "theo", 5 * D - 3 * H - 5, "Escalated: ENG-2264, import errors need row-level messages."],
	] },
	{ id: "4797", customer: "c27", subject: "Swim levels: can parents pick only their child’s level?", channel: "form", priority: "low", status: "pending", assignee: "marcus", group: "support", tags: ["how-to", "booking-rules"], lines: [
		["c", "c27", 3 * D + 4 * H, "Parents keep booking classes above their kid’s level. Can I restrict which classes each child can see?"],
		["r", "marcus", 3 * D + 2 * H, "Hi Ben, yes: add a **Level** field to the client profile, then set each class to require that level. Parents only see classes their child qualifies for. Want me to set up the first one with you on a call?"],
	] },
	{ id: "4796", customer: "c28", subject: "Invoice shows the wrong tax rate", channel: "email", priority: "normal", status: "solved", assignee: "priya", group: "billing", tags: ["invoices", "tax"], lines: [
		["c", "c28", 6 * D, "Our invoices show 8.5% tax but Nebraska childcare is exempt. Parents are asking questions."],
		["r", "priya", 6 * D - 4 * H, "Hi Lucy, I’ve marked your childcare services as tax-exempt and reissued the four invoices sent this month. Parents will get the corrected copies by email."],
		["c", "c28", 5 * D, "Thank you, all four came through correctly."],
	], rating: ["good", "Fixed in a morning."] },
	{ id: "4795", customer: "c30", subject: "Text reminders not sending at all", channel: "chat", priority: "high", status: "solved", assignee: "lena", group: "technical", tags: ["reminders", "sms"], lines: [
		["c", "c30", 7 * D, "None of our customers got reminder texts today. We have 22 cars booked tomorrow."],
		["r", "lena", 7 * D - 15, "Hi Victor, your account hit the 500 text limit for November, so texts paused on the 20th. I’ve added 200 texts to get you through the month at no charge. Reminders for tomorrow are going out now."],
		["c", "c30", 7 * D - 40, "Okay. Would have been nice to get a warning before it ran out."],
	], rating: ["bad", "No warning before the limit. Fix was fast though."] },
	{ id: "4794", customer: "c33", subject: "Treatment notes template disappeared", channel: "email", priority: "normal", status: "solved", assignee: "dana", group: "support", tags: ["notes", "templates"], lines: [
		["c", "c33", 8 * D, "My SOAP notes template is gone from the dropdown. I didn’t delete it."],
		["r", "dana", 8 * D - 2 * H, "Hi Jonas, the template was archived when a colleague tidied the shared templates. I’ve restored it, and it’s back in your dropdown."],
	], rating: [null, ""] },
	{ id: "4793", customer: "c11", subject: "Waitlist doesn’t notify when a slot opens", channel: "email", priority: "normal", status: "open", assignee: "lena", group: "technical", tags: ["waitlist", "bug"], lines: [
		["c", "c11", 2 * D, "Patients on the waitlist aren’t told when a slot opens. We found three cancellations yesterday that nobody on the list heard about."],
		["r", "lena", 2 * D - 5 * H, "Hi Jae-won, thanks for the examples. I can reproduce it when a slot opens through a staff edit rather than a patient cancellation. Engineering is on it; I’ll update you by Wednesday."],
		["n", "lena", 2 * D - 5 * H - 10, "ENG-2287. Workaround: staff can use “Offer to waitlist” on the open slot."],
	], due: -2 * D },
	{ id: "4792", customer: "c8", subject: "Refund a class to a client’s card", channel: "chat", priority: "low", status: "solved", assignee: "marcus", group: "billing", tags: ["refund", "how-to"], lines: [
		["c", "c8", 9 * D, "How do I refund one class to a client’s card? I can only find credit to account."],
		["r", "marcus", 9 * D - 10, "Hi Tess, open the payment under **Payments → History**, choose **Refund**, and pick “Original card”. It lands in 5 to 10 business days."],
		["c", "c8", 9 * D - 25, "Found it, thank you!"],
	], rating: ["good", ""] },
	{ id: "4791", customer: "c21", subject: "Booking page shows in Danish for some clients", channel: "form", priority: "low", status: "new", assignee: null, group: null, tags: ["booking-page", "language"], lines: [
		["c", "c21", 11 * H, "A couple of my clients say my booking page is in Danish. I’m in Oakland and everything is set to English."],
	] },
	{ id: "4790", customer: "c2", subject: "Merge duplicate patient profiles", channel: "email", priority: "low", status: "pending", assignee: "dana", group: "support", tags: ["clients", "duplicates"], lines: [
		["c", "c2", 4 * D, "We have about 30 patients with two profiles each from the old import. Can you merge them?"],
		["r", "dana", 4 * D - 3 * H, "Hi Martin, you can merge them yourselves under **Clients → Duplicates**, which lists likely pairs. If you’d rather we do it, send me the list and I’ll take care of it this week."],
	] },
	{ id: "4789", customer: "c15", subject: "Kan jeg få fakturaer på dansk?", channel: "email", priority: "low", status: "solved", assignee: "ana", group: "billing", tags: ["invoices", "language"], lines: [
		["c", "c15", 10 * D, "Hej! Is it possible to send my invoices in Danish? My students are local."],
		["r", "ana", 10 * D - 6 * H, "Hej Ida! Yes: under **Settings → Invoices**, set the language to Dansk. New invoices go out in Danish; you can resend older ones from the invoice list."],
	], rating: ["good", "Tak!"] },
	{ id: "4788", customer: "c6", subject: "Need to change the clinic’s legal name on invoices", channel: "email", priority: "normal", status: "solved", assignee: "priya", group: "billing", tags: ["invoices"], lines: [
		["c", "c6", 11 * D, "We incorporated, and the legal name on invoices needs to be Northfield Veterinary Services LLC."],
		["r", "priya", 11 * D - 3 * H, "Hi Samir, done. New invoices carry the new name. Older ones keep the name they were issued under, which is what your accountant will want."],
	], rating: ["good", ""] },
	{ id: "4787", customer: "c26", subject: "Add a second phone number to reminders", channel: "chat", priority: "low", status: "solved", assignee: "dana", group: "support", tags: ["reminders", "how-to"], lines: [
		["c", "c26", 12 * D, "Some parents want reminders sent to both parents. Can a client have two phone numbers?"],
		["r", "dana", 12 * D - 15, "Hi Yvonne, yes: add a **Guardian** to the client profile with their own phone. Reminders go to both."],
	], rating: ["good", "Exactly what we needed."] },
	{ id: "4786", customer: "c34", subject: "Staff app logs out every hour", channel: "chat", priority: "normal", status: "pending", assignee: "theo", group: "technical", tags: ["mobile-app", "login"], lines: [
		["c", "c34", 26 * H, "The staff app on our front desk tablet logs us out every hour. Very annoying in the middle of check-ins."],
		["r", "theo", 25 * H, "Hi Sofia, your security settings sign staff out after an hour of inactivity. An admin can raise it under **Settings → Security → Session length**. Could you ask Elena to set it to 8 hours and tell me if it helps?"],
	] },
	{ id: "4785", customer: "c9", subject: "Request for our account’s audit log", channel: "email", priority: "low", status: "solved", assignee: "ana", group: "support", tags: ["security", "audit"], lines: [
		["c", "c9", 14 * D, "For our annual security review, can we get a log of admin logins and permission changes for the past year?"],
		["r", "ana", 14 * D - D, "Hi Wes, the audit log is attached as a CSV: admin sign-ins, role changes and exports since December 1 last year. You can also pull it anytime under **Settings → Security → Audit log**."],
	], rating: ["good", "Thorough as always."] },
	{ id: "4784", customer: "c35", subject: "Lesson packages: refund unused lessons", channel: "email", priority: "normal", status: "solved", assignee: "priya", group: "billing", tags: ["refund", "packages"], lines: [
		["c", "c35", 15 * D, "A student moved interstate with 4 lessons left on a 10-pack. How do I refund just the unused ones?"],
		["r", "priya", 15 * D - 4 * H, "Hi Kwame, on the student’s package choose **Refund remaining**. It works out the value of the unused lessons and refunds that to their card."],
	], rating: ["good", ""] },
	{ id: "4783", customer: "c3", subject: "Clinic closed on Dec 24–26, block online booking", channel: "form", priority: "low", status: "solved", assignee: "marcus", group: "support", tags: ["closures", "how-to"], lines: [
		["c", "c3", 16 * D, "We’re closed December 24 to 26. How do I stop online bookings for those days?"],
		["r", "marcus", 16 * D - 5 * H, "Hi Hannah, add a closure under **Settings → Hours → Closures** for those dates. Online booking hides them, and existing bookings get flagged so you can move them."],
	], rating: [null, ""] },
	{ id: "4782", customer: "c16", subject: "Webhook deliveries failing with 401", channel: "email", priority: "normal", status: "solved", assignee: "theo", group: "technical", tags: ["webhooks", "integrations"], lines: [
		["c", "c16", 17 * D, "Our membership sync stopped. The webhook log shows 401 for every delivery since Tuesday."],
		["r", "theo", 17 * D - 2 * H, "Hi Diego, the endpoint started requiring a new signing secret on Tuesday. Rotate it under **Settings → Developers → Webhooks** and paste the new secret into your sync service. Failed deliveries retry for 3 days, so nothing is lost."],
		["c", "c16", 17 * D - 4 * H, "Rotated and everything caught up. Thanks."],
	], rating: ["good", "Spot on."] },
	{ id: "4781", customer: "c12", subject: "Too many no-shows: can we require a deposit?", channel: "chat", priority: "normal", status: "solved", assignee: "dana", group: "support", tags: ["deposits", "how-to"], lines: [
		["c", "c12", 18 * D, "We lose a lot to no-shows on big dog grooms. Can I take a deposit at booking?"],
		["r", "dana", 18 * D - 30, "Hi Carmen, yes: under **Services → Edit → Payment**, set a deposit (a fixed amount or a percentage). It’s taken at booking and counts toward the final price."],
	], rating: ["good", ""] },
]

/** More of the queue: quick questions and fixes, written shorter. */
const briefRows: ReadonlyArray<readonly [id: string, customer: string, subject: string, channel: ChannelId, priority: Priority, status: Status, assignee: string | null, group: string | null, tags: string, minutesAgo: number, body: string, reply?: string, rating?: "good" | "bad"]> = [
	["4780", "c17", "Front desk can’t issue refunds", "chat", "normal", "new", null, "billing", "refund permissions", 4 * H + 15, "Our front desk staff get “Not allowed” when refunding a day pass. Owners can. Is that a setting?"],
	["4779", "c24", "Spa packages show the old prices", "email", "normal", "new", null, "support", "pricing booking-page", 7 * H + 50, "We raised prices on the 1st but the packages on our booking page still show last year’s prices."],
	["4778", "c4", "Receipt emails go to spam", "email", "low", "new", null, null, "email-delivery", 16 * H, "A few clients say their receipts land in spam. Is there anything we can do on our end?"],
	["4777", "c10", "Need W-9 for vendor setup", "email", "low", "new", null, "billing", "billing documents", 5 * H + 30, "Our accounts payable team needs Fernhill’s W-9 to keep paying invoices. Could you send it?"],
	["4776", "c29", "Can I charge a late cancellation fee?", "chat", "low", "new", null, "support", "how-to cancellations", 3 * H + 10, "Clients cancel 10 minutes before. Can I charge them automatically if they cancel late?"],
	["4775", "c20", "Booking page loads slowly on phones", "form", "normal", "new", null, "technical", "performance booking-page", 6 * H + 20, "Students tell us the booking page takes 10+ seconds to load on their phones. Desktop is fine."],
	["4774", "c22", "Members charged on the wrong day", "email", "high", "new", null, "billing", "billing memberships", 4 * H + 50, "About 40 members were charged on the 29th instead of the 1st. Several are annoyed. What happened?"],
	["4773", "c31", "Telehealth link missing from confirmations", "email", "high", "open", "lena", "technical", "video integrations", 7 * H + 5, "Since this morning, confirmation emails for video sessions have no link. Clients can’t join.", "Hi Hollis, I can see the link is missing for sessions booked after 6am. I’ve sent the links manually for today’s sessions and I’m tracking the cause now."],
	["4772", "c5", "Two locations sharing one calendar", "email", "normal", "open", "dana", "support", "locations calendar", 2 * D + 2 * H, "We opened a second clinic. Can both share one calendar view for the managers?", "Hi Grace, yes. Managers can switch to the **All locations** view from the calendar’s location menu. Do you want staff to see both, or only managers?"],
	["4771", "c14", "Change the card on file", "chat", "low", "solved", "priya", "billing", "billing how-to", 19 * D, "How do I update the card you charge each month?", "Hi Imani, under **Settings → Plan → Payment method**, choose **Replace card**. The next charge uses the new one.", "good"],
	["4770", "c33", "Patient can’t see the intake form link", "email", "normal", "pending", "marcus", "support", "forms", 3 * D, "A patient says there’s no form link in her confirmation.", "Hi Jonas, the form is only attached to the Initial assessment service. Could you check which service she booked?"],
	["4769", "c7", "Teacher time off isn’t blocking bookings", "form", "normal", "open", "theo", "technical", "calendar availability", 30 * H, "I added time off for one teacher next week, but students can still book her.", "Hi Nora, the time off was added in the teacher’s personal calendar, which isn’t synced for availability. I’ve turned that on; bookings should respect it now. Can you check?"],
	["4768", "c18", "Two-step codes don’t arrive by text", "email", "normal", "open", "dana", "support", "2fa", 12 * H, "Our new paralegal never gets the sign-in code by text. Email codes work."],
	["4767", "c26", "Pediatric forms need a guardian signature", "email", "normal", "hold", "lena", "technical", "forms feature-request", 9 * D, "We need a guardian signature on forms for patients under 18. Is that possible?", "Hi Yvonne, not yet, but it’s on our roadmap for early next year. I’ve added your clinic to the request so you hear first."],
	["4766", "c13", "Recurring payments for weekly tutoring", "chat", "low", "solved", "marcus", "billing", "payments how-to", 20 * D, "Can parents be charged weekly instead of per session?", "Hi Owen, yes: create a **Weekly plan** under Payments → Plans and assign it to the student. It charges every Monday.", "good"],
	["4765", "c30", "Customer reviews request goes out too soon", "form", "low", "solved", "dana", "support", "reviews", 21 * D, "Review requests go out before the car is even picked up.", "Hi Victor, set the review request to send **24 hours after checkout** under Marketing → Reviews.", "good"],
	["4764", "c1", "Hygienist schedule shows the wrong breaks", "email", "normal", "solved", "dana", "support", "availability", 22 * D, "Our hygienists’ lunch breaks moved by an hour on the schedule.", "Hi Rosa, the breaks were set in the old time zone. I’ve corrected them for all three hygienists.", "bad"],
	["4763", "c25", "Export immunization records", "email", "normal", "solved", "theo", "technical", "export", 23 * D, "Can we export immunization records for the state registry?", "Hi Dr. Whitaker, the custom fields export includes them: Reports → Clients → Export with custom fields. Let me know if the registry needs a specific format.", "good"],
	["4762", "c21", "Session photos upload fails over 20 MB", "form", "low", "solved", "theo", "technical", "uploads", 24 * D, "Uploading a gallery for a client fails for any photo over 20 MB.", "Hi Mei, galleries take files up to 20 MB each. Exporting at 90% quality usually keeps them under; I’ve asked about raising the limit.", "good"],
	["4761", "c28", "Parent portal password reset email missing", "email", "normal", "solved", "dana", "support", "login email-delivery", 25 * D, "A parent never receives the reset email.", "Hi Lucy, their email bounced once and got suppressed. I’ve cleared it, and the reset email has gone out.", "good"],
	["4760", "c32", "Sliding scale fees for clients", "email", "low", "solved", "ana", "billing", "pricing how-to", 26 * D, "We offer sliding scale fees. Can a client have a custom price for a service?", "Hi Amara, yes: on the client profile, add a **Price override** for the service. It applies to future bookings.", "good"],
	["4759", "c19", "Upgrade didn’t unlock text reminders", "chat", "normal", "solved", "dana", "billing", "upgrade reminders", 27 * D, "I upgraded to Starter but reminders are still greyed out.", "Hi Felix, the upgrade was waiting on card verification. It’s done now and reminders are on.", "good"],
	["4758", "c11", "Cancel a provider’s day of appointments", "chat", "high", "solved", "marcus", "support", "cancellations how-to", 28 * D, "Dr. Liu is sick. How do I cancel and notify all her patients today?", "Hi Jae-won, open her day in the calendar, choose **Cancel day**, and tick “Notify clients”. They get a cancellation with a link to rebook.", "good"],
	["4757", "c23", "Duplicate members after import", "email", "normal", "solved", "theo", "technical", "import duplicates", 29 * D, "The import created duplicates for members with two emails.", "Hi Aisha, I’ve merged the 37 duplicate pairs. Future imports match on phone too.", "good"],
	["4756", "c6", "Vaccination reminders for pets", "email", "low", "solved", "dana", "support", "reminders how-to", 30 * D, "Can owners get a reminder when their pet’s vaccine is due?", "Hi Samir, yes: set a **Recall** on the pet’s profile. Owners get a reminder 2 weeks before.", "good"],
	["4755", "c2", "Annual plan invoice for our records", "email", "low", "solved", "priya", "billing", "invoices", 31 * D, "Could you send last year’s annual invoice? Our copy is missing.", "Hi Martin, it’s attached, and all invoices are under Settings → Plan → Invoices.", "good"],
	["4754", "c27", "Class capacity change didn’t save", "form", "normal", "solved", "lena", "technical", "classes bug", 32 * D, "I changed capacity from 6 to 8 but it reverts to 6.", "Hi Ben, the series had an override on each class. I’ve cleared them so the new capacity sticks.", "bad"],
	["4753", "c15", "VAT number on invoices", "email", "low", "solved", "priya", "billing", "invoices tax", 33 * D, "I need my VAT number on invoices.", "Hi Ida, add it under Settings → Invoices → Tax ID. It shows on every new invoice.", "good"],
	["4752", "c36", "Teacher can’t see her schedule on the app", "chat", "normal", "solved", "marcus", "support", "mobile-app", 34 * D, "One teacher’s app shows no lessons.", "Hi Lily, her staff profile wasn’t linked to her login. Linked now; she’ll see her lessons after a refresh.", "good"],
	["4751", "c9", "SSO setup for the clinic", "email", "normal", "hold", "theo", "technical", "sso security", 6 * D, "We’d like staff to sign in with our identity provider. What do you need from us?", "Hi Wes, single sign-on is in early access on the Business plan. I’ve asked to add Harbor Lane; I’ll send the setup steps once it’s enabled."],
	["4750", "c4", "Tips not showing on payouts", "email", "normal", "pending", "priya", "billing", "payouts tips", 2 * D + 5 * H, "Tips from card payments aren’t on the payout report.", "Hi Luis, tips are paid out with the payment but listed separately under **Payouts → Tips**. Do the totals match what you expected?"],
	["4749", "c12", "Add a second groomer to the booking page", "chat", "low", "pending", "dana", "support", "staff how-to", 30 * H, "I hired a second groomer. How do clients book her?", "Hi Carmen, add her under Staff, then tick the services she does. She’ll appear on the booking page. Want me to check once she’s in?"],
	["4748", "c24", "Bulk message clients about holiday hours", "email", "low", "pending", "marcus", "support", "messaging how-to", 3 * D + 6 * H, "Can I email all my clients about our holiday hours?", "Hi Elena, use **Marketing → Campaigns → New email**, pick “All clients”, and schedule it. Want a template to start from?"],
	["4747", "c35", "Lesson credit for a cancelled session", "chat", "normal", "open", "priya", "billing", "credits", 15 * H, "We cancelled a lesson because the car broke down. How do I give the student a credit?"],
	["4746", "c30", "Duplicate charge on a customer’s card", "email", "high", "open", "priya", "billing", "billing refund", 20 * H, "A customer says she was charged twice for her oil change on Friday. $89.99 both times.", "Hi Victor, I see both charges. The second one is a duplicate from a double tap on the reader; I’m refunding it now."],
	["4745", "c8", "Yoga studio wants to pause memberships", "email", "low", "pending", "marcus", "billing", "memberships how-to", 4 * D, "Members going travelling want to pause for a month. Can they?", "Hi Tess, yes: on the membership, choose **Pause** and set the dates. Billing skips the paused months."],
	["4744", "c16", "Check-in kiosk freezes on step 2", "chat", "normal", "new", null, "technical", "kiosk bug", 9 * H + 10, "Our check-in kiosk freezes on the waiver step for about half the members."],
	["4743", "c3", "Patients get two confirmation emails", "email", "low", "new", null, "support", "email-delivery confirmations", 13 * H, "Every patient gets the confirmation twice. Only started this week."],
	["4742", "c36", "Old students still on the reminder list", "form", "low", "open", "marcus", "support", "reminders clients", 34 * H, "Students who left months ago still get reminders.", "Hi Lily, those students still have future lessons in a series. Archiving them ends their series and stops reminders. Want me to archive the list you send?"],
	["4741", "c31", "Superbill format for insurance", "email", "normal", "hold", "ana", "billing", "invoices insurance", 8 * D, "Clients need superbills with diagnosis codes for their insurance.", "Hi Hollis, superbills with codes are on the Team plan’s roadmap for January. I’ll tell you the day they ship."],
]

const customerActor = (customers: ReadonlyArray<Customer>, id: string): Actor => ({ id, name: customers.find((c) => c.id === id)?.name ?? "Customer", kind: "person" })
const agentActor = (id: string): Actor => ({ id, name: team.find((t) => t.id === id)?.name ?? id, kind: "person" })

/** Turns the rows into stored tickets, their posts and their history. */
const build = (shift: Shift, customers: ReadonlyArray<Customer>, rows: ReadonlyArray<TicketRow>) => {
	const tickets: Array<StoredTicket> = []
	const posts: Array<Post> = []
	const events: Array<DeskState["events"][number]> = []
	for (const row of rows) {
		const lines = [...row.lines].sort((a, b) => b[2] - a[2])
		const created = at(shift, lines[0]![2])
		// the files came with the customer's newest message
		const withFiles = lines.findLastIndex((l) => l[0] === "c")
		lines.forEach(([kind, who, ago, body], index) => {
			posts.push({
				id: `${row.id}-${index + 1}`,
				ticket: row.id,
				kind: kind === "c" ? "customer" : kind === "r" ? "reply" : "note",
				actor: kind === "c" ? customerActor(customers, who) : agentActor(who),
				body,
				at: at(shift, ago),
				attachments: index === withFiles ? (row.attachments ?? []).map((file, n) => ({ id: `${row.id}-file-${n}`, ...file })) : [],
				via: kind === "c" ? (index === 0 ? row.channel : "email") : null,
				mergedFrom: null,
			})
		})
		const publicLines = lines.filter((l) => l[0] !== "n")
		const firstReply = publicLines.find((l) => l[0] === "r")
		const last = publicLines.at(-1)!
		// a customer message after the team's last reply waits for an answer
		const awaiting = firstReply !== undefined && last[0] === "c" ? at(shift, last[2]) : null
		const solvedAt = row.status === "solved" ? at(shift, Math.max(0, lines.at(-1)![2] - 20)) : null
		const satisfaction: Satisfaction | null = row.status !== "solved" || row.rating === undefined ? null
			: { rating: row.rating[0], comment: row.rating[1], at: at(shift, Math.max(0, lines.at(-1)![2] - 120)) }
		tickets.push({
			id: row.id, subject: row.subject, status: row.status, priority: row.priority, channel: row.channel, requester: row.customer,
			assignee: row.assignee, group: row.group, tags: row.tags, createdAt: created,
			due: row.due === undefined ? null : at(shift, row.due).slice(0, 10),
			firstReplyAt: firstReply === undefined ? null : at(shift, firstReply[2]),
			solvedAt, awaitingSince: awaiting, satisfaction, mergedInto: null,
		})
		const system: Actor = { id: "system", name: "Fernhill", kind: "system" }
		events.push({ ticket: row.id, id: `${row.id}-e1`, actor: system, action: "received the ticket", via: row.channel === "form" ? "the web form" : row.channel, at: created })
		if (row.assignee !== null) {
			events.push({ ticket: row.id, id: `${row.id}-e2`, actor: agentActor(row.assignee), action: "took the ticket", at: at(shift, Math.max(0, lines[0]![2] - 4)) })
		}
		if (row.status === "solved" && solvedAt !== null && row.assignee !== null) {
			events.push({ ticket: row.id, id: `${row.id}-e3`, actor: agentActor(row.assignee), action: "changed the status", from: { label: "Open" }, to: { label: "Solved" }, at: solvedAt })
		} else if (row.status === "pending" || row.status === "hold") {
			const by = row.assignee ?? "ana"
			events.push({ ticket: row.id, id: `${row.id}-e3`, actor: agentActor(by), action: "changed the status", from: { label: "Open" }, to: { label: row.status === "pending" ? "Pending" : "On hold" },
				at: at(shift, Math.max(0, (publicLines.findLast((l) => l[0] === "r") ?? lines[0]!)[2] - 1)) })
		}
	}
	return { tickets, posts, events }
}

const briefTickets = (): ReadonlyArray<TicketRow> => briefRows.map(([id, customer, subject, channel, priority, status, assignee, group, tags, minutesAgo, body, reply, rating]) => ({
	id, customer, subject, channel, priority, status, assignee, group, tags: tags.split(" "),
	lines: [
		["c", customer, minutesAgo, body],
		...(reply === undefined || assignee === null ? [] : [["r", assignee, Math.max(1, minutesAgo - Math.min(240, Math.round(minutesAgo * 0.3))), reply] as const]),
	],
	...(rating === undefined ? {} : { rating: [rating, rating === "good" ? "" : "Took a few tries."] as const }),
}))

// --- the knowledge base ------------------------------------------------------------------------------

const articleRows: ReadonlyArray<readonly [string, string, (typeof sections)[number], Article["status"], number, number, number | null, string]> = [
	["a1", "Refunds and duplicate charges", "Billing and plans", "published", 2 * D, 4820, 0.91, "If a card was charged twice for the same invoice, the second charge is refunded in full.\n\n1. Find the payment under **Payments → History**.\n2. Choose **Refund** and pick **Original card**.\n3. The refund reaches the card in 5 to 10 business days.\n\nFor your Fernhill subscription, write to us with both invoice numbers and we refund the duplicate the same day."],
	["a2", "Change your plan or add seats", "Billing and plans", "published", 9 * D, 3110, 0.87, "Add seats under **Settings → Plan → Seats**. You pay for the rest of the billing period, prorated by the day.\n\nTo start paying for new seats on a later date, add them on that date, or ask us to schedule the change.\n\nAccounts with more than 25 seats can ask about volume pricing."],
	["a3", "Why reminders arrive at the wrong time", "Bookings and calendar", "published", 5 * H, 2675, 0.78, "Reminders use the time zone of the **location** the appointment is at. If a location has no zone of its own, the business time zone applies.\n\nCheck each location under **Settings → Locations → Time zone**. Places that don’t change clocks (Arizona, Hawaii, Queensland) need their own zone set."],
	["a4", "Connect your work calendar", "Integrations", "published", 20 * D, 5408, 0.83, "Each staff member connects their own calendar under **Settings → Integrations → Calendar**.\n\nIf your organization changes its calendar password or policies, connections made before the change stop syncing. Reconnecting keeps existing events. “Access denied” on reconnect usually means an admin has to allow Fernhill for that user."],
	["a5", "When payouts reach your bank", "Payments and payouts", "published", 12 * D, 6120, 0.74, "Payouts leave Fernhill two business days after a payment and usually arrive the next business day.\n\nIf your bank details changed, a payout already on its way is returned to us and resent once you confirm the new account."],
	["a6", "Fix “Payment couldn’t be processed”", "Payments and payouts", "published", 30 * D, 1890, 0.69, "Clients see this message when card payments are switched off or your payout account needs attention.\n\n1. Check **Payments → Settings** for a banner asking for information.\n2. Make sure card payments are on for the service.\n3. If both look right, contact us with the time it started."],
	["a7", "Reset two-step verification", "Account and security", "published", 40 * D, 2230, 0.9, "If you lose the device that gives you sign-in codes, another admin can reset two-step verification for you under **Settings → Staff**.\n\nIf you are the only admin, contact us from the account’s email address. We confirm your identity before resetting it."],
	["a8", "Export bookings and clients", "Getting started", "published", 60 * D, 3980, 0.95, "Go to **Reports → Bookings**, choose a date range and click **Export CSV**. The file includes the service, the provider, the client and the price paid.\n\nClient lists export from **Clients → Export**."],
	["a9", "Import clients from a spreadsheet", "Getting started", "published", 15 * D, 2840, 0.81, "Upload a CSV under **Clients → Import**. Match each column to a field, review the rows that can’t come in, and import the rest.\n\nDates must be real dates in day, month and year order or ISO format."],
	["a10", "Set up text reminders", "Bookings and calendar", "published", 45 * D, 4410, 0.88, "Turn on text reminders under **Settings → Reminders**. Choose how long before the appointment they go out.\n\nEach plan includes a number of texts a month; we email the owner when 80% are used."],
	["a11", "Cancel or downgrade your plan", "Billing and plans", "published", 70 * D, 1560, 0.72, "Downgrade or cancel under **Settings → Plan**. The change takes effect at the end of the billing period, and nothing is charged after it.\n\nCancelled accounts keep their data for 90 days."],
	["a12", "Webhooks: retries and signatures", "Integrations", "published", 25 * D, 940, 0.86, "Every delivery is signed with your endpoint’s secret. Failed deliveries retry with backoff for 3 days.\n\nRotate the secret under **Settings → Developers → Webhooks**."],
	["a13", "Tax settings on invoices", "Billing and plans", "draft", 3 * H, 0, null, "Set a tax rate per service under **Services → Edit → Tax**. Services that are exempt (childcare in some states, medical services) can be marked exempt.\n\nTODO: add the screenshot of the exempt toggle."],
	["a14", "Staff roles and permissions", "Account and security", "published", 8 * D, 2105, 0.84, "Roles decide what staff can see and do. Change them under **Settings → Staff → Roles**.\n\nPayouts and reports are hidden from Instructor and Front desk roles unless you turn them on."],
]

const articlesOf = (shift: Shift): ReadonlyArray<Article> =>
	articleRows.map(([id, title, section, status, ago, views, helpful, body], i) => ({
		id, title, section, status, views, helpful, body, updatedAt: at(shift, ago), author: team[i % team.length]!.id,
	}))

// --- settings ----------------------------------------------------------------------------------------

const macros: ReadonlyArray<Macro> = [
	{ id: "m1", name: "Refund issued", status: "solved", tags: ["refund"], body: "Hi {{customer.first_name}},\n\nI’ve refunded the duplicate charge to the original card. It shows on your statement in 5 to 10 business days.\n\nSorry for the trouble, and thanks for letting us know.\n\n{{agent.first_name}}" },
	{ id: "m2", name: "Ask for a screenshot", status: "pending", tags: [], body: "Hi {{customer.first_name}},\n\nThanks for reaching out. Could you send a screenshot of what you see, and the time it happened? That helps me find it on our side quickly.\n\n{{agent.first_name}}" },
	{ id: "m3", name: "Escalated to engineering", status: "hold", tags: ["escalated"], body: "Hi {{customer.first_name}},\n\nI’ve passed this to our engineers with everything you sent, as ticket {{ticket.id}}. I’ll update you as soon as I hear back, and by the end of tomorrow either way.\n\n{{agent.first_name}}" },
	{ id: "m4", name: "Reset two-step verification", status: "pending", tags: ["2fa"], body: "Hi {{customer.first_name}},\n\nI can reset two-step verification for you. To keep {{org.name}}’s account safe, please reply from the account’s email address with the last four digits of the card on file.\n\n{{agent.first_name}}" },
	{ id: "m5", name: "Glad it’s working, closing", status: "solved", tags: [], body: "Hi {{customer.first_name}},\n\nGlad that did it. I’ll close this ticket; reply anytime and it reopens.\n\n{{agent.first_name}}" },
	{ id: "m6", name: "Feature request logged", status: "solved", tags: ["feature-request"], body: "Hi {{customer.first_name}},\n\nThanks for the idea. I’ve logged it with our product team and added {{org.name}} to the request, so you’ll hear when it ships.\n\n{{agent.first_name}}" },
]

const settingsOf = (): Settings => ({
	slas: [
		{ priority: "urgent", firstReply: 60, nextReply: 120, resolution: 8 * 60 },
		{ priority: "high", firstReply: 4 * 60, nextReply: 8 * 60, resolution: 24 * 60 },
		{ priority: "normal", firstReply: 8 * 60, nextReply: 24 * 60, resolution: 3 * 24 * 60 },
		{ priority: "low", firstReply: 24 * 60, nextReply: 48 * 60, resolution: 5 * 24 * 60 },
	],
	macros,
	team,
	invitations: [{ id: "inv1", email: "jordan@fernhill.example", role: "agent" }],
	channels: [
		{ id: "email", label: "Email", address: "help@fernhill.example", description: "Messages to the support address become tickets; replies go out by email.", on: true },
		{ id: "chat", label: "Chat", address: "In the app and on the booking page", description: "Customers chat from the app. Outside your hours, chats become tickets.", on: true },
		{ id: "form", label: "Web form", address: "help.fernhill.example/contact", description: "The contact form on the help center opens a ticket.", on: true },
	],
})

// --- report history ------------------------------------------------------------------------------------

/**
 * Four months of answered tickets for the reports, drawn from a fixed sequence so every page load
 * reads the same: more on weekdays, quicker replies on chat, and a slow climb in satisfaction.
 */
const factsOf = (shift: Shift): ReadonlyArray<TicketFact> => {
	let seed = 20261130
	const next = () => {
		seed = (seed * 1103515245 + 12345) % 2147483648
		return seed / 2147483648
	}
	const facts: Array<TicketFact> = []
	const days = 120
	for (let d = days; d >= 1; d--) {
		const dayStart = Date.parse(sampleNow) - d * D * MINUTE
		const weekday = new Date(dayStart).getUTCDay()
		const volume = Math.round((weekday === 0 || weekday === 6 ? 5 : 14) + next() * 6 + (days - d) / 30)
		for (let i = 0; i < volume; i++) {
			const created = dayStart + next() * D * MINUTE
			const roll = next()
			const channel: ChannelId = roll < 0.5 ? "email" : roll < 0.8 ? "chat" : "form"
			const base = channel === "chat" ? 12 : channel === "email" ? 150 : 210
			const firstReply = Math.round(base * (0.3 + next() * 1.6) * (1.25 - (days - d) / days * 0.4))
			const resolveMinutes = firstReply + Math.round((2 + next() * 46) * 60)
			const solvedAt = created + resolveMinutes * MINUTE
			const rated = next() < 0.42
			const good = next() < 0.82 + (days - d) / days * 0.1
			facts.push({
				createdAt: shift.instant(new Date(created).toISOString()),
				channel,
				firstReply,
				solvedAt: solvedAt > Date.parse(sampleNow) ? null : shift.instant(new Date(solvedAt).toISOString()),
				rating: rated ? (good ? "good" : "bad") : null,
			})
		}
	}
	return facts
}

// --- the fixtures --------------------------------------------------------------------------------------

/** The sample desk: 80 tickets, 36 people at 24 orgs, 14 articles, 6 macros. */
export const seedState = (shift: Shift): DeskState => {
	const customers = customersOf()
	const { tickets, posts, events } = build(shift, customers, [...ticketRows, ...briefTickets()])
	return {
		orgs: orgsOf(), customers, tickets, posts, events, articles: articlesOf(shift), settings: settingsOf(), facts: factsOf(shift),
		viewers: [{ ticket: "4819", agent: "dana" }, { ticket: "4810", agent: "dana" }],
	}
}

/** An empty desk: no tickets, customers or articles; the team and settings stay. */
export const emptyState = (): DeskState => ({
	orgs: [], customers: [], tickets: [], posts: [], events: [], articles: [], settings: settingsOf(), facts: [], viewers: [],
})

const longName = "Maximiliana Alexandrovna Konstantinopoulou-Wolfeschlegelsteinhausen"

/**
 * The stress case: the sample, plus a ticket with 50 messages, one with a subject that runs on, a
 * requester with a very long name and an unbreakable email, text in other scripts and emoji, a
 * ticket tagged a dozen ways, and 400 more tickets, so the queue holds 480.
 */
export const worstState = (shift: Shift): DeskState => {
	const base = seedState(shift)
	const stress: Customer = { id: "c99", name: longName, email: "maximiliana.alexandrovna.konstantinopoulou-wolfeschlegelsteinhausen@a-very-long-subdomain.northfieldveterinary-services.example", org: "o4", title: "Assistant to the deputy practice manager, night shift", phone: "+1 555 0199", timeZone: "Pacific/Kiritimati", city: "Kiritimati" }
	const ja: Customer = { id: "c98", name: "高橋 美咲", email: "misaki@sakura-clinic.example", org: null, title: "受付", phone: null, timeZone: "Asia/Tokyo", city: "東京" }
	const customers = [...base.customers, stress, ja]
	const lines: Array<Line> = []
	for (let i = 0; i < 50; i++) {
		const customer = i % 2 === 0
		lines.push([i % 7 === 5 ? "n" : customer ? "c" : "r", customer ? "c99" : i % 7 === 5 ? "theo" : "lena", 3 * D - i * 80,
			customer
				? i === 0 ? "Our reminder texts started arriving in the middle of the night for clients on the late shift. 🙃 Here’s everything we’ve tried so far, step by step, with the exact times each one went out." : `Update ${i / 2}: still seeing it. Another reminder went out at ${(i % 12) + 1}:0${i % 6} AM. Screenshots in the shared folder https://files.northfieldveterinary-services.example/reminders/screenshots/${"x".repeat(40)}.`
				: i % 7 === 5 ? `Note ${i}: checked job logs for batch ${1000 + i}. Nothing unusual.` : `Thanks for the update. I’ve checked batch ${1000 + i} and I’m comparing it with the one before. More soon.`])
	}
	const rows: Array<TicketRow> = [
		{ id: "9001", customer: "c99", subject: "Reminders at night", channel: "email", priority: "urgent", status: "open", assignee: "lena", group: "technical", tags: ["reminders", "time-zones"], lines },
		{ id: "9002", customer: "c99", subject: "Every reminder we send to clients who booked through the partner kennel’s shared booking link shows the kennel’s address, opening hours and cancellation policy instead of ours, and some clients have driven to the wrong place twice", channel: "form", priority: "high", status: "new", assignee: null, group: null, tags: ["reminders", "locations", "booking-page", "partners", "addresses", "cancellations", "policies", "bug", "escalated", "vip", "renewal-risk", "q1"], lines: [["c", "c99", 50, "See subject. 🐾🐕‍🦺 Please help."]] },
		{ id: "9003", customer: "c98", subject: "予約確認メールが届きません", channel: "email", priority: "normal", status: "new", assignee: null, group: "support", tags: ["email-delivery"], lines: [["c", "c98", 95, "昨日から予約確認メールがお客様に届いていません。迷惑メールフォルダも確認しました。"]] },
	]
	for (let i = 0; i < 400; i++) {
		const customer = base.customers[i % base.customers.length]!
		rows.push({ id: String(5000 + i), customer: customer.id, subject: `Question ${i + 1} about ${["reminders", "payouts", "the booking page", "staff logins", "invoices"][i % 5]}`, channel: (["email", "chat", "form"] as const)[i % 3]!,
			priority: (["low", "normal", "normal", "high"] as const)[i % 4]!, status: (["new", "open", "pending", "solved"] as const)[i % 4]!, assignee: i % 4 === 0 ? null : team[i % team.length]!.id, group: "support", tags: [],
			lines: [["c", customer.id, 30 + i * 37, "A short question from the stress case."]] })
	}
	const built = build(shift, customers, rows)
	return { ...base, customers, tickets: [...built.tickets, ...base.tickets], posts: [...base.posts, ...built.posts], events: [...base.events, ...built.events] }
}
