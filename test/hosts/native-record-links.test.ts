import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { RecordLinksEvents, type RecordLinksProps } from "../../src/RecordLinks.core.ts"
import { RecordLinks } from "../../src/native/RecordLinks.ts"
import { role, run } from "./native.ts"

// Links on a record, on a phone: the browser's core (../../src/RecordLinks.core.ts), by touch.

const press = { x: 0, y: 0 }

const props: RecordLinksProps = {
	id: "ENG-42",
	can: ["attach", "detach"],
	links: [{ id: "l1", url: "https://code.example/acme/checkout/pull/311", title: "Round each line" }],
}

describe("record links on native", () => {
	it("opens a link, removes one, and attaches one from the sheet", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(RecordLinks, props)
				yield* play.fire(role("link", { name: "Round each line, code.example" }), "press", press)
				yield* play.fire(role("button", { name: "Remove Round each line" }), "press", press)
				yield* play.expect(Locator.text("No links yet.")).toExist()
				play.root.setProps({ ...props, outcome: { _tag: "Accepted", request: "ENG-42:detach:1" } })
				yield* play.fire(role("button", { name: "Add link" }), "press", press)
				yield* play.fire(Locator.testId("record-links-ENG-42-url"), "input", { value: "not a link" })
				yield* play.fire(role("button", { name: "Attach" }), "press", press)
				yield* play.expect(Locator.text("Enter a web address, like code.example/acme/app/pull/12.")).toExist()
				yield* play.fire(Locator.testId("record-links-ENG-42-url"), "input", { value: "design.example/file/k2" })
				yield* play.fire(role("button", { name: "Attach" }), "press", press)
				expect(play.root.emitted).toEqual([
					RecordLinksEvents.RequestedOpen({ url: "https://code.example/acme/checkout/pull/311" }),
					RecordLinksEvents.RequestedDetach({ request: "ENG-42:detach:1", link: "l1" }),
					RecordLinksEvents.RequestedAttach({ request: "ENG-42:attach:2", url: "https://design.example/file/k2", title: "" }),
				])
			}),
		))
})
