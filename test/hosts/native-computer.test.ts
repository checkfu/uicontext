import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { ComputerViewEvents, type ComputerViewProps } from "../../src/Computer.core.ts"
import { ComputerView } from "../../src/native/Computer.ts"
import { role, run } from "./native.ts"

// An agent's computer on a phone: the browser's core (../../src/Computer.core.ts), driven by touch.

const press = { x: 0, y: 0 }

const props: ComputerViewProps = {
	id: "otto",
	label: "Otto's computer",
	source: { _tag: "Image", src: "https://frames.example/otto.jpg" },
	state: "live",
	url: "https://supplier.example/sign-in",
	control: "offered",
	controlNote: "Enter the code from your phone; I'll wait.",
	can: ["take", "return", "reconnect"],
	timeZone: "UTC",
	actions: [{ id: "reset", label: "Reset computer", confirm: { title: "Reset Otto's computer?", description: "Its browser and files go." } }],
}

describe("computer on native", () => {
	it("says why the agent asks, and takes over at once when asked", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(ComputerView, props)
			yield* play.expect(Locator.text("Needs you")).toExist()
			yield* play.expect(role("img", { name: "Otto's computer, showing https://supplier.example/sign-in" })).toExist()
			yield* play.fire(role("button", { name: "Take over" }), "press", press)
			expect(play.root.emitted).toEqual([ComputerViewEvents.RequestedTakeControl({ id: "otto" })])
		})))

	it("asks before taking control from a working agent, and hands back", () =>
		run(Effect.gen(function* () {
			const working = yield* Play.make(ComputerView, { ...props, control: "agent" })
			yield* working.fire(role("button", { name: "Take control" }), "press", press)
			yield* working.expect(Locator.text("Take control from the agent?")).toExist()
			expect(working.root.emitted).toEqual([])
			const driving = yield* Play.make(ComputerView, { ...props, control: "person" })
			yield* driving.fire(role("button", { name: "Hand back" }), "press", press)
			expect(driving.root.emitted).toEqual([ComputerViewEvents.RequestedReturnControl({ id: "otto" })])
		})))

	it("counts a tap on the screen as use while the person drives, and only then", () =>
		run(Effect.gen(function* () {
			const driving = yield* Play.make(ComputerView, { ...props, control: "person" })
			yield* driving.fire(Locator.testId("screen-surface"), "press", press)
			expect(driving.root.emitted).toEqual([ComputerViewEvents.UsedScreen({ id: "otto" })])
			const watching = yield* Play.make(ComputerView, { ...props, control: "agent" })
			yield* watching.expect(Locator.testId("screen-surface")).toBeAbsent()
		})))

	it("confirms a destructive action, and reconnects a lost view", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(ComputerView, { ...props, control: "none" })
			yield* play.fire(role("button", { name: "Reset computer" }), "press", press)
			yield* play.expect(Locator.text("Reset Otto's computer?")).toExist()
			const offline = yield* Play.make(ComputerView, { ...props, state: "offline", control: "none" })
			yield* offline.expect(Locator.text("Lost connection")).toExist()
			yield* offline.fire(role("button", { name: "Reconnect" }), "press", press)
			expect(offline.root.emitted).toEqual([ComputerViewEvents.RequestedReconnect({ id: "otto" })])
		})))
})
