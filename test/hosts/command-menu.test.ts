import { OpenTuiPlay } from "@effect/ui-opentui/testing"
import { Locator, Play, Story } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { type CommandItem, CommandMenuEvents, CommandMenuLogic, CommandMenuMessage } from "../../src/CommandMenu.core.ts"
import { CommandMenu as NativeCommandMenu } from "../../src/native/CommandMenu.ts"
import { CommandMenu } from "../../src/tui/CommandMenu.ts"
import { role, run } from "./native.ts"

const commands: ReadonlyArray<CommandItem> = [
	{ id: "new", label: "New issue", group: "Issue", shortcut: ["C"] },
	{ id: "status", label: "Change status…", group: "Issue" },
	{ id: "status:todo", label: "Todo", parent: "status" },
	{ id: "status:done", label: "Done", parent: "status" },
	{ id: "archive", label: "Archive", group: "Issue", disabled: "Only admins" },
	{ id: "go-inbox", label: "Go to inbox", group: "Navigation" },
]


describe("command menu core", () => {
	it("opens on the focused thing's first command", () => {
		const s = Story.start(CommandMenuLogic, { commands: [...commands, { id: "copy", label: "Copy link", group: "WEB-12 Sign-in loops" }], focusGroup: "WEB-12 Sign-in loops" })
		s.send(CommandMenuMessage.PressedOpenShortcut())
		expect(s.model.active).toBe("copy")
	})

	it("runs with no host: opens, finds a command inside a page, and runs it", () => {
		const s = Story.start(CommandMenuLogic, { commands })
		s.send(CommandMenuMessage.PressedOpenShortcut()).emitted(CommandMenuEvents.RequestedOpen())
		expect(s.model.active).toBe("new")
		s.send(CommandMenuMessage.UpdatedQuery({ query: "done" })).emitted(CommandMenuEvents.RequestedSearch({ query: "done" }))
		expect(s.model.active).toBe("status:done")
		s.send(CommandMenuMessage.PressedKey({ key: "Enter" }))
		s.emitted(CommandMenuEvents.RequestedCommand({ id: "status:done" }), CommandMenuEvents.RequestedClose())
		expect(s.model.open).toBe(false)
	})
})

describe("command menu in the terminal", () => {
	it("opens on Ctrl+K, filters as you type, opens a page, goes back on Esc, and closes", () =>
		run(
			Effect.gen(function* () {
				const play = yield* OpenTuiPlay.make(CommandMenu, { commands, context: "ENG-12" })
				expect(play.root.text()).not.toContain("New issue")
				yield* play.pressKey("k", { ctrl: true })
				yield* play.expect(Locator.text("New issue")).toExist()
				yield* play.expect(Locator.text("Only admins")).toExist()
				yield* play.type("status")
				yield* play.expect(Locator.text("Go to inbox", { exact: false })).toBeAbsent()
				// the highlight skips the disabled row and lands on the page
				yield* play.pressKey("return")
				yield* play.expect(Locator.text("Todo")).toExist()
				expect(play.root.text()).toContain("← Change status")
				yield* play.pressKey("escape")
				yield* play.expect(Locator.text("New issue")).toExist()
				yield* play.pressKey("escape")
				yield* play.expect(Locator.text("New issue")).toBeAbsent()
			}),
		))

	it("moves with the arrows and runs with Enter, and a click runs a row", () =>
		run(
			Effect.gen(function* () {
				const play = yield* OpenTuiPlay.make(CommandMenu, { commands })
				yield* play.pressKey("k", { ctrl: true })
				yield* play.pressKey("down")
				yield* play.pressKey("down")
				// Archive is disabled: down from Change status goes to Go to inbox
				yield* play.pressKey("return")
				expect(play.root.text()).not.toContain("Go to inbox")
				yield* play.pressKey("k", { ctrl: true })
				yield* play.click("New issue")
				expect(play.root.text()).not.toContain("New issue")
			}),
		))
})

describe("command menu on native", () => {
	const press = { x: 0, y: 0 }

	it("opens from its button, finds a command, opens a page, goes back, and runs one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(NativeCommandMenu, { commands, trigger: "Search", context: "ENG-12" })
				yield* play.expect(Locator.text("New issue")).toBeAbsent()
				yield* play.fire(role("button", { name: "Search" }), "press", press)
				yield* play.expect(Locator.text("ENG-12")).toExist()
				yield* play.expect(role("button", { name: "Archive. Only admins" })).toExist()
				yield* play.fire(Locator.testId("command-status"), "press", press)
				yield* play.expect(Locator.text("Todo")).toExist()
				yield* play.expect(Locator.text("New issue")).toBeAbsent()
				yield* play.fire(role("button", { name: "Back" }), "press", press)
				yield* play.expect(Locator.text("New issue")).toExist()
				yield* play.fire(role("button", { name: "Go to inbox" }), "press", press)
				yield* play.expect(Locator.text("New issue")).toBeAbsent()
				expect(play.root.emitted).toContainEqual(CommandMenuEvents.RequestedClose())
				expect(play.root.emitted).toContainEqual(CommandMenuEvents.RequestedCommand({ id: "go-inbox" }))
			}),
		))

	it("filters as you type, runs the first match on Return, and says when nothing matches", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(NativeCommandMenu, { commands })
				play.root.send(CommandMenuMessage.PressedOpenShortcut())
				yield* play.expect(Locator.text("New issue")).toExist()
				yield* play.fire(Locator.testId("command-query"), "input", { value: "status" })
				yield* play.expect(Locator.text("Go to inbox", { exact: false })).toBeAbsent()
				// Return runs the highlighted match: Change status opens its page
				yield* play.fire(Locator.testId("command-query"), "submit", { value: "status" })
				yield* play.expect(Locator.text("Todo")).toExist()
				yield* play.expect(role("button", { name: "Back" })).toExist()
				yield* play.fire(Locator.testId("command-query"), "input", { value: "zzz" })
				yield* play.expect(Locator.text("Nothing matches “zzz”. Try fewer letters.")).toExist()
				yield* play.fire(role("button", { name: "Close" }), "press", press)
				yield* play.expect(Locator.text("Todo")).toBeAbsent()
				// on a page, Close steps back to the first page, with the query cleared
				yield* play.expect(role("button", { name: "Back" })).toBeAbsent()
				yield* play.expect(Locator.text("New issue")).toExist()
			}),
		))
})
