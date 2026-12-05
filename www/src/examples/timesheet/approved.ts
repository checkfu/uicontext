import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Timesheet } from "../../../../src/Timesheet.ts"
import { sx } from "../../../../src/Sx.ts"
import { projects } from "./demo.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 60rem)" } })

// a contractor's week as their manager sees it once approved: decimal hours, nothing to edit
export const ApprovedWeek = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		Timesheet(h, {
			key: "approved",
			props: {
				id: "approved",
				label: "Week of 23 February",
				note: "Approved by Priya Raman on 2 March",
				readOnly: true,
				format: "decimal",
				target: 32,
				locale: "en-GB",
				days: ["2026-02-23", "2026-02-24", "2026-02-25", "2026-02-26", "2026-02-27"],
				projects,
				value: [
					{ id: "app-1", project: "app", hours: [7.5, 8, 6.25, 8, 4] },
					{ id: "hiring-1", project: "hiring", hours: [0, 0, 1.5, 0, 0] },
				],
			},
		}),
	)

export const example = { title: "Approved", description: "readOnly with a note, five days and decimal hours, with billable hours beside the total.", order: 1 }
