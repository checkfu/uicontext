import { Command, Component, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema, Stream } from "effect"
import { LinkPreview, previewLinks } from "../../../domain/MessageCard.ts"
import { LinkCard } from "../../../MessageCards.ts"
import { sx } from "../../../Sx.ts"
import { space } from "../../../tokens.stylex.ts"
import { LINK_CARD_POLL, LinkCards } from "../queries/LinkCards.ts"
import { BotsLive } from "../services/Bots.ts"

// Under a reply that links to something in the workspace, a live card for each: the app it's in, where it
// stands, its title and a line of it. The cards ask again every 15 seconds while the chat is open, so a card
// follows its thing; a hidden tab doesn't ask. A link the person can't read stays a plain link.

const Message = UiSchema.TaggedEnum({
	Ask: {},
	Answered: { cards: Schema.NullOr(Schema.Array(LinkPreview)) },
})

const ask = (urls: ReadonlyArray<string>) => LinkCards.make({ urls }).pipe(Command.map((cards) => Message.Answered({ cards })))

const styles = stylex.create({
	list: { display: "grid", gap: space.sm, margin: 0, padding: 0, listStyle: "none", inlineSize: "min(100%, 30rem)" },
})

export const ReplyLinksNoDeps = Html.component({
	name: "ReplyLinks",
	props: Schema.Struct({ text: Schema.String }),
	model: Schema.Struct({ cards: Schema.Array(LinkPreview) }),
	message: Message,
	restore: false,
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
	},
	view: (h, { cards }) => cards.length === 0
		? h.span.attrs({ hidden: "" })
		: h.ul.attrs({ "aria-label": "Linked here", ...sx(styles.list) }).children(cards.map((card) => h.li.key(card.url).children(LinkCard(h, card)))),
})

export const ReplyLinks = ReplyLinksNoDeps.pipe(Component.provide(LinkCards.layer.pipe(Layer.provide(BotsLive))))
