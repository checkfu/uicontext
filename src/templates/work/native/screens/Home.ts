import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { Composer } from "../../../../native/Composer.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { ModePicker } from "../../../../native/ModePicker.ts"
import { CommandCards, PluginMenu } from "../../../../native/PluginMenu.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { since } from "../../../shared/clock.ts"
import { agentName, startText, type Task, type TaskState, WorkMode, workModes } from "../../domain/Work.ts"
import { WatchOverview } from "../../queries/WatchOverview.ts"
import { WorkRoute } from "../../routes.ts"
import { ReloadWork } from "../../queries/ReloadWork.ts"
import { StartTask } from "../../writes.ts"

// Your tasks on a phone: the composer to hand over a new one on top, with Work or Ask and the +
// menu (apps ticked in or out, plugins' commands); then what needs you, what's in progress and what's
// done. Commands to start from sit in a row under the composer. A task opens over the list; a new one
// opens as it starts.

const HomeMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	Sent: { text: Schema.String, command: Schema.optional(Schema.String) },
	Started: { task: Schema.String },
	FailedStart: { reason: Schema.String },
	PressedTask: { task: Schema.String },
	PickedCommand: { plugin: Schema.String, command: Schema.String },
	ToggledConnector: { app: Schema.String, included: Schema.Boolean },
	PickedMode: { mode: Schema.String },
})

const HomeModel = Schema.Struct({
	error: Schema.NullOr(Schema.String),
	mode: WorkMode,
	/** apps ticked out of the next task */
	without: Schema.Array(Schema.String),
	/** the composer's starting text: a command's prompt */
	draft: Schema.String,
	/** bumps when a command fills the composer, so it starts again with that text */
	fill: Schema.Number,
})

export const stateWords: Record<TaskState, string> = { planning: "Planning", working: "Working", waiting: "Needs you", done: "Done", stopped: "Stopped" }

const go = (task: string) => Router.push(WorkRoute, WorkRoute.Task({ params: { task } })).pipe(Command.asNoop)

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	// a tablet keeps the page to a reading measure, centered, as the composer is
	content: { paddingBottom: t.space.xxl, width: "100%", maxWidth: t.density.prose + t.space.xl * 2, alignSelf: "center" },
	top: { padding: t.space.xl, gap: t.space.lg },
	title: { ...t.type.pageTitle, color: t.color.fg },
	error: { ...t.type.meta, color: t.color.danger },
	tools: { flexDirection: "row", alignItems: "center" },
	commands: { gap: t.space.sm, paddingBottom: t.space.sm },
	commandsLabel: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl },
	group: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.xs },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	name: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	unread: { fontWeight: t.weight.semibold },
	meta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	waiting: { color: t.color.warning },
} as const))

export const HomeScreen = Native.component({
	name: "WorkHome",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: HomeModel,
	message: HomeMessage,
	reads: { theme: themeSource },
	queries: { overview: { query: WatchOverview, args: () => ({}) } },
}).make({
	init: () => ({ error: null, mode: "work", without: [], draft: "", fill: 0 }),
	update: {
		PressedRetry: ($) => $.run(ReloadWork.make()),
		Sent: ($, { text, command }) => {
			const overview = $.queries.overview
			const plugins = AsyncResult.isSuccess(overview) ? overview.value.plugins : []
			return $.evolve({ error: null }).run(StartTask.make({ text: startText(text, command, plugins), mode: $.model.mode, without: [...$.model.without] }).pipe(Command.match({
				onSuccess: (task) => HomeMessage.Started({ task: task.id }),
				onFailure: (e) => HomeMessage.FailedStart({ reason: e.reason }),
			})))
		},
		Started: ($, { task }) => $.evolve({ draft: "", without: [] }).run(go(task)),
		FailedStart: ($, { reason }) => $.evolve({ error: reason }),
		PressedTask: ($, { task }) => $.run(go(task)),
		PickedCommand: ($, { plugin, command }) => {
			const overview = $.queries.overview
			const found = AsyncResult.isSuccess(overview) ? overview.value.plugins.find((p) => p.id === plugin)?.commands.find((c) => c.name === command) : undefined
			return found === undefined ? $.model : $.evolve({ draft: found.prompt, fill: (n) => n + 1, error: null })
		},
		ToggledConnector: ($, { app, included }) => $.evolve({ without: (all) => (included ? all.filter((a) => a !== app) : [...all.filter((a) => a !== app), app]) }),
		PickedMode: ($, { mode }) => (Schema.is(WorkMode)(mode) ? $.evolve({ mode }) : $.model),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.overview
		const tasks = AsyncResult.isSuccess(result) ? result.value.tasks : []
		const apps = AsyncResult.isSuccess(result) ? result.value.apps : []
		const plugins = AsyncResult.isSuccess(result) ? result.value.plugins : []
		const commands = plugins.flatMap((p) => p.commands.map((c) => ({ ...c, plugin: p.id, pluginName: p.name })))
		const dotColor: Record<TaskState, string> = { planning: theme.color.info, working: theme.color.info, waiting: theme.color.warning, done: theme.color.success, stopped: theme.color.faint }
		const groups = [
			{ id: "waiting", label: "Needs you", tasks: tasks.filter((t) => t.state === "waiting") },
			{ id: "working", label: "In progress", tasks: tasks.filter((t) => t.state === "working" || t.state === "planning") },
			{ id: "recent", label: "Recent", tasks: tasks.filter((t) => t.state === "done" || t.state === "stopped") },
		].filter((g) => g.tasks.length > 0)

		const row = (task: Task, last: boolean) =>
			Pressable(h, { onPress: HomeMessage.PressedTask({ task: task.id }), props: { ...pressFeedback(s.rowPressed) } })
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
					!last && RowSeparator(h, { inset: theme.space.xl + 8 + theme.space.md }),
				)

		const list = !AsyncResult.isSuccess(result)
			? QueryView(h, result, { label: "Loading your tasks", retry: HomeMessage.PressedRetry(), ready: () => null })
			: groups.length === 0
				? EmptyState(h, { title: "No tasks yet", hint: "Describe an outcome above and it starts." })
				: h.view.children(groups.flatMap((g) => [
					h.text.key(`g-${g.id}`).style(s.group).prop("role", "heading").children(g.label),
					...g.tasks.map((t, i) => row(t, i === g.tasks.length - 1)),
				]))

		const page = h.props.page
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			// under a large title the prompt sits right below it
			h.view.style({ ...s.top, ...(drawsLargeTitle(h, page) ? { paddingTop: 0 } : {}) }).children(
				h.text.style(s.title).prop("role", "heading").children("What do you want done?"),
				Composer(h, {
					key: `start-${model.fill}`,
					props: {
						label: `Tell ${agentName} what you want done`, placeholder: "Describe the outcome you want",
						initialDraft: model.draft, autoFocus: model.fill > 0,
						commands: commands.map((c) => ({ name: c.name, description: c.description })),
					},
					slots: {
						tools: h.view.style(s.tools).children(
							PluginMenu(h, {
								key: "plugins",
								plugins,
								connectors: apps.map((a) => ({ id: a.id, name: a.name, included: a.connected && !model.without.includes(a.id), ...(a.connected ? {} : { disconnected: true }) })),
								onCommand: (plugin, command) => HomeMessage.PickedCommand({ plugin, command }),
								onConnector: (app, included) => HomeMessage.ToggledConnector({ app, included }),
							}),
							ModePicker(h, { key: "mode", modes: workModes, value: model.mode, onChange: (mode) => HomeMessage.PickedMode({ mode }) }),
						),
					},
					onEmit: only({ RequestedSend: ({ text, command }) => HomeMessage.Sent(command === undefined ? { text } : { text, command }) }),
				}),
				model.error !== null && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(model.error),
			),
			commands.length > 0 && h.view.key("commands").style(s.commands).children(
				h.text.style(s.commandsLabel).prop("role", "heading").children("Start from a command"),
				CommandCards(h, { commands, row: true, onSelect: (plugin, command) => HomeMessage.PickedCommand({ plugin, command }) }),
			),
			list,
		)
	},
})
