import { UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Redacted, Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
	SecretField,
	SecretFieldEvents,
	SecretFieldMessage,
	type SecretFieldProps,
	savedText,
	ShownOnce,
	Vault,
	VaultEvents,
	VaultMessage,
	type VaultProps,
} from "../src/Secret.ts"
import { run, ssr, textOf } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

const TOKEN = "sk-test-0123456789abcdef"
const saved = { at: "2026-11-03T15:00:00Z", actor: { id: "ana", name: "Ana", kind: "person" as const }, hint: "ends in cdef" }

const field: SecretFieldProps = {
	agentId: "service-key",
	label: "Service API key",
	saved,
	can: ["edit", "remove"],
	usedBy: "Used by 2 preflight scripts",
	removeWarning: "Sessions that use it fail until it's replaced.",
	timeZone: "UTC",
}

const PageMessage = UiSchema.TaggedEnum({ Saved: {}, Removed: {} })

const Page = Html.component({
	name: "Page",
	props: Schema.Struct({}),
	model: Schema.Struct({ saved: Schema.Boolean }),
	message: PageMessage,
}).make({
	init: () => ({ saved: true }),
	update: {
		Saved: ($) => $.evolve({ saved: true }),
		Removed: ($) => $.evolve({ saved: false }),
	},
	view: (h, model) =>
		SecretField(h, {
			props: { ...field, saved: model.saved ? saved : null },
			onEmit: {
				RequestedSave: () => PageMessage.Saved(),
				RequestedRemove: () => PageMessage.Removed(),
				RequestedCancel: () => undefined,
			},
		}),
})

const items: VaultProps["items"] = [
	{ id: "gh", name: "GITHUB_TOKEN", kind: "Token", saved, usedBy: "Used by 3 sessions" },
	{
		id: "login",
		name: "Work email",
		kind: "Login",
		detail: "mail.example.com · ana@example.com",
		saved: { at: "2026-10-01T09:00:00Z" },
		agentNote: { actor: { id: "scout", name: "Scout", kind: "agent" }, body: "Used for the Monday report." },
		inputs: [{ name: "password", label: "New password", autocomplete: "new-password" }],
	},
	{ id: "shared", name: "Team card", kind: "Card", saved, lockedReason: "Shared by Ben" },
]

const VaultPageMessage = UiSchema.TaggedEnum({ Removed: { id: Schema.String } })

const VaultPage = Html.component({
	name: "VaultPage",
	props: Schema.Struct({}),
	model: Schema.Struct({ removed: Schema.Array(Schema.String) }),
	message: VaultPageMessage,
}).make({
	init: () => ({ removed: [] }),
	update: { Removed: ($, { id }) => $.evolve({ removed: [...$.model.removed, id] }) },
	view: (h, model) =>
		Vault(h, {
			props: {
				agentId: "vault",
				label: "Vault",
				addLabel: "Add item",
				items: items.filter((item) => !model.removed.includes(item.id)),
				timeZone: "UTC",
			},
			onEmit: {
				RequestedAdd: () => undefined,
				RequestedReplace: () => undefined,
				RequestedRemove: ({ id }) => VaultPageMessage.Removed({ id }),
				RequestedRotate: () => undefined,
			},
		}),
})

describe("K-SECRET", () => {
	it("says when a secret was saved, never what it is", async () => {
		expect(savedText(saved, "UTC", "en-US")).toBe("Saved Nov 3, 2026 by Ana · ends in cdef")
		const html = await ssr(SecretField, field)
		expect(textOf(html)).toContain("Service API key")
		expect(textOf(html)).toContain("Saved Nov 3, 2026 by Ana")
		expect(textOf(html)).toContain("Used by 2 preflight scripts")
		expect(html).toContain('aria-label="Replace Service API key"')
		expect(html).not.toContain("<input")
	})

	it("an empty secret renders a write-only password input, empty on the server", async () => {
		const html = await ssr(SecretField, { ...field, saved: null })
		expect(html).toMatch(/<input [^>]*type="password"/)
		expect(html).toContain('autocomplete="new-password"')
		expect(html).toMatch(/<input [^>]*name="value"/)
		expect(html).not.toMatch(/<input [^>]*name="value"[^>]*value=/)
		expect(textOf(html)).toContain("Nobody can view it after you save it.")
	})

	it("story: replace, refuse an empty value, then hand the value to the app redacted", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(SecretField, field)
					s.send(SecretFieldMessage.ClickedReplace()).resolve(HtmlCommand.Focus, { found: true })
					expect(s.model.mode).toBe("replacing")
					s.send(SecretFieldMessage.SubmittedSecret({ values: { value: Redacted.make("  ") } }))
					expect(s.model.problem).toBe("New value is required.")
					const values = { value: Redacted.make(TOKEN) }
					s.send(SecretFieldMessage.SubmittedSecret({ values })).emitted(SecretFieldEvents.RequestedSave({ values }))
					expect(s.model.mode).toBe("view")
					expect(JSON.stringify(s.model)).not.toContain(TOKEN)
					expect(String(values.value)).toBe("<redacted>")
				}),
			),
		))

	it("story: remove asks first, and Keep backs out", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(SecretField, field)
					s.send(SecretFieldMessage.ClickedRemove()).resolve(HtmlCommand.Focus, { found: true })
					expect(s.model.mode).toBe("removing")
					s.send(SecretFieldMessage.ClickedKeep()).resolve(HtmlCommand.Focus, { found: true })
					expect(s.model.mode).toBe("view")
					s.send(SecretFieldMessage.ClickedRemove()).resolve(HtmlCommand.Focus, { found: true })
					s.send(SecretFieldMessage.ConfirmedRemove()).emitted(SecretFieldEvents.RequestedRemove())
					const locked = yield* Story.make(SecretField, { ...field, lockedReason: "Set by your admin" })
					locked.send(SecretFieldMessage.ClickedRemove())
					locked.send(SecretFieldMessage.ConfirmedRemove())
					expect(locked.model.mode).toBe("view")
				}),
			),
		))

	it("agents can open the field for a person and remove with confirmation, and never see a value", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act, root } = yield* withAgent(Page, {}, { allow: ["SecretField.*"], confirm: true })
				const before = yield* snapshot("service-key")
				expect(before.state).toMatchObject({ state: "saved", savedAt: saved.at, savedBy: "Ana" })
				expect(JSON.stringify(before)).not.toContain("cdef")
				expect(before.actions.map((a: { name: string }) => a.name)).toEqual(["ClickedReplace", "ConfirmedRemove"])
				const typed = yield* act([{ id: "service-key", action: "SubmittedSecret", input: { values: { value: TOKEN } } }])
				expect(typed.results[0].error).toBeDefined()
				const opened = yield* act([{ id: "service-key", action: "ClickedReplace" }])
				expect(opened.results[0].after).toMatchObject({ state: "entering" })
				yield* TestHost.settle
				expect(root.text()).toContain("Save securely")
				const stale = yield* act([
					{ id: "service-key", action: "ConfirmedRemove", target: { label: "Service API key", savedAt: "2020-01-01" } },
				])
				expect(stale.results[0].error).toContain("changed since your snapshot")
				const removed = yield* act([
					{ id: "service-key", action: "ConfirmedRemove", target: { label: "Service API key", savedAt: saved.at } },
				])
				expect(removed.results[0].after).toMatchObject({ savedAt: null })
			}),
		))

	it("the default policy refuses an agent's remove", () =>
		run(
			Effect.gen(function* () {
				const { act } = yield* withAgent(Page, {}, { allow: ["SecretField.*"] })
				const refused = yield* act([
					{ id: "service-key", action: "ConfirmedRemove", target: { label: "Service API key", savedAt: saved.at } },
				])
				expect(refused.results[0].error).toContain("needs a person to confirm")
			}),
		))

	it("the vault lists names and dates; locked items have no controls", async () => {
		const html = await ssr(Vault, { label: "Vault", items, timeZone: "UTC" })
		const text = textOf(html)
		expect(text).toContain("GITHUB_TOKEN")
		expect(text).toContain("mail.example.com · ana@example.com")
		expect(text).toContain("Scout: Used for the Monday report.")
		expect(text).toContain("Shared by Ben")
		expect(html).not.toContain('aria-label="Remove Team card"')
		const empty = textOf(await ssr(Vault, { label: "Vault", items: [] }))
		expect(empty).toContain("Nothing saved yet")
	})

	it("story: the vault replaces inline and removes after a confirm", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(Vault, { label: "Vault", items })
					s.send(VaultMessage.ClickedReplace({ id: "shared" }))
					expect(s.model.replacing).toBeNull()
					s.send(VaultMessage.ClickedReplace({ id: "login" })).resolve(HtmlCommand.Focus, { found: true })
					expect(s.model.replacing).toBe("login")
					s.send(VaultMessage.SubmittedReplace({ id: "login", values: {} }))
					expect(s.model.problem).toBe("New password is required.")
					const values = { password: Redacted.make("hunter2") }
					s.send(VaultMessage.SubmittedReplace({ id: "login", values })).emitted(
						VaultEvents.RequestedReplace({ id: "login", values }),
					)
					s.send(VaultMessage.ClickedRemove({ id: "gh" })).resolve(HtmlCommand.Focus, { found: true })
					expect(s.model.removing).toBe("gh")
					s.send(VaultMessage.ConfirmedRemove({ id: "gh" })).emitted(VaultEvents.RequestedRemove({ id: "gh" }))
				}),
			),
		))

	it("agents remove a vault item only against the current list", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act } = yield* withAgent(VaultPage, {}, { allow: ["Vault.*"], confirm: true })
				const before = yield* snapshot("vault")
				expect(before.state.items.map((i: { id: string }) => i.id)).toEqual(["gh", "login", "shared"])
				const locked = yield* act([
					{ id: "vault", action: "ConfirmedRemove", input: { id: "shared" }, target: { id: "shared" } },
				])
				expect(locked.results[0].error).toBe("shared can't be removed here.")
				const stale = yield* act([
					{ id: "vault", action: "ConfirmedRemove", input: { id: "gh" }, target: { id: "gh", name: "GITHUB_TOKEN", savedAt: "2020-01-01" } },
				])
				expect(stale.results[0].error).toContain("What your input names is now")
				const done = yield* act([
					{ id: "vault", action: "ConfirmedRemove", input: { id: "gh" }, target: { id: "gh", name: "GITHUB_TOKEN", savedAt: saved.at } },
				])
				expect(done.results[0].after.items.map((i: { id: string }) => i.id)).toEqual(["login", "shared"])
			}),
		))

	it("a token shown once is in the page for the person, and not in the agent's snapshot", async () => {
		const html = await ssr(ShownOnce, { label: "Personal access token", value: Redacted.make(TOKEN), doneLabel: "Done" })
		expect(html).toContain(`value="${TOKEN}"`)
		expect(html).toContain("readonly")
		expect(textOf(html)).toContain("You won't be able to see it again.")
		await run(
			Effect.gen(function* () {
				const { registry } = yield* withAgent(
					ShownOnce,
					{ agentId: "pat", label: "Personal access token", value: Redacted.make(TOKEN) },
					{ allow: ["ShownOnce.*"] },
				)
				const entry = registry.get("pat")
				expect(entry).toBeDefined()
				expect(JSON.stringify(entry?.snapshot())).not.toContain(TOKEN)
				expect(entry?.actions()).toEqual([])
			}),
		)
	})
})
