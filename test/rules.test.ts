import { UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
	effectiveMode,
	PlainRules,
	PlainRulesEvents,
	PlainRulesMessage,
	type PlainRulesProps,
	RuleList,
	ruleProblem,
	ToolRule,
	ToolRules,
	ToolRulesEvents,
	ToolRulesMessage,
	type ToolRulesProps,
} from "../src/Rules.ts"
import { run, ssr, textOf } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

const tools: ToolRulesProps = {
	agentId: "tools",
	label: "Code host tools",
	rules: [
		{ id: "read", name: "Read files", mode: "allow" },
		{ id: "pr", name: "Open pull requests", inherited: { mode: "ask", from: "Organization" } },
		{ id: "push", name: "Push to main", mode: "allow", inherited: { mode: "ask", from: "Organization" } },
		{ id: "delete", name: "Delete repositories", mode: "block", lockedReason: "Blocked by your organization" },
		{ id: "deps", name: "Install dependencies", mode: "ask", unavailable: { block: "Setup needs it" } },
	],
	can: ["edit"],
	note: "Sending money always asks.",
}

const ToolsMessage = UiSchema.TaggedEnum({
	Mode: { id: Schema.String, mode: Schema.String },
	Reset: { id: Schema.String },
})

const ToolsPage = Html.component({
	name: "ToolsPage",
	props: Schema.Struct({}),
	model: Schema.Struct({ rules: Schema.Array(ToolRule) }),
	message: ToolsMessage,
}).make({
	init: () => ({ rules: tools.rules }),
	update: {
		Mode: ($, { id, mode }) => $.evolve({ rules: $.model.rules.map((r) => (r.id === id ? { ...r, mode } : r)) }),
		Reset: ($, { id }) =>
			$.evolve({
				rules: $.model.rules.map((r) => {
					if (r.id !== id) return r
					const { mode: _, ...rest } = r
					return rest
				}),
			}),
	},
	view: (h, model) =>
		ToolRules(h, {
			props: { ...tools, rules: model.rules },
			onEmit: {
				RequestedMode: ({ id, mode }) => ToolsMessage.Mode({ id, mode }),
				RequestedReset: ({ id }) => ToolsMessage.Reset({ id }),
			},
		}),
})

const plain: PlainRulesProps = {
	agentId: "plain",
	label: "Permission rules",
	precedence: "Ask first wins over Allow.",
	maxLength: 40,
	lists: [
		{ id: "allow", label: "Allow", limit: 2, rules: [{ id: "a1", text: "Reply in threads", actor: { id: "ana", name: "Ana", kind: "person" } }] },
		{ id: "ask", label: "Ask first", limit: 2, rules: [] },
	],
	recent: [
		{ id: "c1", text: "Post to #general", result: "Held for approval", list: "allow", suggestion: "Post in #general" },
	],
	can: ["edit"],
}

const PlainMessage = UiSchema.TaggedEnum({
	Added: { list: Schema.String, text: Schema.String },
	Removed: { list: Schema.String, id: Schema.String },
})

const PlainPage = Html.component({
	name: "PlainPage",
	props: Schema.Struct({}),
	model: Schema.Struct({ lists: Schema.Array(RuleList) }),
	message: PlainMessage,
}).make({
	init: () => ({ lists: plain.lists }),
	update: {
		Added: ($, { list, text }) =>
			$.evolve({
				lists: $.model.lists.map((l) =>
					l.id === list ? { ...l, rules: [...l.rules, { id: `r${l.rules.length + 9}`, text }] } : l,
				),
			}),
		Removed: ($, { list, id }) =>
			$.evolve({
				lists: $.model.lists.map((l) => (l.id === list ? { ...l, rules: l.rules.filter((r) => r.id !== id) } : l)),
			}),
	},
	view: (h, model) =>
		PlainRules(h, {
			props: { ...plain, lists: model.lists },
			onEmit: {
				RequestedAdd: ({ list, text }) => PlainMessage.Added({ list, text }),
				RequestedRemove: ({ list, id }) => PlainMessage.Removed({ list, id }),
			},
		}),
})

describe("K-RULES", () => {
	it("tool rules: each row a radio group, inherited and locked rows say why", async () => {
		expect(effectiveMode({ id: "x", name: "x", inherited: { mode: "ask", from: "Org" } })).toEqual({ mode: "ask", from: "Org" })
		const html = await ssr(ToolRules, tools)
		const text = textOf(html)
		expect(text).toContain("From Organization")
		expect(text).toContain("Overrides Organization")
		expect(text).toContain("Blocked by your organization")
		expect((html.match(/<fieldset/g) ?? []).length).toBe(5)
		expect(html).toMatch(/<input [^>]*type="radio"[^>]*name="tools-pr"[^>]*value="ask"[^>]*checked/)
		expect(html).toMatch(/<input [^>]*name="tools-delete"[^>]*value="allow"[^>]*disabled/)
		expect(html).toContain(`aria-label="Reset Push to main to Organization's setting"`)
	})

	it("story: a mode change asks the app; locked rows and unavailable modes send nothing", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(ToolRules, tools)
					s.send(ToolRulesMessage.PickedMode({ id: "pr", mode: "allow" })).emitted(
						ToolRulesEvents.RequestedMode({ id: "pr", mode: "allow" }),
					)
					s.send(ToolRulesMessage.PickedMode({ id: "delete", mode: "allow" }))
					s.send(ToolRulesMessage.PickedMode({ id: "deps", mode: "block" }))
					s.send(ToolRulesMessage.ClickedReset({ id: "push" })).emitted(ToolRulesEvents.RequestedReset({ id: "push" }))
					s.send(ToolRulesMessage.ClickedReset({ id: "read" }))
				}),
			),
		))

	it("agents change a tool's mode only with confirmation, naming its current mode", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act } = yield* withAgent(ToolsPage, {}, { allow: ["ToolRules.*"], confirm: true })
				const before = yield* snapshot("tools")
				expect(before.state.rules[1]).toEqual({ id: "pr", name: "Open pull requests", mode: "ask", from: "Organization", locked: null })
				const locked = yield* act([
					{ id: "tools", action: "PickedMode", input: { id: "delete", mode: "allow" }, target: { id: "delete", mode: "block" } },
				])
				expect(locked.results[0].error).toBe("Blocked by your organization")
				const set = yield* act([
					{ id: "tools", action: "PickedMode", input: { id: "pr", mode: "allow" }, target: { id: "pr", mode: "ask" } },
				])
				expect(set.results[0].after.rules[1]).toMatchObject({ mode: "allow", from: null })
				const reset = yield* act([
					{ id: "tools", action: "ClickedReset", input: { id: "push" }, target: { id: "push", mode: "allow" } },
				])
				expect(reset.results[0].after.rules[2]).toMatchObject({ mode: "ask", from: "Organization" })
			}),
		))

	it("plain rules: checks length, limit and duplicates", async () => {
		expect(ruleProblem(plain, "allow", "  ")).toBe("Write the rule as a sentence.")
		expect(ruleProblem(plain, "allow", "x".repeat(41))).toBe("Keep it under 40 characters.")
		expect(ruleProblem(plain, "allow", "reply in threads")).toBe("Allow already has that rule.")
		expect(ruleProblem({ ...plain, lists: [{ ...plain.lists[0]!, limit: 1 }] }, "allow", "New")).toBe(
			"Allow is full (1). Remove a rule first.",
		)
		const text = textOf(await ssr(PlainRules, plain))
		expect(text).toContain("Ask first wins over Allow.")
		expect(text).toContain("1 / 2")
		expect(text).toContain("Added by Ana")
		expect(text).toContain("Post to #general · Held for approval")
	})

	it("story: write a rule from a held action, refuse a long one inline, then add it", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(PlainRules, plain)
					s.send(PlainRulesMessage.ClickedCase({ id: "c1" })).resolve(HtmlCommand.Focus, { found: true })
					expect(s.model).toMatchObject({ adding: "allow", draft: "Post in #general" })
					s.send(PlainRulesMessage.SubmittedRule({ list: "allow", text: "x".repeat(50) }))
					expect(s.model.problem).toBe("Keep it under 40 characters.")
					s.send(PlainRulesMessage.SubmittedRule({ list: "allow", text: " Post in #general " })).emitted(
						PlainRulesEvents.RequestedAdd({ list: "allow", text: "Post in #general" }),
					)
					s.resolve(HtmlCommand.Focus, { found: true })
					expect(s.model.adding).toBeNull()
					s.send(PlainRulesMessage.ClickedRemove({ list: "allow", id: "a1" })).emitted(
						PlainRulesEvents.RequestedRemove({ list: "allow", id: "a1" }),
					)
					while (s.current.pending.length > 0) s.resolve(HtmlCommand.Focus, { found: true })
				}),
			),
		))

	it("agents add and remove rules only with confirmation", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act } = yield* withAgent(PlainPage, {}, { allow: ["PlainRules.*"], confirm: true })
				const before = yield* snapshot("plain")
				expect(before.state.lists[0]).toEqual({ id: "allow", label: "Allow", limit: 2, rules: [{ id: "a1", text: "Reply in threads" }] })
				const added = yield* act([
					{ id: "plain", action: "SubmittedRule", input: { list: "ask", text: "Email outside Acme" }, target: { list: "ask", count: 0 } },
				])
				expect(added.results[0].after.lists[1].rules).toEqual([{ id: "r9", text: "Email outside Acme" }])
				const removed = yield* act([
					{ id: "plain", action: "ClickedRemove", input: { list: "allow", id: "a1" }, target: { list: "allow", id: "a1", text: "Reply in threads" } },
				])
				expect(removed.results[0].after.lists[0].rules).toEqual([])
			}),
		).then(() =>
			run(
				Effect.gen(function* () {
					const { act } = yield* withAgent(PlainPage, {}, { allow: ["PlainRules.*"] })
					const refused = yield* act([
						{ id: "plain", action: "SubmittedRule", input: { list: "ask", text: "Anything" }, target: { list: "ask", count: 0 } },
					])
					expect(refused.results[0].error).toContain("needs a person to confirm")
				}),
			),
		))
})
