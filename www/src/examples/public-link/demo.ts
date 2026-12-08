import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { PublicLink } from "../../../../src/PublicLink.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({
	frame: { inlineSize: "min(100%, 30rem)" },
})

const Change = Schema.Literals(["make", "stop", "indexing"])

const Message = UiSchema.TaggedEnum({
	Requested: { change: Change },
	Done: { change: Change },
})

// stands in for the server: it takes a moment, then the link is made or gone
const Save = Command.make("Example.SaveLink", { args: { change: Change } }, ({ change }) =>
	Effect.sleep("600 millis").pipe(Effect.as(Message.Done({ change }))))

export const KeptPageLink = Html.component({
	name: "KeptPageLink",
	model: Schema.Struct({ url: Schema.NullOr(Schema.String), indexing: Schema.Boolean, pending: Schema.NullOr(Change), made: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ url: null, indexing: false, pending: null, made: 0 }),
	update: {
		Requested: ($, { change }) => $.evolve({ pending: change }).run(Save.make({ change })),
		Done: ($, { change }) =>
			change === "make"
				? $.evolve({ pending: null, made: (n) => n + 1, url: `https://example.com/p/weekly-sales-${["7f3k", "q9m2", "b4tz"][$.model.made % 3]}` })
				: change === "indexing"
					? $.evolve({ pending: null, indexing: (on) => !on })
					: $.evolve({ pending: null, url: null, indexing: false }),
	},
	view: (h, { url, indexing, pending }) =>
		h.div.attrs(sx(styles.frame)).children(
			PublicLink(h, {
				props: { id: "weekly-sales", url, title: "Weekly sales", scope: "Anyone with the link can read this page. They can't change it or see your other pages.", can: ["share"], indexing, pending },
				onEmit: {
					RequestedLink: () => Message.Requested({ change: "make" }),
					RequestedStop: () => Message.Requested({ change: "stop" }),
					RequestedIndexing: () => Message.Requested({ change: "indexing" }),
				},
			}),
		),
})

export const example = { title: "A page a bot keeps" }
