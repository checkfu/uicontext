import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Poll, type PollSpec } from "../../../../src/Poll.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({ wrap: { display: "grid", gap: space.lg, inlineSize: "min(100%, 32rem)" } })

// a fixed now, so the time left reads the same on every visit
export const now = Date.parse("2026-03-12T10:00:00Z")

export const lunch: PollSpec = {
	id: "lunch",
	question: "Team lunch on Friday: where?",
	choices: [
		{ id: "noodles", label: "Harbor noodle bar" },
		{ id: "tacos", label: "Tacos on Birchwood Street" },
		{ id: "bakery", label: "Harbor Street Bakery, sandwiches" },
		{ id: "office", label: "Order in to the office" },
	],
	multiple: false,
	anonymous: false,
	closesAt: "2026-03-13T09:00:00Z",
	author: "Priya",
}

const others: Record<string, number> = { noodles: 5, tacos: 7, bakery: 3, office: 1 }

const Message = UiSchema.TaggedEnum({ Voted: { choices: Schema.Array(Schema.String) }, Retracted: {} })

export const LunchPoll = Html.component({
	name: "LunchPoll",
	model: Schema.Struct({ mine: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ mine: [] }),
	update: {
		Voted: ($, { choices }) => $.evolve({ mine: choices }),
		Retracted: ($) => $.evolve({ mine: [] }),
	},
	view: (h, model) => {
		const counts = Object.fromEntries(lunch.choices.map((c) => [c.id, (others[c.id] ?? 0) + (model.mine.includes(c.id) ? 1 : 0)]))
		return h.div.attrs(sx(styles.wrap)).children(
			Poll(h, {
				key: "lunch",
				props: { poll: lunch, counts, voters: 16 + (model.mine.length > 0 ? 1 : 0), mine: model.mine, now, locale: "en-US" },
				onEmit: { RequestedVote: ({ choices }) => Message.Voted({ choices }), RequestedRetract: () => Message.Retracted(), RequestedClose: () => undefined },
			}),
		)
	},
})

export const example = { title: "Vote, then see", description: "Pick one and Vote to see the results with your vote marked. Change vote picks again; Take back removes it." }
