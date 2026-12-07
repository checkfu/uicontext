import type { MembersProps } from "../../Members.core.ts"
import { type BotTeam, me, type MemoryEntry, seatRoles, type SeatRole } from "./domain/Bot.ts"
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
		removeNote: "What they taught it stays.",
	}
}

/** The request id Members expects for each change: "invite", the person's id, or the invitation's id. */
export const requestOf = (change: typeof TeamChange.Type) =>
	change._tag === "Invite" ? "invite" : change._tag === "Role" || change._tag === "Remove" ? change.person : change._tag === "Revoke" ? change.invitation : "share"

export const isSeatRole = (role: string): role is SeatRole => seatRoles.some((r) => r.value === role)

/** What collaborators taught the bot that a manager hasn't approved yet. */
export const taughtByOthers = (memory: ReadonlyArray<MemoryEntry>) =>
	memory.filter((e) => e.state === "proposed" && e.author !== undefined && e.author !== me.name)
