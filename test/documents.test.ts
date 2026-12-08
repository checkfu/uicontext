import { Effect } from "effect"
import { HtmlCommand } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import {
	type Block,
	colorBlocks,
	deleteBlocks,
	duplicateBlocks,
	insertBlocks,
	insertDatabase,
	insertEmbed,
	mediaSrc,
	moveBlocks,
	moveBlocksTo,
	setTypes,
	syncBlocks,
	syncedRuns,
	toMarkdown,
	updateBlock,
	withChildren,
	withSynced,
} from "../src/Blocks.ts"
import { foldTrail } from "../src/Breadcrumbs.ts"
import { searchFound } from "../src/Menu.core.ts"
import { blockMenuEntries, Editor, EditorEvents, EditorMessage, type EditorProps, fuzzyIndexes, fuzzyScore, menuItems, SeedBlockIds } from "../src/Editor.ts"
import { ancestorsOf, dropMove, dropPlace, movePage, moveProblem, PageTree, PageTreeEvents, PageTreeMessage, sectionOf, trailOf, type TreePage } from "../src/PageTree.ts"
import { coverOf } from "../src/PageTitle.ts"

// Documents: moving whole blocks, the block menu, the `/` menu's matching, and moves in the page tree.

const line = (id: string, text: string, indent = 0, type: Block["type"] = "paragraph"): Block => ({
	id,
	type,
	content: [{ text }],
	...(indent > 0 ? { indent } : {}),
})
const ids = (blocks: ReadonlyArray<Block>) => blocks.map((b) => (b.indent === undefined ? b.id : `${b.id}>${b.indent}`))

// a, b (with b1 and b2 nested under it), c
const doc: ReadonlyArray<Block> = [line("a", "A"), line("b", "B", 0, "toggle"), line("b1", "B1", 1), line("b2", "B2", 1), line("c", "C")]

describe("whole blocks", () => {
	it("moves a block with what's nested under it, past the block above or below", () => {
		expect(ids(moveBlocks(doc, ["b"], -1))).toEqual(["b", "b1>1", "b2>1", "a", "c"])
		expect(ids(moveBlocks(doc, ["b"], 1))).toEqual(["a", "c", "b", "b1>1", "b2>1"])
		// a nested block steps past its sibling, inside its parent
		expect(ids(moveBlocks(doc, ["b2"], -1))).toEqual(["a", "b", "b2>1", "b1>1", "c"])
		// at the edges nothing moves
		expect(moveBlocks(doc, ["a"], -1)).toBe(doc)
		expect(moveBlocks(doc, ["c"], 1)).toBe(doc)
		// the first nested block leaves its parent and nests under the block above it
		expect(ids(moveBlocks(doc, ["b1"], -1))).toEqual(["a", "b1>1", "b", "b2>1", "c"])
	})

	it("moves blocks to a drop place, and a drop inside what moves changes nothing", () => {
		expect(ids(moveBlocksTo(doc, ["c"], "a"))).toEqual(["c", "a", "b", "b1>1", "b2>1"])
		expect(ids(moveBlocksTo(doc, ["a"], null))).toEqual(["b", "b1>1", "b2>1", "c", "a"])
		expect(moveBlocksTo(doc, ["b"], "c")).toBe(doc)
		expect(moveBlocksTo(doc, ["b"], "b1")).toBe(doc)
		expect(moveBlocksTo(doc, ["b"], "b")).toBe(doc)
		// several chosen blocks move as one span
		expect(ids(moveBlocksTo(doc, ["a", "b"], null))).toEqual(["c", "a", "b", "b1>1", "b2>1"])
	})

	it("duplicates and deletes blocks with their children, and keeps one line", () => {
		let n = 0
		const copy = duplicateBlocks(doc, ["b"], () => `n${++n}`)
		expect(ids(copy.blocks)).toEqual(["a", "b", "b1>1", "b2>1", "n1", "n2>1", "n3>1", "c"])
		expect(copy.ids).toEqual(["n1", "n2", "n3"])
		expect(withChildren(doc, ["b"])).toEqual(["b", "b1", "b2"])
		expect(ids(deleteBlocks(doc, ["b"]))).toEqual(["a", "c"])
		expect(deleteBlocks([line("a", "A")], ["a"], () => "fresh")).toEqual([{ id: "fresh", type: "paragraph", content: [] }])
	})

	it("turns blocks into a type and colors them, leaving dividers alone", () => {
		const mixed = [...doc, { id: "d", type: "divider" as const, content: [] }]
		const turned = setTypes(mixed, ["a", "d"], "heading2")
		expect(turned.map((b) => b.type)).toEqual(["heading2", "toggle", "paragraph", "paragraph", "paragraph", "divider"])
		const colored = colorBlocks(doc, ["a", "c"], "blue")
		expect(colored.filter((b) => b.color === "blue").map((b) => b.id)).toEqual(["a", "c"])
		expect(updateBlock(colored, "a", { color: undefined })[0]).toEqual(line("a", "A"))
	})

	it("puts a database in place of an empty line, or after a line with text", () => {
		let n = 0
		const make = () => `x${++n}`
		const embed = { kind: "database", id: "tasks", title: "Tasks" }
		const empty = insertDatabase([line("a", "A"), { id: "e", type: "paragraph", content: [] }], "e", embed, make)
		expect(empty.blocks.map((b) => b.type)).toEqual(["paragraph", "database", "paragraph"])
		const after = insertDatabase([line("a", "A")], "a", embed, make)
		expect(after.blocks.map((b) => b.type)).toEqual(["paragraph", "database", "paragraph"])
		expect(after.caret.block).toBe(after.blocks[2]!.id)
		expect(toMarkdown(after.blocks)).toContain("Tasks")
	})

	it("puts a file or a bookmark in as an embed, and plays only safe media addresses", () => {
		let n = 0
		const make = () => `y${++n}`
		const video = { kind: "file", id: "f-1", title: "Demo.mp4", detail: "2 MB", href: "/api/files/p/f-1", media: "video" as const }
		const placed = insertEmbed([line("a", "A"), { id: "e", type: "paragraph", content: [] }], "e", video, make)
		expect(placed.blocks.map((b) => b.type)).toEqual(["paragraph", "embed", "paragraph"])
		expect(placed.blocks[1]!.embed).toEqual(video)
		expect(placed.caret.block).toBe(placed.blocks[2]!.id)
		expect(toMarkdown(placed.blocks)).toContain("[Demo.mp4](/api/files/p/f-1)")
		expect(mediaSrc("/api/files/p/f-1")).toBe("/api/files/p/f-1")
		expect(mediaSrc("https://example.com/a.mp4")).toBe("https://example.com/a.mp4")
		expect(mediaSrc("javascript:alert(1)")).toBeUndefined()
		expect(mediaSrc("//evil.example/a.mp4")).toBeUndefined()
		expect(mediaSrc("data:video/mp4;base64,AAAA")).toBeUndefined()
	})
})

const props: EditorProps = { id: "page", label: "Page", blocks: doc, blockLink: "https://example.com/page" }
const story = <A>(p: EditorProps, f: (s: Story.Steps<typeof Editor>) => A) => Effect.runPromise(Effect.scoped(Effect.map(Story.make(Editor, p), (s) => f(s.resolve(SeedBlockIds, EditorMessage.CompletedSeedBlockIds({ seed: "t" }))))))

describe("the block menu and the `/` menu", () => {
	it("offers turn into, color, duplicate, copy link, move and delete for the blocks it acts on", () => {
		const entries = blockMenuEntries(props, ["a"])
		expect(entries.flatMap((e) => ("value" in e && e.value !== null ? [e.value] : []))).toEqual([
			"turn",
			"color",
			"duplicate",
			"copy-link",
			"move-up",
			"move-down",
			"delete",
		])
		const many = blockMenuEntries(props, ["a", "c"])
		expect(many.some((e) => e._tag === "Item" && e.value === "copy-link")).toBe(false)
		expect(many.find((e) => e._tag === "Item" && e.value === "delete")).toMatchObject({ label: "Delete 2 blocks" })
	})

	it("finds actions and the choices inside Turn into and Color from its search field", () => {
		const entries = blockMenuEntries({ ...props, actions: [{ id: "comment", label: "Comment" }] }, ["a"])
		const labels = (query: string) =>
			searchFound(entries, query).flatMap((e) => (e._tag === "Radio" ? e.options.map((o) => `${e.label} › ${o.label}`) : "label" in e ? [e.label] : []))
		expect(labels("dup")).toEqual(["Duplicate"])
		expect(labels("head")).toEqual(["Turn into › Heading 1", "Turn into › Heading 2", "Turn into › Heading 3"])
		expect(labels("orange")).toEqual(["Color › Orange"])
		expect(labels("comm")).toEqual(["Comment"])
		expect(entries.find((e) => e._tag === "Item" && e.value === "action:comment")).toMatchObject({ shortcut: "mod+shift+m" })
		expect(labels("zzz")).toEqual([])
	})

	it("acts on the chosen blocks from the handle's menu", () =>
		story(props, (s) => {
			s.send(EditorMessage.HoveredBlock({ block: "b" }))
			s.send(EditorMessage.PickedBlocks({ blocks: ["b", "c"] }))
			s.send(EditorMessage.PickedBlockAction({ value: "move-up" })).emitted(
				EditorEvents.RequestedChange({ id: "page", blocks: [doc[1]!, doc[2]!, doc[3]!, doc[4]!, doc[0]!] }),
			)
			s.send(EditorMessage.HoveredBlock({ block: "a" }))
			s.send(EditorMessage.PickedBlockOption({ group: "color", value: "red" })).emitted(
				EditorEvents.RequestedChange({ id: "page", blocks: [{ ...doc[0]!, color: "red" }, ...doc.slice(1)] }),
			)
		}))

	it("matches loosely, best first, and marks the letters it matched", () => {
		expect(fuzzyIndexes("bl", "Bulleted list")).toEqual([0, 9])
		expect(fuzzyIndexes("xq", "Quote")).toBeNull()
		expect(fuzzyScore("bl", "Bulleted list", [])).toBeGreaterThan(fuzzyScore("bl", "Quote", ["blockquote"]))
		const items = menuItems(props, { kind: "slash", block: "a", from: 0, query: "tdo" })
		expect(items[0]).toMatchObject({ _tag: "Type", item: { type: "todo" } })
		const bl = menuItems(props, { kind: "slash", block: "a", from: 0, query: "bl" })
		expect(bl[0]).toMatchObject({ _tag: "Type", item: { type: "bulleted" }, match: [0, 9] })
	})

	it("picks from the document the person sees, even before the app has sent the typing back", () =>
		story({ ...props, blocks: [line("x", "")] }, (s) => {
			// the app still holds an empty line; the Mount has "/bl" in it, and Enter comes with it
			s.send(EditorMessage.Triggered({ trigger: { kind: "slash", block: "x", from: 0, query: "bl" } }))
			s.send(EditorMessage.PressedMenuKey({ key: "Enter", blocks: [line("x", "/bl")] })).emitted(
				EditorEvents.RequestedChange({ id: "page", blocks: [{ id: "x", type: "bulleted", content: [] }] }),
			)
			// nothing matches: Enter makes the new line the person pressed it for
			s.send(EditorMessage.Triggered({ trigger: { kind: "slash", block: "x", from: 0, query: "zzz" } }))
			s.send(EditorMessage.PressedMenuKey({ key: "Enter", blocks: [line("x", "/zzz")] }))
			const made = s.current.emitted[0]
			expect(made?._tag === "RequestedChange" ? made.blocks.map((b) => b.content.map((i) => i.text).join("")) : []).toEqual(["/zzz", ""])
			s.emitted(made!)
			expect(s.model.trigger).toBeNull()
			expect(s.model.select?.range.anchor.offset).toBe(0)
			expect(s.model.select?.range.anchor.block).not.toBe("x")
		}))

	it("shows the items picked lately first, under Recent, until something is typed", () => {
		const items = menuItems(props, { kind: "slash", block: "a", from: 0, query: "" }, ["t:todo", "t:quote"])
		expect(items.slice(0, 2).map((i) => [i.group, i.key])).toEqual([
			["Recent", "r:t:todo"],
			["Recent", "r:t:quote"],
		])
		expect(menuItems(props, { kind: "slash", block: "a", from: 0, query: "q" }, ["t:todo"]).some((i) => i.group === "Recent")).toBe(false)
	})

	it("offers only pages after `[[`", () => {
		const p: EditorProps = {
			...props,
			mentions: true,
			mentionOptions: [
				{ kind: "person", id: "u1", label: "Ana Ruiz" },
				{ kind: "page", id: "p1", label: "Roadmap", icon: "🧭" },
			],
		}
		expect(menuItems(p, { kind: "page", block: "a", from: 1, query: "" }).map((i) => i.key)).toEqual(["page:p1"])
		expect(menuItems(p, { kind: "mention", block: "a", from: 1, query: "" })).toHaveLength(2)
	})
})

// Product: Spec, Research (with Interview inside); Design; Private: Notes
const pages: ReadonlyArray<TreePage> = [
	{ id: "product", title: "Product", section: "workspace" },
	{ id: "spec", title: "Spec", parent: "product" },
	{ id: "research", title: "Research", parent: "product" },
	{ id: "interview", title: "Interview", parent: "research" },
	{ id: "design", title: "Design", section: "workspace" },
	{ id: "notes", title: "Notes", section: "private" },
]
const order = (list: ReadonlyArray<TreePage>) => list.map((p) => `${p.id}@${p.parent ?? p.section}`)

describe("page tree moves", () => {
	it("moves a page into another, before a sibling, or to the top of a section", () => {
		expect(order(movePage(pages, { page: "design", parent: "product", section: "workspace", before: "spec" }))).toEqual([
			"product@workspace",
			"design@product",
			"spec@product",
			"research@product",
			"interview@research",
			"notes@private",
		])
		// last among its new siblings
		expect(order(movePage(pages, { page: "spec", parent: "research", section: "workspace", before: null }))).toContain("spec@research")
		const toPrivate = movePage(pages, { page: "research", parent: null, section: "private", before: null })
		expect(order(toPrivate)).toEqual(["product@workspace", "spec@product", "interview@research", "design@workspace", "notes@private", "research@private"])
		// its subpages go with it
		expect(sectionOf(toPrivate, "interview")).toBe("private")
	})

	it("refuses a move into the page itself or below it", () => {
		expect(moveProblem(pages, { page: "product", parent: "interview", section: "workspace", before: null })).toBe("A page can't go inside itself.")
		expect(movePage(pages, { page: "product", parent: "product", section: "workspace", before: null })).toBe(pages)
		expect(moveProblem(pages, { page: "spec", parent: "product", section: "workspace", before: "design" })).toBe("Design isn't there.")
	})

	it("turns a drop on a row's edge or middle into a move", () => {
		expect(dropPlace(2, 30)).toBe("before")
		expect(dropPlace(15, 30)).toBe("inside")
		expect(dropPlace(28, 30)).toBe("after")
		expect(dropMove(pages, "design", "spec", "before")).toEqual({ page: "design", parent: "product", section: "workspace", before: "spec" })
		expect(dropMove(pages, "design", "spec", "after")).toEqual({ page: "design", parent: "product", section: "workspace", before: "research" })
		expect(dropMove(pages, "design", "research", "after")).toEqual({ page: "design", parent: "product", section: "workspace", before: null })
		expect(dropMove(pages, "notes", "research", "inside")).toEqual({ page: "notes", parent: "research", section: "workspace", before: null })
	})

	it("gives breadcrumbs the trail the tree shows, folding the middle of a long one", () => {
		expect(ancestorsOf(pages, "interview")).toEqual(["research", "product"])
		expect(trailOf(pages, "interview").map((c) => c.label)).toEqual(["Product", "Research", "Interview"])
		expect(foldTrail([1, 2, 3, 4, 5, 6], 4)).toEqual([1, null, 5, 6])
		expect(foldTrail([1, 2, 3], 4)).toEqual([1, 2, 3])
	})

	it("asks to move by keyboard and to rename in place", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.map(Story.make(PageTree, { label: "Pages", pages, current: "spec" }), (s) => {
					s.send(PageTreeMessage.PressedRowKey({ key: "workspace:product/research", press: "Alt+ArrowUp" })).emitted(
						PageTreeEvents.RequestedMove({ page: "research", parent: "product", section: "workspace", before: "spec" }),
					)
					s.send(PageTreeMessage.PressedRowKey({ key: "workspace:product/spec", press: "F2" }))
					s.resolve(HtmlCommand.Select, { found: true })
					expect(s.model.renaming).toEqual({ key: "workspace:product/spec", draft: "Spec" })
					s.send(PageTreeMessage.UpdatedRename({ value: "Shared docs spec" }))
					s.send(PageTreeMessage.PressedRenameKey({ press: "Enter" })).emitted(PageTreeEvents.RequestedRename({ page: "spec", title: "Shared docs spec" }))
					s.resolve(HtmlCommand.Focus, { found: true })
					expect(s.model.renaming).toBeNull()
				}),
			),
		))
})

describe("page title", () => {
	it("reads covers as gradients or images, and nothing else", () => {
		expect(coverOf("gradient:dusk")).toEqual({ gradient: "dusk" })
		expect(coverOf("gradient:nope")).toBeNull()
		expect(coverOf("https://example.com/a.jpg")).toEqual({ src: "https://example.com/a.jpg" })
		expect(coverOf("javascript:alert(1)")).toBeNull()
	})
})

describe("synced blocks", () => {
	const line = (id: string, text: string, synced?: string) => ({ id, type: "paragraph" as const, content: [{ text }], ...(synced === undefined ? {} : { synced }) })

	it("finds each synced block's run, takes its content from elsewhere, and syncs or unsyncs whole runs", () => {
		const page = [line("a", "intro"), line("b", "one", "s"), line("c", "two", "s"), line("d", "after")]
		expect(syncedRuns(page)).toEqual([{ id: "s", start: 1, end: 3 }])
		expect(withSynced(page, { s: [line("x", "new", "s")] }).map((b) => b.content[0]!.text)).toEqual(["intro", "new", "after"])
		expect(syncBlocks(page, ["b"], undefined).some((b) => b.synced !== undefined)).toBe(false)
		expect(syncBlocks(page, ["d"], "t").at(-1)?.synced).toBe("t")
		const placed = insertBlocks([line("e", "")], "e", [line("b", "one", "s")], (() => { let n = 0; return () => `n${n++}` })())
		expect(placed.blocks.map((b) => [b.id, b.synced])).toEqual([["n0", "s"], ["n1", undefined]])
	})

	it("offers Sync, or Unsync on a synced block, when the app keeps them", () => {
		const blocks = [line("a", "one"), line("b", "two", "s")]
		const values = (targets: ReadonlyArray<string>) => blockMenuEntries({ id: "e", label: "Body", blocks, syncs: true }, targets).flatMap((e) => ("value" in e ? [e.value] : []))
		expect(values(["a"])).toContain("sync")
		expect(values(["b"])).toContain("unsync")
		expect(blockMenuEntries({ id: "e", label: "Body", blocks }, ["a"]).some((e) => "value" in e && e.value === "sync")).toBe(false)
	})
})
