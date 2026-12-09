import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { FileLibrary, type LibraryFile, type LibraryFolder } from "../../../../src/canvas/FileLibrary.ts"
import { habitScreens, retroBoard } from "../_shared/canvas.ts"
import { germanLabel, longFile, longTitle, worstNow } from "../_shared/worst-data.ts"

// The longest names, a word with nowhere to break, a name in Arabic, a file with nothing drawn yet,
// a viewer's file, a copy on its way, and 240 files in one place.
const ago = (minutes: number) => new Date(Date.parse(worstNow) - minutes * 60_000).toISOString()

const folders: ReadonlyArray<LibraryFolder> = [
	{ id: "long", name: longTitle },
	{ id: "german", name: germanLabel },
	{ id: "arabic", name: "التصميمات" },
]
const many: ReadonlyArray<LibraryFile> = Array.from({ length: 240 }, (_, i) => ({
	id: `screen-${i}`, name: `Screen ${i + 1}`, folder: null, trashed: false, edited: ago(60 * 24 * (i + 1)), pages: 1, role: "editor" as const, cover: i % 2 === 0 ? habitScreens : retroBoard, look: i % 2 === 0 ? "design" as const : "board" as const,
}))
const files: ReadonlyArray<LibraryFile> = [
	{ id: "long", name: longTitle, folder: "long", trashed: false, edited: ago(1), pages: 128, role: "owner", cover: habitScreens },
	{ id: "file", name: longFile, folder: null, trashed: false, edited: ago(30), pages: 1, role: "viewer", cover: retroBoard, look: "board" },
	{ id: "german", name: `${germanLabel}überarbeitung`, folder: "german", trashed: false, edited: ago(60 * 3), pages: 2, role: "editor", cover: [] },
	{ id: "arabic", name: "مراجعة التصميم للشاشة الرئيسية", folder: "arabic", trashed: false, edited: ago(60 * 24 * 400), pages: 3, role: "owner", cover: habitScreens },
	{ id: "gone", name: "Old icons", folder: null, trashed: true, edited: "2019-03-14T09:00:00Z", pages: 1, role: "owner", cover: [] },
	...many,
]

const Message = UiSchema.TaggedEnum({ Browsed: { place: Schema.NullOr(Schema.String) } })

export const FileLibraryWorstCase = Html.component({
	name: "FileLibraryWorstCase",
	model: Schema.Struct({ place: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ place: null }),
	update: { Browsed: ($, { place }) => $.evolve({ place }) },
	view: (h, m) =>
		FileLibrary(h, {
			key: "files",
			props: { label: "Files", files, folders, place: m.place, now: worstNow, copying: "file" },
			onEmit: (event) => (event._tag === "RequestedPlace" ? Message.Browsed({ place: event.place }) : undefined),
		}),
})

export const example = { title: "Worst case" }
