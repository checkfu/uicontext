import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { LinkPreview } from "../../../domain/MessageCard.ts"
import { Bots } from "../services/Bots.ts"

// What a reply's links point to now, for the cards under it on either host. Null when it can't say (a
// backend without cards, a hidden tab, no answer): the cards keep what they showed.

export class LinkCards extends Command.Service<LinkCards>()("bot-console/LinkCards", {
	args: { urls: Schema.Array(Schema.String) },
	success: Schema.NullOr(Schema.Array(LinkPreview)),
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ urls }) =>
		bots.linkCards === undefined || (typeof document !== "undefined" && document.hidden)
			? Effect.succeed(null)
			: bots.linkCards(urls).pipe(Effect.orElseSucceed(() => null))))
}

/** How often shown cards ask again, so each follows its thing. */
export const LINK_CARD_POLL = "15 seconds"
