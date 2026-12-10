import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, it } from "vitest"
import type { ReleasePipelineOptions as WebReleasePipelineOptions, ShipsInOptions as WebShipsInOptions } from "../../src/ReleasePipeline.ts"
import { changeReleases, defaultReleaseStages, Releases } from "../../src/domain/Release.ts"
import { ReleasePipeline, type ReleasePipelineOptions, ShipsIn, type ShipsInOptions } from "../../src/native/ReleasePipeline.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { type Accepts, parity, role } from "./native.ts"

// A release pipeline on a phone: its stages with counts, its releases as rows that open, and the
// release a record ships in.

// a phone has no heading levels
parity<Accepts<ReleasePipelineOptions<never>, Omit<WebReleasePipelineOptions<never>, "headingLevel">>>(true)
parity<Accepts<ShipsInOptions<never>, WebShipsInOptions<never>>>(true)

const none = { state: "none", body: "" } as const
const start: Releases = {
	pipelines: [{ id: "ios", name: "App Store", stages: defaultReleaseStages }],
	releases: [
		{ id: "a", name: "Pocket 4.1", version: "4.1.0", pipeline: "ios", stage: "in-progress", startDate: "2026-12-01", targetDate: "2026-12-11", closedDay: "", issues: ["BUD-1", "BUD-2"], notes: none },
		{ id: "b", name: "Pocket 4.2", version: "", pipeline: "ios", stage: "planned", startDate: "", targetDate: "", closedDay: "", issues: [], notes: none },
	],
}

const Message = UiSchema.TaggedEnum({ Open: { id: Schema.String } })

const Harness = Native.component({
	name: "ReleasePipelineHarness",
	props: Schema.Struct({}),
	model: Schema.Struct({ data: Releases, opened: Schema.NullOr(Schema.String) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ data: start, opened: null }),
	update: {
		// opening a release ships it, so the counts and standing move
		Open: ($, { id }) => {
			const next = changeReleases($.model.data, { _tag: "Move", release: id, stage: "released" }, "2026-12-09")
			return typeof next === "string" ? $.model : $.evolve({ data: next, opened: id })
		},
	},
	view: (h, model) => h.view.children(
		ReleasePipeline(h, { data: model.data, pipeline: "ios", today: "2026-12-09", unit: "issue", onOpen: (id) => Message.Open({ id }) }),
		ShipsIn(h, { data: model.data, item: "BUD-1", today: "2026-12-09" }),
	),
})

const press = { x: 0, y: 0 }

describe("native release pipeline", () => {
	it("shows each stage's count and where each release stands", () => {
		const s = Scene.start(Harness, {})
		s.expect(Locator.text("App Store")).toExist()
		s.expect(Locator.text("4.1.0 · In progress · Target Dec 11 · 2 issues")).toExist()
		s.expect(Locator.text("Planned · No target · 0 issues")).toExist()
		s.expect(role("link", { name: /^Pocket 4\.1, .*Due soon$/u })).toExist()
		s.expect(Locator.testId("ships-in-a")).toExist()
	})

	it("opens a release from its row", () => {
		const s = Scene.start(Harness, {})
		s.fire(Locator.testId("release-a"), "press", press)
		s.expect(Locator.text("Released on time")).toExist()
	})
})
