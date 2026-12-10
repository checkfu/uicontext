import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Avatar } from "../../../Avatar.ts"
import { DatePicker } from "../../../DatePicker.ts"
import type { Value } from "../../../domain/Record.ts"
import type { Glyph } from "../../../Glyph.ts"
import { Activity } from "../../../Activity.ts"
import { Combobox } from "../../../Picker.ts"
import { FactGrid } from "../../../FactGrid.ts"
import { sx } from "../../../Sx.ts"
import { TagInput } from "../../../TagInput.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { timeZone } from "../../shared/clock.ts"
import { groups, me, planLabels, priorities, statuses, team, type Ticket, type TicketDetail } from "../domain/Helpdesk.ts"
import { customerHref, orgHref } from "../routes.ts"
import { count, money, monthYear, theirTime } from "./format.ts"
import { TicketRows } from "./Tickets.ts"
import { localeOf } from "../../../Locale.ts"

// A ticket's side: its fields, who asked (their org, plan, what they've paid, their local time),
// their other tickets, and what changed. Drawn beside the conversation on a wide screen, and in a
// sheet on a phone, from the same function.

const styles = stylex.create({
	side: { display: "grid", gap: space.lg, alignContent: "start", minWidth: 0 },
	card: { display: "grid", gap: space.sm, minWidth: 0, padding: space.lg, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	heading: { margin: 0, fontSize: font.xs, fontWeight: weight.semibold, color: color.muted, letterSpacing: "0.02em" },
	field: { display: "grid", gridTemplateColumns: "6rem minmax(0, 1fr)", alignItems: "center", columnGap: space.sm, minHeight: `calc(${density.control} + 4px)` },
	fieldStack: { display: "grid", gap: space.xs },
	label: { color: color.muted, fontSize: font.sm },
	refusal: { gridColumnStart: "2", margin: 0, color: color.danger, fontSize: font.xs },
	take: {
		justifySelf: "start", marginInlineStart: "6.5rem", paddingInline: 0, borderWidth: 0, backgroundColor: "transparent", cursor: "pointer",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, fontFamily: "inherit", fontSize: font.xs, textDecoration: "underline", textUnderlineOffset: 2,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, borderRadius: corner.tag,
	},
	who: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	whoText: { display: "grid", minWidth: 0, lineHeight: 1.35 },
	name: { color: color.fg, fontWeight: weight.semibold, textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, borderRadius: corner.tag },
	sub: { color: color.muted, fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	email: { color: color.muted, fontSize: font.sm, overflowWrap: "anywhere" },
	orgLink: { color: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, textUnderlineOffset: 2 },
	more: { fontSize: font.sm, color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, textDecoration: "none", paddingInline: space.sm,
		transitionProperty: "color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease },
	notes: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5, maxWidth: "65ch" },
})

const ring = (status: (typeof statuses)[number]): Glyph => ({
	_tag: "Ring", color: status.color, progress: status.progress, label: status.label,
	...(status.value === "solved" ? { mark: "check" as const } : {}), ...(status.value === "new" ? { dashed: true } : {}),
})
const nobody: Glyph = { _tag: "Ring", color: "#a1a1aa", progress: 0, dashed: true, label: "Unassigned" }

export interface SideOptions<M> {
	readonly detail: TicketDetail
	/** the fields as shown: the stored value, or the one just asked for */
	readonly values: Pick<Ticket, "status" | "priority" | "assignee" | "group" | "tags" | "due">
	/** why the last change to a field was refused, by its key */
	readonly refusals: Readonly<Record<string, string>>
	readonly tags: ReadonlyArray<string>
	readonly now: string
	readonly today: string
	readonly readOnly: string | null
	readonly pick: (key: string, value: Value) => M
}

export const TicketSide = <M>(h: Html.H<M>, options: SideOptions<M>) => {
	const { detail, values, refusals, now, today } = options
	const { requester, org, history, events } = detail
	const locked = options.readOnly !== null
	const field = (key: string, label: string, control: unknown) =>
		h.div.key(key).attrs(sx(styles.fieldStack)).children(
			h.div.attrs(sx(styles.field)).children(h.span.attrs({ id: `ticket-field-${key}`, ...sx(styles.label) }).children(label), control as never),
			refusals[key] !== undefined && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusals[key]),
		)
	return h.div.attrs(sx(styles.side)).children(
		h.section.attrs({ "aria-labelledby": "ticket-fields", ...sx(styles.card) }).children(
			h.h2.attrs({ id: "ticket-fields", ...sx(styles.heading) }).children("Ticket"),
			field("status", "Status", Combobox(h, {
				key: "status",
				props: { name: "Status", agentId: "helpdesk-ticket-status", selected: values.status, disabled: locked, empty: { value: "", label: "No status", glyph: ring(statuses[0]!) },
					options: statuses.filter((s) => s.value !== "new" || values.status === "new").map((s) => ({ value: s.value, label: s.label, glyph: ring(s) })) },
				onEmit: { RequestedChange: ({ value }) => options.pick("status", value) },
			})),
			field("priority", "Priority", Combobox(h, {
				key: "priority",
				props: { name: "Priority", agentId: "helpdesk-ticket-priority", selected: values.priority, disabled: locked, empty: { value: "", label: "No priority", glyph: { _tag: "Bars", level: 0, label: "No priority" } },
					options: priorities.map((p) => ({ value: p.value, label: p.label, glyph: { _tag: "Bars", level: p.level, alert: p.value === "urgent", label: p.label } })) },
				onEmit: { RequestedChange: ({ value }) => options.pick("priority", value) },
			})),
			field("assignee", "Assignee", Combobox(h, {
				key: "assignee",
				props: { name: "Assignee", agentId: "helpdesk-ticket-assignee", selected: values.assignee, disabled: locked, empty: { value: "", label: "Unassigned", glyph: nobody },
					options: team.map((t) => ({ value: t.id, label: t.id === me.id ? `${t.name} (you)` : t.name, glyph: { _tag: "Person", id: t.id, name: t.name, agent: false } })) },
				onEmit: { RequestedChange: ({ value }) => options.pick("assignee", value) },
			})),
			values.assignee !== me.id && !locked && h.button.attrs({ type: "button", ...sx(styles.take) }).on("click", options.pick("assignee", me.id)).children("Assign to me"),
			field("group", "Group", Combobox(h, {
				key: "group",
				props: { name: "Group", agentId: "helpdesk-ticket-group", selected: values.group, disabled: locked, empty: { value: "", label: "No group", glyph: { _tag: "Swatch", color: "#d4d4d8" } },
					options: groups.map((g, i) => ({ value: g.id, label: g.name, glyph: { _tag: "Swatch", color: ["#6366f1", "#14b8a6", "#f97316"][i % 3]! } })) },
				onEmit: { RequestedChange: ({ value }) => options.pick("group", value) },
			})),
			h.div.attrs(sx(styles.fieldStack)).children(TagInput(h, {
				key: "tags",
				props: { label: "Tags", tags: values.tags, suggestions: options.tags, placeholder: "Add a tag", disabled: locked },
				onEmit: { RequestedChange: ({ tags }) => options.pick("tags", tags) },
			}), refusals["tags"] !== undefined && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusals["tags"])),
			h.div.attrs(sx(styles.fieldStack)).children(DatePicker(h, {
				key: "due",
				props: { label: "Due", value: values.due, today, locale: localeOf(h, undefined) ?? "en-US", description: "The date you promised the customer", disabled: locked },
				onEmit: { RequestedChange: ({ value }) => options.pick("due", value) },
			}), refusals["due"] !== undefined && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusals["due"])),
		),
		h.section.attrs({ "aria-labelledby": "ticket-requester", ...sx(styles.card) }).children(
			h.h2.attrs({ id: "ticket-requester", ...sx(styles.heading) }).children("Requester"),
			h.div.attrs(sx(styles.who)).children(
				Avatar(h, { id: requester.id, name: requester.name, size: "md", decorative: true }),
				h.div.attrs(sx(styles.whoText)).children(
					h.a.attrs({ href: customerHref(requester.id), ...sx(styles.name) }).children(requester.name),
					h.span.attrs(sx(styles.sub)).children(org === null ? requester.title : `${requester.title} · `, org !== null && h.a.attrs({ href: orgHref(org.id), ...sx(styles.orgLink) }).children(org.name)),
				),
			),
			h.span.attrs(sx(styles.email)).children(requester.email),
			FactGrid(h, {
				label: `About ${requester.name}`,
				variant: "plain",
				columns: 2,
				minWidth: 96,
				facts: [
					{ label: "Local time", value: `${theirTime(now, requester.timeZone)}${requester.timeZone === timeZone ? "" : ` · ${requester.city}`}` },
					...(org === null ? [] : [
						{ label: "Plan", value: `${planLabels[org.plan]} · ${count(org.seats, "seat")}` },
						{ label: "Lifetime value", value: money(org.lifetimeValue) },
						{ label: "Customer since", value: monthYear(org.since) },
					]),
				],
			}),
			org !== null && org.notes !== "" && h.p.attrs(sx(styles.notes)).children(org.notes),
		),
		h.section.attrs({ "aria-labelledby": "ticket-history", ...sx(styles.card) }).children(
			h.h2.attrs({ id: "ticket-history", ...sx(styles.heading) }).children(history.length === 0 ? "Other tickets" : `Other tickets · ${history.length}`),
			TicketRows(h, history.slice(0, 5), { now, empty: "This is their first ticket.", label: `${requester.name}’s other tickets` }),
			history.length > 5 && h.a.attrs({ href: customerHref(requester.id), ...sx(styles.more) }).children(`See all ${history.length}`),
		),
		h.section.attrs({ "aria-labelledby": "ticket-activity", ...sx(styles.card) }).children(
			h.h2.attrs({ id: "ticket-activity", ...sx(styles.heading) }).children("History"),
			Activity(h, { key: "activity", props: { label: "Ticket history", agentId: `helpdesk-ticket-history:${detail.ticket.id}`, entries: events, now, presentation: "compact", order: "oldest-first", shown: 6, locale: localeOf(h, undefined) ?? "en-US", timeZone } }),
		),
	)
}


