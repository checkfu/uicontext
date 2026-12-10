import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { IsoDateTime } from "../dates/DateMath.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { snoozePickerLabels } from "../locale/en/snoozePicker.ts"
import { enterPick, snoozeRows, type SnoozePreset } from "../SnoozePicker.core.ts"
import { RowSeparator } from "./Separator.ts"
import { TextField } from "./TextField.ts"
import { pressFeedback, themed, themeOf } from "./Theme.ts"

export { formatSnooze, parseSnooze, type SnoozeContext, type SnoozePreset } from "../dates/Snooze.ts"

const { t } = labels(snoozePickerLabels)

// Snooze Picker on a phone: the same field and quick picks as the browser's, as rows in a card for a
// sheet. Return on the keyboard takes what was typed, or the first pick.

const styles = themed((t) => ({
	root: { gap: t.space.md },
	subject: { ...t.type.meta, color: t.color.muted },
	unread: { ...t.type.meta, color: t.color.faint },
	card: { borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.listRow, paddingHorizontal: t.space.lg },
	label: { ...t.type.body, color: t.color.fg, flex: 1 },
	typed: { fontWeight: t.weight.medium },
	when: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	pressed: { backgroundColor: t.color.hover },
} as const))

export interface SnoozePickerOptions<M> {
	readonly key?: string | undefined
	readonly now: IsoDateTime
	readonly text: string
	readonly onText: (text: string) => M
	readonly onChange: (until: IsoDateTime) => M
	readonly presets?: ReadonlyArray<SnoozePreset> | undefined
	readonly subject?: string | undefined
	readonly morning?: string | undefined
	readonly firstDayOfWeek?: number | undefined
	readonly locale?: string | undefined
}

/** A field and quick picks to choose when something comes back. */
export const SnoozePicker = <M>(h: Native.H<M>, options: SnoozePickerOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const locale = options.locale ?? localeRead(h)?.locale
	const rows = snoozeRows({ text: options.text, presets: options.presets, now: options.now, locale, firstDay: options.firstDayOfWeek, morning: options.morning }, (key) => t(h, key))
	const pick = enterPick(rows, options.text)
	const unread = options.text.trim() !== "" && rows[0]?.key !== "typed"
	return h.view.key(options.key ?? "snooze").style(s.root).children(
		options.subject !== undefined && h.text.style(s.subject).prop("numberOfLines", 1).children(options.subject),
		TextField(h, {
			label: t(h, "snoozePicker.label"),
			hideLabel: true,
			value: options.text,
			placeholder: t(h, "snoozePicker.placeholder"),
			onChange: options.onText,
			...(pick === null ? {} : { onSubmit: options.onChange(pick) }),
		}),
		unread && h.text.style(s.unread).prop("accessibilityLiveRegion", "polite").children(t(h, "snoozePicker.unread")),
		rows.length > 0 && h.view.style(s.card).prop("accessibilityLabel", t(h, "snoozePicker.choices")).children(
			...rows.map((row, i) =>
				h.view.key(row.key).children(
					Pressable(h, { onPress: options.onChange(row.until), props: { ...pressFeedback(s.pressed) } })
						.style(s.row).prop("role", "button").prop("testID", `snooze-${row.key}`)
						.prop("accessibilityLabel", `${row.label}, ${row.when}`)
						.children(
							h.text.style(row.key === "typed" ? { ...s.label, ...s.typed } : s.label).prop("numberOfLines", 1).children(row.label),
							h.text.style(s.when).children(row.when),
						),
					i < rows.length - 1 && RowSeparator(h, { inset: theme.space.lg }),
				),
			),
		),
	)
}
