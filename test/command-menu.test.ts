import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { type CommandItem, CommandMenu, fuzzyMatch, RECENT_GROUP, shownCommands } from "../src/CommandMenu.ts"
import { run, ssr } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

// K-CMD: filtering and pages, the combobox keyboard, and commands for agents.

const commands: ReadonlyArray<CommandItem> = [
	{ id: "status", label: "Change status…", group: "Issue" },
	{ id: "status:todo", label: "Todo", parent: "status" },
	{ id: "status:done", label: "Done", parent: "status" },
	{ id: "assign", label: "Assign to…", group: "Issue", keywords: ["owner"] },
	{ id: "assign:ana", label: "Ana Lima", parent: "assign" },
	{ id: "archive", label: "Archive issue", group: "Issue", disabled: "Only admins can archive" },
	{ id: "delete", label: "Delete issue", group: "Issue", consequential: true },
	{ id: "go-inbox", label: "Go to inbox", group: "Navigation" },
]

const HostMessage = UiSchema.TaggedEnum({ Heard: { event: Schema.String } })

const Host = Html.component({
	name: "Host",
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ heard: [] }),
	update: { Heard: ($, { event }) => $.evolve({ heard: (h) => [...h, event] }) },
	view: (h, model) =>
		h.div.children(
			CommandMenu(h, {
				props: { commands, context: "ENG-12", trigger: "Search", agentId: "cmd" },
				onEmit: {
					RequestedCommand: ({ id }) => HostMessage.Heard({ event: `run:${id}` }),
					RequestedSearch: ({ query }) => HostMessage.Heard({ event: `search:${query}` }),
					RequestedOpen: () => HostMessage.Heard({ event: "opened" }),
					RequestedClose: () => HostMessage.Heard({ event: "closed" }),
				},
			}),
			h.output.children(model.heard.join(" ")),
		),
})

const key = (k: string) => ({ key: k, shift: false, ctrl: false, meta: false, alt: false })
const heard = (root: TestHost.TestRoot<any, any, any, any>) => Locator.textOf(root.get(Locator.tag("output")))
const active = (root: TestHost.TestRoot<any, any, any, any>) =>
	root.all(Locator.attr("role", "option")).find((n) => n.attrs?.["aria-selected"] === "true")
const input = (root: TestHost.TestRoot<any, any, any, any>) => root.get(Locator.attr("role", "combobox"))

describe("K-CMD", () => {
	it("lists a page's commands, and from the top reaches into pages under their group", () => {
		expect(shownCommands(commands, [], "").map((c) => c.command.id)).toEqual([
			"status",
			"assign",
			"archive",
			"delete",
			"go-inbox",
		])
		expect(shownCommands(commands, ["status"], "").map((c) => c.label)).toEqual(["Todo", "Done"])
		expect(shownCommands(commands, [], "done").map((c) => [c.label, c.group])).toEqual([
			["Change status › Done", "Issue"],
		])
		expect(shownCommands(commands, [], "owner").map((c) => c.command.id)).toEqual(["assign"])
		// a word of the label matching comes before a match on the group alone
		expect(
			shownCommands(commands, [], "issue")
				.map((c) => c.command.id)
				.slice(0, 2),
		).toEqual(["archive", "delete"])
	})

	it("renders only its trigger on the server; the dialog stays empty until opened", async () => {
		const html = await ssr(Host, {})
		expect(html).toMatch(/<button [^>]*aria-haspopup="dialog"/u)
		expect(html).toMatch(/<h2 [^>]*>Command menu<\/h2>/u)
		expect(html).not.toContain('role="listbox"')
	})

	it("opens, moves past disabled commands, opens a page, goes back, and runs one", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, {})
				yield* TestHost.settle
				Locator.fire(root.get(Locator.attr("aria-haspopup", "dialog")), "click", {})
				yield* TestHost.settle
				expect(heard(root)).toBe("opened")
				expect(input(root).attrs).toMatchObject({ "aria-expanded": "true" })
				expect(Locator.textOf(active(root)!)).toContain("Change status")
				Locator.fire(input(root), "keydown", key("ArrowDown"))
				Locator.fire(input(root), "keydown", key("ArrowDown"))
				yield* TestHost.settle
				// Archive is disabled: the second step lands on Delete
				expect(Locator.textOf(active(root)!)).toBe("Delete issue")
				Locator.fire(input(root), "keydown", key("ArrowUp"))
				Locator.fire(input(root), "keydown", key("ArrowUp"))
				Locator.fire(input(root), "keydown", key("Enter"))
				yield* TestHost.settle
				expect(root.all(Locator.attr("role", "option")).map((n) => Locator.textOf(n))).toEqual(["Todo", "Done"])
				Locator.fire(input(root), "keydown", key("Backspace"))
				yield* TestHost.settle
				expect(root.all(Locator.attr("role", "option"))).toHaveLength(5)
				Locator.fire(input(root), "input", { value: "inbox" })
				yield* TestHost.settle
				expect(input(root).attrs?.["aria-activedescendant"]).toContain("inbox")
				Locator.fire(input(root), "keydown", key("Enter"))
				yield* TestHost.settle
				expect(heard(root)).toBe("opened search:inbox run:go-inbox closed")
				expect(root.query(Locator.attr("role", "listbox"))).toBeUndefined()
			}),
		))

	it("lets agents run commands by id, refusing disabled ones and asking about destructive ones", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act, tool, root } = yield* withAgent(Host, {}, { allow: ["CommandMenu.*"] })
				const menu = yield* snapshot("cmd")
				expect(menu.state).toMatchObject({ open: false, context: "ENG-12" })
				const choices = (yield* tool("page_query")({ id: "cmd" })).choices.map((c: any) => c.label)
				expect(choices).toEqual([
					"Change status › Todo",
					"Change status › Done",
					"Assign to › Ana Lima",
					"Delete issue",
					"Go to inbox",
				])
				yield* act([{ id: "cmd", action: "ClickedCommand", input: { id: "status:done" } }])
				const page = yield* act([{ id: "cmd", action: "ClickedCommand", input: { id: "status" } }])
				expect(page.results[0].error).toContain("run one of those")
				const archived = yield* act([{ id: "cmd", action: "ClickedCommand", input: { id: "archive" } }])
				expect(archived.results[0].error).toBe("Only admins can archive")
				const deleted = yield* act([
					{
						id: "cmd",
						action: "ClickedCommand",
						input: { id: "delete" },
						target: { command: "Delete issue", context: "ENG-12" },
					},
				])
				expect(deleted.results[0].error).toContain("needs a person to confirm")
				yield* TestHost.settle
				expect(heard(root)).toBe("run:status:done")
			}),
		))
})

describe("K-CMD matching", () => {
	it("finds letters in order, at word starts first, and marks them", () => {
		expect(fuzzyMatch("Change status", "chst")?.ranges).toEqual([[0, 2], [7, 9]])
		expect(fuzzyMatch("Go to roadmap", "gtr")?.ranges).toEqual([[0, 1], [3, 4], [6, 7]])
		expect(fuzzyMatch("Go to inbox", "xyz")).toBeNull()
		// a whole substring beats scattered letters, and a word start beats the middle of a word
		expect(fuzzyMatch("Inbox", "inb")!.score).toBeGreaterThan(fuzzyMatch("Ignore new bugs", "inb")!.score)
		expect(fuzzyMatch("Open settings", "set")!.score).toBeGreaterThan(fuzzyMatch("Reset filters", "set")!.score)
		// letters in order inside a word match too, below any match at word starts
		expect(fuzzyMatch("Assign to…", "asgn")?.ranges).toEqual([[0, 2], [4, 6]])
		expect(fuzzyMatch("Change status", "chst")!.score).toBeGreaterThan(fuzzyMatch("Assign to…", "asgn")!.score)
		expect(fuzzyMatch("Go to inbox", "gozzz")).toBeNull()
		// letters strewn across words aren't a match, nor ones that start inside a word
		expect(fuzzyMatch("Mira Patel, Dana Ruiz", "lau")).toBeNull()
		expect(fuzzyMatch("Reassign", "sgn")).toBeNull()
		expect(fuzzyMatch("#launch-q3", "lau")).not.toBeNull()
	})

	it("ranks the best match first and leads with its group", () => {
		const shown = shownCommands(commands, [], "gin")
		expect(shown[0]?.command.id).toBe("go-inbox")
		expect(shown[0]?.group).toBe("Navigation")
		expect(shownCommands(commands, [], "ana")[0]?.label).toBe("Assign to › Ana Lima")
	})

	it("opens on recent commands, once each, skipping ones that can't run", () => {
		const shown = shownCommands(commands, [], "", ["status:done", "archive", "go-inbox", "missing", "status:done"])
		expect(shown.filter((c) => c.group === RECENT_GROUP).map((c) => c.label)).toEqual(["Change status › Done", "Go to inbox"])
		expect(shown.filter((c) => c.command.id === "go-inbox")).toHaveLength(1)
		// searching ignores recent and searches everything
		expect(shownCommands(commands, [], "inbox", ["go-inbox"]).map((c) => c.group)).toEqual(["Navigation"])
	})

	it("leads with the focused thing's commands, above Recent and while searching", () => {
		// the focused row's commands come last in the list, but lead the menu
		const focused: ReadonlyArray<CommandItem> = [
			...commands,
			{ id: "copy-link", label: "Copy link", group: "PAY-31 Refund double-charges" },
			{ id: "focus-status", label: "Change status…", group: "PAY-31 Refund double-charges" },
		]
		const opened = shownCommands(focused, [], "", ["go-inbox", "copy-link"], "PAY-31 Refund double-charges")
		expect(opened.map((c) => c.group).slice(0, 3)).toEqual(["PAY-31 Refund double-charges", "PAY-31 Refund double-charges", RECENT_GROUP])
		// a focused command isn't listed again under Recent
		expect(opened.filter((c) => c.command.id === "copy-link")).toHaveLength(1)
		// while searching, its matches still lead even when another group matches better
		expect(shownCommands(focused, [], "status", [], "PAY-31 Refund double-charges").map((c) => c.command.id).slice(0, 2)).toEqual(["focus-status", "status"])
		// no focus group: the order is as before
		expect(shownCommands(focused, [], "")[0]?.command.id).toBe("status")
	})
})
