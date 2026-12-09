import { parsePastedRecords } from "../../domain/PastedRecords.ts"
import { formatNumber } from "../../domain/Format.ts"
import { SEND_AT_ONCE, SEND_MAX, sendFields, type Step, type WorkflowSummary } from "./domain/Workflow.ts"

// Sending records through a workflow, for the browser's Send records page and the phone's screen
// alike: which workflows take them, and what the pasted text holds before anything runs.

/** Workflows records can be sent through: the ones that are on. */
export const sendable = (workflows: ReadonlyArray<WorkflowSummary>) => workflows.filter((w) => w.status === "on" && w.live !== null)

/** The workflows to offer: the ones that are on, and the picked one even once it's off (failed sends can pause it). */
export const sendChoices = (workflows: ReadonlyArray<WorkflowSummary>, picked: string | undefined) =>
	workflows.filter((w) => (w.status === "on" && w.live !== null) || (w.id === picked && w.live !== null))

export type SendPreview =
	| { readonly _tag: "Empty" }
	| { readonly _tag: "Invalid"; readonly reason: string }
	| {
		readonly _tag: "Ready"
		readonly records: ReadonlyArray<Readonly<Record<string, string>>>
		/** the records' field names, in the order they first appear */
		readonly names: ReadonlyArray<string>
		/** the trigger's fields the records fill, and the names it doesn't have */
		readonly matched: ReadonlyArray<{ readonly path: string; readonly label: string }>
		readonly extra: ReadonlyArray<string>
		/** a sentence: how many, which fields, how many wait */
		readonly summary: string
	}

let last: { readonly text: string; readonly trigger: Step | undefined; readonly preview: SendPreview } | undefined

/** What pasted text holds, against the trigger it'll be sent to. Read again only when either changes. */
export const sendPreview = (text: string, trigger: Step | undefined): SendPreview => {
	if (last !== undefined && last.text === text && last.trigger === trigger) return last.preview
	const preview = previewOf(text, trigger)
	last = { text, trigger, preview }
	return preview
}

const previewOf = (text: string, trigger: Step | undefined): SendPreview => {
	if (text.trim() === "") return { _tag: "Empty" }
	const parsed = parsePastedRecords(text, SEND_MAX)
	if (!parsed.ok) return { _tag: "Invalid", reason: parsed.reason }
	const names = [...new Set(parsed.records.flatMap((r) => Object.keys(r)))]
	const { matched, extra } = sendFields(trigger, names)
	const n = parsed.records.length
	const held = Math.max(0, n - SEND_AT_ONCE)
	const summary = [
		`${formatNumber(n)} ${n === 1 ? "record" : "records"}`,
		matched.length === 0 ? "fill none of the trigger’s fields" : `fill ${matched.map((m) => m.label).join(", ")}`,
	].join(" ") + "." + (held > 0 ? ` ${formatNumber(SEND_AT_ONCE)} run now; ${formatNumber(held)} wait for you to run them.` : "")
	return { _tag: "Ready", records: parsed.records, names, matched, extra, summary }
}

/** The Send button's words. */
export const sendLabel = (preview: SendPreview) =>
	preview._tag === "Ready" ? `Send ${formatNumber(preview.records.length)} ${preview.records.length === 1 ? "record" : "records"}` : "Send records"
