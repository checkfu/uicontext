import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Poll, PollComposer, PollSpec } from "../../../../src/Poll.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { now } from "./demo.ts"

const styles = stylex.create({ wrap: { display: "grid", gap: space.lg, inlineSize: "min(100%, 32rem)" } })

const Message = UiSchema.TaggedEnum({
	Posted: { poll: PollSpec },
	Voted: { choices: Schema.Array(Schema.String) },
	Closed: {},
})

// write a poll, post it, then vote on it and close it
export const NewPoll = Html.component({
	name: "NewPoll",
	model: Schema.Struct({ poll: Schema.NullOr(PollSpec), mine: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ poll: null, mine: [] }),
	update: {
		Posted: ($, { poll }) => $.evolve({ poll, mine: [] }),
		Voted: ($, { choices }) => $.evolve({ mine: choices }),
		Closed: ($) => ($.model.poll === null ? $.model : $.evolve({ poll: { ...$.model.poll, closed: true } })),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			model.poll === null
				? PollComposer(h, { key: "composer", props: { now }, onEmit: { RequestedCreate: ({ poll }) => Message.Posted({ poll }), RequestedCancel: () => undefined } })
				: Poll(h, {
					key: model.poll.id,
					props: {
						poll: model.poll,
						counts: Object.fromEntries(model.poll.choices.map((c) => [c.id, model.mine.includes(c.id) ? 1 : 0])),
						voters: model.mine.length > 0 ? 1 : 0,
						mine: model.mine,
						canClose: true,
						now,
						locale: "en-US",
					},
					onEmit: { RequestedVote: ({ choices }) => Message.Voted({ choices }), RequestedRetract: () => Message.Voted({ choices: [] }), RequestedClose: () => Message.Closed() },
				}),
		),
})

export const example = { title: "Writing one", description: "Enter in a choice goes to the next, adding one at the end; Alt with Up or Down moves it. Post it to vote on it, then Close poll.", order: 1 }
