import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import type { FrameSection } from "../../src/frame.ts"
import { SidebarCustomizer, type SidebarCustomizerOptions, SidebarLayout } from "../../src/native/SidebarCustomizer.ts"
import type { SidebarCustomizerOptions as WebSidebarCustomizerOptions } from "../../src/SidebarCustomizer.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { type Accepts, parity, role, run } from "./native.ts"

// The sidebar's arrangement on a phone: arrows move a link, a segmented control picks when it shows.

parity<Accepts<SidebarCustomizerOptions<never>, WebSidebarCustomizerOptions<never>>>(true)

const sections: ReadonlyArray<FrameSection> = [
	{ id: "you", items: [{ id: "inbox", label: "Inbox", href: "/inbox" }, { id: "mine", label: "My issues", href: "/mine" }] },
]

const Message = UiSchema.TaggedEnum({ Changed: { layout: SidebarLayout }, Toggled: { open: Schema.Boolean } })

const Harness = Native.component({
	name: "CustomizerHarness",
	model: Schema.Struct({ layout: SidebarLayout }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ layout: {} }),
	update: { Changed: ($, { layout }) => $.evolve({ layout }), Toggled: ($) => $.model },
	view: (h, model) =>
		h.view.children(
			h.text.prop("testID", "layout").children(JSON.stringify(model.layout)),
			SidebarCustomizer(h, { open: true, onOpenChange: (open) => Message.Toggled({ open }), sections, layout: model.layout, onChange: (layout) => Message.Changed({ layout }) }),
		),
})

const press = { x: 0, y: 0 }

describe("native sidebar customizer", () => {
	it("moves a link down and hides a link", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Harness, {})
				const layout = () => JSON.parse(Locator.textOf(play.root.get(Locator.testId("layout"))))
				yield* play.fire(role("button", { name: "Move Inbox down" }), "press", press)
				expect(layout()).toEqual({ order: { you: ["mine", "inbox"] } })
				yield* play.fire(Locator.testId("show-mine-never"), "press", press)
				expect(layout()).toMatchObject({ show: { mine: "never" } })
			}),
		))
})
