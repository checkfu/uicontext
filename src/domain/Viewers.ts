import { Schema } from "effect"

// Who else has a page or record open right now, with no host: each viewer and what they're doing
// there. The app sends the list as people come and go; `viewingNow` picks what to say. The browser
// draws it in ../ViewingNow.ts, a phone in ../native/ViewingNow.ts.

/** What someone is doing on the page: just looking, or changing it. */
export const ViewerActivity = /* @__PURE__ */ Schema.Literals(["viewing", "editing", "commenting", "replying"])
export type ViewerActivity = typeof ViewerActivity.Type

export const Viewer = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** "agent" draws the agent mark */
	kind: Schema.optional(Schema.Literals(["person", "agent"])),
	/** their picture's URL */
	image: Schema.optional(Schema.String),
	/** "viewing" when left out */
	doing: Schema.optional(ViewerActivity),
})
export type Viewer = typeof Viewer.Type

/**
 * What to say about who's here: anyone changing the page comes first, since that's what the reader
 * needs to know, so "Bo is replying" wins over "Ana is viewing". `faces` lists everyone, the busy
 * ones first; `names` is who the sentence is about. Leave the reader out of `viewers`.
 */
export const viewingNow = (viewers: ReadonlyArray<Viewer>): { readonly doing: ViewerActivity; readonly names: ReadonlyArray<string>; readonly faces: ReadonlyArray<Viewer> } => {
	const busy = viewers.filter((v) => (v.doing ?? "viewing") !== "viewing")
	const doing = busy[0]?.doing ?? "viewing"
	const about = doing === "viewing" ? viewers : busy.filter((v) => v.doing === doing)
	return { doing, names: about.map((v) => v.name), faces: [...busy, ...viewers.filter((v) => !busy.includes(v))] }
}
