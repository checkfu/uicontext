import { Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema, Stream } from "effect"
import { accepted, Outcome } from "../../../../src/domain/Outcome.ts"
import { Delegation, DelegationSession } from "../../../../src/Delegation.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "An issue handed to an agent",
	description: "Delegate the issue, then watch the plan fill in. Write to the agent while it works, or stop it.",
}

const styles = stylex.create({
	frame: { display: "grid", gap: space.md, inlineSize: "min(100%, 32rem)" },
})

const PLAN = ["Reproduce the wrong total", "Fix the rounding", "Open a pull request"]
const STEPS = ["Read checkout/total.ts", "Ran the checkout tests", "Rounded each line before the sum", "Ran the checkout tests", "Opened pull request #311"]
const NOW = ["Reading the checkout code", "Running the tests", "Changing the rounding", "Running the tests again", "Opening a pull request"]

/** The session after `tick` seconds of work, with the person's messages in among the steps. */
const sessionAt = (tick: number, said: ReadonlyArray<{ readonly at: number; readonly body: string }>, stopped: boolean): DelegationSession => {
	const done = Math.min(tick, STEPS.length)
	const finished = done === STEPS.length
	const agentSteps = STEPS.slice(0, done).map((title, i) => ({ id: `s${i}`, title, status: "succeeded" as const, at: i + 1 }))
	const people = said.map((m, i) => ({ id: `m${i}`, title: m.body, status: "succeeded" as const, fromPerson: true, at: m.at + 0.5 }))
	const steps = [...agentSteps, ...people].sort((a, b) => a.at - b.at).map(({ at: _at, ...step }) => step)
	const status = stopped ? "stopped" : finished ? "succeeded" : tick === 0 ? "queued" : "running"
	return {
		id: "session-1",
		status,
		...(status === "running" ? { now: NOW[done]! } : {}),
		plan: PLAN.map((label, i) => {
			const until = [2, 4, 5][i]!
			const from = [0, 2, 4][i]!
			return { id: `p${i}`, label, status: done >= until ? "done" : done >= from && !stopped && !finished ? "in-progress" : "not-started" }
		}),
		steps,
		...(finished ? { answer: "Totals now round each line before the sum. Pull request #311 is open for review." } : {}),
		...(stopped ? { answer: "Stopped before the fix. Nothing was pushed." } : {}),
	}
}

const Message = UiSchema.TaggedEnum({
	Ticked: {},
	Delegated: { request: Schema.String },
	Prompted: { request: Schema.String, body: Schema.String },
	Stopped: { request: Schema.String },
})

export const DelegationDemo = Html.component({
	name: "DelegationDemo",
	model: Schema.Struct({
		started: Schema.Boolean,
		tick: Schema.Number,
		stopped: Schema.Boolean,
		said: Schema.Array(Schema.Struct({ at: Schema.Number, body: Schema.String })),
		outcome: Schema.NullOr(Outcome),
		session: Schema.NullOr(DelegationSession),
	}),
	message: Message,
}).make({
	init: () => ({ started: false, tick: 0, stopped: false, said: [], outcome: null, session: null }),
	subscriptions: ($) => [
		$.model.started && !$.model.stopped && $.model.tick < STEPS.length &&
			Subscription.make("delegation-clock", null, () => Stream.tick("1600 millis").pipe(Stream.drop(1), Stream.map(() => Message.Ticked()))),
	],
	update: {
		Ticked: ($) => {
			const tick = $.model.tick + 1
			return $.evolve({ tick, session: sessionAt(tick, $.model.said, $.model.stopped) })
		},
		Delegated: ($, { request }) =>
			$.evolve({ started: true, tick: 0, stopped: false, said: [], outcome: accepted(request), session: sessionAt(0, [], false) }),
		Prompted: ($, { request, body }) => {
			const said = [...$.model.said, { at: $.model.tick, body }]
			return $.evolve({ said, outcome: accepted(request), session: sessionAt($.model.tick, said, false) })
		},
		Stopped: ($, { request }) =>
			$.evolve({ stopped: true, outcome: accepted(request), session: sessionAt($.model.tick, $.model.said, true) }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			Delegation(h, {
				props: {
					id: "ENG-42",
					agent: { id: "scout", name: "Scout", kind: "agent" },
					session: model.session,
					can: ["delegate", "prompt", "stop"],
					outcome: model.outcome,
				},
				onEmit: {
					RequestedDelegate: ({ request }) => Message.Delegated({ request }),
					RequestedPrompt: ({ request, body }) => Message.Prompted({ request, body }),
					RequestedStop: ({ request }) => Message.Stopped({ request }),
				},
			}),
		),
})
