import { UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Redacted, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Share, ShareEntry, ShareEvents, ShareMessage, type ShareProps } from "../src/Share.ts"
import { run, ssr, textOf } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

const roles = [
	{ value: "view", label: "Can view" },
	{ value: "edit", label: "Can edit" },
	{ value: "full", label: "Full access" },
]

const general = {
	value: "invited",
	options: [
		{ value: "invited", label: "Only people invited", description: "Only people above can open it." },
		{ value: "workspace", label: "Everyone at Acme", description: "Anyone in the workspace can find and open it." },
		{ value: "link", label: "Anyone with the link", lockedReason: "Turned off by your admin" },
	],
}

const props: ShareProps = {
	agentId: "share",
	objectName: "Q3 plan",
	roles,
	maxRole: "edit",
	entries: [
		{ id: "ana", name: "Ana Lopez", detail: "ana@example.com", kind: "person", role: "full", lockedReason: "Owner" },
		{ id: "ben", name: "Ben", kind: "person", role: "edit", you: true },
		{ id: "design", name: "Design", detail: "8 members", kind: "group", role: "view", source: "Inherited from Projects" },
		{ id: "scout", name: "Scout", kind: "agent", role: "view" },
	],
	candidates: [
		{ id: "cy", name: "Cy", detail: "cy@example.com", kind: "person" },
		{ id: "eng", name: "Engineering", kind: "group" },
	],
	defaultRole: "view",
	general,
	can: ["manage"],
	keepOne: { role: "edit", message: "Someone must keep edit access." },
	link: "https://example.com/p/q3",
}

const PageMessage = UiSchema.TaggedEnum({
	Added: { id: Schema.String, role: Schema.String },
	Role: { id: Schema.String, role: Schema.String },
	Removed: { id: Schema.String },
	General: { value: Schema.String },
	Invited: {},
})

const Page = Html.component({
	name: "Page",
	props: Schema.Struct({}),
	model: Schema.Struct({ entries: Schema.Array(ShareEntry), general: Schema.String, invite: Schema.Boolean }),
	message: PageMessage,
}).make({
	init: () => ({ entries: props.entries, general: "invited", invite: false }),
	update: {
		Added: ($, { id, role }) =>
			$.evolve({ entries: [...$.model.entries, { id, name: id, kind: "person" as const, role }] }),
		Role: ($, { id, role }) => $.evolve({ entries: $.model.entries.map((e) => (e.id === id ? { ...e, role } : e)) }),
		Removed: ($, { id }) => $.evolve({ entries: $.model.entries.filter((e) => e.id !== id) }),
		General: ($, { value }) => $.evolve({ general: value }),
		Invited: ($) => $.evolve({ invite: true }),
	},
	view: (h, model) =>
		Share(h, {
			props: {
				...props,
				entries: model.entries,
				general: { ...general, value: model.general },
				invite: model.invite ? { url: INVITE } : {},
			},
			onEmit: {
				RequestedAdd: ({ id, role }) => PageMessage.Added({ id, role }),
				RequestedRole: ({ id, role }) => PageMessage.Role({ id, role }),
				RequestedRemove: ({ id }) => PageMessage.Removed({ id }),
				RequestedGeneral: ({ value }) => PageMessage.General({ value }),
				RequestedInviteLink: () => PageMessage.Invited(),
				RequestedInvite: () => undefined,
				RequestedClose: () => undefined,
			},
		}),
})

const INVITE = Redacted.make("https://example.com/join/abc123")

describe("K-SHARE", () => {
	it("an invite link: asks the app, then shows the link for the person to copy, never to agents", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act, root } = yield* withAgent(Page, {}, { allow: ["Share.*"], confirm: true })
				const before = yield* snapshot("share")
				expect(before.state.inviteLink).toBe("none")
				const made = yield* act([{ id: "share", action: "ClickedInviteLink", target: { inviteLink: "none" } }])
				expect(made.results[0].after.inviteLink).toBe("ready")
				expect(JSON.stringify(made)).not.toContain("abc123")
				yield* TestHost.settle
				expect(root.text()).toContain("Copy invite link")
			}),
		).then(async () => {
			const html = await ssr(Share, { ...props, invite: { url: INVITE, note: "Expires in 7 days." } })
			expect(html).toMatch(/<input [^>]*readonly[^>]*value="https:\/\/example.com\/join\/abc123"/)
			expect(textOf(await ssr(Share, { ...props, invite: {} }))).toContain("Create invite link")
			// outcomes: a pending invite link says it's being made, and the newest refusal shows its reason
			const answered = textOf(
				await ssr(Share, {
					...props,
					invite: {},
					outcomes: [
						{ _tag: "Refused", request: "gone", reason: "An older refusal" },
						{ _tag: "Pending", request: "invite-link" },
						{ _tag: "Refused", request: "link", reason: "Links are off for this page." },
					],
				}),
			)
			expect(answered).toContain("Making a link…")
			expect(answered).toContain("Links are off for this page.")
			expect(answered).not.toContain("An older refusal")
		}))

	it("lists who has access, where it comes from, and what's locked", async () => {
		const html = await ssr(Share, props)
		const text = textOf(html)
		expect(text).toContain("Share “Q3 plan”")
		expect(text).toContain("Ben (you)")
		expect(text).toContain("8 members · Inherited from Projects")
		expect(text).toContain("Owner")
		// the owner's row is a badge, not a select; roles above the person's own are disabled
		expect(html).not.toContain('aria-label="Role for Ana Lopez"')
		expect(html).toMatch(/<option [^>]*value="full"[^>]*disabled/)
		expect(html).toMatch(/<option [^>]*value="link"[^>]*disabled[^>]*>Anyone with the link \(Turned off by your admin\)/)
		const readOnly = textOf(await ssr(Share, { ...props, can: [], readOnlyReason: "Only people with full access can share." }))
		expect(readOnly).toContain("Only people with full access can share.")
		expect(readOnly).not.toContain("Invite")
	})

	it("story: add, change, remove after a confirm, and confirm before widening", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(Share, props)
					s.send(ShareMessage.AddedEntry({ id: "cy", role: "edit" }))
						.emitted(ShareEvents.RequestedAdd({ id: "cy", role: "edit" }))
						.resolve(HtmlCommand.Focus, { found: true })
					// above the person's own access, or not a candidate: nothing is sent
					s.send(ShareMessage.AddedEntry({ id: "eng", role: "full" }))
					s.send(ShareMessage.AddedEntry({ id: "zed", role: "view" }))
					s.send(ShareMessage.PickedRole({ id: "scout", role: "edit" })).emitted(
						ShareEvents.RequestedRole({ id: "scout", role: "edit" }),
					)
					// the only editor can't be lowered; the owner is locked
					s.send(ShareMessage.PickedRole({ id: "ben", role: "view" }))
					s.send(ShareMessage.ClickedRemove({ id: "ana" }))
					expect(s.model.removing).toBeNull()
					s.send(ShareMessage.ClickedRemove({ id: "design" })).resolve(HtmlCommand.Focus, { found: true })
					expect(s.model.removing).toBe("design")
					s.send(ShareMessage.ConfirmedRemove({ id: "design" })).emitted(ShareEvents.RequestedRemove({ id: "design" }))
					s.send(ShareMessage.PickedGeneral({ value: "workspace" }))
					expect(s.model.widening).toBe("workspace")
					s.send(ShareMessage.ConfirmedGeneral({ value: "workspace" })).emitted(
						ShareEvents.RequestedGeneral({ value: "workspace" }),
					)
					s.send(ShareMessage.PickedGeneral({ value: "link" }))
					expect(s.model.widening).toBeNull()
				}),
			),
		))

	it("agents change sharing only with confirmation, naming the entry they change", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act } = yield* withAgent(Page, {}, { allow: ["Share.*"], confirm: true })
				const before = yield* snapshot("share")
				expect(before.state.entries.map((e: { id: string; role: string }) => `${e.id}:${e.role}`)).toEqual([
					"ana:full",
					"ben:edit",
					"design:view",
					"scout:view",
				])
				expect(before.state.maxRole).toBe("edit")
				const above = yield* act([
					{ id: "share", action: "AddedEntry", input: { id: "cy", role: "full" }, target: { id: "cy", role: null } },
				])
				expect(above.results[0].error).toBe("Full access is more than your own access.")
				const added = yield* act([
					{ id: "share", action: "AddedEntry", input: { id: "cy", role: "view" }, target: { id: "cy", role: null } },
				])
				expect(added.results[0].after.entries.at(-1)).toMatchObject({ id: "cy", role: "view" })
				const stale = yield* act([
					{ id: "share", action: "PickedRole", input: { id: "scout", role: "edit" }, target: { id: "scout", role: "edit" } },
				])
				expect(stale.results[0].error).toContain("What your input names is now")
				const changed = yield* act([
					{ id: "share", action: "PickedRole", input: { id: "scout", role: "edit" }, target: { id: "scout", role: "view" } },
				])
				expect(changed.results[0].after.entries.find((e: { id: string }) => e.id === "scout").role).toBe("edit")
				const owner = yield* act([
					{ id: "share", action: "ConfirmedRemove", input: { id: "ana" }, target: { id: "ana", role: "full" } },
				])
				expect(owner.results[0].error).toBe("Owner")
				const removed = yield* act([
					{ id: "share", action: "ConfirmedRemove", input: { id: "design" }, target: { id: "design", role: "view" } },
				])
				expect(removed.results[0].after.entries.map((e: { id: string }) => e.id)).not.toContain("design")
				const widened = yield* act([
					{ id: "share", action: "ConfirmedGeneral", input: { value: "workspace" }, target: { general: "invited" } },
				])
				expect(widened.results[0].after.general).toBe("workspace")
				const locked = yield* act([
					{ id: "share", action: "ConfirmedGeneral", input: { value: "link" }, target: { general: "workspace" } },
				])
				expect(locked.results[0].error).toBe("Turned off by your admin")
			}),
		))

	it("the default policy refuses widening", () =>
		run(
			Effect.gen(function* () {
				const { act } = yield* withAgent(Page, {}, { allow: ["Share.*"] })
				const widen = yield* act([
					{ id: "share", action: "ConfirmedGeneral", input: { value: "workspace" }, target: { general: "invited" } },
				])
				expect(widen.results[0].error).toContain("needs a person to confirm")
			}),
		))
})
