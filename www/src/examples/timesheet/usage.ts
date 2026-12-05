import type { Html } from "effect/ui/html"
import { type TimeProject, type TimeRow, Timesheet } from "../../../../src/Timesheet.ts"

export const Week = <M>(h: Html.H<M>, days: ReadonlyArray<string>, projects: ReadonlyArray<TimeProject>, rows: ReadonlyArray<TimeRow>, on: {
	edit: (rows: ReadonlyArray<TimeRow>) => M
	submit: (rows: ReadonlyArray<TimeRow>) => M
}) =>
	Timesheet(h, {
		props: { label: "This week", days, projects, value: rows, target: 40 },
		onEmit: {
			RequestedChange: ({ value }) => on.edit(value),
			RequestedSubmit: ({ value }) => on.submit(value),
		},
	})
