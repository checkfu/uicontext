import { Schema } from "effect"
import { Query } from "effect/ui"

// The AI menu on a page: what it offers there, what each action is called, and where a confirmed draft
// may go. The AI writes a draft; nothing changes until the person who asked edits it, picks a place
// and confirms, and then their own write makes the change, through the same rules a click goes through.

/** What the menu offers. */
export const AssistAction = /* @__PURE__ */ Schema.Literals(["spec", "next_steps", "history", "translate", "risks", "scope_changes", "customer_summary", "summary", "missed", "needs"])
export type AssistAction = typeof AssistAction.Type

/** The pages that carry the menu. */
export const AssistEntity = /* @__PURE__ */ Schema.Literals(["issue", "project", "initiative", "document", "customer", "cycle", "release", "team", "view", "inbox"])
export type AssistEntity = typeof AssistEntity.Type

/** Where a confirmed draft may be put. */
export const AssistDestination = /* @__PURE__ */ Schema.Literals(["comment", "description", "update", "document", "content", "issue", "notes"])
export type AssistDestination = typeof AssistDestination.Type

/** Writing until the text is all in (or stopped); a draft until it's confirmed or thrown away. */
export const AssistStatus = /* @__PURE__ */ Schema.Literals(["writing", "draft", "applied", "discarded", "failed"])
export type AssistStatus = typeof AssistStatus.Type

export const AssistDraft = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	entity: AssistEntity,
	/** the page's own name for the thing: an issue's key, else its id */
	ref: Schema.String,
	/** what the page calls it: "ENG-12 Export invoices as CSV", "Checkout redesign" */
	label: Schema.String,
	action: AssistAction,
	/** the language code of a translation, else "" */
	language: Schema.String,
	status: AssistStatus,
	/** written so far while writing, then the draft as the AI wrote it */
	text: Schema.String,
	/** when it was asked for, as an ISO timestamp */
	at: Schema.String,
	/** for "failed": why */
	reason: Schema.optional(Schema.String),
	/** for "applied": where it went */
	note: Schema.optional(Schema.String),
	/** the asker's thumb on what was written */
	rating: Schema.optional(Schema.NullOr(Schema.Literals(["up", "down"]))),
})
export type AssistDraft = typeof AssistDraft.Type

/** A request for a draft: the page it's from, the action, and for a translation its language. */
export const AssistAsk = /* @__PURE__ */ Schema.Struct({
	entity: AssistEntity,
	ref: Schema.String,
	label: Schema.String,
	action: AssistAction,
	language: Schema.String,
	/** a view's issues, as it held them when the person asked */
	issues: Schema.optional(Schema.Array(Schema.String)),
})
export type AssistAsk = typeof AssistAsk.Type

/** The person's confirm: where, the text as they left it, and an update's health. */
export const AssistSettle = /* @__PURE__ */ Schema.Struct({ id: Schema.String, destination: AssistDestination, text: Schema.String, health: Schema.NullOr(Schema.String) })
export type AssistSettle = typeof AssistSettle.Type

export const AssistTag = Query.Tag("issue-tracker/assist")

/** Which actions each page offers, in the menu's order. */
const offered: Readonly<Record<AssistEntity, ReadonlyArray<AssistAction>>> = {
	issue: ["spec", "next_steps", "history", "translate"],
	project: ["spec", "next_steps", "history", "translate"],
	initiative: ["spec", "next_steps", "history", "translate"],
	document: ["spec", "next_steps", "history", "translate"],
	customer: ["needs", "spec", "next_steps", "history", "translate"],
	cycle: ["spec", "risks", "scope_changes"],
	release: ["customer_summary", "risks"],
	team: ["summary"],
	view: ["summary"],
	inbox: ["missed"],
}
export const actionsOf = (entity: AssistEntity): ReadonlyArray<AssistAction> => offered[entity]

export const actionLabels: Readonly<Record<AssistAction, string>> = {
	spec: "Draft a spec",
	next_steps: "Suggest next steps",
	history: "Explain the history",
	translate: "Translate",
	risks: "Summarize the risks",
	scope_changes: "Explain scope changes",
	customer_summary: "What shipped for customers",
	summary: "Summarize and flag what looks stuck",
	missed: "Summarize what I missed",
	needs: "Summarize their needs",
}

const nouns: Readonly<Record<AssistEntity, string>> = {
	issue: "issue", project: "project", initiative: "initiative", document: "document", customer: "customer", cycle: "cycle", release: "release", team: "team", view: "view", inbox: "Inbox",
}

/** What an action is called on a page, and what it does there. */
export const entryOf = (entity: AssistEntity, action: AssistAction): { readonly label: string; readonly description: string } => {
	if (entity === "cycle" && action === "spec") return { label: "Draft the next cycle's spec", description: "Goal, candidate scope, capacity and risks" }
	const noun = nouns[entity]
	const descriptions: Readonly<Record<AssistAction, string>> = {
		spec: `A spec grounded in this ${noun}`,
		next_steps: "What to do next, and why",
		history: "How it got here, in order",
		translate: "Into another language",
		risks: `What could keep this ${noun} from landing`,
		scope_changes: "What was added or dropped, and what it does to the points",
		customer_summary: "Its issues in plain words, for the people who use it",
		summary: `Where this ${noun} stands and what looks stuck`,
		missed: "What needs you, then the rest",
		needs: "What they need, in their words, with the requests cited",
	}
	return { label: actionLabels[action], description: descriptions[action] }
}

/** What the draft is called while it's written and after: "Draft a spec", "Translate into Spanish". */
export const titleOfDraft = (draft: Pick<AssistDraft, "action" | "language">) =>
	draft.action === "translate" ? `Translate into ${languageName(draft.language) ?? draft.language}` : actionLabels[draft.action]

/** Said while the first words are on their way. */
export const writingLabels: Readonly<Record<AssistAction, string>> = {
	spec: "Drafting a spec…",
	next_steps: "Working out next steps…",
	history: "Reading the history…",
	translate: "Translating…",
	risks: "Looking for risks…",
	scope_changes: "Reading how the scope changed…",
	customer_summary: "Reading what shipped…",
	summary: "Reading what's here and what looks stuck…",
	missed: "Reading what you missed…",
	needs: "Reading their requests…",
}

/** The languages Translate offers. */
export const languages: ReadonlyArray<{ readonly code: string; readonly name: string }> = [
	{ code: "en", name: "English" }, { code: "es", name: "Spanish" }, { code: "fr", name: "French" }, { code: "de", name: "German" },
	{ code: "pt", name: "Portuguese" }, { code: "ja", name: "Japanese" }, { code: "ko", name: "Korean" }, { code: "zh", name: "Chinese" },
]
export const languageName = (code: string): string | null => languages.find((l) => l.code === code)?.name ?? null

/** Where a draft from each page may go, the first by default. */
const destinations: Readonly<Record<AssistEntity, ReadonlyArray<AssistDestination>>> = {
	issue: ["comment", "description"],
	project: ["update", "document"],
	initiative: ["update"],
	document: ["comment", "content"],
	customer: ["issue"],
	cycle: ["document"],
	release: ["notes", "document"],
	team: ["document"],
	view: ["document"],
	inbox: ["document"],
}
export const destinationsOf = (entity: AssistEntity): ReadonlyArray<AssistDestination> => destinations[entity]
export const destinationAllowed = (entity: AssistEntity, destination: AssistDestination) => destinations[entity].includes(destination)

export const destinationLabels: Readonly<Record<AssistDestination, string>> = {
	comment: "Post as a comment",
	description: "Replace the description",
	update: "Post as an update",
	document: "Save as a document",
	content: "Replace the document",
	issue: "File as an issue",
	notes: "Save as the release notes",
}

/** The most a confirmed draft may hold: what a comment, a description or a document takes. */
export const ASSIST_TEXT_MAX = 20_000

/** A menu pick's value: an action, or `translate:<code>`. */
export const pickValue = (action: AssistAction, language = "") => (action === "translate" ? `translate:${language}` : action)
export const parsePick = (entity: AssistEntity, value: string): { readonly action: AssistAction; readonly language: string } | null => {
	if (value.startsWith("translate:")) {
		const language = value.slice("translate:".length)
		return languageName(language) === null || !actionsOf(entity).includes("translate") ? null : { action: "translate", language }
	}
	const action = actionsOf(entity).find((a) => a === value && a !== "translate")
	return action === undefined ? null : { action, language: "" }
}

/** A title for a draft that becomes a document or an issue: its first heading or line. */
export const draftTitle = (text: string, fallback: string): string => {
	const first = text.split("\n").map((l) => l.replace(/^#+\s*/u, "").trim()).find((l) => l !== "")
	return (first ?? fallback).slice(0, 120)
}

/** Unsettled: still being written, or a draft nobody confirmed or threw away. */
export const unsettled = (draft: AssistDraft) => draft.status === "writing" || draft.status === "draft"
