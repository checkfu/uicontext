import { blankDraft, type WorkflowApp, type WorkflowDraft, type WorkflowStep } from "../../../domain/ChatWorkflow.ts"

// The sample's AI for "Draft with AI": it reads a sentence for what starts the workflow and what it
// does, and drafts the steps for the person to check. A real app asks its model for the same shape.

/** The apps the sample workspace has connected, and what each can do from a workflow. */
export const workflowApps: ReadonlyArray<WorkflowApp> = [
	{ app: "Issue tracker", actions: [{ action: "Create an issue", inputs: ["title", "priority"] }, { action: "Comment on an issue", inputs: ["issue", "comment"] }] },
	{ app: "Calendar", actions: [{ action: "Create an event", inputs: ["title", "when"] }] },
	{ app: "Docs", actions: [{ action: "Add to a doc", inputs: ["doc", "text"] }] },
]

const EMOJI = /\p{Extended_Pictographic}/u

/** A draft from what the person asked for; `channels` are names without "#", by id. */
export const designWorkflow = (description: string, channels: ReadonlyArray<{ readonly id: string; readonly name: string }>): WorkflowDraft => {
	const text = description.trim()
	const lower = text.toLowerCase()
	const named = /#([\w-]+)/u.exec(text)?.[1]?.toLowerCase()
	const conversation = channels.find((c) => c.name.toLowerCase() === named)?.id ?? ""
	const emoji = EMOJI.exec(text)?.[0] ?? /:([\w+-]+):/u.exec(text)?.[1] ?? ""
	const trigger: WorkflowDraft["trigger"] =
		emoji !== "" || /\breact/u.test(lower) ? "reaction"
		: /\bjoins?\b|\bnew (person|people|member)/u.test(lower) ? "joined"
		: /\bevery\b|\bdaily\b|\bweekly\b|\beach (day|week|morning|monday|friday)/u.test(lower) ? "schedule"
		: "shortcut"
	const every = /week|monday|friday/u.test(lower) ? 10_080 : /hour/u.test(lower) ? 60 : 1_440
	const asks = /\bask|\bform\b|\bcollect|\brequest|\bfill/u.test(lower)
	const files = /\bissue|\bbug|\bticket|\btrack/u.test(lower)
	const sums = /summar|digest|sum up|recap/u.test(lower)
	const subject = trigger === "reaction" ? "{{trigger.message}}" : asks ? "{{details}}" : "{{trigger.person}}"
	const steps: Array<WorkflowStep> = []
	if (asks) steps.push({ _tag: "Form", title: "Details", fields: [{ name: "details", label: "Details", kind: "long", options: [], required: true }] })
	if (files) steps.push({ _tag: "App", app: "Issue tracker", action: "Create an issue", input: { title: subject }, as: "issue" })
	if (sums) steps.push({ _tag: "Ai", prompt: trigger === "schedule" ? "Sum up what happened here since last time." : `Sum up ${subject} in one line.`, as: "summary" })
	steps.push({
		_tag: "Message", to: trigger === "schedule" && conversation !== "" ? conversation : "trigger",
		text: files ? `Filed ${subject} as {{issue}}.` : sums ? "{{summary}}" : trigger === "joined" ? "Welcome, {{trigger.person}}! 👋" : asks ? "{{trigger.person}} sent: {{details}}" : "",
	})
	const words = text.replace(/[^\p{L}\p{N}\s'-]/gu, " ").split(/\s+/u).filter((w) => w !== "").slice(0, 5).join(" ")
	const sentence = words === "" ? "New workflow" : `${words.charAt(0).toUpperCase()}${words.slice(1)}`
	const mark = emoji === "" ? "✅" : emoji
	const where = named === undefined ? "" : ` in #${named}`
	// named for what it does, as people name their own
	const name = trigger === "reaction" ? `${files ? "File an issue" : sums ? "Sum up" : "Answer"} from a ${mark}`
		: trigger === "joined" ? `Welcome${named === undefined ? " new people" : ` to #${named}`}`
		: trigger === "schedule" ? `${every === 10_080 ? "Weekly" : every === 60 ? "Hourly" : "Daily"} ${sums ? "digest" : "post"}${where}`
		: sentence
	return {
		...blankDraft(), trigger, conversation, every, steps, name: name.slice(0, 80),
		shortcut: trigger === "shortcut" ? sentence.slice(0, 60) : "",
		emoji: trigger === "reaction" ? mark : "",
	}
}
