import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Avatar } from "../../../Avatar.ts"
import { Badge } from "../../../Badge.ts"
import { Checkbox } from "../../../Checkbox.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { type Deal, isOpen, type Person, stageLabel, type Task } from "../domain/Crm.ts"
import { dealHref, personHref } from "../routes.ts"
import { day, due, money } from "./format.ts"
import { formatNumber } from "../../../domain/Format.ts"

// The records a page links to: a company's deals, a deal's contacts, someone's tasks. Each row is a
// link to its own page, so a click, a middle click and "copy link" all work.

const styles = stylex.create({
	section: { display: "grid", gap: space.sm, minWidth: 0 },
	head: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	headCount: { color: color.faint, fontSize: font.xs, fontWeight: weight.regular, fontVariantNumeric: "tabular-nums", marginInlineStart: space.sm },
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card,
		overflow: "hidden", backgroundColor: color.panel },
	row: { borderTopWidth: { default: 1, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line },
	link: { display: "flex", alignItems: "center", gap: space.md, minHeight: `calc(${density.control} + 12px)`, paddingInline: space.md, paddingBlock: space.sm, minWidth: 0,
		color: color.fg, textDecoration: "none", backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2 },
	main: { display: "grid", flexGrow: 1, minWidth: 0, lineHeight: 1.35 },
	title: { fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	meta: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	amount: { flexShrink: 0, fontSize: font.sm, fontVariantNumeric: "tabular-nums", color: color.fg },
	muted: { color: color.faint },
	empty: { margin: 0, padding: space.lg, color: color.muted, fontSize: font.sm, borderWidth: stroke.hairline, borderStyle: "dashed", borderColor: color.line, borderRadius: corner.card },
	task: { display: "flex", alignItems: "center", gap: space.md, minHeight: 44, paddingInline: space.md, paddingBlock: space.xs, minWidth: 0 },
	taskTitle: { flexGrow: 1, minWidth: 0, fontSize: font.sm, overflowWrap: "anywhere" },
	done: { color: color.faint, textDecorationLine: "line-through" },
	dueLate: { color: color.danger },
	dueToday: { color: color.warning },
	due: { flexShrink: 0, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
})

const stageTone = (deal: Deal) => (deal.stage === "won" ? "success" : deal.stage === "lost" ? "danger" : "neutral") as "success" | "danger" | "neutral"

export const Section = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, options: { readonly title: string; readonly count?: number; readonly id: string; readonly children: C }) =>
	h.section.attrs({ "aria-labelledby": options.id, ...sx(styles.section) }).children(
		h.div.attrs(sx(styles.head)).children(
			h.h2.attrs({ id: options.id, ...sx(styles.heading) }).children(options.title,
				options.count !== undefined && h.span.attrs(sx(styles.headCount)).children(formatNumber(options.count))),
		),
		options.children,
	)

/** Deals as rows: name, stage, close date and amount. */
export const DealRows = <M>(h: Html.H<M>, deals: ReadonlyArray<Deal>, options: { readonly today: string; readonly company?: (id: string) => string | undefined; readonly empty: string }) =>
	deals.length === 0
		? h.p.attrs(sx(styles.empty)).children(options.empty)
		: h.ul.attrs(sx(styles.list)).children(deals.map((deal) => h.li.key(deal.id).attrs(sx(styles.row)).children(
			h.a.attrs({ href: dealHref(deal.id), ...sx(styles.link) }).children(
				h.span.attrs(sx(styles.main)).children(
					h.span.attrs(sx(styles.title)).children(deal.name),
					h.span.attrs(sx(styles.meta)).children([
						options.company?.(deal.company),
						isOpen(deal.stage) ? `Closes ${day(deal.closeDate, options.today)}` : `${stageLabel(deal.stage)} ${day(deal.closeDate, options.today)}`,
					].filter((part) => part !== undefined).join(" · ")),
				),
				Badge(h, { tone: stageTone(deal), size: "sm" }).children(stageLabel(deal.stage)),
				h.span.attrs(sx(styles.amount, deal.amount === null && styles.muted)).children(deal.amount === null ? "—" : money(deal.amount)),
			),
		)))

/** People as rows: avatar, name and title. */
export const PeopleRows = <M>(h: Html.H<M>, people: ReadonlyArray<Person>, options: { readonly empty: string; readonly company?: (id: string) => string | undefined }) =>
	people.length === 0
		? h.p.attrs(sx(styles.empty)).children(options.empty)
		: h.ul.attrs(sx(styles.list)).children(people.map((person) => h.li.key(person.id).attrs(sx(styles.row)).children(
			h.a.attrs({ href: personHref(person.id), ...sx(styles.link) }).children(
				Avatar(h, { id: person.id, name: person.name, size: "md", decorative: true }),
				h.span.attrs(sx(styles.main)).children(
					h.span.attrs(sx(styles.title)).children(person.name),
					h.span.attrs(sx(styles.meta)).children([person.title, person.company === null ? undefined : options.company?.(person.company)]
						.filter((part) => part !== undefined && part !== "").join(" · ") || person.email),
				),
			),
		)))

/** Tasks with a checkbox each; `toggle` asks to mark one done or not. */
export const TaskRows = <M>(h: Html.H<M>, tasks: ReadonlyArray<Task>, options: { readonly today: string; readonly empty: string; readonly toggle: (id: string, done: boolean) => M }) =>
	tasks.length === 0
		? h.p.attrs(sx(styles.empty)).children(options.empty)
		: h.ul.attrs(sx(styles.list)).children(tasks.map((task) => h.li.key(task.id).attrs(sx(styles.row, styles.task)).children(
			Checkbox(h, { key: task.id, checked: task.done, ariaLabel: task.done ? `Mark “${task.title}” not done` : `Mark “${task.title}” done`, onToggle: (done) => options.toggle(task.id, done) }),
			h.span.attrs(sx(styles.taskTitle, task.done && styles.done)).children(task.title),
			h.span.attrs(sx(styles.due, !task.done && task.due < options.today && styles.dueLate, !task.done && task.due === options.today && styles.dueToday))
				.children(due(task.due, options.today)),
		)))
