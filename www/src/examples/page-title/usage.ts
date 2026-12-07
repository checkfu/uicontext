import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { PageTitle } from "../../../../src/PageTitle.ts"

const Message = UiSchema.TaggedEnum({
	RenamedPage: { title: Schema.String },
	PickedIcon: { icon: Schema.NullOr(Schema.String) },
	PickedCover: { cover: Schema.NullOr(Schema.String) },
})

// The body goes in the same column, so it lines up with the title:
// h.div.attrs(sx(...pageColumn())).children(Editor(h, { … }))
export const Title = (h: Html.H<typeof Message.Type>, page: { title: string; icon: string | null; cover: string | null }) =>
	PageTitle(h, {
		props: { id: "page-title", title: page.title, icon: page.icon, cover: page.cover },
		onEmit: {
			RequestedTitle: ({ title }) => Message.RenamedPage({ title }),
			RequestedIcon: ({ icon }) => Message.PickedIcon({ icon }),
			RequestedCover: ({ cover }) => Message.PickedCover({ cover }),
		},
	})
