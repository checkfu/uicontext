import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Block, type Block as BlockT, fromMarkdown, revision } from "../src/Blocks.ts"
import { agentRange, applyBlockType, Editor, EditorEvents, EditorMessage, type EditorProps, linkPages, menuItems, SeedBlockIds } from "../src/Editor.ts"
import { BlocksView } from "../src/EditorBlocks.ts"
import { run, serverHtml, ssr } from "./kit-harness.ts"
import { agentPage } from "./agent-harness.ts"

const ids = () => {
	let n = 0
	return () => {
		n += 1
		return `b${n}`
	}
}
const doc = fromMarkdown("# Plan\n\nHello world\n\n- [ ] Ship it", ids())
const props: EditorProps = {
	id: "page",
	label: "Page content",
	blocks: doc,
	mentions: true,
	mentionOptions: [{ kind: "person", id: "u1", label: "Ana Ruiz" }],
	commands: [{ id: "ai", label: "Ask AI", group: "AI", agent: true }],
	actions: [{ id: "ask-ai", label: "Ask AI", agent: true }],
}

const story = <A>(p: EditorProps, f: (s: Story.Steps<typeof Editor>) => A) =>
	Effect.runPromise(Effect.scoped(Effect.map(Story.make(Editor, p), (s) => f(s.resolve(SeedBlockIds, EditorMessage.CompletedSeedBlockIds({ seed: "t" }))))))

describe("K-EDITOR", () => {
	it("server-renders the blocks as plain elements, with the live editor waiting", async () => {
		const html = await ssr(Editor, {
			...props,
			blocks: [...doc, { id: "x", type: "paragraph", content: [{ text: "<script>alert(1)</script>", href: "javascript:alert(1)" }] }],
		})
		expect(html).toContain("<h2")
		expect(html).toContain("Hello world")
		expect(html).toMatch(/<input[^>]*type="checkbox"/u)
		expect(html).toContain('role="textbox"')
		expect(html).toContain('aria-label="Page content"')
		// content is text, never markup, and an unsafe link is no link
		expect(html).toContain("&lt;script&gt;")
		expect(html).not.toContain("javascript:")
		const readOnly = await ssr(Editor, { ...props, readOnly: true })
		expect(readOnly).not.toContain('contenteditable="true"')
		expect(readOnly).toContain("Ship it")
	})

	it("offers pages for a name typed as a link, and none for an address", () => {
		const options = [
			{ kind: "page", id: "spec", label: "Shared calendars spec", href: "/pages/spec", detail: "Product" },
			{ kind: "page", id: "road", label: "Roadmap", href: "/pages/road" },
			{ kind: "page", id: "nohref", label: "Spec notes" },
			{ kind: "person", id: "ana", label: "Ana Spec", href: "/people/ana" },
		]
		expect(linkPages(options, "spec").map((o) => o.id)).toEqual(["spec"])
		expect(linkPages(options, "road")[0]?.href).toBe("/pages/road")
		for (const address of ["", "example.com", "https://x.dev", "/pages/road", "mailto:a@b.c"]) expect(linkPages(options, address)).toEqual([])
	})

	it("renders read-only blocks with real links and numbered lists", async () => {
		const html = await serverHtml((h) =>
			BlocksView(h, { blocks: fromMarkdown("1. one\n2. two\n\nSee [docs](https://example.com)", ids()) }),
		)
		expect(html).toContain('data-number="2"')
		expect(html).toContain('href="https://example.com"')
	})

	it("renders runs of bulleted and numbered blocks as real lists", async () => {
		const html = await serverHtml((h) => BlocksView(h, { blocks: fromMarkdown("- a\n- b\n\n1. one\n2. two\n\nafter", ids()) }))
		expect(html).toMatch(/<ul[^>]*><li[^>]*>.*a.*<\/li><li[^>]*>.*b.*<\/li><\/ul>/su)
		expect(html).toMatch(/<ol[^>]*><li[^>]*data-number="1"[^>]*>.*one.*<\/li><li[^>]*data-number="2"[^>]*>.*two.*<\/li><\/ol>/su)
		expect(html).toMatch(/<\/ol><p/u)
	})

	it("narrows `@` to what's typed, best match first", () => {
		const people = { ...props, mentionOptions: [
			{ kind: "person" as const, id: "maya", label: "Maya Chen" },
			{ kind: "person" as const, id: "ana", label: "Ana Ruiz" },
		] }
		const labels = (query: string) => menuItems(people, { kind: "mention", block: "b2", from: 0, query })
			.map((i) => (i._tag === "Mention" ? i.option.label : ""))
		expect(labels("")).toEqual(["Maya Chen", "Ana Ruiz"])
		expect(labels("ana")).toEqual(["Ana Ruiz"])
		expect(labels("zzz")).toEqual([])
	})

	it("offers block types for `/` in groups, each heading once, filtered by what's typed", () => {
		const all = menuItems(props, { kind: "slash", block: "b2", from: 0, query: "" })
		const headings = all.map((i) => i.group).filter((g, i, gs) => gs[i - 1] !== g)
		expect(headings).toEqual(["Basic blocks", "AI", "Media", "Advanced"])
		expect(new Set(headings).size).toBe(headings.length)
		expect(all.filter((i) => i._tag === "Type")).toHaveLength(21)
		const heading = menuItems(props, { kind: "slash", block: "b2", from: 0, query: "h2" })
		expect(heading[0]).toMatchObject({ _tag: "Type", item: { type: "heading2" } })
		expect(heading[0]?._tag === "Type" && heading[0].item.toggle === true).toBe(false)
		const folding = menuItems(props, { kind: "slash", block: "b2", from: 0, query: "toggle h" })
		expect(folding[0]).toMatchObject({ _tag: "Type", item: { type: "heading1", toggle: true } })
		const limited = menuItems({ ...props, blockTypes: ["paragraph", "todo"] }, { kind: "slash", block: "b2", from: 0, query: "" })
		expect(limited.filter((i) => i._tag === "Type").map((i) => (i._tag === "Type" ? i.item.type : ""))).toEqual([
			"paragraph",
			"todo",
		])
	})

	it("turns an empty line into the chosen block, or adds the block below a line with text", () => {
		const blocks: ReadonlyArray<BlockT> = [{ id: "a", type: "paragraph", content: [{ text: "/quote" }] }]
		const turned = applyBlockType(blocks, { kind: "slash", block: "a", from: 0, query: "quote" }, "quote")
		expect(turned.blocks).toEqual([{ id: "a", type: "quote", content: [] }])
		const below = applyBlockType(
			[{ id: "a", type: "paragraph", content: [{ text: "Notes /h1" }] }],
			{ kind: "slash", block: "a", from: 6, query: "h1" },
			"heading1",
		)
		expect(below.blocks.map((b) => [b.type, b.content.map((i) => i.text).join("")])).toEqual([
			["paragraph", "Notes "],
			["heading1", ""],
		])
		expect(below.caret.block).toBe(below.blocks[1]!.id)
		const divider = applyBlockType(blocks, { kind: "slash", block: "a", from: 0, query: "quote" }, "divider")
		expect(divider.blocks.map((b) => b.type)).toEqual(["divider", "paragraph"])
		const toc = applyBlockType([{ id: "a", type: "paragraph", content: [{ text: "/toc" }] }], { kind: "slash", block: "a", from: 0, query: "toc" }, "toc")
		expect(toc.blocks.map((b) => [b.type, b.content.length])).toEqual([
			["toc", 0],
			["paragraph", 0],
		])
		expect(toc.caret.block).toBe(toc.blocks[1]!.id)
	})

	it("picks from the menu with the keyboard and asks the app for mentions", () =>
		story(props, (s) => {
			const line: BlockT = { id: "b2", type: "paragraph", content: [{ text: "Hello world /" }] }
			s.send(EditorMessage.Triggered({ trigger: { kind: "slash", block: "b2", from: 12, query: "" } }))
			s.send(EditorMessage.PressedMenuKey({ key: "ArrowDown" }))
			expect(s.model.active).toBe(1)
			s.send(EditorMessage.PressedMenuKey({ key: "Escape" }))
			expect(s.model.trigger).toBeNull()
			s.send(EditorMessage.Triggered({ trigger: { kind: "mention", block: "b2", from: 12, query: "an" } })).emitted(
				EditorEvents.RequestedQueryMention({ id: "page", query: "an" }),
			)
			expect(line.id).toBe("b2")
		}))

	it("inserts a picked mention and puts the caret after it", () =>
		story({ ...props, blocks: [{ id: "a", type: "paragraph", content: [{ text: "Ask @an" }] }] }, (s) => {
			s.send(EditorMessage.Triggered({ trigger: { kind: "mention", block: "a", from: 4, query: "an" } })).emitted(
				EditorEvents.RequestedQueryMention({ id: "page", query: "an" }),
			)
			s.send(EditorMessage.PressedMenuKey({ key: "Enter" })).emitted(
				EditorEvents.RequestedChange({
					id: "page",
					blocks: [
						{
							id: "a",
							type: "paragraph",
							content: [
								{ text: "Ask " },
								{ text: "Ana Ruiz", mention: { kind: "person", id: "u1", label: "Ana Ruiz" } },
								{ text: " " },
							],
						},
					],
				}),
			)
			expect(s.model.select?.range.anchor).toEqual({ block: "a", offset: 6 })
			expect(s.model.trigger).toBeNull()
		}))

	it("formats the selection from the toolbar, and hands the app its own actions", () =>
		story({ ...props, sync: { revision: 2 } }, (s) => {
			const range = { anchor: { block: "b2", offset: 6 }, focus: { block: "b2", offset: 11 } }
			s.send(EditorMessage.MovedSelection({ selection: range }))
			s.send(EditorMessage.ClickedMark({ mark: "bold" })).emitted(
				EditorEvents.RequestedChange({
					id: "page",
					blocks: [doc[0]!, { ...doc[1]!, content: [{ text: "Hello " }, { text: "world", marks: ["bold"] }] }, doc[2]!],
				}),
			)
			s.send(EditorMessage.ClickedAction({ action: "ask-ai" })).emitted(
				EditorEvents.RequestedAction({ id: "page", action: "ask-ai", range, text: "world", markdown: "world" }),
			)
			// an action the app didn't offer does nothing
			s.send(EditorMessage.ClickedAction({ action: "delete-everything" }))
		}))

	it("forwards a native edit's acknowledgement token without adding one to component edits", () =>
		story({ ...props, sync: { revision: 2 } }, (s) => {
			const change = { session: "native-editor", sequence: 7, revision: 2 }
			s.send(EditorMessage.EditedBlocks({ blocks: doc, selection: null, change })).emitted(
				EditorEvents.RequestedChange({ id: "page", blocks: doc, change }),
			)
		}))

	it("discards a native report queued before the parent replaced its revision", () => {
		const state = Story.start(Editor, { ...props, sync: { revision: 2 } }).resolve(SeedBlockIds, EditorMessage.CompletedSeedBlockIds({ seed: "t" }))
		state.send(EditorMessage.EditedBlocks({
			blocks: doc,
			selection: null,
			change: { session: "native-editor", sequence: 5, revision: 1 },
		}))
		expect(state.current.emitted).toEqual([])
	})
})

// A page that keeps the blocks, as an app would.
const PageMessage = UiSchema.TaggedEnum({ Edited: { blocks: Schema.Array(Block) } })
const Page = Html.component({ name: "Page", model: Schema.Struct({ blocks: Schema.Array(Block) }), message: PageMessage }).make({
	init: () => ({ blocks: doc }),
	update: { Edited: ($, { blocks }) => $.evolve({ blocks }) },
	view: (h, model) =>
		h.div.children(
			Editor(h, {
				props: { ...props, blocks: model.blocks },
				onEmit: {
					RequestedChange: ({ blocks }) => PageMessage.Edited({ blocks }),
					RequestedPickCommand: () => undefined,
					RequestedQueryMention: () => undefined,
					RequestedAction: () => undefined,
					RequestedOpenLink: () => undefined,
					RequestedOpenMention: () => undefined,
					RequestedOpenComment: () => undefined,
					Blurred: () => undefined,
					RequestedUpload: () => undefined,
					RequestedPressButton: () => undefined,
					RequestedMoveBlocks: () => undefined,
					RequestedCancelUpload: () => undefined,
					RequestedRetryUpload: () => undefined,
				},
			}),
			h.output.children(`blocks=${model.blocks.length}`),
		),
})

describe("K-EDITOR's agent contract", () => {
	it("reads the document as Markdown, adds to it, and deletes only against the revision it read", () =>
		run(
			Effect.gen(function* () {
				const page = yield* agentPage(Page, {}, ["Editor.*"])
				const snapshot = yield* page.snapshot()
				expect(snapshot.components[0]).toMatchObject({
					id: "editor:page",
					state: { readOnly: false, blocks: 3, markdown: "# Plan\n\nHello world\n\n- [ ] Ship it", revision: revision(doc) },
				})
				const choices = yield* page.query("editor:page")
				expect(JSON.stringify(choices)).toContain("todo: Ship it")
				const added = yield* page.act({ id: "editor:page", action: "AgentInserted", input: { after: null, markdown: "Added by an agent" } })
				expect(added.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect(page.root.text()).toContain("blocks=4")
				const stale = yield* page.act({ id: "editor:page", action: "AgentDeleted", input: { block: "b1" }, target: { revision: revision(doc) } })
				expect(stale.results[0].error).toContain("changed since your snapshot")
				const now = (yield* page.snapshot()).components[0].state.revision
				const deleted = yield* page.act({ id: "editor:page", action: "AgentDeleted", input: { block: "b1" }, target: { revision: now } })
				expect(deleted.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect(page.root.text()).toContain("blocks=3")
				const checked = yield* page.act({ id: "editor:page", action: "AgentChecked", input: { block: "b3", checked: true } })
				expect(checked.results[0].error).toBeUndefined()
				const wrong = yield* page.act({ id: "editor:page", action: "AgentChecked", input: { block: "b2", checked: true } })
				expect(wrong.results[0].error).toContain("isn't a to-do")
			}),
		))
})

// A page whose toolbar has Ask AI and a consequential Share, recording what the app was asked.
const ShareMessage = UiSchema.TaggedEnum({ Asked: { action: Schema.String, text: Schema.String } })
const SharePage = Html.component({ name: "SharePage", model: Schema.Struct({ asked: Schema.String }), message: ShareMessage }).make({
	init: () => ({ asked: "" }),
	update: { Asked: ($, { action, text }) => $.evolve({ asked: `${action}:${text}` }) },
	view: (h, model) =>
		h.div.children(
			Editor(h, {
				props: {
					...props,
					actions: [
						{ id: "ask-ai", label: "Ask AI", agent: true },
						{ id: "share", label: "Share quote", consequential: true },
					],
				},
				onEmit: {
					RequestedChange: () => undefined,
					RequestedPickCommand: () => undefined,
					RequestedQueryMention: () => undefined,
					RequestedAction: ({ action, text }) => ShareMessage.Asked({ action, text }),
					RequestedOpenLink: () => undefined,
					RequestedOpenMention: () => undefined,
					RequestedOpenComment: () => undefined,
					Blurred: () => undefined,
					RequestedUpload: () => undefined,
					RequestedPressButton: () => undefined,
					RequestedMoveBlocks: () => undefined,
					RequestedCancelUpload: () => undefined,
					RequestedRetryUpload: () => undefined,
				},
			}),
			h.output.children(`asked=${model.asked}`),
		),
})

describe("K-EDITOR's selection actions for agents", () => {
	it("names a range by whole blocks or by text in one block", () => {
		expect(agentRange(doc, ["b2"], "world")).toEqual({ anchor: { block: "b2", offset: 6 }, focus: { block: "b2", offset: 11 } })
		expect(agentRange(doc, ["b2", "b1"])).toEqual({ anchor: { block: "b1", offset: 0 }, focus: { block: "b2", offset: 11 } })
		expect(agentRange(doc, ["nope"])).toBe("No block nope.")
		expect(agentRange(doc, ["b2"], "absent")).toContain("isn't in block b2")
		expect(agentRange(doc, ["b1", "b2"], "world")).toContain("Name one block")
		expect(agentRange(doc, [])).toContain("at least one")
	})

	it("selects the range, puts it back in the page, and asks the app as the toolbar does", () =>
		story(props, (s) => {
			s.send(EditorMessage.AgentRanSelectionAction({ action: "ask-ai", blocks: ["b2"], text: "world" })).emitted(
				EditorEvents.RequestedAction({
					id: "page",
					action: "ask-ai",
					range: { anchor: { block: "b2", offset: 6 }, focus: { block: "b2", offset: 11 } },
					text: "world",
					markdown: "world",
				}),
			)
			expect(s.model.selection).toEqual({ anchor: { block: "b2", offset: 6 }, focus: { block: "b2", offset: 11 } })
			expect(s.model.select?.range).toEqual(s.model.selection)
			// an action the app didn't offer, or text that isn't there, does nothing
			s.send(EditorMessage.AgentRanSelectionAction({ action: "delete", blocks: ["b2"] }))
			s.send(EditorMessage.AgentRanSelectionAction({ action: "ask-ai", blocks: ["b2"], text: "absent" }))
		}))

	it("runs a plain action directly, and a consequential one only against the revision read", () =>
		run(
			Effect.gen(function* () {
				const page = yield* agentPage(SharePage, {}, ["Editor.*"])
				const snapshot = yield* page.snapshot()
				expect(snapshot.components[0].state.selectionActions).toEqual(["ask-ai", "share"])
				const asked = yield* page.act({ id: "editor:page", action: "AgentRanSelectionAction", input: { action: "ask-ai", blocks: ["b2"], text: "Hello" } })
				expect(asked.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect(page.root.text()).toContain("asked=ask-ai:Hello")
				const missing = yield* page.act({ id: "editor:page", action: "AgentRanSelectionAction", input: { action: "ask-ai", blocks: ["b9"] } })
				expect(missing.results[0].error).toContain("No block b9")
				const unnamed = yield* page.act({ id: "editor:page", action: "AgentRanSelectionAction", input: { action: "share", blocks: ["b1"] } })
				expect(unnamed.results[0].error).toBeDefined()
				const shared = yield* page.act({
					id: "editor:page",
					action: "AgentRanSelectionAction",
					input: { action: "share", blocks: ["b1"] },
					target: { revision: revision(doc) },
				})
				expect(shared.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect(page.root.text()).toContain("asked=share:Plan")
			}),
		))
})
