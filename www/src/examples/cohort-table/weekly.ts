import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { CohortTable } from "../../../../src/CohortTable.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 56rem)" } })

// weekly active users of a new feature, started in counts
export const WeeklyActive = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		CohortTable(h, {
			key: "weekly",
			props: {
				id: "weekly",
				label: "Weekly active users of Saved views",
				period: "Week",
				noun: "user",
				show: "count",
				locale: "en-US",
				cohorts: [
					{ id: "w1", label: "Week of 2 Feb", size: 412, values: [412, 236, 198, 171, 164, 158] },
					{ id: "w2", label: "Week of 9 Feb", size: 538, values: [538, 301, 255, 230, 214] },
					{ id: "w3", label: "Week of 16 Feb", size: 604, values: [604, 352, 290, 262] },
					{ id: "w4", label: "Week of 23 Feb", size: 577, values: [577, 349, 287] },
					{ id: "w5", label: "Week of 2 Mar", size: 690, values: [690, 431] },
					{ id: "w6", label: "Week of 9 Mar", size: 712, values: [712] },
				],
			},
		}),
	)

export const example = { title: "Weekly, in users", description: "period: \"Week\" and show: \"count\" start on the people; the shades still show the share.", order: 1 }
