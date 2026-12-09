import { Schema } from "effect"
import { PersonalAppearance, WorkspaceAppearance } from "./Appearance.ts"
import { mayChange, standingOfRole } from "./ChangePolicy.ts"
import { Member, PendingInvitation } from "../Members.core.ts"
import { Team, teamProblem } from "./Team.ts"

// A workspace's admin settings, with no host: who's here and who's invited, its teams, and how it
// looks. A change is a request; `applyAdminChange` says what it does, or why it can't, so an app's
// service only keeps the result. Owners and admins change people and teams; anyone changes their
// own look. The browser draws each part with Members, Teams and Appearance, a phone with their
// native views.

export const WorkspaceAdmin = /* @__PURE__ */ Schema.Struct({
	members: Schema.Array(Member),
	invitations: Schema.Array(PendingInvitation),
	/** the teams, who's in each, and which are archived */
	teams: Schema.Array(Team),
	/** the workspace's theme, light or dark and density */
	appearance: WorkspaceAppearance,
	/** the signed-in person's own picks; an app keeps these on the device */
	personal: PersonalAppearance,
	/** anyone with an email at this domain may join as a member, without an invitation; left out, only invitations let people in */
	joinDomain: Schema.optional(Schema.String),
	/** mail domains anyone can get an address at, which can't be the join domain; the app's list */
	publicMail: Schema.optional(Schema.Array(Schema.String)),
})
export type WorkspaceAdmin = typeof WorkspaceAdmin.Type

export const AdminChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Invite", { email: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("Role", { person: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("Remove", { person: Schema.String }),
	Schema.TaggedStruct("Suspend", { person: Schema.String, suspended: Schema.Boolean }),
	Schema.TaggedStruct("Resend", { id: Schema.String }),
	Schema.TaggedStruct("Revoke", { id: Schema.String }),
	/** the domain anyone may join from: "northwind.example"; "" lets only invitations in */
	Schema.TaggedStruct("JoinDomain", { domain: Schema.String }),
	Schema.TaggedStruct("Appearance", { appearance: WorkspaceAppearance }),
	Schema.TaggedStruct("PersonalAppearance", { personal: PersonalAppearance }),
	Schema.TaggedStruct("CreateTeam", { name: Schema.String }),
	Schema.TaggedStruct("RenameTeam", { team: Schema.String, name: Schema.String }),
	Schema.TaggedStruct("ArchiveTeam", { team: Schema.String, archived: Schema.Boolean }),
	Schema.TaggedStruct("TeamMember", { team: Schema.String, person: Schema.String, member: Schema.Boolean }),
])
export type AdminChange = typeof AdminChange.Type

/** Whether `person` may manage people, teams and the workspace's look: its owners and admins. */
export const isAdmin = (admin: Pick<WorkspaceAdmin, "members">, person: string) =>
	mayChange("managers", standingOfRole(admin.members.find((m) => m.id === person)?.role ?? "member"))

/** Whether `me` may change `person`'s role, suspend or remove them: managers may, but only an owner touches an owner. */
export const mayManagePerson = (admin: Pick<WorkspaceAdmin, "members">, me: string, person: string) => {
	if (me === person || !isAdmin(admin, me)) return false
	const role = (id: string) => admin.members.find((m) => m.id === id)?.role
	return role(person) !== "owner" || role(me) === "owner"
}

const peopleChanges: ReadonlySet<AdminChange["_tag"]> = new Set(["Invite", "Role", "Remove", "Suspend", "Resend", "Revoke", "JoinDomain"])

/** A join domain as people type it, "@Northwind.example", made plain: "northwind.example". */
export const cleanDomain = (domain: string) => domain.trim().toLowerCase().replace(/^@/u, "")

/** Why a join domain can't be used, or undefined: it needs a name and a dot, and a public mail domain (one of `publicMail`) would let anyone in. */
export const joinDomainProblem = (domain: string, publicMail: ReadonlyArray<string> = []): string | undefined => {
	const clean = cleanDomain(domain)
	if (clean === "") return undefined
	if (!/^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u.test(clean)) return `${clean} isn't a domain. Write it as example.com.`
	if (publicMail.includes(clean)) return `Anyone can get an @${clean} address. Use your company's domain.`
	return undefined
}
const teamChanges: ReadonlySet<AdminChange["_tag"]> = new Set(["CreateTeam", "RenameTeam", "ArchiveTeam", "TeamMember"])

const without = <A extends object, K extends keyof A>(value: A, key: K): Omit<A, K> => {
	const { [key]: _, ...rest } = value
	return rest
}

/**
 * What `change`, asked by `me`, does to the settings: the next settings, or why not. `fresh` names
 * whatever it makes (an invitation, a team); `sent` is said on a new invitation.
 */
export const applyAdminChange = (
	admin: WorkspaceAdmin,
	change: AdminChange,
	context: { readonly me: string; readonly fresh: string; readonly sent?: string },
): { readonly _tag: "Changed"; readonly admin: WorkspaceAdmin } | { readonly _tag: "Refused"; readonly reason: string } => {
	const refuse = (reason: string) => ({ _tag: "Refused", reason }) as const
	const set = (next: Partial<WorkspaceAdmin>) => ({ _tag: "Changed", admin: { ...admin, ...next } }) as const
	const manager = isAdmin(admin, context.me)
	if (!manager && peopleChanges.has(change._tag)) return refuse("Only owners and admins can change who's here.")
	if (!manager && teamChanges.has(change._tag)) return refuse("Only owners and admins manage teams.")
	if (!manager && change._tag === "Appearance") return refuse("Only owners and admins can change the workspace's look.")
	const editTeam = (id: string, f: (t: Team) => Team) =>
		admin.teams.some((t) => t.id === id) ? set({ teams: admin.teams.map((t) => (t.id === id ? f(t) : t)) }) : refuse("This team no longer exists.")
	const sent = context.sent ?? "Sent just now by you"
	const owner = admin.members.find((m) => m.id === context.me)?.role === "owner"
	const ownersOnly = "Only an owner can change an owner, or make someone owner."
	if ((change._tag === "Role" || change._tag === "Remove" || change._tag === "Suspend") && !owner && admin.members.find((m) => m.id === change.person)?.role === "owner") return refuse(ownersOnly)
	if ((change._tag === "Role" || change._tag === "Invite") && change.role === "owner" && !owner) return refuse(ownersOnly)
	switch (change._tag) {
		case "Invite": {
			const email = change.email.trim().toLowerCase()
			if (email !== "" && admin.members.some((m) => m.email?.toLowerCase() === email)) return refuse(`${email} is already in the workspace.`)
			if (email !== "" && admin.invitations.some((i) => i.email === email)) return refuse(`${email} is already invited. Resend it from the list.`)
			return set({ invitations: [...admin.invitations, { id: context.fresh, role: change.role, sent, ...(email === "" ? {} : { email }) }] })
		}
		case "Role": {
			const owners = admin.members.filter((m) => m.role === "owner")
			if (change.role !== "owner" && owners.length === 1 && owners[0]?.id === change.person) return refuse("The workspace needs an owner. Make someone else owner first.")
			return set({ members: admin.members.map((m) => (m.id === change.person ? { ...m, role: change.role } : m)) })
		}
		case "Remove":
			if (change.person === context.me) return refuse("You can't remove yourself. Ask another admin.")
			return set({ members: admin.members.filter((m) => m.id !== change.person), teams: admin.teams.map((t) => ({ ...t, members: t.members.filter((p) => p !== change.person) })) })
		case "Suspend": {
			if (change.person === context.me) return refuse("You can't suspend yourself.")
			const owners = admin.members.filter((m) => m.role === "owner" && m.suspended !== true)
			if (change.suspended && owners.length === 1 && owners[0]?.id === change.person) return refuse("The workspace needs an owner who can sign in.")
			return set({ members: admin.members.map((m) => (m.id !== change.person ? m : change.suspended ? { ...m, suspended: true } : without(m, "suspended"))) })
		}
		case "Resend":
			return set({ invitations: admin.invitations.map((i) => (i.id === change.id ? { ...without(i, "expired"), sent } : i)) })
		case "Revoke":
			return set({ invitations: admin.invitations.filter((i) => i.id !== change.id) })
		case "JoinDomain": {
			const problem = joinDomainProblem(change.domain, admin.publicMail)
			if (problem !== undefined) return refuse(problem)
			const domain = cleanDomain(change.domain)
			return { _tag: "Changed", admin: domain === "" ? without(admin, "joinDomain") : { ...admin, joinDomain: domain } } as const
		}
		case "Appearance":
			return set({ appearance: change.appearance })
		case "PersonalAppearance":
			return set({ personal: change.personal })
		case "CreateTeam": {
			const problem = teamProblem(admin.teams, change.name)
			return problem !== undefined ? refuse(problem) : set({ teams: [...admin.teams, { id: context.fresh, name: change.name.trim(), members: [context.me] }] })
		}
		case "RenameTeam": {
			const problem = teamProblem(admin.teams, change.name, change.team)
			return problem !== undefined ? refuse(problem) : editTeam(change.team, (t) => ({ ...t, name: change.name.trim() }))
		}
		case "ArchiveTeam":
			return editTeam(change.team, (t) => (change.archived ? { ...t, archived: true } : without(t, "archived")))
		case "TeamMember":
			return editTeam(change.team, (t) => ({ ...t, members: [...t.members.filter((p) => p !== change.person), ...(change.member ? [change.person] : [])] }))
	}
}
