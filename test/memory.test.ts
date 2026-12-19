import { UiSchema } from "effect/ui"
import { Html, HtmlServer } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { MemoryResetScope, memoryMatches, MemoryViewer, MemoryViewerEvents, type MemoryViewerProps } from "../src/Memory.ts"
import { run } from "./kit-harness.ts"
import { agentPage } from "./agent-harness.ts"

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

const props: MemoryViewerProps = {
	id: "m",
	label: "Memory",
	entries: [
		{ id: "p", text: "Reports go out Monday.", state: "proposed" },
		{ id: "a", text: "Deals over 50k need finance.", state: "remembered", source: { label: "#sales", href: "/c/sales" } },
		{ id: "w", text: "Fiscal year starts in February.", state: "remembered", readOnly: "Read-only here" },
	],
	memory: { state: "on" },
	can: ["correct", "forget", "approve", "reset"],
	timeZone: "Europe/London",
}

describe("MemoryViewer", () => {
	it("corrects in place, approves a proposal, and leaves read-only entries alone", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(MemoryViewer, props)
				s.send({ _tag: "ClickedCorrect", entry: "w" })
				expect(s.model.editing).toBeNull()
				s.send({ _tag: "ClickedCorrect", entry: "a" }).send({ _tag: "UpdatedDraft", text: "Deals over 80k need finance." })
				s.send({ _tag: "SubmittedCorrection" }).emitted(
					MemoryViewerEvents.RequestedCorrect({ id: "m", entry: "a", text: "Deals over 80k need finance." }),
				)
				s.send({ _tag: "ClickedApprove", entry: "p" }).emitted(MemoryViewerEvents.RequestedApprove({ id: "m", entry: "p" }))
				s.send({ _tag: "ClickedApprove", entry: "a" })
				s.send({ _tag: "ToggledMemory", on: false }).emitted(MemoryViewerEvents.RequestedMemory({ id: "m", on: false }))
			}),
		))

	it("replays a correction from the same model with the same request identity", () =>
		scoped(
			Effect.gen(function* () {
				const tracked = { ...props, outcome: null }
				const original = yield* Story.make(MemoryViewer, tracked)
				original.send({ _tag: "ClickedCorrect", entry: "a" }).send({ _tag: "UpdatedDraft", text: "Reviewed note." })
				const draft = original.model
				original.send({ _tag: "SubmittedCorrection" })
				const request = original.model.editing?.tracking?.request
				expect(request).toBeTypeOf("string")
				original.emitted(MemoryViewerEvents.RequestedCorrect({ id: "m", entry: "a", text: "Reviewed note.", request: request! }))

				const replay = yield* Story.make(MemoryViewer, tracked)
				replay.given(draft).send({ _tag: "SubmittedCorrection" })
				expect(replay.model.editing?.tracking?.request).toBe(request)
				replay.emitted(MemoryViewerEvents.RequestedCorrect({ id: "m", entry: "a", text: "Reviewed note.", request: request! }))
			}),
		))

	it("separates fresh and restored requests while keeping earlier outcomes matchable", () =>
		scoped(
			Effect.gen(function* () {
				const tracked = { ...props, outcome: null }
				const original = yield* Story.make(MemoryViewer, tracked)
				original.send({ _tag: "ClickedCorrect", entry: "a" }).send({ _tag: "UpdatedDraft", text: "Reviewed note." })
				const draft = original.model
				original.send({ _tag: "SubmittedCorrection" })
				const first = original.model.editing?.tracking?.request
				expect(first).toBeTypeOf("string")
				original.emitted(MemoryViewerEvents.RequestedCorrect({ id: "m", entry: "a", text: "Reviewed note.", request: first! }))
				const saved = MemoryViewer.definition.restore
				if (typeof saved !== "function") throw new Error("MemoryViewer must preserve its state in history")
				const snapshot = Schema.decodeUnknownSync(MemoryViewer.model)(saved(original.model, tracked))
				expect(snapshot.editing).toEqual(original.model.editing)

				const fresh = yield* Story.make(MemoryViewer, tracked)
				fresh.send({ _tag: "ClickedCorrect", entry: "a" }).send({ _tag: "UpdatedDraft", text: "Reviewed note." })
				fresh.send({ _tag: "SubmittedCorrection" })
				const freshRequest = fresh.model.editing?.tracking?.request
				expect(freshRequest).toBeTypeOf("string")
				expect(freshRequest).not.toBe(first)
				fresh.emitted(MemoryViewerEvents.RequestedCorrect({ id: "m", entry: "a", text: "Reviewed note.", request: freshRequest! }))

				const restored = yield* Story.make(MemoryViewer, tracked)
				restored.given(snapshot).send({ _tag: "SettledCorrection", outcome: { _tag: "Refused", request: first!, reason: "Review the note." } })
				expect(restored.model.editing?.draft).toBe(draft.editing?.draft)
				restored.send({ _tag: "SubmittedCorrection" })
				const retry = restored.model.editing?.tracking?.request
				expect(retry).toBeTypeOf("string")
				expect(retry).not.toBe(first)
				expect(retry).not.toBe(freshRequest)
				restored.emitted(MemoryViewerEvents.RequestedCorrect({ id: "m", entry: "a", text: "Reviewed note.", request: retry! }))

				original.send({ _tag: "SettledCorrection", outcome: { _tag: "Refused", request: first!, reason: "Review the note." } })
				original.send({ _tag: "SubmittedCorrection" })
				const continued = original.model.editing?.tracking?.request
				expect(continued).toBeTypeOf("string")
				expect(continued).not.toBe(first)
				expect(continued).not.toBe(retry)
				original.emitted(MemoryViewerEvents.RequestedCorrect({ id: "m", entry: "a", text: "Reviewed note.", request: continued! }))
				restored.send({ _tag: "SettledCorrection", outcome: { _tag: "Accepted", request: first! } })
				expect(restored.model.editing?.tracking?.request).toBe(retry)
			}),
		))

	it("forgets after one confirmation and resets after two", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(MemoryViewer, props)
				s.send({ _tag: "ClickedForget", entry: "w" })
				expect(s.model.forgetting).toBeNull()
				s.send({ _tag: "ClickedForget", entry: "a" }).send({ _tag: "ConfirmedForget" }).emitted(
					MemoryViewerEvents.RequestedForget({ id: "m", entry: "a" }),
				)
				s.send({ _tag: "ClickedReset" }).send({ _tag: "ConfirmedReset" })
				expect(s.model.resetting).toBe(0)
				s.send({ _tag: "ClickedReset" }).send({ _tag: "ContinuedReset" })
				expect(s.model.resetting).toBe(2)
				s.send({ _tag: "ConfirmedReset" }).emitted(MemoryViewerEvents.RequestedReset({ id: "m" }))
			}),
		))

	it("renders a switch, the source of each entry, and the locked state", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const { html } = yield* HtmlServer.renderToHtml(MemoryViewer, props)
				expect(html).toContain('role="switch"')
				expect(html).toContain('href="/c/sales"')
				expect(html).toContain("To review (1)")
				expect(html).toContain("Read-only here")
				expect(html).not.toContain('aria-label="Forget: Fiscal year starts in February."')
				const locked = yield* HtmlServer.renderToHtml(MemoryViewer, { ...props, memory: { state: "locked", note: "Your admin turned memory off." } })
				expect(locked.html).toContain("Locked")
				expect(locked.html).toMatch(/role="switch"[^>]*disabled/u)
			}),
		))
})

const PageMessage = UiSchema.TaggedEnum({ Forgot: { entry: Schema.String }, Reset: {} })
const Page = Html.component({
	name: "Page",
	props: Schema.Struct({ resetScope: Schema.optional(MemoryResetScope), empty: Schema.optional(Schema.Boolean) }),
	model: Schema.Array(Schema.String),
	message: PageMessage,
}).make({
	init: () => props.entries.map((e) => e.id),
	update: {
		Forgot: ($, { entry }) => $.model.filter((id) => id !== entry),
		Reset: () => ["reset-received"],
	},
	view: (h, ids) =>
		h.div.children(
			MemoryViewer(h, {
				props: {
					...props,
					entries: h.props.empty === true ? [] : props.entries.filter((e) => ids.includes(e.id)),
					resetScope: h.props.resetScope,
				},
				onEmit: {
					RequestedCorrect: () => PageMessage.Forgot({ entry: "" }),
					RequestedForget: ({ entry }) => PageMessage.Forgot({ entry }),
					RequestedApprove: () => PageMessage.Forgot({ entry: "" }),
					RequestedReject: () => PageMessage.Forgot({ entry: "" }),
					RequestedMemory: () => PageMessage.Forgot({ entry: "" }),
					RequestedImport: () => undefined,
					RequestedReset: () => PageMessage.Reset(),
				},
			}),
			h.output.children(ids.join(",")),
		),
})

describe("MemoryViewer's agent contract", () => {
	it("forgets only against the quoted entry", () =>
		run(
			Effect.gen(function* () {
				const page = yield* agentPage(Page, {}, ["MemoryViewer.*"])
				const stale = yield* page.act(
					{ id: "memory:m", action: "ClickedForget", input: { entry: "a" } },
					{ id: "memory:m", action: "ConfirmedForget", target: { id: "a", text: "something else" } },
				)
				expect(stale.results[1].error).toBeTypeOf("string")
				const done = yield* page.act({
					id: "memory:m",
					action: "ConfirmedForget",
					target: { id: "a", text: "Deals over 50k need finance." },
				})
				expect(done.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect(page.root.text()).toContain("p,w")
			}),
		))

	it.each([
		{ scope: { count: 26 }, description: "Removes 26 entries for good.", target: { id: "m", entries: 26 } },
		{
			scope: { description: "All pages and their saved notes are cleared." },
			description: "All pages and their saved notes are cleared.",
			target: { id: "m", scope: "All pages and their saved notes are cleared." },
		},
		{
			scope: { count: 26, description: "All account notes are cleared." },
			description: "All account notes are cleared.",
			target: { id: "m", entries: 26, scope: "All account notes are cleared." },
		},
	])("uses the whole reset scope in the dialog and agent target with no loaded entries", ({ scope, description, target }) =>
		run(Effect.gen(function* () {
			const page = yield* agentPage(Page, { resetScope: scope, empty: true }, ["MemoryViewer.*"])
			const first = yield* page.act(
				{ id: "memory:m", action: "ClickedReset" },
				{ id: "memory:m", action: "ContinuedReset" },
			)
			expect(first.results.map((result: { error?: string }) => result.error)).toEqual([undefined, undefined])
			yield* TestHost.settle
			expect(page.root.text()).toContain(description)
			const stale = yield* page.act({ id: "memory:m", action: "ConfirmedReset", target: { id: "m", entries: 2 } })
			expect(stale.results[0].error).toBeTypeOf("string")
			expect(page.root.text()).not.toContain("reset-received")
			const confirmed = yield* page.act({ id: "memory:m", action: "ConfirmedReset", target })
			expect(confirmed.results[0].error).toBeUndefined()
			expect(page.root.text()).toContain("reset-received")
		})))


	it("draws five hundred entries a page at a time, and a search starts from its first page", () =>
		scoped(
			Effect.gen(function* () {
				const many: MemoryViewerProps = {
					...props,
					entries: Array.from({ length: 500 }, (_, i) => ({ id: `n${i}`, text: `Note ${i + 1}.`, state: i < 3 ? "proposed" as const : "remembered" as const, group: `Group ${i % 4}` })),
				}
				const { html } = yield* HtmlServer.renderToHtml(MemoryViewer, many)
				expect(html).toContain("Note 100.")
				expect(html).not.toContain("Note 101.")
				expect(html).toContain("To review (3)")
				expect(html).toContain("Show 100 more")
				const s = yield* Story.make(MemoryViewer, many)
				s.send({ _tag: "ClickedMore" }).send({ _tag: "ClickedMore" }).send({ _tag: "ClickedMore" }).send({ _tag: "ClickedMore" })
				expect(s.model.pages).toBe(4)
				s.send({ _tag: "ClickedMore" })
				expect(s.model.pages).toBe(4)
				s.send({ _tag: "UpdatedQuery", query: "note" })
				expect(s.model.pages).toBe(0)
			}),
		))

	it("searches text, group, source and author, and imports files only when allowed", () =>
		scoped(
			Effect.gen(function* () {
				expect(memoryMatches(props.entries[1]!, "#SALES")).toBe(true)
				expect(memoryMatches(props.entries[1]!, "finance")).toBe(true)
				expect(memoryMatches(props.entries[1]!, "monday")).toBe(false)
				const file = new File(["- Grace takes oat milk"], "notes.md", { type: "text/markdown" })
				const s = yield* Story.make(MemoryViewer, props)
				s.send({ _tag: "PickedImport", files: [file] })
				expect(s.current.emitted).toEqual([])
				const allowed = yield* Story.make(MemoryViewer, { ...props, can: [...props.can, "import"] })
				allowed.send({ _tag: "PickedImport", files: [file] }).emitted(MemoryViewerEvents.RequestedImport({ id: "m", files: [file] }))
			}),
		))
})
