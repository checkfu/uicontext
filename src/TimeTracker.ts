import { Component, Subscription, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Clock, Schema, Stream } from "effect"
import { ChartColor } from "./charts/Data.ts"
import { slotOf } from "./charts/Frame.ts"
import { series } from "./charts/chart.stylex.ts"
import { formatCount } from "./domain/Format.ts"
import { Input, Select } from "./FormControls.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke } from "./tokens.stylex.ts"

// TimeTracker: a running timer and the time it has logged: what you're working on, for which
// project, ticking while it runs, then the day's entries under it with each day's total. Start
// from the box with Enter or the button; Stop ends the entry. Each past entry starts again with
// one press, renames in place, and deletes. For a freelancer's hours, a team's billable time, or
// how long a support ticket took. The caller keeps the entries: store what the events ask for.
//
//   TimeTracker(h, { props: { entries: model.entries, projects },
//     onEmit: { RequestedStart: (e) => Msg.Started(e), RequestedStop: ({ id, end }) => Msg.Stopped({ id, end }), … } })
//
// `entrySeconds` and `dayTotals` work alone, for a report.

export const TrackedProject = Schema.Struct({ id: Schema.String, label: Schema.String, color: Schema.optional(ChartColor) })
export type TrackedProject = typeof TrackedProject.Type

export const TimeEntry = Schema.Struct({
	id: Schema.String,
	description: Schema.String,
	project: Schema.NullOr(Schema.String),
	/** ISO time it started. */
	start: Schema.String,
	/** ISO time it stopped, or null while it runs. */
	end: Schema.NullOr(Schema.String),
})
export type TimeEntry = typeof TimeEntry.Type

/** How long an entry ran, in whole seconds; a running one up to `now`. */
export const entrySeconds = (entry: TimeEntry, now: number): number =>
	Math.max(0, Math.floor(((entry.end === null ? now : Date.parse(entry.end)) - Date.parse(entry.start)) / 1000))

const dayKey = (iso: string, timeZone?: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso))

/** Each day's entries, newest day first, with its total in seconds. */
export const dayTotals = (entries: ReadonlyArray<TimeEntry>, now: number, timeZone?: string) => {
	const days = new Map<string, Array<TimeEntry>>()
	for (const e of [...entries].sort((a, b) => Date.parse(b.start) - Date.parse(a.start))) {
		const k = dayKey(e.start, timeZone)
		days.set(k, [...(days.get(k) ?? []), e])
	}
	return [...days].map(([day, list]) => ({ day, entries: list, seconds: list.reduce((n, e) => n + entrySeconds(e, now), 0) }))
}

/** "1:05:09" */
export const formatDuration = (seconds: number) => {
	const s = Math.max(0, Math.floor(seconds))
	const pad = (n: number) => String(n).padStart(2, "0")
	return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

const spokenDuration = (seconds: number) => {
	const h = Math.floor(seconds / 3600)
	const m = Math.floor((seconds % 3600) / 60)
	return [h > 0 ? formatCount(h, "hour") : null, formatCount(m, "minute")].filter((x) => x !== null).join(" ")
}

export const TimeTrackerProps = Schema.Struct({
	entries: Schema.Array(TimeEntry),
	projects: Schema.Array(TrackedProject),
	/** Days and times are read in this zone; the reader's by default. */
	timeZone: Schema.optional(Schema.String),
	/** Starts the ids inside it, unique on the page; "time" by default. */
	id: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type TimeTrackerProps = typeof TimeTrackerProps.Type

export const TimeTrackerEvents = UiSchema.TaggedEnum({
	/** Start a new entry now. A running one should stop at `start`. */
	RequestedStart: { description: Schema.String, project: Schema.NullOr(Schema.String), start: Schema.String },
	RequestedStop: { id: Schema.String, end: Schema.String },
	/** Throw away the running entry. */
	RequestedDiscard: { id: Schema.String },
	RequestedRename: { id: Schema.String, description: Schema.String },
	RequestedMove: { id: Schema.String, project: Schema.NullOr(Schema.String) },
	RequestedDelete: { id: Schema.String },
})

const TimeTrackerMessage = UiSchema.TaggedEnum({
	Ticked: { now: Schema.Number },
	TypedWhat: { text: Schema.String },
	PickedProject: { project: Schema.NullOr(Schema.String) },
	ClickedStart: { now: Schema.Number },
	ClickedStop: { now: Schema.Number },
	ClickedDiscard: {},
	ClickedContinue: { id: Schema.String, now: Schema.Number },
	ClickedRename: { id: Schema.String },
	TypedRename: { text: Schema.String },
	FinishedRename: { keep: Schema.Boolean },
	ClickedDelete: { id: Schema.String },
})

const What = Html.ref("TimeTracker.what", "input")
const Rename = Html.ref("TimeTracker.rename", "input")
const Name = Html.ref("TimeTracker.name", "button")
const silent = () => Component.noop

const clock = (id: string) =>
	Subscription.make("time-tracker-clock", id, () =>
		Stream.tick("1 second").pipe(
			Stream.mapEffect(() => Clock.currentTimeMillis),
			Stream.map((now) => TimeTrackerMessage.Ticked({ now })),
		))

const styles = stylex.create({
	bar: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.sm,
		padding: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":is([data-running])": color.accent },
		borderRadius: corner.card,
		backgroundColor: color.panel,
		transitionProperty: "border-color",
		transitionDuration: motion.base,
	},
	what: { flexGrow: 1, flexBasis: "12rem", minInlineSize: 0 },
	project: { inlineSize: "auto", maxInlineSize: "12rem" },
	elapsed: { minInlineSize: "7ch", fontVariantNumeric: "tabular-nums", fontWeight: 600, fontSize: font.base, textAlign: "end", direction: "ltr", unicodeBidi: "isolate" },
	idleTime: { color: color.muted, fontWeight: 400 },
	button: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		paddingInline: space.lg,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: color.accent,
		color: color.accentFg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: 600,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
	},
	stop: { backgroundColor: color.danger, color: "light-dark(#ffffff, #18181b)" },
	icon: {
		display: "inline-grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		blockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	day: { display: "grid", gap: space.xxs },
	dayHead: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: space.md, paddingBlockEnd: space.xs, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, margin: 0, fontSize: font.xs, fontWeight: 600, color: color.muted },
	dayTotal: { fontVariantNumeric: "tabular-nums", color: color.fg },
	list: { display: "grid", margin: 0, padding: 0, listStyle: "none" },
	entry: {
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr) auto auto auto",
		alignItems: "center",
		gap: space.sm,
		minBlockSize: `calc(${density.control} + 12px)`,
		paddingInline: space.xs,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
	},
	desc: { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: space.sm, rowGap: space.xxs, minInlineSize: 0 },
	descButton: {
		minInlineSize: 0,
		minBlockSize: { default: null, "@media (pointer: coarse)": 44 },
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		overflowWrap: "anywhere",
		cursor: "text",
		borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	untitled: { color: color.muted, fontStyle: "italic" },
	tag: { display: "inline-flex", alignItems: "center", gap: space.xs, fontSize: font.xs, color: color.muted, whiteSpace: "nowrap" },
	dot: { inlineSize: 8, blockSize: 8, borderRadius: corner.pill, backgroundColor: series.color, flexShrink: 0 },
	range: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", display: { default: null, "@container (max-width: 28rem)": "none" } },
	dur: { fontVariantNumeric: "tabular-nums", fontWeight: 500, minInlineSize: "7ch", textAlign: "end", direction: "ltr", unicodeBidi: "isolate" },
	actions: { display: "flex" },
	wrap: { containerType: "inline-size", display: "grid", gap: space.lg, minInlineSize: 0, fontSize: font.sm, color: color.fg },
	empty: { margin: 0, color: color.muted, fontSize: font.sm },
})

const icon = <M>(h: Html.H<M>, d: string, fill = false) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "14", height: "14", fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs(fill ? { d, fill: "currentColor" } : { d, stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round" }),
	)

/** A running timer and the entries it has logged, by day, with totals. */
export const TimeTracker = Html.component({
	name: "TimeTracker",
	props: TimeTrackerProps,
	model: Schema.Struct({
		now: Schema.Number,
		what: Schema.String,
		project: Schema.NullOr(Schema.String),
		renaming: Schema.NullOr(Schema.String),
		rename: Schema.String,
	}),
	message: TimeTrackerMessage,
	events: TimeTrackerEvents,
}).make({
	init: ({ props }) => {
		const running = props.entries.find((e) => e.end === null)
		return { now: Date.now(), what: running?.description ?? "", project: running?.project ?? null, renaming: null, rename: "" }
	},
	subscriptions: ($) => [$.props.entries.some((e) => e.end === null) && clock($.props.id ?? "time")],
	update: {
		Ticked: ($, { now }) => $.evolve({ now }),
		TypedWhat: ($, { text }) => {
			const running = $.props.entries.find((e) => e.end === null)
			const next = $.evolve({ what: text })
			// a running entry's name follows the box
			return running === undefined ? next : next.emit(TimeTrackerEvents.RequestedRename({ id: running.id, description: text }))
		},
		PickedProject: ($, { project }) => {
			const running = $.props.entries.find((e) => e.end === null)
			const next = $.evolve({ project })
			return running === undefined ? next : next.emit(TimeTrackerEvents.RequestedMove({ id: running.id, project }))
		},
		ClickedStart: ($, { now }) =>
			$.evolve({ now }).emit(TimeTrackerEvents.RequestedStart({ description: $.model.what.trim(), project: $.model.project, start: new Date(now).toISOString() })),
		ClickedStop: ($, { now }) => {
			const running = $.props.entries.find((e) => e.end === null)
			return running === undefined
				? $.model
				: $.evolve({ now, what: "", project: null }).emit(TimeTrackerEvents.RequestedStop({ id: running.id, end: new Date(now).toISOString() })).run(HtmlCommand.focus(What, silent))
		},
		ClickedDiscard: ($) => {
			const running = $.props.entries.find((e) => e.end === null)
			return running === undefined ? $.model : $.evolve({ what: "", project: null }).emit(TimeTrackerEvents.RequestedDiscard({ id: running.id })).run(HtmlCommand.focus(What, silent))
		},
		ClickedContinue: ($, { id, now }) => {
			const entry = $.props.entries.find((e) => e.id === id)
			if (entry === undefined) return $.model
			const start = new Date(now).toISOString()
			const running = $.props.entries.find((e) => e.end === null)
			const next = $.evolve({ now, what: entry.description, project: entry.project })
			const stopped = running === undefined ? next : next.emit(TimeTrackerEvents.RequestedStop({ id: running.id, end: start }))
			return stopped.emit(TimeTrackerEvents.RequestedStart({ description: entry.description, project: entry.project, start }))
		},
		ClickedRename: ($, { id }) => {
			const entry = $.props.entries.find((e) => e.id === id)
			return entry === undefined ? $.model : $.evolve({ renaming: id, rename: entry.description }).run(HtmlCommand.focus(Rename, silent))
		},
		TypedRename: ($, { text }) => $.evolve({ rename: text }),
		FinishedRename: ($, { keep }) => {
			const id = $.model.renaming
			if (id === null) return $.model
			const entry = $.props.entries.find((e) => e.id === id)
			const next = $.evolve({ renaming: null }).run(HtmlCommand.focus(Name.at(id), silent))
			return keep && entry !== undefined && $.model.rename.trim() !== entry.description ? next.emit(TimeTrackerEvents.RequestedRename({ id, description: $.model.rename.trim() })) : next
		},
		ClickedDelete: ($, { id }) => $.emit(TimeTrackerEvents.RequestedDelete({ id })),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "time"
		const running = props.entries.find((e) => e.end === null)
		const now = model.now
		const projectOf = (id: string | null) => {
			const i = props.projects.findIndex((p) => p.id === id)
			return i === -1 ? undefined : { p: props.projects[i]!, i }
		}
		const time = new Intl.DateTimeFormat(props.locale, { timeZone: props.timeZone, hour: "numeric", minute: "2-digit" })
		const today = dayKey(new Date(now).toISOString(), props.timeZone)
		const yesterday = dayKey(new Date(now - 86400e3).toISOString(), props.timeZone)
		const dayName = (key: string) =>
			key === today ? "Today" : key === yesterday ? "Yesterday" : new Intl.DateTimeFormat(props.locale, { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(new Date(`${key}T12:00:00Z`))
		const days = dayTotals(props.entries.filter((e) => e.end !== null), now, props.timeZone)
		const elapsed = running === undefined ? 0 : entrySeconds(running, now)
		return h.section.attrs({ "aria-label": "Time tracker", ...sx(styles.wrap) }).children(
			h.form
				.attrs({ "aria-label": running === undefined ? "Start a timer" : "Running timer", ...(running === undefined ? {} : { "data-running": "" }), ...sx(styles.bar) })
				.on("submit", () => (running === undefined ? TimeTrackerMessage.ClickedStart({ now: Date.now() }) : undefined), { preventDefault: true })
				.children(
					Input(h, { style: styles.what })
						.ref(What)
						.attrs({ type: "text", "aria-label": "What are you working on?", placeholder: "What are you working on?", dir: "auto", maxlength: "200" })
						.value(model.what)
						.on("input", ({ value }) => TimeTrackerMessage.TypedWhat({ text: value })),
					Select(h, { size: "sm", style: styles.project })
						.attrs({ "aria-label": "Project" })
						.value(model.project ?? "")
						.on("change", ({ value }) => TimeTrackerMessage.PickedProject({ project: value === "" ? null : value }))
						.children(
							h.option.key("none").attrs({ value: "" }).children("No project"),
							props.projects.map((p) => h.option.key(p.id).attrs({ value: p.id }).children(p.label)),
						),
					h.span.attrs({ role: "timer", "aria-label": running === undefined ? "Not running" : `Running for ${spokenDuration(elapsed)}`, ...sx(styles.elapsed, running === undefined && styles.idleTime) }).children(formatDuration(elapsed)),
					running === undefined
						? h.button.key("start").attrs({ type: "submit", ...sx(styles.button) }).children(icon(h, "M5 3l8 5-8 5z", true), "Start")
						: h.button.key("stop").attrs({ type: "button", ...sx(styles.button, styles.stop) }).on("click", () => TimeTrackerMessage.ClickedStop({ now: Date.now() })).children(icon(h, "M4 4h8v8H4z", true), "Stop"),
					running === undefined ? null : h.button.attrs({ type: "button", "aria-label": "Discard this timer", title: "Discard", ...sx(styles.icon) }).on("click", TimeTrackerMessage.ClickedDiscard()).children(icon(h, "M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5")),
				),
			days.length === 0
				? h.p.attrs(sx(styles.empty)).children("Nothing logged yet. Say what you're on and press Start.")
				: days.map((d) =>
					h.section.key(d.day).attrs({ "aria-labelledby": `${base}-${d.day}`, ...sx(styles.day) }).children(
						h.h3.attrs({ id: `${base}-${d.day}`, ...sx(styles.dayHead) }).children(
							h.span.children(dayName(d.day)),
							h.span.attrs({ "aria-label": `Total ${spokenDuration(d.seconds)}`, ...sx(styles.dayTotal) }).children(formatDuration(d.seconds)),
						),
						h.ul.attrs(sx(styles.list)).children(
							d.entries.map((e) => {
								const proj = projectOf(e.project)
								const secs = entrySeconds(e, now)
								const label = e.description === "" ? "(no description)" : e.description
								return h.li.key(e.id).attrs(sx(styles.entry)).children(
									h.div.attrs(sx(styles.desc)).children(
										model.renaming === e.id
											? Input(h, { size: "sm" })
												.ref(Rename)
												.attrs({ type: "text", "aria-label": "Rename entry", dir: "auto", maxlength: "200" })
												.value(model.rename)
												.on("input", ({ value }) => TimeTrackerMessage.TypedRename({ text: value }))
												.on("keydown", ({ key }) => (key === "Enter" ? TimeTrackerMessage.FinishedRename({ keep: true }) : key === "Escape" ? TimeTrackerMessage.FinishedRename({ keep: false }) : undefined), { preventDefault: true })
												.on("blur", TimeTrackerMessage.FinishedRename({ keep: true }))
											: h.button
												.ref(Name.at(e.id))
												.attrs({ type: "button", title: "Rename", ...sx(styles.descButton, e.description === "" && styles.untitled) })
												.on("click", TimeTrackerMessage.ClickedRename({ id: e.id }))
												.children(label),
										proj === undefined ? null : h.span.attrs(sx(styles.tag)).children(h.span.attrs({ "aria-hidden": "true", ...sx(slotOf(proj.p.color, proj.i), styles.dot) }), proj.p.label),
									),
									h.span.attrs(sx(styles.range)).children(`${time.format(new Date(e.start))}–${time.format(new Date(e.end!))}`),
									h.span.attrs({ "aria-label": spokenDuration(secs), ...sx(styles.dur) }).children(formatDuration(secs)),
									h.div.attrs(sx(styles.actions)).children(
										h.button.attrs({ type: "button", "aria-label": `Continue ${label}`, title: "Continue", ...sx(styles.icon) }).on("click", () => TimeTrackerMessage.ClickedContinue({ id: e.id, now: Date.now() })).children(icon(h, "M5 3l8 5-8 5z", true)),
										h.button.attrs({ type: "button", "aria-label": `Delete ${label}`, title: "Delete", ...sx(styles.icon) }).on("click", TimeTrackerMessage.ClickedDelete({ id: e.id })).children(icon(h, "M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5")),
									),
								)
							}),
						),
					)),
		)
	},
})
