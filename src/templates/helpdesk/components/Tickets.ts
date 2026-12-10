import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Ring } from "../../../Glyph.ts"
import { sx } from "../../../Sx.ts"
import { choice, color, corner, density, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { type ChannelId, channelLabels, type SlaClock, slaSentence, slaState, slaText, statuses, type Ticket } from "../domain/Helpdesk.ts"
import { ticketHref } from "../routes.ts"
import { day } from "./format.ts"
import { iconStroke } from "../../../IconStroke.ts"

// Small pieces the ticket screens share: the SLA clock as a pill, a status ring with its word, the
// channel's icon, and a list of tickets that link to their pages.

const styles = stylex.create({
	sla: {
		display: "inline-flex", alignItems: "center", gap: space.xs, height: 22, paddingInline: space.sm, borderRadius: corner.pill,
		fontSize: font.xs, fontWeight: weight.medium, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap",
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, color: color.muted, backgroundColor: color.panel,
	},
	slaRisk: { color: choice.orange, borderColor: `color-mix(in srgb, ${choice.orange} 35%, transparent)`, backgroundColor: `color-mix(in srgb, ${choice.orange} 8%, transparent)` },
	slaBreached: { color: choice.red, borderColor: `color-mix(in srgb, ${choice.red} 40%, transparent)`, backgroundColor: `color-mix(in srgb, ${choice.red} 9%, transparent)` },
	clockIcon: { flexShrink: 0 },
	status: { display: "inline-flex", alignItems: "center", gap: space.xs, whiteSpace: "nowrap", fontSize: font.sm },
	channel: { display: "inline-flex", alignItems: "center", gap: space.xs, color: color.muted, fontSize: font.sm, whiteSpace: "nowrap" },
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
	row: {
		display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", alignItems: "center", columnGap: space.md, minHeight: `calc(${density.row} + 4px)`,
		paddingInline: space.sm, borderRadius: corner.control, textDecoration: "none", color: color.fg,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: -2,
	},
	subject: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.sm },
	number: { color: color.faint, fontVariantNumeric: "tabular-nums", marginInlineEnd: space.sm },
	when: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	current: { backgroundColor: color.selected },
	empty: { margin: 0, color: color.muted, fontSize: font.sm, paddingBlock: space.sm },
})

const clockPath = "M8 4.5V8l2.5 1.5M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0Z"

/** The SLA clock as a pill: gray with room, orange at risk, red once breached; its sentence for screen readers. */
export const SlaBadge = <M>(h: Html.H<M>, clock: SlaClock, now: string, options: { readonly long?: boolean } = {}) => {
	const state = slaState(clock, now)
	return h.span.attrs({ role: "img", "aria-label": slaSentence(clock, now), title: slaSentence(clock, now), "data-sla": state,
		...sx(styles.sla, state === "risk" && styles.slaRisk, state === "breached" && styles.slaBreached) }).children(
		h.svg.attrs({ width: "12", height: "12", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(styles.clockIcon) })
			.children(h.path.attrs({ d: clockPath, stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", ...sx(iconStroke.w160) })),
		options.long === true ? slaSentence(clock, now) : slaText(clock, now),
	)
}

/** A status ring and its word. */
export const StatusMark = <M>(h: Html.H<M>, status: Ticket["status"]) => {
	const s = statuses.find((x) => x.value === status)!
	return h.span.attrs(sx(styles.status)).children(
		Ring(h, { _tag: "Ring", color: s.color, progress: s.progress, label: s.label, ...(status === "solved" ? { mark: "check" as const } : {}), ...(status === "new" ? { dashed: true } : {}) }),
		s.label,
	)
}

const channelPaths: Record<ChannelId, string> = {
	email: "M2.5 4h11v8h-11zm0 0L8 8.5 13.5 4",
	chat: "M3 3.5h10v7H7.5L4.5 13v-2.5H3z",
	form: "M4 2.5h8v11H4zM6 5.5h4M6 8h4M6 10.5h2",
}

/** The channel's icon, with its name unless `iconOnly`. */
export const ChannelMark = <M>(h: Html.H<M>, channel: ChannelId, options: { readonly iconOnly?: boolean; readonly prefix?: string } = {}) =>
	h.span.attrs({ ...sx(styles.channel), ...(options.iconOnly === true ? { role: "img", "aria-label": channelLabels[channel], title: channelLabels[channel] } : {}) }).children(
		h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" })
			.children(h.path.attrs({ d: channelPaths[channel], stroke: "currentColor", "stroke-width": "1.5", "stroke-linejoin": "round", "stroke-linecap": "round", ...sx(iconStroke.w150) })),
		options.iconOnly !== true && `${options.prefix ?? ""}${channelLabels[channel]}`,
	)

/** Tickets as linked rows: status, number and subject, and when each came in. */
export const TicketRows = <M>(h: Html.H<M>, tickets: ReadonlyArray<Ticket>, options: { readonly now: string; readonly empty: string; readonly current?: string; readonly label: string }) =>
	tickets.length === 0
		? h.p.attrs(sx(styles.empty)).children(options.empty)
		: h.ul.attrs({ "aria-label": options.label, ...sx(styles.list) }).children(tickets.map((t) =>
			h.li.key(t.id).children(h.a.attrs({ href: ticketHref(t.id), "aria-current": t.id === options.current ? "page" : undefined, ...sx(styles.row, t.id === options.current && styles.current) }).children(
				StatusRing(h, t.status),
				h.span.attrs(sx(styles.subject)).children(h.span.attrs(sx(styles.number)).children(`#${t.id}`), t.subject),
				h.span.attrs(sx(styles.when)).children(day(t.createdAt, options.now)),
			))))

const StatusRing = <M>(h: Html.H<M>, status: Ticket["status"]) => {
	const s = statuses.find((x) => x.value === status)!
	return Ring(h, { _tag: "Ring", color: s.color, progress: s.progress, label: s.label, ...(status === "solved" ? { mark: "check" as const } : {}), ...(status === "new" ? { dashed: true } : {}) })
}
