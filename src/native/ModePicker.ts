import * as Native from "@effect/ui-native/Native"
import { only } from "../Emit.ts"
import { labels } from "../locale/labels.ts"
import { modePickerLabels } from "../locale/en/modePicker.ts"
import { Menu } from "./Menu.ts"

const { t } = labels(modePickerLabels)

// Mode Picker on a phone: the button shows the current mode, and a sheet lists each with a line on
// what it's for. The mode is the caller's: `value` is the current one, and `onChange` asks for another.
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

export const ModePicker = <M>(h: Native.H<M>, options: ModePickerOptions<M>) => {
	const current = options.modes.find((m) => m.id === options.value) ?? options.modes[0]
	return Menu(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: {
			label: current?.label ?? t(h, "modePicker.mode"),
			title: t(h, "modePicker.mode"),
			emphasis: "ghost",
			size: options.size ?? "sm",
			...(options.disabled === true ? { disabled: true } : {}),
			entries: [{
				_tag: "Radio", group: "mode", value: current?.id ?? null,
				options: options.modes.map((m) => ({ value: m.id, label: m.label, description: m.description })),
			}],
		},
		onEmit: only({ RequestedPickRadio: ({ value }) => options.onChange(value) }),
	})
}
