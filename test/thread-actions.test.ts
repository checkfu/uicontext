import { Command, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, expectTypeOf, it } from "vitest"
import {
	Conversation,
	ConversationMessage,
	ConversationView,
	ConversationViewEvents,
	ConversationViewMessage,
	type ConversationViewProps,
} from "../src/Conversation.ts"
import type { Actor } from "../src/domain/Actor.ts"
import { run, ssr } from "./kit-harness.ts"
import { agentPage } from "./agent-harness.ts"
import { ThreadBodyHost } from "./thread-body.fixture.ts"

// K-THREAD with per-message actions (ConversationView): buttons per message, a request per click, and an
// agent action that names the message it applies to.

const ada: Actor = { id: "u1", name: "Ada", kind: "person" }
const scout: Actor = { id: "a1", name: "Scout", kind: "agent" }
const messages: ReadonlyArray<ConversationMessage> = [
	{
		id: "m1",
		actor: ada,
		at: "2026-03-12T09:41:00",
		body: "Book the train.",
		actions: [
			{ id: "copy", label: "Copy", consequential: false },
			{ id: "delete", label: "Delete", tone: "danger" },
		],
	},
	{ id: "m2", actor: scout, at: "2026-03-12T09:42:00", body: "Booked the 10:15.", onBehalfOf: ada },
]
const props: ConversationViewProps = { messages, me: "u1", label: "Conversation" }

const PendingMessage = UiSchema.TaggedEnum({ Loaded: {} })
class LoadPending extends Command.Service<LoadPending>()("test/LoadPending", { success: PendingMessage }) {}

const LivePending = Html.component({
	name: "LivePending",
	model: Schema.Struct({}),
	message: PendingMessage,
}).make({
	init: ($) => $.set({}).run(LoadPending.make()),
	update: { Loaded: ($) => $.model },
	view: (h) => h.p.children("Live reply"),
})

const plainThread = (h: Html.H<never>) => Conversation(h, { messages })
const liveThread = (h: Html.H<never>) => Conversation(h, {
	messages,
	pending: { actor: scout, children: [h.p.children("Loading"), LivePending(h, {})] },
})

describe("K-THREAD read-only requirements", () => {
	it("keeps plain threads closed and forwards the pending children's requirements", () => {
		expectTypeOf<View.Requirements<ReturnType<typeof plainThread>>>().toEqualTypeOf<never>()
		expectTypeOf<View.Requirements<ReturnType<typeof liveThread>>>().toEqualTypeOf<LoadPending>()
	})
})

describe("K-THREAD actions", () => {
	it("renders each message's actions as buttons in a named group, and none where there are none", async () => {
		const html = await ssr(ConversationView, props)
		expect(html).toMatch(/<ol [^>]*aria-label="Conversation"/u)
		expect(html).toMatch(/role="group" aria-label="Actions for Ada&#x27;s message"|role="group" aria-label="Actions for Ada's message"/u)
		expect(html).toMatch(/<button type="button"[^>]*>Delete<\/button>/u)
		expect(html.match(/role="group"/gu)).toHaveLength(1)
	})

	it("asks for an action the message has, and nothing else", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.map(Story.make(ConversationView, props), (s) => {
					s.send(ConversationViewMessage.ClickedMessageAction({ message: "m1", action: "delete" })).emitted(
						ConversationViewEvents.RequestedAction({ message: "m1", action: "delete" }),
					)
					s.send(ConversationViewMessage.ClickedMessageAction({ message: "m2", action: "delete" })).check((c) =>
						expect(c.emitted).toHaveLength(0),
					)
				}),
			),
		))
})

const PageMessage = UiSchema.TaggedEnum({ Requested: { message: Schema.String, action: Schema.String } })
const Page = Html.component({
	name: "Page",
	model: Schema.Struct({ messages: Schema.Array(ConversationMessage), copied: Schema.NullOr(Schema.String) }),
	message: PageMessage,
}).make({
	init: () => ({ messages, copied: null }),
	update: {
		Requested: ($, { message, action }) =>
			action === "delete"
				? $.evolve({ messages: (all) => all.filter((m) => m.id !== message) })
				: $.evolve({ copied: message }),
	},
	view: (h, model) =>
		h.div.children(
			ConversationView(h, {
				props: { ...props, messages: model.messages },
				onEmit: { RequestedAction: ({ message, action }) => PageMessage.Requested({ message, action }) },
			}),
			h.output.children(`copied=${model.copied ?? "-"}`),
		),
})

describe("K-THREAD actions' agent contract", () => {
	it("shows the latest messages with their actions; Delete is consequential and names the message", () =>
		run(
			Effect.gen(function* () {
				const page = yield* agentPage(Page, {}, ["Conversation.*"])
				const snapshot = yield* page.snapshot()
				expect(snapshot.components[0]).toMatchObject({
					id: "thread:Conversation",
					state: {
						messages: 2,
						latest: [
							{ id: "m1", actor: "Ada", agent: false, body: "Book the train.", actions: ["copy", "delete"] },
							{ id: "m2", actor: "Scout", agent: true, actions: [] },
						],
					},
					actions: [{ name: "ClickedMessageAction", consequential: "sometimes" }],
				})
				const copied = yield* page.act({
					id: "thread:Conversation",
					action: "ClickedMessageAction",
					input: { message: "m1", action: "copy" },
				})
				expect(copied.results[0].error).toBeUndefined()
				const stale = yield* page.act({
					id: "thread:Conversation",
					action: "ClickedMessageAction",
					input: { message: "m1", action: "delete" },
					target: { id: "m1", actor: "Ada", body: "Something else" },
				})
				expect(stale.results[0].error).toContain("What your input names is now")
				const none = yield* page.act({
					id: "thread:Conversation",
					action: "ClickedMessageAction",
					input: { message: "m2", action: "delete" },
					target: { id: "m2", actor: "Scout", body: "Booked the 10:15." },
				})
				expect(none.results[0].error).toContain("no action delete")
				const deleted = yield* page.act({
					id: "thread:Conversation",
					action: "ClickedMessageAction",
					input: { message: "m1", action: "delete" },
					target: { id: "m1", actor: "Ada", body: "Book the train." },
				})
				expect(deleted.results[0].after).toMatchObject({ messages: 1 })
				yield* TestHost.settle
				expect(page.root.text()).toContain("copied=m1")
				expect(page.root.text()).not.toContain("Book the train.")
			}),
		))
})

describe("K-THREAD custom body", () => {
	it("renders independent bodies for exact message IDs in a single ordered list", async () => {
		const base = { appearance: "light", loaded: true }
		const html = await ssr(ThreadBodyHost, { ...base, bodyMessageIds: ["brief-B", "brief-D"] })
		expect(html.match(/<ol[ >]/gu)).toHaveLength(1)
		expect(html).toMatch(/Plain reply A[\s\S]*Delivered brief B[\s\S]*Plain reply C[\s\S]*Delivered brief D[\s\S]*Pending reply E/u)
		expect(html).not.toContain("Original brief B snapshot")
		expect(html).not.toContain("Original brief D snapshot")
		const fallback = await ssr(ThreadBodyHost, { ...base, bodyMessageIds: ["brief", "brief-D"] })
		expect(fallback).toContain("Original brief B snapshot")
		expect(fallback).not.toContain("Morning Brief B")
		expect(fallback).toContain("Delivered brief D")
	})

	it("keeps the Thread agent ID, snapshot text, and action target with a custom body", () =>
		run(Effect.gen(function* () {
			const page = yield* agentPage(
				ThreadBodyHost,
				{ appearance: "light", loaded: true, bodyMessageIds: ["brief-B", "brief-D"] },
				["Conversation.*"],
			)
			const snapshot = yield* page.snapshot()
			expect(snapshot.components).toHaveLength(1)
			expect(snapshot.components[0]).toMatchObject({
				id: "conversation",
				state: {
					messages: 4,
					latest: [
						{ id: "A" },
						{ id: "brief-B", body: "Original brief B snapshot", actions: ["delete"] },
						{ id: "C" },
						{ id: "brief-D", body: "Original brief D snapshot", actions: ["delete"] },
					],
				},
			})
			const deleted = yield* page.act({
				id: "conversation",
				action: "ClickedMessageAction",
				input: { message: "brief-B", action: "delete" },
				target: { id: "brief-B", actor: "Duet", body: "Original brief B snapshot" },
			})
			expect(deleted.results[0].after).toMatchObject({ messages: 3, latest: [{ id: "A" }, { id: "C" }, { id: "brief-D" }] })
			yield* TestHost.settle
			expect(page.root.text()).not.toContain("Delivered brief B")
			expect(page.root.text()).toContain("Delivered brief D")
			expect(page.root.text()).toContain("Pending reply E")
		})))
})
