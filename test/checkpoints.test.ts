import { describe, expect, it } from "vitest"
import { HtmlCommand } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { Checkpoints, CheckpointsEvents, type CheckpointsProps } from "../src/Checkpoints.ts"
import { Checkpoints as NativeCheckpoints } from "../src/native/Checkpoints.ts"
import { canRestore, newestFirst, summaryOf } from "../src/Checkpoints.core.ts"
import { role, run } from "./hosts/native.ts"

const props: CheckpointsProps = {
	id: "w1",
	checkpoints: [
		{ id: "c0", turn: 0, files: 0 },
		{ id: "c2", turn: 2, prompt: "Cap the retries at three", files: 3, at: "2026-12-07T09:11:00.000Z" },
		{ id: "c1", turn: 1, prompt: "Retry the export", files: 2, at: "2026-12-07T09:06:00.000Z" },
	],
	current: "c2",
	can: ["restore", "fork"],
	locale: "en-US",
	timeZone: "UTC",
}

describe("checkpoints rules", () => {
	it("lists the newest first and says where the files are", () => {
		expect(newestFirst(props.checkpoints).map((c) => c.id)).toEqual(["c2", "c1", "c0"])
		expect(summaryOf({}, props)).toBe("The files are at turn 2.")
		expect(summaryOf({}, { ...props, current: "c0" })).toBe("The files are where the work began.")
		expect(summaryOf({}, { ...props, checkpoints: [] })).toBe("No checkpoints yet. Each agent turn makes one.")
		expect(summaryOf({}, { ...props, blocked: "Stop the agent first." })).toBe("Stop the agent first.")
	})

	it("restores anything but where the files already are, unless they may differ", () => {
		expect(canRestore(props, "c1")).toBe(true)
		expect(canRestore(props, "c2")).toBe(false)
		expect(canRestore({ ...props, dirty: true }, "c2")).toBe(true)
		expect(canRestore({ ...props, blocked: "Stop the agent first." }, "c1")).toBe(false)
		expect(canRestore({ ...props, outcome: { _tag: "Pending", request: "fork:c0" } }, "c1")).toBe(false)
		expect(canRestore({ ...props, can: ["fork"] }, "c1")).toBe(false)
	})
})

describe("checkpoints in the browser", () => {
	it("asks before it restores, and forks at once", () => {
		const s = HtmlScene.start(Checkpoints, props)
		s.expect(HtmlLocator.role("button", { name: "Restore turn 2" })).toBeAbsent()
		s.click(HtmlLocator.role("button", { name: "Restore turn 1" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		expect(s.current.emitted).toEqual([])
		s.expect(Locator.text("Put the files back to turn 1? Later checkpoints stay, so you can come back.")).toExist()
		s.click(HtmlLocator.role("button", { name: "Cancel" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.expect(Locator.text("Put the files back to turn 1? Later checkpoints stay, so you can come back.")).toBeAbsent()
		s.click(HtmlLocator.role("button", { name: "Restore where the work began" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.click(HtmlLocator.role("button", { name: "Restore" }))
			.emitted(CheckpointsEvents.RequestedRestore({ id: "w1", checkpoint: "c0" }))
		s.click(HtmlLocator.role("button", { name: "Fork from turn 2" }))
			.emitted(CheckpointsEvents.RequestedFork({ id: "w1", checkpoint: "c2" }))
	})

	it("holds every button while a request travels, then shows a refusal on its row", () => {
		const s = HtmlScene.start(Checkpoints, { ...props, outcome: { _tag: "Pending", request: "restore:c1" } })
		s.click(HtmlLocator.role("button", { name: "Fork from where the work began" }))
		expect(s.current.emitted).toEqual([])
		s.expect(HtmlLocator.role("button", { name: "Restore turn 1" })).toHaveAttribute("aria-disabled", "true")
		const refused = HtmlScene.start(Checkpoints, { ...props, outcome: { _tag: "Refused", request: "restore:c1", reason: "The branch moved. Pull it first." } })
		refused.expect(HtmlLocator.role("alert")).toHaveText("The branch moved. Pull it first.")
	})

	it("offers nothing while blocked, and says why", () => {
		const s = HtmlScene.start(Checkpoints, { ...props, blocked: "Stop the agent to restore or fork." })
		s.expect(HtmlLocator.role("status")).toHaveText("Stop the agent to restore or fork.")
		s.expect(HtmlLocator.role("button")).toBeAbsent()
	})
})

describe("checkpoints on native", () => {
	it("asks in place before it restores, and forks with a press", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(NativeCheckpoints, props)
			yield* play.expect(Locator.text("The files are at turn 2.")).toExist()
			yield* play.fire(role("button", { name: "Restore turn 1" }), "press", { x: 0, y: 0 })
			yield* play.expect(Locator.text("Put the files back to turn 1? Later checkpoints stay, so you can come back.")).toExist()
			expect(play.root.emitted).toEqual([])
			yield* play.fire(role("button", { name: "Restore" }), "press", { x: 0, y: 0 })
			expect(play.root.emitted).toEqual([CheckpointsEvents.RequestedRestore({ id: "w1", checkpoint: "c1" })])
			yield* play.fire(role("button", { name: "Fork from where the work began" }), "press", { x: 0, y: 0 })
			expect(play.root.emitted.at(-1)).toEqual(CheckpointsEvents.RequestedFork({ id: "w1", checkpoint: "c0" }))
		})))

	it("warns when the files may differ, and shows a refusal", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(NativeCheckpoints, { ...props, dirty: true, outcome: { _tag: "Refused", request: "fork:c1", reason: "No room for another workspace." } })
			yield* play.expect(Locator.text("The files may differ from every checkpoint: the last turn didn't finish cleanly. Restore one to put them back.")).toExist()
			yield* play.expect(role("alert", { name: "No room for another workspace." })).toExist()
			yield* play.expect(role("button", { name: "Restore turn 2" })).toExist()
		})))
})
