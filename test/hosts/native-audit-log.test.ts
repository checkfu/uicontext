import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import type { AuditLogProps } from "../../src/Audit.ts"
import type { AuditEntry } from "../../src/domain/Audit.ts"
import { AuditLog, type AuditLogOptions } from "../../src/native/AuditLog.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { role, type Accepts, parity } from "./native.ts"

// The audit log on a phone: rows by day, what each says, and that its buttons ask the app.

// a phone's log has no filter bar, search or export yet: a screen around it adds those
parity<Accepts<AuditLogOptions<never>, Omit<AuditLogProps, "agentId" | "filters" | "selected" | "query" | "search" | "exportFormats" | "exporting" | "rowActionConsequential">>>(true)

const ada = { kind: "person", id: "ada", name: "Ada Park" } as const
const scout = { kind: "agent", id: "scout", name: "Scout" } as const
const entries: ReadonlyArray<AuditEntry> = [
	{ id: "e1", at: "2026-12-08T15:02:00Z", actor: scout, onBehalfOf: ada, via: "MCP", action: "Sent", target: { label: "the weekly report" }, place: "#finance", result: { status: "succeeded" } },
	{ id: "e2", at: "2026-12-08T09:30:00Z", actor: ada, action: "Signed in", place: "Lisbon", result: { status: "info" }, rowAction: "End session" },
	{ id: "e3", at: "2026-12-07T18:00:00Z", actor: scout, action: "Called", target: { label: "api.example.com" }, result: { status: "refused", reason: "Outside the allowed hosts" } },
]

const Message = UiSchema.TaggedEnum({ More: {}, Ended: { id: Schema.String } })

const Harness = Native.component({
	name: "AuditHarness",
	props: Schema.Struct({ empty: Schema.Boolean }),
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ heard: [] }),
	update: {
		More: ($) => $.evolve({ heard: (h) => [...h, "more"] }),
		Ended: ($, { id }) => $.evolve({ heard: (h) => [...h, `ended ${id}`] }),
	},
	view: (h, model) => h.view.children(
		h.text.prop("testID", "heard").children(model.heard.join(", ")),
		AuditLog(h, {
			label: "Audit log",
			entries: h.props.empty ? [] : entries,
			total: 40,
			hasMore: true,
			onMore: Message.More(),
			onRowAction: (id) => Message.Ended({ id }),
			timeZone: "UTC",
			locale: "en-US",
		}),
	),
})

const press = { x: 0, y: 0 }

describe("native audit log", () => {
	it("heads each day, says who for whom, and how an entry ended when it didn't simply finish", () => {
		const s = Scene.start(Harness, { empty: false })
		s.expect(role("heading", { name: "Tuesday, December 8, 2026" })).toExist()
		s.expect(role("heading", { name: "Monday, December 7, 2026" })).toExist()
		s.expect(Locator.text("Scout · for Ada Park · via MCP")).toExist()
		s.expect(Locator.text("Refused")).toExist()
		s.expect(Locator.text("Outside the allowed hosts")).toExist()
		// a finished action and a recorded fact carry no word
		s.expect(Locator.text("Done", { exact: false })).toBeAbsent()
		s.expect(Locator.text("Recorded", { exact: false })).toBeAbsent()
		s.expect(Locator.text("Showing 3 of 40")).toExist()
	})

	it("asks the app for a row's action and for older entries", () => {
		const s = Scene.start(Harness, { empty: false })
		s.fire(role("button", { name: /^End session: Ada Park/u }), "press", press)
		s.fire(role("button", { name: "Load older entries" }), "press", press)
		expect(Locator.textOf(s.get(Locator.testId("heard")))).toBe("ended e2, more")
	})

	it("says so when nothing is recorded", () => {
		const s = Scene.start(Harness, { empty: true })
		s.expect(Locator.text("Nothing recorded yet")).toExist()
	})
})
