import { Schema } from "effect"
import { Query } from "effect/ui"
import type { ApprovalProps } from "../../../Approval.core.ts"
import { Citation } from "../../../domain/Citation.ts"
import { formatCount } from "../../../domain/Format.ts"
import { likeness, stemsOf } from "../../../domain/Similarity.ts"
import type { WorkflowState } from "../../../domain/Workflow.ts"
import { people } from "./Workspace.ts"

// Ask: questions about the workspace, answered from what it holds, with each issue the answer leans on
// cited. A chat is about the whole workspace or one issue, cycle or project; the answer reads only
// that. Reads answer at once. A change ("move these to Done", "assign WEB-12 to me") waits in the
// chat for the asker's Confirm; then the asker's own writes make it, through the same rules a click
// goes through. Declined, nothing changes.

export const AskScopeKind = /* @__PURE__ */ Schema.Literals(["workspace", "issue", "cycle", "project"])
export type AskScopeKind = typeof AskScopeKind.Type

/** What a chat is about: the workspace (ref ""), or one issue, cycle or project by id. */
export const AskScope = /* @__PURE__ */ Schema.Struct({ kind: AskScopeKind, ref: Schema.String })
export type AskScope = typeof AskScope.Type
export const workspaceScope: AskScope = { kind: "workspace", ref: "" }

/** The scope an address names: `?scope=issue&ref=WEB-12`; anything else is the workspace. */
export const scopeOf = (kind: string | undefined, ref: string | undefined): AskScope => {
	const found = AskScopeKind.literals.find((k) => k === kind)
	return found === undefined || found === "workspace" || ref === undefined || ref === "" ? workspaceScope : { kind: found, ref }
}

/** A change the answer proposes: one field set on some issues, once the asker confirms. */
export const AskWrite = /* @__PURE__ */ Schema.Struct({
	/** "Move 3 issues to Done" */
	label: Schema.String,
	/** the field and its new value: a state's id, or a person's */
	key: Schema.Literals(["status", "assignee"]),
	value: Schema.String,
	issues: Schema.Array(Schema.String),
	status: Schema.Literals(["waiting", "done", "declined", "failed"]),
	/** after: what happened, or why it couldn't */
	note: Schema.optional(Schema.String),
	/** who answered it, and when (ISO) */
	answeredAt: Schema.optional(Schema.String),
})
export type AskWrite = typeof AskWrite.Type

/** A file handed over with a question, by name. */
export const AskFile = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, type: Schema.String })
export type AskFile = typeof AskFile.Type

export const AskTurn = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	question: Schema.String,
	/** ISO */
	at: Schema.String,
	files: Schema.Array(AskFile),
	/** the answer, with `[n]` markers for its citations */
	answer: Schema.String,
	citations: Schema.Array(Citation),
	write: Schema.NullOr(AskWrite),
	rating: Schema.NullOr(Schema.Literals(["good", "bad"])),
	/** the asker stopped it: `answer` is as far as it got */
	stopped: Schema.optional(Schema.Boolean),
})
export type AskTurn = typeof AskTurn.Type

/** An answer as it arrives: what it is and what it cites, its words a few at a time, then all in. */
export const AskChunk = /* @__PURE__ */ Schema.Union([
	/** the chat it went to (a new one's id) and the turn, with what the answer cites */
	Schema.TaggedStruct("Started", { chat: Schema.String, turn: Schema.String, citations: Schema.Array(Citation) }),
	Schema.TaggedStruct("Wrote", { text: Schema.String }),
	/** stored whole, with any change it proposes */
	Schema.TaggedStruct("Finished", {}),
])
export type AskChunk = typeof AskChunk.Type

export const AskChat = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the first question, short */
	title: Schema.String,
	scope: AskScope,
	/** what the scope is called when it was asked: "WEB-12 Export invoices", "Cycle 14" */
	about: Schema.String,
	turns: Schema.Array(AskTurn),
	/** ISO, of the newest turn */
	at: Schema.String,
})
export type AskChat = typeof AskChat.Type

/** A question to answer: in a chat, or in a new one when `chat` is null. */
export const AskQuestion = /* @__PURE__ */ Schema.Struct({
	chat: Schema.NullOr(Schema.String),
	question: Schema.String,
	scope: AskScope,
	files: Schema.Array(AskFile),
})
export type AskQuestion = typeof AskQuestion.Type

export const AskChange = /* @__PURE__ */ Schema.Union([
	/** the asker's answer to a proposed change */
	Schema.TaggedStruct("Answer", { chat: Schema.String, turn: Schema.String, confirm: Schema.Boolean }),
	/** a thumb on an answer, or none */
	Schema.TaggedStruct("Rate", { chat: Schema.String, turn: Schema.String, rating: Schema.NullOr(Schema.Literals(["good", "bad"])) }),
	Schema.TaggedStruct("Delete", { chat: Schema.String }),
	/** Stop on an answer still arriving: what came so far is the answer, with nothing proposed */
	Schema.TaggedStruct("Stop", { chat: Schema.String, turn: Schema.String }),
])
export type AskChange = typeof AskChange.Type

export const AskTag = Query.Tag("issue-tracker/ask")

/** The most a question may hold. */
export const ASK_MAX = 2000

// ---- what the answer reads ---------------------------------------------------------------------------

/** One thing the answer can read and cite: an issue, a comment, a project update. */
export interface AskSource {
	readonly id: string
	readonly kind: "issue" | "comment" | "update"
	/** "WEB-12 Export invoices as CSV" */
	readonly title: string
	readonly text: string
	readonly href: string
	/** for an issue: its state's id and category, priority and assignee */
	readonly issue?: { readonly id: string; readonly state: string; readonly category: string; readonly priority: string | null; readonly assignee: string | null }
	/** "In Progress", "Priya", where it lives */
	readonly where?: string
}

export interface AskAnswer {
	readonly answer: string
	readonly citations: ReadonlyArray<Citation>
	readonly write: AskWrite | null
}

const open = (s: AskSource) => s.issue !== undefined && !["completed", "canceled"].includes(s.issue.category)
const rank: Readonly<Record<string, number>> = { urgent: 0, high: 1, medium: 2, low: 3 }
const byPriority = (a: AskSource, b: AskSource) => (rank[a.issue?.priority ?? ""] ?? 4) - (rank[b.issue?.priority ?? ""] ?? 4)
const firstName = (id: string | null) => (id === null ? "nobody" : (people.find((p) => p.id === id)?.name.split(" ")[0] ?? "someone"))

/** Numbers the sources an answer leans on, in the order it names them. */
const cite = (sources: ReadonlyArray<AskSource>) => {
	const citations: Array<Citation> = []
	const marker = (s: AskSource) => {
		const at = citations.findIndex((c) => c.id === s.id)
		if (at >= 0) return `[${at + 1}]`
		citations.push({ id: s.id, label: String(citations.length + 1), title: s.title, href: s.href, kind: s.kind, ...(s.where === undefined ? {} : { source: s.where }), ...(s.text === "" ? {} : { snippet: s.text.slice(0, 160) }) })
		return `[${citations.length}]`
	}
	for (const s of sources) marker(s)
	return { citations, marker }
}

/** An issue's state as the answer says it: "in Backlog", "done". */
const stateWords = (s: AskSource) => {
	const name = s.where?.split(", ")[0] ?? ""
	return s.issue?.category === "completed" ? "done" : s.issue?.category === "canceled" ? "canceled" : name === "" ? "open" : `in ${name}`
}

const line = (s: AskSource, marker: (s: AskSource) => string) => `${s.title}${s.where === undefined ? "" : ` (${s.where})`} ${marker(s)}`

const KEY = /\b([A-Z][A-Z0-9]+-\d+)\b/gu

/** The change a question asks for, if it asks for one: "move … to Done", "close …", "assign … to Priya". */
export const writeOf = (question: string, sources: ReadonlyArray<AskSource>, states: ReadonlyArray<WorkflowState>, me: string): AskWrite | null => {
	const q = question.trim().toLowerCase()
	const verb = /^(?:please\s+)?(move|mark|set|close|cancel|assign)\b/u.exec(q)?.[1]
	if (verb === undefined) return null
	const issues = sources.filter((s) => s.issue !== undefined)
	const named = [...question.matchAll(KEY)].map((m) => m[1]!)
	const pick = (pool: ReadonlyArray<AskSource>) => {
		if (named.length > 0) return pool.filter((s) => named.includes(s.issue!.id))
		// the words besides the verb and its target narrow the issues; none, and it's every open one here
		const words = stemsOf(q.replace(/\b(to|as|the|all|every|these|those|them|issues?|me|done|close|cancel|move|mark|set|assign|in|of|this|please)\b/gu, " ").replace(/\s+to\s+\S+$/u, " "))
		const open_ = pool.filter(open)
		return words.length === 0 ? open_ : open_.filter((s) => stemsOf(`${s.title} ${s.text}`).some((w) => words.includes(w)))
	}
	if (verb === "assign") {
		const who = /\bto\s+(\w+)\s*\.?$/u.exec(q)?.[1]
		const person = who === "me" ? people.find((p) => p.id === me) : people.find((p) => p.name.toLowerCase().split(" ")[0] === who)
		if (person === undefined) return null
		const targets = pick(issues)
		if (targets.length === 0) return null
		return { label: `Assign ${formatCount(targets.length, "issue")} to ${person.name}`, key: "assignee", value: person.id, issues: targets.map((s) => s.issue!.id), status: "waiting" }
	}
	const state = verb === "close" ? states.find((s) => s.category === "completed")
		: verb === "cancel" ? states.find((s) => s.category === "canceled")
		: [...states].sort((a, b) => b.name.length - a.name.length).find((s) => q.includes(`to ${s.name.toLowerCase()}`) || q.includes(`as ${s.name.toLowerCase()}`))
			?? (/\b(to|as) done\b/u.test(q) ? states.find((s) => s.category === "completed") : undefined)
	if (state === undefined) return null
	const targets = pick(issues).filter((s) => s.issue!.state !== state.id)
	if (targets.length === 0) return null
	return { label: `Move ${formatCount(targets.length, "issue")} to ${state.name}`, key: "status", value: state.id, issues: targets.map((s) => s.issue!.id), status: "waiting" }
}

/**
 * The sample's answer to a question over `sources`, which hold only what the chat is about (`about`):
 * who has what, what looks at risk, how far along it is, or the issues the question reads most like.
 * Every issue it names is cited. A backend asks its model instead, with the same sources.
 */
export const answerOver = (question: string, about: string, sources: ReadonlyArray<AskSource>, states: ReadonlyArray<WorkflowState>, me: string): AskAnswer => {
	const q = question.toLowerCase()
	const write = writeOf(question, sources, states, me)
	if (write !== null) {
		const targets = sources.filter((s) => s.issue !== undefined && write.issues.includes(s.issue.id))
		const { citations, marker } = cite(targets)
		const list = targets.slice(0, 8).map((s) => `- ${line(s, marker)}`).join("\n")
		return { write, citations, answer: `${write.label}:\n\n${list}${targets.length > 8 ? `\n- and ${formatCount(targets.length - 8, "more")}` : ""}\n\nNothing changes until you confirm.` }
	}
	if (/^(?:move|mark|set|close|cancel|assign)\b/u.test(q.trim())) {
		return { write: null, citations: [], answer: `I couldn't tell which issues, or what to change them to. Name them, or say where they go: "Move the export issues to Done", "Assign WEB-12 to me".` }
	}
	const issues = sources.filter((s) => s.issue !== undefined)
	const openIssues = issues.filter(open)
	// one issue: where it stands, who has it, and the newest of what was said on it
	if (issues.length === 1 && /\bwho\b|\blatest\b|\bstatus\b|\bstand\w*\b|\bsummar\w*|\bhappen\w*|\bnews\b|\bgoing on\b|\bupdate\w*/u.test(q)) {
		const it = issues[0]!
		const said = sources.filter((s) => s.kind === "comment").slice(-2)
		const { citations, marker } = cite([it, ...said])
		const state = stateWords(it)
		const who = it.issue!.assignee === null ? "nobody is on it yet" : `${people.find((p) => p.id === it.issue!.assignee)?.name ?? "someone"} has it`
		const latest = said.length === 0 ? "\n\nNo comments yet." : `\n\nLatest:\n\n${said.map((s) => `- ${s.title.replace(/ on \S+$/u, "")}: “${s.text.split("\n")[0]!.slice(0, 160)}” ${marker(s)}`).join("\n")}`
		return { write: null, citations, answer: `${it.title} is ${state}, and ${who} ${marker(it)}.${latest}` }
	}
	if (/\bwho\b|\bworkload\b|\bbusy\b/u.test(q)) {
		const byPerson = new Map<string | null, Array<AskSource>>()
		for (const s of openIssues) byPerson.set(s.issue!.assignee, [...(byPerson.get(s.issue!.assignee) ?? []), s])
		const rows = [...byPerson].sort((a, b) => b[1].length - a[1].length).slice(0, 5)
		if (rows.length === 0) return { write: null, citations: [], answer: `Nothing is open in ${about}.` }
		const { citations, marker } = cite(rows.flatMap(([, list]) => [...list].sort(byPriority).slice(0, 2)))
		const lines = rows.map(([who, list]) => `- ${who === null ? "Unassigned" : firstName(who)}: ${formatCount(list.length, "open issue")}, ${[...list].sort(byPriority).slice(0, 2).map((s) => `${s.issue!.id} ${marker(s)}`).join(", ")}`)
		return { write: null, citations, answer: `Who has what open in ${about}:\n\n${lines.join("\n")}` }
	}
	if (/\b(risk|risky|block\w*|stuck|late|urgent|worr\w*)\b/u.test(q)) {
		const risky = openIssues.filter((s) => s.issue!.priority === "urgent" || s.issue!.priority === "high").sort(byPriority)
		if (risky.length === 0) return { write: null, citations: [], answer: `Nothing urgent or high priority is open in ${about}.` }
		const { citations, marker } = cite(risky.slice(0, 5))
		const unowned = risky.filter((s) => s.issue!.assignee === null).length
		return {
			write: null, citations,
			answer: `${formatCount(risky.length, "urgent or high priority issue")} still open in ${about}${unowned === 0 ? "" : `, ${unowned} of them with nobody on it`}:\n\n${risky.slice(0, 5).map((s) => `- ${line(s, marker)}`).join("\n")}`,
		}
	}
	if (/\bhow many\b|\bprogress\b|\bstatus\b|\bwhere\b|\bdone\b|\bleft\b/u.test(q) && issues.length > 0) {
		const done = issues.filter((s) => s.issue!.category === "completed").length
		const started = issues.filter((s) => s.issue!.category === "started").sort(byPriority)
		const { citations, marker } = cite(started.slice(0, 4))
		const going = started.length === 0 ? "" : `\n\nIn progress:\n\n${started.slice(0, 4).map((s) => `- ${line(s, marker)}`).join("\n")}`
		return { write: null, citations, answer: `${about.charAt(0).toUpperCase()}${about.slice(1)}: ${done} of ${formatCount(issues.length, "issue")} done, ${started.length} in progress, ${openIssues.length - started.length} not started.${going}` }
	}
	const ranked = sources
		.map((s) => ({ s, score: likeness(question, `${s.title} ${s.title} ${s.text}`) }))
		.filter((r) => r.score >= 0.12)
		.sort((a, b) => b.score - a.score)
		.slice(0, 4)
		.map((r) => r.s)
	if (ranked.length === 0) {
		return { write: null, citations: [], answer: `Nothing in ${about} talks about that. Try other words${about === "the workspace" ? "" : ", or ask about the whole workspace"}.` }
	}
	const { citations, marker } = cite(ranked)
	const [best, ...rest] = ranked
	const quote = best!.text === "" ? "" : ` It says: “${best!.text.split("\n")[0]!.slice(0, 200)}”`
	return {
		write: null, citations,
		answer: `The closest match is ${line(best!, marker)}.${quote}${rest.length === 0 ? "" : `\n\nAlso related:\n\n${rest.map((s) => `- ${line(s, marker)}`).join("\n")}`}`,
	}
}

/** An answer in the pieces it arrives in: a few words at a time, each with its trailing space. */
export const piecesOf = (answer: string, size = 3): ReadonlyArray<string> => {
	const words = answer.match(/\S+\s*/gu) ?? []
	const out: Array<string> = []
	for (let i = 0; i < words.length; i += size) out.push(words.slice(i, i + size).join(""))
	return out
}

/** A chat's title: its first question, short. */
export const chatTitle = (question: string) => {
	const t = question.trim().replace(/\s+/gu, " ")
	return t.length <= 60 ? t : `${t.slice(0, 59).trimEnd()}…`
}

/** Why a question can't go, or null. */
export const questionProblem = (question: string): string | null =>
	question.trim() === "" ? "Write a question." : question.length > ASK_MAX ? `Keep it under ${formatCount(ASK_MAX, "character")}.` : null

/** Prompts for an empty chat, by what it's about. */
export const starters = (kind: AskScopeKind): ReadonlyArray<string> => {
	switch (kind) {
		case "issue": return ["What's the latest on this?", "Who's working on it?", "Assign it to me"]
		case "cycle": return ["How far along is this cycle?", "What looks at risk?", "Who has the most open?"]
		case "project": return ["Where does this project stand?", "What's blocking it?", "Who has what open?"]
		case "workspace": return ["What's urgent right now?", "Who has the most open issues?", "Anything about exports?"]
	}
}

/** The proposed change as the kit's approval card shows it. */
export const writeApproval = (chat: string, turn: AskTurn, asker: { readonly id: string; readonly name: string }): ApprovalProps | null => {
	const write = turn.write
	if (write === null) return null
	return {
		id: `${chat}:${turn.id}`,
		title: write.label,
		tool: write.key === "status" ? "Change status" : "Change assignee",
		digest: `${turn.id}:${write.key}:${write.value}:${write.issues.join(",")}`,
		actor: { id: "assistant", name: "Assistant", kind: "agent" },
		fields: [{ label: "Issues", value: write.issues.join(", "), kind: "long" }],
		choices: [
			{ id: "decline", label: "Decline", answered: "Declined", dismiss: true },
			{ id: "confirm", label: "Confirm", answered: "Confirmed", primary: true },
		],
		can: ["answer"],
		state: write.status === "waiting" ? { _tag: "Pending" }
			: write.status === "failed" ? { _tag: "Retired", reason: write.note ?? "That didn't go through." }
			: { _tag: "Answered", choice: write.status === "done" ? "confirm" : "decline", actor: { id: asker.id, name: asker.name, kind: "person" }, at: write.answeredAt ?? turn.at },
	}
}
