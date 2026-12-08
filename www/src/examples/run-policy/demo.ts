import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { describePolicy, RunPolicy as Policy } from "../../../../src/domain/RunPolicy.ts"
import { RunPolicy } from "../../../../src/RunPolicy.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

// A workflow's policy for failed runs. Change the retries, when it turns itself off, or set a budget;
// the line under it reads the policy back. Turn on clears the notice the policy left.

const styles = stylex.create({
	frame: { display: "grid", gap: space.md, maxInlineSize: "22rem" },
	summary: { margin: 0, fontSize: font.sm, color: color.muted },
})

const Message = UiSchema.TaggedEnum({ ChangedPolicy: { policy: Policy }, TurnedOn: {} })

export const LeadIntakePolicy = Html.component({
	name: "LeadIntakePolicy",
	model: Schema.Struct({ policy: Policy, paused: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ policy: { retries: 2, pauseAfter: 5, budget: null, unit: "tasks" }, paused: "Turned off after 5 failed runs in a row. Fix the step, then turn it on." }),
	update: {
		ChangedPolicy: ($, { policy }) => $.evolve({ policy }),
		TurnedOn: ($) => $.evolve({ paused: null }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			RunPolicy(h, {
				props: { label: "Lead intake's runs", policy: model.policy, paused: model.paused },
				onEmit: only({ RequestedPolicy: ({ policy }) => Message.ChangedPolicy({ policy }), RequestedTurnOn: () => Message.TurnedOn() }),
			}),
			h.p.attrs(sx(styles.summary)).children(describePolicy(model.policy)),
		),
})

export const example = { title: "Lead intake" }
