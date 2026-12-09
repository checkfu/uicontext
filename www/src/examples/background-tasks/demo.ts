import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { BackgroundTask, BackgroundTasks } from "../../../../src/BackgroundTasks.ts"
import { endTasks } from "../../../../src/domain/BackgroundTask.ts"
import { Outcome, pending } from "../../../../src/domain/Outcome.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Bar and pane",
	description: "Open the bar to see what the turn left running; Open shows a task's output in the pane. Stop turn stops every task with it.",
}

const now = "2026-12-07T09:14:00.000Z"
const tasks: ReadonlyArray<BackgroundTask> = [
	{ id: "dev", kind: "command", title: "bun run dev --port 5173", state: "running", startedAt: "2026-12-07T09:02:00.000Z", endedAt: null, output: "VITE v7.1  ready in 412 ms\n➜  Local:   http://localhost:5173/" },
	{ id: "tests", kind: "command", title: "bun test --watch src/settings", state: "running", startedAt: "2026-12-07T09:12:30.000Z", endedAt: null, output: "✓ Theme › follows the system\n✓ Theme › keeps a picked choice\n\n2 passed · watching for changes" },
	{
		id: "colors", kind: "subagent", title: "Find every hard-coded color under src/settings", state: "finished", startedAt: "2026-12-07T09:03:00.000Z", endedAt: "2026-12-07T09:03:42.000Z",
		output: "Three files set colors by hand: SettingsPage.tsx (4), Toggle.tsx (2), ThemeMenu.tsx (1). Everything else reads the tokens.",
		calls: [
			{ id: "s1", kind: "search", target: "#[0-9a-f]{3,6}", status: "succeeded", duration: 900 },
			{ id: "r1", kind: "read", target: "src/settings/SettingsPage.tsx", status: "succeeded", duration: 300 },
			{ id: "r2", kind: "read", target: "src/settings/Toggle.tsx", status: "succeeded", duration: 200 },
		],
	},
]

const Message = UiSchema.TaggedEnum({
	RequestedOpen: { task: Schema.String },
	RequestedStop: {},
	Stopped: {},
})

const Stop = Command.make("BackgroundTasksDemo/Stop", {}, () => Effect.sleep(700).pipe(Effect.as(Message.Stopped())))

const styles = stylex.create({ frame: { display: "grid", gap: space.lg, inlineSize: "min(100%, 34rem)" } })

export const BackgroundTasksDemo = Html.component({
	name: "BackgroundTasksDemo",
	model: Schema.Struct({ tasks: Schema.Array(BackgroundTask), selected: Schema.NullOr(Schema.String), outcome: Schema.NullOr(Outcome) }),
	message: Message,
}).make({
	init: () => ({ tasks, selected: null, outcome: null }),
	update: {
		RequestedOpen: ($, { task }) => $.evolve({ selected: task }),
		RequestedStop: ($) => $.evolve({ outcome: pending("stop") }).run(Stop.make({})),
		Stopped: ($) => $.evolve({ tasks: endTasks($.model.tasks, "stopped", now), outcome: null }),
	},
	view: (h, model) => {
		const list = model.tasks
		const onEmit = { RequestedOpen: ({ task }: { readonly task: string }) => Message.RequestedOpen({ task }), RequestedStop: () => Message.RequestedStop() }
		return h.div.attrs(sx(styles.frame)).children(
			BackgroundTasks(h, { key: "bar", props: { id: "dark-mode", tasks: list, now, can: ["stop"], outcome: model.outcome }, onEmit }),
			BackgroundTasks(h, { key: "pane", props: { id: "dark-mode", tasks: list, now, layout: "pane", selected: model.selected, can: ["stop"], outcome: model.outcome }, onEmit }),
		)
	},
})
