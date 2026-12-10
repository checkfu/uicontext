import type { Html } from "effect/ui/html"
import { BurnChart } from "../../../charts/Burn.ts"
import type { Item } from "../../../domain/Record.ts"
import { burnUp, type Cycle, cycleName } from "../domain/Workspace.ts"
import type { WorkflowState } from "../../../domain/Workflow.ts"
import { localeOf } from "../../../Locale.ts"

export { cycleBreakdowns, cycleEntry } from "../domain/CycleEntry.ts"

/** The cycle's burn-up: scope, done and left, the forecast in words, and the chart. */
export const CycleProgress = <M>(h: Html.H<M>, options: { readonly cycle: Cycle; readonly issues: ReadonlyArray<Item>; readonly states: ReadonlyArray<WorkflowState>; readonly now: string; readonly height?: number }) =>
	BurnChart(h, {
		key: `burnup:${options.cycle.id}`,
		label: cycleName(options.cycle),
		start: options.cycle.start,
		end: options.cycle.end,
		days: burnUp(options.cycle, options.issues, options.now, options.states),
		height: options.height ?? 220,
		locale: localeOf(h, undefined) ?? "en-US",
	})
