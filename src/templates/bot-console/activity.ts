import type { Actor } from "../../domain/Actor.ts"
import { Schema } from "effect"
import { AuditEntry, type AuditFilter } from "../../domain/Audit.ts"
import type { AdminChange, WorkspaceAdmin } from "../../domain/WorkspaceAdmin.ts"
import { me } from "./domain/Bot.ts"

// The activity log: every turn, approval, routine run, memory change, bot change, budget and member
// change, with who did it, for whom, and how it ended. It never holds what was said in a chat: a
// turn reads "Answered Bea", not the answer.

export const ActivityKind = ["turn", "approval", "routine", "memory", "skill", "bot", "setting", "budget", "member"] as const
export type ActivityKind = typeof ActivityKind[number]

const kindWords: Record<ActivityKind, string> = {
	turn: "Turns", approval: "Approvals", routine: "Routines", memory: "Memory", skill: "Skills", bot: "Bot changes", setting: "Settings", budget: "Budgets", member: "Members",
}

export const person = (name: string): Actor => ({ id: name, name, kind: "person" })
export const botActor = (id: string, name: string): Actor => ({ id, name, kind: "agent" })

/** The log as one person may read it: `everyone`'s for owners and admins; a member's `mine` holds only what they did or what was done for them. */
export const ActivityLog = /* @__PURE__ */ Schema.Struct({ entries: Schema.Array(AuditEntry), scope: Schema.Literals(["everyone", "mine"]) })
export type ActivityLog = typeof ActivityLog.Type

/** What the person sees of the log: all of it when they manage people, else only entries by them or for them. A real server filters before it sends. */
export const activityFor = (entries: ReadonlyArray<AuditEntry>, admin: boolean, person: string): ActivityLog =>
	admin ? { entries, scope: "everyone" } : { entries: entries.filter((e) => e.actor.id === person || e.actor.name === person || e.onBehalfOf?.id === person || e.onBehalfOf?.name === person), scope: "mine" }

/** The line over the log, which says when it holds only the person's own entries. */
export const activityLead = (scope: ActivityLog["scope"]) =>
	scope === "mine"
		? "What you did, and what bots did for you. Owners and admins see everyone's."
		: "Every turn, approval, routine run and change, with who did it and how it ended. What was said in a chat stays out."

/** The filters above the log: what kind, who, and how it ended. */
export const activityFilters = (entries: ReadonlyArray<AuditEntry>): ReadonlyArray<AuditFilter> => [
	{ id: "kind", label: "Kind", field: "kind", options: ActivityKind.filter((k) => entries.some((e) => e.kind === k)).map((k) => ({ value: k, label: kindWords[k] })) },
	{
		id: "actor", label: "Who", field: "actor",
		options: [...new Map(entries.map((e) => [e.actor.id, e.actor])).values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)).map((a) => ({ value: a.id, label: a.name })),
	},
	{
		id: "status", label: "Outcome", field: "status",
		options: [{ value: "succeeded", label: "Done" }, { value: "refused", label: "Refused" }, { value: "failed", label: "Failed" }, { value: "waiting", label: "Held" }].filter((o) => entries.some((e) => e.result.status === o.value)),
	},
]

/**
 * A morning's work in a coffee roaster's workspace, newest first: turns for people and routines, a
 * refund held for approval and then approved, a post refused outside the allowed hours, a budget
 * raised, a member suspended, and a memory note taken back.
 */
export const activitySeed = (now: number): ReadonlyArray<AuditEntry> => {
	const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString()
	const bea = person(me.name)
	const tomas = person("Tomás Lind")
	const ana = person("Ana Ruiz")
	const juno = botActor("juno", "Juno")
	const mae = botActor("mae", "Mae")
	const pip = botActor("pip", "Pip")
	const sol = botActor("sol", "Sol")
	const otto = botActor("otto", "Otto")
	const wren = botActor("wren", "Wren")
	return [
		{ id: "act-1", at: at(12), actor: juno, onBehalfOf: bea, action: "Answered", kind: "turn", place: "Juno", result: { status: "succeeded" }, detail: "$0.04" },
		{ id: "act-2", at: at(25), actor: mae, onBehalfOf: bea, action: "Asked to refund an order", kind: "approval", target: { label: "Order 4471 · $19.50" }, place: "Mae", result: { status: "waiting", label: "Held for you" } },
		{ id: "act-3", at: at(41), actor: pip, onBehalfOf: ana, action: "Tried to post to Instagram", kind: "turn", place: "Pip", result: { status: "refused", reason: "Posting waits for a person's OK" } },
		{ id: "act-14", at: at(50), actor: otto, via: "the Roastery sheet's post", action: "Ran an action", kind: "approval", target: { label: "Order 5 bags of Colombia Huila" }, place: "#roastery", result: { status: "succeeded", label: "Ran with nobody to ask" } },
		{ id: "act-4", at: at(58), actor: bea, action: "Raised the monthly limit", kind: "budget", target: { label: "Juno · $50.00" }, result: { status: "succeeded" } },
		{ id: "act-5", at: at(75), actor: sol, via: "a routine", onBehalfOf: bea, action: "Ran Morning briefing", kind: "routine", place: "Sol", result: { status: "succeeded" }, detail: "$0.11" },
		{ id: "act-6", at: at(96), actor: otto, onBehalfOf: tomas, action: "Checked stock levels", kind: "turn", place: "Otto", result: { status: "failed", reason: "The inventory sheet didn't answer" } },
		{ id: "act-7", at: at(130), actor: bea, action: "Approved a refund", kind: "approval", target: { label: "Order 4402 · $12.00" }, place: "Mae", result: { status: "succeeded" } },
		{ id: "act-8", at: at(170), actor: tomas, action: "Suspended a member", kind: "member", target: { label: "Luis Ortega" }, result: { status: "succeeded" } },
		{ id: "act-9", at: at(210), actor: wren, via: "a routine", onBehalfOf: ana, action: "Ran Green coffee watch", kind: "routine", place: "Wren", result: { status: "succeeded" }, detail: "$0.38" },
		{ id: "act-10", at: at(260), actor: ana, action: "Removed a memory note", kind: "memory", target: { label: "Wren · Prefers oat milk" }, result: { status: "succeeded" } },
		{ id: "act-11", at: at(1_400), actor: bea, action: "Changed the fallback model", kind: "bot", target: { label: "Sol" }, result: { status: "succeeded" } },
		{ id: "act-12", at: at(1_460), actor: tomas, action: "Invited someone", kind: "member", target: { label: "kei@northfield.example" }, result: { status: "succeeded" } },
		{ id: "act-13", at: at(1_520), actor: juno, onBehalfOf: tomas, action: "Answered", kind: "turn", place: "Juno", result: { status: "succeeded" }, detail: "$0.02" },
	]
}

/** A change to who's here, as the log says it. */
export const memberChangeWords = (change: AdminChange): string => {
	switch (change._tag) {
		case "Invite": return change.email === "" ? "Made an invitation link" : "Invited someone"
		case "Role": return "Changed a role"
		case "Remove": return "Removed a member"
		case "Suspend": return change.suspended ? "Suspended a member" : "Restored a member"
		case "Resend": return "Resent an invitation"
		case "Revoke": return "Took back an invitation"
		case "JoinDomain": return change.domain === "" ? "Closed joining by email domain" : "Let an email domain join"
		default: return "Changed the workspace"
	}
}

/** Whom a change to who's here was about, by name or email. */
export const memberTarget = (change: AdminChange, admin: WorkspaceAdmin): { readonly target?: { readonly label: string } } => {
	const nameOf = (id: string) => admin.members.find((m) => m.id === id)?.name ?? id
	switch (change._tag) {
		case "Invite": return change.email === "" ? {} : { target: { label: change.email } }
		case "Role": return { target: { label: `${nameOf(change.person)} · ${change.role}` } }
		case "Remove": case "Suspend": return { target: { label: nameOf(change.person) } }
		case "JoinDomain": return change.domain === "" ? {} : { target: { label: change.domain } }
		default: return {}
	}
}
