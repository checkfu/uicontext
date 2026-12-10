import type { Item } from "../../../domain/Record.ts"
import type { MenuEntry } from "../../../Menu.core.ts"
import { type TriagePanel, triageMenu } from "../../../TriageActions.core.ts"
import { cycleState, type Workspace } from "../domain/Workspace.ts"

// What both hosts' triage queues share around the kit's Triage Actions: the snooze picks (the
// kit's own words, plus the next cycle's first morning), and which issues are snoozed.

/** A moment as the triage actions take it: "2026-12-10T15:00". */
export const minuteOf = (iso: string) => iso.slice(0, 16)

/** The quick picks: tomorrow, next week, and the start of the next cycle when there's one. */
export const triagePresets = (workspace: Pick<Workspace, "cycles">, now: string) => {
	const next = [...workspace.cycles].filter((c) => cycleState(c, now) === "upcoming").sort((a, b) => a.start.localeCompare(b.start))[0]
	return [
		{ label: "Tomorrow", words: "tomorrow" },
		{ label: "Next week", words: "next week" },
		...(next === undefined ? [] : [{ label: "Next cycle", until: `${next.start.slice(0, 10)}T09:00` }]),
	]
}

/** When a snoozed issue comes back, or null. */
export const snoozedUntil = (issue: Item): string | null => (typeof issue.values["snoozedUntil"] === "string" ? issue.values["snoozedUntil"] : null)

/** Snoozed and not back yet. */
export const isSnoozed = (issue: Item, now: string) => {
	const until = snoozedUntil(issue)
	return until !== null && until > minuteOf(now)
}

/** Which issue's triage window is open, and which one. */
export interface OpenPanel { readonly id: string; readonly panel: TriagePanel }

const menuNames = { accept: "Accept", decline: "Decline", duplicate: "Mark as duplicate", snooze: "Snooze" } as const

/** A queue row's menu on both hosts: the decisions behind 1, 2 and 3. Snoozing needs its window, so it stays in the buttons. */
export const triageRowMenu = (subject: string): ReadonlyArray<MenuEntry> => triageMenu({ subject, shortcuts: false }, (action) => menuNames[action])
