import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { type Cohort, CohortTable } from "../../../../src/CohortTable.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 56rem)" },
	said: { margin: 0, minBlockSize: "1.5em", fontSize: font.xs, color: color.muted },
})

// customers by signup month, still paying each month after; March changed onboarding and kept more
export const cohorts: ReadonlyArray<Cohort> = [
	{ id: "2025-10", label: "Oct 2025", size: 1240, values: [1240, 818, 669, 595, 551, 521, 498] },
	{ id: "2025-11", label: "Nov 2025", size: 1105, values: [1105, 707, 586, 519, 486, 459] },
	{ id: "2025-12", label: "Dec 2025", size: 890, values: [890, 552, 454, 401, 374] },
	{ id: "2026-01", label: "Jan 2026", size: 1420, values: [1420, 938, 767, 682] },
	{ id: "2026-02", label: "Feb 2026", size: 1312, values: [1312, 892, 735] },
	{ id: "2026-03", label: "Mar 2026", size: 1580, values: [1580, 1185] },
	{ id: "2026-04", label: "Apr 2026", size: 1655, values: [1655] },
]

const Message = UiSchema.TaggedEnum({ Opened: { cohort: Schema.String, period: Schema.Number } })

export const PayingCustomers = Html.component({
	name: "PayingCustomers",
	model: Schema.Struct({ said: Schema.String }),
	message: Message,
}).make({
	init: () => ({ said: "" }),
	update: {
		Opened: ($, { cohort, period }) => $.evolve({ said: `Opening the ${cohorts.find((c) => c.id === cohort)?.label} customers still paying in month ${period}.` }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			CohortTable(h, {
				key: "paying",
				props: { label: "Paying customers by signup month", cohorts, noun: "customer", locale: "en-US" },
				onEmit: { RequestedOpen: ({ cohort, period }) => Message.Opened({ cohort, period }) },
			}),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.said) }).children(model.said),
		),
})

export const example = { title: "Paying customers", description: "Click or arrow to a cell to read it in full; Enter opens it. Switch between the share and the customers." }
