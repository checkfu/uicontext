import { Schema } from "effect"
import { formatCount } from "../../../domain/Format.ts"
import { Member, type MemberRole, PendingInvitation } from "../../../Members.core.ts"
import { BranchRule, branchRuleProblem } from "../../../domain/BranchRule.ts"

// Who works in a repository and what each may do there. Owners and admins change its setup and who's
// here; members start workspaces and merge; readers follow along. Only an owner changes an owner,
// nobody changes their own role, and a repository always keeps an owner.

export const REPO_ROLES: ReadonlyArray<MemberRole> = [
	{ value: "owner", label: "Owner", description: "Everything, including who owns it" },
	{ value: "admin", label: "Admin", description: "Setup, actions, permissions and people" },
	{ value: "member", label: "Member", description: "Starts workspaces and merges pull requests" },
	{ value: "reader", label: "Reader", description: "Reads workspaces and reviews; starts none" },
]

/** The roles an invitation may give, the usual one first. */
export const INVITE_ROLES: ReadonlyArray<string> = ["member", "reader", "admin"]

export const RepoAccess = /* @__PURE__ */ Schema.Struct({
	repo: Schema.String,
	members: Schema.Array(Member),
	invitations: Schema.Array(PendingInvitation),
	/** what it takes to change its branches; absent when the runner keeps none */
	rules: Schema.optional(Schema.Array(BranchRule)),
})
export type RepoAccess = typeof RepoAccess.Type

export const AccessChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Invite", { email: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("Role", { person: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("Remove", { person: Schema.String }),
	Schema.TaggedStruct("Resend", { id: Schema.String }),
	Schema.TaggedStruct("Revoke", { id: Schema.String }),
	/** keep a branch rule: a changed one, or a new one whose id no rule has */
	Schema.TaggedStruct("SaveRule", { rule: BranchRule }),
	Schema.TaggedStruct("RemoveRule", { id: Schema.String }),
])
export type AccessChange = typeof AccessChange.Type

export const ACCESS_ADMIN_ONLY = "Only owners and admins change who’s here."
export const RULES_ADMIN_ONLY = "Only owners and admins change branch rules."

const RULE_PROBLEMS = {
	pattern: "Name the branches it covers.",
	spaces: "Branch names have no spaces.",
	taken: "Another rule covers those branches.",
	reviews: "Pick how many reviews.",
} as const

/** What the invite form says under it. */
export const INVITE_NOTE = "A link works once, for a week. With an email, only that person can use it."

/** The link a new invitation gives, shown once. */
export const inviteLinkOf = (id: string) => `https://studio.example/join/${id}`

const roleOf = (access: RepoAccess, person: string) => access.members.find((m) => m.id === person)?.role

/** Whether `me` changes who's in the repository: its owners and admins do. */
export const managesAccess = (access: RepoAccess, me: string): boolean => {
	const role = roleOf(access, me)
	return role === "owner" || role === "admin"
}

/** The people whose role `me` may change or who `me` may remove: not themselves, and an owner only by an owner. */
export const managedBy = (access: RepoAccess, me: string): ReadonlyArray<string> =>
	!managesAccess(access, me) ? []
		: access.members.filter((m) => m.id !== me && (m.role !== "owner" || roleOf(access, me) === "owner")).map((m) => m.id)

/** Why `me` can't make this change, or null. */
export const accessProblem = (access: RepoAccess, me: string, change: AccessChange): string | null => {
	if (!managesAccess(access, me)) return change._tag === "SaveRule" || change._tag === "RemoveRule" ? RULES_ADMIN_ONLY : ACCESS_ADMIN_ONLY
	const owners = access.members.filter((m) => m.role === "owner").length
	switch (change._tag) {
		case "Invite": {
			// without an email it's a link anyone can use once
			const email = change.email.trim().toLowerCase()
			if (email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) return "Enter an email address, or leave it empty for a link."
			if (!REPO_ROLES.some((r) => r.value === change.role) || (change.role === "owner" && roleOf(access, me) !== "owner")) return "Pick a role you can give."
			if (email !== "" && access.members.some((m) => m.email?.toLowerCase() === email)) return "They’re already here."
			if (email !== "" && access.invitations.some((i) => i.email?.toLowerCase() === email)) return "They’re already invited. Resend it instead."
			return null
		}
		case "Role":
		case "Remove": {
			const target = access.members.find((m) => m.id === change.person)
			if (target === undefined) return "They’re no longer here."
			if (!managedBy(access, me).includes(target.id)) return target.id === me ? "Ask another owner or admin to change your own access." : "Only an owner changes an owner."
			if (change._tag === "Role" && !REPO_ROLES.some((r) => r.value === change.role)) return "Pick a role."
			if (target.role === "owner" && owners === 1 && (change._tag === "Remove" || change.role !== "owner")) return "A repository keeps at least one owner."
			return null
		}
		case "Resend":
		case "Revoke":
			return access.invitations.some((i) => i.id === change.id) ? null : "That invitation is gone."
		case "SaveRule": {
			const problem = branchRuleProblem(change.rule, access.rules ?? [])
			return problem === null ? null : RULE_PROBLEMS[problem]
		}
		case "RemoveRule":
			return (access.rules ?? []).some((r) => r.id === change.id) ? null : "That rule is gone."
	}
}

/** The repository after the change (one `accessProblem` passed); `at` stamps a new or resent invitation, or a new rule. */
export const applyAccess = (access: RepoAccess, change: AccessChange, at: { readonly id: string; readonly sent: string }): RepoAccess => {
	switch (change._tag) {
		case "Invite":
			return { ...access, invitations: [...access.invitations, { id: at.id, role: change.role, sent: at.sent, ...(change.email.trim() === "" ? {} : { email: change.email.trim() }) }] }
		case "Role":
			return { ...access, members: access.members.map((m) => (m.id === change.person ? { ...m, role: change.role } : m)) }
		case "Remove":
			return { ...access, members: access.members.filter((m) => m.id !== change.person) }
		case "Resend":
			return { ...access, invitations: access.invitations.map((i) => (i.id === change.id ? { id: i.id, role: i.role, sent: at.sent, ...(i.email === undefined ? {} : { email: i.email }) } : i)) }
		case "Revoke":
			return { ...access, invitations: access.invitations.filter((i) => i.id !== change.id) }
		case "SaveRule": {
			const rules = access.rules ?? []
			const rule = { ...change.rule, pattern: change.rule.pattern.trim() }
			// a new rule takes the id the runner gives it
			return { ...access, rules: rules.some((r) => r.id === rule.id) ? rules.map((r) => (r.id === rule.id ? rule : r)) : [...rules, { ...rule, id: at.id }] }
		}
		case "RemoveRule":
			return { ...access, rules: (access.rules ?? []).filter((r) => r.id !== change.id) }
	}
}

/** "4 people · you’re an admin": a repository's people in a line. */
export const accessLine = (access: RepoAccess, me: string): string => {
	const mine = roleOf(access, me)
	const as = mine === "owner" ? "you’re an owner" : mine === "admin" ? "you’re an admin" : mine === "member" ? "you’re a member" : mine === "reader" ? "you’re a reader" : null
	return [formatCount(access.members.length, "person", "people"), as].filter((x) => x !== null).join(" · ")
}
