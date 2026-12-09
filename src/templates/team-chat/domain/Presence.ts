import type { Presence } from "../../../Channel.core.ts"
import { formatTime } from "../../../domain/Time.ts"
import type { CallState, Conversation, Person } from "./Chat.ts"

// What a DM's header says about the other person: where they are now, and their local time.

const words: Record<Presence, string> = { active: "Active", away: "Away", dnd: "Do not disturb", offline: "Offline" }

/** "In a huddle in #design-crit" while someone is in the call; null when they aren't. */
export const huddleText = (person: string, call: CallState | null, conversations: ReadonlyArray<Conversation>): string | null => {
	if (call === null || !call.participants.some((p) => p.id === person)) return null
	const where = conversations.find((c) => c.id === call.conversation)
	if (where === undefined) return "In a huddle"
	if (where.kind === "dm") return "In a call"
	return `In a huddle in ${where.kind === "public" || where.kind === "private" ? `#${where.name}` : where.name}`
}

/** "Away · 4:12 PM their time", "In a huddle in #design-crit": one line under a DM's name. */
export const presenceLine = (person: Person, call: CallState | null, conversations: ReadonlyArray<Conversation>, now: string, locale?: string): string => {
	const state = huddleText(person.id, call, conversations) ?? words[person.presence]
	if (person.timeZone === undefined) return state
	const time = formatTime(now, { timeZone: person.timeZone, ...(locale === undefined ? {} : { locale }) }, { timeStyle: "short" })
	return `${state} · ${time} their time`
}

/** Where someone stands with the huddle: in it, ringing, or free to ask. */
export const callInviteState = (person: string, call: CallState | null): "in" | "ringing" | "free" =>
	call === null ? "free" : call.participants.some((p) => p.id === person) ? "in" : (call.invited ?? []).includes(person) ? "ringing" : "free"

/** The people a huddle is ringing, by name. */
export const ringing = (call: CallState | null, people: ReadonlyArray<{ readonly id: string; readonly name: string }>) =>
	(call?.invited ?? []).flatMap((id) => people.filter((p) => p.id === id).map((p) => ({ id: p.id, name: p.name })))
