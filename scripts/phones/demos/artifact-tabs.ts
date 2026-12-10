import { ArtifactTabs, closeArtifact, type MadeArtifact, noArtifactTabs, openArtifact, showArtifact, type ArtifactTabsState } from "../../../src/native/ArtifactTabs.ts"
import { themeOf } from "../../../src/native/Theme.ts"
import { scene } from "../demo.ts"

const made: ReadonlyArray<MadeArtifact> = [
	{ id: "plan", title: "Raised bed plan", kind: "document", detail: "Version 2", at: "2026-12-10T09:20:00Z" },
	{ id: "budget", title: "Lumber and soil costs", kind: "spreadsheet", detail: "12 rows", at: "2026-12-10T09:31:00Z" },
	{ id: "site", title: "Planting calendar", kind: "page", detail: "Weeks 1 to 12", status: "draft", at: "2026-12-10T09:12:00Z" },
	{ id: "parts", title: "Parts list", kind: "report", status: "generating", at: "2026-12-10T09:40:00Z" },
]

const bodies: Readonly<Record<string, string>> = {
	plan: "Two beds, 1.2 by 2.4 metres, 40 cm deep, running north to south so neither shades the other.",
	budget: "Cedar boards: 16 at 2.4 m. Corner posts: 8. Soil and compost: 2.3 cubic metres.",
	site: "Peas and spinach go in once the soil can be worked; tomatoes and beans after the last frost.",
}

export default scene((h, s) => {
	const state = s.get<ArtifactTabsState>("tabs", noArtifactTabs) as ArtifactTabsState
	return ArtifactTabs(h, {
		made, state,
		onOpen: (id) => s.to("tabs", openArtifact(state, id)),
		onShow: (id) => s.to("tabs", showArtifact(state, id)),
		onClose: (id) => s.to("tabs", closeArtifact(state, id)),
		body: (a) => {
			const t = themeOf(h)
			return h.text.style({ ...t.type.body, color: t.color.fg, padding: t.space.xl }).children(bodies[a.id] ?? "")
		},
	})
})
