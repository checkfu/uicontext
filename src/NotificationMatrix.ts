import { Component } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { boxKey, cellOn, channelState, hasCadence, hasLocks, NotificationMatrixLogic, NotificationMatrixMessage } from "./NotificationMatrix.core.ts"
import { Checkbox } from "./Checkbox.ts"
import { Select } from "./FormControls.ts"
import { sx, visuallyHidden } from "./Sx.ts"
import { color, corner, font, leading, space, stroke, weight } from "./tokens.stylex.ts"
import { labels } from "./Locale.ts"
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
// `channelState` works on a value alone. The rules live in ./NotificationMatrix.core.ts, shared with
// the phone's view.

export {
	boxKey,
	cellOn,
	channelState,
	NotificationMatrixEvents,
	NotificationMatrixLogic,
	NotificationMatrixMessage,
	NotificationMatrixProps,
	NotifyChannel,
	NotifyEvent,
	NotifyGroup,
	NotifyValue,
	setCell,
} from "./NotificationMatrix.core.ts"

const Box = /* @__PURE__ */ Html.ref("NotificationMatrix.box", "input")
const silent = () => Component.noop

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
	reason: { maxInlineSize: "9rem", fontSize: font.xs, fontWeight: weight.regular, color: color.muted, lineHeight: leading.label },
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

/** Events by channels as a grid of boxes, with a box per channel for all of it, locked boxes, and how often each channel sends. */
export const NotificationMatrix = /* @__PURE__ */ Html.component(NotificationMatrixLogic).make({
	// the core ticks boxes and moves the tab stop; the browser moves focus after it
	update: {
		PressedKey: ($) => $.run(HtmlCommand.focus(Box.at($.model.at), silent)),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "notify"
		const cadences = hasCadence(props.channels)
		const locks = hasLocks(props.groups)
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
												ariaLabel: t(h, "notificationMatrix.everyEventBy", { name: ch.name }),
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
										const on = cellOn(model.value, e, ch)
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
					cadences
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
