import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { SlaClock } from "../../../../src/domain/Sla.ts"
import { SlaBadge } from "../../../../src/SlaBadge.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Every stage",
	description: "Plenty of time, past half, nearly out, breached, then met or missed once the work is done.",
}

const styles = stylex.create({
	list: { display: "grid", gridTemplateColumns: "auto auto", alignItems: "center", justifyContent: "start", columnGap: space.lg, rowGap: space.sm, margin: 0 },
	term: { color: color.muted, fontSize: font.sm },
	value: { margin: 0 },
})

const now = "2026-12-07T12:00:00.000Z"
const at = (hours: number) => new Date(Date.parse(now) + hours * 3_600_000).toISOString()

const clocks: ReadonlyArray<readonly [string, SlaClock]> = [
	["Plenty of time", { start: at(-2), due: at(22) }],
	["Past half", { start: at(-14), due: at(10) }],
	["Nearly out", { start: at(-23.25), due: at(0.75) }],
	["Breached", { start: at(-30), due: at(-6) }],
	["Met", { start: at(-30), due: at(-6), metAt: at(-9) }],
	["Missed", { start: at(-50), due: at(-26), metAt: at(-2) }],
]

export const SlaBadgeDemo = <M>(h: Html.H<M>) =>
	h.dl.attrs(sx(styles.list)).children(
		...clocks.flatMap(([label, clock]) => [
			h.dt.attrs(sx(styles.term)).children(label),
			h.dd.attrs(sx(styles.value)).children(SlaBadge(h, { clock, now }), " ", SlaBadge(h, { clock, now, long: true })),
		]),
	)
