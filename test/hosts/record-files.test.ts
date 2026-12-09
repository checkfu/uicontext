import { Story } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { accepted, refused } from "../../src/domain/Outcome.ts"
import { PickFailed, PickFiles } from "../../src/FilePicker.core.ts"
import { RecordFilesMessage, type RecordFilesProps, shownFiles } from "../../src/RecordFiles.core.ts"
import { RecordFiles } from "../../src/native/RecordFiles.ts"
import { run } from "./native.ts"

// Files on a record: adding asks the app, which answers through `outcome`; new files show pending
// until stored, a removed one goes at once, and a refusal puts things back with why.

const file = (id: string, name: string, type: string, size = 1000) => ({ id, name, type, size, uri: `blob:${id}` })

const props: RecordFilesProps = { id: "ENG-42", can: ["add", "remove"], files: [file("a", "Crash.png", "image/png")] }

describe("record files", () => {
	it("Story: adds what it takes, says why it turned the rest away, and shows the new ones pending", () =>
		run(Effect.gen(function* () {
			const s = yield* Story.make(RecordFiles, props)
			s.send(RecordFilesMessage.Received({ files: [file("b", "Spec.pdf", "application/pdf"), file("c", "Empty.txt", "text/plain", 0), file("d", "Huge.mov", "video/quicktime", 40 * 1024 * 1024)] }))
			const added = s.current.emitted[0]!
			expect(added).toMatchObject({ _tag: "RequestedAdd", request: "ENG-42:add:1", files: [{ id: "b" }] })
			s.emitted(added)
			expect(s.model.refused.map((r) => [r.name, r.reason])).toEqual([["Empty.txt", "empty"], ["Huge.mov", "size"]])
			expect(shownFiles(props, s.model).map((f) => [f.id, f.pending === true])).toEqual([["a", false], ["b", true]])
			// the app stored it
			const stored = { ...props, files: [...props.files, file("b", "Spec.pdf", "application/pdf")], outcome: accepted("ENG-42:add:1") }
			expect(shownFiles(stored, s.model).map((f) => [f.id, f.pending === true])).toEqual([["a", false], ["b", false]])
			s.send(RecordFilesMessage.ClickedDismiss())
			expect(s.model.refused).toEqual([])
		})))

	it("Story: a removed file goes at once and comes back if the app refuses", () =>
		run(Effect.gen(function* () {
			const s = yield* Story.make(RecordFiles, props)
			s.send(RecordFilesMessage.ClickedRemove({ file: "a" }))
			const removed = s.current.emitted[0]!
			expect(removed).toMatchObject({ _tag: "RequestedRemove", request: "ENG-42:remove:1", file: "a" })
			s.emitted(removed)
			expect(shownFiles(props, s.model)).toEqual([])
			expect(shownFiles({ ...props, outcome: refused("ENG-42:remove:1", "Only its author can remove it.") }, s.model).map((f) => f.id)).toEqual(["a"])
		})))

	it("Story: takes nothing without leave to add, and says when the phone's picker can't open", () =>
		run(Effect.gen(function* () {
			const s = yield* Story.make(RecordFiles, { ...props, can: [] })
			s.send(RecordFilesMessage.Received({ files: [file("b", "Spec.pdf", "application/pdf")] }))
			expect(s.current.emitted).toEqual([])
			s.send(RecordFilesMessage.ClickedRemove({ file: "a" }))
			expect(s.current.emitted).toEqual([])
			const p = yield* Story.make(RecordFiles, props)
			p.send(RecordFilesMessage.PressedPick({ from: "photos" })).fail(PickFiles, new PickFailed({ reason: "denied" }))
			expect(p.model.pickFailed).toBe(true)
			p.send(RecordFilesMessage.PressedPick({ from: "files" })).resolve(PickFiles, [{ id: "p1", name: "Notes.pdf", type: "application/pdf", size: 900, uri: "file:///n.pdf" }])
			expect(p.current.emitted.map((e) => e._tag)).toEqual(["RequestedAdd"])
			p.emitted(p.current.emitted[0]!)
		})))
})
