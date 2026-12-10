import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Avatar } from "../../../Avatar.ts"
import { formatAge } from "../../../domain/Time.ts"
import { Spoken } from "../../../Spoken.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, leading, motion, space, weight, stroke } from "../../../tokens.stylex.ts"
import { FrameIcon } from "../../../AppFrame.ts"
import type { Overview, Task } from "../domain/Work.ts"
import { homeHref, scheduledHref, taskHref } from "../routes.ts"
import { StateDot, stateWords } from "./TaskStateBadge.ts"

// The sidebar: New task, Scheduled and Permissions, then your tasks by what they need from you:
// Needs you, In progress, then Recent. Each task shows its state, its age, and a dot for news.

const fine = "@media (hover: hover) and (pointer: fine)"
const coarse = "@media (pointer: coarse)"

const styles = stylex.create({
	body: { display: "flex", flexDirection: "column", gap: space.lg, flexGrow: 1, minHeight: 0, paddingInline: space.md, paddingBlock: space.md },
	nav: { display: "flex", flexDirection: "column", gap: 1 },
	link: {
		display: "flex", alignItems: "center", gap: space.md, minWidth: 0, minHeight: density.control, paddingInline: space.md, borderWidth: 0, borderRadius: corner.control,
		color: { default: color.muted, [fine]: { default: color.muted, ":hover": color.fg } },
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		fontFamily: "inherit", fontSize: font.sm, fontWeight: weight.medium, textAlign: "start", textDecoration: "none", cursor: "pointer",
		transitionProperty: "background-color, color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	newTask: { color: color.fg },
	current: { color: color.fg, backgroundColor: { default: color.selected, [fine]: { default: color.selected, ":hover": color.selected } } },
	label: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	count: { flexShrink: 0, color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	section: { display: "flex", flexDirection: "column", gap: 1, margin: 0, padding: 0, listStyle: "none" },
	heading: { margin: 0, paddingInline: space.md, paddingBlock: space.xs, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	task: { fontWeight: weight.regular },
	age: { flexShrink: 0, color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	unread: { flexShrink: 0, width: 7, height: 7, borderRadius: corner.pill, backgroundColor: color.info },
	unreadText: { fontWeight: weight.semibold, color: color.fg },
	scroll: { display: "flex", flexDirection: "column", gap: space.lg, flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", marginInline: `calc(-1 * ${space.md})`, paddingInline: space.md },
	empty: { margin: 0, paddingInline: space.md, color: color.faint, fontSize: font.sm, lineHeight: leading.body },
	footer: { display: "flex", alignItems: "center", gap: space.md, paddingInline: space.md, paddingBlock: space.sm, color: color.muted, fontSize: font.sm },
	who: { display: "grid", minWidth: 0, lineHeight: leading.label },
	whoName: { color: color.fg, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	whoMeta: { color: color.faint, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
})


export interface SidebarOptions<M> {
	readonly overview: Overview | undefined
	readonly now: string
	readonly current: { readonly page: "home" | "task" | "scheduled" | "other"; readonly task?: string | undefined }
	readonly account: { readonly name: string; readonly meta: string }
	readonly onPermissions: M
}

export const Sidebar = <M>(h: Html.H<M>, options: SidebarOptions<M>) => {
	const { overview, now, current } = options
	const tasks = overview?.tasks ?? []
	const groups: ReadonlyArray<{ readonly id: string; readonly label: string; readonly tasks: ReadonlyArray<Task> }> = [
		{ id: "waiting", label: "Needs you", tasks: tasks.filter((t) => t.state === "waiting") },
		{ id: "working", label: "In progress", tasks: tasks.filter((t) => t.state === "working" || t.state === "planning") },
		{ id: "recent", label: "Recent", tasks: tasks.filter((t) => t.state === "done" || t.state === "stopped") },
	]
	const active = (overview?.scheduled ?? []).filter((s) => !s.paused).length
	return h.div.attrs(sx(styles.body)).children(
		h.nav.attrs({ "aria-label": "Work", ...sx(styles.nav) }).children(
			h.a.attrs({ href: homeHref(), "aria-current": current.page === "home" ? "page" : undefined, ...sx(styles.link, styles.newTask, current.page === "home" && styles.current) })
				.children(FrameIcon(h, "plus", 16), h.span.attrs(sx(styles.label)).children("New task")),
			h.a.attrs({ href: scheduledHref(), "aria-current": current.page === "scheduled" ? "page" : undefined, ...sx(styles.link, current.page === "scheduled" && styles.current) }).children(
				FrameIcon(h, "clock", 16), h.span.attrs(sx(styles.label)).children("Scheduled"),
				active > 0 && h.span.attrs({ "aria-label": `${active} active`, ...sx(styles.count) }).children(String(active)),
			),
			h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", options.onPermissions).children(
				FrameIcon(h, "key", 16), h.span.attrs(sx(styles.label)).children("Permissions"),
			),
		),
		h.div.attrs(sx(styles.scroll)).children(
			overview !== undefined && tasks.length === 0 && h.p.attrs(sx(styles.empty)).children("Tasks you start show here."),
			groups.filter((g) => g.tasks.length > 0).map((group) => h.section.key(group.id).attrs({ "aria-labelledby": `work-group-${group.id}` }).children(
				h.h2.attrs({ id: `work-group-${group.id}`, ...sx(styles.heading) }).children(group.label),
				h.ul.attrs(sx(styles.section)).children(group.tasks.map((task) => {
					const on = current.task === task.id
					return h.li.key(task.id).children(h.a.attrs({
						href: taskHref(task.id), "aria-current": on ? "page" : undefined,
						...sx(styles.link, styles.task, on && styles.current),
					}).children(...Spoken(h, `${task.title}, ${stateWords[task.state]}${task.unread ? ", new" : ""}`,
						StateDot(h, task.state),
						h.span.attrs(sx(styles.label, task.unread && styles.unreadText)).children(task.title),
						task.unread ? h.span.attrs({ "aria-hidden": "true", ...sx(styles.unread) }) : h.span.attrs({ "aria-hidden": "true", ...sx(styles.age) }).children(formatAge(task.at, now)),
					)))
				})),
			)),
		),
		h.div.attrs(sx(styles.footer)).children(
			Avatar(h, { id: options.account.name, name: options.account.name, size: "sm", decorative: true }),
			h.span.attrs(sx(styles.who)).children(
				h.span.attrs(sx(styles.whoName)).children(options.account.name),
				h.span.attrs(sx(styles.whoMeta)).children(options.account.meta),
			),
		),
	)
}
