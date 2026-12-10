import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { ArtifactTabs, closeArtifact, type MadeArtifact, noArtifactTabs, openArtifact, showArtifact } from "../../src/native/ArtifactTabs.ts"
import { themeSource } from "../../src/native/Theme.ts"
import type { ArtifactTabsOptions as WebArtifactTabsOptions } from "../../src/ArtifactTabs.ts"
import type { ArtifactTabsOptions } from "../../src/native/ArtifactTabs.ts"
import { type Accepts, parity, role, run } from "./native.ts"

// a phone's pills don't drag, so the browser's onMove stays there
parity<Accepts<ArtifactTabsOptions<never, never>, Omit<WebArtifactTabsOptions<never, never>, "onMove">>>(true)

// What a chat made, on a phone: a tap in Made here opens a tab, the pills move between tabs, the ×
// closes the shown one, and something still being made doesn't open.

const press = { x: 0, y: 0 }

const made: ReadonlyArray<MadeArtifact> = [
	{ id: "plan", title: "Raised bed plan", kind: "document", detail: "Version 2" },
	{ id: "costs", title: "Costs", kind: "spreadsheet" },
	{ id: "parts", title: "Parts list", kind: "report", status: "generating" },
]

const State = Schema.Struct({ open: Schema.Array(Schema.String), current: Schema.String })

const Chat = Native.component({
	name: "Chat",
	model: Schema.Struct({ tabs: State }),
	message: UiSchema.TaggedEnum({ Opened: { id: Schema.String }, Showed: { id: Schema.String }, Closed: { id: Schema.String } }),
	reads: { theme: themeSource },
}).make({
	init: () => ({ tabs: noArtifactTabs }),
	update: {
		Opened: ($, { id }) => $.evolve({ tabs: (s) => openArtifact(s, id) }),
		Showed: ($, { id }) => $.evolve({ tabs: (s) => showArtifact(s, id) }),
		Closed: ($, { id }) => $.evolve({ tabs: (s) => closeArtifact(s, id) }),
	},
	view: (h, model) => h.view.children(
		ArtifactTabs(h, {
			made, state: model.tabs,
			onOpen: (id) => ({ _tag: "Opened" as const, id }), onShow: (id) => ({ _tag: "Showed" as const, id }), onClose: (id) => ({ _tag: "Closed" as const, id }),
			body: (a) => h.text.children(`showing ${a.title}`),
		}),
		h.text.children(`open ${model.tabs.open.join(",")} current ${model.tabs.current}`),
	),
})

describe("artifact tabs on native", () => {
	it("opens, switches and closes tabs; a thing being made stays shut", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Chat, {})
			const shut = yield* Effect.exit(play.fire(Locator.testId("made-parts"), "press", press))
			expect(shut._tag).toBe("Failure")
			yield* play.fire(Locator.testId("made-plan"), "press", press)
			yield* play.expect(Locator.text("showing Raised bed plan")).toExist()
			yield* play.fire(role("button", { name: "Made here" }), "press", press)
			yield* play.fire(Locator.testId("made-costs"), "press", press)
			yield* play.expect(Locator.text("open plan,costs current costs")).toExist()
			yield* play.fire(role("button", { name: "Close Costs" }), "press", press)
			yield* play.expect(Locator.text("open plan current plan")).toExist()
			yield* play.expect(Locator.text("showing Raised bed plan")).toExist()
		})))
})
