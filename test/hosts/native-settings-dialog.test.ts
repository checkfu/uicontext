import { UiSchema } from "effect/ui"
import * as Native from "@effect/ui-native/Native"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { SettingsDialog, type SettingsGroup } from "../../src/native/SettingsDialog.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { role, run } from "./native.ts"

// Settings in a sheet on a phone: its pages a row of tabs, a search that narrows them and opens the
// first found on submit.

const groups: ReadonlyArray<SettingsGroup> = [
	{ label: "Account", pages: [{ value: "preferences", label: "Preferences", keywords: "theme" }, { value: "notifications", label: "Notifications" }] },
	{ label: "Workspace", pages: [{ value: "members", label: "Members", keywords: "invite" }] },
]

const Message = UiSchema.TaggedEnum({ Opened: { page: Schema.String }, Typed: { query: Schema.String }, Closed: {} })

const Host = Native.component({
	name: "SettingsHost",
	model: Schema.Struct({ open: Schema.Boolean, page: Schema.String, query: Schema.String }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ open: true, page: "preferences", query: "" }),
	update: {
		Opened: ($, { page }) => $.evolve({ page: () => page }),
		Typed: ($, { query }) => $.evolve({ query: () => query }),
		Closed: ($) => $.evolve({ open: () => false }),
	},
	view: (h, model) =>
		h.view.children(SettingsDialog(h, {
			open: model.open,
			onOpenChange: () => Message.Closed(),
			title: "Settings",
			groups,
			value: model.page,
			onChange: (page) => Message.Opened({ page }),
			query: model.query,
			onQuery: (query) => Message.Typed({ query }),
			children: h.text.children(`Page: ${model.page}`),
		})),
})

describe("native settings window", () => {
	it("picks a page from its tabs, and the search narrows them and opens the first found", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Host, {})
				yield* play.expect(Locator.text("Page: preferences")).toExist()
				yield* play.fire(role("tab", { name: "Notifications" }), "press", { x: 0, y: 0 })
				expect(play.root.model()?.page).toBe("notifications")
				const search = Locator.make("search", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityLabel === "Search settings"))
				yield* play.fire(search, "input", { value: "invite" })
				yield* play.expect(role("tab", { name: "Preferences" })).toBeAbsent()
				yield* play.fire(search, "submit", { value: "invite" })
				expect(play.root.model()?.page).toBe("members")
				yield* play.fire(search, "input", { value: "zzz" })
				yield* play.expect(Locator.text("No settings match “zzz”")).toExist()
			}),
		))
})
