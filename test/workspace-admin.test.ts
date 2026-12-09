import { describe, expect, it } from "vitest"
import { defaultAppearance, defaultPersonal } from "../src/domain/Appearance.ts"
import { applyAdminChange, mayManagePerson, type WorkspaceAdmin } from "../src/domain/WorkspaceAdmin.ts"

// A workspace's admin settings: what each change does, and why one is refused.

const admin: WorkspaceAdmin = {
	members: [
		{ id: "dana", name: "Dana Ruiz", kind: "person", email: "dana@northwind.example", role: "owner" },
		{ id: "maya", name: "Maya Chen", kind: "person", email: "maya@northwind.example", role: "admin" },
		{ id: "sam", name: "Sam Lee", kind: "person", email: "sam@northwind.example", role: "member" },
	],
	invitations: [{ id: "i1", email: "kofi@northwind.example", role: "member", expired: true }],
	teams: [{ id: "design", name: "Design", members: ["maya", "sam"] }],
	appearance: defaultAppearance,
	personal: defaultPersonal,
}

const as = (me: string) => ({ me, fresh: "new-1" })
const changed = (result: ReturnType<typeof applyAdminChange>) => {
	if (result._tag === "Refused") throw new Error(result.reason)
	return result.admin
}

describe("applyAdminChange", () => {
	it("suspends and restores someone, but never the last owner who can sign in, or yourself", () => {
		const suspended = changed(applyAdminChange(admin, { _tag: "Suspend", person: "sam", suspended: true }, as("maya")))
		expect(suspended.members.find((m) => m.id === "sam")?.suspended).toBe(true)
		const restored = changed(applyAdminChange(suspended, { _tag: "Suspend", person: "sam", suspended: false }, as("maya")))
		expect(restored.members.find((m) => m.id === "sam")).not.toHaveProperty("suspended")
		expect(applyAdminChange(admin, { _tag: "Suspend", person: "dana", suspended: true }, as("maya"))).toEqual({ _tag: "Refused", reason: "Only an owner can change an owner, or make someone owner." })
		const twoOwners = { ...admin, members: admin.members.map((m) => (m.id === "maya" ? { ...m, role: "owner" } : m)) }
		const oneLeft = changed(applyAdminChange(twoOwners, { _tag: "Suspend", person: "dana", suspended: true }, as("maya")))
		expect(changed(applyAdminChange(oneLeft, { _tag: "Role", person: "dana", role: "admin" }, as("maya"))).members.find((m) => m.id === "dana")?.role).toBe("admin")
		expect(applyAdminChange(oneLeft, { _tag: "Role", person: "dana", role: "owner" }, as("sam"))._tag).toBe("Refused")
		expect(applyAdminChange(admin, { _tag: "Suspend", person: "maya", suspended: true }, as("maya"))._tag).toBe("Refused")
	})

	it("leaves owners to owners: an admin can't change, suspend or remove one, or make someone owner", () => {
		expect(applyAdminChange(admin, { _tag: "Remove", person: "dana" }, as("maya"))._tag).toBe("Refused")
		expect(applyAdminChange(admin, { _tag: "Role", person: "sam", role: "owner" }, as("maya"))._tag).toBe("Refused")
		expect(changed(applyAdminChange(admin, { _tag: "Role", person: "sam", role: "admin" }, as("maya"))).members.find((m) => m.id === "sam")?.role).toBe("admin")
		expect(mayManagePerson(admin, "maya", "dana")).toBe(false)
		expect(mayManagePerson(admin, "dana", "maya")).toBe(true)
		expect(mayManagePerson(admin, "sam", "maya")).toBe(false)
	})

	it("leaves people, teams and the workspace's look to owners and admins; anyone picks their own look", () => {
		expect(applyAdminChange(admin, { _tag: "Remove", person: "maya" }, as("sam"))).toEqual({ _tag: "Refused", reason: "Only owners and admins can change who's here." })
		expect(applyAdminChange(admin, { _tag: "CreateTeam", name: "Ops" }, as("sam"))._tag).toBe("Refused")
		expect(applyAdminChange(admin, { _tag: "Appearance", appearance: { ...defaultAppearance, theme: "paper" } }, as("sam"))._tag).toBe("Refused")
		expect(changed(applyAdminChange(admin, { _tag: "PersonalAppearance", personal: { scheme: "dark", density: "compact" } }, as("sam"))).personal).toEqual({ scheme: "dark", density: "compact" })
	})

	it("invites once per address, and resending clears an expired link", () => {
		const invited = changed(applyAdminChange(admin, { _tag: "Invite", email: " Ana@Studio.example ", role: "guest" }, as("maya")))
		expect(invited.invitations.at(-1)).toMatchObject({ id: "new-1", email: "ana@studio.example", role: "guest" })
		expect(applyAdminChange(invited, { _tag: "Invite", email: "ana@studio.example", role: "member" }, as("maya"))._tag).toBe("Refused")
		expect(applyAdminChange(admin, { _tag: "Invite", email: "SAM@northwind.example", role: "member" }, as("maya"))._tag).toBe("Refused")
		expect(changed(applyAdminChange(admin, { _tag: "Resend", id: "i1" }, as("maya"))).invitations[0]).not.toHaveProperty("expired")
	})

	it("makes, renames and archives teams with names nobody else has, and removing someone takes them off every team", () => {
		const made = changed(applyAdminChange(admin, { _tag: "CreateTeam", name: " Ops " }, as("maya")))
		expect(made.teams.at(-1)).toEqual({ id: "new-1", name: "Ops", members: ["maya"] })
		expect(applyAdminChange(made, { _tag: "RenameTeam", team: "new-1", name: "design" }, as("maya"))).toEqual({ _tag: "Refused", reason: "There's already a team called Design." })
		expect(changed(applyAdminChange(made, { _tag: "ArchiveTeam", team: "new-1", archived: true }, as("maya"))).teams.at(-1)?.archived).toBe(true)
		expect(changed(applyAdminChange(admin, { _tag: "Remove", person: "sam" }, as("maya"))).teams[0]?.members).toEqual(["maya"])
	})
})
