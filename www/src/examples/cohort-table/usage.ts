import type { Html } from "effect/ui/html"
import { type Cohort, CohortTable } from "../../../../src/CohortTable.ts"

export const Retention = <M>(h: Html.H<M>, cohorts: ReadonlyArray<Cohort>, open: (cohort: string, period: number) => M) =>
	CohortTable(h, {
		props: { label: "Retention by signup month", cohorts, noun: "customer" },
		onEmit: { RequestedOpen: ({ cohort, period }) => open(cohort, period) },
	})
