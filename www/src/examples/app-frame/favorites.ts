import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AppFrame, movedIds, PageBar } from "../../../../src/AppFrame.ts"
import { EmptyState } from "../../../../src/States.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ frame: { inlineSize: "100%", blockSize: 420 } })

// a person's favorites, in the order they chose: drag one, or focus it and press Alt+Shift+Up or Down

const favorites = {
	launch: { label: "Spring launch", dot: "#e11d48" },
	billing: { label: "Billing bugs", dot: "#f59e0b" },
	mine: { label: "Assigned to me", dot: "#0ea5e9" },
	docs: { label: "Docs refresh", dot: "#10b981" },
} as const
type Favorite = keyof typeof favorites

const Message = UiSchema.TaggedEnum({ Moved: { item: Schema.String, before: Schema.NullOr(Schema.String) } })

export const OwnOrder = Html.component({
	name: "OwnOrder",
	model: Schema.Struct({ order: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ order: Object.keys(favorites) }),
	// the app keeps the order; a real one saves it for the person
	update: { Moved: ($, { item, before }) => $.evolve({ order: movedIds($.model.order, item, before) }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			AppFrame(h, {
				app: { name: "Northwind", mark: "N", href: "#" },
				agentId: "app-frame-favorites",
				sections: [
					{ items: [{ id: "inbox", label: "Inbox", href: "#inbox", icon: "inbox", count: 3 }] },
					{
						id: "favorites",
						label: "Favorites",
						reorderable: true,
						items: model.order.map((id) => ({ id, href: `#${id}`, ...favorites[id as Favorite] })),
					},
				],
				current: "inbox",
				reorder: ({ item, before }) => Message.Moved({ item, before }),
				main: [
					PageBar(h, { trail: [{ label: "Inbox" }] }),
					EmptyState(h, { title: "You're all caught up", hint: "Mentions and assignments show here." }),
				],
			}),
		),
})

export const example = {
	title: "Favorites in your own order",
	description: "Mark a section `reorderable` and pass `reorder`: drag a link, or focus it and press Alt+Shift+Up or Down. Letting go doesn't open the link. On a phone, hold one to lift it.",
	stage: "fill",
	uses: "empty-state",
}
