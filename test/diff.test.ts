import { UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
	applyDecisions,
	ChangedFiles,
	ChangedFilesEvents,
	ChangedFilesMessage,
	computeDiff,
	Decision,
	DIFF_PAGE,
	diff,
	Diff,
	DiffEvents,
	DiffMessage,
	diffLines,
	diffWords,
	fileTree,
	hunks,
	InlineDiff,
	visibleRows,
} from "../src/Diff.ts"
import { agentPage, renderHtml, run, serverHtml } from "./kitHarness.ts"

const before = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m"].join("\n")
const after = ["a", "B", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n"].join("\n")

describe("K-DIFF's algorithm", () => {
	it("finds a shortest edit script that rebuilds both sides", () => {
		const a = "the quick brown fox".split("")
		const b = "the quack brown box!".split("")
		const changes = diff(a, b)
		expect(changes.filter((c) => c.op !== "insert").map((c) => c.value).join("")).toBe(a.join(""))
		expect(changes.filter((c) => c.op !== "delete").map((c) => c.value).join("")).toBe(b.join(""))
		expect(changes.filter((c) => c.op !== "equal")).toHaveLength(5)
		expect(diff([], ["x"])).toEqual([{ op: "insert", value: "x" }])
		expect(diff(["x"], [])).toEqual([{ op: "delete", value: "x" }])
	})

	it("compares words inside a changed line", () => {
		expect(diffWords("Ship it on Thursday.", "Ship it on Friday.")).toEqual([
			{ op: "equal", value: "Ship it on " },
			{ op: "delete", value: "Thursday" },
			{ op: "insert", value: "Friday" },
			{ op: "equal", value: "." },
		])
		const lines = diffLines("const x = 1\nkeep", "const x = 2\nkeep")
		expect(lines[0]).toMatchObject({ op: "delete", before: 1, words: [{ op: "equal" }, { op: "delete", value: "1" }] })
		expect(lines[1]).toMatchObject({ op: "insert", after: 1 })
		expect(lines[2]).toMatchObject({ op: "equal", before: 2, after: 2 })
	})

	it("groups changes into hunks keyed by their start lines, with context", () => {
		const result = hunks(diffLines(before, after), 2)
		expect(result.map((h) => h.key)).toEqual(["1-1", "11-11"])
		expect(result[0]).toMatchObject({ added: 1, removed: 1 })
		expect(result[1]).toMatchObject({ added: 2, removed: 1 })
		// close changes share one hunk
		expect(hunks(diffLines(before, after), 6)).toHaveLength(1)
	})

	it("round-trips line endings, including newline-only decisions", () => {
		for (const [before, after] of [["x\n", "x"], ["x", "x\n"], ["a\r\nb\r\n", "a\nb\n"], ["", "\n"]] as const) {
			const [hunk] = hunks(diffLines(before, after))
			expect(hunk).toBeDefined()
			expect(applyDecisions(before, after, { [hunk!.key]: "accepted" })).toBe(after)
			expect(applyDecisions(before, after, { [hunk!.key]: "rejected" })).toBe(before)
			expect(applyDecisions(before, before, {})).toBe(before)
		}
	})

	it("applies per-hunk decisions", () => {
		expect(applyDecisions(before, after, { "1-1": "accepted", "11-11": "rejected" }, "accepted", 2)).toBe(
			after.replace("\nn", ""),
		)
		expect(applyDecisions(before, after, {}, "rejected", 2)).toBe(before)
		expect(applyDecisions(before, after, {}, "accepted", 2)).toBe(after)
	})
})

describe("K-DIFF", () => {
	it("server-renders removed text as <del> and added text as <ins>, with numbers for code", async () => {
		const html = await renderHtml(Diff, { id: "d", before: "let a = 1", after: "let a = 2", title: "main.ts" })
		expect(html).toContain("<del")
		expect(html).toContain("<ins")
		expect(html).toContain('aria-label="main.ts"')
		expect(html).toContain('aria-label="1 added"')
		const same = await renderHtml(Diff, { id: "d", before: "x", after: "x" })
		expect(same).toContain("No changes.")
		const inline = await serverHtml((h) => InlineDiff(h, { before: "a calm page", after: "a quiet page" }))
		expect(inline).toMatch(/<del[^>]*>calm<\/del><ins[^>]*>quiet<\/ins>/u)
	})

	it("asks the app to accept or reject a hunk, only while decisions are open", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(Diff, { id: "d", before, after, perHunk: true, context: 2 })
					s.send(DiffMessage.ClickedAccept({ hunk: "1-1" })).emitted(
						DiffEvents.RequestedDecide({ id: "d", hunk: "1-1", decision: "accepted" }),
					)
					s.send(DiffMessage.ClickedAccept({ hunk: "nope" }))
					s.send(DiffMessage.ClickedRejectAll()).emitted(DiffEvents.RequestedDecideAll({ id: "d", decision: "rejected" }))
					s.send(DiffMessage.ClickedExpand({ gap: 1 }))
					expect(s.model.revealed["1"]?.start).toBeGreaterThan(1000)
					const stale = yield* Story.make(Diff, { id: "d", before, after, perHunk: true, stale: true })
					stale.send(DiffMessage.ClickedAccept({ hunk: "1-1" }))
				}),
			),
		))
})

const PageMessage = UiSchema.TaggedEnum({ Decided: { hunk: Schema.String, decision: Decision } })
const page = (final: boolean) =>
	Html.component({
		name: "Page",
		model: Schema.Struct({ decisions: Schema.Record(Schema.String, Decision) }),
		message: PageMessage,
	}).make({
		init: () => ({ decisions: {} }),
		update: { Decided: ($, { hunk, decision }) => $.evolve({ decisions: (d) => ({ ...d, [hunk]: decision }) }) },
		view: (h, model) =>
			h.div.children(
				Diff(h, {
					props: { id: "change", before, after, perHunk: true, context: 2, decisions: model.decisions, final },
					onEmit: { RequestedDecide: ({ hunk, decision }) => PageMessage.Decided({ hunk, decision }), RequestedDecideAll: () => undefined, RequestedComment: () => undefined, RequestedOpenComment: () => undefined, RequestedFold: () => undefined, RequestedViewed: () => undefined, RequestedOpen: () => undefined },
				}),
			),
	})

describe("K-DIFF's agent contract", () => {
	it("lists the hunks and decides one, waiting for the app's decision", () =>
		run(
			Effect.gen(function* () {
				const p = yield* agentPage(page(false), {}, ["Diff.*"])
				const snapshot = yield* p.snapshot()
				expect(snapshot.components[0].state.hunks[0]).toMatchObject({ key: "1-1", added: 1, removed: 1, decision: null })
				const done = yield* p.act({ id: "diff:change", action: "ClickedAccept", input: { hunk: "1-1" } })
				expect(done.results[0].error).toBeUndefined()
				const wrong = yield* p.act({ id: "diff:change", action: "ClickedAccept", input: { hunk: "9-9" } })
				expect(wrong.results[0].error).toContain("No change 9-9")
			}),
		))

	it("makes decisions consequential when they apply for real", () =>
		run(
			Effect.gen(function* () {
				const p = yield* agentPage(page(true), {}, ["Diff.*"])
				const snapshot = yield* p.snapshot()
				expect(snapshot.components[0].actions[0]).toMatchObject({ name: "ClickedAccept", consequential: true })
				const stale = yield* p.act({
					id: "diff:change",
					action: "ClickedAccept",
					input: { hunk: "1-1" },
					target: { id: "change", decisions: { "1-1": "rejected" } },
				})
				expect(stale.results[0].error).toContain("changed since your snapshot")
				const ok = yield* p.act({ id: "diff:change", action: "ClickedAccept", input: { hunk: "1-1" }, target: { id: "change", decisions: {} } })
				expect(ok.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect((yield* p.snapshot()).components[0].state.decisions).toEqual({ "1-1": "accepted" })
			}),
		))
})

describe("K-DIFF at scale", () => {
	const long = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join("\n")

	it("diffs a long file with a small edit, or with every line changed, quickly and correctly", () => {
		const before = long(5000, (i) => `const value${i} = compute(${i})`)
		const edited = before.replace("value2500 ", "value2500b ")
		let t = performance.now()
		const one = diffLines(before, edited)
		expect(one.filter((l) => l.op !== "equal")).toHaveLength(2)
		expect(performance.now() - t).toBeLessThan(2000)
		t = performance.now()
		const all = diffLines(before, long(5000, (i) => `let other${i} = 0`))
		expect(all.filter((l) => l.op === "delete")).toHaveLength(5000)
		expect(performance.now() - t).toBeLessThan(8000)
		// matching the common start and end keeps the edit script exact
		const changes = diff([1, 2, 3, 4, 5], [1, 2, 9, 4, 5])
		expect(changes.map((c) => c.op)).toEqual(["equal", "equal", "delete", "insert", "equal", "equal"])
	})

	it("keeps a recent result instead of diffing again", () => {
		const a = computeDiff("x\ny", "x\nz")
		expect(computeDiff("x\ny", "x\nz")).toBe(a)
	})

	it("draws 500 lines, then more on request, and waits to diff a very large file", async () => {
		const after = long(1200, (i) => `row ${i}`)
		const html = await renderHtml(Diff, { id: "big", before: "", after })
		expect(html).toContain("700 more lines in this change")
		expect(html).toContain("Show 500 more")
		const waiting = await renderHtml(Diff, { id: "huge", before: long(3000, (i) => `a${i}`), after: long(3000, (i) => `b${i}`) })
		expect(waiting).toContain("Load the diff")
		expect(waiting).not.toContain("<del")
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(Diff, { id: "big", before: "", after })
					s.send(DiffMessage.ClickedShowMore())
					expect(s.model.limit).toBe(DIFF_PAGE * 2)
					s.send(DiffMessage.ClickedShowAll())
					expect(visibleRows({ id: "big", before: "", after }, s.model, false).rest).toBe(0)
				}),
			),
		)
	})

	it("opens a fold 20 lines up or down, or all at once", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const before = long(100, (i) => `line ${i}`)
					const after = before.replace("line 10\n", "line ten\n").replace("line 90\n", "line ninety\n")
					const props = { id: "f", before, after, context: 3 }
					const s = yield* Story.make(Diff, props)
					const folds = () => visibleRows(props, s.model, false).rows.filter((r) => r._tag === "Fold")
					// before the first change, between the two, and after the last
					expect(folds().map((f) => (f._tag === "Fold" ? f.hidden : 0))).toEqual([7, 73, 6])
					s.send(DiffMessage.ClickedExpandDown({ gap: 1 }))
					expect(folds()[1]).toMatchObject({ hidden: 53 })
					s.send(DiffMessage.ClickedExpandUp({ gap: 1 }))
					expect(folds()[1]).toMatchObject({ hidden: 33 })
					s.send(DiffMessage.ClickedExpand({ gap: 1 }))
					expect(folds()).toHaveLength(2)
				}),
			),
		))
})

describe("K-DIFF line comments", () => {
	const props = { id: "c", before, after, context: 2, can: ["comment" as const], comments: [{ id: "t1", side: "after" as const, line: 2, count: 3 }] }

	it("shows a marker with its count, and asks to comment on a line", async () => {
		const html = await renderHtml(Diff, props)
		expect(html).toContain('aria-label="3 comments on line 2"')
		expect(html).toContain('aria-label="Comment on line 2"')
		expect(html).toContain('aria-label="Comment on line 2 of the old version"')
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(Diff, props)
					s.send(DiffMessage.ClickedAddComment({ side: "after", line: 2 })).emitted(DiffEvents.RequestedComment({ id: "c", side: "after", line: 2 }))
					s.send(DiffMessage.ClickedComment({ comment: "t1" })).emitted(DiffEvents.RequestedOpenComment({ id: "c", comment: "t1" }))
					s.send(DiffMessage.ClickedComment({ comment: "nope" }))
					const readOnly = yield* Story.make(Diff, { ...props, can: [] })
					readOnly.send(DiffMessage.ClickedAddComment({ side: "after", line: 2 }))
				}),
			),
		)
	})

	it("lets one comment button take Tab, and moves it with the arrows", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(Diff, props)
					s.send(DiffMessage.PressedCommentKey({ key: "ArrowDown", side: "before", line: 2 })).resolve(HtmlCommand.Focus, { found: true })
					expect(s.model.cursor).toBe("after:2")
					s.send(DiffMessage.PressedCommentKey({ key: "End", side: "after", line: 2 })).resolve(HtmlCommand.Focus, { found: true })
					expect(s.model.cursor).toBe("after:14")
				}),
			),
		))
})

describe("K-DIFF code", () => {
	const code = { id: "f", title: "src/a.ts", path: "src/a.ts", before: "const a = 1\n// note\n", after: "const a = 2\n// note\nexport const b = \"x\"\n", language: "ts" }

	it("colors the code on both sides, changed words included", async () => {
		const plain = await renderHtml(Diff, { ...code, language: undefined } as never)
		const html = await renderHtml(Diff, code)
		// "const" and "export" are keywords, the comment and the string get their own color
		expect(html.match(/<span class="[^"]+">const<\/span>/gu)?.length ?? 0).toBeGreaterThanOrEqual(3)
		expect(html).toMatch(/<span class="[^"]+">\/\/ note<\/span>/u)
		expect(html).toMatch(/<span class="[^"]+">"x"<\/span>/u)
		expect(plain).not.toMatch(/<span class="[^"]+">const<\/span>/u)
		// the changed number keeps its word mark, now colored inside it
		expect(html).toMatch(/<ins[^>]*><span class="[^"]+">2<\/span><\/ins>/u)
	})

	it("copies the path, and opens the file where the change starts", async () => {
		const html = await renderHtml(Diff, { ...code, can: ["open", "copy"] })
		expect(html).toContain('aria-label="Copy the path of src/a.ts"')
		expect(html).toContain('aria-label="Open src/a.ts at line 1"')
		expect(await renderHtml(Diff, code)).not.toContain("Copy the path")
		// download saves the after text under the file's own name
		const saving = await renderHtml(Diff, { ...code, can: ["download"] })
		expect(saving).toContain('aria-label="Download src/a.ts as it reads now"')
		expect(saving).toContain('download="a.ts"')
		expect(saving).toContain(`href="data:text/plain;charset=utf-8,${encodeURIComponent(code.after)}"`)
		expect(html).not.toContain("download=")
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(Diff, { ...code, before: "a\nb\nc\nd", after: "a\nb\nc\nD", can: ["open"] })
					s.send(DiffMessage.ClickedOpen()).emitted(DiffEvents.RequestedOpen({ id: "f", line: 4 }))
					const removed = yield* Story.make(Diff, { ...code, before: "a\nb\nc", after: "a\nc", can: ["open"] })
					removed.send(DiffMessage.ClickedOpen()).emitted(DiffEvents.RequestedOpen({ id: "f", line: 2 }))
					const closed = yield* Story.make(Diff, { ...code, can: [] })
					closed.send(DiffMessage.ClickedOpen())
				}),
			),
		)
	})
})

describe("ChangedFiles", () => {
	it("groups files by folder, folding a folder of one folder into its name", () => {
		const tree = fileTree([
			{ path: "src/billing/checkout.ts", before: "", after: "" },
			{ path: "src/billing/metrics.ts", before: "", after: "" },
			{ path: "README.md", before: "", after: "" },
		])
		expect(tree.files.map((f) => f.path)).toEqual(["README.md"])
		expect(tree.folders.map((f) => f.name)).toEqual(["src/billing"])
		expect(tree.folders[0]!.files).toHaveLength(2)
	})

	it("lists each file with its open comments, and asks to switch layouts", async () => {
		const files = [
			{ path: "src/a.ts", before: "a", after: "b", comments: [{ id: "x", side: "after" as const, line: 1, count: 2 }] },
			{ path: "src/b.ts", before: "", after: "new", status: "added" as const },
		]
		const html = await renderHtml(ChangedFiles, { id: "pr", files })
		expect(html).toContain("2 files")
		expect(html).toContain('aria-label="2 open comments"')
		expect(html).toContain('aria-pressed="true"')
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(ChangedFiles, { id: "pr", files })
					s.send(ChangedFilesMessage.ClickedLayout({ layout: "split" })).emitted(ChangedFilesEvents.RequestedLayout({ id: "pr", layout: "split" }))
					s.send(ChangedFilesMessage.ClickedLayout({ layout: "unified" }))
					s.send(ChangedFilesMessage.ClickedFile({ path: "nope" }))
					expect(s.model.selected).toBeNull()
				}),
			),
		)
	})

	it("marks a file viewed, folds it, and says when one changed since", async () => {
		const files = [
			{ path: "src/a.ts", before: "a", after: "b", viewed: "viewed" as const },
			{ path: "src/b.ts", before: "", after: "new", viewed: "changed" as const },
			{ path: "src/c.ts", before: "c", after: "d" },
		]
		const html = await renderHtml(ChangedFiles, { id: "pr", files, can: ["view"] })
		expect(html).toContain("1 of 3 viewed")
		expect(html).toContain('aria-label="Viewed, src/a.ts"')
		expect(html).toContain("Changed since you viewed it")
		expect(await renderHtml(ChangedFiles, { id: "pr", files })).not.toContain("Viewed")
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(ChangedFiles, { id: "pr", files, can: ["view"] })
					s.send(ChangedFilesMessage.RequestedViewedFile({ path: "src/c.ts", viewed: true })).emitted(ChangedFilesEvents.RequestedViewed({ id: "pr", path: "src/c.ts", viewed: true }))
					expect(s.model.folded).toContain("src/c.ts")
					s.send(ChangedFilesMessage.RequestedViewedFile({ path: "src/c.ts", viewed: false })).emitted(ChangedFilesEvents.RequestedViewed({ id: "pr", path: "src/c.ts", viewed: false }))
					expect(s.model.folded).not.toContain("src/c.ts")
				}),
			),
		)
	})

	it("draws only the files near the view of a large change, and keeps a folded file folded while it's away", async () => {
		const files = Array.from({ length: 300 }, (_, i) => ({
			path: `src/file${i}.ts`,
			before: Array.from({ length: 60 }, (_, l) => `const a${l} = ${l}`).join("\n"),
			after: Array.from({ length: 60 }, (_, l) => `const a${l} = ${l % 2 === 0 ? l + 1 : l}`).join("\n"),
		}))
		const html = await renderHtml(ChangedFiles, { id: "pr", files })
		expect(html).toContain('aria-setsize="300"')
		expect(html).toContain('aria-label="src/file0.ts"')
		expect(html).not.toContain('aria-label="src/file299.ts"')
		expect(html.match(/aria-label="src\/file\d+\.ts"/gu)?.length).toBeLessThan(10)
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(ChangedFiles, { id: "pr", files })
					s.send(ChangedFilesMessage.RequestedFoldFile({ path: "src/file3.ts", folded: true }))
					expect(s.model.folded).toEqual(["src/file3.ts"])
					// the tree jumps by scrolling the list to the file
					s.send(ChangedFilesMessage.ClickedFile({ path: "src/file250.ts" })).resolve(HtmlCommand.Focus, { found: true })
					expect(s.model.scroll?.target).toEqual({ _tag: "Key", key: "src/file250.ts" })
				}),
			),
		)
	})
})
