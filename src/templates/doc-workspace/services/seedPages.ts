import type { Shape } from "../../../canvas/Scene.ts"

// The sample company's pages, written as Markdown so they read like what a team writes. `seed.ts`
// turns each into a page: `@[page:p-id]` and `@[person:id]` become mentions, and a line that is only
// `@[database]` becomes the page's database. Times are as of `sampleNow` (2026-11-30T13:45:00Z) and
// move to when the app starts.

export interface SeedPage {
	readonly id: string
	readonly title: string
	readonly icon: string
	/** the page it sits in; a top-level page (a teamspace's) has none */
	readonly parent?: string
	readonly section?: "workspace" | "private"
	readonly author: string
	/** who answers for it, for wiki pages */
	readonly owner?: string
	readonly created: string
	readonly edited: string
	readonly kind?: "wiki"
	readonly verified?: { readonly by: string; readonly at: string; readonly until: string | null }
	/** a cover: "gradient:dusk", "gradient:meadow", "gradient:sand", "gradient:tide", "gradient:ember", "gradient:graphite" */
	readonly cover?: string
	readonly body: string
	/** questions people ask of this page, offered as follow-ups in Ask */
	readonly questions?: ReadonlyArray<string>
	/** the database a `@[database]` line shows */
	readonly database?: { readonly id: string; readonly schema: "tasks" | "roadmap" | "accounts"; readonly title: string }
	/** a whiteboard's shapes, in place of a body */
	readonly board?: ReadonlyArray<Shape>
}

export const seedPages: ReadonlyArray<SeedPage> = [
	// ── Teamspace top pages ─────────────────────────────────────────────────────────────────────
	{
		id: "p-company",
		title: "Company",
		icon: "🏠",
		section: "workspace",
		author: "freya",
		created: "2026-02-02T09:00:00.000Z",
		edited: "2026-10-14T10:20:00.000Z",
		body: `Everything about Oakline as a company: how we work, what we believe, and where we're going.

- @[page:p-home]
- @[page:p-handbook]
- @[page:p-mission]
- @[page:p-strategy]
- @[page:p-allhands]
- @[page:p-glossary]
- @[page:p-orgchart]`,
	},
	{
		id: "p-eng",
		title: "Engineering",
		icon: "⚙️",
		section: "workspace",
		author: "theo",
		created: "2026-02-02T09:10:00.000Z",
		edited: "2026-11-12T15:05:00.000Z",
		body: `How we build, ship and keep Oakline running. Questions go to #eng in the team chat.

## Operating
- @[page:p-oncall]
- @[page:p-deploy]
- @[page:p-incidents]
- @[page:p-runbooks]

## Building
- @[page:p-arch]
- @[page:p-codereview]
- @[page:p-rfcs]

## Getting started
- @[page:p-devsetup]
- @[page:p-eng-onboarding]`,
	},
	{
		id: "p-product",
		title: "Product",
		icon: "💡",
		section: "workspace",
		author: "freya",
		created: "2026-02-02T09:20:00.000Z",
		edited: "2026-11-18T11:40:00.000Z",
		body: `What we're building for clinics, and why.

- @[page:p-roadmap]
- @[page:p-spec]
- @[page:p-prd-template]
- @[page:p-research]
- @[page:p-launches]
- @[page:p-design-system]
- @[page:p-metrics]
- @[page:p-pricing]`,
	},
	{
		id: "p-people",
		title: "People",
		icon: "🌱",
		section: "workspace",
		author: "ana",
		created: "2026-02-03T08:30:00.000Z",
		edited: "2026-10-30T09:15:00.000Z",
		body: `Joining, growing and leaving Oakline. For anything not here, ask @[person:ana] or post in #people.

## Joining
- @[page:p-onboarding]
- @[page:p-hiring]
- @[page:p-interviews]

## Growing
- @[page:p-levels]
- @[page:p-reviews]

## Pay and care
- @[page:p-payroll]
- @[page:p-perks]
- @[page:p-wellbeing]

## Leaving
- @[page:p-offboarding]`,
	},
	{
		id: "p-sales",
		title: "Sales",
		icon: "📈",
		section: "workspace",
		author: "sam",
		created: "2026-02-04T14:00:00.000Z",
		edited: "2026-11-09T16:30:00.000Z",
		body: `How we find, win and keep clinics.

- @[page:p-accounts]
- @[page:p-playbook]
- @[page:p-demo]
- @[page:p-objections]
- @[page:p-discounts]
- @[page:p-renewals]
- @[page:p-security-review]
- @[page:p-comp]`,
	},

	// ── Company ─────────────────────────────────────────────────────────────────────────────────
	{
		id: "p-home",
		title: "Oakline wiki",
		icon: "🧭",
		parent: "p-company",
		author: "freya",
		owner: "freya",
		kind: "wiki",
		cover: "gradient:sand",
		created: "2026-02-02T09:30:00.000Z",
		edited: "2026-11-21T10:05:00.000Z",
		verified: { by: "freya", at: "2026-11-21T10:05:00.000Z", until: "2027-03-01T00:00:00.000Z" },
		body: `Welcome to the Oakline wiki: start here, and if something's missing, ask in #help-wiki.

## Policies
- @[page:p-handbook]
- @[page:p-pto]
- @[page:p-expenses]
- @[page:p-remote]
- @[page:p-security]
- @[page:p-travel]

## Company
- @[page:p-mission]
- @[page:p-strategy]
- @[page:p-allhands]
- @[page:p-orgchart]
- @[page:p-glossary]

## Teams
- @[page:p-eng]
- @[page:p-product]
- @[page:p-people]
- @[page:p-sales]

> [!NOTE]
> Pages with a verified badge are checked by their owner; if a page looks wrong, comment on it and tag the owner.`,
		questions: ["Where do I find the employee handbook?", "Who do I ask if a page is wrong?"],
	},
	{
		id: "p-handbook",
		title: "Employee handbook",
		icon: "📘",
		parent: "p-company",
		author: "ana",
		owner: "ana",
		kind: "wiki",
		created: "2026-02-05T10:00:00.000Z",
		edited: "2026-10-22T14:10:00.000Z",
		verified: { by: "ana", at: "2026-10-22T14:10:00.000Z", until: "2027-02-15T00:00:00.000Z" },
		body: `The rules and promises that apply to everyone at Oakline. Each policy has an owner; questions about a policy go to them.

- @[page:p-pto]
- @[page:p-expenses]
- @[page:p-remote]
- @[page:p-equipment]
- @[page:p-benefits]
- @[page:p-conduct]
- @[page:p-security]
- @[page:p-parental]
- @[page:p-travel]

The handbook is reviewed in full every January by the People team.`,
		questions: ["Who owns the handbook?", "How often is the handbook reviewed?"],
	},
	{
		id: "p-pto",
		title: "Paid time off",
		icon: "🌴",
		parent: "p-handbook",
		author: "ana",
		owner: "ana",
		kind: "wiki",
		created: "2026-02-05T10:30:00.000Z",
		edited: "2026-10-08T09:40:00.000Z",
		verified: { by: "ana", at: "2026-10-08T09:40:00.000Z", until: "2027-03-31T00:00:00.000Z" },
		body: `Rest is part of the job. Take your time off, and plan it so your team isn't surprised.

## How much
- Everyone gets 25 days of paid time off a year, plus public holidays where they live.
- In your first year you get a share of the 25 days for the months you work, rounded up to the nearest half day: start on July 1 and you get 12.5 days.
- Sick days are separate from PTO: you get up to 10 paid sick days a year and don't need a doctor's note for the first 3 in a row.

## Carrying over
You can carry up to 5 unused days into the next year. Carried-over days must be used by March 31, or they expire. Unused days beyond those 5 are not paid out, except where local law requires it.

## Asking for time off
1. Add the dates to the time off calendar in the HR system.
2. Tell your manager in the team chat; for 3 or more days in a row, ask at least two weeks ahead.
3. Set an out-of-office reply and hand off anything urgent.

> [!NOTE]
> Your manager should approve within 2 working days; if they don't, ask @[person:ana].

## Company-wide days off
The office is closed from December 24 to January 1, and those days don't count against your 25. Engineers on call during the closure get a day back for each day they cover.`,
		questions: ["How many PTO days do I get?", "Do unused days carry over?", "How far ahead do I need to ask for time off?"],
	},
	{
		id: "p-expenses",
		title: "Expense policy",
		icon: "🧾",
		parent: "p-handbook",
		author: "jonas",
		owner: "freya",
		kind: "wiki",
		created: "2026-02-10T11:00:00.000Z",
		edited: "2026-11-29T17:25:00.000Z",
		verified: { by: "freya", at: "2026-09-04T10:00:00.000Z", until: "2026-12-04T00:00:00.000Z" },
		body: `Spend company money the way you'd spend your own, if your own were for doing your job well.

## What needs approval
- Your manager approves any expense up to $500.
- Anything over $500 also needs approval from @[person:jonas] in Finance before you spend it.
- Software subscriptions always go through Finance, whatever the amount, so we don't pay twice for the same tool.

## Limits
- When traveling, meals are covered up to $75 a day, including tips.
- Team dinners are covered up to $60 a person, once a quarter per team.
- Alcohol is covered only at team events approved by a director.
- Taxis and rideshares are fine when public transport would take more than 30 minutes longer.

## Getting paid back
1. Submit the expense in the expense tool within 30 days of spending.
2. Attach a receipt for anything over $25.
3. Pick the right category and add one line on why.

Expenses approved by the 15th of the month are paid back with that month's salary on the 25th; see @[page:p-payroll].

> [!NOTE]
> Lost a receipt? Write a short note with the date, amount and vendor, and your manager can approve it once a quarter.`,
		questions: ["What's the meal limit when traveling?", "Who approves expenses over $500?", "When do I get paid back for expenses?"],
	},
	{
		id: "p-remote",
		title: "Remote and office work",
		icon: "🏡",
		parent: "p-handbook",
		author: "ana",
		owner: "ana",
		kind: "wiki",
		created: "2026-02-12T09:00:00.000Z",
		edited: "2026-06-17T13:30:00.000Z",
		verified: { by: "ana", at: "2026-05-15T09:00:00.000Z", until: "2026-11-15T00:00:00.000Z" },
		body: `Oakline is hybrid. About half of us live near the Portland office; the rest work remotely.

## If you live near the office
- We ask you to come in on Tuesdays and Thursdays, our team days.
- Other days, work wherever you do your best work.

## If you're remote
- You can work from any country where we have a payroll entity: the US, Canada, Portugal and the UK.
- Working from another country for more than 30 days in a year needs approval from @[person:ana], for tax reasons.
- Remote teammates get a trip to the office once a quarter, paid under @[page:p-travel].

## Core hours
Everyone is reachable from 10:00 to 14:00 Pacific time, Monday to Friday. Outside core hours, nobody is expected to answer messages.

> [!NOTE]
> Moving to a new city or country? Tell People at least 60 days ahead so payroll and benefits move with you.`,
		questions: ["Which days should I come into the office?", "Can I work from another country?", "What are core hours?"],
	},
	{
		id: "p-equipment",
		title: "Equipment and laptops",
		icon: "💻",
		parent: "p-handbook",
		author: "priya",
		owner: "priya",
		kind: "wiki",
		created: "2026-02-14T10:00:00.000Z",
		edited: "2026-09-23T11:15:00.000Z",
		verified: { by: "priya", at: "2026-09-23T11:15:00.000Z", until: "2027-01-20T00:00:00.000Z" },
		body: `What you get to do your work, and how to look after it.

## Your laptop
- Every new hire gets a laptop shipped to arrive before their first day.
- Engineers and designers get a 16-inch laptop with 32 GB of memory; everyone else gets a 14-inch with 16 GB.
- Laptops are replaced every 3 years, or sooner if one breaks.

## Home office
- You get a one-time $500 home office budget for a desk, chair, monitor or headset.
- Remote teammates also get $40 a month toward their internet bill, paid with salary.

## If something breaks or goes missing
1. Report a lost or stolen laptop in #it-help within 1 hour, so we can lock and wipe it.
2. For a broken laptop, open a request in #it-help; a loaner ships the same day.

Equipment you buy with the home office budget is yours to keep; laptops go back when you leave (see @[page:p-offboarding]).`,
		questions: ["How often are laptops replaced?", "How much is the home office budget?", "What do I do if my laptop is stolen?"],
	},
	{
		id: "p-benefits",
		title: "Benefits",
		icon: "🩺",
		parent: "p-handbook",
		author: "ana",
		owner: "ana",
		kind: "wiki",
		created: "2026-02-16T09:30:00.000Z",
		edited: "2026-10-01T10:00:00.000Z",
		verified: { by: "ana", at: "2026-10-01T10:00:00.000Z", until: null },
		body: `Benefits differ a little by country; this page covers the US plan, and local addenda are linked from the HR system.

## Health
- Oakline pays 100% of health, dental and vision premiums for employees and 80% for dependents.
- Coverage starts on your first day; you have 30 days to enroll.
- Open enrollment runs every year from November 1 to November 21.

## Retirement
- We match retirement contributions up to 4% of salary, and the match vests right away.

## Life and disability
- Life insurance covers twice your base salary at no cost to you.
- Long-term disability covers 60% of salary after 90 days.

## Time
See @[page:p-pto] for time off and @[page:p-parental] for parental leave.`,
		questions: ["When does health coverage start?", "How much does Oakline match for retirement?"],
	},
	{
		id: "p-conduct",
		title: "Code of conduct",
		icon: "🤝",
		parent: "p-handbook",
		author: "ana",
		owner: "ana",
		kind: "wiki",
		created: "2026-02-05T11:00:00.000Z",
		edited: "2026-04-09T15:20:00.000Z",
		verified: { by: "ana", at: "2026-04-09T15:20:00.000Z", until: null },
		body: `We work with clinics that care for people. We expect the same care for each other.

## What we expect
- Assume good intent, and ask before you judge.
- Disagree about the work, never about the person.
- Keep customer and patient data private, always.

## What we don't accept
Harassment, discrimination and retaliation are never acceptable, in the office, online or at company events.

## Reporting
1. Tell your manager, @[person:ana], or any member of the leadership team.
2. If you'd rather stay anonymous, use the anonymous form linked in #people.
3. People will reply within 2 working days and keep you updated until it's resolved.

> Nobody at Oakline will be punished for raising a concern in good faith.`,
		questions: ["How do I report a concern?", "Can I report anonymously?"],
	},
	{
		id: "p-security",
		title: "Security basics",
		icon: "🔐",
		parent: "p-handbook",
		author: "priya",
		owner: "priya",
		kind: "wiki",
		created: "2026-02-18T13:00:00.000Z",
		edited: "2026-11-05T09:30:00.000Z",
		verified: { by: "priya", at: "2026-11-05T09:30:00.000Z", until: "2027-02-05T00:00:00.000Z" },
		body: `Clinics trust us with patient schedules. These rules keep that trust.

## Everyone
- [ ] Use the company password manager for every work account.
- [ ] Turn on two-factor sign-in with a hardware key; the key ships with your laptop.
- [ ] Keep disk encryption and automatic updates on.
- [ ] Lock your screen whenever you step away.

## Data
- Never copy customer data to your laptop, a personal account or a chat message.
- Production data is only reachable through the bastion, with access approved by @[person:priya].
- Access to production is reviewed every quarter and removed after 30 days unused.

## Phishing
Forward anything suspicious to security@oakline.example and don't click links in it. We run a phishing test every quarter; clicking isn't a crime, but reporting is what we want to see.

> [!NOTE]
> Security training is due within your first week and every year after.`,
		questions: ["Where do I report a phishing email?", "How do I get production access?"],
	},
	{
		id: "p-parental",
		title: "Parental leave",
		icon: "🍼",
		parent: "p-handbook",
		author: "ana",
		owner: "ana",
		kind: "wiki",
		created: "2026-03-02T10:00:00.000Z",
		edited: "2026-08-12T10:45:00.000Z",
		verified: { by: "ana", at: "2026-08-12T10:45:00.000Z", until: "2027-04-01T00:00:00.000Z" },
		body: `Every new parent at Oakline gets 16 weeks of fully paid leave, whether through birth, adoption or fostering.

- You're eligible from your first day; there's no waiting period.
- You can take the leave in up to two blocks within 12 months of the child's arrival.
- Birthing parents can also take up to 4 weeks of paid leave before the due date.

## Coming back
- You can return at 60% of your hours for the first 4 weeks, at full pay.
- Your role and pay are protected while you're away.

## How to plan it
1. Tell your manager and @[person:ana] at least 8 weeks before you plan to start, when you can.
2. Write a handover with your manager in the two weeks before you go.
3. People sets up the leave in the payroll provider; you don't need to do anything there.`,
		questions: ["How long is parental leave?", "Can I split parental leave?"],
	},
	{
		id: "p-travel",
		title: "Travel",
		icon: "✈️",
		parent: "p-handbook",
		author: "jonas",
		owner: "freya",
		kind: "wiki",
		created: "2026-03-10T09:00:00.000Z",
		edited: "2026-05-20T14:00:00.000Z",
		verified: { by: "freya", at: "2026-05-20T14:00:00.000Z", until: "2026-11-20T00:00:00.000Z" },
		body: `Travel for customer visits, team weeks and the quarterly office trip.

## Booking
- Book flights and hotels through the travel tool, at least 14 days ahead when you can.
- Flights under 6 hours are economy; longer flights can be premium economy.
- Hotels are covered up to $250 a night, or $350 in New York and San Francisco.

## On the road
Meals are covered up to $75 a day, as in @[page:p-expenses]. Keep your receipts and submit them within 30 days.

## Approval
Customer travel is approved by your manager; anything international also needs @[person:jonas].`,
		questions: ["What's the hotel limit?", "Can I fly premium economy?"],
	},
	{
		id: "p-mission",
		title: "Mission and values",
		icon: "⭐",
		parent: "p-company",
		author: "freya",
		created: "2026-02-02T10:00:00.000Z",
		edited: "2026-07-01T09:00:00.000Z",
		body: `## Mission
Give every clinic back an hour a day by making scheduling run itself.

## Values
### Care for the front desk
The person at a clinic's front desk is our real user, and we design for their busiest Monday morning.

### Write it down
Decisions live in pages, not in someone's head; if it isn't written, it wasn't decided.

### Small and steady
We ship small changes often and keep the product calm.

### Own the outcome
If you see a problem, you own it until you've handed it to someone who agreed to take it.`,
		questions: ["What is Oakline's mission?", "What are our values?"],
	},
	{
		id: "p-strategy",
		title: "2027 strategy",
		icon: "🎯",
		parent: "p-company",
		author: "freya",
		created: "2026-09-15T10:00:00.000Z",
		edited: "2026-11-25T16:40:00.000Z",
		body: `We end 2026 with 1,240 clinics and $9.8M in annual recurring revenue. In 2027 we grow by going deeper with group practices, not wider.

## Three bets
1. **Group practices.** Win clinics with 10 or more providers; they are 18% of customers but 41% of revenue.
2. **Shared calendars.** Let one front desk book across locations; see @[page:p-spec].
3. **Fewer no-shows.** Cut patient no-shows by a third with smarter reminders.

## Targets for 2027
- Reach $14M in annual recurring revenue by December 31, 2027.
- Keep monthly logo churn under 1.5%.
- Grow from 80 to 105 people, most of them in engineering and sales.

## What we won't do
We won't build billing or medical records in 2027, even when customers ask.

See @[page:p-roadmap] for how the bets turn into work. The board signs the plan off in December: @[page:p-board].`,
		questions: ["What is the 2027 revenue target?", "What won't we build in 2027?", "What are the three bets for 2027?"],
	},
	{
		id: "p-allhands",
		title: "All-hands notes",
		icon: "📣",
		parent: "p-company",
		author: "ana",
		created: "2026-03-05T17:00:00.000Z",
		edited: "2026-11-28T10:30:00.000Z",
		body: `All-hands is the first Thursday of each month at 9:00 Pacific, in the Portland office and on video. Notes go here the same day.

- @[page:p-allhands-nov]
- @[page:p-allhands-oct]`,
		questions: ["When is all-hands?"],
	},
	{
		id: "p-allhands-nov",
		title: "All-hands, November 5",
		icon: "📣",
		parent: "p-allhands",
		author: "ana",
		created: "2026-11-05T18:00:00.000Z",
		edited: "2026-11-28T10:30:00.000Z",
		body: `## Numbers
- We passed 1,200 clinics on October 28.
- October revenue was 4% above plan.
- Monthly logo churn was 1.3%, under our 1.5% target.

## Updates
- @[person:theo]: the reminders rewrite is live for all clinics, and SMS costs dropped 22%.
- @[person:sam]: two group practices with 30+ providers each signed in October.
- @[person:grace]: we have 9 open roles; referrals pay a $3,000 bonus after the new hire's 90th day.

## Questions from the floor
> Will the office close over the holidays again?

Yes: December 24 to January 1, and those days don't count against PTO.

## Action items
- [ ] @[person:freya] to share the 2027 strategy draft before the December all-hands.
- [ ] @[person:jonas] to post the 2027 budget timeline.
- [x] @[person:ana] to send the open enrollment reminder.`,
		questions: ["How much is the referral bonus?", "What was churn in October?"],
	},
	{
		id: "p-allhands-oct",
		title: "All-hands, October 1",
		icon: "📣",
		parent: "p-allhands",
		author: "ana",
		created: "2026-10-01T18:00:00.000Z",
		edited: "2026-10-02T09:10:00.000Z",
		body: `## Numbers
- 1,174 clinics at the end of September.
- Q3 closed at 103% of the revenue plan.

## Updates
- @[person:priya]: we had one SEV1 in September, the calendar sync outage; the postmortem is in @[page:p-pm-calendar-sync].
- @[person:iris]: the new booking page ships to all clinics on October 14.
- @[person:ana]: performance reviews open October 12 and close October 30.

## Welcome
Kofi Darko joined engineering, and two account executives joined sales.`,
	},
	{
		id: "p-glossary",
		title: "Glossary",
		icon: "📖",
		parent: "p-company",
		author: "iris",
		owner: "iris",
		kind: "wiki",
		created: "2026-03-01T10:00:00.000Z",
		edited: "2026-10-19T12:00:00.000Z",
		verified: { by: "iris", at: "2026-10-19T12:00:00.000Z", until: "2027-04-19T00:00:00.000Z" },
		body: `The words we use, and what we mean by them.

- **Clinic**: one paying customer account, which can have many locations.
- **Location**: a physical site where a clinic sees patients.
- **Provider**: a person patients book with, such as a doctor or therapist; we price per provider.
- **Front desk**: the staff who book, move and cancel appointments.
- **Slot**: an open time a provider can be booked.
- **No-show**: a patient who misses an appointment without cancelling at least 2 hours ahead.
- **Activated clinic**: a clinic that books 10 appointments within 14 days of signing up.
- **Group practice**: a clinic with 10 or more providers.
- **ARR**: annual recurring revenue, the yearly value of all active subscriptions.`,
		questions: ["What counts as a no-show?", "What is a group practice?"],
	},
	{
		id: "p-orgchart",
		title: "Teams and who to ask",
		icon: "🗂️",
		parent: "p-company",
		author: "ana",
		created: "2026-02-20T09:00:00.000Z",
		edited: "2026-11-03T11:30:00.000Z",
		body: `Oakline is 80 people in five teams.

> [!NOTE]
> Not sure who to ask? Post in #help and someone will point you.

## Leads
- Product: @[person:freya], Head of Product.
- Engineering: @[person:theo], Engineering lead (31 people).
- People: @[person:ana], People lead.
- Sales: @[person:sam], Head of Sales (18 people).
- Finance: @[person:jonas].

## Who to ask
- Time off, benefits or pay questions: @[person:ana].
- Expenses and invoices: @[person:jonas].
- Production access or an outage: @[person:priya], or page on-call through #eng-oncall.
- Design reviews: @[person:iris].
- Hiring and referrals: @[person:grace].
- A customer contract: @[person:lena] or @[person:sam].`,
		questions: ["Who do I ask about expenses?", "Who leads engineering?"],
	},

	// ── Engineering ─────────────────────────────────────────────────────────────────────────────
	{
		id: "p-oncall",
		title: "On-call handbook",
		icon: "🚨",
		parent: "p-eng",
		author: "priya",
		owner: "priya",
		kind: "wiki",
		created: "2026-02-20T14:00:00.000Z",
		edited: "2026-11-30T09:12:00.000Z",
		verified: { by: "priya", at: "2026-11-30T09:12:00.000Z", until: "2027-01-31T00:00:00.000Z" },
		body: `On-call keeps clinics booking. This page is the contract: what you carry, how fast you answer, and how you hand off.

## Rotation
- The rotation is one week long, Monday 10:00 to Monday 10:00 Pacific.
- Every engineer joins the rotation after their first 6 weeks, starting as secondary.
- Each shift has a primary and a secondary; the secondary is paged if the primary doesn't acknowledge.
- On-call pays a $300 stipend per week, plus a day off for each weekend day you were paged.

## Severity levels
- **SEV1**: clinics can't book or see their calendar; acknowledge within 5 minutes, any hour.
- **SEV2**: a major feature is broken or slow for many clinics; acknowledge within 15 minutes, any hour.
- **SEV3**: a minor bug or one clinic affected; handle the next working day.

## When you're paged
1. Acknowledge the page.
2. Post in #eng-oncall what you see, even if it's just "looking".
3. For SEV1 or SEV2, open an incident and follow @[page:p-incidents].
4. Check @[page:p-runbooks] before improvising.

> [!NOTE]
> If you can't cover your shift, swap with someone and update the schedule yourself; tell @[person:priya] only if no one can swap.

## Handoff
- [ ] Write a handoff note in #eng-oncall by Monday 10:00.
- [ ] List open incidents, noisy alerts and anything you muted.
- [ ] File a ticket for every alert that paged you without needing action.`,
		questions: ["How long is an on-call shift?", "How fast do I need to acknowledge a SEV1?", "How much is the on-call stipend?"],
	},
	{
		id: "p-deploy",
		title: "How we deploy",
		icon: "🚀",
		parent: "p-eng",
		author: "theo",
		owner: "theo",
		kind: "wiki",
		created: "2026-02-22T10:00:00.000Z",
		edited: "2026-11-10T13:50:00.000Z",
		verified: { by: "theo", at: "2026-11-10T13:50:00.000Z", until: "2027-02-10T00:00:00.000Z" },
		body: `We deploy small changes many times a day. Most deploys need nothing from you after merging.

@[synced:freeze]
> [!NOTE]
> Deploy freeze from December 21 to January 2: hotfixes only, each with Theo’s sign-off.
@[/synced]

## The path to production
1. Merge to main after review; the CI runs the tests and builds an image.
2. The image deploys to staging automatically, and smoke tests run there.
3. If staging passes, it rolls out to 5% of clinics for 15 minutes, then to everyone.
4. A failed health check during rollout stops it and rolls back on its own.

## Rolling back by hand
Roll back with one command from the deploy channel or your terminal:

\`\`\`
oak deploy rollback --service api --to previous
\`\`\`

Rolling back takes about 3 minutes, and you don't need approval to do it.

## When not to deploy
- No deploys after 15:00 Pacific on Fridays.
- No deploys from December 21 to January 2, except fixes for SEV1 or SEV2 incidents.
- Database migrations deploy separately from the code that uses them, at least one day apart.

> [!NOTE]
> Feature flags are the way to ship unfinished work; flags older than 90 days show up in the weekly cleanup list.`,
		questions: ["How do I roll back a deploy?", "When can't I deploy?", "Do migrations ship with the code?"],
	},
	{
		id: "p-incidents",
		title: "Incident response",
		icon: "🧯",
		parent: "p-eng",
		author: "priya",
		owner: "priya",
		kind: "wiki",
		created: "2026-02-24T10:00:00.000Z",
		edited: "2026-10-27T15:00:00.000Z",
		body: `An incident is any SEV1 or SEV2 from @[page:p-oncall]. The goal is to stop the harm first and understand it later.

## Roles
- **Incident lead**: makes decisions and keeps the timeline; by default the on-call primary.
- **Comms lead**: updates customers and the status page; by default someone from Support.
- **Fixers**: everyone else working the problem, who report to the lead.

## Steps
1. Open an incident with /incident in #eng-oncall; it creates a channel and a timeline.
2. Update the status page within 15 minutes for a SEV1, and every 30 minutes after.
3. Fix or roll back; see @[page:p-deploy].
4. Close the incident once clinics have been fine for 30 minutes.

## After
- Every SEV1 gets a written postmortem within 5 working days; a SEV2 gets one if the lead asks.
- Postmortems are blameless: we name what failed, not who.
- Action items get an owner and a due date, and are reviewed in the Thursday ops meeting.

## Postmortems
- @[page:p-pm-calendar-sync]
- @[page:p-pm-sms]`,
		questions: ["When do we write a postmortem?", "How often do we update the status page during a SEV1?"],
	},
	{
		id: "p-pm-calendar-sync",
		title: "Postmortem: calendar sync outage, Sep 16",
		icon: "📄",
		parent: "p-incidents",
		author: "kofi",
		created: "2026-09-18T10:00:00.000Z",
		edited: "2026-09-24T16:00:00.000Z",
		body: `**Severity:** SEV1. **Duration:** 47 minutes. **Lead:** @[person:priya].

## Summary
On September 16, clinics couldn't load calendars for 47 minutes because a database migration locked the appointments table. About 610 clinics saw errors during their morning rush.

## Timeline (Pacific)
- 08:02: Deploy with the migration starts.
- 08:04: Error rate alert pages @[person:kofi].
- 08:11: Incident opened; status page updated.
- 08:26: Migration identified as the cause; rollback started.
- 08:49: Lock released, calendars load again.

## What went wrong
The migration added an index without building it concurrently, and it shipped with the code in the same deploy.

## Action items
- [x] Lint migrations for locking index builds in the CI. (@[person:kofi])
- [x] Ship migrations separately from code, a day apart. (@[person:theo])
- [ ] Add a staging dataset the size of production. (@[person:priya], due Dec 15)`,
		questions: ["What caused the September calendar outage?", "How long was the calendar sync outage?"],
	},
	{
		id: "p-pm-sms",
		title: "Postmortem: delayed SMS reminders, Nov 24",
		icon: "📄",
		parent: "p-incidents",
		author: "priya",
		created: "2026-11-25T11:00:00.000Z",
		edited: "2026-11-29T15:40:00.000Z",
		body: `**Severity:** SEV2. **Duration:** 3 hours 10 minutes. **Lead:** @[person:priya].

## Summary
On November 24, SMS reminders went out up to 3 hours late because the SMS provider throttled us after a burst of retries. About 18,000 reminders were late, and no-shows that day were 2 points above normal.

## Timeline (Pacific)
- 06:00: Morning reminder batch starts.
- 06:40: Queue age alert fires; on-call acknowledges in 4 minutes.
- 07:30: Throttling confirmed with the SMS provider.
- 09:10: Retry rate lowered; backlog drains by 09:50.

## What went wrong
Our retries had no backoff, so a short provider error turned into a flood that tripped their rate limit.

## Action items
- [ ] Add exponential backoff to SMS retries. (@[person:kofi], due Dec 6)
- [ ] Alert on queue age at 15 minutes instead of 30. (@[person:priya])
- [ ] @[person:freya] to confirm the customer email for affected clinics goes out by Dec 2.
- [x] Write the runbook @[page:p-rb-sms-backlog]. (@[person:priya])`,
		questions: ["Why were SMS reminders late on November 24?", "How many reminders were delayed?"],
	},
	{
		id: "p-arch",
		title: "Architecture overview",
		icon: "🏗️",
		parent: "p-eng",
		author: "theo",
		created: "2026-03-03T10:00:00.000Z",
		edited: "2026-10-06T11:20:00.000Z",
		body: `Oakline is a few services around one database. We split services only when a team needs to deploy on its own.

## Services
- **web**: the booking app clinics use, in the browser and on tablets.
- **api**: the public and internal API; every client goes through it.
- **reminders**: sends SMS and email reminders from a queue.
- **sync**: two-way calendar sync with clinics' existing calendars, running every 2 minutes.

## Data
- One relational database primary with two read replicas, in the cloud provider's us-west region.
- Each clinic's data is tagged with its clinic id, and every query is scoped by it.
- Backups run every hour and are kept for 35 days.

## Rules of thumb
- New services need an RFC; see @[page:p-rfcs].
- Anything that touches patient data must log access.`,
		questions: ["How often do backups run?", "Do I need an RFC for a new service?"],
	},
	{
		id: "p-codereview",
		title: "Code review guide",
		icon: "🔍",
		parent: "p-eng",
		author: "theo",
		created: "2026-03-08T10:00:00.000Z",
		edited: "2026-08-19T14:30:00.000Z",
		body: `Review is how we share context, not a gate to get past.

## For authors
- Keep pull requests under 400 changed lines when you can.
- Say what changed and why in the first two lines of the description.
- Add screenshots for any UI change.

## For reviewers
- Review within one working day of being asked.
- Mark each comment as blocking or a nit, so the author knows what must change.
- Approve when it's good enough to ship, not when it's how you would have written it.

## Merging
Every pull request needs one approval; changes to billing, auth or migrations need two, one from @[person:theo] or @[person:priya].`,
		questions: ["How fast should I review a pull request?", "How many approvals do I need?"],
	},
	{
		id: "p-devsetup",
		title: "Dev environment setup",
		icon: "🧰",
		parent: "p-eng",
		author: "kofi",
		created: "2026-03-12T10:00:00.000Z",
		edited: "2026-11-14T10:10:00.000Z",
		body: `Setup takes about an hour on a new laptop. If a step fails, fix this page after you fix your machine.

1. Ask in #it-help for access to the code host and the CI.
2. Clone the app and run the setup script, which installs everything else:

\`\`\`
oak repo clone app
cd app && ./scripts/setup.sh
\`\`\`

3. Start the database and services with \`oak dev up\`.
4. Load sample clinics with \`oak dev seed\`.
5. Open http://localhost:5100 and sign in as frontdesk@demo.oakline.example.

> [!NOTE]
> Sample data is fake; never copy production data to your laptop (see @[page:p-security]).

## Common problems
- Port 5100 in use: run \`oak dev down\` and try again.
- Seed fails on migrations: run \`oak db reset\`.`,
		questions: ["How do I start the app locally?", "Which account do I sign in with locally?"],
	},
	{
		id: "p-rfcs",
		title: "RFCs",
		icon: "📐",
		parent: "p-eng",
		author: "theo",
		created: "2026-03-15T10:00:00.000Z",
		edited: "2026-11-16T09:00:00.000Z",
		body: `Write an RFC for a new service, a new datastore, or any change that takes more than two engineer-weeks. Comments stay open for 5 working days, then @[person:theo] decides.

- @[page:p-rfc-queue]
- @[page:p-rfc-tenancy]`,
		questions: ["When do I need to write an RFC?", "How long are RFC comments open?"],
	},
	{
		id: "p-rfc-queue",
		title: "RFC: one queue for reminders",
		icon: "📐",
		parent: "p-rfcs",
		author: "kofi",
		created: "2026-08-04T10:00:00.000Z",
		edited: "2026-08-21T15:00:00.000Z",
		body: `**Status:** accepted on August 21. **Author:** @[person:kofi].

## Problem
SMS and email reminders use two queues with different retry rules, so a clinic can get the email but not the text.

## Proposal
Move both to one queue with one retry policy and one dashboard.

## Cost
About 3 engineer-weeks, plus a week of running both side by side.

## Decision
Accepted; the rewrite shipped to all clinics on October 30.`,
	},
	{
		id: "p-rfc-tenancy",
		title: "RFC: shared calendars across locations",
		icon: "📐",
		parent: "p-rfcs",
		author: "theo",
		created: "2026-11-02T10:00:00.000Z",
		edited: "2026-11-16T09:00:00.000Z",
		body: `**Status:** in review until November 20. **Author:** @[person:theo].

## Problem
Today a calendar belongs to one location, so a front desk booking for three locations switches between three views. This blocks @[page:p-spec].

## Proposal
Make a calendar belong to a clinic, and give each slot a location. Existing calendars migrate in place.

## Open questions
- Do permissions stay per location, or move to the calendar?
- @[person:freya] to confirm whether group practices need cross-location reports in the first release.

## Cost
About 6 engineer-weeks across sync and web.`,
		questions: ["What does the shared calendars RFC propose?"],
	},
	{
		id: "p-eng-onboarding",
		title: "Engineering onboarding",
		icon: "🧭",
		parent: "p-eng",
		author: "theo",
		created: "2026-03-20T10:00:00.000Z",
		edited: "2026-10-12T10:00:00.000Z",
		body: `This adds to @[page:p-onboarding] for engineers.

## Week 1
- [ ] Set up your machine with @[page:p-devsetup].
- [ ] Ship one small change to production, with your onboarding buddy.
- [ ] Read @[page:p-arch] and @[page:p-deploy].

## Weeks 2 to 4
- [ ] Pair on two bugs from the support queue.
- [ ] Shadow the on-call primary for one week.

## Week 6
- [ ] Join the on-call rotation as secondary; see @[page:p-oncall].`,
		questions: ["When do new engineers join on-call?"],
	},
	{
		id: "p-runbooks",
		title: "Runbooks",
		icon: "📕",
		parent: "p-eng",
		author: "priya",
		created: "2026-04-02T10:00:00.000Z",
		edited: "2026-11-26T10:00:00.000Z",
		body: `Step-by-step fixes for problems we've seen before. If you improvise during an incident, write a runbook after.

- @[page:p-rb-db-failover]
- @[page:p-rb-sms-backlog]`,
	},
	{
		id: "p-rb-db-failover",
		title: "Runbook: database failover",
		icon: "📕",
		parent: "p-runbooks",
		author: "priya",
		created: "2026-04-02T11:00:00.000Z",
		edited: "2026-09-30T14:00:00.000Z",
		body: `Use this when the database primary is down or unreachable for more than 2 minutes.

> [!NOTE]
> Failover takes about 90 seconds; writes fail during that time, but reads keep working from the replicas.

1. Confirm the primary is down in the database dashboard, not just slow.
2. Announce the failover in #eng-oncall.
3. Promote the healthiest replica:

\`\`\`
oak db failover --promote replica-1
\`\`\`

4. Check that the api error rate falls below 1% within 5 minutes.
5. Open a ticket to rebuild the old primary as a replica.`,
		questions: ["How long does a database failover take?"],
	},
	{
		id: "p-rb-sms-backlog",
		title: "Runbook: SMS reminder backlog",
		icon: "📕",
		parent: "p-runbooks",
		author: "priya",
		created: "2026-11-26T10:00:00.000Z",
		edited: "2026-11-26T10:00:00.000Z",
		body: `Use this when the reminders queue age is over 15 minutes.

1. Check the SMS provider's status page for an outage.
2. If we're being throttled, lower the send rate to 20 messages a second:

\`\`\`
oak reminders rate --sms 20
\`\`\`

3. Watch the queue age; it should fall within 30 minutes.
4. If reminders are more than 2 hours late, skip any whose appointment has already started.
5. Tell Support which clinics were affected, so they can reach out.

See @[page:p-pm-sms] for why this exists.`,
		questions: ["What do I do when SMS reminders are backed up?"],
	},

	// ── Product ─────────────────────────────────────────────────────────────────────────────────
	{
		id: "p-roadmap",
		title: "Roadmap",
		icon: "🗺️",
		parent: "p-product",
		author: "freya",
		created: "2026-09-20T10:00:00.000Z",
		edited: "2026-11-30T11:20:00.000Z",
		database: { id: "roadmap", schema: "roadmap", title: "Roadmap 2027" },
		body: `What we're building in 2027, by quarter, tied to the bets in @[page:p-strategy]. Dates past the current quarter are estimates.

@[database]

We review the roadmap every other Monday; to propose an item, write a short spec using @[page:p-prd-template].`,
		questions: ["What's on the roadmap for 2027?", "How do I propose a roadmap item?"],
	},
	{
		id: "p-prd-template",
		title: "How we write specs",
		icon: "✍️",
		parent: "p-product",
		author: "freya",
		created: "2026-03-25T10:00:00.000Z",
		edited: "2026-09-02T10:30:00.000Z",
		body: `A spec should fit on two screens. If it doesn't, the idea isn't clear yet.

## Sections
1. **Problem**: who is stuck, and what it costs them, with a real quote if you have one.
2. **Goal**: one measurable outcome, such as "cut rebooking time to under 30 seconds".
3. **Proposal**: what we'll build, with sketches.
4. **Out of scope**: what we won't do this time.
5. **Open questions**: what we still need to learn.

## Process
- Share the draft in #product and tag design and engineering leads.
- Comments stay open for 3 working days.
- The spec is approved when @[person:freya], @[person:theo] and @[person:iris] have each signed off.

See @[page:p-spec] for a recent example.`,
		questions: ["What sections does a spec need?", "Who approves a spec?"],
	},
	{
		id: "p-research",
		title: "Customer research",
		icon: "🧪",
		parent: "p-product",
		author: "iris",
		created: "2026-04-10T10:00:00.000Z",
		edited: "2026-11-27T15:10:00.000Z",
		body: `We talk to at least 4 clinics a month. Notes go here within a day of the call.

- @[page:p-int-brightside]
- @[page:p-int-harbor]

To set up an interview, ask the account's owner first; see @[page:p-accounts].`,
	},
	{
		id: "p-int-brightside",
		title: "Interview: Brightside Physical Therapy",
		icon: "🗒️",
		parent: "p-research",
		author: "iris",
		created: "2026-10-21T16:00:00.000Z",
		edited: "2026-10-22T09:00:00.000Z",
		body: `**Who:** front desk manager, 4 locations, 22 providers. **When:** October 21. **With:** @[person:iris], @[person:lena].

## What we heard
- They keep a paper list of patients who want an earlier slot, and call them when someone cancels.
- Booking a patient at a second location takes them about 2 minutes, because they switch calendars.
- No-shows are about 9% of appointments, highest on Monday mornings.

> If I could see all four locations on one screen, I'd get my mornings back.

## Takeaways
- Strong support for shared calendars (@[page:p-spec]).
- A waitlist could be a small, high-value feature.`,
		questions: ["What did Brightside say about booking across locations?"],
	},
	{
		id: "p-int-harbor",
		title: "Interview: Harbor Family Dental",
		icon: "🗒️",
		parent: "p-research",
		author: "iris",
		created: "2026-11-26T17:00:00.000Z",
		edited: "2026-11-27T15:10:00.000Z",
		body: `**Who:** office manager, 1 location, 6 providers. **When:** November 26. **With:** @[person:iris].

## What we heard
- They send reminders 48 hours and 2 hours before each visit, and want a 7-day reminder for cleanings.
- Patients reply "C" to confirm, but some reply "yes", which we don't count.
- They were hit by the late reminders on November 24 and had 5 no-shows that morning.

## Takeaways
- Accept more confirmation replies than "C".
- Let clinics set reminder timing per appointment type.`,
	},
	{
		id: "p-launches",
		title: "Launch checklist",
		icon: "✅",
		parent: "p-product",
		author: "freya",
		owner: "freya",
		created: "2026-04-15T10:00:00.000Z",
		edited: "2026-10-09T10:00:00.000Z",
		body: `Every launch that clinics will notice goes through this list. Small fixes don't need it.

## Two weeks before
- [ ] Spec approved and linked.
- [ ] Feature flag in place, on for internal clinics.
- [ ] Support has a help article draft.

## One week before
- [ ] Turned on for 10 beta clinics; feedback collected.
- [ ] Sales gets a 15-minute walkthrough.
- [ ] Release note drafted by @[person:freya].

## Launch day
- [ ] Roll out on a Tuesday or Wednesday, never on a Friday.
- [ ] Post in #launches with the release note and the dashboard link.
- [ ] Watch error rates and support tickets for 24 hours.

> [!NOTE]
> Launches that change how the front desk books need a 2-week heads-up email to clinics.`,
		questions: ["Which days can we launch on?", "When do clinics need a heads-up email?"],
	},
	{
		id: "p-design-system",
		title: "Design system",
		icon: "🎨",
		parent: "p-product",
		author: "iris",
		created: "2026-05-04T10:00:00.000Z",
		edited: "2026-11-07T14:20:00.000Z",
		body: `One set of parts for every screen. Owned by @[person:iris].

## Principles
- Calm first: the front desk uses us all day, so nothing blinks or shouts.
- Every action works from the keyboard.
- Text meets a 4.5:1 contrast ratio, always.

## Basics
- Type: one sans-serif family, 14px body text, 20px line height.
- Spacing: multiples of 4px.
- Colors: one accent, green for confirmed, amber for pending, red only for errors.

## Adding a component
Check the library first; if nothing fits, post a sketch in #design and @[person:iris] reviews it within 2 working days.`,
		questions: ["What's the minimum contrast ratio?", "How do I add a new component?"],
	},
	{
		id: "p-metrics",
		title: "Product metrics",
		icon: "📊",
		parent: "p-product",
		author: "freya",
		created: "2026-04-20T10:00:00.000Z",
		edited: "2026-11-17T10:00:00.000Z",
		body: `The numbers we steer by, and exactly how we count them.

## Activation
A clinic is activated when it books 10 appointments within 14 days of signing up. Our activation rate is 68%, and the 2027 target is 75%.

## Weekly active clinics
A clinic is weekly active if its front desk books, moves or cancels at least one appointment in a week. 1,090 of 1,240 clinics were weekly active in November.

## No-show rate
The no-show rate is missed appointments divided by all appointments, for clinics using reminders. It's 6.1% today, down from 7.4% a year ago.

## Churn
Monthly logo churn is clinics that cancelled in a month divided by clinics at the start of it. The target is under 1.5%.

> [!NOTE]
> All metrics come from the warehouse and refresh at 06:00 Pacific; the dashboard is pinned in #product.`,
		questions: ["How do we define an activated clinic?", "What is our no-show rate?", "What's the churn target?"],
	},
	{
		id: "p-pricing",
		title: "Pricing and plans",
		icon: "🏷️",
		parent: "p-product",
		author: "freya",
		owner: "freya",
		created: "2026-05-10T10:00:00.000Z",
		edited: "2026-11-11T16:00:00.000Z",
		body: `We price per provider, per month. Front desk staff are always free.

## Plans
- **Starter**: $49 per provider a month, for 1 location, with email reminders.
- **Clinic**: $89 per provider a month, for up to 5 locations, with SMS reminders and calendar sync.
- **Group**: custom pricing for 10 or more providers, with shared calendars, SSO and a named account manager.

## Billing
- Annual plans get 15% off the monthly price.
- SMS beyond 500 messages per provider a month costs $0.02 each.
- Every plan starts with a 14-day free trial, no card needed.

Discounts beyond these follow @[page:p-discounts].`,
		questions: ["How much is the Clinic plan?", "Is there a discount for paying annually?", "How long is the free trial?"],
	},

	// ── People ──────────────────────────────────────────────────────────────────────────────────
	{
		id: "p-onboarding",
		title: "New hire onboarding",
		icon: "👋",
		parent: "p-people",
		author: "ana",
		owner: "ana",
		kind: "wiki",
		created: "2026-02-25T10:00:00.000Z",
		edited: "2026-11-19T11:00:00.000Z",
		verified: { by: "ana", at: "2026-11-19T11:00:00.000Z", until: "2027-03-01T00:00:00.000Z" },
		body: `Welcome to Oakline. Your first month is for learning, not shipping fast.

## Before day one
Your laptop arrives at least 2 working days before you start, and your manager picks an onboarding buddy for you.

## First day
- [ ] Join the welcome call at 9:30 Pacific with @[person:ana].
- [ ] Set up your password manager and hardware key (@[page:p-security]).
- [ ] Add your photo and time zone to your team chat profile.
- [ ] Have lunch with your buddy; it's on us.

## First week
- [ ] Read the @[page:p-handbook].
- [ ] Finish security training.
- [ ] Meet your manager to agree on 30-day goals.
- [ ] Watch a recorded customer call from @[page:p-research].

## First month
- [ ] Meet one person from each team.
- [ ] Sit in on two customer calls.
- [ ] Have a 30-day check-in with your manager and with People.

> [!NOTE]
> Engineers also follow @[page:p-eng-onboarding].`,
		questions: ["What do I do on my first day?", "When does my laptop arrive?", "Who is my onboarding buddy?"],
	},
	{
		id: "p-hiring",
		title: "Hiring process",
		icon: "🧑‍💼",
		parent: "p-people",
		author: "grace",
		owner: "grace",
		kind: "wiki",
		created: "2026-03-04T10:00:00.000Z",
		edited: "2026-10-15T15:00:00.000Z",
		body: `How we go from an open role to an offer, in about 4 weeks.

## Opening a role
1. The hiring manager writes the role description and gets budget approval from @[person:jonas].
2. @[person:grace] posts it and sets up the interview plan.

## Stages
1. Recruiter screen, 30 minutes.
2. Hiring manager call, 45 minutes.
3. Work sample: a take-home of no more than 3 hours, or a paired session.
4. Final round: three 45-minute interviews on the same day.
5. Debrief within 24 hours, then a decision.

## Referrals
Referral bonuses are $3,000, paid after the new hire's 90th day. Submit referrals in #hiring with a line on how you know them.

> [!NOTE]
> Candidates hear back within 5 working days at every stage, even when it's a no.`,
		questions: ["How much is the referral bonus?", "How long does hiring take?", "What are the interview stages?"],
	},
	{
		id: "p-interviews",
		title: "Interview guide",
		icon: "🎙️",
		parent: "p-people",
		author: "grace",
		created: "2026-03-06T10:00:00.000Z",
		edited: "2026-09-08T10:00:00.000Z",
		body: `Good interviews are fair, structured and kind.

## Before
- Read the role's scorecard and your assigned focus area.
- Don't read other interviewers' feedback until you've submitted yours.

## During
- Spend the first 5 minutes on introductions and the last 5 on the candidate's questions.
- Ask the same core questions to every candidate for the role.
- Never ask about age, family plans, health or religion.

## After
Submit written feedback within 24 hours, with a clear hire or no-hire. Feedback says what you saw, not how you felt.`,
		questions: ["How soon do I submit interview feedback?"],
	},
	{
		id: "p-levels",
		title: "Career levels",
		icon: "🪜",
		parent: "p-people",
		author: "ana",
		created: "2026-04-01T10:00:00.000Z",
		edited: "2026-08-28T10:00:00.000Z",
		body: `Every role has a level from L1 to L6. Levels set your pay band and what we expect of you.

- **L1**: learning the job, with close guidance.
- **L2**: owns well-defined tasks on their own.
- **L3**: owns a feature or account end to end.
- **L4**: leads projects across a team and mentors others.
- **L5**: shapes the direction of a whole area.
- **L6**: shapes the direction of the company.

Managers and individual contributors share the same levels and bands.

## Promotions
Promotions happen in the review cycle (see @[page:p-reviews]), when you've worked at the next level for at least 6 months.`,
		questions: ["How many levels are there?", "When can I get promoted?"],
	},
	{
		id: "p-reviews",
		title: "Performance reviews",
		icon: "📝",
		parent: "p-people",
		author: "ana",
		created: "2026-04-05T10:00:00.000Z",
		edited: "2026-10-12T09:00:00.000Z",
		body: `We review performance twice a year, in April and October.

## Steps
1. Write a self-review: what you did, what you learned, what's next. One page is enough.
2. Pick two peers; they write short feedback.
3. Your manager writes a review and meets you to talk about it.
4. Calibration across teams sets ratings and promotions.

## Pay
Pay changes from a review take effect on the next pay date, May 25 or November 25.

> [!NOTE]
> The October cycle ran from October 12 to October 30; results went out November 13.`,
		questions: ["When are performance reviews?", "When do raises take effect?"],
	},
	{
		id: "p-payroll",
		title: "Payroll and pay dates",
		icon: "💵",
		parent: "p-people",
		author: "jonas",
		created: "2026-02-26T10:00:00.000Z",
		edited: "2026-11-20T14:00:00.000Z",
		body: `Everyone is paid monthly through the payroll provider.

## Pay dates
- You're paid on the 25th of each month.
- If the 25th falls on a weekend or holiday, you're paid on the working day before.
- In December, pay goes out early, on December 18.

## Expenses and stipends
Expenses approved by the 15th are paid with that month's salary; anything later goes into the next month (@[page:p-expenses]). On-call stipends and the internet allowance are paid the same way.

## Payslips and changes
- Payslips are in the payroll provider by the 23rd.
- To change your bank details, update them before the 10th to take effect that month.
- Questions go to payroll@oakline.example or @[person:jonas].`,
		questions: ["When is payday?", "When is the December pay date?", "How do I change my bank details?"],
	},
	{
		id: "p-perks",
		title: "Perks",
		icon: "🎁",
		parent: "p-people",
		author: "ana",
		created: "2026-03-18T10:00:00.000Z",
		edited: "2026-09-15T10:00:00.000Z",
		body: `Small things that make work better.

- **Learning budget**: $1,000 a year for books, courses and conferences; ask your manager, no Finance approval needed.
- **Wellness**: $50 a month toward a gym, classes or therapy apps, paid with salary.
- **Office lunch**: lunch is catered on Tuesdays and Thursdays in Portland.
- **Team weeks**: each team meets in person once a year, fully paid.
- **Work anniversary**: an extra week off at your 4-year anniversary.`,
		questions: ["How much is the learning budget?", "Is there a wellness stipend?"],
	},
	{
		id: "p-offboarding",
		title: "Offboarding",
		icon: "🚪",
		parent: "p-people",
		author: "ana",
		created: "2026-03-22T10:00:00.000Z",
		edited: "2026-07-14T10:00:00.000Z",
		body: `When someone leaves, we want it to be clean, kind and secure.

## Notice
We ask for 4 weeks' notice for managers and 2 weeks for everyone else.

## Last week
- [ ] Hand over your work in a page your manager can find.
- [ ] Transfer ownership of any wiki pages you own.
- [ ] Have an exit chat with @[person:ana].

## Last day
- [ ] Return your laptop and hardware key with the prepaid box People sends.
- [ ] Access to all systems ends at 17:00 local time.

Unused PTO is paid out in your final paycheck where the law requires it.`,
		questions: ["How much notice do I need to give?", "Do I return my laptop?"],
	},
	{
		id: "p-wellbeing",
		title: "Wellbeing",
		icon: "🧘",
		parent: "p-people",
		author: "ana",
		created: "2026-05-12T10:00:00.000Z",
		edited: "2026-10-10T10:00:00.000Z",
		body: `Taking care of yourself is part of doing good work.

- Everyone gets 8 free, confidential counselling sessions a year through our assistance program.
- Meeting-free Fridays: no internal meetings on Fridays, except incidents.
- After a hard on-call week, take a recovery day; tell your manager, no approval needed.

> [!NOTE]
> If you're struggling, talk to your manager or @[person:ana]. You won't be judged for it.`,
		questions: ["How many counselling sessions do I get?", "Are there meeting-free days?"],
	},

	// ── Sales ───────────────────────────────────────────────────────────────────────────────────
	{
		id: "p-accounts",
		title: "Customer accounts",
		icon: "🤝",
		parent: "p-sales",
		author: "sam",
		created: "2026-04-08T10:00:00.000Z",
		edited: "2026-11-22T12:00:00.000Z",
		database: { id: "accounts", schema: "accounts", title: "Accounts" },
		body: `Every clinic we're selling to or serving, with its owner and stage. Update the stage the same day it changes.

@[database]

Each account has one owner; ask them before contacting the clinic.`,
		questions: ["Who owns an account?"],
	},
	{
		id: "p-playbook",
		title: "Sales playbook",
		icon: "📗",
		parent: "p-sales",
		author: "sam",
		owner: "sam",
		kind: "wiki",
		created: "2026-03-14T10:00:00.000Z",
		edited: "2026-11-09T16:30:00.000Z",
		verified: { by: "sam", at: "2026-11-09T16:30:00.000Z", until: "2027-01-15T00:00:00.000Z" },
		body: `How we sell to clinics, from first call to signed contract.

## Who we sell to
Clinics with 3 to 50 providers that book most visits by phone today. Our best fit is physical therapy, dental and family medicine.

## Stages
1. **Discovery**: a 30-minute call to learn how they book today and what it costs them.
2. **Demo**: a tailored 45-minute demo; see @[page:p-demo].
3. **Trial**: a 14-day trial with their real calendar, with a check-in on day 3.
4. **Proposal**: pricing from @[page:p-pricing], discounts per @[page:p-discounts].
5. **Closed**: signed contract, handed to onboarding within 1 working day.

## Rules
- Log every call in the account within 24 hours.
- Group practices with 10 or more providers always get a security review; see @[page:p-security-review].
- Average sales cycle is 23 days for single clinics and 61 days for group practices.`,
		questions: ["What are the sales stages?", "How long is the sales cycle?", "Who is our ideal customer?"],
	},
	{
		id: "p-discounts",
		title: "Discount approvals",
		icon: "💸",
		parent: "p-sales",
		author: "sam",
		owner: "sam",
		kind: "wiki",
		created: "2026-03-16T10:00:00.000Z",
		edited: "2026-11-24T10:15:00.000Z",
		verified: { by: "sam", at: "2026-11-24T10:15:00.000Z", until: "2027-02-28T00:00:00.000Z" },
		body: `Discounts are for winning the right customers, not for closing faster.

## Who can approve
- Account executives can give up to 10% off list price without approval.
- Discounts from 10% to 20% need approval from @[person:sam].
- Anything over 20%, or free months, needs both @[person:sam] and @[person:jonas].

## What we trade for a discount
- A 2-year or 3-year contract.
- Annual upfront payment (already 15% off; see @[page:p-pricing]).
- A case study or reference call.

> [!NOTE]
> Discounts end at renewal unless the contract says otherwise; flag this in the proposal.

Request approval in #deal-desk with the account, the discount and what we get for it.`,
		questions: ["How much discount can I give without approval?", "Who approves discounts over 20%?"],
	},
	{
		id: "p-objections",
		title: "Handling objections",
		icon: "🛡️",
		parent: "p-sales",
		author: "lena",
		created: "2026-05-06T10:00:00.000Z",
		edited: "2026-10-28T10:00:00.000Z",
		body: `What clinics say, and what we've found works.

## "It's too expensive."
Show them the math: a clinic with 6 providers loses about $4,000 a month to no-shows, and our reminders cut no-shows by a third on average.

## "Our staff won't learn something new."
Most front desks are booking on their own within 2 days, and onboarding is included in every plan.

## "We already have a calendar."
We sync both ways with their existing calendar every 2 minutes, so nobody has to switch overnight.

## "Is patient data safe?"
Yes; send the security pack and offer a call with @[person:priya]. See @[page:p-security-review].`,
		questions: ["What do I say when a clinic says it's too expensive?"],
	},
	{
		id: "p-demo",
		title: "Demo script",
		icon: "🎬",
		parent: "p-sales",
		author: "lena",
		created: "2026-05-08T10:00:00.000Z",
		edited: "2026-09-29T10:00:00.000Z",
		body: `A 45-minute demo, built around their worst day.

1. **Their day (5 min)**: repeat back what you learned in discovery.
2. **Booking (10 min)**: book, move and cancel an appointment in under a minute each.
3. **Reminders (10 min)**: show a reminder going out and a patient confirming by text.
4. **Their setup (10 min)**: show their locations and providers, pre-loaded in the demo clinic.
5. **Next steps (10 min)**: agree on a trial start date before you hang up.

> [!NOTE]
> Use the demo clinic, never a real customer's account, even with permission.`,
		questions: ["How long is a demo?", "Can I demo with a real customer account?"],
	},
	{
		id: "p-renewals",
		title: "Renewals",
		icon: "🔁",
		parent: "p-sales",
		author: "lena",
		created: "2026-06-02T10:00:00.000Z",
		edited: "2026-11-28T15:45:00.000Z",
		body: `Keeping a clinic is cheaper than winning a new one.

## Timeline
- 90 days before renewal: the account owner checks usage and books a review call.
- 60 days before: send the renewal proposal.
- 30 days before: escalate to @[person:sam] if it isn't signed.

## Price changes
List price increases apply at renewal and are capped at 7% a year for existing customers.

## Risk signals
- Weekly bookings fall by more than 25% over a month.
- The clinic's main contact leaves.
- Support tickets double in a month.

## Open items
- [ ] @[person:freya] to confirm whether shared calendars will be in the Group plan, for the three group renewals in January.
- [ ] @[person:lena] to update renewal dates in @[page:p-accounts].`,
		questions: ["When do we start working on a renewal?", "How much can prices go up at renewal?"],
	},
	{
		id: "p-comp",
		title: "Sales compensation",
		icon: "💰",
		parent: "p-sales",
		author: "sam",
		created: "2026-02-28T10:00:00.000Z",
		edited: "2026-08-04T10:00:00.000Z",
		body: `How account executives are paid. Plans for 2027 go out by January 10.

- Pay is split 50/50 between base salary and variable pay at target.
- Commission is paid quarterly, on the payday after the quarter closes.
- Above 100% of quota, the commission rate rises to 1.5 times.
- Deals that churn within 90 days are clawed back.
- Multi-year contracts pay commission on the first year only, plus a 5% bonus.

Questions go to @[person:sam] or @[person:jonas].`,
		questions: ["When is commission paid?", "What happens above 100% of quota?"],
	},
	{
		id: "p-security-review",
		title: "Security questionnaires",
		icon: "🛡",
		parent: "p-sales",
		author: "priya",
		created: "2026-06-10T10:00:00.000Z",
		edited: "2026-10-20T10:00:00.000Z",
		body: `Larger clinics send a security questionnaire before they sign.

1. Send the standard security pack first; it answers about 80% of questions.
2. Paste remaining questions into a page under the account and tag @[person:priya].
3. Expect answers within 5 working days.

## Facts we're asked most
- Data is encrypted at rest and in transit.
- Data is stored in the US only.
- We complete an independent security audit every year; the last one finished in August 2026.
- Backups are kept for 35 days.`,
		questions: ["How long do security questionnaires take?", "Where is customer data stored?"],
	},

	// ── Private ─────────────────────────────────────────────────────────────────────────────────
	{
		id: "p-weekly",
		title: "Weekly notes",
		icon: "🌱",
		section: "private",
		author: "freya",
		created: "2026-06-01T08:00:00.000Z",
		edited: "2026-11-30T13:10:00.000Z",
		body: `## Week of November 30
- Finish the 2027 strategy draft for the December all-hands @[date:2026-12-11].
- Confirm the customer email for the SMS delay, @[page:p-pm-sms] @[reminder:2026-11-30T12:00:00.000Z]
- Answer @[person:theo] on cross-location reports in @[page:p-rfc-tenancy].
- Re-verify @[page:p-expenses] before it expires on Friday.

## Week of November 23
- Reviewed roadmap Q1 with Theo and Iris.
- Two group practice calls with @[person:sam]; both want shared calendars first.`,
	},
	{
		id: "p-reading",
		title: "Reading list",
		icon: "📌",
		section: "private",
		author: "freya",
		created: "2026-06-03T08:00:00.000Z",
		edited: "2026-10-26T20:00:00.000Z",
		body: `- [x] The writing guide Iris recommended
- [ ] The customer interview notes Sam shared in #sales
- [ ] Last year's churn analysis from Jonas
- [ ] Notes from the Harbor Family Dental interview (@[page:p-int-harbor])`,
	},
	{
		id: "p-1on1",
		title: "1:1 with Theo",
		icon: "☕",
		database: { id: "theo-tasks", schema: "tasks", title: "Theo’s launch tasks" },
		section: "private",
		author: "freya",
		created: "2026-07-07T16:00:00.000Z",
		edited: "2026-11-24T17:00:00.000Z",
		body: `Every other Tuesday at 15:00.

@[synced:freeze]
> [!NOTE]
> Deploy freeze from December 21 to January 2: hotfixes only, each with Theo’s sign-off.
@[/synced]

@[database]

## November 24
- SMS delay: backoff fix due December 6; Kofi owns it.
- Shared calendars RFC: decision slipped a week; we agreed reports are out of the first release.
- Hiring: two backend offers out.

## November 10
- Deploy freeze dates confirmed: December 21 to January 2.
- Theo wants a staging dataset the size of production before Q1.`,
	},
	// ── Teamspaces Freya isn't in ───────────────────────────────────────────────────────────────
	{
		id: "p-design",
		title: "Design",
		icon: "🎨",
		section: "workspace",
		author: "iris",
		created: "2026-03-02T09:00:00.000Z",
		edited: "2026-11-18T15:00:00.000Z",
		body: `How the product looks, reads and feels.

- @[page:p-crit]`,
	},
	{
		id: "p-crit",
		title: "Design critique",
		icon: "🖍️",
		parent: "p-design",
		author: "iris",
		created: "2026-05-11T10:00:00.000Z",
		edited: "2026-11-27T11:00:00.000Z",
		body: `Thursdays at 14:00. Bring work in progress, not finished work.

## Ground rules
- Say what the design is for before showing it.
- Feedback names the problem, not the fix.`,
	},
	{
		id: "p-finance",
		title: "Finance",
		icon: "🧾",
		section: "workspace",
		author: "jonas",
		created: "2026-02-10T09:00:00.000Z",
		edited: "2026-11-20T16:00:00.000Z",
		body: `Budgets, forecasts and the month-end close.

- @[page:p-budget]`,
	},
	{
		id: "p-budget",
		title: "Budget 2027",
		icon: "📊",
		parent: "p-finance",
		author: "jonas",
		created: "2026-09-01T09:00:00.000Z",
		edited: "2026-11-28T10:00:00.000Z",
		body: `Draft budget for 2027, by team. Numbers lock on December 15.`,
	},
]
