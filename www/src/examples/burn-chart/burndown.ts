import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type BurnDay, BurnChart } from "../../../../src/charts/Burn.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 44rem)" } })

// a launch milestone counted in issues, three weeks long, with a team that works Sunday to Thursday
const done = [1, 3, 4, 6, 9, 11, 11, 11, 13, 15, 17, 18, 20]
const days: ReadonlyArray<BurnDay> = done.map((completed, i) => ({
	date: new Date(Date.parse("2026-11-01T00:00:00Z") + i * 86_400_000).toISOString().slice(0, 10),
	scope: 30,
	completed,
}))

export const LaunchBurnDown = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		BurnChart(h, {
			key: "launch",
			label: "Checkout launch",
			start: "2026-11-01",
			end: "2026-11-19",
			days,
			mode: "down",
			unit: { one: "issue", other: "issues" },
			weekend: [5, 6],
			locale: "en-US",
		}),
	)

export const example = {
	title: "Burn-down, in issues",
	description: "What's left falls toward zero, against the steady pace from the first day's scope. The team's weekend is Friday and Saturday, so those days don't count.",
	order: 1,
}
