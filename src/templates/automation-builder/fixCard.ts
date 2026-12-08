import type { SuggestProps } from "../../Suggest.core.ts"
import { assistant, type RunFix } from "./domain/Workflow.ts"

// The assistant's fix for a failed run as the kit's suggestion card, for the browser's run detail and
// the phone's run screen alike: what to do, why, and the answer its remedy offers. A change to the
// draft is accepted, a passing failure replays, an expired account reconnects; a fix outside the
// workflow can only be dismissed.

const answered: Readonly<Record<RunFix["remedy"]["_tag"], string>> = {
	Change: "Changed in the draft. Publish it, then replay the runs that failed this way.",
	Replay: "Replayed from the failed step.",
	Reconnect: "Reconnected. Replay the run to try the step again.",
	Elsewhere: "",
}

export const fixProps = (fix: RunFix, app: string | undefined): SuggestProps => ({
	id: fix.id,
	agentId: `run-fix:${fix.id}`,
	field: "Fix",
	value: { value: fix.id, label: fix.title },
	status: fix.status,
	layout: "card",
	title: fix.title,
	reason: fix.status === "accepted" ? answered[fix.remedy._tag] : fix.why,
	source: assistant.name,
	acceptLabel: fix.remedy._tag === "Change" ? "Change the draft" : fix.remedy._tag === "Replay" ? "Replay" : `Reconnect ${app ?? "the account"}`,
	dismissLabel: fix.remedy._tag === "Elsewhere" ? "Got it" : "Dismiss",
	...(fix.remedy._tag === "Elsewhere" ? { can: [] } : {}),
})

/** The field a change sets, with its value before and after; null for any other fix. */
export const fixChange = (fix: RunFix) => (fix.remedy._tag === "Change" && fix.status === "pending" ? { field: fix.remedy.field, before: fix.remedy.before, after: fix.remedy.after } : null)
