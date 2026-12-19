import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Gate, GateEvents, GateMessage, gateSentence } from "../src/Gate.ts"
import { run, ssr, textOf } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

const PageMessage = UiSchema.TaggedEnum({ AskedAdmin: {} })

const Page = Html.component({
	name: "Page",
	model: Schema.Struct({ asked: Schema.Boolean }),
	message: PageMessage,
}).make({
	init: () => ({ asked: false }),
	update: { AskedAdmin: ($) => $.evolve({ asked: true }) },
	view: (h, model) =>
		Gate(h, {
			props: {
				agentId: "gate",
				feature: "Private teams",
				kind: "plan",
				needs: "the Business plan",
				status: model.asked ? "requested" : "locked",
				action: { label: "Ask an admin" },
				secondary: { label: "Compare plans", href: "/plans" },
			},
			onEmit: { RequestedAction: () => PageMessage.AskedAdmin(), RequestedSecondary: () => undefined },
		}),
})

describe("K-GATE", () => {
	it("names what is gated and what lifts it", () => {
		expect(gateSentence({ feature: "Private teams", kind: "plan", needs: "the Business plan" })).toBe(
			"Private teams needs the Business plan.",
		)
		expect(gateSentence({ feature: "Teams", kind: "limit", limit: { used: 3, limit: 3, unit: "teams" } })).toBe(
			"Teams: 3 of 3 teams used.",
		)
		expect(gateSentence({ feature: "Duet", kind: "waitlist", status: "waitlisted" })).toBe(
			"You're on the waitlist for Duet.",
		)
		expect(gateSentence({ feature: "Duet", kind: "region", needs: "in your country" })).toBe(
			"Duet isn't available in your country yet.",
		)
	})

	it("renders a labelled section with a real link for a page step", async () => {
		const html = await ssr(Gate, {
			feature: "Meeting notes",
			kind: "addon",
			needs: "the AI add-on",
			detail: "Add it to transcribe and summarize meetings.",
			action: { label: "Add it", href: "/billing" },
		})
		expect(html).toContain('aria-label="Meeting notes is not available"')
		expect(html).toMatch(/<a [^>]*href="\/billing"/)
		expect(textOf(html)).toContain("Meeting notes needs the AI add-on.")
	})

	it("story: the step is a request; once requested it is not sent again", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const props = {
						feature: "SSO",
						kind: "plan",
						needs: "Enterprise",
						action: { label: "Ask an admin" },
					} as const
					const s = yield* Story.make(Gate, props)
					s.send(GateMessage.ClickedAction()).emitted(GateEvents.RequestedAction())
					const requested = yield* Story.make(Gate, { ...props, status: "requested" })
					// the end check fails on any event not acknowledged, so this proves nothing was emitted
					requested.send(GateMessage.ClickedAction())
				}),
			),
		))

	it("agents read the gate and ask, and a link step is not an agent action", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act } = yield* withAgent(Page, {}, { allow: ["Gate.*"] })
				const before = yield* snapshot("gate")
				expect(before.state).toEqual({
					feature: "Private teams",
					kind: "plan",
					needs: "the Business plan",
					status: "locked",
					sentence: "Private teams needs the Business plan.",
					action: "Ask an admin",
					secondary: "Compare plans",
				})
				expect(before.actions).toEqual([{ name: "ClickedAction" }])
				const result = yield* act([{ id: "gate", action: "ClickedAction" }])
				yield* TestHost.settle
				expect(result.results[0].after.status).toBe("requested")
				// with no action left, agents still read the gate: it stays in page_snapshot with no actions
				const after = yield* snapshot("gate")
				expect(after.state.status).toBe("requested")
				expect(after.actions).toEqual([])
			}),
		))
})
