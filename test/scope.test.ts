import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
	resolveScope,
	ScopeSetting,
	ScopeSettingEvents,
	ScopeSettingMessage,
	type ScopeSettingProps,
	ScopeTree,
} from "../src/Scope.ts"
import { run, ssr, textOf } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

const org = { id: "org", label: "Organization", value: "mention", href: "/settings" }
const team = { id: "eng", label: "Engineering", value: "auto" }
const channel = { id: "design", label: "#design" }

const options = [
	{ value: "mention", label: "Only when mentioned", description: "Replies only when someone @-mentions it." },
	{ value: "auto", label: "Respond automatically", description: "Answers questions it can help with." },
	{ value: "awake", label: "Always awake", lockedReason: "Needs the Business plan" },
]

const setting: ScopeSettingProps = {
	agentId: "participation",
	label: "How it takes part",
	options,
	levels: [org, team, channel],
	can: ["edit"],
}

const PageMessage = UiSchema.TaggedEnum({ Set: { value: Schema.NullOr(Schema.String) } })

const Page = Html.component({
	name: "Page",
	props: Schema.Struct({}),
	model: Schema.Struct({ value: Schema.NullOr(Schema.String) }),
	message: PageMessage,
}).make({
	init: () => ({ value: null }),
	update: { Set: ($, { value }) => $.evolve({ value }) },
	view: (h, model) =>
		ScopeSetting(h, {
			props: { ...setting, levels: [org, team, model.value === null ? channel : { ...channel, value: model.value }] },
			onEmit: {
				RequestedInherit: () => PageMessage.Set({ value: null }),
				RequestedChange: ({ value }) => PageMessage.Set({ value }),
			},
		}),
})

describe("K-SCOPE", () => {
	it("resolves the value, where it comes from, and enforcement", () => {
		const inherited = resolveScope([org, team, channel])
		expect(inherited).toMatchObject({ value: "auto", setHere: false, overridden: false })
		expect(inherited.source?.id).toBe("eng")
		const overridden = resolveScope([org, team, { ...channel, value: "mention" }])
		expect(overridden).toMatchObject({ value: "mention", setHere: true, overridden: true })
		expect(overridden.inherited).toMatchObject({ value: "auto" })
		const same = resolveScope([org, { ...channel, value: "mention" }])
		expect(same).toMatchObject({ setHere: true, overridden: false })
		const enforced = resolveScope([{ ...org, enforced: true }, team, { ...channel, value: "auto" }])
		expect(enforced).toMatchObject({ value: "mention", setHere: false })
		expect(enforced.enforcedBy?.id).toBe("org")
		expect(resolveScope([{ id: "root", label: "All of it" }]).value).toBeNull()
	})

	it("renders inherit with the inherited value and its level, then the options", async () => {
		const html = await ssr(ScopeSetting, setting)
		const text = textOf(html)
		expect(text).toContain("From Engineering")
		expect(text).toContain("Inherit: Respond automatically from Engineering")
		expect(html).toMatch(/<input [^>]*type="radio"[^>]*value="awake"[^>]*disabled/)
		expect(html).toContain("<fieldset")
		expect(html).toContain("<legend")
		const root = textOf(await ssr(ScopeSetting, { ...setting, levels: [org] }))
		expect(root).not.toContain("Inherit")
		const enforced = textOf(await ssr(ScopeSetting, { ...setting, levels: [{ ...org, enforced: true }, team, channel] }))
		expect(enforced).toContain("Enforced by Organization")
		expect(enforced).toContain("can't change here")
		const select = await ssr(ScopeSetting, { ...setting, control: "select" })
		expect(select).toContain("<select")
		expect(textOf(select)).toContain("Inherit: Respond automatically (from Engineering)")
	})

	it("story: set a value here, then inherit again; locked and enforced values send nothing", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(ScopeSetting, setting)
					s.send(ScopeSettingMessage.PickedValue({ value: "mention" })).emitted(
						ScopeSettingEvents.RequestedChange({ value: "mention" }),
					)
					s.send(ScopeSettingMessage.PickedValue({ value: "awake" }))
					s.send(ScopeSettingMessage.PickedInherit())
					const set = yield* Story.make(ScopeSetting, { ...setting, levels: [org, team, { ...channel, value: "mention" }] })
					set.send(ScopeSettingMessage.PickedInherit()).emitted(ScopeSettingEvents.RequestedInherit())
					const enforced = yield* Story.make(ScopeSetting, {
						...setting,
						levels: [{ ...org, enforced: true }, team, channel],
					})
					enforced.send(ScopeSettingMessage.PickedValue({ value: "auto" }))
				}),
			),
		))

	it("agents set or clear a value here, consequential and naming the current value", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act } = yield* withAgent(Page, {}, { allow: ["ScopeSetting.*"], confirm: true })
				const before = yield* snapshot("participation")
				expect(before.state).toMatchObject({
					value: "auto",
					from: "Engineering",
					setHere: false,
					inherited: { value: "auto", from: "Engineering" },
				})
				expect(before.actions.map((a: { name: string }) => a.name)).toEqual(["PickedValue"])
				const locked = yield* act([
					{ id: "participation", action: "PickedValue", input: { value: "awake" }, target: { value: "auto", setHere: false } },
				])
				expect(locked.results[0].error).toBe("Needs the Business plan")
				const set = yield* act([
					{ id: "participation", action: "PickedValue", input: { value: "mention" }, target: { value: "auto", setHere: false } },
				])
				expect(set.results[0].after).toMatchObject({ value: "mention", setHere: true, from: "#design" })
				const back = yield* act([
					{ id: "participation", action: "PickedInherit", target: { value: "mention", setHere: true } },
				])
				expect(back.results[0].after).toMatchObject({ value: "auto", setHere: false })
			}),
		))

	it("the default policy refuses an agent's change unless the setting says it isn't consequential", () =>
		run(
			Effect.gen(function* () {
				const { act } = yield* withAgent(Page, {}, { allow: ["ScopeSetting.*"] })
				const refused = yield* act([
					{ id: "participation", action: "PickedValue", input: { value: "mention" }, target: { value: "auto", setHere: false } },
				])
				expect(refused.results[0].error).toContain("needs a person to confirm")
			}),
		))

	it("the tree marks the current scope and the ones with overrides", async () => {
		const Tree = Html.component({ name: "Tree", model: Schema.Null, message: Schema.Never }).make({
			init: () => null,
			update: {},
			view: (h) =>
				ScopeTree(h, {
					label: "Scopes",
					current: "design",
					nodes: [
						{
							id: "org",
							label: "Organization",
							href: "/s/org",
							children: [
								{ id: "eng", label: "Engineering", href: "/s/eng", overrides: 2, children: [{ id: "design", label: "#design", href: "/s/design", overrides: 1 }] },
							],
						},
					],
				}),
		})
		const html = await ssr(Tree, {})
		expect(html).toContain('<nav aria-label="Scopes"')
		expect(html).toMatch(/<a [^>]*href="\/s\/design"[^>]*aria-current="page"/)
		expect(html).toContain('aria-label="2 overrides"')
		expect((html.match(/<ul/g) ?? []).length).toBe(3)
	})
})
