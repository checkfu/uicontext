import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { formatHours, TimeRow, Timesheet, type TimeProject } from "../../../../src/Timesheet.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 60rem)" },
	said: { margin: 0, minBlockSize: "1.5em", fontSize: font.xs, color: color.muted },
})

export const week = ["2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05", "2026-03-06", "2026-03-07", "2026-03-08"]

export const projects: ReadonlyArray<TimeProject> = [
	{ id: "web", name: "Website rebuild", detail: "Harbor Street Bakery", billable: true },
	{ id: "app", name: "Ordering app", detail: "Harbor Street Bakery", billable: true },
	{ id: "audit", name: "Accessibility audit", detail: "Fernhill Library", billable: true },
	{ id: "hiring", name: "Hiring", detail: "Internal" },
	{ id: "admin", name: "Admin and email", detail: "Internal" },
]

const entries: ReadonlyArray<TimeRow> = [
	{ id: "web-1", project: "web", hours: [4, 5.5, 3, 6, 2.5, 0, 0] },
	{ id: "audit-1", project: "audit", hours: [2, 0, 3.25, 0, 3, 0, 0] },
	{ id: "admin-1", project: "admin", hours: [1, 1, 0.5, 1.5, 1, 0, 0] },
]

const lastWeek: ReadonlyArray<TimeRow> = [
	{ id: "web-1", project: "web", hours: [6, 6, 6, 6, 4, 0, 0] },
	{ id: "hiring-1", project: "hiring", hours: [0, 2, 0, 2, 0, 0, 0] },
	{ id: "admin-1", project: "admin", hours: [1, 1, 1, 1, 1, 0, 0] },
]

const Message = UiSchema.TaggedEnum({
	Edited: { entries: Schema.Array(TimeRow) },
	Submitted: { total: Schema.Number },
})

export const MyWeek = Html.component({
	name: "MyWeek",
	model: Schema.Struct({ entries: Schema.Array(TimeRow), said: Schema.String }),
	message: Message,
}).make({
	init: () => ({ entries, said: "" }),
	update: {
		Edited: ($, { entries }) => $.evolve({ entries, said: "" }),
		Submitted: ($, { total }) => $.evolve({ said: `Submitted ${formatHours(total)} for approval.` }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			Timesheet(h, {
				key: "week",
				props: { label: "Week of 2 March", days: week, projects, value: model.entries, previous: lastWeek, target: 40, locale: "en-GB" },
				onEmit: {
					RequestedChange: ({ value }) => Message.Edited({ entries: value }),
					RequestedSubmit: ({ total }) => Message.Submitted({ total }),
				},
			}),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.said) }).children(model.said),
		),
})

export const example = { title: "A week of hours", description: "Type 7.5, 7:30 or 90m. Enter moves down a row; add a project or copy last week's, then Submit week." }
