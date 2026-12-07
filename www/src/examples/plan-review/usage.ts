import type { Html } from "effect/ui/html"
import { PlanReview } from "../../../../src/PlanReview.ts"

export const AgentPlanReview = <M>(h: Html.H<M>, plan: { readonly id: string; readonly steps: ReadonlyArray<string> }, approve: () => M, revise: (note: string) => M) =>
	PlanReview(h, {
		key: plan.id,
		props: { id: plan.id, steps: plan.steps, state: "proposed", can: ["answer"] },
		onEmit: { RequestedApprove: () => approve(), RequestedRevise: ({ note }) => revise(note) },
	})
