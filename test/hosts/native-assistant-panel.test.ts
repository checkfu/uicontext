import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { AssistantPanelEvents, type AssistantPanelProps } from "../../src/blocks/AssistantPanel.core.ts"
import { AssistantPanel } from "../../src/native/AssistantPanel.ts"
import { run } from "./native.ts"

// The assistant panel on a phone: the browser's rules (../../src/blocks/AssistantPanel.core.ts), by touch.

const press = { x: 0, y: 0 }
const agent = { id: "relay", name: "Relay", kind: "agent" as const }

const props: AssistantPanelProps = {
	agent, mode: "build", me: "me",
	messages: [{ id: "m1", actor: { id: "me", name: "Me", kind: "person" }, body: "Skip test submissions", at: "2026-12-01T10:00:00Z" }],
	changes: [
		{ id: "c1", title: "Add a filter", target: { id: "filter", label: "Step 2 · Filter" }, status: "proposed", change: { _tag: "Diff", before: "", after: "Email doesn't contain test" } },
		{ id: "c2", title: "Rename the sheet step", target: { id: "sheet", label: "Step 3 · Add row" }, status: "proposed", change: { _tag: "Suggestion", field: "Name", value: { value: "Log", label: "Log sign-up" } } },
	],
}

describe("assistant panel on native", () => {
	it("accepts a change with a request id, and shows it applying until the app answers", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(AssistantPanel, props)
			yield* play.fire(Locator.testId("assistant-accept-c1"), "press", press)
			const sent = play.root.emitted.at(-1) as { _tag: string; change: string; request: string }
			expect(sent).toMatchObject({ _tag: "RequestedAccept", change: "c1" })
			yield* play.expect(Locator.text("Applying…")).toExist()
		})))

	it("accepts all, follows a change's link, and turns one down", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(AssistantPanel, props)
			yield* play.fire(Locator.testId("assistant-target-c2"), "press", press)
			expect(play.root.emitted.at(-1)).toEqual(AssistantPanelEvents.RequestedOpenTarget({ change: "c2", target: "sheet" }))
			yield* play.fire(Locator.testId("assistant-dismiss-c2"), "press", press)
			expect(play.root.emitted.at(-1)).toMatchObject({ _tag: "RequestedDismiss", change: "c2" })
			yield* play.fire(Locator.testId("assistant-accept-all"), "press", press)
			expect(play.root.emitted.at(-1)).toMatchObject({ _tag: "RequestedAcceptAll", changes: ["c1"] })
		})))

	it("shows proposals without buttons to someone who can't apply them", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(AssistantPanel, { ...props, can: [] })
			yield* play.expect(Locator.text("Log sign-up")).toExist()
			yield* play.expect(Locator.testId("assistant-accept-c1")).toBeAbsent()
		})))
})
