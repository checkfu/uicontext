import * as Native from "@effect/ui-native/Native"
import { Open } from "@effect/ui-native/kit/Linking"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Schema, Stream } from "effect"
import { LinkPreview, previewLinks } from "../../../domain/MessageCard.ts"
import { LinkCard } from "../../../native/MessageCards.ts"
import { themed, themeOf, themeSource } from "../../../native/Theme.ts"
import { LINK_CARD_POLL, LinkCards } from "../queries/LinkCards.ts"

// Under a reply that links to something in the workspace, a live card for each, as on the web
// (components/ReplyLinks.ts): it asks again every 15 seconds, and a press opens the link.

const Message = UiSchema.TaggedEnum({
	Ask: {},
	Answered: { cards: Schema.NullOr(Schema.Array(LinkPreview)) },
	Pressed: { url: Schema.String },
})

const ask = (urls: ReadonlyArray<string>) => LinkCards.make({ urls }).pipe(Command.map((cards) => Message.Answered({ cards })))

const styles = themed((t) => ({
	list: { gap: t.space.sm, marginTop: t.space.xs },
	none: { display: "none" },
} as const))

export const ReplyLinks = Native.component({
	name: "ReplyLinks",
	props: Schema.Struct({ text: Schema.String }),
	model: Schema.Struct({ cards: Schema.Array(LinkPreview) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: ($) => {
		const urls = previewLinks($.props.text)
		return urls.length === 0 ? { cards: [] } : $.set({ cards: [] }).run(ask(urls))
	},
	subscriptions: ($) => previewLinks($.props.text).length === 0 ? [] : [
		Subscription.make("reply-links-poll", LINK_CARD_POLL, () => Stream.tick(LINK_CARD_POLL).pipe(Stream.map(() => Message.Ask()))),
	],
	update: {
		Ask: ($) => {
			const urls = previewLinks($.props.text)
			return urls.length === 0 ? $.model : $.run(ask(urls))
		},
		// a miss keeps what was shown: the other app may only be slow
		Answered: ($, { cards }) => (cards === null ? $.model : $.evolve({ cards })),
		Pressed: ($, { url }) => $.run(Open.make({ url }).pipe(Command.asNoop)),
	},
	view: (h, { cards }) => {
		const s = styles(themeOf(h))
		return h.view.style(cards.length === 0 ? s.none : s.list).prop("accessibilityLabel", "Linked here").children(
			cards.map((link) => LinkCard(h, { link, onPress: Message.Pressed({ url: link.url }) })),
		)
	},
})
