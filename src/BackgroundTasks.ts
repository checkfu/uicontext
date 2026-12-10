import { View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { buttonStyle, ButtonLabel } from "./Button.ts"
import { formatElapsed } from "./domain/Time.ts"
import { RunClockLogic, runElapsed } from "./RunClock.core.ts"
import { Terminal } from "./Shell.ts"
import { EmptyState } from "./EmptyState.ts"
import { liveRegion, sx } from "./Sx.ts"
import { Spinner, ToolCallGroup } from "./ToolCallGroup.ts"
import { color, corner, density, family, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { labels } from "./Locale.ts"
import { backgroundTasksLabels } from "./locale/en/backgroundTasks.ts"
import {
	type BackgroundTask,
	BackgroundTasksLogic,
	BackgroundTasksMessage,
	barCount,
	exitCodeOf,
	kindWord,
	runningFirst,
	shownTask,
	showsStop,
	stateLine,
	stopping,
	stopRefusal,
	taskElapsed,
} from "./BackgroundTasks.core.ts"

export {
	BackgroundTask,
	BackgroundTasksEvents,
	BackgroundTasksLogic,
	BackgroundTasksMessage,
	type BackgroundTasksProps,
	BackgroundTasksProps as BackgroundTasksPropsSchema,
} from "./BackgroundTasks.core.ts"

const { t } = labels(backgroundTasksLabels)

// The commands and subagents an agent's turn left running. As a bar above the composer it's one
// line, "Background tasks · 2 running", that opens to a row per task with its clock, Open and Stop
// turn. As a pane it lists every task and shows the picked one's output as it arrives, a subagent's
// calls above it. Stop stops the turn: nothing stops one task alone.
//
//   BackgroundTasks(h, { key: w.id, props: { id: w.id, tasks, now, can: ["stop"] },
//     onEmit: { RequestedOpen: ({ task }) => ..., RequestedStop: () => ... } })

const coarse = "@media (pointer: coarse)"
const fine = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	bar: {
		flexShrink: 0, minWidth: 0, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid",
		borderColor: color.line, backgroundColor: color.panel, overflow: "clip",
	},
	summary: {
		display: "flex", alignItems: "center", gap: space.sm, inlineSize: "100%", minBlockSize: { default: `calc(${density.row} - 4px)`, [coarse]: 44 },
		paddingInline: space.md, borderWidth: 0, margin: 0, cursor: "pointer", fontFamily: "inherit", fontSize: font.sm, color: color.fg, textAlign: "start",
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transitionProperty: "background-color", transitionDuration: motion.fast,
	},
	title: { fontWeight: weight.semibold },
	count: { color: color.muted, fontVariantNumeric: "tabular-nums" },
	spacer: { flexGrow: 1 },
	now: { flexGrow: 1, flexBasis: 0, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.muted },
	chevron: { display: "grid", color: color.faint, transitionProperty: "transform", transitionDuration: motion.base, transitionTimingFunction: motion.easeOut },
	chevronOpen: { transform: "rotate(180deg)" },
	list: {
		display: "flex", flexDirection: "column", gap: space.xs, margin: 0, padding: 0, listStyle: "none",
		maxBlockSize: "12rem", overflowY: "auto", overscrollBehavior: "contain",
	},
	barList: { paddingInline: space.sm, paddingBlockEnd: space.sm },
	row: {
		display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, minBlockSize: { default: `calc(${density.row} - 4px)`, [coarse]: 44 },
		paddingInline: space.sm, borderRadius: corner.control, fontSize: font.sm,
	},
	rowButton: {
		inlineSize: "100%", borderWidth: 0, margin: 0, cursor: "pointer", fontFamily: "inherit", color: color.fg, textAlign: "start",
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	rowOn: { backgroundColor: { default: color.selected, [fine]: { default: color.selected, ":hover": color.selected } } },
	kind: {
		// a phone keeps the row for the name: a command's mono type already says what it is
		display: { default: "inline", "@media (max-width: 480px)": "none" },
		flexShrink: 0, paddingInline: space.xs, borderRadius: corner.pill, fontSize: font.xs, fontWeight: weight.medium,
		color: color.muted, backgroundColor: color.raised,
	},
	name: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	mono: { fontFamily: family.mono, fontSize: font.xs },
	time: { flexShrink: 0, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	dot: { flexShrink: 0, inlineSize: 8, blockSize: 8, borderRadius: corner.pill, backgroundColor: color.faint },
	running: { color: color.info, display: "grid" },
	finished: { backgroundColor: color.success },
	failed: { backgroundColor: color.danger },
	pane: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0, minHeight: 0 },
	head: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	headTitle: { margin: 0, flexGrow: 1, minWidth: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg, overflowWrap: "anywhere" },
	meta: { margin: 0, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	refusal: { margin: 0, paddingInline: space.md, paddingBlockEnd: space.sm, fontSize: font.xs, color: color.danger },
	paneRefusal: { margin: 0, fontSize: font.xs, color: color.danger },
	fold: { minWidth: 0, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	foldSummary: { listStyle: "none", "::-webkit-details-marker": { display: "none" } },
	foldBody: { display: "flex", flexDirection: "column", alignItems: "stretch", gap: space.xs, paddingInline: space.sm, paddingBlockEnd: space.sm },
	foldOpen: { alignSelf: "flex-start" },
	// points right while folded, down once opened
	foldChevron: { transform: { default: "rotate(90deg)", ":is([open] > summary *)": "rotate(180deg)" } },
	// in a transcript the word says this isn't the agent's own call, even on a phone
	kindShown: { display: "inline" },
	enter: {
		animationName: stylex.keyframes({ from: { opacity: 0, transform: "translateY(-2px)" }, to: { opacity: 1, transform: "none" } }),
		animationDuration: motion.fast, animationTimingFunction: motion.easeOut,
	},
})

/** A running task's clock, counting up each second between the host's own ticks. */
const TaskClock = /* @__PURE__ */ Html.component(RunClockLogic).make({
	view: (h, model) => h.span.children(formatElapsed(runElapsed(model, h.props))),
})

const Mark = <M>(h: Html.H<M>, task: BackgroundTask) =>
	task.state === "running"
		? h.span.attrs(sx(styles.running)).children(Spinner(h, t(h, "backgroundTasks.stateRunning")))
		: h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, task.state === "finished" && styles.finished, task.state === "failed" && styles.failed) })

const Chevron = <M>(h: Html.H<M>, open: boolean) =>
	h.span.attrs({ "aria-hidden": "true", ...sx(styles.chevron, open && styles.chevronOpen) }).children(
		h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" })
			.children(h.path.attr("d", "m6 15 6-6 6 6")),
	)

/**
 * One subagent in its turn's transcript, folded to a line: what it was asked, how it went. Opened, its own
 * calls, and Open to follow it in the tasks pane. Its calls are its own, so they stay out of the turn's list.
 *
 *   SubagentFold(h, { id: `${w.id}:${turn.id}`, task, now, onOpen: (task) => Msg.OpenedTask({ task }) })
 */
export const SubagentFold = <M>(h: Html.H<M>, o: { readonly id: string; readonly task: BackgroundTask; readonly now: string; readonly onOpen?: ((task: string) => M) | undefined }) => {
	const task = o.task
	const calls = task.calls ?? []
	return h.details.key(`subagent:${task.id}`).attrs({ "data-subagent": task.id, ...sx(styles.fold) }).children(
		h.summary.attrs(sx(styles.row, styles.rowButton, styles.foldSummary)).children(
			Mark(h, task),
			h.span.attrs(sx(styles.kind, styles.kindShown)).children(kindWord(h, task)),
			h.span.attrs({ title: task.title, ...sx(styles.name) }).children(task.title),
			h.span.attrs(sx(styles.time)).children(stateLine(h, task, o.now)),
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.chevron, styles.foldChevron) }).children(
				h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" })
					.children(h.path.attr("d", "m6 15 6-6 6 6")),
			),
		),
		h.div.attrs(sx(styles.foldBody)).children(
			calls.length > 0 && ToolCallGroup(h, { key: `calls:${task.id}`, props: { id: `${o.id}:${task.id}`, calls } }),
			// what it found, under how it looked
			task.output !== "" && h.p.attrs(sx(styles.meta)).children(task.output),
			o.onOpen !== undefined && h.button.attrs({ type: "button", "aria-label": t(h, "backgroundTasks.openTask", { title: task.title }), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", style: styles.foldOpen })) })
				.on("click", o.onOpen(task.id))
				.children(t(h, "backgroundTasks.open")),
		),
	)
}

export const BackgroundTasks = /* @__PURE__ */ Html.component(BackgroundTasksLogic).make({
	view: (h, model) => {
		const props = h.props
		const label = props.label ?? t(h, "backgroundTasks.title")
		const tasks = runningFirst(props.tasks)
		const halting = stopping(props)
		const refusal = stopRefusal(props)
		const time = (task: BackgroundTask) => {
			const ms = taskElapsed(task, props.now)
			return task.state === "running" && ms !== null
				? h.span.attrs(sx(styles.time)).children(TaskClock(h, { key: `clock:${task.id}`, props: { elapsed: ms } }))
				: h.span.attrs(sx(styles.time)).children(stateLine(h, task, props.now))
		}
		const stopButton = (task: BackgroundTask) =>
			h.button.attrs({
				type: "button",
				title: t(h, "backgroundTasks.stopHint"),
				"aria-disabled": halting ? "true" : undefined,
				...sx(...buttonStyle({ size: "sm", emphasis: "outline" })),
			})
				.on("click", BackgroundTasksMessage.ClickedStop())
				.children(ButtonLabel(h, halting, t(h, "backgroundTasks.stop"), t(h, "backgroundTasks.stopping")))
				.key(`stop:${task.id}`)
		const name = (task: BackgroundTask) =>
			h.span.attrs({ title: task.title, ...sx(styles.name, task.kind === "command" && styles.mono) }).children(task.title)

		if (props.layout === "pane") {
			const shown = shownTask(props, model)
			if (shown === null) return EmptyState(h, { title: t(h, "backgroundTasks.none"), hint: t(h, "backgroundTasks.noneHint") })
			const calls = shown.calls ?? []
			return h.section.attrs({ "aria-label": label, ...sx(styles.pane) }).children(
				h.ul.attrs({ "aria-label": label, ...sx(styles.list) }).children(tasks.map((task) =>
					h.li.key(task.id).children(
						h.button.attrs({ type: "button", "aria-current": task.id === shown.id ? "true" : undefined, ...sx(styles.row, styles.rowButton, task.id === shown.id && styles.rowOn) })
							.on("click", BackgroundTasksMessage.ClickedTask({ task: task.id }))
							.children(Mark(h, task), h.span.attrs(sx(styles.kind)).children(kindWord(h, task)), name(task), time(task)),
					),
				)),
				h.div.attrs(sx(styles.head)).children(
					h.h2.attrs(sx(styles.headTitle, shown.kind === "command" && styles.mono)).children(shown.title),
					showsStop(props, shown) && stopButton(shown),
				),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.meta) }).children(`${kindWord(h, shown)} · ${stateLine(h, shown, props.now)}`),
				refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.paneRefusal) }).children(refusal),
				calls.length > 0 && ToolCallGroup(h, { key: `calls:${shown.id}`, props: { id: `${props.id}:${shown.id}`, calls } }),
				Terminal(h, {
					label: t(h, "backgroundTasks.output", { title: shown.title }),
					entries: [{ id: shown.id, ...(shown.kind === "command" ? { command: shown.title } : {}), output: shown.output === "" ? [] : [{ text: shown.output }], ...exitCodeOf(shown) }],
					streaming: shown.state === "running",
					empty: { title: t(h, "backgroundTasks.nothingYet") },
					copy: true,
				}),
			)
		}

		if (tasks.length === 0) return View.text("")
		const listId = h.id("tasks")
		return h.section.attrs({ "aria-label": label, ...sx(styles.bar) }).children(
			h.button.attrs({ type: "button", "aria-expanded": `${model.open}`, "aria-controls": listId, ...sx(styles.summary) })
				.on("click", BackgroundTasksMessage.ToggledOpen({ open: !model.open }))
				.children(
					h.span.attrs(sx(styles.title)).children(label),
					h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.count) }).children(barCount(h, tasks)),
					// folded, it says what runs, as a plan says what it's on
					!model.open && tasks[0]?.state === "running" ? h.span.attrs(sx(styles.now, tasks[0].kind === "command" && styles.mono)).children(`· ${tasks[0].title}`) : h.span.attrs(sx(styles.spacer)),
					Chevron(h, model.open),
				),
			model.open && h.ul.attrs({ id: listId, "aria-label": label, ...sx(styles.list, styles.barList, styles.enter) }).children(tasks.map((task) =>
				h.li.key(task.id).attrs(sx(styles.row)).children(
					Mark(h, task),
					h.span.attrs(sx(styles.kind)).children(kindWord(h, task)),
					name(task),
					time(task),
					h.button.attrs({ type: "button", "aria-label": t(h, "backgroundTasks.openTask", { title: task.title }), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
						.on("click", BackgroundTasksMessage.ClickedTask({ task: task.id }))
						.children(t(h, "backgroundTasks.open")),
					showsStop(props, task) && stopButton(task),
				),
			)),
			refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
		)
	},
})
