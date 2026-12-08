import { Schema } from "effect"
import { formatNumber } from "../../domain/Format.ts"

// What the bots cost: sessions, model requests, tokens and dollars, by bot and by person, over the
// last 7 or 30 days. A request to a model with no known price is counted apart, never as free. Only
// the newest sessions are read; when there were more, the totals say they're partial. The owner
// sees everyone; anyone else sees only their own.

export const UsagePeriod = /* @__PURE__ */ Schema.Literals(["7d", "30d"])
export type UsagePeriod = typeof UsagePeriod.Type

export const usagePeriods: ReadonlyArray<{ readonly value: UsagePeriod; readonly label: string; readonly days: number }> = [
	{ value: "7d", label: "Last 7 days", days: 7 },
	{ value: "30d", label: "Last 30 days", days: 30 },
]

/** One bot's work for one person on one day. */
export const UsageRow = /* @__PURE__ */ Schema.Struct({
	bot: Schema.String,
	/** who asked: the person whose message or routine started the session */
	person: Schema.String,
	/** ISO 8601 day */
	day: Schema.String,
	sessions: Schema.Number,
	requests: Schema.Number,
	tokens: Schema.Number,
	/** dollars, for the requests with a known price */
	cost: Schema.Number,
	/** requests to a model with no known price: left out of `cost` */
	unpriced: Schema.Number,
})
export type UsageRow = typeof UsageRow.Type

export const UsageReport = /* @__PURE__ */ Schema.Struct({
	period: UsagePeriod,
	rows: Schema.Array(UsageRow),
	/** more sessions than were read: the totals count only the newest `sessionLimit` */
	truncated: Schema.Boolean,
	/** everyone's usage, or only the person's own */
	scope: Schema.Literals(["everyone", "mine"]),
})
export type UsageReport = typeof UsageReport.Type

/** How many of the newest sessions a report reads. */
export const sessionLimit = 300

export interface UsageTotal {
	readonly id: string
	readonly sessions: number
	readonly requests: number
	readonly tokens: number
	readonly cost: number
	readonly unpriced: number
}

const add = (id: string, rows: ReadonlyArray<UsageRow>): UsageTotal => ({
	id,
	sessions: rows.reduce((s, r) => s + r.sessions, 0),
	requests: rows.reduce((s, r) => s + r.requests, 0),
	tokens: rows.reduce((s, r) => s + r.tokens, 0),
	cost: Math.round(rows.reduce((s, r) => s + r.cost, 0) * 100) / 100,
	unpriced: rows.reduce((s, r) => s + r.unpriced, 0),
})

/** Everything in a report, added up. */
export const totalOf = (rows: ReadonlyArray<UsageRow>) => add("total", rows)

/** Totals by bot or by person, the costliest first. */
export const totalsBy = (rows: ReadonlyArray<UsageRow>, key: "bot" | "person"): ReadonlyArray<UsageTotal> =>
	[...new Set(rows.map((r) => r[key]))].map((id) => add(id, rows.filter((r) => r[key] === id)))
		.sort((a, b) => b.cost - a.cost || b.tokens - a.tokens || a.id.localeCompare(b.id))

/** "14 requests used a model with no known price, so the cost leaves them out.", or nothing. */
export const unpricedNote = (unpriced: number) =>
	unpriced === 0 ? undefined
		: `${unpriced === 1 ? "1 request" : `${formatNumber(unpriced)} requests`} used a model with no known price, so the cost leaves ${unpriced === 1 ? "it" : "them"} out.`
