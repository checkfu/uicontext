import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Inbox, InboxEvents, InboxItem, InboxMessage, type InboxProps } from "../src/Inbox.ts"
import { run, ssr } from "./kit-harness.ts"
import { agentPage } from "./agent-harness.ts"

// K-INBOX as the list of what waits on the person across sessions: a row's answers (Allow, Deny)
// are buttons on the row while it's open, and an agent's answer names the row.

const scout = { id: "scout", name: "Scout", kind: "agent" as const }
const items: ReadonlyArray<InboxItem> = [
	{
		id: "a1",
		title: "Deploy the fix",
		summary: "Scout wants to run: npm publish",
		actor: scout,
		href: "/sessions/s1",
		at: "2026-11-29T11:00:00Z",
		read: false,
		needsYou: true,
		actions: [
			{ id: "allow", label: "Allow", tone: "accent" },
			{ id: "deny", label: "Deny", tone: "danger" },
		],
	},
	{
		id: "a2",
		title: "Email finance",
		summary: "Scout asked to send an email",
		actor: scout,
		href: "/sessions/s2",
		at: "2026-11-29T10:00:00Z",
		read: true,
		needsYou: true,
		closed: "Answered by Ada",
		actions: [{ id: "allow", label: "Allow", tone: "accent" }],
	},
]
const props: InboxProps = { label: "Needs you", items, now: "2026-11-29T12:00:00Z" }

describe("K-INBOX answers", () => {
	it("shows an open row's answers as buttons in a named group, and none on a closed row", async () => {
		const html = await ssr(Inbox, props)
		expect(html).toContain('aria-label="Answer: Deploy the fix"')
		expect(html).toMatch(/<button type="button"[^>]*>Deny<\/button>/u)
		expect(html).not.toContain('aria-label="Answer: Email finance"')
	})

	it("leaves out read and done where the app has none: no buttons, keys or Mark all read", async () => {
		const html = await ssr(Inbox, { ...props, tools: { read: false, done: false } })
		expect(html).not.toContain("Done (e)")
		expect(html).not.toContain("Mark read (u)")
		expect(html).not.toContain("Mark all read")
		await Effect.runPromise(
			Effect.scoped(
				Effect.map(Story.make(Inbox, { ...props, tools: { read: false, done: false } }), (s) => {
					s.send(InboxMessage.FocusedItem({ item: "a1" }))
						.send(InboxMessage.PressedKey({ key: "e" }))
						.send(InboxMessage.PressedKey({ key: "u" }))
						.send(InboxMessage.ClickedDone({ item: "a1" }))
						.send(InboxMessage.ClickedMarkAllRead())
						.check((c) => expect(c.emitted).toHaveLength(0))
				}),
			),
		)
	})

	it("asks for an answer the open row has, and nothing else", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.map(Story.make(Inbox, props), (s) => {
					s.send(InboxMessage.ClickedItemAction({ item: "a1", action: "deny" })).emitted(
						InboxEvents.RequestedAction({ item: "a1", action: "deny" }),
					)
					s.send(InboxMessage.ClickedItemAction({ item: "a2", action: "allow" })).check((c) =>
						expect(c.emitted).toHaveLength(0),
					)
					s.send(InboxMessage.ClickedItemAction({ item: "a1", action: "always" })).check((c) =>
						expect(c.emitted).toHaveLength(0),
					)
				}),
			),
		))
})

const PageMessage = UiSchema.TaggedEnum({ Answered: { item: Schema.String, action: Schema.String } })
const Page = Html.component({
	name: "Page",
	model: Schema.Struct({ items: Schema.Array(InboxItem) }),
	message: PageMessage,
}).make({
	init: () => ({ items }),
	update: {
		Answered: ($, { item, action }) =>
			$.evolve({ items: (all) => all.map((i) => (i.id === item ? { ...i, closed: `You chose ${action}` } : i)) }),
	},
	view: (h, model) =>
		Inbox(h, {
			props: { ...props, items: model.items },
			onEmit: {
				RequestedOpen: () => undefined,
				RequestedRead: () => undefined,
				RequestedUndo: () => undefined,
				RequestedDone: () => undefined,
				RequestedSnooze: () => undefined,
				RequestedAction: ({ item, action }) => PageMessage.Answered({ item, action }),
			},
		}),
})

describe("K-INBOX answers' agent contract", () => {
	it("lists each open row's answers; answering is consequential and names the row", () =>
		run(
			Effect.gen(function* () {
				const page = yield* agentPage(Page, {}, ["Inbox.*"])
				const snapshot = yield* page.snapshot()
				expect(snapshot.components[0]).toMatchObject({
					id: "inbox:Needs you",
					state: {
						needsYou: 1,
						rows: [
							{ id: "a1", actions: ["allow", "deny"] },
							{ id: "a2", actions: [], closed: "Answered by Ada" },
						],
					},
				})
				const closed = yield* page.act({
					id: "inbox:Needs you",
					action: "ClickedItemAction",
					input: { item: "a2", action: "allow" },
					target: { id: "a2", title: "Email finance", summary: "Scout asked to send an email" },
				})
				expect(closed.results[0].error).toContain("closed")
				const denied = yield* page.act({
					id: "inbox:Needs you",
					action: "ClickedItemAction",
					input: { item: "a1", action: "deny" },
					target: { id: "a1", title: "Deploy the fix", summary: "Scout wants to run: npm publish" },
				})
				expect(denied.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect(page.root.text()).toContain("You chose deny")
			}),
		))
})
