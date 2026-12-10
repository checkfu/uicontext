import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import type { LibraryFile } from "../../src/canvas/FileLibrary.core.ts"
import { FileLibrary } from "../../src/native/canvas/FileLibrary.ts"
import { themeFor } from "../../src/native/Theme.ts"
import { run, styleOf } from "./native.ts"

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

	it("lines its search, its places and its covers up with the screen's large title", () =>
		run(
			Effect.gen(function* () {
				const t = themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {} })
				const play = yield* Play.make(FileLibrary, { label: "Files", folders: [], place: null, now: "2026-12-02T10:00:00Z", creating: false, copying: null, files: [file("Brand")] })
				const all = Locator.elements(play.root.container)
				const search = play.root.get(Locator.make("search", (root) => Locator.elements(root).filter((n) => n.props?.["returnKeyType"] === "search")))
				const top = all.find((n) => n.children?.includes(search))!
				expect(styleOf(top).paddingHorizontal).toBe(t.space.xl)
				const row = play.root.get(Locator.testId("file-Brand"))
				// the list's inset and the row's padding put the cover at the title's edge
				const list = all.find((n) => n.children?.includes(row))!
				expect(Number(styleOf(list).paddingHorizontal ?? 0) + Number(styleOf(row).paddingStart)).toBe(t.space.xl)
			}),
		))

	// a solid labeled button beside the search outweighed it; New file is a tinted + as tall as the field
	it("offers New file as a tinted plus beside the search", () =>
		run(
			Effect.gen(function* () {
				const t = themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {} })
				const play = yield* Play.make(FileLibrary, { label: "Files", folders: [], place: null, now: "2026-12-02T10:00:00Z", creating: false, copying: null, files: [file("Brand")] })
				const button = play.root.get(Locator.testId("new-file"))
				expect(button.props?.["accessibilityLabel"]).toBe("New file")
				expect(styleOf(button).width).toBe(t.density.control)
				expect(styleOf(button).backgroundColor).not.toBe(t.color.accent)
				yield* play.expect(Locator.text("New file")).toHaveCount(0)
			}),
		))
})
