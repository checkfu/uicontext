import { Command, Query } from "effect/ui"
import { Schema } from "effect"
import { Unreachable } from "../../shared/sample.ts"
import { BotRefused } from "../domain/Bot.ts"
import { AutoReview, RuleBook, RuleEffect } from "../review.ts"
import { Bots } from "../services/Bots.ts"
import { Reads } from "../../shared/Reload.ts"

// Auto Review, on the web and a phone: the person's switch, the team's requirement, and the custom
// rules. The settings are live, so a rule kept from a card ("Always allow next time") shows at once.

export class WatchAutoReview extends Query.StreamService<WatchAutoReview>()("bot-console/WatchAutoReview", {
	success: AutoReview,
	error: Unreachable,
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => () => bots.autoReview))
}

/** One change to Auto Review; a refusal carries the sentence to show. */
export const ReviewChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Switch", { on: Schema.Boolean }),
	Schema.TaggedStruct("Require", { required: Schema.Boolean }),
	Schema.TaggedStruct("Add", { book: RuleBook, effect: RuleEffect, text: Schema.String }),
	Schema.TaggedStruct("Remove", { book: RuleBook, rule: Schema.String }),
])
export type ReviewChange = typeof ReviewChange.Type

export class ChangeAutoReview extends Command.Service<ChangeAutoReview>()("bot-console/ChangeAutoReview", {
	args: { change: ReviewChange },
	error: BotRefused,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ change }) => {
		switch (change._tag) {
			case "Switch": return bots.setAutoReview(change.on)
			case "Require": return bots.requireAutoReview(change.required)
			case "Add": return bots.addReviewRule(change.book, change.effect, change.text)
			case "Remove": return bots.removeReviewRule(change.book, change.rule)
		}
	}))
}
