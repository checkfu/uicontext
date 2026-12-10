import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ArtifactTabs, closeArtifact, type MadeArtifact, moveArtifact, noArtifactTabs, openArtifact, showArtifact } from "../../../../src/ArtifactTabs.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, leading, space, stroke } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Beside a chat",
	description: "A chat that planned a garden made three things. Open them from Made here, move between their tabs, drag one along, and close them again; the parts list is still being made.",
	order: 1,
}

const made: ReadonlyArray<MadeArtifact> = [
	{ id: "plan", title: "Raised bed plan", kind: "document", detail: "Version 2", at: "2026-12-10T09:20:00Z" },
	{ id: "budget", title: "Lumber and soil costs", kind: "spreadsheet", detail: "12 rows", at: "2026-12-10T09:31:00Z" },
	{ id: "site", title: "Planting calendar", kind: "page", detail: "Weeks 1 to 12", status: "draft", at: "2026-12-10T09:12:00Z" },
	{ id: "parts", title: "Parts list", kind: "report", status: "generating", at: "2026-12-10T09:40:00Z" },
]

const bodies: Readonly<Record<string, string>> = {
	plan: "Two beds, 1.2 by 2.4 metres, 40 cm deep, running north to south so neither shades the other. Cedar boards, no treated wood near the soil.",
	budget: "Cedar boards: 16 at 2.4 m. Corner posts: 8. Soil and compost: 2.3 cubic metres. Screws: one box of 200.",
	site: "Peas and spinach go in once the soil can be worked; tomatoes and beans after the last frost.",
}

const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String }, Showed: { id: Schema.String }, Closed: { id: Schema.String }, Moved: { id: Schema.String, index: Schema.Number } })

const State = Schema.Struct({ open: Schema.Array(Schema.String), current: Schema.String })

const styles = stylex.create({
	frame: { display: "flex", inlineSize: "100%", blockSize: 340, minWidth: 0, overflow: "hidden", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card },
	page: { margin: 0, padding: space.xl, maxInlineSize: "60ch", fontSize: font.base, lineHeight: leading.prose, color: color.fg },
})

export const Tabs = Html.component({ name: "ArtifactTabsExample", model: Schema.Struct({ tabs: State }), message: Message }).make({
	init: () => ({ tabs: noArtifactTabs }),
	update: {
		Opened: ($, { id }) => $.evolve({ tabs: (s) => openArtifact(s, id) }),
		Showed: ($, { id }) => $.evolve({ tabs: (s) => showArtifact(s, id) }),
		Closed: ($, { id }) => $.evolve({ tabs: (s) => closeArtifact(s, id) }),
		Moved: ($, { id, index }) => $.evolve({ tabs: (s) => moveArtifact(s, id, index) }),
	},
	view: (h, model) => h.div.attrs(sx(styles.frame)).children(ArtifactTabs(h, {
		made,
		state: model.tabs,
		onOpen: (id) => Message.Opened({ id }),
		onShow: (id) => Message.Showed({ id }),
		onClose: (id) => Message.Closed({ id }),
		onMove: (id, index) => Message.Moved({ id, index }),
		body: (a) => h.p.key(a.id).attrs(sx(styles.page)).children(bodies[a.id] ?? ""),
	})),
})
