import type { Html } from "effect/ui/html"
import { type BurnDay, BurnChart } from "../../../../src/charts/Burn.ts"

export const Sprint = <M>(h: Html.H<M>, days: ReadonlyArray<BurnDay>) =>
	BurnChart(h, { key: "sprint-14", label: "Sprint 14", start: "2026-11-23", end: "2026-12-04", days })
