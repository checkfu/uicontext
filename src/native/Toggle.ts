import type * as Native from "@effect/ui-native/Native"
import { Button, type ButtonOptions } from "./Button.ts"
import { themed, themeOf } from "./Theme.ts"

// Toggle on a phone: a button that stays pressed, such as Bold or Pin. It reads as selected while
// on; the caller keeps `pressed` and flips it on press.
//
//   Toggle(h, { label: "Pin", pressed: model.pinned, onPress: Msg.ToggledPin() })

export interface ToggleOptions<M> extends Omit<ButtonOptions<M>, "busy" | "busyLabel"> {
	/** Whether it's on. The caller keeps it and flips it on press. */
	readonly pressed: boolean
}

const styles = themed((t) => ({ on: { backgroundColor: t.color.selected } } as const))

export const Toggle = <M>(h: Native.H<M>, options: ToggleOptions<M>) => {
	const s = styles(themeOf(h))
	const button = Button(h, { emphasis: "ghost", ...options }, { selected: options.pressed })
	return options.pressed ? button.style(s.on) : button
}
