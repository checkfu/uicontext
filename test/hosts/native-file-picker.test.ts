import * as Native from "@effect/ui-native/Native"
import { Component, UiSchema } from "effect/ui"
import { Locator, Play, Story } from "effect/ui/testing"
import { Effect, type Layer, type Result, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { bytesOf, FilePickerMessage, filePickerLayer, PickedFile, PickFailed, PickFiles, sampleBytesFile, sampleFilePicker, sampleFiles } from "../../src/FilePicker.core.ts"
import { FilePicker, PickedFiles } from "../../src/native/FilePicker.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { role, run } from "./native.ts"

// Picking files and photos on a phone: the pick Command over a source, the button that runs it and
// says why a pick failed, and the list of what was chosen.

type Args = Parameters<typeof PickFiles.make>[0]
type Picked = Result.Result<ReadonlyArray<PickedFile>, PickFailed>

/** Runs picks one after another over one build of `layer`. */
const picks = (layer: Layer.Layer<PickFiles>, ...all: ReadonlyArray<Args>): Promise<ReadonlyArray<Picked>> =>
	Effect.runPromise(Effect.gen(function* () {
		const go = yield* PickFiles
		return yield* Effect.forEach(all, (args) => Effect.result(go(args)))
	}).pipe(Effect.provide(layer)) as unknown as Effect.Effect<ReadonlyArray<Picked>>)

const pick = async (layer: Layer.Layer<PickFiles>, args: Args) => (await picks(layer, args))[0]!

describe("PickFiles", () => {
	it("fills in what a source leaves out, keeps one file unless asked for more, and reads text", async () => {
		const layer = filePickerLayer({
			files: () => Promise.resolve([{ uri: "file:///tmp/Q3%20plan.md" }, { uri: "file:///tmp/b.md" }]),
			readText: (uri) => Promise.resolve(`text of ${uri}`),
		})
		const result = await pick(layer, { from: "files", read: "text" })
		expect(result._tag).toBe("Success")
		const files = result._tag === "Success" ? result.success : []
		expect(files).toHaveLength(1)
		expect(files[0]).toMatchObject({ name: "Q3 plan.md", type: "text/markdown", size: 0, text: "text of file:///tmp/Q3%20plan.md" })
	})

	it("reads bytes as base64, from a source's base64 or raw bytes, and from sample data", async () => {
		const zip = new Uint8Array([0x50, 0x4b, 0x05, 0x06, 0, 255])
		const raw = await pick(filePickerLayer({ files: () => Promise.resolve([{ uri: "file:///a.zip" }]), readBytes: () => Promise.resolve(zip) }), { from: "files", read: "bytes" })
		expect(raw._tag === "Success" && bytesOf(raw.success[0]!)).toEqual(zip)
		const encoded = await pick(filePickerLayer({ files: () => Promise.resolve([{ uri: "file:///a.zip" }]), readBytes: () => Promise.resolve("UEsFBgD/") }), { from: "files", read: "bytes" })
		expect(encoded._tag === "Success" && bytesOf(encoded.success[0]!)).toEqual(zip)
		const sample = await pick(sampleFilePicker([sampleBytesFile("Handbook.zip", "application/zip", zip)]), { from: "files", read: "bytes" })
		expect(sample._tag === "Success" && bytesOf(sample.success[0]!)).toEqual(zip)
		const missing = await pick(filePickerLayer({ files: () => Promise.resolve([{ uri: "file:///a.zip" }]) }), { from: "files", read: "bytes" })
		expect(missing._tag === "Failure" && missing.failure).toMatchObject({ reason: "unreadable", file: "a.zip" })
	})

	it("leaves out files of other types, and refuses a pick with none of the right type", async () => {
		const layer = filePickerLayer({ files: () => Promise.resolve([{ uri: "file:///a.pdf" }, { uri: "file:///b.csv" }]) })
		const kept = await pick(layer, { from: "files", accept: [".csv"], multiple: true })
		expect(kept._tag === "Success" && kept.success.map((f) => f.name)).toEqual(["b.csv"])
		const refused = await pick(layer, { from: "files", accept: [".md"], multiple: true })
		expect(refused._tag === "Failure" && refused.failure).toMatchObject({ reason: "refused", file: "a.pdf" })
	})

	it("says when the person said no, or the app has no picker", async () => {
		const denied = await pick(filePickerLayer({ photos: () => Promise.resolve("denied") }), { from: "photos" })
		expect(denied._tag === "Failure" && denied.failure.reason).toBe("denied")
		const missing = await pick(filePickerLayer({ files: () => Promise.resolve(null) }), { from: "photos" })
		expect(missing._tag === "Failure" && missing.failure.reason).toBe("unavailable")
		const cancelled = await pick(filePickerLayer({ files: () => Promise.resolve(null) }), { from: "files" })
		expect(cancelled._tag === "Success" && cancelled.success).toEqual([])
	})

	it("sample: the next files each time, photos from the photos, text read from the sample", async () => {
		const [first, second, photos] = await picks(sampleFilePicker(), { from: "files", accept: [".md"], read: "text" }, { from: "files", accept: [".md"], read: "text" }, { from: "photos", multiple: true })
		expect(first?._tag === "Success" && first.success[0]?.text).toContain("# Launch plan")
		expect(second?._tag === "Success" && second.success[0]?.name).toBe("Meeting notes.md")
		if (photos === undefined) throw new Error("no photos")
		expect(photos._tag === "Success" && photos.success.map((f) => [f.name, f.width])).toEqual([["IMG_2041.jpg", 1200], ["IMG_2042.jpg", 1200]])
	})
})

describe("FilePicker", () => {
	it("Story: a pick emits what was chosen; a cancel does nothing; a failure is kept until dismissed", () =>
		run(Effect.gen(function* () {
			const file: PickedFile = { id: "picked-1", name: "Tasks.csv", type: "text/csv", size: 12, uri: "data:text/csv,a" }
			const s = yield* Story.make(FilePicker, { label: "Import", accept: [".csv"], read: "text" })
			s.send(FilePickerMessage.PressedPick()).resolve(PickFiles, [file])
			expect(s.model).toEqual({ picking: false, failed: null })
			expect(s.current.emitted.map((e) => e._tag)).toEqual(["Picked"])
			s.emitted(s.current.emitted[0]!)
			s.send(FilePickerMessage.PressedPick()).resolve(PickFiles, [])
			expect(s.current.emitted).toEqual([])
			s.send(FilePickerMessage.PressedPick()).fail(PickFiles, new PickFailed({ reason: "denied" }))
			expect(s.model).toEqual({ picking: false, failed: { reason: "denied" } })
			s.send(FilePickerMessage.PressedDismiss())
			expect(s.model.failed).toBe(null)
		})))

	const Message = UiSchema.TaggedEnum({ Picked: { files: Schema.Array(PickedFile) }, Removed: { id: Schema.String } })
	const Screen = (layer: Layer.Layer<PickFiles>) => {
		const Picker = FilePicker.pipe(Component.provide(layer))
		return Native.component({ name: "PickScreen", model: Schema.Struct({ files: Schema.Array(PickedFile) }), message: Message, reads: { theme: themeSource } }).make({
			init: () => ({ files: [] }),
			update: {
				Picked: ($, { files }) => $.evolve({ files: (old) => [...old, ...files] }),
				Removed: ($, { id }) => $.evolve({ files: (old) => old.filter((f) => f.id !== id) }),
			},
			view: (h, model) => h.view.children(
				Picker(h, { key: "photos", props: { label: "Add photos", from: "photos", multiple: true }, onEmit: { Picked: ({ files }) => Message.Picked({ files }) } }),
				PickedFiles(h, { files: model.files, onRemove: (id) => Message.Removed({ id }) }),
			),
		})
	}

	it("Play: photos picked show as tiles, each removable by name", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Screen(sampleFilePicker()), {})
			yield* play.fire(role("button", { name: "Add photos" }), "press", { x: 0, y: 0 })
			yield* play.expect(role("button", { name: "Remove IMG_2042.jpg" })).toExist()
			yield* play.fire(role("button", { name: "Remove IMG_2041.jpg" }), "press", { x: 0, y: 0 })
			yield* play.expect(role("button", { name: "Remove IMG_2041.jpg" })).toBeAbsent()
			yield* play.expect(role("list", { name: "Chosen files" })).toExist()
		})))

	it("Play: a refused photo library says how to allow it", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Screen(sampleFilePicker(sampleFiles, () => "denied")), {})
			yield* play.fire(role("button", { name: "Add photos" }), "press", { x: 0, y: 0 })
			yield* play.expect(Locator.text("Allow access to your photos in Settings, then try again.")).toExist()
		})))
})
