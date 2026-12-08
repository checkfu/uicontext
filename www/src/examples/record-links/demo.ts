import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { accepted, Outcome, refused } from "../../../../src/domain/Outcome.ts"
import { RecordLink, RecordLinks } from "../../../../src/RecordLinks.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Links on an issue",
	description: "Attach the pull request or the design by its address, open one, or remove it. A link that's already there is refused.",
}

const styles = stylex.create({
	frame: { display: "grid", gap: space.md, inlineSize: "min(100%, 28rem)" },
})

const Message = UiSchema.TaggedEnum({
	Attached: { request: Schema.String, url: Schema.String, title: Schema.String },
	Detached: { request: Schema.String, link: Schema.String },
})

export const RecordLinksDemo = Html.component({
	name: "RecordLinksDemo",
	model: Schema.Struct({ links: Schema.Array(RecordLink), outcome: Schema.NullOr(Outcome) }),
	message: Message,
}).make({
	init: () => ({
		links: [
			{ id: "l1", url: "https://code.example/acme/checkout/pull/311", title: "Round each line before the sum" },
			{ id: "l2", url: "https://www.design.example/file/k2/checkout-totals" },
		],
		outcome: null,
	}),
	update: {
		// the app stores it, or says why not
		Attached: ($, { request, url, title }) =>
			$.model.links.some((l) => l.url === url)
				? $.evolve({ outcome: refused(request, "That link is already on ENG-42.") })
				: $.evolve({ links: (all) => [...all, { id: request, url, ...(title === "" ? {} : { title }) }], outcome: accepted(request) }),
		Detached: ($, { request, link }) => $.evolve({ links: (all) => all.filter((l) => l.id !== link), outcome: accepted(request) }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			RecordLinks(h, {
				props: { id: "ENG-42", links: model.links, can: ["attach", "detach"], outcome: model.outcome },
				onEmit: {
					RequestedAttach: ({ request, url, title }) => Message.Attached({ request, url, title }),
					RequestedDetach: ({ request, link }) => Message.Detached({ request, link }),
					RequestedOpen: () => undefined,
				},
			}),
		),
})
