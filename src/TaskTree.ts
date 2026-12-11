import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx, visuallyHidden } from "./Sx.ts"
import { touchArea } from "./touch.stylex.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { type Persona, PersonaAvatar, type PersonaState } from "./Persona.ts"
import { labels, localeSource } from "./Locale.ts"
import { taskTreeLabels } from "./locale/en/taskTree.ts"

const { t } = labels(taskTreeLabels)

// Task Tree: assistants and the tasks each one owns, as a sidebar. An assistant row (face, name,
// a star, how long since it last worked) with its tasks hanging under it on a connector line, each
// with its own age, a clock when a routine starts it, and a dot when it has news. Sections split
// the tree: "Starred" first, then everyone else.
//
// Rows are links, so the tree is plain navigation: Tab moves through it, and the open task is the
// current page. The star is a toggle beside its row's link; it shows on hover or focus until it's on.
//
//   TaskTree(h, { label: "Assistants", sections: [
//     { id: "starred", label: "Starred", assistants: starred },
//     { id: "all", label: "Your assistants", assistants: rest },
//   ] })

export interface TreeTask {
	readonly id: string
	readonly title: string
	readonly href: string
	/** already formatted: "now", "20m", "1d" (see `formatAge`) */
	readonly age?: string | undefined
	/** a routine starts it, on a schedule */
	readonly routine?: boolean | undefined
	readonly unread?: boolean | undefined
	/** the open task */
	readonly current?: boolean | undefined
}

export interface TreeAssistant<M> {
	readonly id: string
	readonly name: string
	readonly persona: Persona
	readonly state?: PersonaState | undefined
	/** the assistant's own page: on a phone, its list of tasks */
	readonly href: string
	readonly age?: string | undefined
	readonly starred?: boolean | undefined
	/** the star's press: the message that stars or unstars it; no button without it */
	readonly onStar?: M | undefined
	readonly current?: boolean | undefined
	readonly tasks: ReadonlyArray<TreeTask>
}

export interface TreeSection<M> {
	readonly id: string
	/** the section's heading; none for a single, unlabelled tree */
	readonly label?: string | undefined
	readonly assistants: ReadonlyArray<TreeAssistant<M>>
}

const fine = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	tree: { display: "flex", flexDirection: "column", gap: space.lg, minWidth: 0 },
	section: { display: "flex", flexDirection: "column", gap: 1, minWidth: 0 },
	sectionLabel: { margin: 0, paddingInline: space.md, paddingBlock: space.xs, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	list: { display: "flex", flexDirection: "column", gap: 1, margin: 0, padding: 0, listStyle: "none" },
	assistant: { position: "relative", display: "flex", flexDirection: "column" },
	line: { position: "relative", display: "flex", alignItems: "center", borderRadius: corner.control,
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } } },
	lineCurrent: { backgroundColor: { default: color.selected, [fine]: { default: color.selected, ":hover": color.selected } } },
	link: {
		display: "flex", alignItems: "center", gap: space.md, flexGrow: 1, minWidth: 0,
		minHeight: { default: `calc(${density.control} - 2px)`, "@media (pointer: coarse)": density.control },
		paddingInlineStart: space.md, paddingInlineEnd: space.sm, borderRadius: corner.control,
		color: color.fg, textDecoration: "none", fontSize: font.sm,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	assistantName: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: weight.medium },
	meta: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0, color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	// the star sits in the row's end padding, before the age; off stars wait for hover or focus
	star: {
		display: "grid", placeItems: "center", flexShrink: 0, width: 24, height: 24, padding: 0, marginInlineEnd: space.xs,
		borderWidth: 0, borderRadius: corner.tag, backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, cursor: "pointer",
		opacity: { default: 0, ":focus-visible": 1, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, "@media (hover: none)": 0 },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		// a finger gets 44px around it
		position: { default: null, "@media (pointer: coarse)": "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		transitionProperty: "opacity", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
	},
	ageEnd: { paddingInlineEnd: space.sm },
	starOn: { opacity: 1, color: { default: color.caution, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.caution } } },
	tasks: { display: "flex", flexDirection: "column", gap: 1, margin: 0, paddingInlineStart: 0, listStyle: "none" },
	task: { position: "relative" },
	// the connector: a hairline down from the assistant's face that turns toward each task
	taskLink: {
		paddingInlineStart: 30,
		color: color.muted,
		"::before": {
			content: '""', position: "absolute", insetInlineStart: 18, top: -2, height: "calc(50% + 2px)", width: 7,
			borderInlineStartWidth: stroke.hairline, borderBottomWidth: stroke.hairline, borderInlineStartStyle: "solid", borderBottomStyle: "solid",
			borderColor: color.lineStrong, borderEndStartRadius: `calc(${corner.tag} - 1px)`,
		},
	},
	taskCurrent: { color: color.fg },
	taskTitle: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	unreadTitle: { color: color.fg, fontWeight: weight.medium },
	dot: { width: 7, height: 7, borderRadius: corner.pill, backgroundColor: color.info },
})

const Icon = <M>(h: Html.H<M>, d: string, filled = false) =>
	h.svg.attrs({ width: "12", height: "12", viewBox: "0 0 24 24", fill: filled ? "currentColor" : "none", stroke: "currentColor", "stroke-width": "2",
		"stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }).children(h.path.attr("d", d))

const star = "m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"
const clock = "M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-12v4l2.5 1.5M5 3 2 6m17-3 3 3"

const TaskRow = <M>(h: Html.H<M>, task: TreeTask) => {
	const unread = task.unread === true
	return h.li.key(task.id).attrs(sx(styles.task)).children(
		h.div.attrs(sx(styles.line, task.current && styles.lineCurrent)).children(
			h.a.attrs({ href: task.href, "aria-current": task.current === true ? "page" : undefined,
				...sx(styles.link, styles.taskLink, task.current && styles.taskCurrent) }).children(
				h.span.attrs({ dir: "auto", ...sx(styles.taskTitle, unread && styles.unreadTitle) }).children(task.title),
				h.span.attrs(sx(styles.meta)).children(
					task.routine === true && h.span.attrs({ title: t(h, "taskTree.runsOnARoutine"), ...sx(styles.meta) }).children(Icon(h, clock), h.span.attrs(sx(visuallyHidden)).children(t(h, "taskTree.routine"))),
					unread ? h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }) : task.age,
					unread && h.span.attrs(sx(visuallyHidden)).children(t(h, "taskTree.unreadAge", { age: (task.age ?? "") })),
				),
			),
		),
	)
}

const AssistantRow = <M>(h: Html.H<M>, assistant: TreeAssistant<M>) => {
	const starred = assistant.starred === true
	return h.li.key(assistant.id).attrs(sx(styles.assistant)).children(
		h.div.attrs(sx(styles.line, assistant.current && styles.lineCurrent, stylex.defaultMarker())).children(
			h.a.attrs({ href: assistant.href, "aria-current": assistant.current === true ? "page" : undefined, ...sx(styles.link) }).children(
				PersonaAvatar(h, { persona: assistant.persona, size: "sm", state: assistant.state ?? "done" }),
				h.span.attrs(sx(styles.assistantName)).children(assistant.name),
				assistant.onStar === undefined && starred && h.span.attrs(sx(styles.meta, styles.starOn)).children(Icon(h, star, true)),
				assistant.onStar === undefined && assistant.age !== undefined && h.span.attrs(sx(styles.meta)).children(assistant.age),
			),
			assistant.onStar !== undefined && h.button.attrs({
				type: "button",
				"aria-pressed": `${starred}`,
				"aria-label": t(h, "taskTree.starName", { name: assistant.name }),
				title: starred ? t(h, "taskTree.unstar") : t(h, "taskTree.star"),
				...sx(styles.star, starred && styles.starOn),
			}).on("click", assistant.onStar).children(Icon(h, star, starred)),
			assistant.onStar !== undefined && assistant.age !== undefined && h.span.attrs(sx(styles.meta, styles.ageEnd)).children(assistant.age),
		),
		assistant.tasks.length > 0 &&
			h.ul.attrs({ "aria-label": t(h, "taskTree.nameTasks", { name: assistant.name }), ...sx(styles.tasks) }).children(assistant.tasks.map((task) => TaskRow(h, task))),
	)
}

/** Assistants with their tasks under them, in sections. */
export const TaskTree = <M>(h: Html.H<M>, options: { readonly label: string; readonly sections: ReadonlyArray<TreeSection<M>> }) => {
	// headings get ids from the tree's name, so two trees on a page don't share them
	const scope = `tree-${options.label.toLowerCase().replace(/[^a-z0-9]+/gu, "-")}`
	return h.nav.attrs({ "aria-label": options.label, ...sx(styles.tree) }).children(
		options.sections.filter((section) => section.assistants.length > 0).map((section) =>
			h.section.key(section.id).attrs({ "aria-labelledby": section.label === undefined ? undefined : `${scope}-${section.id}`, ...sx(styles.section) }).children(
				section.label !== undefined && h.h2.attrs({ id: `${scope}-${section.id}`, ...sx(styles.sectionLabel) }).children(section.label),
				h.ul.attrs(sx(styles.list)).children(section.assistants.map((assistant) => AssistantRow(h, assistant))),
			)
		),
	)
}
