import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { Avatar, Glyph, GlyphView } from "../Glyph.ts"
import { sx } from "../Sx.ts"
import { color, font, radius, space } from "../tokens.stylex.ts"
import { Actor } from "./Attribution.ts"

// The timeline shows an object's history oldest first by default and groups nearby entries by
// actor. Entries can identify who an agent acted for, where a change came from, and its before and
// after values. Restorable versions have a Restore button and require the agent to name the entry.

/** One side of a change: its words and an optional glyph (a status ring, a person). */
export const ActivityValue = Schema.Struct({ label: Schema.String, glyph: Schema.optional(Glyph) })
export type ActivityValue = typeof ActivityValue.Type

export const ActivityEntry = Schema.Struct({
	id: Schema.String,
	by: Actor,
	/** the person an agent, routine or integration acted for */
	onBehalfOf: Schema.optional(Actor),
	/** The source of the change, such as "team chat", "the API", or "MCP". */
	via: Schema.optional(Schema.String),
	/** what happened, after the names: "changed the status", "created the issue", "added a comment" */
	action: Schema.String,
	/** for a change: the values before and after */
	from: Schema.optional(Schema.NullOr(ActivityValue)),
	to: Schema.optional(Schema.NullOr(ActivityValue)),
	/** a line under the entry: a comment's first words, a run's outcome */
	detail: Schema.optional(Schema.String),
	/** an ISO timestamp */
	at: Schema.String,
	/** a link to the run, the version or the source */
	href: Schema.optional(Schema.String),
	/** this entry can be restored: the button's label ("Restore this version", "Revert") */
	restore: Schema.optional(Schema.String),
})
export type ActivityEntry = typeof ActivityEntry.Type

export const ActivityProps = Schema.Struct({
	/** the feed's accessible name: "Activity" */
	label: Schema.String,
	agentId: Schema.optional(Schema.String),
	entries: Schema.Array(ActivityEntry),
	/** now, as an ISO timestamp, for "2 hours ago"; absolute dates when absent */
	now: Schema.optional(Schema.String),
	/** how many of the newest entries show before "Show earlier"; 20 by default */
	shown: Schema.optional(Schema.Number),
	/** The order the application already supplied. Oldest first by default. */
	order: Schema.optional(Schema.Literals(["oldest-first", "newest-first"])),
	/** Compact gives every entry its own row. Timeline groups nearby entries by actor. */
	presentation: Schema.optional(Schema.Literals(["timeline", "compact"])),
	/** why restoring isn't possible now: "A generation is in progress" */
	restoreDisabled: Schema.optional(Schema.String),
	loading: Schema.optional(Schema.Boolean),
	locale: Schema.optional(Schema.String),
})
export type ActivityProps = typeof ActivityProps.Type

export const ActivityModel = Schema.Struct({ expanded: Schema.Boolean })
export type ActivityModel = typeof ActivityModel.Type

export const ActivityMessage = UiSchema.TaggedEnum({
	ClickedShowEarlier: {},
	ClickedRestore: { entry: Schema.String },
})
export type ActivityMessage = typeof ActivityMessage.Type

export const ActivityEvents = UiSchema.TaggedEnum({ RequestedRestore: { entry: Schema.String } })
export type ActivityEvents = typeof ActivityEvents.Type

const GROUP_MS = 5 * 60 * 1000

/** Entries by the same actor (for the same person, the same way) a few minutes apart, together. */
export const groupEntries = (entries: ReadonlyArray<ActivityEntry>) => {
	const groups: Array<Array<ActivityEntry>> = []
	for (const entry of entries) {
		const last = groups.at(-1)
		const prev = last?.at(-1)
		if (
			last !== undefined &&
			prev !== undefined &&
			prev.by.id === entry.by.id &&
			prev.onBehalfOf?.id === entry.onBehalfOf?.id &&
			prev.via === entry.via &&
			prev.restore === undefined &&
			entry.restore === undefined &&
			Math.abs(new Date(entry.at).getTime() - new Date(prev.at).getTime()) <= GROUP_MS
		) {
			last.push(entry)
		} else {
			groups.push([entry])
		}
	}
	return groups
}

const UNITS: ReadonlyArray<[Intl.RelativeTimeFormatUnit, number]> = [
	["year", 365 * 24 * 3600],
	["month", 30 * 24 * 3600],
	["week", 7 * 24 * 3600],
	["day", 24 * 3600],
	["hour", 3600],
	["minute", 60],
]

/** "2 hours ago" from `now`, or a date when there's no `now`. */
export const timeText = (at: string, now: string | undefined, locale: string | undefined) => {
	const date = new Date(at)
	if (Number.isNaN(date.getTime())) return at
	if (now === undefined) {
		return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date)
	}
	const seconds = (date.getTime() - new Date(now).getTime()) / 1000
	const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" })
	for (const [unit, size] of UNITS) {
		if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit)
	}
	return rtf.format(0, "minute")
}

/** An entry as one sentence, for agents and screen readers. */
export const entryText = (entry: ActivityEntry) =>
	[
		entry.by.name,
		entry.onBehalfOf !== undefined && `for ${entry.onBehalfOf.name}`,
		entry.via !== undefined && `via ${entry.via}`,
		entry.action,
		entry.from !== undefined && entry.from !== null && `from ${entry.from.label}`,
		entry.to !== undefined && entry.to !== null && `to ${entry.to.label}`,
	]
		.filter((part) => part !== false)
		.join(" ")

const newestWindow = (props: ActivityProps, limit: number) => props.order === "newest-first"
	? props.entries.slice(0, limit)
	: props.entries.slice(-limit)

const ActivityAgent = Agent.contract({
	component: "Activity",
	message: ActivityMessage,
	id: (props: ActivityProps) => props.agentId ?? `activity:${props.label}`,
	label: (_model: ActivityModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			total: Schema.Number,
			latest: Schema.Array(
				Schema.Struct({
					id: Schema.String,
					text: Schema.String,
					at: Schema.String,
					agent: Schema.Boolean,
					restorable: Schema.Boolean,
				}),
			),
		}),
		from: (_model, props) => ({
			total: props.entries.length,
			latest: newestWindow(props, 15).map((e) => ({
				id: e.id,
				text: entryText(e),
				at: e.at,
				agent: e.by.kind !== "person",
				restorable: e.restore !== undefined,
			})),
		}),
	},
	actions: {
		ClickedRestore: {
			description: "Restore the object to this entry's version; it replaces the current one",
			consequential: true,
			enabled: (_model, props) =>
				props.restoreDisabled === undefined && props.entries.some((e) => e.restore !== undefined),
			check: (_model, props, message: { readonly entry: string }) =>
				props.entries.some((e) => e.id === message.entry && e.restore !== undefined)
					? undefined
					: `${message.entry} can't be restored.`,
			targetOf: (_model, _props, message: { readonly entry: string }) => ({ entry: message.entry }),
		},
		ClickedShowEarlier: {
			description: "Show the earlier entries",
			enabled: (model, props) => !model.expanded && props.entries.length > (props.shown ?? 20),
		},
	},
})

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", isolation: "isolate", color: color.fg, fontSize: font.sm },
	list: { position: "relative", margin: 0, padding: 0, listStyle: "none" },
	rail: {
		position: "absolute",
		top: 8,
		bottom: 8,
		left: 9,
		width: 1,
		backgroundColor: color.line,
	},
	group: { position: "relative", display: "flex", gap: space.md, paddingBlock: space.sm },
	compactGroup: {
		paddingBlock: space.sm, borderBottomWidth: { default: 0, ":not(:last-child)": 1 },
		borderBottomStyle: "solid", borderBottomColor: color.line,
	},
	mark: {
		position: "relative",
		zIndex: 1,
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: 19,
		height: 19,
		borderRadius: radius.full,
		backgroundColor: color.panel,
		boxShadow: `0 0 0 3px ${color.panel}`,
		color: color.agent,
		fontSize: font.xs,
	},
	body: { display: "flex", flexDirection: "column", gap: space.xs, minWidth: 0, flexGrow: 1, paddingTop: 1 },
	line: {
		margin: 0,
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		columnGap: space.xs,
		rowGap: space.xxs,
		color: color.muted,
		lineHeight: 1.5,
	},
	name: { color: color.fg, fontWeight: 500, textDecoration: { default: "none", ":hover": "underline" } },
	agentName: { color: color.agent },
	value: { display: "inline-flex", alignItems: "center", gap: space.xs, color: color.fg, fontWeight: 500 },
	arrow: { color: color.faint },
	time: { color: color.faint, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	dot: { color: color.faint },
	detail: {
		margin: 0,
		paddingInlineStart: space.md,
		borderInlineStartWidth: 1,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
		color: color.muted,
		lineHeight: 1.5,
		overflowWrap: "anywhere",
	},
	link: { color: color.muted, textUnderlineOffset: 2 },
	earlier: {
		alignSelf: "flex-start",
		marginInlineStart: 28,
		marginBottom: space.xs,
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.faint,
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		textDecoration: { default: "none", ":hover": "underline" },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	skeleton: { height: 12, marginBlock: space.md, borderRadius: radius.sm, backgroundColor: color.hover },
	empty: { color: color.faint },
	restoreNote: { margin: 0, fontSize: font.xs, color: color.muted },
})

const MARKS = { person: "", agent: "✦", routine: "↻", integration: "⇄", system: "⚙" } as const

export const Activity = Html.component({
	name: "Activity",
	props: ActivityProps,
	model: ActivityModel,
	message: ActivityMessage,
	events: ActivityEvents,
}).make({
	init: () => ({ expanded: false }),
	subscriptions: ($) => [ActivityAgent($)],
	update: {
		ClickedShowEarlier: ($) => $.evolve({ expanded: true }),
		ClickedRestore: ($, { entry }) =>
			$.props.restoreDisabled === undefined && $.props.entries.some((e) => e.id === entry && e.restore !== undefined)
				? $.emit(ActivityEvents.RequestedRestore({ entry }))
				: $.model,
	},
	view: (h, model) => {
		const props = h.props
		if (props.loading === true) {
			return h.div
				.attrs({ "aria-busy": "true", "aria-label": props.label, ...sx(styles.root) })
				.children(...[0, 1, 2].map((i) => h.div.key(String(i)).attrs(sx(styles.skeleton))))
		}
		const compact = props.presentation === "compact"
		const newestFirst = props.order === "newest-first"
		const visible = model.expanded ? props.entries : newestWindow(props, props.shown ?? 20)
		const hidden = props.entries.length - visible.length
		const groups = compact ? visible.map((entry) => [entry]) : groupEntries(visible)
		const name = (actor: Actor) => {
			const style = sx(styles.name, actor.kind !== "person" && styles.agentName)
			return actor.href === undefined
				? h.span.attrs(style).children(actor.name)
				: h.a.attrs({ href: actor.href, ...style }).children(actor.name)
		}
		const valueView = (value: ActivityValue | null | undefined) =>
			value === undefined || value === null
				? null
				: h.span
						.attrs(sx(styles.value))
						.children(value.glyph !== undefined && GlyphView(h, value.glyph, 14), value.label)
		const dot = () => h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }).children("·")

		const earlier = hidden > 0 && h.button.key("earlier")
			.attrs({ type: "button", ...sx(styles.earlier) }).on("click", ActivityMessage.ClickedShowEarlier()).children(`Show ${hidden} earlier`)
		// why Restore is off, said once in view and named by each Restore button: a title never showed on
		// touch, and a disabled button takes no focus
		const restoreNoteId = h.id("restore-why")
		const restoreOff = props.restoreDisabled !== undefined && props.entries.some((e) => e.restore !== undefined)
		return h.section.attrs({ "aria-label": props.label, ...sx(styles.root) }).children(
			restoreOff && h.p.key("restore-why").attrs({ id: restoreNoteId, ...sx(styles.restoreNote) }).children(props.restoreDisabled ?? ""),
			!newestFirst && earlier,
			props.entries.length === 0 && h.p.attrs(sx(styles.empty)).children("Nothing has happened here yet."),
			h.ol.attrs(sx(styles.list)).children(
				!compact && h.li.attrs({ "aria-hidden": "true", role: "presentation", ...sx(styles.rail) }),
				...groups.map((group) => {
					const first = group[0]!
					const actor = first.by
					return h.li
						.key(first.id)
						.attrs(sx(styles.group, compact && styles.compactGroup))
						.children(
							h.span
								.attrs({ "aria-hidden": "true", ...sx(styles.mark) })
								.children(
									actor.kind === "person" ? Avatar(h, { id: actor.id, name: actor.name }, 18) : MARKS[actor.kind],
								),
							h.div.attrs(sx(styles.body)).children(
								...group.map((entry, i) =>
									h.div
										.key(entry.id)
										.attrs(sx(styles.body))
										.children(
											h.p.attrs(sx(styles.line)).children(
												i === 0 && name(entry.by),
												i === 0 && entry.onBehalfOf !== undefined && h.span.children("for"),
												i === 0 && entry.onBehalfOf !== undefined && name(entry.onBehalfOf),
												i === 0 && entry.via !== undefined && h.span.children(`via ${entry.via}`),
												h.span.children(entry.action),
												entry.from !== undefined && entry.from !== null && valueView(entry.from),
												entry.from !== undefined &&
													entry.from !== null &&
													entry.to !== undefined &&
													h.span.attrs({ "aria-label": "to", ...sx(styles.arrow) }).children("→"),
												entry.to !== undefined && entry.to !== null && valueView(entry.to),
												dot(),
												h.time
													.attrs({
														datetime: entry.at,
														title: timeText(entry.at, undefined, props.locale),
														...sx(styles.time),
													})
													.children(timeText(entry.at, props.now, props.locale)),
												entry.href !== undefined && dot(),
												entry.href !== undefined &&
													h.a.attrs({ href: entry.href, ...sx(styles.link) }).children("Open"),
												entry.restore !== undefined &&
													h.button
														.attrs({
															type: "button",
															disabled: props.restoreDisabled === undefined ? undefined : "",
															"aria-describedby": restoreOff ? restoreNoteId : undefined,
															...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })),
														})
														.on("click", ActivityMessage.ClickedRestore({ entry: entry.id }))
														.children(entry.restore),
											),
											entry.detail !== undefined && h.p.attrs(sx(styles.detail)).children(entry.detail),
										),
								),
							),
						)
				}),
			),
			newestFirst && earlier,
		)
	},
})
