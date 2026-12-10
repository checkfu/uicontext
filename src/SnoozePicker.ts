import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { IsoDateTime } from "./dates/DateMath.ts"
import { labels } from "./locale/labels.ts"
import { localeOf } from "./Locale.ts"
import { snoozePickerLabels } from "./locale/en/snoozePicker.ts"
import { enterPick, snoozeRows, type SnoozePreset } from "./SnoozePicker.core.ts"
import { liveRegion, sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"

export { formatSnooze, parseSnooze, type SnoozeContext, type SnoozePreset } from "./dates/Snooze.ts"

const { t } = labels(snoozePickerLabels)

// SnoozePicker: when to bring something back. A field that reads typed words against now ("4 pm",
// "in 2 days", "tomorrow 9am", "next fri"), then quick picks, each with the moment it stands for.
// Enter takes what was typed, or the first pick. Put it in a popover or a menu's panel; the app owns
// what's typed and what a pick does. Pass `presets` to change the picks, such as "Next cycle" with
// the `until` the app worked out.
//
//   SnoozePicker(h, { now: "2026-12-09T22:10", text: model.snoozeText, onText: (text) => Msg.Typed({ text }),
//     onChange: (until) => Msg.Snoozed({ until }) })

const styles = stylex.create({
	root: { display: "grid", gap: space.xs, minInlineSize: 0, inlineSize: "min(100%, 20rem)" },
	subject: { margin: 0, paddingInline: space.sm, paddingBlock: space.xs, fontSize: font.sm, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	input: {
		boxSizing: "border-box",
		inlineSize: "100%",
		blockSize: density.field,
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus-visible": color.focusRing },
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		font: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: 0,
		"::placeholder": { color: color.faint },
	},
	list: { display: "grid", margin: 0, padding: 0, listStyle: "none" },
	choice: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		inlineSize: "100%",
		minBlockSize: density.menuRow,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		transitionProperty: "background-color",
		transitionDuration: { default: motion.base, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "0s" } },
		color: color.fg,
		font: "inherit",
		fontSize: font.base,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	typed: { fontWeight: weight.medium },
	label: { flexGrow: 1, minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	when: { flexShrink: 0, fontSize: font.sm, color: color.faint, fontVariantNumeric: "tabular-nums" },
	unread: { margin: 0, paddingInline: space.sm, paddingBlock: space.xs, fontSize: font.sm, color: color.faint },
})

export interface SnoozePickerOptions<M> {
	readonly key?: string | undefined
	/** now, on the person's clock: "2026-12-09T22:10" */
	readonly now: IsoDateTime
	/** what's typed in the field */
	readonly text: string
	readonly onText: (text: string) => M
	/** the moment picked, on the person's clock */
	readonly onChange: (until: IsoDateTime) => M
	/** the quick picks; an hour, three hours, tomorrow, next week and a month by default */
	readonly presets?: ReadonlyArray<SnoozePreset> | undefined
	/** what's being snoozed, shown above the field: "LAB-151 · Export drops rows" */
	readonly subject?: string | undefined
	/** the time a day-only pick comes back at; "09:00" by default */
	readonly morning?: string | undefined
	readonly firstDayOfWeek?: number | undefined
	readonly locale?: string | undefined
}

/** A field and quick picks to choose when something comes back. */
export const SnoozePicker = <M>(h: Html.H<M>, options: SnoozePickerOptions<M>) => {
	const locale = localeOf(h, options.locale)
	const rows = snoozeRows({ text: options.text, presets: options.presets, now: options.now, locale, firstDay: options.firstDayOfWeek, morning: options.morning }, (key) => t(h, key))
	const pick = enterPick(rows, options.text)
	const unread = options.text.trim() !== "" && rows[0]?.key !== "typed"
	return h.div.key(options.key ?? "snooze").attrs({ role: "group", "aria-label": t(h, "snoozePicker.label"), ...sx(styles.root) }).children(
		options.subject !== undefined && h.p.attrs(sx(styles.subject)).children(options.subject),
		h.input
			.attrs({ type: "text", "aria-label": t(h, "snoozePicker.label"), placeholder: t(h, "snoozePicker.placeholder"), autocomplete: "off", spellcheck: "false", ...sx(styles.input) })
			.value(options.text)
			.on("input", ({ value }) => options.onText(value))
			.on("keydown", ({ key, composing }) => (key === "Enter" && !composing && pick !== null ? options.onChange(pick) : undefined), { preventDefault: true }),
		h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.unread) }).children(unread ? t(h, "snoozePicker.unread") : null),
		h.ul.attrs({ "aria-label": t(h, "snoozePicker.choices"), ...sx(styles.list) }).children(
			rows.map((row) =>
				h.li.key(row.key).children(
					h.button
						.attrs({ type: "button", ...sx(styles.choice, row.key === "typed" && styles.typed) })
						.on("click", options.onChange(row.until))
						.children(h.span.attrs(sx(styles.label)).children(row.label), h.span.attrs(sx(styles.when)).children(row.when)),
				),
			),
		),
	)
}
