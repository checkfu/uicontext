import * as Native from "@effect/ui-native/Native"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, it } from "vitest"
import type { TeamPaceOptions as WebTeamPaceOptions } from "../../src/TeamPace.ts"
import { type PaceRecord, paceOf } from "../../src/domain/TeamPace.ts"
import { TeamPace, type TeamPaceOptions } from "../../src/native/TeamPace.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { type Accepts, parity, role } from "./native.ts"

// A team's pace on a phone: the tiles, open work per person (no one's too), and the spans.

// a phone has no heading levels
parity<Accepts<TeamPaceOptions, Omit<WebTeamPaceOptions, "headingLevel">>>(true)

const now = "2026-12-10T15:00:00Z"
const records: ReadonlyArray<PaceRecord> = [
	{ id: "a", state: "done", size: 3, owner: { id: "ines", name: "Ines Varga" }, startedAt: "2026-12-08T09:00:00Z", doneAt: "2026-12-09T15:00:00Z" },
	{ id: "b", state: "started", size: 2, owner: { id: "jun", name: "Jun Abe" }, startedAt: "2026-12-09T09:00:00Z" },
	{ id: "c", state: "open", size: 5 },
]

const Harness = Native.component({
	name: "TeamPaceHarness",
	props: Schema.Struct({ empty: Schema.Boolean }),
	model: Schema.Struct({}),
	message: Schema.Never,
	reads: { theme: themeSource },
}).make({
	init: () => ({}),
	update: {},
	view: (h) => TeamPace(h, { pace: paceOf(h.props.empty ? [] : records, now), sizeLabel: "Points", countLabel: "Issues" }),
})

describe("native team pace", () => {
	it("shows the numbers, who holds open work and how long work took", () => {
		const s = Scene.start(Harness, { empty: false })
		s.expect(Locator.text("Median cycle time")).toExist()
		s.expect(role("heading", { name: "Workload" })).toExist()
		s.expect(Locator.text("Jun Abe")).toExist()
		s.expect(Locator.text("No one")).toExist()
		s.expect(Locator.text("From started to done, over the last 6 weeks.")).toExist()
	})

	it("says when nothing closed", () => {
		const s = Scene.start(Harness, { empty: true })
		s.expect(Locator.text("Nothing closed in the last 6 weeks.")).toExist()
	})
})
