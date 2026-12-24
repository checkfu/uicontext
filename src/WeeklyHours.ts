import type { Html } from "effect/ui/html"
import { ToggleGroup as KitToggleGroup } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { firstDayOfWeek, type IsoTime } from "./dates/DateMath.ts"
import { overnight, weekdayName, weekOrder, type WeeklyHours as Hours } from "./domain/WeeklyHours.ts"
import { labels, localeRead } from "./locale/labels.ts"
import { weeklyHoursLabels } from "./locale/en/weeklyHours.ts"
import { liveRegion, sx, visuallyHidden } from "./Sx.ts"
import { TimePicker } from "./TimePicker.ts"
import { color, corner, density, font, leading, motion, space, state, stroke, weight } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"

export { daysSummary, hoursSummary, overnight, weekOrder, WeeklyHours as WeeklyHoursValue, withDay, withinHours, workingHours } from "./domain/WeeklyHours.ts"

const { t } = labels(weeklyHoursLabels)

// WeeklyHours: the days of the week something runs, as a row of round day buttons, and the hours it
// runs between, as two time pickers: when notifications are delivered, when a bot answers, a quiet
// window at night. The caller keeps the value; every change asks with `onChange` and the whole new
// value. A `to` before `from` runs past midnight, and the picker says so.
//
//   WeeklyHours(h, { label: "Delivery schedule", value: model.hours, onChange: (hours) => Msg.ChangedHours({ hours }) })
//
// The day buttons are one Tab stop: the arrow keys move between them, Space or Enter turns one on or off.

export interface WeeklyHoursOptions<M> {
	/** Names it among others in the same view. */
	readonly key?: string | undefined
	/** The group's name: "Delivery schedule". */
	readonly label: string
	/** Show the label to screen readers only, for a row that already names it. */
	readonly hideLabel?: boolean | undefined
	/** A line under the label: "Notifications wait until the next time in these hours." */
	readonly description?: string | undefined
	readonly value: Hours
	/** The whole new value: store it and pass it back as `value`. */
	readonly onChange: (value: Hours) => M
	/** A 12-hour clock with AM and PM; the reader's clock when left out. */
	readonly hour12?: boolean | undefined
	/** Minutes between the times offered; 30 by default. */
	readonly step?: number | undefined
	/** The day the week starts on, 0 for Sunday; the reader's when left out. */
	readonly firstDay?: number | undefined
	readonly disabled?: boolean | undefined
}

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.lg, minInlineSize: 0, margin: 0, padding: 0, borderWidth: 0 },
	// a legend sits outside its fieldset's flow, so the gap under it is its own
	legend: { padding: 0, paddingBlockEnd: space.lg, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	description: { margin: 0, marginBlockStart: `calc(-1 * ${space.md})`, fontSize: font.sm, color: color.muted },
	days: { display: "flex", flexWrap: "wrap", gap: space.sm },
	day: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		inlineSize: density.control,
		blockSize: density.control,
		margin: 0,
		padding: 0,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.lineStrong, ":is([aria-pressed=true])": color.accent },
		borderRadius: corner.pill,
		backgroundColor: {
			default: "transparent",
			":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([aria-pressed=true])": color.accent,
			":is([aria-pressed=true]):hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.accentDeep },
		},
		color: { default: color.muted, ":is([aria-pressed=true])": color.accentFg },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		lineHeight: leading.solid,
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		opacity: { default: 1, ":disabled": state.disabled },
		// a hover appears at once and fades out
		transitionProperty: "background-color, border-color, color, transform",
		transitionDuration: { default: motion.base, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "0s" } },
		transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":active:not(:disabled)": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		WebkitTapHighlightColor: "transparent",
		// a finger gets 44px around it
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	times: { display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: space.md },
	time: { flexGrow: 1, flexBasis: "7rem", minInlineSize: 0, maxInlineSize: "14rem" },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
})

/** The days a week runs as round buttons, and the hours between two times. */
export const WeeklyHours = <M>(h: Html.H<M>, options: WeeklyHoursOptions<M>) => {
	const locale = localeRead(h)?.locale
	const value = options.value
	const id = `weekly-${(options.key ?? options.label).toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-")}`
	const days = weekOrder(options.firstDay ?? firstDayOfWeek(locale))
	const disabled = options.disabled === true
	const time = (edge: "from" | "to", at: IsoTime) =>
		h.div.attrs(sx(styles.time)).children(
			TimePicker(h, {
				key: `${id}-${edge}`,
				props: {
					id: `${id}-${edge}`,
					label: t(h, edge === "from" ? "weeklyHours.from" : "weeklyHours.to"),
					value: at,
					step: options.step ?? 30,
					// hours always have both ends: a cleared field keeps the time it had
					disabled,
					...(options.hour12 === undefined ? {} : { hour12: options.hour12 }),
					...(locale === undefined ? {} : { locale }),
				},
				onEmit: { RequestedChange: ({ value: picked }) => (picked === null || picked === at ? undefined : options.onChange({ ...value, [edge]: picked })) },
			}),
		)
	return h.fieldset
		.key(options.key ?? id)
		.attrs({ id, "aria-describedby": options.description === undefined ? undefined : `${id}-d`, ...sx(styles.root) })
		.children(
			h.legend.attrs(sx(styles.legend, options.hideLabel === true && visuallyHidden)).children(options.label),
			options.description !== undefined && h.p.attrs({ id: `${id}-d`, ...sx(styles.description) }).children(options.description),
			KitToggleGroup(h, {
				key: `${id}-days`,
				props: { value: value.days.map(String), items: days.map((d) => ({ value: String(d), disabled })), multiple: true, orientation: "horizontal", disabled },
				onEmit: ({ value: picked }) => options.onChange({ ...value, days: picked.map(Number).sort((a, b) => a - b) }),
				view: (group) =>
					group.root(h.div).attrs({ "aria-label": t(h, "weeklyHours.days"), ...sx(styles.days) }).children(
						days.map((d) =>
							group
								.item({
									element: h.button.key(String(d)).attrs({ type: "button", "aria-label": weekdayName(d, locale, "long"), title: weekdayName(d, locale, "long"), ...sx(styles.day) }),
									value: String(d),
								})
								.children(h.span.attrs({ "aria-hidden": "true" }).children(weekdayName(d, locale, "narrow"))),
						),
					),
			}),
			h.div.attrs(sx(styles.times)).children(time("from", value.from), time("to", value.to)),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.note) }).children(overnight(value) ? t(h, "weeklyHours.nextDay") : null),
		)
}
