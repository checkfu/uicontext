import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { FileLibrary, type LibraryFile, type LibraryFolder } from "../../../../src/canvas/FileLibrary.ts"

const Message = UiSchema.TaggedEnum({ Browsed: { place: Schema.NullOr(Schema.String) }, Opened: { id: Schema.String } })

export const Files = (h: Html.H<typeof Message.Type>, files: ReadonlyArray<LibraryFile>, folders: ReadonlyArray<LibraryFolder>, place: string | null) =>
	FileLibrary(h, {
		key: "files",
		props: { label: "Files", files, folders, place },
		onEmit: (event) =>
			event._tag === "RequestedPlace" ? Message.Browsed({ place: event.place })
				: event._tag === "RequestedOpen" ? Message.Opened({ id: event.id })
				: undefined,
	})
