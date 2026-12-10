import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { ArtifactTabs, type ArtifactTabsState, type MadeArtifact } from "../../../../src/ArtifactTabs.ts"

const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String }, Showed: { id: Schema.String }, Closed: { id: Schema.String } })

// the tabs are yours: apply each request with openArtifact, showArtifact and closeArtifact
export const Beside = (h: Html.H<typeof Message.Type>, made: ReadonlyArray<MadeArtifact>, state: ArtifactTabsState) =>
	ArtifactTabs(h, {
		made,
		state,
		onOpen: (id) => Message.Opened({ id }),
		onShow: (id) => Message.Showed({ id }),
		onClose: (id) => Message.Closed({ id }),
		body: (artifact) => h.p.children(artifact.title),
	})
