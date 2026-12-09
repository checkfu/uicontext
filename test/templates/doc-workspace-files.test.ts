import { Effect, Stream } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import { addUpload, cancelUpload, changeUpload, editorUploads, retryUpload, sendFile } from "../../src/templates/doc-workspace/services/Files.ts"

// A page's files on their way to storage: progress, where each is kept, and why one stopped.

const MB = 1024 * 1024
const run = (size: number) => Effect.runPromise(Stream.runCollect(sendFile({ size, preview: "blob:x" })))

afterEach(() => vi.unstubAllGlobals())

describe("sending a page's file", () => {
	it("says how far it got, then where it's kept", async () => {
		const steps = await run(4 * MB)
		expect(steps.at(-1)).toEqual({ _tag: "Stored", href: "blob:x" })
		const sent = steps.flatMap((s) => (s._tag === "Sent" ? [s.loaded] : []))
		expect(sent.length).toBeGreaterThan(3)
		expect(sent).toEqual([...sent].sort((a, b) => a - b))
		expect(sent.at(-1)).toBeLessThan(4 * MB)
	})

	it("stops offline, with why", async () => {
		vi.stubGlobal("navigator", { onLine: false })
		expect(await run(MB)).toEqual([{ _tag: "Failed", reason: "You're offline" }])
	})

	it("keeps a canceled file, so undo can bring it back with Retry", () => {
		const one = addUpload([], { block: "f", name: "a.pdf", size: 10, type: "application/pdf", preview: "blob:a" })
		const canceled = changeUpload(one, "f", cancelUpload)
		expect(editorUploads(canceled)).toEqual([{ block: "f", loaded: 0, size: 10, failed: "Canceled" }])
		const again = changeUpload(canceled, "f", retryUpload)
		expect(again[0]).toMatchObject({ attempt: 1, loaded: 0 })
		expect(again[0]?.failed).toBeUndefined()
		expect(editorUploads([])).toBeUndefined()
	})
})
