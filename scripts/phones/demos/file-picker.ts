import { Component } from "effect/ui"
import { themeOf } from "../../../src/native/Theme.ts"
import { FilePicker, PickedFiles } from "../../../src/native/FilePicker.ts"
import { type PickedFile, sampleFilePicker, sampleFiles } from "../../../src/FilePicker.core.ts"
import { type Draw, padded, styles } from "../demo.ts"

// a picker over the sample files, already holding a photo and a note
const PreviewFilePicker = FilePicker.pipe(Component.provide(sampleFilePicker()))

const pickedAlready: ReadonlyArray<PickedFile> = [sampleFiles[5]!, sampleFiles[0]!].map((file, i) => ({ id: `sample-${i}`, name: file.name, type: file.type, size: file.size, uri: file.uri }))

const PickDemo: Draw = (h, s) => {
	const files = s.get<ReadonlyArray<PickedFile>>("picked", pickedAlready)
	return h.view.style({ gap: 16 }).children(
		h.view.style(styles(themeOf(h)).row).children(
			PreviewFilePicker(h, { key: "photos", props: { label: "Add photos", from: "photos", multiple: true }, onEmit: { Picked: ({ files: added }) => s.to("picked", [...files, ...added]) } }),
			PreviewFilePicker(h, { key: "files", props: { label: "Import a file", accept: [".md", ".csv"], read: "text" }, onEmit: { Picked: ({ files: added }) => s.to("picked", [...files, ...added]) } }),
		),
		PickedFiles(h, { files, onRemove: (id) => s.to("picked", files.filter((file) => file.id !== id)) }),
	)
}

export default padded(PickDemo)
