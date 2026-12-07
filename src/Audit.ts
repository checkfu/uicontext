import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Actor } from "./domain/Actor.ts"
import { RunStatus } from "./domain/Run.ts"
import { formatTime } from "./domain/Time.ts"
import { Button, ButtonLabel } from "./Button.ts"
import { field } from "./FormControls.ts"
import { Avatar } from "./Glyph.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, space, stroke, weight } from "./tokens.stylex.ts"
import type { Tone } from "./variants.ts"
import { LoadMore } from "./QueryView.ts"
import { EmptyState } from "./States.ts"
import { StatusBadge, VisuallyHidden } from "./StatusBadge.ts"
import { countLabel, labels, localeOf, localeSource, timeZoneOf } from "./Locale.ts"
import { auditLabels } from "./locale/en/audit.ts"

const english = auditLabels
const { t } = labels(english)
type LabelKey = keyof typeof english

// Audit Log: a filterable record of agent and admin actions: when, who (and for whom), what, where,
// and how it ended (succeeded, failed, refused or held, with the reason).
//
// - `AuditLog`: a native <table> with native select filters, "Load more", and an optional action
//   per row ("End session"). Filters are controlled: the app owns the selection, so it can query
//   its server; `filterAudit` does the same in memory when the app has every entry.
//
// Entries are what the app chose to record. Never put request bodies or secrets in them.

/**
 * How an entry's action ended. An action is an execution, so it speaks the run status words; "info"
 * is the one extra: an entry that records a fact (a setting was read, a policy applied) rather than
 * something that ran.
 */
export const AuditStatus = /* @__PURE__ */ Schema.Literals([...RunStatus.literals, "info"])
export type AuditStatus = typeof AuditStatus.Type

export const AuditEntry = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** ISO timestamp */
	at: Schema.String,
	actor: Actor,
	/** the person an agent or routine acted for */
	onBehalfOf: Schema.optional(Actor),
	/** the way in: "MCP", "the API", "a routine" */
	via: Schema.optional(Schema.String),
	/** what happened, as a phrase: "Posted a reply", "Changed the spend limit" */
	action: Schema.String,
	/** a category to filter by: "session", "settings", "network" */
	kind: Schema.optional(Schema.String),
	/** what it acted on */
	target: Schema.optional(Schema.Struct({ label: Schema.String, href: Schema.optional(Schema.String) })),
	/** where: "#design", "Q3 plan", "api.example.com" */
	place: Schema.optional(Schema.String),
	result: Schema.Struct({
		/** held for approval is "waiting" */
		status: AuditStatus,
		/** replaces the default word: "Approved by Ben", "Forwarded" */
		label: Schema.optional(Schema.String),
		/** why: "Outside the allowed hosts", "Over the spend limit" */
		reason: Schema.optional(Schema.String),
	}),
	/** a figure that goes with it: "3 credits", "1.2 s" */
	detail: Schema.optional(Schema.String),
	/** a row action this entry offers, by label ("End session") */
	rowAction: Schema.optional(Schema.String),
})
export type AuditEntry = typeof AuditEntry.Type

export const AuditFilter = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** "Person", "Kind", "Channel", "Outcome" */
	label: Schema.String,
	/** which part of an entry it matches */
	field: Schema.Literals(["actor", "actorKind", "kind", "place", "status"]),
	options: Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String })),
})
export type AuditFilter = typeof AuditFilter.Type

export const AuditLogProps = /* @__PURE__ */ Schema.Struct({
	/** this log's id for agents, unique on the page: "audit-admin" */
	agentId: Schema.optional(Schema.String),
	/** "Activity", "Audit log", "Network events" */
	label: Schema.String,
	/** what happened, newest first: who did what to which target, and when */
	entries: Schema.Array(AuditEntry),
	/** the filters above the log, each a field and its choices */
	filters: Schema.optional(Schema.Array(AuditFilter)),
	/** the chosen value per filter id; "" or absent for all */
	selected: Schema.optional(Schema.Record(Schema.String, Schema.String)),
	/** the search text, controlled: matches who, what, the target, where and the reason */
	query: Schema.optional(Schema.String),
	/** show the search field; its placeholder is `Search the log` unless you give one */
	search: Schema.optional(Schema.Struct({ placeholder: Schema.optional(Schema.String) })),
	/** formats the log can be exported in; shows Export, which asks for the current filters */
	exportFormats: Schema.optional(Schema.Array(Schema.Literals(["csv", "json"]))),
	/** an export is being made: the button shows busy */
	exporting: Schema.optional(Schema.Boolean),
	/** how many entries match in all, when the app knows: "Showing 50 of 1,284" */
	total: Schema.optional(Schema.Number),
	/** more entries exist past these */
	hasMore: Schema.optional(Schema.Boolean),
	/** more entries are loading: the load-more button shows busy */
	loadingMore: Schema.optional(Schema.Boolean),
	/** is the row action consequential (ending a session is); true by default */
	rowActionConsequential: Schema.optional(Schema.Boolean),
	/** what an empty log says; `Nothing recorded yet` by default */
	emptyTitle: Schema.optional(Schema.String),
	/** a hint under the empty title */
	emptyHint: Schema.optional(Schema.String),
	/** the time zone (IANA) times are shown in */
	timeZone: Schema.optional(Schema.String),
	/** the locale times are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
})
export type AuditLogProps = typeof AuditLogProps.Type

export const AuditLogMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedFilter: { filter: Schema.String, value: Schema.String },
	ClearedFilters: {},
	ClickedMore: {},
	ClickedRowAction: { id: Schema.String },
	UpdatedQuery: { query: Schema.String },
	ClickedExport: { format: Schema.Literals(["csv", "json"]) },
})

export const AuditLogEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the whole selection after the change */
	RequestedFilters: { selected: Schema.Record(Schema.String, Schema.String) },
	/** load the entries past these */
	RequestedMore: {},
	/** an entry's action was pressed, such as ending a session */
	RequestedRowAction: { id: Schema.String },
	/** the search text changed; filter on the server, or with `filterAudit` */
	RequestedQuery: { query: Schema.String },
	/** export every entry the current filters and search match, not only the loaded ones */
	RequestedExport: {
		format: Schema.Literals(["csv", "json"]),
		selected: Schema.Record(Schema.String, Schema.String),
		query: Schema.String,
	},
})

const fieldOf = (entry: AuditEntry, f: AuditFilter["field"]): string | undefined => {
	switch (f) {
		case "actor":
			return entry.actor.id
		case "actorKind":
			return entry.actor.kind
		case "kind":
			return entry.kind
		case "place":
			return entry.place
		default:
			return entry.result.status
	}
}

const searchText = (entry: AuditEntry) =>
	[entry.actor.name, entry.onBehalfOf?.name, entry.via, entry.action, entry.target?.label, entry.place, entry.result.label, entry.result.reason, entry.detail]
		.filter((part) => part !== undefined)
		.join(" ")
		.toLocaleLowerCase()

/**
 * The entries every chosen filter matches, and every word of `query`. An empty value matches
 * everything.
 */
export const filterAudit = (
	entries: ReadonlyArray<AuditEntry>,
	filters: ReadonlyArray<AuditFilter>,
	selected: Readonly<Record<string, string>>,
	query = "",
): ReadonlyArray<AuditEntry> => {
	const words = query.trim().toLocaleLowerCase().split(/\s+/u).filter((w) => w !== "")
	return entries.filter((entry) => {
		if (!filters.every((f) => {
			const value = selected[f.id] ?? ""
			return value === "" || fieldOf(entry, f.field) === value
		})) return false
		if (words.length === 0) return true
		const text = searchText(entry)
		return words.every((w) => text.includes(w))
	})
}

const csvCell = (value: string) => (/[",\n\r]/u.test(value) ? `"${value.replaceAll('"', '""')}"` : value)

/** The entries as CSV, one row each with a header row, for an export the app hands to the person. */
export const auditToCsv = (entries: ReadonlyArray<AuditEntry>): string =>
	[
		["Time", "Who", "Kind", "On behalf of", "Via", "What", "Target", "Where", "Outcome", "Reason", "Detail"],
		...entries.map((e) => [
			e.at,
			e.actor.name,
			e.actor.kind,
			e.onBehalfOf?.name ?? "",
			e.via ?? "",
			e.action,
			e.target?.label ?? "",
			e.place ?? "",
			e.result.label ?? english[statusWords[e.result.status].label],
			e.result.reason ?? "",
			e.detail ?? "",
		]),
	]
		.map((row) => row.map(csvCell).join(","))
		.join("\r\n")

// an audit log's own words for each status: a finished action is "Done", one awaiting approval "Held"
const statusWords: Record<AuditStatus, { readonly label: LabelKey; readonly tone: Tone }> = {
	queued: { label: "audit.statusQueued", tone: "neutral" },
	running: { label: "audit.statusRunning", tone: "accent" },
	waiting: { label: "audit.statusHeld", tone: "info" },
	succeeded: { label: "audit.statusDone", tone: "success" },
	failed: { label: "audit.statusFailed", tone: "danger" },
	stopped: { label: "audit.statusStopped", tone: "neutral" },
	skipped: { label: "audit.statusSkipped", tone: "neutral" },
	refused: { label: "audit.statusRefused", tone: "warning" },
	info: { label: "audit.statusRecorded", tone: "neutral" },
}

/** "Nov 29, 4:02 PM", in the reader's time zone. */
export const auditTime = (iso: string, timeZone?: string, locale?: string) =>
	formatTime(iso, { locale, timeZone }, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })

/** "Saturday, November 29", the day an entry falls on in the reader's time zone, to group rows by. */
export const auditDay = (iso: string, timeZone?: string, locale?: string) =>
	formatTime(iso, { locale, timeZone }, { weekday: "long", month: "long", day: "numeric", year: "numeric" })

/** "4:02 PM", for a row under its day. */
const auditClock = (iso: string, timeZone?: string, locale?: string) =>
	formatTime(iso, { locale, timeZone }, { hour: "numeric", minute: "2-digit" })

const count = (n: number) => new Intl.NumberFormat().format(n)

const entryOf = (props: AuditLogProps, id: string) => props.entries.find((e) => e.id === id)
const selectedOf = (props: AuditLogProps) => props.selected ?? {}
const SNAPSHOT_ROWS = 15

/**
 * Agents read the latest entries (who, for whom, what, where, result), change filters, and load
 * more. A row action (ending a session) is consequential by default, naming the entry.
 */
const AuditLogAgent = Agent.contract({
	component: "AuditLog",
	message: AuditLogMessage,
	id: (props: AuditLogProps) => props.agentId ?? `audit:${props.label}`,
	label: (_model: null, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			filters: Schema.Record(Schema.String, Schema.String),
			query: Schema.String,
			shown: Schema.Number,
			total: Schema.NullOr(Schema.Number),
			hasMore: Schema.Boolean,
			entries: Schema.Array(
				Schema.Struct({
					id: Schema.String,
					at: Schema.String,
					actor: Schema.String,
					actorKind: Schema.String,
					onBehalfOf: Schema.NullOr(Schema.String),
					action: Schema.String,
					target: Schema.NullOr(Schema.String),
					place: Schema.NullOr(Schema.String),
					result: Schema.String,
					reason: Schema.NullOr(Schema.String),
					rowAction: Schema.NullOr(Schema.String),
				}),
			),
		}),
		from: (_model, props) => ({
			filters: selectedOf(props),
			query: props.query ?? "",
			shown: props.entries.length,
			total: props.total ?? null,
			hasMore: props.hasMore === true || props.entries.length > SNAPSHOT_ROWS,
			entries: props.entries.slice(0, SNAPSHOT_ROWS).map((e) => ({
				id: e.id,
				at: e.at,
				actor: e.actor.name,
				actorKind: e.actor.kind,
				onBehalfOf: e.onBehalfOf?.name ?? null,
				action: e.action,
				target: e.target?.label ?? null,
				place: e.place ?? null,
				result: e.result.label ?? english[statusWords[e.result.status].label],
				reason: e.result.reason ?? null,
				rowAction: e.rowAction ?? null,
			})),
		}),
	},
	choices: (_model, props) =>
		(props.filters ?? []).flatMap((f) => f.options.map((o) => ({ value: `${f.id}=${o.value}`, label: `${f.label}: ${o.label}` }))),
	actions: {
		PickedFilter: {
			description: 'Filter by one field: { filter, value } (from page_query "filter=value"); value "" shows all.',
			enabled: (_model, props) => (props.filters ?? []).length > 0,
			check: (_model, props, message: { readonly filter: string; readonly value: string }) => {
				const f = props.filters?.find((x) => x.id === message.filter)
				if (f === undefined) {
					return `There's no filter ${message.filter}.`
				}
				return message.value === "" || f.options.some((o) => o.value === message.value)
					? undefined
					: `${f.label} has no option ${message.value}.`
			},
			settled: (_model, props, message: { readonly filter: string; readonly value: string }) =>
				(selectedOf(props)[message.filter] ?? "") === message.value,
		},
		UpdatedQuery: {
			description: "Search the log by who, what, target, place or reason",
			enabled: (_model, props) => props.search !== undefined,
		},
		ClickedExport: {
			description: "Export every entry the current filters and search match, as csv or json",
			enabled: (_model, props) => (props.exportFormats ?? []).length > 0 && props.exporting !== true,
			check: (_model, props, message: { readonly format: "csv" | "json" }) =>
				props.exportFormats?.includes(message.format) === true ? undefined : `This log doesn't export ${message.format}.`,
		},
		ClickedMore: {
			description: "Load older entries",
			enabled: (_model, props) => props.hasMore === true && props.loadingMore !== true,
		},
		ClickedRowAction: {
			description: "Take an entry's row action (its rowAction, such as ending a session). Target: { id, rowAction, result }.",
			consequential: (_model, props) => props.rowActionConsequential !== false,
			targetOf: (_model, props, message: { readonly id: string }) => {
				const e = entryOf(props, message.id)
				return e === undefined
					? null
					: { id: e.id, rowAction: e.rowAction ?? null, result: e.result.label ?? english[statusWords[e.result.status].label] }
			},
			enabled: (_model, props) => props.entries.some((e) => e.rowAction !== undefined),
			check: (_model, props, message: { readonly id: string }) =>
				entryOf(props, message.id)?.rowAction === undefined ? `${message.id} has no action.` : undefined,
		},
	},
})

// below this width each entry is a stacked card rather than a table row
const narrow = "@container audit (max-width: 639px)"

const styles = stylex.create({
	root: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		// a size container takes no width from its content, so it fills the space it's given
		inlineSize: "100%",
		minWidth: 0,
		color: color.fg,
		fontSize: font.base,
		containerType: "inline-size",
		containerName: "audit",
	},
	toolbar: { display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: space.md },
	searchLabel: { flexGrow: 1, flexBasis: 220, minWidth: 0 },
	select: { height: density.control, minWidth: 140, paddingInline: space.md },
	searchInput: { height: density.control },
	filterLabel: { flexGrow: { default: 0, [narrow]: 1 }, flexBasis: { default: "auto", [narrow]: 140 } },
	clear: { alignSelf: "flex-end" },
	tools: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, minHeight: `calc(${density.control} - 8px)` },
	grow: { flexGrow: 1 },
	scroller: {
		overflowX: { default: "auto", [narrow]: "visible" },
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	table: { width: "100%", borderCollapse: "collapse", fontSize: font.sm },
	headRow: { display: { default: "table-row", [narrow]: "none" } },
	th: {
		height: 36,
		paddingBlock: 0,
		paddingInline: space.md,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: weight.medium,
		textAlign: "start",
		whiteSpace: "nowrap",
	},
	day: {
		height: 30,
		paddingBlock: { default: 0, [narrow]: space.sm },
		paddingInline: space.md,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: color.raised,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: weight.semibold,
		textAlign: "start",
		display: { default: "table-cell", [narrow]: "block" },
	},
	dayRow: { display: { default: "table-row", [narrow]: "block" } },
	row: {
		display: { default: "table-row", [narrow]: "grid" },
		gridTemplateColumns: "minmax(0, 1fr) auto",
		columnGap: space.md,
		rowGap: space.xs,
		paddingBlock: { default: 0, [narrow]: space.md },
		paddingInline: { default: 0, [narrow]: space.md },
		borderBottomWidth: { default: 0, [narrow]: 1 },
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	td: {
		display: { default: "table-cell", [narrow]: "block" },
		paddingBlock: { default: space.md, [narrow]: 0 },
		paddingInline: { default: space.md, [narrow]: 0 },
		borderBottomWidth: { default: 1, [narrow]: 0 },
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		verticalAlign: "top",
		lineHeight: 1.45,
		minWidth: 0,
	},
	// in a card: who and the outcome share the first line, what follows, then when and where
	tdWho: { gridColumn: { default: "auto", [narrow]: "1" }, gridRow: { default: "auto", [narrow]: "1" } },
	tdOutcome: { gridColumn: { default: "auto", [narrow]: "2" }, gridRow: { default: "auto", [narrow]: "1 / span 2" } },
	tdWhat: { gridColumn: { default: "auto", [narrow]: "1" } },
	tdMeta: { gridColumn: { default: "auto", [narrow]: "1" }, gridRow: { default: "auto", [narrow]: "3" } },
	tdPlace: { display: { default: "table-cell", [narrow]: "none" } },
	tdNone: { display: { default: "table-cell", [narrow]: "none" } },
	tdAction: { gridColumn: { default: "auto", [narrow]: "1 / -1" } },
	lastRow: { borderBottomWidth: 0 },
	when: { color: color.faint, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", fontSize: { default: font.sm, [narrow]: font.xs } },
	who: { display: "flex", alignItems: "flex-start", gap: space.sm, minWidth: { default: 120, [narrow]: 0 } },
	whoText: { display: "flex", flexDirection: "column", minWidth: 0 },
	name: { fontWeight: weight.medium, overflowWrap: "anywhere" },
	agentName: { color: color.agent, fontWeight: weight.medium, overflowWrap: "anywhere" },
	sub: { color: color.faint, fontSize: font.xs },
	what: { minWidth: { default: 160, [narrow]: 0 }, overflowWrap: "anywhere" },
	link: {
		color: color.accent,
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		borderRadius: `calc(${corner.control} - 2px)`,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	place: { color: color.muted, whiteSpace: "nowrap" },
	placeInline: { display: { default: "none", [narrow]: "inline" }, color: color.faint, fontSize: font.xs },
	outcome: {
		display: "flex",
		flexDirection: "column",
		alignItems: { default: "flex-start", [narrow]: "flex-end" },
		gap: space.xxs,
		minWidth: { default: 120, [narrow]: 0 },
		maxWidth: { default: "none", [narrow]: 160 },
		textAlign: { default: "start", [narrow]: "end" },
	},
	reason: { color: color.muted, fontSize: font.xs },
	detail: { display: "block", color: color.faint, fontSize: font.xs, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	count: { margin: 0, color: color.faint, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	mark: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 20,
		height: 20,
		borderRadius: corner.tag,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.muted,
		fontSize: font.xs,
	},
})

const kindMark = { routine: "↻", integration: "⇄", system: "·" } as const

/** A filterable table of who did what, for whom, where, and how it ended. */
export const AuditLog = /* @__PURE__ */ Html.component({
	name: "AuditLog",
	props: AuditLogProps,
	model: Schema.Null,
	message: AuditLogMessage,
	events: AuditLogEvents,
	reads: { locale: localeSource },
}).make({
	init: () => null,
	subscriptions: ($) => [AuditLogAgent($)],
	update: {
		PickedFilter: ($, { filter, value }) =>
			$.props.filters?.some((f) => f.id === filter) === true
				? $.emit(AuditLogEvents.RequestedFilters({ selected: { ...selectedOf($.props), [filter]: value } }))
				: $.model,
		ClearedFilters: ($) =>
			($.props.query ?? "") === ""
				? $.emit(AuditLogEvents.RequestedFilters({ selected: {} }))
				: $.emit(AuditLogEvents.RequestedFilters({ selected: {} })).emit(AuditLogEvents.RequestedQuery({ query: "" })),
		ClickedMore: ($) =>
			$.props.hasMore === true && $.props.loadingMore !== true ? $.emit(AuditLogEvents.RequestedMore()) : $.model,
		ClickedRowAction: ($, { id }) =>
			entryOf($.props, id)?.rowAction === undefined ? $.model : $.emit(AuditLogEvents.RequestedRowAction({ id })),
		UpdatedQuery: ($, { query }) =>
			$.props.search === undefined || query === ($.props.query ?? "") ? $.model : $.emit(AuditLogEvents.RequestedQuery({ query })),
		ClickedExport: ($, { format }) =>
			$.props.exportFormats?.includes(format) === true && $.props.exporting !== true
				? $.emit(AuditLogEvents.RequestedExport({ format, selected: selectedOf($.props), query: $.props.query ?? "" }))
				: $.model,
	},
	view: (h) => {
		const props = h.props
		const base = (props.agentId ?? `audit-${props.label}`).replaceAll(/[^A-Za-z0-9_-]+/g, "-").toLowerCase()
		const selected = selectedOf(props)
		const query = props.query ?? ""
		const filtering = Object.values(selected).some((v) => v !== "") || query.trim() !== ""
		const hasRowActions = props.entries.some((e) => e.rowAction !== undefined)
		const formats = props.exportFormats ?? []
		const columns = hasRowActions ? 6 : 5
		const last = props.entries.length - 1
		const actorMark = (actor: AuditEntry["actor"]) =>
			actor.kind === "person" || actor.kind === "agent"
				? Avatar(h, { id: actor.id, name: actor.name, agent: actor.kind === "agent" }, 20)
				: h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark) }).children(kindMark[actor.kind])
		const day = (iso: string) => auditDay(iso, timeZoneOf(h, props.timeZone), localeOf(h, props.locale))
		const total = props.total ?? props.entries.length
		const shownText =
			props.total !== undefined && props.total > props.entries.length
				? `Showing ${count(props.entries.length)} of ${count(props.total)}`
				: `${countLabel(h, total, "entry")}`
		const rows = props.entries.flatMap((e, i) => {
			const words = statusWords[e.result.status]
			const lastRow = i === last
			const cell = (...extra: ReadonlyArray<stylex.StyleXStyles>) => sx(styles.td, ...extra, lastRow && styles.lastRow)
			const newDay = i === 0 || day(props.entries[i - 1]?.at ?? "") !== day(e.at)
			return [
				newDay &&
					h.tr
						.key(`day-${e.id}`)
						.attrs(sx(styles.dayRow))
						.children(h.th.attrs({ scope: "colgroup", colspan: String(columns), ...sx(styles.day) }).children(day(e.at))),
				h.tr.key(e.id).attrs(sx(styles.row)).children(
					h.td
						.attrs(cell(styles.tdMeta))
						.children(
							h.time
								.attrs({ datetime: e.at, title: auditTime(e.at, timeZoneOf(h, props.timeZone), localeOf(h, props.locale)), ...sx(styles.when) })
								.children(auditClock(e.at, timeZoneOf(h, props.timeZone), localeOf(h, props.locale))),
							e.place !== undefined && h.span.attrs(sx(styles.placeInline)).children(` · ${e.place}`),
						),
					h.td.attrs(cell(styles.tdWho)).children(
						h.div.attrs(sx(styles.who)).children(
							actorMark(e.actor),
							h.div
								.attrs(sx(styles.whoText))
								.children(
									h.span.attrs(sx(e.actor.kind === "agent" ? styles.agentName : styles.name)).children(e.actor.name),
									(e.onBehalfOf !== undefined || e.via !== undefined) &&
										h.span
											.attrs(sx(styles.sub))
											.children(
												[e.onBehalfOf === undefined ? undefined : `for ${e.onBehalfOf.name}`, e.via === undefined ? undefined : `via ${e.via}`]
													.filter((p) => p !== undefined)
													.join(" · "),
											),
								),
						),
					),
					h.td.attrs(cell(styles.tdWhat)).children(
						h.div.attrs(sx(styles.what)).children(
							e.action,
							e.target !== undefined && " ",
							e.target !== undefined &&
								(e.target.href === undefined
									? h.span.attrs(sx(styles.name)).children(e.target.label)
									: h.a.attrs({ href: e.target.href, ...sx(styles.link) }).children(e.target.label)),
						),
						e.detail !== undefined && h.span.attrs(sx(styles.detail)).children(e.detail),
					),
					h.td.attrs(cell(styles.tdPlace)).children(e.place !== undefined && h.span.attrs(sx(styles.place)).children(e.place)),
					h.td
						.attrs(cell(styles.tdOutcome))
						.children(
							h.div
								.attrs(sx(styles.outcome))
								.children(
									StatusBadge(h, { tone: words.tone, label: e.result.label ?? t(h, words.label) }),
									e.result.reason !== undefined && h.span.attrs(sx(styles.reason)).children(e.result.reason),
								),
						),
					hasRowActions &&
						h.td
							.attrs(cell(e.rowAction === undefined ? styles.tdNone : styles.tdAction))
							.children(
								e.rowAction !== undefined &&
									Button(h, { size: "sm", emphasis: "ghost" })
										.attrs({ "aria-label": `${e.rowAction}: ${e.actor.name}, ${auditTime(e.at, timeZoneOf(h, props.timeZone), localeOf(h, props.locale))}` })
										.on("click", AuditLogMessage.ClickedRowAction({ id: e.id }))
										.children(e.rowAction),
							),
				),
			]
		})
		return h.section.attrs({ "aria-labelledby": `${base}-caption`, ...sx(styles.root) }).children(
			(props.search !== undefined || (props.filters ?? []).length > 0) &&
				h.div.attrs({ role: "search", "aria-label": t(h, "audit.filterLabel", { label: props.label }), ...sx(styles.toolbar) }).children(
					props.search !== undefined &&
						h.label
							.key("search")
							.attrs(sx(field.label, styles.searchLabel))
							.children(
								t(h, "audit.search"),
								h.input
									.attrs({
										type: "search",
										name: `${base}-search`,
										autocomplete: "off",
										placeholder: props.search.placeholder ?? t(h, "audit.searchTheLog"),
										"aria-controls": `${base}-table`,
										...sx(field.input, styles.searchInput),
									})
									.value(query)
									.on("input", ({ value }) => AuditLogMessage.UpdatedQuery({ query: value })),
							),
					...(props.filters ?? []).map((f) =>
						h.label
							.key(f.id)
							.attrs(sx(field.label, styles.filterLabel))
							.children(
								f.label,
								h.select
									.attrs({ name: f.id, "aria-controls": `${base}-table`, ...sx(field.input, styles.select) })
									.on("change", ({ value }) => AuditLogMessage.PickedFilter({ filter: f.id, value }))
									.children(
										h.option.attrs({ value: "" }).selected((selected[f.id] ?? "") === "").children(t(h, "audit.all")),
										...f.options.map((o) =>
											h.option.key(o.value).attrs({ value: o.value }).selected(selected[f.id] === o.value).children(o.label),
										),
									),
							),
					),
					filtering &&
						Button(h, { size: "sm", emphasis: "ghost", style: styles.clear })
							.on("click", AuditLogMessage.ClearedFilters())
							.children(t(h, "audit.clearFilters")),
				),
			(props.entries.length > 0 || formats.length > 0) &&
				h.div.attrs(sx(styles.tools)).children(
					h.p.attrs({ role: "status", ...sx(styles.count, styles.grow) }).children(props.entries.length === 0 ? "" : shownText),
					...formats.map((format) =>
						Button(h, { size: "sm" })
							.attrs({ "aria-label": t(h, "audit.exportFormatValue", { format: format.toUpperCase(), value: (filtering ? t(h, "audit.theMatchingEntries") : t(h, "audit.theWholeLog")) }) })
							.disabled(props.exporting === true)
							.on("click", AuditLogMessage.ClickedExport({ format }))
							.children(ButtonLabel(h, props.exporting === true, t(h, "audit.exportFormat", { format: format.toUpperCase() }), t(h, "audit.exporting"))),
					),
				),
			props.entries.length === 0
				? h.div.attrs(sx(styles.scroller)).children(
						EmptyState(h, {
							title: filtering ? t(h, "audit.nothingMatches") : (props.emptyTitle ?? t(h, "audit.nothingRecordedYet")),
							...(filtering
								? {
										hint: t(h, "audit.tryOtherWordsOr"),
										actions: [Button(h, { size: "sm" }).on("click", AuditLogMessage.ClearedFilters()).children(t(h, "audit.clearFilters"))],
									}
								: props.emptyHint === undefined
									? {}
									: { hint: props.emptyHint }),
						}),
					)
				: h.div
						.attrs({ role: "region", "aria-labelledby": `${base}-caption`, tabindex: "0", ...sx(styles.scroller) })
						.children(
							h.table.attrs({ id: `${base}-table`, ...sx(styles.table) }).children(
								h.caption.attrs({ id: `${base}-caption` }).children(VisuallyHidden(h, props.label)),
								h.thead.children(
									h.tr.attrs(sx(styles.headRow)).children(
										h.th.attrs({ scope: "col", ...sx(styles.th) }).children(t(h, "audit.when")),
										h.th.attrs({ scope: "col", ...sx(styles.th) }).children(t(h, "audit.who")),
										h.th.attrs({ scope: "col", ...sx(styles.th) }).children(t(h, "audit.what")),
										h.th.attrs({ scope: "col", ...sx(styles.th) }).children(t(h, "audit.where")),
										h.th.attrs({ scope: "col", ...sx(styles.th) }).children(t(h, "audit.outcome")),
										hasRowActions && h.th.attrs({ scope: "col", ...sx(styles.th) }).children(VisuallyHidden(h, "Actions")),
									),
								),
								h.tbody.children(...rows),
							),
						),
			LoadMore(h, { hasMore: props.hasMore, loadingMore: props.loadingMore, onMore: AuditLogMessage.ClickedMore(), label: t(h, "audit.loadOlderEntries"), controls: `${base}-table` }),
		)
	},
})
