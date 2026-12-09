import { describe, expect, it } from "vitest"
import { cardMeta, emptyNote, fileEntries, folderOf, type LibraryFile, shownFiles, TRASH } from "../src/canvas/FileLibrary.core.ts"
import { copyName, joinedOf, roleOf } from "../src/templates/design-tool/domain/Design.ts"

const file = (id: string, over: Partial<LibraryFile> = {}): LibraryFile =>
	({ id, name: id, folder: null, trashed: false, edited: "2026-12-01T10:00:00Z", pages: 1, role: "owner", cover: [], ...over })

const folders = [{ id: "mobile", name: "Mobile" }, { id: "web", name: "Web" }]
const files = [
	file("app", { name: "Habit app", folder: "mobile", edited: "2026-12-08T10:00:00Z" }),
	file("site", { name: "Landing", folder: "web", edited: "2026-12-07T10:00:00Z" }),
	file("draft", { name: "Untitled", edited: "2026-12-06T10:00:00Z" }),
	file("lost", { name: "Orphan", folder: "gone", edited: "2026-12-05T10:00:00Z" }),
	file("old", { name: "Old icons", trashed: true }),
]
const ids = (list: ReadonlyArray<LibraryFile>) => list.map((f) => f.id)

describe("file library", () => {
	it("lists every live file newest first, a folder's own, and the trash apart", () => {
		expect(ids(shownFiles({ files, folders, place: null }, ""))).toEqual(["app", "site", "draft", "lost"])
		expect(ids(shownFiles({ files, folders, place: "mobile" }, ""))).toEqual(["app"])
		expect(ids(shownFiles({ files, folders, place: TRASH }, ""))).toEqual(["old"])
	})

	it("searches every folder, ignoring case and accents, but not the trash", () => {
		expect(ids(shownFiles({ files, folders, place: "web" }, "HABIT"))).toEqual(["app"])
		expect(ids(shownFiles({ files: [file("c", { name: "Café menu" })], folders, place: null }, "cafe"))).toEqual(["c"])
		expect(ids(shownFiles({ files, folders, place: null }, "old"))).toEqual([])
	})

	it("shows a file whose folder is gone at the top", () => {
		expect(folderOf(files[3]!, folders)).toBeNull()
	})

	it("offers each role only what it may do", () => {
		const values = (f: LibraryFile) => fileEntries({}, f, folders).flatMap((e) => ("value" in e && e._tag !== "Radio" ? [e.value] : []))
		expect(values(file("a", { role: "viewer" }))).toEqual(["open", "duplicate"])
		expect(values(file("a", { role: "editor" }))).toEqual(["open", "rename", "duplicate", "move"])
		expect(values(file("a", { role: "owner" }))).toEqual(["open", "rename", "duplicate", "move", "trash"])
		expect(values(file("a", { trashed: true }))).toEqual(["restore", "delete"])
		expect(values(file("a", { trashed: true, role: "editor" }))).toEqual([])
	})

	it("tells a team file not joined yet apart, and only opens it; a card says what the person may do", () => {
		const team = file("t", { role: "viewer", joined: false })
		expect(fileEntries({}, team, folders).map((e) => (e._tag === "Item" ? e.value : e._tag))).toEqual(["open"])
		expect(cardMeta({}, team, "2 hours ago", {})).toBe("Team file · open to join")
		expect(cardMeta({}, team, "2 hours ago", { opening: "t" })).toBe("Joining…")
		expect(cardMeta({}, file("v", { role: "viewer" }), "2 hours ago", {})).toBe("Edited 2 hours ago · Can view")
		expect(cardMeta({}, file("e", { role: "editor" }), "2 hours ago", {})).toBe("Edited 2 hours ago · Can edit")
		expect(cardMeta({}, file("o"), "2 hours ago", {})).toBe("Edited 2 hours ago")
		expect(joinedOf({ general: "restricted", entries: [{ id: "a", name: "A", kind: "person", role: "owner" }] })).toBe(false)
	})

	it("says why the list is empty", () => {
		expect(emptyNote({}, null, "zzz").title).toBe("No files match")
		expect(emptyNote({}, TRASH, "").title).toBe("The trash is empty")
		expect(emptyNote({}, "web", "").title).toBe("This folder is empty")
		expect(emptyNote({}, null, "").title).toBe("No files yet")
	})

	it("names a copy so no two files share it, and reads the person's role from the share list", () => {
		expect(copyName("Habit app", ["Habit app"])).toBe("Habit app copy")
		expect(copyName("Habit app", ["Habit app copy", "Habit app copy 2"])).toBe("Habit app copy 3")
		expect(roleOf({ general: "restricted", entries: [{ id: "a", name: "A", kind: "person", role: "view", you: true }] })).toBe("viewer")
	})
})
