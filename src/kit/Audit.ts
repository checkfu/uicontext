import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Button } from "../Button.ts"
import { field } from "../Controls.ts"
import { Avatar } from "../Glyph.ts"
import { sx } from "../Sx.ts"
import { color, font, radius, shadow, space } from "../tokens.stylex.ts"
import type { Tone } from "../variants.ts"
import { Empty } from "./States.ts"
import { StatusBadge, VisuallyHidden } from "./Status.ts"

// K-AUDIT: a filterable record of agent and admin actions: when, who (and for whom), what, where,
// and how it ended (done, failed, refused or held, with the reason).
//
// - `AuditLog`: a native <table> with native select filters, "Load more", and an optional action
//   per row ("End session"). Filters are controlled: the app owns the selection, so it can query
//   its server; `filterAudit` does the same in memory when the app has every entry.
//
// Entries are what the app chose to record. Never put request bodies or secrets in them.

export const AuditActorKind = Schema.Literals(["person", "agent", "routine", "integration", "system"])

export const AuditEntry = Schema.Struct({
	id: Schema.String,
	/** ISO timestamp */
	at: Schema.String,
	actor: Schema.Struct({ id: Schema.String, name: Schema.String, kind: AuditActorKind }),
	/** the person an agent or routine acted for */
	onBehalfOf: Schema.optional(Schema.String),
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
	outcome: Schema.Struct({
		kind: Schema.Literals(["done", "failed", "refused", "held", "running", "info"]),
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

export const AuditFilter = Schema.Struct({
	id: Schema.String,
	/** "Person", "Kind", "Channel", "Outcome" */
	label: Schema.String,
	/** which part of an entry it matches */
	field: Schema.Literals(["actor", "actorKind", "kind", "place", "outcome"]),
	options: Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String })),
})
export type AuditFilter = typeof AuditFilter.Type

export const AuditLogProps = Schema.Struct({
	/** this log's id for agents, unique on the page: "audit-admin" */
	agentId: Schema.optional(Schema.String),
	/** "Activity", "Audit log", "Network events" */
	label: Schema.String,
	entries: Schema.Array(AuditEntry),
	filters: Schema.optional(Schema.Array(AuditFilter)),
	/** the chosen value per filter id; "" or absent for all */
	selected: Schema.optional(Schema.Record(Schema.String, Schema.String)),
	/** more entries exist past these */
	hasMore: Schema.optional(Schema.Boolean),
	loadingMore: Schema.optional(Schema.Boolean),
	/** is the row action consequential (ending a session is); true by default */
	rowActionConsequential: Schema.optional(Schema.Boolean),
	emptyTitle: Schema.optional(Schema.String),
	emptyHint: Schema.optional(Schema.String),
	timeZone: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type AuditLogProps = typeof AuditLogProps.Type

export const AuditLogMessage = UiSchema.TaggedEnum({
	ChoseFilter: { filter: Schema.String, value: Schema.String },
	ClearedFilters: {},
	ClickedMore: {},
	ClickedRowAction: { id: Schema.String },
})

export const AuditLogEvents = UiSchema.TaggedEnum({
	/** the whole selection after the change */
	RequestedFilters: { selected: Schema.Record(Schema.String, Schema.String) },
	RequestedMore: {},
	RequestedRowAction: { id: Schema.String },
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
			return entry.outcome.kind
	}
}

/** The entries every chosen filter matches. An empty value matches everything. */
export const filterAudit = (
	entries: ReadonlyArray<AuditEntry>,
	filters: ReadonlyArray<AuditFilter>,
	selected: Readonly<Record<string, string>>,
): ReadonlyArray<AuditEntry> =>
	entries.filter((entry) =>
		filters.every((f) => {
			const value = selected[f.id] ?? ""
			return value === "" || fieldOf(entry, f.field) === value
		}),
	)

const outcomeWords: Record<AuditEntry["outcome"]["kind"], { readonly label: string; readonly tone: Tone }> = {
	done: { label: "Done", tone: "success" },
	failed: { label: "Failed", tone: "danger" },
	refused: { label: "Refused", tone: "warning" },
	held: { label: "Held", tone: "info" },
	running: { label: "Running", tone: "accent" },
	info: { label: "Recorded", tone: "neutral" },
}

/** "Nov 29, 4:02 PM", in the reader's time zone. */
export const auditTime = (iso: string, timeZone?: string, locale?: string) => {
	const options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }
	if (timeZone !== undefined) {
		options.timeZone = timeZone
	}
	return new Intl.DateTimeFormat(locale, options).format(new Date(iso))
}

const entryOf = (props: AuditLogProps, id: string) => props.entries.find((e) => e.id === id)
const selectedOf = (props: AuditLogProps) => props.selected ?? {}
const SNAPSHOT_ROWS = 15

/**
 * Agents read the latest entries (who, for whom, what, where, outcome), change filters, and load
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
			shown: Schema.Number,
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
					outcome: Schema.String,
					reason: Schema.NullOr(Schema.String),
					rowAction: Schema.NullOr(Schema.String),
				}),
			),
		}),
		from: (_model, props) => ({
			filters: selectedOf(props),
			shown: props.entries.length,
			hasMore: props.hasMore === true || props.entries.length > SNAPSHOT_ROWS,
			entries: props.entries.slice(0, SNAPSHOT_ROWS).map((e) => ({
				id: e.id,
				at: e.at,
				actor: e.actor.name,
				actorKind: e.actor.kind,
				onBehalfOf: e.onBehalfOf ?? null,
				action: e.action,
				target: e.target?.label ?? null,
				place: e.place ?? null,
				outcome: e.outcome.label ?? outcomeWords[e.outcome.kind].label,
				reason: e.outcome.reason ?? null,
				rowAction: e.rowAction ?? null,
			})),
		}),
	},
	choices: (_model, props) =>
		(props.filters ?? []).flatMap((f) => f.options.map((o) => ({ value: `${f.id}=${o.value}`, label: `${f.label}: ${o.label}` }))),
	actions: {
		ChoseFilter: {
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
		ClickedMore: {
			description: "Load older entries",
			enabled: (_model, props) => props.hasMore === true && props.loadingMore !== true,
		},
		ClickedRowAction: {
			description: "Take an entry's row action (its rowAction, such as ending a session). Target: { id, rowAction, outcome }.",
			consequential: (_model, props) => props.rowActionConsequential !== false,
			targetOf: (_model, props, message: { readonly id: string }) => {
				const e = entryOf(props, message.id)
				return e === undefined
					? null
					: { id: e.id, rowAction: e.rowAction ?? null, outcome: e.outcome.label ?? outcomeWords[e.outcome.kind].label }
			},
			enabled: (_model, props) => props.entries.some((e) => e.rowAction !== undefined),
			check: (_model, props, message: { readonly id: string }) =>
				entryOf(props, message.id)?.rowAction === undefined ? `${message.id} has no action.` : undefined,
		},
	},
})

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0, color: color.fg, fontSize: font.base },
	toolbar: { display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: space.md },
	select: { height: 32, minWidth: 140, paddingInline: space.md },
	clear: { alignSelf: "flex-end" },
	scroller: {
		overflowX: "auto",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	table: { width: "100%", borderCollapse: "collapse", fontSize: font.sm },
	th: {
		height: 36,
		paddingBlock: 0,
		paddingInline: space.lg,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: 500,
		textAlign: "start",
		whiteSpace: "nowrap",
	},
	td: {
		paddingBlock: space.md,
		paddingInline: space.lg,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		verticalAlign: "top",
		lineHeight: 1.45,
	},
	lastRow: { borderBottomWidth: 0 },
	when: { color: color.faint, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	who: { display: "flex", alignItems: "flex-start", gap: space.sm, minWidth: 160 },
	whoText: { display: "flex", flexDirection: "column", minWidth: 0 },
	name: { fontWeight: 500 },
	agentName: { color: color.agent, fontWeight: 500 },
	sub: { color: color.faint, fontSize: font.xs },
	what: { minWidth: 200 },
	link: {
		color: color.accent,
		textDecoration: { default: "none", ":hover": "underline" },
		borderRadius: radius.sm,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	place: { color: color.muted, whiteSpace: "nowrap" },
	outcome: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: space.xxs, minWidth: 120 },
	reason: { color: color.muted, fontSize: font.xs },
	detail: { color: color.faint, fontSize: font.xs, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	more: { display: "flex", justifyContent: "center" },
	count: { margin: 0, color: color.faint, fontSize: font.sm },
	mark: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 20,
		height: 20,
		borderRadius: radius.sm,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		color: color.muted,
		fontSize: font.xs,
	},
})

const kindMark = { routine: "↻", integration: "⇄", system: "·" } as const

/** A filterable table of who did what, for whom, where, and how it ended. */
export const AuditLog = Html.component({
	name: "AuditLog",
	props: AuditLogProps,
	model: Schema.Null,
	message: AuditLogMessage,
	events: AuditLogEvents,
}).make({
	init: () => null,
	subscriptions: ($) => [AuditLogAgent($)],
	update: {
		ChoseFilter: ($, { filter, value }) =>
			$.props.filters?.some((f) => f.id === filter) === true
				? $.emit(AuditLogEvents.RequestedFilters({ selected: { ...selectedOf($.props), [filter]: value } }))
				: $.model,
		ClearedFilters: ($) => $.emit(AuditLogEvents.RequestedFilters({ selected: {} })),
		ClickedMore: ($) =>
			$.props.hasMore === true && $.props.loadingMore !== true ? $.emit(AuditLogEvents.RequestedMore()) : $.model,
		ClickedRowAction: ($, { id }) =>
			entryOf($.props, id)?.rowAction === undefined ? $.model : $.emit(AuditLogEvents.RequestedRowAction({ id })),
	},
	view: (h) => {
		const props = h.props
		const base = (props.agentId ?? `audit-${props.label}`).replaceAll(/[^A-Za-z0-9_-]+/g, "-").toLowerCase()
		const selected = selectedOf(props)
		const filtering = Object.values(selected).some((v) => v !== "")
		const hasRowActions = props.entries.some((e) => e.rowAction !== undefined)
		const last = props.entries.length - 1
		const actorMark = (actor: AuditEntry["actor"]) =>
			actor.kind === "person" || actor.kind === "agent"
				? Avatar(h, { id: actor.id, name: actor.name, agent: actor.kind === "agent" }, 20)
				: h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark) }).children(kindMark[actor.kind])
		return h.section.attrs({ "aria-labelledby": `${base}-caption`, ...sx(styles.root) }).children(
			(props.filters ?? []).length > 0 &&
				h.div.attrs({ role: "search", "aria-label": `Filter ${props.label}`, ...sx(styles.toolbar) }).children(
					...(props.filters ?? []).map((f) =>
						h.label
							.key(f.id)
							.attrs(sx(field.label))
							.children(
								f.label,
								h.select
									.attrs({ name: f.id, "aria-controls": `${base}-table`, ...sx(field.input, styles.select) })
									.on("change", ({ value }) => AuditLogMessage.ChoseFilter({ filter: f.id, value }))
									.children(
										h.option.attrs({ value: "" }).selected((selected[f.id] ?? "") === "").children("All"),
										...f.options.map((o) =>
											h.option.key(o.value).attrs({ value: o.value }).selected(selected[f.id] === o.value).children(o.label),
										),
									),
							),
					),
					filtering &&
						Button(h, { size: "sm", emphasis: "ghost", style: styles.clear })
							.on("click", AuditLogMessage.ClearedFilters())
							.children("Clear filters"),
				),
			props.entries.length === 0
				? h.div.attrs(sx(styles.scroller)).children(
						Empty(h, {
							title: filtering ? "Nothing matches these filters" : (props.emptyTitle ?? "Nothing recorded yet"),
							...(filtering
								? { hint: "Try fewer filters." }
								: props.emptyHint === undefined
									? {}
									: { hint: props.emptyHint }),
						}),
					)
				: h.div
						.attrs({
							role: "region",
							"aria-labelledby": `${base}-caption`,
							tabindex: "0",
							...sx(styles.scroller),
						})
						.children(
							h.table.attrs({ id: `${base}-table`, ...sx(styles.table) }).children(
								h.caption.attrs({ id: `${base}-caption` }).children(VisuallyHidden(h, props.label)),
								h.thead.children(
									h.tr.children(
										h.th.attrs({ scope: "col", ...sx(styles.th) }).children("When"),
										h.th.attrs({ scope: "col", ...sx(styles.th) }).children("Who"),
										h.th.attrs({ scope: "col", ...sx(styles.th) }).children("What"),
										h.th.attrs({ scope: "col", ...sx(styles.th) }).children("Where"),
										h.th.attrs({ scope: "col", ...sx(styles.th) }).children("Outcome"),
										hasRowActions &&
											h.th.attrs({ scope: "col", ...sx(styles.th) }).children(VisuallyHidden(h, "Actions")),
									),
								),
								h.tbody.children(
									...props.entries.map((e, i) => {
										const words = outcomeWords[e.outcome.kind]
										const td = sx(styles.td, i === last && styles.lastRow)
										return h.tr.key(e.id).children(
											h.td.attrs(td).children(
												h.time
													.attrs({ datetime: e.at, ...sx(styles.when) })
													.children(auditTime(e.at, props.timeZone, props.locale)),
											),
											h.td.attrs(td).children(
												h.div.attrs(sx(styles.who)).children(
													actorMark(e.actor),
													h.div.attrs(sx(styles.whoText)).children(
														h.span
															.attrs(sx(e.actor.kind === "agent" ? styles.agentName : styles.name))
															.children(e.actor.name),
														(e.onBehalfOf !== undefined || e.via !== undefined) &&
															h.span
																.attrs(sx(styles.sub))
																.children(
																	[
																		e.onBehalfOf === undefined ? undefined : `for ${e.onBehalfOf}`,
																		e.via === undefined ? undefined : `via ${e.via}`,
																	]
																		.filter((p) => p !== undefined)
																		.join(" · "),
																),
													),
												),
											),
											h.td.attrs(td).children(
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
											h.td.attrs(td).children(e.place !== undefined && h.span.attrs(sx(styles.place)).children(e.place)),
											h.td.attrs(td).children(
												h.div
													.attrs(sx(styles.outcome))
													.children(
														StatusBadge(h, { tone: words.tone, label: e.outcome.label ?? words.label }),
														e.outcome.reason !== undefined &&
															h.span.attrs(sx(styles.reason)).children(e.outcome.reason),
													),
											),
											hasRowActions &&
												h.td.attrs(td).children(
													e.rowAction !== undefined &&
														Button(h, { size: "sm", emphasis: "ghost" })
															.attrs({ "aria-label": `${e.rowAction}: ${e.actor.name}, ${auditTime(e.at, props.timeZone, props.locale)}` })
															.on("click", AuditLogMessage.ClickedRowAction({ id: e.id }))
															.children(e.rowAction),
												),
										)
									}),
								),
							),
						),
			props.hasMore === true &&
				h.div
					.attrs(sx(styles.more))
					.children(
						Button(h, { size: "sm" })
							.disabled(props.loadingMore === true)
							.attrs({ "aria-controls": `${base}-table` })
							.on("click", AuditLogMessage.ClickedMore())
							.children(props.loadingMore === true ? "Loading…" : "Load more"),
					),
			props.loadingMore === true && h.p.attrs({ role: "status", ...sx(styles.count) }).children("Loading older entries…"),
		)
	},
})
