import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type ButtonOptions, buttonStyle } from "./Button.ts"
import { sx } from "./Sx.ts"
import { labelCell } from "./Truncated.ts"
import { color } from "./tokens.stylex.ts"

// Toggle: a button that stays pressed, such as Bold or Pin. `aria-pressed` follows the caller's
// Model, so a screen reader says whether it's on; the caller flips it on click.
//
//   Toggle(h, { pressed: model.bold }).on("click", Msg.ToggledBold()).children("B")

const styles = stylex.create({
	pressed: { backgroundColor: color.selected, color: color.fg },
})

export interface ToggleOptions extends Omit<ButtonOptions, "type"> {
	/** Whether it's on. The caller keeps it and flips it on click. */
	readonly pressed: boolean
}

// a label too long for its space ends in "…", as a Button's does
export const Toggle = <M>(h: Html.H<M>, options: ToggleOptions) =>
	labelCell(h.button.attrs({
		type: "button",
		"aria-pressed": options.pressed ? "true" : "false",
		...sx(...buttonStyle({ emphasis: "ghost", ...options }), options.pressed && styles.pressed),
	}))
