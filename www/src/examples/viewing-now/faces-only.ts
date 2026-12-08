import type { Html } from "effect/ui/html"
import { ViewingNow } from "../../../../src/ViewingNow.ts"

// a header with no room for words: the faces stay, and the words become their label
export const FacesOnly = <M>(h: Html.H<M>) =>
	ViewingNow(h, { viewers: [{ id: "ana", name: "Ana Lima" }, { id: "bo", name: "Bo Chen" }, { id: "cy", name: "Cy Park" }], words: false })

export const example = { title: "Faces only", description: "`words: false` for a crowded header.", order: 3 }
