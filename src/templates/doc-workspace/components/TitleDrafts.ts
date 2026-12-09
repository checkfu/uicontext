import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import type { TreePage } from "../../../PageTree.ts"

// A page's title as it's typed, before the save that follows a pause: the sidebar shows it at once.
// The page sends each keystroke's title and lets go of it once the save is on its way (the save's
// own optimistic patch shows it from then on).

export const TitleDraftsMessage = UiSchema.TaggedEnum({
	TypedTitle: { page: Schema.String, title: Schema.String },
	SavedTitle: { page: Schema.String },
})

export const TitleDrafts = Component.define({
	name: "TitleDrafts",
	model: Schema.Struct({ titles: Schema.Record(Schema.String, Schema.String) }),
	message: TitleDraftsMessage,
	shares: { value: ({ model }) => model.titles, receives: ["TypedTitle", "SavedTitle"] },
	restore: false,
}).make({
	init: () => ({ titles: {} }),
	update: {
		TypedTitle: ($, { page, title }) => ($.model.titles[page] === title ? $.model : $.evolve({ titles: (titles) => ({ ...titles, [page]: title }) })),
		SavedTitle: ($, { page }) => {
			if (!(page in $.model.titles)) return $.model
			const { [page]: _, ...rest } = $.model.titles
			return $.evolve({ titles: rest })
		},
	},
})

/** The pages with the titles being typed in place of their saved ones. */
export const withTitleDrafts = <P extends TreePage>(pages: ReadonlyArray<P>, titles: Readonly<Record<string, string>> | undefined): ReadonlyArray<P> =>
	titles === undefined || Object.keys(titles).length === 0 ? pages : pages.map((p) => (titles[p.id] === undefined ? p : { ...p, title: titles[p.id]! }))
