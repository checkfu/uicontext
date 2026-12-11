import { Switch as KitSwitch } from "@effect/ui-native/kit/Switch"
import type * as Native from "@effect/ui-native/Native"
import { themed, themeOf } from "./Theme.ts"

// Switch on a phone: the platform's own switch, in the theme's accent, beside its label. It turns a
// setting on or off at once. The caller owns the value: pass `checked`, store what `onToggle` asks for.
//
//   Switch(h, { checked: model.digest, label: "Weekly digest", onToggle: (checked) => Msg.ToggledDigest({ checked }) })

export interface SwitchOptions<M> {
	/** names the switch among others in the same view; needed for more than one */
	readonly key?: string | undefined
	/** Whether it's on. The caller keeps it and passes back what `onToggle` asks for. */
	readonly checked: boolean
	/** Can't be pressed, and reads as unavailable. */
	readonly disabled?: boolean | undefined
	/** Shows the value, but a press doesn't change it: a setting only an admin can change. */
	readonly readOnly?: boolean | undefined
	/** The visible label beside the switch. */
	readonly label?: string | undefined
	/** A sentence under the label. */
	readonly description?: string | undefined
	/** the accessible name when there's no visible label */
	readonly ariaLabel?: string | undefined
	/** what a press asks for: the value to store and pass back as `checked` */
	readonly onToggle: (checked: boolean) => M
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	row: { flexDirection: "row", alignItems: "center", gap: t.space.lg, minHeight: t.density.row },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	label: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	description: { ...t.type.meta, fontWeight: t.weight.regular, color: t.color.muted },
	disabled: { opacity: t.state.disabled },
	// iOS's switch keeps its own size by aligning to the row's start, which on a row taller than the
	// switch puts it above its label's middle
	control: { alignSelf: "center" },
} as const))

export const Switch = <M>(h: Native.H<M>, options: SwitchOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const locked = options.disabled === true || options.readOnly === true
	const ios = theme.os === "ios"
	// iOS's own off track: its fill gray over the page, lighter than a line
	const offTrack = ios ? (theme.scheme === "dark" ? "#39393d" : "#e9e9ea") : theme.color.lineStrong
	const control = KitSwitch(h, {
		props: {
			checked: options.checked,
			disabled: locked,
			trackColor: { true: theme.color.accent, false: offTrack },
			// Android paints its thumb this one color in both states, so it follows the state to stand
			// out on either track: the accent's ink when on, and a light thumb on the dark scheme's track.
			// iOS keeps its white thumb on the light gray track the system draws when off
			// content color: the platform's own thumb, white in both schemes
			thumbColor: options.checked ? theme.color.accentFg : ios ? "#ffffff" : theme.scheme === "dark" ? theme.color.muted : theme.color.panel,
			iosBackgroundColor: offTrack,
		},
		onToggle: ({ checked }) => options.onToggle(checked),
	})
		.prop("role", "switch")
		.prop("accessibilityLabel", options.label ?? options.ariaLabel)
		.prop("accessibilityHint", options.description)
		.prop("testID", options.testID)
	const row =
		options.label === undefined
			? control
			: h.view.style({ ...s.row, ...(options.disabled === true ? s.disabled : {}) }).children(
					// the switch says its label and description itself, so the row is one stop for a screen reader
					h.view
						.style(s.text)
						.prop("importantForAccessibility", "no-hide-descendants")
						.prop("accessibilityElementsHidden", true)
						.children(
							h.text.style(s.label).children(options.label),
							options.description !== undefined && h.text.style(s.description).children(options.description),
						),
					control.style(s.control),
				)
	return options.key === undefined ? row : row.key(options.key)
}
