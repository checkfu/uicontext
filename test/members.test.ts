import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Redacted, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { only } from "../src/Emit.ts"
import { Members, type MembersProps } from "../src/Members.ts"
import { run, ssr } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

// K-MEMBERS: people with roles, role changes and removal as requests (removal confirmed inline), an
// invite form that asks for a link, the link shown once, and an agent contract that never reads it.

const HostMessage = UiSchema.TaggedEnum({ Heard: { event: Schema.String } })

const roles = [
	{ value: "owner", label: "Owner" },
	{ value: "admin", label: "Admin" },
	{ value: "member", label: "Member" },
]

const base: MembersProps = {
	people: [
		{ id: "u1", name: "Ana Lima", kind: "person", email: "ana@example.com", role: "owner" },
		{ id: "u2", name: "Bo Chen", kind: "person", email: "bo@example.com", role: "member" },
		{ id: "u3", name: "Cy Park", kind: "person", role: "member", gone: "Removed" },
		{ id: "u4", name: "Di Okafor", kind: "person", role: "member", suspended: true },
	],
	roles,
	me: "u1",
	editable: ["u2"],
	removable: ["u1", "u2"],
	suspendable: ["u1", "u2", "u3", "u4"],
	removeNote: "Their work goes to you.",
	invite: { roles: ["member", "admin"], note: "A link works once, for a week." },
	agentId: "members",
}

const Host = Html.component({
	name: "Host",
	props: Schema.Struct({ invitation: Schema.optional(Schema.Redacted(Schema.String)), loading: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ heard: [] }),
	update: { Heard: ($, { event }) => $.evolve({ heard: (h) => [...h, event] }) },
	view: (h, model) =>
		h.div.children(
			Members(h, {
				props: { ...base, people: h.props.loading === true ? null : base.people, invitation: h.props.invitation ?? null },
				onEmit: {
					RequestedInvite: ({ email, role }) => HostMessage.Heard({ event: `invite:${email}:${role}` }),
					RequestedRole: ({ person, role }) => HostMessage.Heard({ event: `role:${person}:${role}` }),
					RequestedRemove: ({ person }) => HostMessage.Heard({ event: `remove:${person}` }),
					RequestedResend: ({ invitation }) => HostMessage.Heard({ event: `resend:${invitation}` }),
					RequestedRevoke: ({ invitation }) => HostMessage.Heard({ event: `revoke:${invitation}` }),
					RequestedSuspend: ({ person }) => HostMessage.Heard({ event: `suspend:${person}` }),
					RequestedRestore: ({ person }) => HostMessage.Heard({ event: `restore:${person}` }),
				},
			}),
			h.output.children(model.heard.join(" ")),
		),
})

// accepts every invitation at once, as an app does once it's sent
const AcceptingMessage = UiSchema.TaggedEnum({ Sent: {} })
const Accepting = Html.component({
	name: "Accepting",
	model: Schema.Struct({ accepted: Schema.Boolean }),
	message: AcceptingMessage,
}).make({
	init: () => ({ accepted: false }),
	update: { Sent: ($) => $.evolve({ accepted: true }) },
	view: (h, model) =>
		Members(h, {
			props: { ...base, outcome: model.accepted ? { _tag: "Accepted", request: "invite" } : null },
			onEmit: only({ RequestedInvite: () => AcceptingMessage.Sent() }),
		}),
})

const heard = (root: TestHost.TestRoot<any, any, any, any>) => Locator.textOf(root.get(Locator.tag("output")))

describe("K-MEMBERS", () => {
	it("lists people with their roles, marks you, and shows a role select only where you may change it", async () => {
		const html = await ssr(Host, {})
		expect(html).toContain("Ana Lima (you)")
		expect(html).toContain(`aria-label="Bo Chen's role"`)
		expect(html).not.toContain(`aria-label="Ana Lima's role"`)
		expect(html).toContain("Removed")
		// you can't remove yourself from here, and a removed person has nothing to do
		expect(html).toContain('aria-label="Remove Bo Chen"')
		expect(html).not.toContain('aria-label="Remove Ana Lima"')
		expect(html).not.toContain('aria-label="Remove Cy Park"')
		expect(html).toContain('<form aria-label="Invite someone"')
		expect(await ssr(Host, { loading: true })).toContain("Loading people")
	})

	it("asks to change a role, and confirms a removal inline before asking", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, {})
				yield* TestHost.settle
				Locator.fire(root.get(Locator.attr("aria-label", "Bo Chen's role")), "change", { value: "admin" })
				Locator.fire(root.get(Locator.attr("aria-label", "Remove Bo Chen")), "click", {})
				yield* TestHost.settle
				expect(root.text()).toContain("Their work goes to you.")
				Locator.fire(root.get(Locator.text("Keep")), "click", {})
				yield* TestHost.settle
				expect(root.text()).not.toContain("Their work goes to you.")
				Locator.fire(root.get(Locator.attr("aria-label", "Remove Bo Chen")), "click", {})
				yield* TestHost.settle
				const remove = root.all(Locator.tag("button")).find((b) => Locator.textOf(b) === "Remove Bo")!
				Locator.fire(remove, "click", {})
				yield* TestHost.settle
				expect(heard(root)).toBe("role:u2:admin remove:u2")
			}),
		))

	it("asks for an invitation with the email and role, then shows the link once with Copy", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, {})
				yield* TestHost.settle
				Locator.fire(root.get(Locator.attr("type", "email")), "input", { value: " dee@example.com " })
				const select = root.all(Locator.tag("select")).find((s) => s.attrs?.["aria-label"] === undefined)!
				Locator.fire(select, "change", { value: "admin" })
				yield* TestHost.settle
				Locator.fire(root.get(Locator.attr("aria-label", "Invite someone")), "submit", {})
				yield* TestHost.settle
				expect(heard(root)).toBe("invite:dee@example.com:admin")
				const shown = yield* TestHost.mount(Host, { invitation: Redacted.make("https://app.test/join/i1?code=k") })
				yield* TestHost.settle
				expect(shown.all(Locator.attr("role", "status")).map((s) => Locator.textOf(s)).join(" ")).toContain("https://app.test/join/i1?code=k")
				expect(shown.text()).toContain("Copy")
			}),
		))

	it("empties the email once the invitation is accepted, and keeps the button's width as its words change", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Accepting, {})
				yield* TestHost.settle
				const field = () => root.get(Locator.attr("type", "email"))
				Locator.fire(field(), "input", { value: "dee@example.com" })
				yield* TestHost.settle
				expect(field().props?.["value"]).toBe("dee@example.com")
				Locator.fire(root.get(Locator.attr("aria-label", "Invite someone")), "submit", {})
				yield* TestHost.settle
				expect(field().props?.["value"] ?? "").toBe("")
				// every label stays in the button; only the current one is read
				const labels = root.all(Locator.tag("span")).filter((s) => ["Make invitation link", "Send invitation"].includes(Locator.textOf(s)))
				expect(labels).toHaveLength(2)
				expect(labels.filter((s) => s.attrs?.["aria-hidden"] === undefined).map((s) => Locator.textOf(s))).toEqual(["Make invitation link"])
			}),
		))

	it("suspends someone at once, and restores a suspended person, never yourself or someone gone", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, {})
				yield* TestHost.settle
				expect(root.text()).toContain("Suspended")
				// a suspended person's role can't change until they're back
				expect(root.all(Locator.attr("aria-label", "Di Okafor's role"))).toHaveLength(0)
				expect(root.all(Locator.attr("aria-label", "Suspend Ana Lima"))).toHaveLength(0)
				expect(root.all(Locator.attr("aria-label", "Suspend Cy Park"))).toHaveLength(0)
				Locator.fire(root.get(Locator.attr("aria-label", "Suspend Bo Chen")), "click", {})
				Locator.fire(root.get(Locator.attr("aria-label", "Restore Di Okafor")), "click", {})
				yield* TestHost.settle
				expect(heard(root)).toBe("suspend:u2 restore:u4")
			}),
		))

	it("lets agents invite, change roles and remove against the current state, but never read the link", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act } = yield* withAgent(
					Host,
					{ invitation: Redacted.make("https://app.test/join/i1?code=secret") },
					{ allow: ["Members.*"], confirm: true },
				)
				const state = (yield* snapshot("members")).state
				expect(state.invitationMade).toBe(true)
				expect(JSON.stringify(state)).not.toContain("secret")
				const stale = yield* act([
					{ id: "members", action: "PickedRole", input: { person: "u2", role: "admin" }, target: { person: "u2", role: "admin" } },
				])
				expect(stale.results[0].error).toBeDefined()
				const notYours = yield* act([
					{ id: "members", action: "PickedRole", input: { person: "u1", role: "member" }, target: { person: "u1", role: "owner" } },
				])
				expect(notYours.results[0].error).toContain("can't change Ana Lima's role")
				const yourself = yield* act([
					{ id: "members", action: "ConfirmedRemove", input: { person: "u1" }, target: { person: "u1", name: "Ana Lima" } },
				])
				expect(yourself.results[0].error).toContain("can't remove Ana Lima")
				const again = yield* act([{ id: "members", action: "ClickedSuspend", input: { person: "u4" }, target: { person: "u4", name: "Di Okafor" } }])
				expect(again.results[0].error).toContain("already suspended")
				const role = yield* act([{ id: "members", action: "PickedInviteRole", input: { role: "owner" } }])
				expect(role.results[0].error).toContain("can't give owner")
			}),
		))
})
