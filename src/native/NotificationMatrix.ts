import * as Native from "@effect/ui-native/Native"
import { cadenceOf, cellOn, channelState, NotificationMatrixLogic, NotificationMatrixMessage } from "../NotificationMatrix.core.ts"
import { labels } from "../locale/labels.ts"
import { notificationMatrixLabels } from "../locale/en/notificationMatrix.ts"
import { Checkbox } from "./Checkbox.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { themed, themeOf } from "./Theme.ts"

export { NotificationMatrixEvents, NotificationMatrixLogic, NotificationMatrixMessage, NotificationMatrixProps } from "../NotificationMatrix.core.ts"

const { t } = labels(notificationMatrixLabels)

// Notification Matrix on a phone: the same rules as the browser's (../NotificationMatrix.core.ts).
// Each event is a row with a box per channel at its end, under a header that names the channels and
// ticks one for every event. A locked box shows ticked and says why under its event; a channel not
// set up says what to do under the card. Then how often each channel sends.
//
//   NotificationMatrix(h, { props: { label: "Notifications", channels, groups, value: model.prefs },
//     onEmit: { RequestedChange: ({ value, cadence }) => Msg.SavedPrefs({ value, cadence }) } })

/** A channel's column: a full touch target, with room for a short name. */
const COLUMN = 52

const styles = themed((t) => ({
	root: { gap: t.space.md, width: "100%" },
	title: { ...t.type.section, color: t.color.fg },
	card: { borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.card, borderCurve: "continuous", backgroundColor: t.color.panel, overflow: "hidden" },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingStart: t.space.md, paddingEnd: t.space.xs, minHeight: t.density.row },
	head: { backgroundColor: t.color.app, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, paddingVertical: t.space.xs },
	ruled: { borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs, paddingVertical: t.space.sm },
	corner: { ...t.type.meta, color: t.color.muted, flex: 1 },
	column: { width: COLUMN, alignItems: "center" },
	channel: { ...t.type.meta, color: t.color.fg, textAlign: "center" },
	off: { color: t.color.faint },
	group: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.md, paddingTop: t.space.md, paddingBottom: t.space.xs, backgroundColor: t.color.app },
	label: { ...t.type.body, color: t.color.fg },
	hint: { ...t.type.meta, color: t.color.muted },
	note: { ...t.type.meta, color: t.color.muted },
	cadence: { gap: t.space.sm },
	cadenceLabel: { ...t.type.control, color: t.color.fg },
} as const))

export const NotificationMatrix = Native.component(NotificationMatrixLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const base = props.id ?? "notify"
		const unset = props.channels.filter((c) => c.unavailable !== undefined)
		const cadenced = props.channels.filter((c) => c.unavailable === undefined && (c.cadences ?? []).length > 1)
		return h.view.style(s.root).prop("testID", base).children(
			h.text.style(s.title).prop("role", "heading").children(props.label),
			h.view.style(s.card).children(
				h.view.key("head").style({ ...s.row, ...s.head }).children(
					h.text.style(s.corner).children(t(h, "notificationMatrix.tellMeAbout")),
					props.channels.map((ch) => {
						const off = ch.unavailable !== undefined
						const state = channelState(props.groups, model.value, ch.id)
						return h.view.key(ch.id).style(s.column).children(
							h.text.style({ ...s.channel, ...(off ? s.off : {}) }).prop("numberOfLines", 1).children(ch.name),
							Checkbox(h, {
								key: `all-${ch.id}`,
								checked: state === "on",
								indeterminate: state === "mixed",
								disabled: off,
								ariaLabel: t(h, "notificationMatrix.everyEventBy", { name: ch.name }),
								onToggle: () => NotificationMatrixMessage.ToggledChannel({ channel: ch.id }),
								testID: `${base}-all-${ch.id}`,
							}),
						)
					}),
				),
				props.groups.map((g) =>
					h.view.key(`group:${g.name}`).children(
						h.text.style(s.group).prop("role", "heading").children(g.name),
						g.events.map((e) => {
							const locks = props.channels.flatMap((ch) => {
								const why = e.locked?.[ch.id]
								return why === undefined ? [] : [t(h, "notificationMatrix.alwaysBy", { name: ch.name, reason: why })]
							})
							return h.view.key(e.id).style({ ...s.row, ...s.ruled }).children(
								h.view.style(s.text).children(
									h.text.style(s.label).children(e.label),
									e.hint !== undefined && h.text.style(s.hint).children(e.hint),
									locks.map((line) => h.text.key(line).style(s.hint).children(line)),
								),
								props.channels.map((ch) => {
									const lock = e.locked?.[ch.id]
									const why = lock ?? ch.unavailable
									return h.view.key(ch.id).style(s.column).children(Checkbox(h, {
										checked: cellOn(model.value, e, ch),
										disabled: ch.unavailable !== undefined,
										readOnly: lock !== undefined,
										ariaLabel: t(h, "notificationMatrix.labelByName", { label: e.label, name: ch.name }),
										...(why === undefined ? {} : { description: why }),
										onToggle: () => NotificationMatrixMessage.ToggledCell({ event: e.id, channel: ch.id }),
										testID: `${base}-${e.id}-${ch.id}`,
									}))
								}),
							)
						}),
					)),
			),
			unset.map((ch) => h.text.key(`unset:${ch.id}`).style(s.note).children(`${ch.name}: ${ch.unavailable}`)),
			cadenced.map((ch) =>
				h.view.key(`cadence:${ch.id}`).style(s.cadence).children(
					h.text.style(s.cadenceLabel).children(t(h, "notificationMatrix.howOftenByName", { name: ch.name })),
					SegmentedControl(h, {
						key: `cadence:${ch.id}`,
						label: t(h, "notificationMatrix.howOftenByName", { name: ch.name }),
						value: cadenceOf(model.cadence, ch) ?? null,
						options: (ch.cadences ?? []).map((c) => ({ value: c, label: c })),
						size: "sm",
						onChange: (cadence) => NotificationMatrixMessage.PickedCadence({ channel: ch.id, cadence }),
						testID: `${base}-cadence-${ch.id}`,
					}),
				)),
		)
	},
})
