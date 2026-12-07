import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { FactGrid } from "../../../FactGrid.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { isActive, type Ticket } from "../domain/Helpdesk.ts"
import { percent } from "./format.ts"
import { TicketRows } from "./Tickets.ts"

// A customer's or an organization's page: who they are, a row of facts, and their tickets, open
// ones first. Both pages draw the same frame.

const narrow = "@container (max-width: 639px)"
export const profile = stylex.create({
	body: { width: "100%", maxWidth: 960, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.md }, display: "grid", gap: space.xl },
	head: { display: "flex", alignItems: "center", gap: space.lg, minWidth: 0 },
	headText: { display: "grid", gap: space.xxs, minWidth: 0 },
	title: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: "-0.01em", overflowWrap: "anywhere" },
	sub: { margin: 0, color: color.muted, fontSize: font.sm, overflowWrap: "anywhere" },
	link: { color: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, textUnderlineOffset: 2 },
	section: { display: "grid", gap: space.sm },
	sectionTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	card: { padding: space.sm, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	notes: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.55, maxWidth: "65ch" },
})

/** The row of facts under a profile's name: four across, two on a phone. */
export const Facts = <M>(h: Html.H<M>, label: string, facts: ReadonlyArray<readonly [string, string]>) =>
	h.div.key("facts").children(FactGrid(h, { label, columns: 4, minWidth: 140, facts: facts.map(([term, value]) => ({ label: term, value })) }))

/** "92%" of rated tickets were rated good, or "—" before any rating. */
export const satisfactionOf = (tickets: ReadonlyArray<Ticket>) => {
	const rated = tickets.filter((t) => t.satisfaction?.rating != null)
	return rated.length === 0 ? "—" : percent(rated.filter((t) => t.satisfaction?.rating === "good").length / rated.length)
}

/** Open tickets, then the rest, each under its heading. */
export const TicketSections = <M>(h: Html.H<M>, tickets: ReadonlyArray<Ticket>, now: string, who: string) => {
	const open = tickets.filter((t) => isActive(t.status) || t.status === "pending" || t.status === "hold")
	const done = tickets.filter((t) => !open.includes(t))
	return [
		h.section.key("open").attrs({ "aria-labelledby": "profile-open", ...sx(profile.section) }).children(
			h.h2.attrs({ id: "profile-open", ...sx(profile.sectionTitle) }).children(`Open · ${open.length}`),
			h.div.attrs(sx(profile.card)).children(TicketRows(h, open, { now, empty: "Nothing open.", label: `${who}: open tickets` })),
		),
		h.section.key("done").attrs({ "aria-labelledby": "profile-done", ...sx(profile.section) }).children(
			h.h2.attrs({ id: "profile-done", ...sx(profile.sectionTitle) }).children(`Solved · ${done.length}`),
			h.div.attrs(sx(profile.card)).children(TicketRows(h, done, { now, empty: "Nothing solved yet.", label: `${who}: solved tickets` })),
		),
	]
}
