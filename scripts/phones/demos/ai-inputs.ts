import { Component } from "effect/ui"
import { Layer } from "effect"
import { sampleAiFiles, sampleVoiceNotes } from "../../../src/AiInputs.core.ts"
import type { AiInput } from "../../../src/domain/AiInput.ts"
import { sampleFilePicker, sampleFiles } from "../../../src/FilePicker.core.ts"
import { AiInputs } from "../../../src/native/AiInputs.ts"
import { type Draw, padded } from "../demo.ts"

// photos from the sample library and short silent voice notes, already holding one photo
const PreviewInputs = AiInputs.pipe(Component.provide(Layer.mergeAll(sampleFilePicker(sampleAiFiles), sampleVoiceNotes())))

const photo = sampleFiles[3]!
const held: ReadonlyArray<AiInput> = [{ id: "held", name: photo.name, type: "image/png", kind: "image", size: photo.size, uri: photo.uri }]

const InputsDemo: Draw = (h, s) => {
	const inputs = s.get<ReadonlyArray<AiInput>>("inputs", held)
	return PreviewInputs(h, {
		key: "inputs",
		props: { inputs },
		onEmit: { Added: ({ inputs: added }) => s.to("inputs", [...inputs, ...added]), Removed: ({ id }) => s.to("inputs", inputs.filter((i) => i.id !== id)) },
	})
}

export default padded(InputsDemo)
