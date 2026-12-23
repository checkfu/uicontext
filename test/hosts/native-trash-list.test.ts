import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { daysLeft, restorable } from "../../src/domain/Trash.ts"
import type { TrashListOptions as WebTrashListOptions } from "../../src/TrashList.ts"
import { TrashList, type TrashListOptions } from "../../src/native/TrashList.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { type Accepts, parity, role } from "./native.ts"

// Deleted records on a phone: the days each has left, Restore, and the ones past their window gone.

// a phone's list shows nothing in its place when it's empty; the screen says so
parity<Accepts<TrashListOptions<never>, Omit<WebTrashListOptions<never>, "empty">>>(true)

const now = "2026-12-10T12:00:00Z"
const entries = [
	{ id: "a", heading: "Spring menu", at: "2026-12-09T12:00:00Z" },
	{ id: "b", heading: "Prep list", at: "2026-11-10T18:00:00Z" },
	{ id: "c", heading: "Gone already", at: "2026-10-01T09:00:00Z" },
]

const Message = UiSchema.TaggedEnum({ Restore: { id: Schema.String } })

const Harness = Native.component({
	name: "TrashListHarness",
	props: Schema.Struct({ archive: Schema.Boolean }),
	model: Schema.Struct({ restored: Schema.Array(Schema.String) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ restored: [] }),
	update: { Restore: ($, { id }) => $.evolve({ restored: (all) => [...all, id] }) },
	view: (h, model) => TrashList(h, {
		label: "Deleted",
		entries: entries.filter((e) => !model.restored.includes(e.id)),
		now,
		...(h.props.archive ? { keepDays: null, restoreLabel: "Unarchive" } : {}),
		onRestore: (id) => Message.Restore({ id }),
	}),
})

describe("trash", () => {
	it("counts whole days left, down to the last one", () => {
		expect(daysLeft("2026-12-10T12:00:00Z", now)).toBe(30)
		expect(daysLeft("2026-11-10T18:00:00Z", now)).toBe(1)
		expect(daysLeft("2026-11-10T12:00:00Z", now)).toBe(0)
		expect(daysLeft("2026-12-09T12:00:00Z", now, 7)).toBe(6)
	})

	it("keeps what can still come back, most recent first; an archive keeps all", () => {
		expect(restorable(entries, now).map((e) => e.id)).toEqual(["a", "b"])
		expect(restorable(entries, now, null).map((e) => e.id)).toEqual(["a", "b", "c"])
	})
})

describe("native trash list", () => {
	it("says how long each can come back, and drops the one past its window", () => {
		const s = Scene.start(Harness, { archive: false })
		s.expect(Locator.text("29 days left")).toExist()
		s.expect(Locator.text("1 day left")).toExist()
		s.expect(Locator.text("Gone already")).toBeAbsent()
	})

	it("restores one", () => {
		const s = Scene.start(Harness, { archive: false })
		s.fire(role("button", { name: "Restore Spring menu" }), "press", { x: 0, y: 0 })
		s.expect(Locator.text("Spring menu", { exact: false })).toBeAbsent()
	})

	it("as an archive keeps everything, with Unarchive and no days", () => {
		const s = Scene.start(Harness, { archive: true })
		s.expect(Locator.text("Gone already")).toExist()
		s.expect(Locator.text("29 days left")).toBeAbsent()
		s.expect(role("button", { name: "Unarchive Spring menu" })).toExist()
	})
})
