import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { direction, inlineKey } from "./Direction.ts"
import { Checkbox } from "./Checkbox.ts"
import { Select } from "./FormControls.ts"
import { sx, visuallyHidden } from "./Sx.ts"
import { color, corner, font, space, stroke, weight } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { notificationMatrixLabels } from "./locale/en/notificationMatrix.ts"

const { t } = labels(notificationMatrixLabels)

// NotificationMatrix: what to be told about, and where: a settings page's notifications, a team's
// alert routing, a project's watch settings. A row per event in groups, a column per channel (email,
// push, a chat app), a box where they cross. The box over each column turns the whole channel on or
// off, and shows when it's partly on. Some events can't be turned off on some channels, such as
// security mail; they show ticked and say why. A channel that isn't set up yet is greyed out, with
// what to do. Under each channel, how often it sends. From the keyboard the boxes are one stop: the
// arrows move between them and Space ticks.
//
//   NotificationMatrix(h, { props: { label: "Notifications", channels, groups, value: model.prefs },
//     onEmit: { RequestedChange: ({ value, cadence }) => Msg.SavedPrefs({ value, cadence }) } })
//
// `channelState` works on a value alone.

export const NotifyChannel = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** Not set up: why, and what to do. "Connect a chat app in Integrations". */
	unavailable: Schema.optional(Schema.String),
	/** How often it can send, the first by default: "Right away", "Daily digest". */
	cadences: Schema.optional(Schema.Array(Schema.String)),
})
export type NotifyChannel = typeof NotifyChannel.Type

export const NotifyEvent = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	hint: Schema.optional(Schema.String),
	/** Channels this always goes to, and why: { email: "Security mail always sends" }. */
	locked: Schema.optional(Schema.Record(Schema.String, Schema.String)),
})
export type NotifyEvent = typeof NotifyEvent.Type

export const NotifyGroup = /* @__PURE__ */ Schema.Struct({ name: Schema.String, events: Schema.Array(NotifyEvent) })
export type NotifyGroup = typeof NotifyGroup.Type

/** By event id, the channel ids it goes to. */
export const NotifyValue = /* @__PURE__ */ Schema.Record(Schema.String, Schema.Array(Schema.String))
export type NotifyValue = typeof NotifyValue.Type

/** Whether a channel is on for every event, none, or some ("mixed"); locked boxes don't count. */
export const channelState = (groups: ReadonlyArray<NotifyGroup>, value: NotifyValue, channel: string): "on" | "off" | "mixed" => {
	const free = groups.flatMap((g) => g.events).filter((e) => e.locked?.[channel] === undefined)
	const on = free.filter((e) => (value[e.id] ?? []).includes(channel)).length
	return on === 0 ? "off" : on === free.length ? "on" : "mixed"
}

export const NotificationMatrixProps = /* @__PURE__ */ Schema.Struct({
	/** What it sets: "Notifications". */
	label: Schema.String,
	channels: Schema.Array(NotifyChannel),
	groups: Schema.Array(NotifyGroup),
	value: NotifyValue,
	/** By channel id, how often it sends: one of its `cadences`. */
	cadence: Schema.optional(Schema.Record(Schema.String, Schema.String)),
	/** Starts the ids inside it, unique on the page; "notify" by default. */
	id: Schema.optional(Schema.String),
})
export type NotificationMatrixProps = typeof NotificationMatrixProps.Type

export const NotificationMatrixEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** A box, a channel or a cadence changed. */
	RequestedChange: { value: NotifyValue, cadence: Schema.Record(Schema.String, Schema.String) },
})

const NotificationMatrixMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ToggledCell: { event: Schema.String, channel: Schema.String },
	ToggledChannel: { channel: Schema.String },
	PickedCadence: { channel: Schema.String, cadence: Schema.String },
	PressedKey: { key: Schema.String, event: Schema.String, channel: Schema.String },
	FocusedCell: { event: Schema.String, channel: Schema.String },
	PressedLocked: {},
})

const Box = /* @__PURE__ */ Html.ref("NotificationMatrix.box", "input")
const silent = () => Component.noop
const boxKey = (event: string, channel: string) => `${event}|${channel}`

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, minInlineSize: 0 },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	note: { margin: 0, fontSize: font.xs, color: color.muted },
	scroll: { overflowX: "auto", overscrollBehavior: "contain", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	// every channel keeps its width, so its boxes stay a full tap wide; a narrow screen scrolls
	table: { inlineSize: "100%", minInlineSize: "max-content", borderCollapse: "collapse", fontSize: font.sm },
	th: {
		paddingBlock: space.md,
		paddingInline: space.sm,
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
		backgroundColor: color.app,
		fontWeight: weight.medium,
		color: color.fg,
		textAlign: "center",
		verticalAlign: "bottom",
		inlineSize: "6.5rem",
	},
	corner: { textAlign: "start", inlineSize: "10rem" },
	channel: { display: "grid", justifyItems: "center", gap: space.xs },
	unavailable: { color: color.muted },
	reason: { maxInlineSize: "9rem", fontSize: font.xs, fontWeight: weight.regular, color: color.muted, lineHeight: 1.35 },
	groupRow: { backgroundColor: color.app },
	group: { paddingBlock: space.sm, paddingInline: space.md, fontSize: font.xs, fontWeight: weight.semibold, color: color.muted, textAlign: "start" },
	event: { paddingBlock: space.sm, paddingInline: space.md, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, textAlign: "start", fontWeight: weight.regular, color: color.fg },
	hint: { display: "block", fontSize: font.xs, color: color.muted },
	cell: { borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, textAlign: "center" },
	label: {
		display: "inline-grid",
		placeItems: "center",
		minInlineSize: { default: "2rem", "@media (pointer: coarse)": 44 },
		minBlockSize: { default: "2rem", "@media (pointer: coarse)": 44 },
		cursor: { default: "pointer", ":has(:disabled, [aria-disabled=true])": "not-allowed" },
	},
	box: { inlineSize: 16, blockSize: 16, margin: 0, accentColor: color.fg, cursor: "inherit" },
	foot: { paddingBlock: space.sm, paddingInline: space.sm, backgroundColor: color.app, textAlign: "center" },
	footLabel: { paddingInline: space.md, textAlign: "start", fontSize: font.xs, fontWeight: weight.medium, color: color.muted, backgroundColor: color.app },
	cadence: { inlineSize: "auto", maxInlineSize: "100%" },
})

const setCell = (value: NotifyValue, event: string, channel: string, on: boolean): NotifyValue => {
	const now = value[event] ?? []
	const next = on ? (now.includes(channel) ? now : [...now, channel]) : now.filter((c) => c !== channel)
	return { ...value, [event]: next }
}

/** Events by channels as a grid of boxes, with a box per channel for all of it, locked boxes, and how often each channel sends. */
export const NotificationMatrix = /* @__PURE__ */ Html.component({
	name: "NotificationMatrix",
	props: NotificationMatrixProps,
	model: Schema.Struct({
		value: NotifyValue,
		cadence: Schema.Record(Schema.String, Schema.String),
		// the box that's the tab stop
		at: Schema.String,
	}),
	message: NotificationMatrixMessage,
	events: NotificationMatrixEvents,
	reads: { locale: localeSource, direction },
}).make({
	init: ({ props }) => {
		const first = props.groups[0]?.events[0]?.id ?? ""
		const channel = props.channels.find((c) => c.unavailable === undefined)?.id ?? ""
		// locked boxes are on whatever the value says
		let value = props.value
		for (const e of props.groups.flatMap((g) => g.events)) for (const c of Object.keys(e.locked ?? {})) value = setCell(value, e.id, c, true)
		return { value, cadence: props.cadence ?? {}, at: boxKey(first, channel) }
	},
	update: {
		ToggledCell: ($, { event, channel }) => {
			const e = $.props.groups.flatMap((g) => g.events).find((x) => x.id === event)
			const ch = $.props.channels.find((c) => c.id === channel)
			if (e === undefined || ch === undefined || ch.unavailable !== undefined || e.locked?.[channel] !== undefined) return $.model
			const value = setCell($.model.value, event, channel, !($.model.value[event] ?? []).includes(channel))
			return $.evolve({ value, at: boxKey(event, channel) }).emit(NotificationMatrixEvents.RequestedChange({ value, cadence: $.model.cadence }))
		},
		ToggledChannel: ($, { channel }) => {
			const ch = $.props.channels.find((c) => c.id === channel)
			if (ch === undefined || ch.unavailable !== undefined) return $.model
			// mixed or off turns it all on; on turns it all off
			const on = channelState($.props.groups, $.model.value, channel) !== "on"
			let value = $.model.value
			for (const e of $.props.groups.flatMap((g) => g.events)) if (e.locked?.[channel] === undefined) value = setCell(value, e.id, channel, on)
			return $.evolve({ value }).emit(NotificationMatrixEvents.RequestedChange({ value, cadence: $.model.cadence }))
		},
		PickedCadence: ($, { channel, cadence }) => {
			const next = { ...$.model.cadence, [channel]: cadence }
			return $.evolve({ cadence: next }).emit(NotificationMatrixEvents.RequestedChange({ value: $.model.value, cadence: next }))
		},
		PressedLocked: ($) => $.model,
		FocusedCell: ($, { event, channel }) => $.evolve({ at: boxKey(event, channel) }),
		PressedKey: ($, { key, event, channel }) => {
			const events = $.props.groups.flatMap((g) => g.events)
			const channels = $.props.channels.filter((c) => c.unavailable === undefined)
			const r = events.findIndex((e) => e.id === event)
			const c = channels.findIndex((x) => x.id === channel)
			const k = inlineKey(key, $.reads.direction)
			const to =
				k === "ArrowDown" ? [Math.min(events.length - 1, r + 1), c]
				: k === "ArrowUp" ? [Math.max(0, r - 1), c]
				: k === "ArrowRight" ? [r, Math.min(channels.length - 1, c + 1)]
				: k === "ArrowLeft" ? [r, Math.max(0, c - 1)]
				: k === "Home" ? [r, 0]
				: k === "End" ? [r, channels.length - 1]
				: null
			if (to === null) return $.model
			const e = events[to[0]!]
			const ch = channels[to[1]!]
			if (e === undefined || ch === undefined) return $.model
			const key2 = boxKey(e.id, ch.id)
			return $.evolve({ at: key2 }).run(HtmlCommand.focus(Box.at(key2), silent))
		},
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "notify"
		const events = props.groups.flatMap((g) => g.events)
		const hasCadence = props.channels.some((c) => (c.cadences ?? []).length > 1)
		const locks = events.some((e) => Object.keys(e.locked ?? {}).length > 0)
		return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.root) }).children(
			h.h3.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(props.label),
			h.div.attrs(sx(styles.scroll)).children(
				h.table.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.table) }).children(
					h.thead.children(
						h.tr.children(
							h.th.attrs({ scope: "col", ...sx(styles.th, styles.corner) }).children(t(h, "notificationMatrix.tellMeAbout")),
							props.channels.map((ch) => {
								const state = channelState(props.groups, model.value, ch.id)
								const off = ch.unavailable !== undefined
								return h.th.key(ch.id).attrs({ scope: "col", ...sx(styles.th, off && styles.unavailable) }).children(
									h.span.attrs(sx(styles.channel)).children(
										ch.name,
										off
											? h.span.attrs(sx(styles.reason)).children(ch.unavailable)
											: Checkbox(h, {
												key: `all-${ch.id}`,
												checked: state === "on",
												indeterminate: state === "mixed",
												ariaLabel: `Every event by ${ch.name}`,
												onToggle: () => NotificationMatrixMessage.ToggledChannel({ channel: ch.id }),
											}),
									),
								)
							}),
						),
					),
					props.groups.map((g) =>
						h.tbody.key(g.name).children(
							h.tr.attrs(sx(styles.groupRow)).children(h.th.attrs({ scope: "colgroup", colspan: String(props.channels.length + 1), ...sx(styles.group) }).children(g.name)),
							g.events.map((e) =>
								h.tr.key(e.id).children(
									h.th.attrs({ scope: "row", id: `${base}-${e.id}`, ...sx(styles.event) }).children(e.label, e.hint === undefined ? null : h.span.attrs(sx(styles.hint)).children(e.hint)),
									props.channels.map((ch) => {
										const key = boxKey(e.id, ch.id)
										const lock = e.locked?.[ch.id]
										const off = ch.unavailable !== undefined
										const on = !off && (lock !== undefined || (model.value[e.id] ?? []).includes(ch.id))
										return h.td.key(ch.id).attrs(sx(styles.cell)).children(
											h.label.attrs({ title: lock ?? ch.unavailable, ...sx(styles.label) }).children(
												h.input
													.ref(Box.at(key))
													.attrs({
														type: "checkbox",
														tabindex: model.at === key ? "0" : "-1",
														// locked boxes stay reachable by the arrows, so they're marked rather than disabled
														"aria-disabled": lock !== undefined ? "true" : undefined,
														"aria-describedby": lock !== undefined ? `${base}-locked` : undefined,
														...sx(styles.box),
													})
													.checked(on)
													.disabled(off)
													.on("click", () => (lock === undefined ? undefined : NotificationMatrixMessage.PressedLocked()), { preventDefault: true })
													.on("change", NotificationMatrixMessage.ToggledCell({ event: e.id, channel: ch.id }))
													.on("focus", NotificationMatrixMessage.FocusedCell({ event: e.id, channel: ch.id }))
													.on("keydown", ({ key: k }) => (k.startsWith("Arrow") || k === "Home" || k === "End" ? NotificationMatrixMessage.PressedKey({ key: k, event: e.id, channel: ch.id }) : undefined), { preventDefault: true }),
												h.span.attrs(sx(visuallyHidden)).children(t(h, "notificationMatrix.labelByName", { label: e.label, name: ch.name })),
											),
										)
									}),
								)),
						)),
					hasCadence
						? h.tfoot.children(
							h.tr.children(
								h.th.attrs({ scope: "row", ...sx(styles.footLabel) }).children(t(h, "notificationMatrix.howOften")),
								props.channels.map((ch) => {
									const options = ch.cadences ?? []
									return h.td.key(ch.id).attrs(sx(styles.foot)).children(
										options.length < 2 || ch.unavailable !== undefined
											? null
											: Select(h, { size: "sm", style: styles.cadence })
												.attrs({ "aria-label": t(h, "notificationMatrix.howOftenByName", { name: ch.name }) })
												.value(model.cadence[ch.id] ?? options[0]!)
												.on("change", ({ value }) => NotificationMatrixMessage.PickedCadence({ channel: ch.id, cadence: value }))
												.children(options.map((o) => h.option.key(o).attrs({ value: o }).children(o))),
									)
								}),
							),
						)
						: null,
				),
			),
			locks ? h.p.attrs({ id: `${base}-locked`, ...sx(styles.note) }).children(t(h, "notificationMatrix.someBoxesAreAlways")) : null,
		)
	},
})
