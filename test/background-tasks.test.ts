import { describe, expect, it } from "vitest"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { BackgroundTasks, BackgroundTasksEvents, type BackgroundTasksProps, SubagentFold as WebSubagentFold } from "../src/BackgroundTasks.ts"
import { BackgroundTasks as NativeBackgroundTasks, SubagentFold } from "../src/native/BackgroundTasks.ts"
import { barCount, shownTask, stateLine } from "../src/BackgroundTasks.core.ts"
import { endTasks, runningFirst, taskElapsed } from "../src/domain/BackgroundTask.ts"
import { role, run } from "./hosts/native.ts"

const props: BackgroundTasksProps = {
	id: "w1",
	now: "2026-12-07T09:14:00.000Z",
	can: ["stop"],
	tasks: [
		{ id: "colors", kind: "subagent", title: "Find every hard-coded color", state: "finished", startedAt: "2026-12-07T09:03:00.000Z", endedAt: "2026-12-07T09:03:42.000Z", output: "Two files set colors by hand.", calls: [{ id: "s1", kind: "search", target: "#fff", status: "succeeded" }] },
		{ id: "dev", kind: "command", title: "bun run dev", state: "running", startedAt: "2026-12-07T09:02:00.000Z", endedAt: null, output: "ready in 412 ms" },
		{ id: "lint", kind: "command", title: "bun run lint", state: "failed", startedAt: "2026-12-07T09:05:00.000Z", endedAt: "2026-12-07T09:05:00.000Z", output: "2 errors" },
	],
}

describe("background tasks rules", () => {
	it("lists running tasks first, times them, and says how many run or ended", () => {
		expect(runningFirst(props.tasks).map((t) => t.id)).toEqual(["dev", "colors", "lint"])
		expect(taskElapsed(props.tasks[1]!, props.now)).toBe(12 * 60_000)
		// published with its result, so how long it took isn't known
		expect(taskElapsed(props.tasks[2]!, props.now)).toBe(null)
		expect(stateLine({}, props.tasks[0]!, props.now)).toBe("Finished · 42s")
		expect(stateLine({}, props.tasks[2]!, props.now)).toBe("Failed")
		expect(barCount({}, props.tasks)).toBe("1 running")
		expect(barCount({}, endTasks(props.tasks, "stopped", props.now))).toBe("3 ended")
	})

	it("ends only what still runs", () => {
		const ended = endTasks(props.tasks, "stopped", props.now)
		expect(ended.map((t) => t.state)).toEqual(["finished", "stopped", "failed"])
		expect(ended[1]!.endedAt).toBe(props.now)
	})

	it("shows the app's pick, else the first running task", () => {
		expect(shownTask(props, { open: false, picked: null })?.id).toBe("dev")
		expect(shownTask({ ...props, selected: "lint" }, { open: false, picked: null })?.id).toBe("lint")
		expect(shownTask({ ...props, selected: "lint" }, { open: false, picked: "colors" })?.id).toBe("colors")
		expect(shownTask({ ...props, tasks: [] }, { open: false, picked: null })).toBe(null)
	})
})

describe("background tasks in the browser", () => {
	it("opens the bar to a row per task; Open asks for the task and Stop for the turn", () => {
		const s = HtmlScene.start(BackgroundTasks, props)
		s.expect(HtmlLocator.role("button", { name: "Open bun run dev" })).toBeAbsent()
		s.click(HtmlLocator.role("button", { name: /Background tasks/u }))
		s.click(HtmlLocator.role("button", { name: "Open Find every hard-coded color" }))
			.emitted(BackgroundTasksEvents.RequestedOpen({ id: "w1", task: "colors" }))
		s.click(HtmlLocator.role("button", { name: "Stop turn" }))
			.emitted(BackgroundTasksEvents.RequestedStop({ id: "w1" }))
	})

	it("holds Stop while one travels, offers none without the right, and shows a refusal", () => {
		const s = HtmlScene.start(BackgroundTasks, { ...props, outcome: { _tag: "Pending", request: "stop" } })
		s.click(HtmlLocator.role("button", { name: /Background tasks/u }))
		s.click(HtmlLocator.role("button", { name: "Stopping…" }))
		expect(s.current.emitted).toEqual([])
		const reader = HtmlScene.start(BackgroundTasks, { ...props, can: [] })
		reader.click(HtmlLocator.role("button", { name: /Background tasks/u }))
		reader.expect(HtmlLocator.role("button", { name: /Stop turn/u })).toBeAbsent()
		const refused = HtmlScene.start(BackgroundTasks, { ...props, outcome: { _tag: "Refused", request: "stop", reason: "Nothing is running." } })
		refused.expect(HtmlLocator.role("alert")).toHaveText("Nothing is running.")
	})

	it("shows the picked task's output in the pane, and says when there are none", () => {
		const s = HtmlScene.start(BackgroundTasks, { ...props, layout: "pane" })
		s.expect(HtmlLocator.role("heading", { name: "bun run dev" })).toExist()
		s.click(HtmlLocator.role("button", { name: /Find every hard-coded color/u }))
			.emitted(BackgroundTasksEvents.RequestedOpen({ id: "w1", task: "colors" }))
		s.expect(HtmlLocator.role("heading", { name: "Find every hard-coded color" })).toExist()
		s.expect(Locator.text("Two files set colors by hand.")).toExist()
		const none = HtmlScene.start(BackgroundTasks, { ...props, tasks: [], layout: "pane" })
		none.expect(Locator.text("No background tasks")).toExist()
	})
})

describe("background tasks on native", () => {
	it("opens to rows, a tap shows a task's output under it, and Stop asks for the turn", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(NativeBackgroundTasks, props)
			yield* play.expect(Locator.text("1 running")).toExist()
			yield* play.fire(role("button", { name: "Background tasks, 1 running" }), "press", { x: 0, y: 0 })
			yield* play.fire(role("button", { name: "Subagent, Find every hard-coded color, Finished · 42s" }), "press", { x: 0, y: 0 })
			expect(play.root.emitted).toEqual([BackgroundTasksEvents.RequestedOpen({ id: "w1", task: "colors" })])
			yield* play.expect(Locator.text("Two files set colors by hand.")).toExist()
			yield* play.fire(role("button", { name: "Stop turn" }), "press", { x: 0, y: 0 })
			expect(play.root.emitted.at(-1)).toEqual(BackgroundTasksEvents.RequestedStop({ id: "w1" }))
		})))

	it("folds a subagent in its turn to one line, and a tap opens its own calls and what it said", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(SubagentFold, { id: "w1:t1", task: props.tasks[0]!, now: props.now })
			yield* play.expect(Locator.text("Two files set colors by hand.")).toBeAbsent()
			yield* play.fire(role("button", { name: "Subagent, Find every hard-coded color, Finished · 42s" }), "press", { x: 0, y: 0 })
			yield* play.expect(Locator.text("Two files set colors by hand.")).toExist()
		})))

	it("on the web, a subagent's fold holds its calls and then what it found", () => {
		const Fold = Html.component({ name: "Fold", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never }).make({
			init: () => ({}),
			update: {},
			view: (h) => h.div.children(WebSubagentFold(h, { id: "w1:t1", task: props.tasks[0]!, now: props.now })),
		})
		const s = HtmlScene.start(Fold, {})
		s.expect(Locator.text("Two files set colors by hand.")).toExist()
	})
})
