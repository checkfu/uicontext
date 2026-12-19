import { UiSchema } from "effect/ui"
import { Html, HtmlCommand, HtmlServer } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import {
	AgentCard,
	AgentCardEvents,
	type AgentCardProps,
	AgentEditor,
	AgentEditorEvents,
	type AgentEditorProps,
} from "../src/AgentEditor.ts"
import { run } from "./kit-harness.ts"
import { agentPage } from "./agent-harness.ts"

const base: AgentEditorProps = {
	id: "a1",
	name: "Lead researcher",
	description: "Looks up new leads",
	instructions: {
		value: "Find the company.",
		tokens: [
			{ insert: "{Company}", label: "Company" },
			{ insert: "{Email}", label: "Email" },
		],
	},
	model: {
		value: "fast",
		options: [
			{ value: "fast", label: "Fast", note: "1x" },
			{ value: "smart", label: "Smart", note: "3x" },
			{ value: "secret", label: "Frontier", disabled: "Restricted by your admin" },
		],
	},
	choices: [
		{
			id: "access",
			label: "Who can use it",
			value: "me",
			options: [
				{ value: "me", label: "Only me" },
				{ value: "workspace", label: "Everyone in the workspace" },
			],
		},
	],
	tools: {
		items: [
			{ id: "web", label: "Search the web", on: true },
			{ id: "mail", label: "Send email", on: false, disabled: "Your admin turned email off" },
		],
	},
	knowledge: { items: [{ id: "k1", label: "Sales playbook" }], addLabel: "Add page" },
	version: { state: "changed", label: "v3" },
	can: ["edit", "publish", "delete"],
	deletion: { consequences: "Its chats and routines go with it.", confirmName: true },
}

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

describe("AgentEditor", () => {
	it("publishes only after text drafts are saved or discarded", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(AgentEditor, base)
				s.send({ _tag: "UpdatedName", text: "Unsaved name" })
				s.send({ _tag: "ClickedPublish" })
				s.send({ _tag: "UpdatedName", text: base.name })
				s.send({ _tag: "ClickedPublish" }).emitted(AgentEditorEvents.RequestedPublish({ id: "a1" }))
			}),
		))

	it("saves only the text fields the person changed, and won't save an empty name", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(AgentEditor, base)
				s.send({ _tag: "SubmittedSave" })
				s.send({ _tag: "UpdatedName", text: "  " }).send({ _tag: "SubmittedSave" })
				s.send({ _tag: "UpdatedName", text: "Lead finder " })
				s.send({ _tag: "UpdatedInstructions", text: "Find the company and its size.", caret: 5 })
				s.send({ _tag: "SubmittedSave" }).emitted(
					AgentEditorEvents.RequestedSave({
						id: "a1",
						name: "Lead finder",
						description: undefined,
						instructions: "Find the company and its size.",
					}),
				)
				expect(s.model.sent).toBe(true)
			}),
		))

	it("inserts a token at the caret", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(AgentEditor, base)
				s.send({ _tag: "UpdatedInstructions", text: "Find the company.", caret: 9 })
				s.send({ _tag: "PickedToken", insert: "{Company} " })
				expect(s.model.drafts.instructions).toBe("Find the {Company} company.")
				expect(s.model.caret).toBe(19)
				s.resolve(HtmlCommand.Focus, { found: true }).resolve(HtmlCommand.Select, { found: true })
				// right after a word, the field gets a space, so it never glues to the text
				s.send({ _tag: "UpdatedInstructions", text: "Reply in English.", caret: 17 })
				s.send({ _tag: "PickedToken", insert: "{Plan}" })
				expect(s.model.drafts.instructions).toBe("Reply in English. {Plan}")
				s.resolve(HtmlCommand.Focus, { found: true }).resolve(HtmlCommand.Select, { found: true })
			}),
		))

	it("asks at once for the model, a tool, a choice and knowledge, and skips what's disabled", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(AgentEditor, base)
				s.send({ _tag: "PickedModel", value: "smart" }).emitted(AgentEditorEvents.RequestedModel({ id: "a1", model: "smart" }))
				s.send({ _tag: "PickedModel", value: "secret" })
				s.send({ _tag: "ToggledTool", tool: "web", on: false }).emitted(
					AgentEditorEvents.RequestedTool({ id: "a1", tool: "web", on: false }),
				)
				s.send({ _tag: "ToggledTool", tool: "mail", on: true })
				s.send({ _tag: "PickedOption", choice: "access", value: "workspace" }).emitted(
					AgentEditorEvents.RequestedChoice({ id: "a1", choice: "access", value: "workspace" }),
				)
				s.send({ _tag: "ClickedRemoveKnowledge", source: "k1" }).emitted(
					AgentEditorEvents.RequestedRemoveKnowledge({ id: "a1", source: "k1" }),
				)
				s.send({ _tag: "ClickedPublish" }).emitted(AgentEditorEvents.RequestedPublish({ id: "a1" }))
			}),
		))

	it("is read-only with a reason, and a locked live version opens a draft with Edit", () =>
		scoped(
			Effect.gen(function* () {
				const ro = yield* Story.make(AgentEditor, {
					...base,
					readOnly: { tone: "neutral", text: "You need Can edit to change this agent." },
				})
				ro.send({ _tag: "UpdatedName", text: "x" }).send({ _tag: "PickedModel", value: "smart" })
				expect(ro.model.drafts.name).toBeNull()
				const live = yield* Story.make(AgentEditor, { ...base, version: { state: "locked" } })
				live.send({ _tag: "UpdatedName", text: "x" })
				live.send({ _tag: "ClickedEdit" }).emitted(AgentEditorEvents.RequestedEdit({ id: "a1" }))
			}),
		))

	it("deletes only once the name is typed", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(AgentEditor, base)
				s.send({ _tag: "ClickedDelete" }).send({ _tag: "ConfirmedDelete" })
				s.send({ _tag: "UpdatedConfirmName", text: "Lead researcher" })
				s.send({ _tag: "ConfirmedDelete" }).emitted(AgentEditorEvents.RequestedDelete({ id: "a1" }))
				expect(s.model.confirming).toBe(false)
			}),
		))

	it("renders native controls on the server: radios, checkboxes, a select with reasons, and a disabled fieldset when read-only", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const { html } = yield* HtmlServer.renderToHtml(AgentEditor, base)
				expect(html).toContain('type="radio"')
				expect(html).toContain("Frontier · Restricted by your admin")
				expect(html).toContain("Your admin turned email off")
				expect(html).toContain("Unpublished changes · v3")
				expect(html).toContain("Insert field…")
				expect(html).not.toMatch(/<fieldset[^>]*disabled/u)
				const ro = yield* HtmlServer.renderToHtml(AgentEditor, {
					...base,
					readOnly: { tone: "neutral", text: "Locked by a workspace owner." },
				})
				expect(ro.html).toMatch(/<fieldset[^>]*disabled/u)
				expect(ro.html).toContain("Locked by a workspace owner.")
			}),
		))
})

// A page that owns one agent, as an app would, for the agent contract.
const PageMessage = UiSchema.TaggedEnum({
	Saved: { name: Schema.optional(Schema.String), instructions: Schema.optional(Schema.String) },
	ChangedElsewhere: {},
	Model: { model: Schema.String },
	Deleted: {},
})
const Page = Html.component({
	name: "Page",
	model: Schema.Struct({ name: Schema.String, instructions: Schema.String, model: Schema.String, deleted: Schema.Boolean }),
	message: PageMessage,
}).make({
	init: () => ({ name: base.name, instructions: base.instructions.value, model: "fast", deleted: false }),
	update: {
		Saved: ($, { name, instructions }) =>
			$.evolve({ name: name ?? $.model.name, instructions: instructions ?? $.model.instructions }),
		ChangedElsewhere: ($) => $.evolve({ instructions: "Changed by someone else." }),
		Model: ($, { model }) => $.evolve({ model }),
		Deleted: ($) => $.evolve({ deleted: true }),
	},
	view: (h, model) =>
		h.div.children(
			!model.deleted &&
				AgentEditor(h, {
					props: {
						...base,
						name: model.name,
						instructions: { ...base.instructions, value: model.instructions },
						model: { ...base.model!, value: model.model },
					},
					onEmit: {
						RequestedSave: ({ name, instructions }) => PageMessage.Saved({ name, instructions }),
						RequestedModel: ({ model }) => PageMessage.Model({ model }),
						RequestedTool: () => PageMessage.ChangedElsewhere(),
						RequestedChoice: () => PageMessage.ChangedElsewhere(),
						RequestedAddKnowledge: () => PageMessage.ChangedElsewhere(),
						RequestedRemoveKnowledge: () => PageMessage.ChangedElsewhere(),
						RequestedPublish: () => PageMessage.ChangedElsewhere(),
						RequestedEdit: () => PageMessage.ChangedElsewhere(),
						RequestedDelete: () => PageMessage.Deleted(),
					},
				}),
			h.output.children(`${model.name}|${model.model}|${model.deleted}`),
		),
})

describe("AgentEditor's agent contract", () => {
	it("edits, saves and follows later changes made elsewhere", () =>
		run(
			Effect.gen(function* () {
				const page = yield* agentPage(Page, {}, ["AgentEditor.*"])
				const saved = yield* page.act(
					{ id: "agent-editor:a1", action: "UpdatedInstructions", input: { text: "Find the company's size." } },
					{ id: "agent-editor:a1", action: "SubmittedSave" },
				)
				expect(saved.results.map((r: { error?: string }) => r.error)).toEqual([undefined, undefined])
				yield* TestHost.settle
				let snap = yield* page.snapshot()
				expect(snap.components[0].state).toMatchObject({ instructions: "Find the company's size.", unsaved: [] })
				// a change made elsewhere after the save shows, rather than the old draft
				page.root.send(PageMessage.ChangedElsewhere())
				yield* TestHost.settle
				snap = yield* page.snapshot()
				expect(snap.components[0].state.instructions).toBe("Changed by someone else.")
			}),
		))

	it("refuses a model the admin restricted, and deletes only against the named agent", () =>
		run(
			Effect.gen(function* () {
				const page = yield* agentPage(Page, {}, ["AgentEditor.*"])
				const refused = yield* page.act({ id: "agent-editor:a1", action: "PickedModel", input: { value: "secret" } })
				expect(refused.results[0].error).toContain("Restricted by your admin")
				const chosen = yield* page.act({ id: "agent-editor:a1", action: "PickedModel", input: { value: "smart" } })
				expect(chosen.results[0].error).toBeUndefined()
				yield* TestHost.settle
				const gone = yield* page.act(
					{ id: "agent-editor:a1", action: "ClickedDelete" },
					{ id: "agent-editor:a1", action: "UpdatedConfirmName", input: { text: "Lead researcher" } },
					{ id: "agent-editor:a1", action: "ConfirmedDelete", target: { id: "a1", name: "Lead researcher" } },
				)
				expect(gone.results.map((r: { error?: string }) => r.error)).toEqual([undefined, undefined, undefined])
				yield* TestHost.settle
				expect(page.root.text()).toContain("Lead researcher|smart|true")
			}),
		))
})

describe("AgentCard", () => {
	const card: AgentCardProps = {
		id: "b1",
		name: "Research bot",
		primary: { on: false },
		access: "request",
	}
	it("stars it as primary and asks for access; a reason disables the star", () =>
		scoped(
			Effect.gen(function* () {
				const s = yield* Story.make(AgentCard, card)
				s.send({ _tag: "ClickedPrimary" }).emitted(AgentCardEvents.RequestedPrimary({ id: "b1", on: true }))
				s.send({ _tag: "ClickedRequestAccess" }).emitted(AgentCardEvents.RequestedAccess({ id: "b1" }))
				const team = yield* Story.make(AgentCard, {
					...card,
					primary: { on: false, disabled: "A team agent can't be your primary agent." },
				})
				team.send({ _tag: "ClickedPrimary" })
			}),
		))

	it("links its name to its page and keeps the reason for screen readers", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const { html } = yield* HtmlServer.renderToHtml(AgentCard, {
					...card,
					href: "/agents/b1",
					status: { tone: "success", label: "Active" },
					primary: { on: false, disabled: "A team agent can't be your primary agent." },
				})
				expect(html).toContain('href="/agents/b1"')
				expect(html).toContain('aria-pressed="false"')
				expect(html).toContain("aria-describedby=\"agent-card-b1-primary-reason\"")
				expect(html).toContain("Request access")
			}),
		))
})
