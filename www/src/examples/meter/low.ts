import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Meter } from "../../../../src/Meter.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({ wrap: { display: "grid", gap: space.lg, inlineSize: "min(100%, 30rem)" } })

// a battery and an account's health score, where too little is the problem
export const LowIsBad = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		Meter(h, { key: "battery", label: "Battery", value: 14, low: true, advice: "Plug in to keep recording." }),
		Meter(h, { key: "health", label: "Account health", value: 62, valueText: "62 of 100", low: true, warn: 0.7, critical: 0.5 }),
	)

export const example = {
	title: "When low is the problem",
	description: "With `low`, the bar turns amber and red as it falls, and says so.",
	order: 2,
}
