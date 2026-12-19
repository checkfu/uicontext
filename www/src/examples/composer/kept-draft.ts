import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { Composer } from "../../../../src/Composer.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { only } from "../../../../src/Emit.ts"

export const example = {
	title: "A draft that comes back",
	description:
		"Type, then reload the page: the words are still there. Each place keeps its own draft, for the person signed in, and Send lets it go.",
	order: 3,
	uses: "button",
}

// `draftKey` names the place and the person ("ada@acme.com:channel:general"): the composer keeps
// what's typed under it, in this tab's session storage, and brings it back when a composer is drawn
// under that key again (a reload, the place opened again). Pass no key until the person is known.

const Place = Schema.Literals(["general", "design"])

const Message = UiSchema.TaggedEnum({ PickedPlace: { place: Place }, SentMessage: { place: Place, text: Schema.String } })

const styles = stylex.create({
	frame: { display: "grid", gap: space.md, inlineSize: "min(100%, 36rem)" },
	places: { display: "flex", gap: space.xs },
	sent: { margin: 0, paddingInlineStart: space.xl, fontSize: font.sm, color: color.muted },
})

export const KeptDraftComposer = Html.component({
	name: "KeptDraftComposer",
	model: Schema.Struct({ place: Place, sent: Schema.Array(Schema.Struct({ place: Place, text: Schema.String })) }),
	message: Message,
}).make({
	init: () => ({ place: "general", sent: [] }),
	update: {
		PickedPlace: ($, { place }) => $.evolve({ place }),
		SentMessage: ($, message) => $.evolve({ sent: (all) => [...all, message] }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			h.div.attrs(sx(styles.places)).children(
				...Place.literals.map((place) =>
					Button(h, { size: "sm" })
						.key(place)
						.attrs({ "aria-pressed": model.place === place ? "true" : "false" })
						.on("click", Message.PickedPlace({ place }))
						.children(`#${place}`),
				),
			),
			// a composer per place: opening another draws it anew, under its own key
			Composer(h, {
				key: model.place,
				props: { label: `Message #${model.place}`, placeholder: `Write in #${model.place}…`, draftKey: `ada@acme.com:channel:${model.place}` },
				onEmit: only({ RequestedSend: ({ text }) => Message.SentMessage({ place: model.place, text }) }),
			}),
			model.sent.length > 0 &&
				h.ol.attrs(sx(styles.sent)).children(...model.sent.map((m, i) => h.li.key(String(i)).children(`#${m.place}: ${m.text}`))),
		),
})
