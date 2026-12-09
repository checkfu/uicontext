import { UiSchema } from "effect/ui"
import { Html, HtmlServer } from "effect/ui/html"
import { TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import * as Agent from "../src/agent/Agent.ts"
import { makeTools } from "../src/agent/AgentPage.ts"
import { Approval } from "../src/Approval.ts"
import { Composer } from "../src/Composer.ts"

// The agent contracts of the conversation kit, driven through the page tools on TestHost.

const PageMessage = UiSchema.TaggedEnum({ Picked: { choice: Schema.String }, Sent: { text: Schema.String } })

const Page = Html.component({
	name: "Page",
	props: Schema.Struct({ canAnswer: Schema.Boolean }),
	model: Schema.Struct({ chosen: Schema.NullOr(Schema.String), sent: Schema.Array(Schema.String) }),
	message: PageMessage,
}).make({
	init: () => ({ chosen: null, sent: [] }),
	update: {
		Picked: ($, { choice }) => $.evolve({ chosen: choice }),
		Sent: ($, { text }) => $.evolve({ sent: (s) => [...s, text] }),
	},
	view: (h, model) =>
		h.div.children(
			Approval(h, {
				key: "approval",
				props: {
					id: "email",
					title: "Email finance",
					fields: [{ label: "To", value: "finance@example.com" }],
					digest: "email:finance:7f3a",
					actor: { id: "a1", name: "Scout", kind: "agent" },
					choices: [
						{ id: "deny", label: "Deny" },
						{ id: "allow", label: "Allow", primary: true },
					],
					can: h.props.canAnswer ? ["answer"] : [],
					state:
						model.chosen === null
							? { _tag: "Pending" }
							: { _tag: "Answered", choice: model.chosen, actor: { id: "u1", name: "Ada", kind: "person" }, at: "2026-03-12T10:30:00Z" },
				},
				onEmit: { RequestedPick: ({ choice }) => PageMessage.Picked({ choice }) },
			}),
			Composer(h, {
				key: "composer",
				props: { label: "Message" },
				onEmit: { RequestedSend: ({ text }) => PageMessage.Sent({ text }), RequestedAttach: () => undefined, RequestedRetryUpload: () => undefined, RequestedStop: () => undefined, RequestedSchedule: () => undefined, RequestedPickShortcut: () => undefined, RequestedRemoveQuote: () => undefined, RequestedConfirm: () => undefined, RequestedEditLast: () => undefined, RequestedDraft: () => undefined },
			}),
			h.output.children(`chosen=${model.chosen ?? "-"} sent=${model.sent.join("|")}`),
		),
})

const setup = (canAnswer: boolean) =>
	Effect.gen(function* () {
		const registry = Agent.makeRegistry()
		const tools = makeTools({
			registry,
			allow: { actions: ["Approval.ClickedChoice", "Composer.*"] },
			policy: { decide: () => Effect.succeed("allow") },
		})
		const act = (steps: ReadonlyArray<any>) =>
			Effect.promise(() =>
				tools.find((t) => t.name === "page_act")!.execute({ steps }, new AbortController().signal),
			) as Effect.Effect<any>
		const root = yield* TestHost.mount(Page, { canAnswer }).pipe(
			Effect.provide(Layer.succeed(Agent.AgentRegistry, registry)),
		)
		yield* TestHost.settle
		return { root, act, registry }
	})

const run = <A, E>(effect: Effect.Effect<A, E, TestHost.TestHost | Scope.Scope>) =>
	Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(TestHost.layer())))

describe("Approval's answered footer", () => {
	it.each([
		{ at: "", footer: "Allow · Ada" },
		{ at: "  ", footer: "Allow · Ada" },
		{
			at: "2026-03-12T10:30:00Z",
			footer: `Allow · Ada · ${new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date("2026-03-12T10:30:00Z"))}`,
		},
	])("renders the outcome for timestamp '$at' in the reader's locale and time zone", ({ at, footer }) =>
		Effect.runPromise(
			Effect.gen(function* () {
				const { html } = yield* HtmlServer.renderToHtml(Approval, {
					id: "email",
					title: "Email finance",
					fields: [],
					digest: "email:finance:7f3a",
					actor: { id: "a1", name: "Scout", kind: "agent" },
					choices: [{ id: "allow", label: "Allow" }],
					can: [],
					state: { _tag: "Answered", choice: "allow", actor: { id: "u1", name: "Ada", kind: "person" }, at },
					locale: "en-US",
					timeZone: "UTC",
				})
				expect(html).toContain(`>${footer}</span>`)
				if (at.trim() !== "") expect(footer).toContain("Mar 12, 2026")
			}),
		),
	)

	it("reads the choice's answered label: Approved, not Approve", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const { html } = yield* HtmlServer.renderToHtml(Approval, {
					id: "email",
					title: "Email finance",
					fields: [],
					digest: "email:finance:7f3a",
					actor: { id: "a1", name: "Scout", kind: "agent" },
					choices: [{ id: "allow", label: "Approve", answered: "Approved" }],
					can: [],
					state: { _tag: "Answered", choice: "allow", actor: { id: "u1", name: "Ada", kind: "person" }, at: "" },
				})
				expect(html).toContain(">Approved · Ada</span>")
			}),
		))
})

describe("Approval's agent contract", () => {
	it("answers only against the exact action's digest", () =>
		run(
			Effect.gen(function* () {
				const { act, root } = yield* setup(true)
				const stale = yield* act([
					{
						id: "approval:email",
						action: "ClickedChoice",
						input: { choice: "allow" },
						target: { digest: "email:finance:0000" },
					},
				])
				expect(stale.results[0].error).toContain("changed since your snapshot")
				const bad = yield* act([
					{
						id: "approval:email",
						action: "ClickedChoice",
						input: { choice: "maybe" },
						target: { digest: "email:finance:7f3a" },
					},
				])
				expect(bad.results[0].error).toContain("isn't one of this approval's choices")
				const ok = yield* act([
					{
						id: "approval:email",
						action: "ClickedChoice",
						input: { choice: "allow" },
						target: { digest: "email:finance:7f3a" },
					},
				])
				expect(ok.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect(root.text()).toContain("chosen=allow")
			}),
		))

	it("can't be answered by an agent acting for someone who may not answer", () =>
		run(
			Effect.gen(function* () {
				const { act, root } = yield* setup(false)
				const result = yield* act([
					{
						id: "approval:email",
						action: "ClickedChoice",
						input: { choice: "allow" },
						target: { digest: "email:finance:7f3a" },
					},
				])
				expect(result.results[0].error).toContain("isn't available")
				yield* TestHost.settle
				expect(root.text()).toContain("chosen=-")
			}),
		))
})

describe("Composer's agent contract", () => {
	it("writes a draft and sends it, as a person would", () =>
		run(
			Effect.gen(function* () {
				const { act, root } = yield* setup(true)
				const result = yield* act([
					{ id: "composer:Message", action: "UpdatedDraft", input: { text: "Use the work card" } },
					{ id: "composer:Message", action: "SubmittedDraft" },
				])
				expect(result.results.map((r: { error?: string }) => r.error)).toEqual([undefined, undefined])
				yield* TestHost.settle
				expect(root.text()).toContain("sent=Use the work card")
			}),
		))
})
