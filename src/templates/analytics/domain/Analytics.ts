import { Query } from "effect/ui"
import { Schema } from "effect"
import { ApiKey, BillingPlan, Invoice } from "../../../domain/Saas.ts"
import { DateRange } from "../../../dates/DateMath.ts"
import { Member, PendingInvitation } from "../../../Members.core.ts"

// The analytics app's nouns. Every report is asked for with a period and a segment (filters on a
// few dimensions, such as Country is Germany and Device is Mobile), and answers with the period's
// numbers beside the period before, so every number can say how it changed. Users and events are the
// raw material behind the reports.

export const Dimension = /* @__PURE__ */ Schema.Literals(["country", "device", "source", "plan"])
export type Dimension = typeof Dimension.Type

/** One filter: a dimension and the values it keeps. */
export const SegmentFilter = /* @__PURE__ */ Schema.Struct({ dimension: Dimension, values: Schema.Array(Schema.String) })
export type SegmentFilter = typeof SegmentFilter.Type
export const Segment = /* @__PURE__ */ Schema.Array(SegmentFilter)
export type Segment = typeof Segment.Type

/** The values each dimension takes, in the order pickers list them. */
export const dimensions: ReadonlyArray<{ readonly id: Dimension; readonly label: string; readonly values: ReadonlyArray<string> }> = [
	{ id: "country", label: "Country", values: ["United States", "United Kingdom", "Germany", "India", "Canada", "France", "Brazil", "Japan", "Australia", "Other"] },
	{ id: "device", label: "Device", values: ["Desktop", "Mobile", "Tablet"] },
	{ id: "source", label: "Source", values: ["Search", "Direct", "Referral", "Social", "Email", "Ads"] },
	{ id: "plan", label: "Plan", values: ["Free", "Pro", "Team"] },
]
export const dimensionLabel = (id: Dimension) => dimensions.find((d) => d.id === id)?.label ?? id

/** What a report is asked for. */
export const ReportArgs = /* @__PURE__ */ Schema.Struct({ range: DateRange, segment: Segment })
export type ReportArgs = typeof ReportArgs.Type

export const Day = /* @__PURE__ */ Schema.Struct({
	date: Schema.String,
	visitors: Schema.Number,
	active: Schema.Number,
	signups: Schema.Number,
	revenue: Schema.Number,
})
export type Day = typeof Day.Type

export const Totals = /* @__PURE__ */ Schema.Struct({
	visitors: Schema.Number,
	/** average daily active users */
	active: Schema.Number,
	signups: Schema.Number,
	revenue: Schema.Number,
	/** signups per visitor */
	conversion: Schema.Number,
})
export type Totals = typeof Totals.Type

export const PageRow = /* @__PURE__ */ Schema.Struct({ path: Schema.String, views: Schema.Number, visitors: Schema.Number, bounce: Schema.Number })
export const SourceRow = /* @__PURE__ */ Schema.Struct({ source: Schema.String, visitors: Schema.Number, signups: Schema.Number, conversion: Schema.Number, change: Schema.NullOr(Schema.Number) })
export type SourceRow = typeof SourceRow.Type

export const Overview = /* @__PURE__ */ Schema.Struct({
	/** the project has sent at least one event */
	hasData: Schema.Boolean,
	days: Schema.Array(Day),
	/** the period before, day by day, aligned with `days` */
	previous: Schema.Array(Day),
	totals: Totals,
	previousTotals: Totals,
	pages: Schema.Array(PageRow),
	sources: Schema.Array(SourceRow),
})
export type Overview = typeof Overview.Type

export const FunnelStep = /* @__PURE__ */ Schema.Struct({ id: Schema.String, label: Schema.String, users: Schema.Number })
export const Cohort = /* @__PURE__ */ Schema.Struct({
	/** the week's first day */
	week: Schema.String,
	users: Schema.Number,
	/** the share still active in each week after signing up; week 0 is 1 */
	retained: Schema.Array(Schema.NullOr(Schema.Number)),
})
export type Cohort = typeof Cohort.Type
export const Funnels = /* @__PURE__ */ Schema.Struct({ steps: Schema.Array(FunnelStep), previous: Schema.Array(FunnelStep), cohorts: Schema.Array(Cohort) })
export type Funnels = typeof Funnels.Type

export const Plan = /* @__PURE__ */ Schema.Literals(["Free", "Pro", "Team"])
export const User = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	email: Schema.String,
	country: Schema.String,
	device: Schema.String,
	source: Schema.String,
	plan: Plan,
	signedUp: Schema.String,
	lastSeen: Schema.String,
	sessions: Schema.Number,
	events: Schema.Number,
	/** what they've paid, in dollars */
	revenue: Schema.Number,
})
export type User = typeof User.Type

export const UsersPage = /* @__PURE__ */ Schema.Struct({ rows: Schema.Array(User), total: Schema.Number })
export type UsersPage = typeof UsersPage.Type

export const UsersArgs = /* @__PURE__ */ Schema.Struct({ query: Schema.String, page: Schema.Number, pageSize: Schema.Number, segment: Segment, sort: Schema.Literals(["lastSeen", "signedUp", "revenue", "events"]) })
export type UsersArgs = typeof UsersArgs.Type

export const Occurrence = /* @__PURE__ */ Schema.Struct({ id: Schema.String, event: Schema.String, at: Schema.String, user: Schema.String, userName: Schema.String, detail: Schema.String })
export type Occurrence = typeof Occurrence.Type

export const UserDetail = /* @__PURE__ */ Schema.Struct({
	user: User,
	/** sessions a day over the last four weeks, oldest first */
	activity: Schema.Array(Schema.Number),
	/** newest first */
	recent: Schema.Array(Occurrence),
})
export type UserDetail = typeof UserDetail.Type

export const EventSummary = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	description: Schema.String,
	count: Schema.Number,
	previous: Schema.Number,
	users: Schema.Number,
	/** a count per day in the period */
	trend: Schema.Array(Schema.Number),
})
export type EventSummary = typeof EventSummary.Type

export const EventDetail = /* @__PURE__ */ Schema.Struct({
	summary: EventSummary,
	days: Schema.Array(Schema.Struct({ date: Schema.String, count: Schema.Number, previous: Schema.Number })),
	breakdown: Schema.Array(Schema.Struct({ dimension: Dimension, rows: Schema.Array(Schema.Struct({ value: Schema.String, count: Schema.Number })) })),
	recent: Schema.Array(Occurrence),
})
export type EventDetail = typeof EventDetail.Type

export class AnalyticsNotFound extends Schema.TaggedError<AnalyticsNotFound>()("AnalyticsNotFound", { what: Schema.String }) {}
export class AnalyticsRefused extends Schema.TaggedError<AnalyticsRefused>()("AnalyticsRefused", { reason: Schema.String }) {}

/** Every report carries this tag; a new event invalidates it. */
export const ReportsTag = Query.Tag("analytics/reports")
export const SettingsTag = Query.Tag("analytics/settings")

export const Workspace = /* @__PURE__ */ Schema.Struct({
	members: Schema.Array(Member),
	invitations: Schema.Array(PendingInvitation),
	keys: Schema.Array(ApiKey),
	plan: BillingPlan,
	invoices: Schema.Array(Invoice),
	/** events this month, against the plan's limit */
	eventsThisMonth: Schema.Number,
})
export type Workspace = typeof Workspace.Type

/** The person using the app. With sign-in, this comes from the session. */
export const me = { id: "sienna", name: "Sienna Marsh", email: "sienna@larkspur.studio", meta: "Larkspur · Owner" } as const

/** The product being measured. */
export const project = { name: "Larkspur", key: "lk_live_3f9a51c2" } as const

/** The segment keeping just these values of a dimension, in its place; no values drops it. */
export const segmentOf = (segment: Segment, dimension: Dimension, values: ReadonlyArray<string>): Segment =>
	values.length === 0
		? segment.filter((f) => f.dimension !== dimension)
		: segment.some((f) => f.dimension === dimension)
			? segment.map((f) => (f.dimension === dimension ? { dimension, values } : f))
			: [...segment, { dimension, values }]

/** The segment with one value of a dimension turned on or off; a dimension with no values left goes. */
export const segmentWith = (segment: Segment, dimension: Dimension, value: string, on: boolean): Segment => {
	const current = segment.find((f) => f.dimension === dimension)
	const values = on ? [...new Set([...(current?.values ?? []), value])] : (current?.values ?? []).filter((v) => v !== value)
	const rest = segment.filter((f) => f.dimension !== dimension)
	return values.length === 0 ? rest : current === undefined ? [...rest, { dimension, values }] : segment.map((f) => (f.dimension === dimension ? { dimension, values } : f))
}
