import type { Html } from "effect/ui/html"
import { slaDue } from "../../../../src/domain/Sla.ts"
import { SlaBadge } from "../../../../src/SlaBadge.ts"

// an urgent issue gets 24 hours; a high one 3 business days
export const IssueSla = <M>(h: Html.H<M>, issue: { readonly created: string; readonly completedAt: string | null }, now: string) =>
	SlaBadge(h, { clock: { start: issue.created, due: slaDue(issue.created, { amount: 24, unit: "hours" }), metAt: issue.completedAt }, now })
