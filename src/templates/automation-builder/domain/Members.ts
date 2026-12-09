import { Query } from "effect/ui"
import { Schema } from "effect"
import type { MemberRole } from "../../../Members.core.ts"
import type { AdminChange, WorkspaceAdmin } from "../../../domain/WorkspaceAdmin.ts"
import { defaultAppearance, defaultPersonal } from "../../../domain/Appearance.ts"

export { AdminChange, isAdmin, WorkspaceAdmin } from "../../../domain/WorkspaceAdmin.ts"

// Who's in the workspace and what each may do. The kit keeps the rules (domain/WorkspaceAdmin.ts);
// these are the workflow builder's roles. Builders make and publish workflows; viewers see them and
// their runs; owners and admins also manage people, connections and the email domain anyone may
// join from.

export const MembersTag = Query.Tag("automation-builder/members")

export class MembersRefused extends Schema.TaggedError<MembersRefused>()("MembersRefused", { reason: Schema.String }) {}

export const roles: ReadonlyArray<MemberRole> = [
	{ value: "owner", label: "Owner", description: "Everything, including billing and deleting the workspace." },
	{ value: "admin", label: "Admin", description: "Manage people, connections and every workflow." },
	{ value: "builder", label: "Builder", description: "Build, test and publish workflows, and replay their runs." },
	{ value: "viewer", label: "Viewer", description: "See workflows and their runs. Changes nothing." },
]

/** Roles a new person can be invited with; the first is the default. */
export const inviteRoles = ["builder", "viewer", "admin"]

export const membersSeed: WorkspaceAdmin = {
	members: [
		{ id: "priya", name: "Priya Sethi", kind: "person", email: "priya@northwind.example", role: "owner" },
		{ id: "tariq", name: "Tariq Hassan", kind: "person", email: "tariq@northwind.example", role: "admin" },
		{ id: "dev", name: "Dev Patel", kind: "person", email: "dev@northwind.example", role: "builder" },
		{ id: "jonah", name: "Jonah Okafor", kind: "person", email: "jonah@northwind.example", role: "builder" },
		{ id: "ana", name: "Ana Lindqvist", kind: "person", email: "ana@northwind.example", role: "viewer" },
		{ id: "marco", name: "Marco Bellini", kind: "person", email: "marco@northwind.example", role: "viewer", suspended: true },
		{ id: "relay-assistant", name: "Relay", kind: "agent", role: "builder" },
	],
	invitations: [
		{ id: "invite-mila", email: "mila@northwind.example", role: "builder", sent: "Sent Nov 28 by Priya" },
		{ id: "invite-sam", email: "sam@brightline.example", role: "viewer", sent: "Sent Nov 9 by Tariq", expired: true },
	],
	teams: [],
	appearance: defaultAppearance,
	personal: defaultPersonal,
	joinDomain: "northwind.example",
	// a backend keeps the real list of free mail providers
	publicMail: ["freemail.example", "inbox.example"],
}

/** What a change to people says in the audit log, or nothing for one that isn't about people. */
export const memberChangeWords = (admin: WorkspaceAdmin, change: AdminChange): { readonly action: string; readonly target?: string } | undefined => {
	const name = (id: string) => admin.members.find((m) => m.id === id)?.name ?? id
	const role = (value: string) => roles.find((r) => r.value === value)?.label.toLowerCase() ?? value
	const invited = (id: string) => admin.invitations.find((i) => i.id === id)?.email ?? "an invitation link"
	switch (change._tag) {
		case "Invite": return { action: `Invited as ${role(change.role)}`, target: change.email.trim() === "" ? "an invitation link" : change.email.trim().toLowerCase() }
		case "Role": return { action: `Made ${role(change.role)}`, target: name(change.person) }
		case "Remove": return { action: "Removed from the workspace", target: name(change.person) }
		case "Suspend": return { action: change.suspended ? "Suspended" : "Restored", target: name(change.person) }
		case "Resend": return { action: "Resent an invitation", target: invited(change.id) }
		case "Revoke": return { action: "Revoked an invitation", target: invited(change.id) }
		case "JoinDomain": return change.domain.trim() === "" ? { action: "Turned off joining by email domain" } : { action: "Let anyone join from", target: `@${change.domain.trim().toLowerCase().replace(/^@/u, "")}` }
		default: return undefined
	}
}
