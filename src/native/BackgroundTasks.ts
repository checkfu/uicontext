import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { BackgroundTask as BackgroundTaskSchema } from "../domain/BackgroundTask.ts"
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
} from "../BackgroundTasks.core.ts"
import { formatElapsed } from "../domain/Time.ts"
import { labels } from "../locale/labels.ts"
import { localeSource } from "../locale/key.ts"
import { backgroundTasksLabels } from "../locale/en/backgroundTasks.ts"
import { RunClockLogic, runElapsed } from "../RunClock.core.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Button } from "./Button.ts"
import { EmptyState } from "./EmptyState.ts"
import { Icon } from "./Icon.ts"
import { Terminal } from "./Terminal.ts"
import { ToolCallGroup } from "./ToolCallGroup.ts"
import { pressFeedback, type Theme, themed, themeOf, themeSource } from "./Theme.ts"

export { BackgroundTasksProps } from "../BackgroundTasks.core.ts"

const { t } = labels(backgroundTasksLabels)

// Background tasks on a phone: the same rules as the browser's (../BackgroundTasks.core.ts). The bar
// above the composer is one line that opens to a row per task; a tap on a row opens its output under
// it, and a second tap folds it, so there's no pane to switch to. Stop turn spans the bar, for a thumb.

const styles = themed((t) => ({
	bar: { borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	summary: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.row, paddingHorizontal: t.space.lg },
	pressed: { backgroundColor: t.color.hover },
	title: { ...t.type.control, fontWeight: t.weight.semibold, color: t.color.fg },
	count: { ...t.type.meta, flex: 1, color: t.color.muted, fontVariant: ["tabular-nums"] },
	rows: { paddingBottom: t.space.sm },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.row, paddingHorizontal: t.space.lg },
	rowOn: { backgroundColor: t.color.selected },
	kind: { ...t.type.meta, paddingHorizontal: t.space.xs, borderRadius: t.corner.pill, overflow: "hidden", color: t.color.muted, backgroundColor: t.color.raised },
	name: { ...t.type.body, flex: 1, minWidth: 0, color: t.color.fg },
	mono: { ...t.type.code, fontSize: t.font.sm },
	time: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill, backgroundColor: t.color.faint },
	finished: { backgroundColor: t.color.success },
	failed: { backgroundColor: t.color.danger },
	output: { gap: t.space.sm, paddingHorizontal: t.space.lg, paddingBottom: t.space.md },
	stop: { paddingHorizontal: t.space.lg, paddingTop: t.space.xs },
	refusal: { ...t.type.meta, paddingHorizontal: t.space.lg, paddingTop: t.space.xs, color: t.color.danger },
	pane: { gap: t.space.md },
	head: { ...t.type.cardTitle, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
} as const))

/**
 * A running task's clock, counting up each second between the host's own ticks. Its row's label
 * says how long it has run, so the ticking digits stay out of what a screen reader reads.
 */
const TaskClock = /* @__PURE__ */ Native.component(RunClockLogic).make({
	view: (h, model) => h.text.style(styles(themeOf(h)).time).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true)
		.children(formatElapsed(runElapsed(model, h.props))),
})

const mark = <M>(h: Native.H<M>, theme: Theme, task: BackgroundTask) => {
	const s = styles(theme)
	return task.state === "running"
		? Icon(h, "clock", { size: 14, color: theme.color.info })
		: h.view.style({ ...s.dot, ...(task.state === "finished" ? s.finished : task.state === "failed" ? s.failed : {}) })
}

export const BackgroundTasks = Native.component(BackgroundTasksLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const label = props.label ?? t(h, "backgroundTasks.title")
		const tasks = runningFirst(props.tasks)
		const halting = stopping(props)
		const refusal = stopRefusal(props)
		const time = (task: BackgroundTask) => {
			const ms = taskElapsed(task, props.now)
			return task.state === "running" && ms !== null
				? TaskClock(h, { key: `clock:${task.id}`, props: { elapsed: ms } })
				: h.text.style(s.time).children(stateLine(h, task, props.now))
		}
		const output = (task: BackgroundTask) => h.view.key(`out:${task.id}`).style(s.output).children(
			(task.calls ?? []).length > 0 && ToolCallGroup(h, { key: `calls:${task.id}`, props: { id: `${props.id}:${task.id}`, calls: task.calls ?? [] } }),
			Terminal(h, {
				label: t(h, "backgroundTasks.output", { title: task.title }),
				entries: [{ id: task.id, ...(task.kind === "command" ? { command: task.title } : {}), output: task.output === "" ? [] : [{ text: task.output }], ...exitCodeOf(task) }],
				streaming: task.state === "running",
				empty: { title: t(h, "backgroundTasks.nothingYet") },
			}),
		)
		const row = (task: BackgroundTask, on: boolean) =>
			Pressable(h, { onPress: BackgroundTasksMessage.ClickedTask({ task: task.id }), props: { ...pressFeedback(s.pressed) } })
				.key(task.id)
				.style({ ...s.row, ...(on ? s.rowOn : {}) })
				.prop("role", "button")
				.prop("testID", `task-${task.id}`)
				.prop("accessibilityLabel", [kindWord(h, task), task.title, stateLine(h, task, props.now)].join(", "))
				.prop("accessibilityState", a11yState({ expanded: on }))
				.children(
					mark(h, theme, task),
					h.text.style(s.kind).children(kindWord(h, task)),
					h.text.style({ ...s.name, ...(task.kind === "command" ? s.mono : {}) }).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").children(task.title),
					time(task),
				)
		const stop = tasks.some((x) => showsStop(props, x)) && h.view.key("stop").style(s.stop).children(
			Button(h, { label: t(h, "backgroundTasks.stop"), emphasis: "outline", busy: halting, busyLabel: t(h, "backgroundTasks.stopping"), testID: "stop-tasks", onPress: BackgroundTasksMessage.ClickedStop() })
				.prop("accessibilityHint", t(h, "backgroundTasks.stopHint")),
		)

		if (props.layout === "pane") {
			const shown = shownTask(props, model)
			if (shown === null) return EmptyState(h, { title: t(h, "backgroundTasks.none"), hint: t(h, "backgroundTasks.noneHint") })
			return h.view.style(s.pane).prop("accessibilityLabel", label).children(
				h.view.children(...tasks.map((task) => row(task, task.id === shown.id))),
				h.text.style({ ...s.head, ...(shown.kind === "command" ? s.mono : {}) }).prop("role", "heading").children(shown.title),
				h.text.style(s.meta).prop("accessibilityLiveRegion", "polite").children(`${kindWord(h, shown)} · ${stateLine(h, shown, props.now)}`),
				output(shown),
				showsStop(props, shown) && stop,
				refusal !== null && h.text.style(s.refusal).prop("role", "alert").children(refusal),
			)
		}

		if (tasks.length === 0) return h.view
		const picked = model.picked
		return h.view.style(s.bar).prop("testID", "background-tasks").children(
			Pressable(h, { onPress: BackgroundTasksMessage.ToggledOpen({ open: !model.open }), props: { ...pressFeedback(s.pressed) } })
				.style(s.summary)
				.prop("role", "button")
				.prop("accessibilityLabel", `${label}, ${barCount(h, tasks)}`)
				.prop("accessibilityState", a11yState({ expanded: model.open }))
				.children(
					h.text.style(s.title).children(label),
					h.text.style(s.count).prop("accessibilityLiveRegion", "polite").children(barCount(h, tasks)),
					Icon(h, model.open ? "chevronDown" : "forward", { size: 14, color: theme.color.faint }),
				),
			model.open && h.view.style(s.rows).children(
				...tasks.flatMap((task) => (task.id === picked ? [row(task, true), output(task)] : [row(task, false)])),
				stop,
				refusal !== null && h.text.style(s.refusal).prop("role", "alert").children(refusal),
			),
		)
	},
})

const SubagentFoldMessage = UiSchema.TaggedEnum({ Toggled: {} })

/**
 * One subagent in its turn's transcript, folded to a line: what it was asked and how it went. A tap opens
 * its own calls and what it said last under it; a second tap folds it. Its calls stay out of the turn's list.
 *
 *   SubagentFold(h, { key: task.id, props: { id: `${w.id}:${turn.id}`, task, now } })
 */
export const SubagentFold = Native.component({
	name: "SubagentFold",
	props: Schema.Struct({ id: Schema.String, task: BackgroundTaskSchema, now: Schema.String }),
	model: Schema.Struct({ open: Schema.Boolean }),
	message: SubagentFoldMessage,
	reads: { theme: themeSource, locale: localeSource },
}).make({
	init: () => ({ open: false }),
	update: { Toggled: ($) => $.evolve({ open: !$.model.open }) },
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { task, now, id } = h.props
		const calls = task.calls ?? []
		return h.view.style(s.bar).prop("testID", `subagent-${task.id}`).children(
			Pressable(h, { onPress: SubagentFoldMessage.Toggled(), props: { ...pressFeedback(s.pressed) } })
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", [kindWord(h, task), task.title, stateLine(h, task, now)].join(", "))
				.prop("accessibilityState", a11yState({ expanded: model.open }))
				.children(
					mark(h, theme, task),
					h.text.style(s.kind).children(kindWord(h, task)),
					h.text.style(s.name).prop("numberOfLines", 1).children(task.title),
					h.text.style(s.time).children(stateLine(h, task, now)),
					Icon(h, model.open ? "chevronDown" : "forward", { size: 14, color: theme.color.faint }),
				),
			model.open && h.view.style(s.output).children(
				calls.length > 0 && ToolCallGroup(h, { key: `calls:${task.id}`, props: { id: `${id}:${task.id}`, calls } }),
				task.output !== "" && h.text.style(s.meta).prop("selectable", true).children(task.output),
			),
		)
	},
})
