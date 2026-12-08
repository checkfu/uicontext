import type { MembersProps } from "../../Members.core.ts"
import { type BotTeam, me, type MemoryEntry, seatRoles, type SeatRole, standingOf } from "./domain/Bot.ts"
import { changePolicySetting } from "../../domain/ChangePolicy.ts"
import type { Outcome } from "../../domain/Outcome.ts"
import type { TeamChange } from "./writes.ts"

// A bot's team as both hosts show it: its seats as Members' people, and what collaborators taught
// that waits for a manager.

/** Members' props for a bot's team: an owner or a manager may change anyone but themselves. */
export const membersOf = (team: BotTeam): Omit<MembersProps, "outcome"> => {
	const mine = team.seats.find((s) => s.id === me.id)?.role
	const manages = mine === "owner" || mine === "manager"
	const others = team.seats.map((s) => s.id).filter((id) => id !== me.id)
	return {
		people: team.seats.map((s) => ({ id: s.id, name: s.name, kind: "person" as const, email: s.email, role: s.role })),
		roles: seatRoles.map((r) => ({ ...r })),
		me: me.id,
		...(manages ? {
			editable: others, removable: others,
			invitations: team.invited.map((i) => ({ id: i.id, email: i.email, role: i.role })),
			invite: { roles: ["collaborator", "manager", "owner"], note: "They get a seat once they accept.", resend: false },
		} : {}),
		...(manages ? {} : { readOnly: "Only owners and managers change who has a seat." }),
		removeNote: "What they taught it stays.",
	}
}

/** The request id Members expects for each change: "invite", the person's id, or the invitation's id. */
export const requestOf = (change: typeof TeamChange.Type) =>
	change._tag === "Invite" ? "invite" : change._tag === "Role" || change._tag === "Remove" ? change.person : change._tag === "Revoke" ? change.invitation : change._tag === "Policy" ? "policy" : "share"

/** Who may change the bot, as a SettingList row: its owner picks, anyone else reads it. */
export const policyItem = (team: BotTeam, outcome: Outcome | null) => changePolicySetting({
	id: "policy",
	value: team.policy ?? "managers",
	standing: standingOf(team.seats.find((s) => s.id === me.id)?.role),
	owner: team.seats.find((s) => s.role === "owner")?.name ?? "its owner",
	...(outcome?.request === "policy" ? { outcome } : {}),
})

export const isSeatRole = (role: string): role is SeatRole => seatRoles.some((r) => r.value === role)

/** What collaborators taught the bot that a manager hasn't approved yet. */
export const taughtByOthers = (memory: ReadonlyArray<MemoryEntry>) =>
	memory.filter((e) => e.state === "proposed" && e.author !== undefined && e.author !== me.name)
