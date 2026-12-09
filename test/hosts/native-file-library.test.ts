import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, it } from "vitest"
import type { LibraryFile } from "../../src/canvas/FileLibrary.core.ts"
import { FileLibrary } from "../../src/native/canvas/FileLibrary.ts"
import { run } from "./native.ts"

const file = (id: string, over: Partial<LibraryFile> = {}): LibraryFile =>
	({ id, name: id, folder: null, trashed: false, edited: "2026-12-01T10:00:00Z", pages: 1, role: "owner", cover: [], ...over })

describe("file library on native", () => {
	it("says a file with nothing drawn is empty, rather than showing a blank cover", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(FileLibrary, {
					label: "Files", folders: [], place: null, now: "2026-12-02T10:00:00Z", creating: false, copying: null,
					files: [file("Untitled"), file("Drawn", { cover: [{ id: "a", kind: "rect", name: "A", parent: null, x: 0, y: 0, w: 100, h: 60 }] })],
				})
				yield* play.expect(Locator.text("Empty")).toHaveCount(1)
			}),
		))
})
