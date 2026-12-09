import { Component } from "effect/ui"
import { accepted, type Outcome } from "../../../src/domain/Outcome.ts"
import { sampleFilePicker, sampleFiles } from "../../../src/FilePicker.core.ts"
import type { RecordFile } from "../../../src/RecordFiles.core.ts"
import { RecordFiles } from "../../../src/native/RecordFiles.ts"
import { type Draw, padded } from "../demo.ts"

// photos and files from the sample library, already holding a photo and a PDF
const PreviewFiles = RecordFiles.pipe(Component.provide(sampleFilePicker()))

const photo = sampleFiles[3]!
const held: ReadonlyArray<RecordFile> = [
	{ id: "held", name: photo.name, type: photo.type, size: photo.size, uri: photo.uri },
	{ id: "pdf", name: "Rounding rules.pdf", type: "application/pdf", size: 1_240_000, uri: "" },
]

const FilesDemo: Draw = (h, s) => {
	// the app stores the files and answers each request
	const { files, outcome } = s.get<{ readonly files: ReadonlyArray<RecordFile>; readonly outcome: Outcome | null }>("state", { files: held, outcome: null })
	return PreviewFiles(h, {
		key: "files",
		props: { id: "ENG-42", files, can: ["add", "remove"], outcome },
		onEmit: {
			RequestedAdd: ({ request, files: added }) => s.to("state", { files: [...files, ...added], outcome: accepted(request) }),
			RequestedRemove: ({ request, file }) => s.to("state", { files: files.filter((f) => f.id !== file), outcome: accepted(request) }),
		},
	})
}

export default padded(FilesDemo)
