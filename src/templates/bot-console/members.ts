import { Schema } from "effect"
import type { MemberRole } from "../../Members.core.ts"
import { defaultAppearance, defaultPersonal } from "../../domain/Appearance.ts"
import { type AdminChange, applyAdminChange, isAdmin, type WorkspaceAdmin } from "../../domain/WorkspaceAdmin.ts"
import { company, me } from "./domain/Bot.ts"

// Who's in the workspace, and how someone new gets in. The kit keeps the rules (domain/WorkspaceAdmin.ts);
// these are the bots' roles. Owners and admins invite by email or with a link anyone can use once,
// change roles, suspend and remove people, and set the email domain anyone may join from. Someone with
// an invitation opens its link and joins with their name.

export const roles: ReadonlyArray<MemberRole> = [
	{ value: "owner", label: "Owner", description: "Manages people, settings and billing." },
	{ value: "admin", label: "Admin", description: "Invites and removes people, changes roles." },
	{ value: "member", label: "Member", description: "Makes bots and uses everything shared with the team." },
]

/** Roles an invitation may give; the first is the default. */
export const inviteRoles = ["member", "admin"]

/** The role someone joining from the allowed email domain gets. */
export const domainRole = "member"

export const membersSeed: WorkspaceAdmin = {
	members: [
		{ id: "bea", name: "Bea Navarro", kind: "person", email: "bea@northfield.example", role: "owner" },
		{ id: "tomas", name: "Tomás Lind", kind: "person", email: "tomas@northfield.example", role: "admin" },
		{ id: "ana", name: "Ana Ruiz", kind: "person", email: "ana@northfield.example", role: "member" },
		{ id: "jo", name: "Jo Park", kind: "person", email: "jo@northfield.example", role: "member" },
		{ id: "luis", name: "Luis Ortega", kind: "person", email: "luis@northfield.example", role: "member", suspended: true },
	],
	invitations: [
		{ id: "kei", email: "kei@northfield.example", role: "member", sent: "Sent Dec 2 by Bea" },
		{ id: "rio", email: "rio@harborstreet.example", role: "member", sent: "Sent Nov 12 by Tomás", expired: true },
		{ id: "open-link", role: "member", sent: "Link made Dec 4 by Bea" },
	],
	teams: [],
	appearance: defaultAppearance,
	personal: defaultPersonal,
	joinDomain: "northfield.example",
}

/** What an invitation link says to the person who opens it. */
export const Invitation = /* @__PURE__ */ Schema.Struct({
	workspace: Schema.String,
	/** the role's label */
	role: Schema.String,
	/** only this address may use it; absent for a link anyone can use once */
	email: Schema.optional(Schema.String),
	/** "Bea Navarro" */
	from: Schema.String,
	/** why it can't be used: expired, used or revoked */
	closed: Schema.optional(Schema.String),
})
export type Invitation = typeof Invitation.Type

const roleLabel = (role: string) => roles.find((r) => r.value === role)?.label ?? role

/** The invitation behind a link's code, as its page shows it. A used or revoked one is gone from the list. */
export const invitationOf = (admin: WorkspaceAdmin, code: string): Invitation => {
	const found = admin.invitations.find((i) => i.id === code)
	const owner = admin.members.find((m) => m.role === "owner")?.name ?? "an owner"
	if (found === undefined) return { workspace: company, role: roleLabel(domainRole), from: owner, closed: "This invitation was used or taken back." }
	const from = found.sent?.match(/by (\S+)$/u)?.[1]
	const sender = admin.members.find((m) => m.name.split(" ")[0] === from)?.name ?? owner
	return {
		workspace: company, role: roleLabel(found.role), from: sender,
		...(found.email === undefined ? {} : { email: found.email }),
		...(found.expired === true ? { closed: "This invitation has expired." } : {}),
	}
}

/** Joins with an invitation: the person comes in with its role, and the invitation is used up. */
export const joinWith = (admin: WorkspaceAdmin, code: string, name: string, fresh: string): { readonly _tag: "Joined"; readonly admin: WorkspaceAdmin } | { readonly _tag: "Refused"; readonly reason: string } => {
	const found = admin.invitations.find((i) => i.id === code)
	const clean = name.trim()
	if (found === undefined) return { _tag: "Refused", reason: "This invitation was used or taken back. Ask for a new one." }
	if (found.expired === true) return { _tag: "Refused", reason: "This invitation has expired. Ask for a new one." }
	if (clean === "") return { _tag: "Refused", reason: "Add your name." }
	return {
		_tag: "Joined",
		admin: {
			...admin,
			members: [...admin.members, { id: fresh, name: clean, kind: "person", role: found.role, ...(found.email === undefined ? {} : { email: found.email }) }],
			invitations: admin.invitations.filter((i) => i.id !== code),
		},
	}
}

/** A change asked by the person using the app. */
export const changeMembers = (admin: WorkspaceAdmin, change: AdminChange, fresh: string) => applyAdminChange(admin, change, { me: me.id, fresh })

/** Whether the person using the app manages people. */
export const managesPeople = (admin: WorkspaceAdmin) => isAdmin(admin, me.id)

/** The link a new invitation makes; a real app gets it back from its server. */
export const inviteUrl = (code: string) => `https://bots.northfield.example/join/${code}`
