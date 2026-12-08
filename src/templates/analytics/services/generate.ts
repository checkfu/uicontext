import { addDays, type DateRange, epochDay, previousPeriod, startOfWeek, weekdayOf } from "../../../dates/DateMath.ts"
import type { Cohort, Day, Dimension, EventDetail, EventSummary, Funnels, Occurrence, Overview, Segment, Totals, User, UserDetail } from "../domain/Analytics.ts"
import { dimensions } from "../domain/Analytics.ts"

// The sample project's numbers, made up but steady: every figure is a fixed function of how many
// days before today it falls, so a day reads the same on every load, a week has its weekend dip, the
// year grows, and narrowing to a segment takes that segment's share. Nothing is random.

/** A fixed number in [0, 1) for `n`. */
const unit = (n: number) => {
	const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453
	return x - Math.floor(x)
}
const hash = (text: string) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 100_003, 7)

/** Each value's share of the whole, per dimension. */
const shares: Record<Dimension, Readonly<Record<string, number>>> = {
	country: { "United States": 0.34, "United Kingdom": 0.1, Germany: 0.09, India: 0.08, Canada: 0.06, France: 0.05, Brazil: 0.05, Japan: 0.04, Australia: 0.04, Other: 0.15 },
	device: { Desktop: 0.58, Mobile: 0.36, Tablet: 0.06 },
	source: { Search: 0.38, Direct: 0.24, Referral: 0.12, Social: 0.1, Email: 0.08, Ads: 0.08 },
	plan: { Free: 0.72, Pro: 0.2, Team: 0.08 },
}
/** How much more often visitors from each source sign up, against the average. */
const sourceLift: Readonly<Record<string, number>> = { Search: 1.05, Direct: 1.3, Referral: 1.6, Social: 0.6, Email: 1.4, Ads: 0.7 }
/** Revenue comes from paid plans only. */
const revenueShare: Readonly<Record<string, number>> = { Free: 0, Pro: 0.52, Team: 0.48 }

/** The share of traffic a segment keeps on day `k`: each filter's values summed, the filters multiplied. */
const segmentShare = (segment: Segment, k: number, revenue = false) =>
	segment.reduce((product, filter) => {
		const table = revenue && filter.dimension === "plan" ? revenueShare : shares[filter.dimension]
		const sum = filter.values.reduce((s, v) => s + (table[v] ?? 0) * (1 + 0.12 * (unit(k * 31 + hash(v)) - 0.5)), 0)
		return product * Math.min(1, sum)
	}, 1)

const conversionLift = (segment: Segment) => {
	const source = segment.find((f) => f.dimension === "source")
	if (source === undefined || source.values.length === 0) return 1
	const total = source.values.reduce((s, v) => s + (shares.source[v] ?? 0), 0)
	return total === 0 ? 1 : source.values.reduce((s, v) => s + (shares.source[v] ?? 0) * (sourceLift[v] ?? 1), 0) / total
}

/** One day's numbers, `k` days before `today`. */
const dayOf = (date: string, today: string, segment: Segment): Day => {
	const k = epochDay(today) - epochDay(date)
	if (k < 0) return { date, visitors: 0, active: 0, signups: 0, revenue: 0 }
	const weekday = weekdayOf(date)
	const weekend = weekday === 0 || weekday === 6 ? 0.68 : 1
	const growth = Math.pow(1.0016, -k)
	// a launch spike five weeks ago, so the year isn't a smooth line
	const spike = k >= 34 && k <= 36 ? 1.9 - Math.abs(k - 35) * 0.35 : 1
	// each figure moves its own way, so the overview's sparklines don't share one shape: visitors dip
	// on weekends, signups jump day to day, active users barely move, and revenue climbs with a few
	// big days when a team takes a yearly plan
	const visitors = Math.round(5200 * growth * weekend * spike * (0.9 + 0.2 * unit(k)) * segmentShare(segment, k))
	const signups = Math.round(visitors * 0.031 * conversionLift(segment) * (0.6 + 0.8 * unit(k + 1000)))
	const active = Math.round(2600 * Math.pow(1.004, -k) * (weekend === 1 ? 1 : 0.95) * (0.97 + 0.06 * unit(k + 2000)) * segmentShare(segment, k))
	const yearly = unit(k + 4000) > 0.86 ? 2.1 : 1
	const revenue = Math.round(2700 * Math.pow(1.006, -k) * (0.9 + 0.2 * unit(k + 3000)) * yearly * segmentShare(segment, k, true) * (weekend === 1 ? 1 : 0.85))
	return { date, visitors, active, signups, revenue }
}

const daysOf = (range: DateRange, today: string, segment: Segment, live: boolean): ReadonlyArray<Day> => {
	const out: Array<Day> = []
	for (let d = range.start; d <= range.end; d = addDays(d, 1)) out.push(live ? dayOf(d, today, segment) : { date: d, visitors: 0, active: 0, signups: 0, revenue: 0 })
	return out
}

const totalsOf = (days: ReadonlyArray<Day>): Totals => {
	const sum = (key: "visitors" | "signups" | "revenue" | "active") => days.reduce((s, d) => s + d[key], 0)
	const visitors = sum("visitors")
	return { visitors, signups: sum("signups"), revenue: sum("revenue"), active: days.length === 0 ? 0 : Math.round(sum("active") / days.length), conversion: visitors === 0 ? 0 : sum("signups") / visitors }
}

const pages = [
	["/", 0.31, 0.38], ["/pricing", 0.12, 0.29], ["/features", 0.09, 0.41], ["/blog/running-remote-retros", 0.08, 0.66], ["/signup", 0.07, 0.12],
	["/docs/getting-started", 0.06, 0.33], ["/templates", 0.05, 0.36], ["/changelog", 0.04, 0.52], ["/blog/async-standups-that-work", 0.04, 0.71], ["/integrations", 0.03, 0.44],
] as const

/** How a day's traffic spreads over its hours: quiet at night, busiest mid-afternoon. */
const hourWeights = Array.from({ length: 24 }, (_, h) => 0.25 + Math.exp(-((h - 15) ** 2) / 18) + 0.4 * Math.exp(-((h - 10) ** 2) / 8))
const hourTotal = hourWeights.reduce((a, b) => a + b, 0)

/** One day as 24 hours, for a report on a single day. */
const hoursOf = (day: Day): ReadonlyArray<Day> => hourWeights.map((w, h) => {
	const share = w / hourTotal
	return {
		date: `${day.date}T${String(h).padStart(2, "0")}:00:00.000Z`,
		visitors: Math.round(day.visitors * share), signups: Math.round(day.signups * share), revenue: Math.round(day.revenue * share),
		active: Math.round(day.active * share * 6),
	}
})

export const overviewOf = (range: DateRange, today: string, segment: Segment, live: boolean): Overview => {
	const wholeDays = daysOf(range, today, segment, live)
	const previousDays = daysOf(previousPeriod(range), today, segment, live)
	const totals = totalsOf(wholeDays)
	const previousTotals = totalsOf(previousDays)
	// a single day reads by the hour
	const single = range.start === range.end
	const days = single ? wholeDays.flatMap(hoursOf) : wholeDays
	const previous = single ? previousDays.flatMap(hoursOf) : previousDays
	const sourceFilter = segment.find((f) => f.dimension === "source")
	const others = segment.filter((f) => f.dimension !== "source")
	const sources = dimensions.find((d) => d.id === "source")!.values
		.filter((s) => sourceFilter === undefined || sourceFilter.values.includes(s))
		.map((source) => {
			const now = totalsOf(daysOf(range, today, [...others, { dimension: "source", values: [source] }], live))
			const before = totalsOf(daysOf(previousPeriod(range), today, [...others, { dimension: "source", values: [source] }], live))
			return { source, visitors: now.visitors, signups: now.signups, conversion: now.conversion, change: before.visitors === 0 ? null : (now.visitors - before.visitors) / before.visitors }
		})
		.sort((a, b) => b.visitors - a.visitors)
	return {
		hasData: live,
		days,
		previous,
		totals,
		previousTotals,
		pages: live ? pages.map(([path, share, bounce]) => ({ path, views: Math.round(totals.visitors * share * 1.7), visitors: Math.round(totals.visitors * share), bounce })) : [],
		sources: live ? sources : [],
	}
}

export const funnelsOf = (range: DateRange, today: string, segment: Segment, live: boolean): Funnels => {
	const steps = (days: ReadonlyArray<Day>) => {
		const t = totalsOf(days)
		return [
			{ id: "visited", label: "Visited the site", users: t.visitors },
			{ id: "signed-up", label: "Signed up", users: t.signups },
			{ id: "project", label: "Created a project", users: Math.round(t.signups * 0.63) },
			{ id: "invited", label: "Invited a teammate", users: Math.round(t.signups * 0.34) },
			{ id: "upgraded", label: "Upgraded to a paid plan", users: Math.round(t.signups * 0.118) },
		]
	}
	const lastWeek = startOfWeek(range.end, 1)
	const cohorts: Array<Cohort> = []
	for (let w = 7; w >= 0; w--) {
		const week = addDays(lastWeek, -7 * w)
		const users = totalsOf(daysOf({ start: week, end: addDays(week, 6) }, today, segment, live)).signups
		const retained = Array.from({ length: 8 }, (_, after) => {
			if (after > w) return null
			if (after === 0) return users === 0 ? null : 1
			const k = epochDay(week) + after * 17
			return users === 0 ? null : Math.max(0.05, Math.min(0.95, 0.47 * Math.pow(0.86, after - 1) + 0.05 * (unit(k) - 0.5)))
		})
		cohorts.push({ week, users, retained })
	}
	return { steps: steps(daysOf(range, today, segment, live)), previous: steps(daysOf(previousPeriod(range), today, segment, live)), cohorts: live ? cohorts : [] }
}

// --- users -----------------------------------------------------------------------------------------

const firstNames = ["Adaeze", "Marcus", "Priya", "Lena", "Tomás", "Hiro", "Nadia", "Kofi", "Ines", "Owen", "Mei", "Rafael", "Sanna", "Daniel", "Aisha", "Jonas",
	"Chloé", "Arjun", "Freya", "Mateus", "Yuki", "Elif", "Noah", "Zara", "Lucas", "Amira", "Felix", "Ruth", "Sami", "Iris"]
const lastNames = ["Okafor", "Chen", "Raman", "Fischer", "Ibáñez", "Tanaka", "Haddad", "Mensah", "Moreau", "Price", "Lin", "Costa", "Virtanen", "Weiss",
	"Bello", "Lund", "Martin", "Shah", "Nilsen", "Souza", "Mori", "Kaya", "Brooks", "Qureshi", "Petit", "Farouk", "Hoffmann", "Adler", "Rahman", "Vos"]
const domains = ["northwind.example", "lumenlabs.example", "fieldwork.example", "harbor.example", "copperline.example", "brightside.example", "mail.example", "outpost.example"]

const weighted = (table: Readonly<Record<string, number>>, r: number) => {
	let acc = 0
	for (const [value, share] of Object.entries(table)) {
		acc += share
		if (r < acc) return value
	}
	return Object.keys(table).at(-1)!
}

/** Everyone who has signed up, newest first. */
export const usersOf = (today: string, instant: (iso: string) => string, count: number): ReadonlyArray<User> =>
	Array.from({ length: count }, (_, i) => {
		const first = firstNames[i % firstNames.length]!
		const last = lastNames[(i * 7 + Math.floor(i / firstNames.length)) % lastNames.length]!
		const plan = weighted(shares.plan, unit(i + 50)) as User["plan"]
		const signedUpAgo = Math.floor(i * 0.33 + unit(i + 60) * 3)
		const lastSeenAgo = Math.min(signedUpAgo, Math.floor(unit(i + 70) ** 2.2 * 40))
		const months = Math.max(1, Math.floor(signedUpAgo / 30))
		const sessions = 1 + Math.floor(unit(i + 80) * 90 * (plan === "Free" ? 0.4 : 1))
		return {
			id: `u${i + 1}`,
			name: `${first} ${last}`,
			email: `${first.toLowerCase().normalize("NFD").replace(/[^a-z]/gu, "")}.${last.toLowerCase().normalize("NFD").replace(/[^a-z]/gu, "")}@${domains[i % domains.length]}`,
			country: weighted(shares.country, unit(i + 10)),
			device: weighted(shares.device, unit(i + 20)),
			source: weighted(shares.source, unit(i + 30)),
			plan,
			signedUp: instant(`${addDays(today, -signedUpAgo)}T${String(8 + (i % 10)).padStart(2, "0")}:${String((i * 7) % 60).padStart(2, "0")}:00.000Z`),
			lastSeen: instant(`${addDays(today, -lastSeenAgo)}T${String(lastSeenAgo === 0 ? 6 + (i % 7) : 9 + (i % 9)).padStart(2, "0")}:${String((i * 13) % 60).padStart(2, "0")}:00.000Z`),
			sessions,
			events: sessions * (6 + (i % 9)),
			revenue: plan === "Free" ? 0 : (plan === "Pro" ? 12 : 40) * months * (plan === "Team" ? 1 + (i % 6) : 1),
		}
	})

export const eventCatalog = [
	{ name: "page_view", description: "A page was shown", rate: 1.7 },
	{ name: "signed_up", description: "Someone created an account", rate: 0.031 },
	{ name: "project_created", description: "A project was started", rate: 0.024 },
	{ name: "invite_sent", description: "A teammate was invited", rate: 0.016 },
	{ name: "comment_added", description: "A comment was posted on a board", rate: 0.21 },
	{ name: "export_downloaded", description: "A board was exported as PDF or CSV", rate: 0.019 },
	{ name: "integration_connected", description: "A calendar or chat app was connected", rate: 0.006 },
	{ name: "plan_upgraded", description: "A workspace moved to a paid plan", rate: 0.0037 },
] as const

const eventDays = (name: string, range: DateRange, today: string, segment: Segment, live: boolean) => {
	const event = eventCatalog.find((e) => e.name === name)!
	return daysOf(range, today, segment, live).map((d, i) => Math.round(d.visitors * event.rate * (0.9 + 0.2 * unit(epochDay(d.date) + hash(name) + i))))
}

export const eventsOf = (range: DateRange, today: string, segment: Segment, live: boolean): ReadonlyArray<EventSummary> =>
	eventCatalog.map((event) => {
		const trend = eventDays(event.name, range, today, segment, live)
		const previous = eventDays(event.name, previousPeriod(range), today, segment, live)
		const count = trend.reduce((a, b) => a + b, 0)
		return { name: event.name, description: event.description, count, previous: previous.reduce((a, b) => a + b, 0), users: Math.round(count * (event.name === "page_view" ? 0.31 : 0.82)), trend }
	}).sort((a, b) => b.count - a.count)

const details: Readonly<Record<string, (n: number) => string>> = {
	page_view: (n) => pages[n % pages.length]![0],
	signed_up: (n) => ["Single sign-on", "Email", "Invitation"][n % 3]!,
	project_created: (n) => ["Retro board", "Roadmap", "Blank board", "Weekly planning"][n % 4]!,
	invite_sent: (n) => `${1 + (n % 4)} ${(n % 4) === 0 ? "person" : "people"}`,
	comment_added: (n) => ["on a sticky note", "in a thread", "on a frame"][n % 3]!,
	export_downloaded: (n) => (n % 2 === 0 ? "PDF" : "CSV"),
	integration_connected: (n) => ["Calendar", "Team chat", "Issue tracker"][n % 3]!,
	plan_upgraded: (n) => (n % 3 === 0 ? "Free → Team" : "Free → Pro"),
}

export const occurrencesOf = (users: ReadonlyArray<User>, name: string | null, now: string, count: number, kinds: ReadonlyArray<string> = eventCatalog.map((e) => e.name)): ReadonlyArray<Occurrence> =>
	users.length === 0 ? [] : Array.from({ length: count }, (_, i) => {
		const user = users[(i * 37 + hash(name ?? "")) % Math.min(users.length, 400)]!
		const event = name ?? kinds[(i * 3) % kinds.length]!
		return { id: `${event}-${i}`, event, at: new Date(Date.parse(now) - (i * 7 + (i % 5)) * 61_000).toISOString(), user: user.id, userName: user.name, detail: details[event]?.(i) ?? "" }
	})

export const eventOf = (name: string, range: DateRange, today: string, segment: Segment, live: boolean, users: ReadonlyArray<User>, now: string): EventDetail | null => {
	const summary = eventsOf(range, today, segment, live).find((e) => e.name === name)
	if (summary === undefined) return null
	const current = eventDays(name, range, today, segment, live)
	const before = eventDays(name, previousPeriod(range), today, segment, live)
	return {
		summary,
		days: daysOf(range, today, segment, live).map((d, i) => ({ date: d.date, count: current[i] ?? 0, previous: before[i] ?? 0 })),
		breakdown: (["device", "country", "plan"] as const).map((dimension) => ({
			dimension,
			rows: Object.entries(shares[dimension]).map(([value, share]) => ({ value, count: Math.round(summary.count * share) })).sort((a, b) => b.count - a.count),
		})),
		recent: live ? occurrencesOf(users, name, now, 12) : [],
	}
}

export const userDetailOf = (user: User, now: string): UserDetail => ({
	user,
	activity: Array.from({ length: 28 }, (_, i) => {
		const ago = 27 - i
		const seen = Math.round((Date.parse(now) - Date.parse(user.lastSeen)) / 86_400_000)
		const joined = Math.round((Date.parse(now) - Date.parse(user.signedUp)) / 86_400_000)
		return ago < seen || ago > joined ? 0 : Math.floor(unit(hash(user.id) + i) * Math.min(6, 1 + user.sessions / 15))
	}),
	recent: occurrencesOf([user], null, user.lastSeen, 10, user.plan === "Free" ? ["page_view", "comment_added", "project_created", "export_downloaded", "invite_sent"] : ["page_view", "comment_added", "project_created", "export_downloaded", "invite_sent", "integration_connected"]).map((o) => ({ ...o, user: user.id, userName: user.name })),
})
