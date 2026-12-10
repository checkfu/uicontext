import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { pendingOf, refusalOf } from "../domain/Outcome.ts"
import { editable, SettingListCoreMessage, SettingListLogic, type SettingItem } from "../SettingList.core.ts"
import { Icon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { Switch } from "./Switch.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

export { SettingItem, SettingListEvents, SettingListProps } from "../SettingList.core.ts"

// Setting List on a phone: settings as rows, each its label, what it does, and its control at the
// end. An on/off row has the platform's switch; a choice row shows its value and opens the options
// in a sheet from the bottom. The same rules as the browser's (../SettingList.core.ts): a change
// asks the app (`RequestedSwitch`, `RequestedChoice`) and the value comes back through props.
//
//   SettingList(h, { props: { label: "Email", items }, onEmit: { RequestedSwitch: ({ id, on }) => ..., RequestedChoice: ({ id, value }) => ... } })

const styles = themed((t) => ({
	note: { ...t.type.body, color: t.color.faint, paddingVertical: t.space.md, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.lg, minHeight: t.density.row, paddingVertical: t.space.md },
	ruled: { borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	pressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	// a choice row: label and value on one line, what it does under both at full width
	choice: { minHeight: t.density.row, paddingVertical: t.space.md, gap: t.space.xxs },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.lg },
	label: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	locked: { color: t.color.muted },
	description: { ...t.type.body, color: t.color.muted },
	whenOff: { ...t.type.body, color: t.color.faint },
	error: { ...t.type.body, color: t.color.danger },
	value: { ...t.type.body, fontSize: t.font.lg, color: t.color.muted, flexShrink: 1, maxWidth: "45%" },
	options: { marginHorizontal: -t.space.md },
	option: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md, borderRadius: t.corner.control, borderCurve: "continuous" },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill },
	dot_on: { backgroundColor: t.color.success },
	dot_off: { backgroundColor: t.color.lineStrong },
	dot_attention: { backgroundColor: t.color.caution },
	optionLabel: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg, flex: 1, minWidth: 0 },
} as const))

/** What a screen reader hears after a row's label: what it does, what stops when off, why it can't change. */
const hintOf = (item: SettingItem, listReadOnly: string | undefined) =>
	[item.description, item.whenOff, item.readOnly ?? listReadOnly].filter((s) => s !== undefined).join(" ") || undefined

export const SettingList = Native.component(SettingListLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const choosing = props.items.find((i) => i.id === model.choosing && i.options !== undefined)
		const row = (item: SettingItem, index: number) => {
			const locked = !editable(props, item)
			const busy = pendingOf(item.outcome) !== null
			const refusal = refusalOf(item.outcome)
			const hint = hintOf(item, props.readOnly)
			const label = h.text.style({ ...s.label, ...(locked ? s.locked : {}) }).children(item.label)
			const details = [
				item.description !== undefined && h.text.style(s.description).children(item.description),
				item.whenOff !== undefined && h.text.style(s.whenOff).children(item.whenOff),
				item.readOnly !== undefined && h.text.style(s.whenOff).children(item.readOnly),
			]
			// the control says the label and hint itself, so the row is one stop for a screen reader
			const text = h.view.style(s.text).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(label, ...details)
			const options = item.options
			// a row that opens its own page: dot, summary and ›, and a press asks to open it
			const opening =
				item.opens === true &&
				Pressable(h, { onPress: SettingListCoreMessage.PressedOpen({ id: item.id }), props: { ...pressFeedback(s.pressed) } })
					.style(s.choice)
					.prop("role", "button")
					.prop("accessibilityLabel", item.summary === undefined ? item.label : `${item.label}: ${item.summary}`)
					.prop("accessibilityHint", hint)
					.prop("testID", `setting-${item.id}`)
					.children(
						h.view.style(s.head).children(
							h.view.style(s.text).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(label),
							item.status !== undefined && h.view.style({ ...s.dot, ...s[`dot_${item.status}`] }).prop("testID", `setting-${item.id}-${item.status}`),
							item.summary !== undefined && h.text.style(s.value).prop("numberOfLines", 1).prop("importantForAccessibility", "no").children(item.summary),
							Icon(h, "forward", { size: 16, color: theme.color.faint }),
						),
						h.view.prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(...details),
					)
			const control =
				opening !== false
					? opening
					: options === undefined
					? h.view.style(s.row).children(
							text,
							Switch(h, {
								checked: item.on === true,
								readOnly: locked,
								ariaLabel: item.label,
								...(hint === undefined ? {} : { description: hint }),
								onToggle: (on) => SettingListCoreMessage.Toggled({ id: item.id, on }),
								testID: `setting-${item.id}`,
							}),
						)
					: Pressable(h, locked ? {} : { onPress: SettingListCoreMessage.OpenedChoice({ id: item.id }), props: { ...pressFeedback(s.pressed) } })
							.style(s.choice)
							.prop("role", "button")
							.prop("accessibilityLabel", `${item.label}: ${options.find((o) => o.value === item.value)?.label ?? ""}`)
							.prop("accessibilityHint", hint)
							.prop("accessibilityState", locked || busy ? { disabled: locked, busy } : undefined)
							.prop("testID", `setting-${item.id}`)
							.children(
								h.view.style(s.head).children(
									h.view.style(s.text).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(label),
									h.text.style(s.value).prop("numberOfLines", 1).prop("importantForAccessibility", "no").children(options.find((o) => o.value === item.value)?.label ?? ""),
									!locked && Icon(h, "forward", { size: 16, color: theme.color.faint }),
								),
								h.view.prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(...details),
							)
			return h.view
				.key(item.id)
				.style(index > 0 ? s.ruled : {})
				.prop("accessibilityState", busy ? { busy: true } : undefined)
				.children(control, refusal !== null && h.text.style(s.error).prop("role", "alert").prop("accessibilityLiveRegion", "polite").children(refusal))
		}
		return h.view.prop("accessibilityLabel", props.label).prop("role", "list").children(
			props.readOnly !== undefined && h.text.style(s.note).children(props.readOnly),
			props.items.map(row),
			Sheet(h, {
				key: "choices",
				open: choosing !== undefined,
				title: choosing?.label ?? "",
				...(choosing?.description === undefined ? {} : { description: choosing.description }),
				onOpenChange: (open) => (open ? undefined : SettingListCoreMessage.ClosedChoice()),
				children: h.view.style(s.options).prop("role", "radiogroup").prop("accessibilityLabel", choosing?.label).children(
					(choosing?.options ?? []).map((o) => {
						const checked = o.value === choosing?.value
						return Pressable(h, { onPress: SettingListCoreMessage.Picked({ id: choosing!.id, value: o.value }), props: { ...pressFeedback(s.pressed) } })
							.key(o.value)
							.style(s.option)
							.prop("role", "radio")
							.prop("accessibilityLabel", o.label)
							.prop("accessibilityState", a11yState({ checked }))
							.children(h.text.style(s.optionLabel).prop("numberOfLines", 1).children(o.label), checked && Icon(h, "check", { size: 18, color: theme.color.accent }))
					}),
				),
			}),
		)
	},
})
