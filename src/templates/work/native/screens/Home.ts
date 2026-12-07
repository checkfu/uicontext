import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { Composer } from "../../../../native/Composer.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { since } from "../../../shared/clock.ts"
import { agentName, type Task, type TaskState } from "../../domain/Work.ts"
import { WatchOverview } from "../../queries/WatchOverview.ts"
import { WorkRoute } from "../../routes.ts"
import { StartTask } from "../../writes.ts"

// Your tasks on a phone: the composer to hand over a new one on top, then what needs you, what's in
// progress and what's done. A task opens over the list; a new one opens as it starts.

const HomeMessage = UiSchema.TaggedEnum({
	Sent: { text: Schema.String, mode: Schema.NullOr(Schema.String) },
	Started: { task: Schema.String },
	FailedStart: { reason: Schema.String },
	PressedTask: { task: Schema.String },
})

export const stateWords: Record<TaskState, string> = { planning: "Planning", working: "Working", waiting: "Needs you", done: "Done", stopped: "Stopped" }

const modes = [{ id: "work", label: "Work" }, { id: "ask", label: "Ask" }]

const go = (task: string) => Router.push(WorkRoute, WorkRoute.Task({ params: { task } })).pipe(Command.asNoop)

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	// a tablet keeps the page to a reading measure, centered, as the composer is
	content: { paddingBottom: t.space.xxl, width: "100%", maxWidth: t.density.prose + t.space.xl * 2, alignSelf: "center" },
	top: { padding: t.space.xl, gap: t.space.lg },
	title: { ...t.type.pageTitle, color: t.color.fg },
	error: { ...t.type.meta, color: t.color.danger },
	group: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.xs },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	rowPressed: { backgroundColor: t.color.hover },
	dot: { width: 8, height: 8, borderRadius: 4 },
	text: { flex: 1, minWidth: 0, gap: 2 },
	name: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	unread: { fontWeight: t.weight.semibold },
	meta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	waiting: { color: t.color.warning },
	loading: { padding: t.space.xl, gap: t.space.lg },
} as const))

export const HomeScreen = Native.component({
	name: "WorkHome",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ error: Schema.NullOr(Schema.String) }),
	message: HomeMessage,
	reads: { theme: themeSource },
	queries: { overview: { query: WatchOverview, args: () => ({}) } },
}).make({
	init: () => ({ error: null }),
	update: {
		Sent: ($, { text, mode }) =>
			$.evolve({ error: null }).run(StartTask.make({ text, mode: mode === "ask" ? "ask" : "work", without: [] }).pipe(Command.match({
				onSuccess: (task) => HomeMessage.Started({ task: task.id }),
				onFailure: (e) => HomeMessage.FailedStart({ reason: e.reason }),
			}))),
		Started: ($, { task }) => $.run(go(task)),
		FailedStart: ($, { reason }) => $.evolve({ error: reason }),
		PressedTask: ($, { task }) => $.run(go(task)),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.overview
		const tasks = AsyncResult.isSuccess(result) ? result.value.tasks : []
		const dotColor: Record<TaskState, string> = { planning: theme.color.info, working: theme.color.info, waiting: theme.color.warning, done: theme.color.success, stopped: theme.color.faint }
		const groups = [
			{ id: "waiting", label: "Needs you", tasks: tasks.filter((t) => t.state === "waiting") },
			{ id: "working", label: "In progress", tasks: tasks.filter((t) => t.state === "working" || t.state === "planning") },
			{ id: "recent", label: "Recent", tasks: tasks.filter((t) => t.state === "done" || t.state === "stopped") },
		].filter((g) => g.tasks.length > 0)

		const row = (task: Task) =>
			Pressable(h, { onPress: HomeMessage.PressedTask({ task: task.id }), props: { pressedStyle: s.rowPressed } })
				.key(task.id)
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", [task.title, stateWords[task.state], task.unread ? "Unread" : undefined].filter((x) => x !== undefined).join(". "))
				.prop("testID", `task-row-${task.id}`)
				.children(
					h.view.style({ ...s.dot, backgroundColor: dotColor[task.state] }),
					h.view.style(s.text).children(
						h.text.style({ ...s.name, ...(task.unread ? s.unread : {}) }).prop("numberOfLines", 2).children(task.title),
						h.text.style({ ...s.meta, ...(task.state === "waiting" ? s.waiting : {}) }).children(`${stateWords[task.state]} · ${since(task.at, h.props.now)}`),
					),
				)

		const list = AsyncResult.isInitial(result)
			? h.view.style(s.loading).children([0, 1, 2].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 56 }))))
			: !AsyncResult.isSuccess(result)
				? EmptyState(h, { title: "Couldn't load your tasks", hint: "Check your connection and try again." })
				: groups.length === 0
					? EmptyState(h, { title: "No tasks yet", hint: "Describe an outcome above and it starts." })
					: h.view.children(groups.flatMap((g) => [
						h.text.key(`g-${g.id}`).style(s.group).prop("role", "heading").children(g.label),
						...g.tasks.map(row),
					]))

		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
			h.view.style(s.top).children(
				h.text.style(s.title).prop("role", "heading").children("What do you want done?"),
				Composer(h, {
					key: "composer",
					props: { label: `Tell ${agentName} what you want done`, placeholder: "Describe the outcome you want", modes },
					onEmit: only({ RequestedSend: ({ text, mode }) => HomeMessage.Sent({ text, mode }) }),
				}),
				model.error !== null && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(model.error),
			),
			list,
		)
	},
})
