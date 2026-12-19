import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Suggest, SuggestEvents, SuggestMessage, type SuggestProps, SuggestStatus } from "../src/Suggest.ts"
import { run, serverHtml, ssr } from "./kit-harness.ts"
import { agentPage } from "./agent-harness.ts"

const pending: SuggestProps = {
	id: "s1",
	field: "Assignee",
	value: { value: "u1", label: "Ana Ruiz" },
	alternatives: [{ value: "u2", label: "Ben Ito" }],
	status: "pending",
	reason: "Ana fixed the last three billing bugs.",
	source: "Triage Intelligence",
}

const story = <A>(f: (s: Story.Steps<typeof Suggest>) => A) =>
	Effect.runPromise(Effect.scoped(Effect.map(Story.make(Suggest, pending), f)))

describe("K-SUGGEST", () => {
	it("asks to accept a suggested value, or an alternative, and nothing else", () =>
		story((s) => {
			s.send(SuggestMessage.ClickedAccept({ value: "u2" })).emitted(
				SuggestEvents.RequestedAccept({ id: "s1", value: "u2" }),
			)
			expect(s.model.acting).toBe("accept")
			s.send(SuggestMessage.ClickedAccept({ value: "nobody" }))
			expect(s.model.acting).toBe("accept")
		}))

	it("reports the first time why is opened, so the app can load the reason", () =>
		story((s) => {
			s.send(SuggestMessage.ToggledWhy({ open: true })).emitted(SuggestEvents.RequestedOpenWhy({ id: "s1" }))
			s.send(SuggestMessage.ToggledWhy({ open: true }))
			expect(s.model.whyOpen).toBe(true)
			s.send(SuggestMessage.ToggledWhy({ open: false }))
			expect(s.model.whyOpen).toBe(false)
		}))

	it("doesn't accept once disposed, and undoes only an auto-applied value", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.map(Story.make(Suggest, { ...pending, status: "dismissed" }), (s) => {
					s.send(SuggestMessage.ClickedAccept({ value: "u1" })).send(SuggestMessage.ClickedUndo())
					expect(s.model.acting).toBe(null)
				}),
			),
		))

	it("shows an undone suggestion neutrally, re-applied only when the app offers it", async () => {
		const undone = await ssr(Suggest, { ...pending, status: "undone" })
		expect(undone).toContain("Assignee: Ana Ruiz · Undone")
		expect(undone).not.toContain("<button")
		expect(undone).not.toContain('role="alert"')
		const again = await ssr(Suggest, { ...pending, status: "undone", reapply: "Apply again" })
		expect(again).toContain('aria-label="Apply again: Ana Ruiz"')
		await Effect.runPromise(
			Effect.scoped(
				Effect.map(Story.make(Suggest, { ...pending, status: "undone" }), (s) => {
					s.send(SuggestMessage.ClickedAccept({ value: "u1" })).send(SuggestMessage.ClickedDismiss())
					expect(s.model.acting).toBe(null)
				}),
			),
		)
		await Effect.runPromise(
			Effect.scoped(
				Effect.map(Story.make(Suggest, { ...pending, status: "undone", reapply: "Apply again" }), (s) => {
					s.send(SuggestMessage.ClickedAccept({ value: "u1" })).emitted(
						SuggestEvents.RequestedAccept({ id: "s1", value: "u1" }),
					)
				}),
			),
		)
	})

	it("server-renders a named group with accept, dismiss and why, and an auto-applied value with undo", async () => {
		const html = await ssr(Suggest, pending)
		expect(html).toContain('aria-label="Suggested Assignee: Ana Ruiz"')
		expect(html).toContain('aria-label="Accept Ana Ruiz"')
		expect(html).toContain('aria-label="Dismiss Ana Ruiz"')
		expect(html).toMatch(/popovertarget="suggest-why-s1"/u)
		const auto = await ssr(Suggest, { ...pending, status: "auto-applied" })
		expect(auto).toContain("applied automatically")
		expect(auto).toContain('aria-label="Undo Ana Ruiz"')
		const card = await serverHtml((h) =>
			Suggest(h, {
				props: { ...pending, layout: "card", title: "Want me to look into this?" },
				onEmit: {
					RequestedAccept: () => undefined,
					RequestedDismiss: () => undefined,
					RequestedUndo: () => undefined,
					RequestedOpenWhy: () => undefined,
					RequestedAction: () => undefined,
				},
				slots: { detail: h.pre.children("- old\n+ new") },
			}),
		)
		expect(card).toContain("+ new")
		expect(card).toMatch(/<section [^>]*aria-label="Want me to look into this\?"/u)
	})
})

// A property with a suggestion beside it, as an app would wire it.
const PageMessage = UiSchema.TaggedEnum({
	AcceptedSuggestion: { value: Schema.String },
	DismissedSuggestion: {},
})
const Page = Html.component({
	name: "Page",
	model: Schema.Struct({ status: SuggestStatus, assignee: Schema.NullOr(Schema.String) }),
	message: PageMessage,
}).make({
	init: () => ({ status: "pending" as const, assignee: null }),
	update: {
		AcceptedSuggestion: ($, { value }) => $.evolve({ status: "accepted", assignee: value }),
		DismissedSuggestion: ($) => $.evolve({ status: "dismissed" }),
	},
	view: (h, model) =>
		h.div.children(
			Suggest(h, {
				props: { ...pending, status: model.status },
				onEmit: {
					RequestedAccept: ({ value }) => PageMessage.AcceptedSuggestion({ value }),
					RequestedDismiss: () => PageMessage.DismissedSuggestion(),
					RequestedUndo: () => undefined,
					RequestedOpenWhy: () => undefined,
					RequestedAction: () => undefined,
				},
			}),
			h.output.children(`assignee=${model.assignee ?? "-"}`),
		),
})

describe("K-SUGGEST's agent contract", () => {
	it("shows the suggestion, and accepts only against the suggestion it names", () =>
		run(
			Effect.gen(function* () {
				const page = yield* agentPage(Page, {}, ["Suggestion.*"])
				const snapshot = yield* page.snapshot()
				expect(snapshot.components[0]).toMatchObject({
					id: "suggestion:s1",
					state: { field: "Assignee", value: "u1", status: "pending" },
					actions: [
						{ name: "ClickedAccept", consequential: true, target: { id: "s1", status: "pending", value: "u1" } },
						{ name: "ClickedDismiss", consequential: true },
					],
				})
				const stale = yield* page.act({
					id: "suggestion:s1",
					action: "ClickedAccept",
					input: { value: "u2" },
					target: { id: "s1", status: "accepted", value: "u1" },
				})
				expect(stale.results[0].error).toContain("changed since your snapshot")
				const done = yield* page.act({
					id: "suggestion:s1",
					action: "ClickedAccept",
					input: { value: "u2" },
					target: { id: "s1", status: "pending", value: "u1" },
				})
				expect(done.results[0].after).toMatchObject({ status: "accepted" })
				yield* TestHost.settle
				expect(page.root.text()).toContain("assignee=u2")
			}),
		))
})
