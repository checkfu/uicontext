import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, it } from "vitest"
import type { PeriodDigestOptions as WebPeriodDigestOptions } from "../../src/PeriodDigest.ts"
import { type DigestRecord, digestOf, isLatest, shiftPeriod, weekOf } from "../../src/domain/PeriodDigest.ts"
import { PeriodDigest, type PeriodDigestOptions } from "../../src/native/PeriodDigest.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { type Accepts, parity, role } from "./native.ts"

// A week written up on a phone: the counts, the sections, a record that opens, and arrows that stop
// at this week.

// a phone has no heading levels
parity<Accepts<PeriodDigestOptions<never>, Omit<WebPeriodDigestOptions<never>, "headingLevel">>>(true)

const now = "2026-12-10T15:00:00Z"
const records: ReadonlyArray<DigestRecord> = [
	{ id: "seals", meta: "OPS-88", title: "Swap the proofer seals", state: "done", doneAt: "2026-12-08T11:00:00Z" },
	{ id: "train", title: "Train weekend bakers", state: "started", startedAt: "2026-12-08T09:00:00Z" },
	{ id: "fridge", title: "Walk-in fridge runs warm", state: "open", urgent: true, createdAt: "2026-12-09T22:40:00Z" },
	{ id: "rye", title: "Rye flour switch", state: "done", doneAt: "2026-12-03T14:00:00Z" },
]

const Message = UiSchema.TaggedEnum({ Shifted: { by: Schema.Int }, Opened: { id: Schema.String } })

const Harness = Native.component({
	name: "PeriodDigestHarness",
	props: Schema.Struct({}),
	model: Schema.Struct({ start: Schema.String, end: Schema.String, opened: Schema.NullOr(Schema.String) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ ...weekOf(now), opened: null }),
	update: {
		Shifted: ($, { by }) => $.evolve(shiftPeriod($.model, by)),
		Opened: ($, { id }) => $.evolve({ opened: id }),
	},
	view: (h, model) => PeriodDigest(h, {
		digest: digestOf(records, model, now),
		heading: model.opened === null ? undefined : `Opened ${model.opened}`,
		onPrevious: Message.Shifted({ by: -1 }),
		onNext: isLatest(model, now) ? undefined : Message.Shifted({ by: 1 }),
		onOpen: (id) => Message.Opened({ id }),
	}),
})

const press = { x: 0, y: 0 }

describe("native period digest", () => {
	it("counts and lists this week's work, with why it needs attention", () => {
		const s = Scene.start(Harness, {})
		s.expect(Locator.text("So far")).toExist()
		s.expect(Locator.text("Swap the proofer seals")).toExist()
		s.expect(Locator.text("Urgent")).toExist()
		s.expect(Locator.text("Nothing new filed.", { exact: false })).toBeAbsent()
		s.expect(role("button", { name: "Next period" })).toExist()
	})

	it("opens a record from its title", () => {
		const s = Scene.start(Harness, {})
		s.fire(Locator.testId("digest-open-train"), "press", press)
		s.expect(Locator.text("Opened train")).toExist()
	})

	it("steps back a week, and forward again", () => {
		const s = Scene.start(Harness, {})
		s.fire(Locator.testId("digest-previous"), "press", press)
		s.expect(Locator.text("Rye flour switch")).toExist()
		s.expect(Locator.text("Nothing new started.")).toExist()
		s.expect(Locator.text("So far")).toBeAbsent()
		s.fire(Locator.testId("digest-next"), "press", press)
		s.expect(Locator.text("Swap the proofer seals")).toExist()
	})
})
