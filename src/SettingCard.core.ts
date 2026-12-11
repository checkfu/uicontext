import type { MenuEntry } from "./Menu.core.ts"

// Setting Card's core, on any host. An agent that's asked to change a setting shows the setting
// itself in its answer: one switch or one choice, live, with a way to the full settings. The card
// changes nothing on its own; the app saves what `onChange` asks for and says how that went.

/** One option of a choice. */
export interface SettingOption {
	readonly value: string
	readonly label: string
	readonly description?: string | undefined
}

/** The one control a card holds: a switch, or a choice among options. */
export type SettingControl =
	| { readonly _tag: "Switch"; readonly on: boolean }
	| { readonly _tag: "Choice"; readonly value: string; readonly options: ReadonlyArray<SettingOption> }

/** How saving the last change went: nothing yet, under way, saved, or refused with the reason. */
export type SettingSave = { readonly _tag: "Idle" } | { readonly _tag: "Saving" } | { readonly _tag: "Saved" } | { readonly _tag: "Failed"; readonly reason: string }

/** The chosen option's words, or the raw value when the options don't list it. */
export const choiceLabel = (control: Extract<SettingControl, { _tag: "Choice" }>): string =>
	control.options.find((o) => o.value === control.value)?.label ?? control.value

/** A choice as the kit Menu's one radio group. */
export const choiceEntries = (title: string, control: Extract<SettingControl, { _tag: "Choice" }>): ReadonlyArray<MenuEntry> => [
	{
		_tag: "Radio", group: "setting", label: title, value: control.value,
		options: control.options.map((o) => ({ value: o.value, label: o.label, ...(o.description === undefined ? {} : { description: o.description }) })),
	},
]

/** What a menu pick asks for: the new value, or null when nothing changes. */
export const choicePicked = (control: Extract<SettingControl, { _tag: "Choice" }>, value: string): string | null =>
	value === control.value || !control.options.some((o) => o.value === value) ? null : value
