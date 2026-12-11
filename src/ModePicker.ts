import type { Html } from "effect/ui/html"
import { Menu } from "./Menu.ts"
import { only } from "./Emit.ts"
import { labels, localeSource } from "./Locale.ts"
import { modePickerLabels } from "./locale/en/modePicker.ts"

const { t } = labels(modePickerLabels)

// Mode Picker: how the agent takes what you write. Each mode has a name and a line on what it's
// for ("Work: does the task in your apps", "Ask: answers, changes nothing"); the button shows the
// current one, and the menu ticks it. Put it in the Composer's `tools` slot, or beside a page title.
//
// The mode is the caller's: `value` is the current one, and `onChange` asks for another.
//
//   ModePicker(h, { modes, value: model.mode, onChange: (mode) => Msg.PickedMode({ mode }) })

export interface Mode {
	readonly id: string
	readonly label: string
	/** what the mode is for, in a few words */
	readonly description: string
}

export interface ModePickerOptions<M> {
	/** names the picker among others in the same view */
	readonly key?: string | undefined
	readonly modes: ReadonlyArray<Mode>
	/** the current mode's id */
	readonly value: string
	readonly onChange: (mode: string) => M
	/** "sm" in a composer, "md" beside a title */
	readonly size?: "sm" | "md" | undefined
	readonly disabled?: boolean | undefined
}

export const ModePicker = <M>(h: Html.H<M>, options: ModePickerOptions<M>) => {
	const current = options.modes.find((m) => m.id === options.value) ?? options.modes[0]
	return Menu(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: {
			label: current?.label ?? t(h, "modePicker.mode"),
			emphasis: "ghost",
			size: options.size ?? "sm",
			...(options.disabled === true ? { disabled: true } : {}),
			entries: [{
				_tag: "Radio", group: "mode", label: t(h, "modePicker.mode"), value: current?.id ?? null,
				options: options.modes.map((m) => ({ value: m.id, label: m.label, description: m.description })),
			}],
		},
		onEmit: only({
			RequestedPickRadio: ({ value }) => options.onChange(value),
		}),
	})
}
