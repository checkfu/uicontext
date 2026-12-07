import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Redacted, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { MembersEvents, type MembersProps } from "../../src/Members.core.ts"
import { toggleReaction } from "../../src/Channel.core.ts"
import { Reaction } from "../../src/domain/Comment.ts"
import { Members } from "../../src/native/Members.ts"
import { type ReactionsOptions, Reactions } from "../../src/native/Reactions.ts"
import { themeSource } from "../../src/native/Theme.ts"
import type { ReactionsOptions as WebReactionsOptions } from "../../src/Reactions.ts"
import { role } from "./native.ts"

// Family F on a phone: the stateful pieces that share a core with the browser, driven by touch.

const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | TestHost.TestHost>) =>
	effect.pipe(Effect.scoped, Effect.provide(TestHost.layer()), Effect.runPromise)

const press = { x: 0, y: 0 }

type Covers<Native, Web> = { readonly [K in keyof Web]-?: K extends keyof Native ? (Web[K] extends Native[K] ? true : K) : K }[keyof Web]
const parity = <T extends true>(_: T) => _

// the same options; the picker's sheet takes the popover's place
parity<Covers<ReactionsOptions<never>, WebReactionsOptions<never>>>(true)

const ReactMessage = UiSchema.TaggedEnum({ Reacted: { emoji: Schema.String, on: Schema.Boolean }, ToggledPicker: { open: Schema.Boolean } })

const ReactHarness = Native.component({
	name: "ReactHarness",
	props: Schema.Struct({ react: Schema.Boolean }),
	model: Schema.Struct({ reactions: Schema.Array(Reaction), open: Schema.Boolean }),
	message: ReactMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ reactions: [{ emoji: "👍", count: 2, mine: false, names: ["Ada", "Ben"] }], open: false }),
	update: {
		Reacted: ($, { emoji, on }) => $.evolve({ reactions: toggleReaction($.model.reactions, emoji, on), open: false }),
		ToggledPicker: ($, { open }) => $.evolve({ open }),
	},
	view: (h, model) =>
		h.view.children(
			Reactions(h, {
				reactions: model.reactions,
				onToggle: (emoji, on) => ReactMessage.Reacted({ emoji, on }),
				picker: { id: "react-m1", open: model.open, onOpenChange: (open) => ReactMessage.ToggledPicker({ open }) },
				...(h.props.react ? {} : { can: [] }),
			}),
		),
})

describe("reactions on native", () => {
	it("adds the reader's reaction from a chip and from the sheet, and takes it back", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ReactHarness, { react: true })
				yield* play.fire(role("button", { name: "👍 2: Ada and Ben reacted" }), "press", press)
				yield* play.expect(role("button", { name: "👍 3: Ada and Ben reacted, including you" })).toExist()
				yield* play.fire(role("button", { name: "Add a reaction" }), "press", press)
				yield* play.fire(role("button", { name: "React with 🚀" }), "press", press)
				yield* play.expect(role("button", { name: "React with 🚀" })).toBeAbsent()
				yield* play.expect(Locator.text("🚀")).toExist()
				yield* play.fire(role("button", { name: /^👍 3/u }), "press", press)
				expect(play.root.model()?.reactions[0]).toMatchObject({ emoji: "👍", count: 2, mine: false })
			}),
		))

	it("shows chips a reader without `react` can't press, and no picker", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ReactHarness, { react: false })
				yield* play.expect(role("button", { name: "Add a reaction" })).toBeAbsent()
				const chip = play.root.get(role("button", { name: /^👍 2/u }))
				expect(chip.props?.accessibilityState).toMatchObject({ disabled: true })
			}),
		))
})

const members: MembersProps = {
	people: [
		{ id: "u1", name: "Ana Lima", kind: "person", email: "ana@example.com", role: "owner" },
		{ id: "u2", name: "Bo Chen", kind: "person", email: "bo@example.com", role: "member" },
		{ id: "u3", name: "Cy Park", kind: "person", role: "member", gone: "Removed" },
	],
	roles: [
		{ value: "owner", label: "Owner" },
		{ value: "admin", label: "Admin", description: "Manages people and billing" },
		{ value: "member", label: "Member" },
	],
	me: "u1",
	editable: ["u2"],
	removable: ["u1", "u2"],
	removeNote: "Their work goes to you.",
	invitations: [{ id: "i1", email: "di@example.com", role: "member", sent: "Sent Nov 28" }],
	invite: { roles: ["member", "admin"], note: "A link works once, for a week." },
}

describe("members on native", () => {
	it("changes a role from a sheet, and removes someone only after Keep or Remove", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Members, members)
				yield* play.expect(Locator.text("Ana Lima (you)")).toExist()
				yield* play.expect(Locator.text("2 members")).toExist()
				// you can't remove yourself here, and Cy is gone
				yield* play.expect(Locator.testId("remove-u1")).toBeAbsent()
				yield* play.fire(role("button", { name: "Bo Chen's role: Member" }), "press", press)
				yield* play.expect(Locator.text("Manages people and billing")).toExist()
				yield* play.fire(role("radio", { name: "Admin" }), "press", press)
				expect(play.root.emitted).toContainEqual(MembersEvents.RequestedRole({ person: "u2", role: "admin" }))
				yield* play.expect(Locator.text("Manages people and billing")).toBeAbsent()
				yield* play.fire(Locator.testId("remove-u2"), "press", press)
				yield* play.expect(Locator.text("Their work goes to you.")).toExist()
				yield* play.fire(role("button", { name: "Keep" }), "press", press)
				yield* play.expect(Locator.text("Their work goes to you.")).toBeAbsent()
				yield* play.fire(Locator.testId("remove-u2"), "press", press)
				yield* play.fire(role("button", { name: "Remove Bo Chen" }), "press", press)
				expect(play.root.emitted).toContainEqual(MembersEvents.RequestedRemove({ person: "u2" }))
			}),
		))

	it("invites with a role, resends and revokes, and shows the link once", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Members, { ...members, invitation: Redacted.make("https://example.com/join/abc") })
				yield* play.fire(Locator.testId("invite-email"), "input", { value: "eve@example.com" })
				yield* play.fire(role("button", { name: "Role: Member" }), "press", press)
				yield* play.fire(role("radio", { name: "Admin" }), "press", press)
				yield* play.fire(role("button", { name: "Send invitation" }), "press", press)
				expect(play.root.emitted).toContainEqual(MembersEvents.RequestedInvite({ email: "eve@example.com", role: "admin" }))
				yield* play.fire(Locator.testId("resend-i1"), "press", press)
				yield* play.fire(Locator.testId("revoke-i1"), "press", press)
				expect(play.root.emitted).toContainEqual(MembersEvents.RequestedResend({ invitation: "i1" }))
				expect(play.root.emitted).toContainEqual(MembersEvents.RequestedRevoke({ invitation: "i1" }))
				yield* play.expect(Locator.text("https://example.com/join/abc")).toExist()
				yield* play.expect(role("button", { name: "Share link" })).toExist()
			}),
		))

	it("draws placeholders while people load, and searches a long list", () =>
		run(
			Effect.gen(function* () {
				const loading = yield* Play.make(Members, { ...members, people: null })
				yield* loading.expect(Locator.text("Ana Lima (you)")).toBeAbsent()
				const many = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, name: `Person ${i}`, kind: "person" as const, role: "member" }))
				const play = yield* Play.make(Members, { ...members, people: many })
				yield* play.fire(Locator.testId("member-search"), "input", { value: "person 11" })
				yield* play.expect(Locator.text("1 of 12 match")).toExist()
				yield* play.fire(Locator.testId("member-search"), "input", { value: "zz" })
				yield* play.fire(role("button", { name: "Clear search" }), "press", press)
				yield* play.expect(Locator.text("12 members")).toExist()
			}),
		))
})
