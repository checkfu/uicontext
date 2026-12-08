import { Effect, Layer, Stream } from "effect"
import { describe, expect, it } from "vitest"
import { checkFiles, describeAccept, formatBytes, formatTimeLeft, matchesType, uploadStatus, uploadTotals } from "../src/domain/Upload.ts"
import { uploadWords } from "../src/upload/parts.ts"
import { de } from "../src/locale/de.ts"
import { ja } from "../src/locale/ja.ts"
import { areaAtZoom, clampArea, coverArea, panArea, roundArea, zoomArea, zoomOf } from "../src/upload/crop.ts"
import { simulatedTransport, Uploads, makeUploads } from "../src/upload/Uploads.ts"
import { longName, worstDrops, worstUploads } from "../www/src/examples/_shared/upload-worst-case.ts"

// The rules a drop is checked against, the totals over a queue, the crop arithmetic, and the
// transfer service: pause keeps the bytes sent, a failure says why, retry goes on.

const images = { types: ["image/png", "image/jpeg", "image/svg+xml"], typeLabel: "PNG, JPG or SVG", typeNoun: "an image we can show", maxSize: 5 * 1024 * 1024 }

describe("upload rules", () => {
	it("turns each file away with its own reason", () => {
		const { accepted, refused } = checkFiles([...worstDrops], { types: [".pdf", "image/*"], maxSize: 10 * 1024 * 1024 })
		expect(accepted.map((f) => f.name)).toEqual([longName, "Logo.tiff"])
		expect(refused.find((r) => r.name === "blank.pdf")?.message).toBe("blank.pdf is empty.")
		expect(refused.find((r) => r.name === "site-walkthrough.mov")?.message).toBe("site-walkthrough.mov isn't a file we can take. Use PDF or images.")
		expect(refused.some((r) => r.name === "Logo.tiff")).toBe(false) // image/* takes a TIFF
	})

	it("says a wrong type and an oversized file the way a person would", () => {
		const { refused } = checkFiles([{ name: "Logo.tiff", size: 9, type: "image/tiff" }, { name: "Banner.png", size: 2 * 1024 * 1024 * 1024, type: "image/png" }], images)
		expect(refused.map((r) => r.message)).toEqual([
			"Logo.tiff isn't an image we can show. Use PNG, JPG or SVG.",
			"Banner.png is 2 GB. The limit is 5 MB.",
		])
	})

	it("doesn't repeat the type when the noun already names it", () => {
		const { refused } = checkFiles([{ name: "NDA.docx", size: 10, type: "" }], { types: [".pdf"], typeLabel: "PDF", typeNoun: "a PDF" })
		expect(refused[0]?.message).toBe("NDA.docx isn't a PDF.")
	})

	it("keeps the first files that fit the count and says how many were left out", () => {
		const files = Array.from({ length: 100 }, (_, i) => ({ name: `IMG_${i}.jpg`, size: 100, type: "image/jpeg" }))
		const { accepted, refused } = checkFiles(files, { maxFiles: 10 }, 2)
		expect(accepted).toHaveLength(8)
		expect(refused).toEqual([{ name: "IMG_8.jpg", reason: "count", message: "Only 10 files fit. 92 weren't added." }])
		expect(checkFiles(files.slice(0, 1), { maxFiles: 1 }, 1).refused[0]?.message).toBe("You can add one file. Remove one to add another.")
	})

	it("cuts a long name in the middle in a refusal, keeping the extension", () => {
		const { refused } = checkFiles([{ name: longName, size: 1, type: "text/plain" }], { types: [".csv"], typeNoun: "a CSV file" })
		expect(refused[0]?.message).toMatch(/^Quarterly reconciliation.*….*v12\.pdf isn't a CSV file\.$/u)
	})

	it("matches extensions, wildcards and the JPEG spellings", () => {
		expect(matchesType({ name: "photo.JPEG", type: "" }, [".jpg"])).toBe(true)
		expect(matchesType({ name: "a", type: "image/webp" }, ["image/*"])).toBe(true)
		expect(matchesType({ name: "contacts.csv", type: "application/vnd.ms-excel" }, [".csv", "text/csv"])).toBe(true)
		expect(matchesType({ name: "contacts.xlsx", type: "" }, [".csv", "text/csv"])).toBe(false)
	})

	it("describes the rules in one line", () => {
		expect(describeAccept(images)).toBe("PNG, JPG or SVG, up to 5 MB")
		expect(describeAccept({ maxSize: 25 * 1024 * 1024 })).toBe("Up to 25 MB")
		expect(describeAccept({ types: [".csv", "text/csv"], maxFiles: 3 })).toBe("CSV, 3 files at most")
	})

	it("says the hint, refusals and totals in the reader's language", () => {
		const reader = (locale: string, labels: Record<string, string>) => ({ reads: { locale: { locale, direction: "ltr" as const, labels } } })
		const german = uploadWords(reader("de-DE", de), "de-DE")
		expect(describeAccept({ types: ["image/*"], maxSize: 20 * 1024 * 1024, maxFiles: 3 }, "de-DE", german)).toBe("Bilder, bis zu 20 MB, höchstens 3 Dateien")
		const { refused } = checkFiles([{ name: "Plan.pdf", size: 40 * 1024 * 1024, type: "application/pdf" }], { maxSize: 20 * 1024 * 1024 }, 0, "de-DE", german)
		expect(refused[0]?.message).toBe("Plan.pdf ist 40 MB groß. Das Limit ist 20 MB.")
		const japanese = uploadWords(reader("ja-JP", ja), "ja-JP")
		expect(uploadTotals(worstUploads, "ja-JP", japanese).summary).toMatch(/^104 件中 41 件アップロード済み/u)
	})
})

describe("upload progress", () => {
	it("formats sizes and time left", () => {
		expect(formatBytes(0, "en-US")).toBe("0 bytes")
		expect(formatBytes(1, "en-US")).toBe("1 byte")
		expect(formatBytes(2 * 1024 ** 3, "en-US")).toBe("2 GB")
		expect(formatTimeLeft(12.2)).toBe("13 s left")
		expect(formatTimeLeft(400)).toBe("7 min left")
	})

	it("adds up a hundred-file queue", () => {
		const totals = uploadTotals(worstUploads, "en-US")
		expect(totals.done).toBe(41)
		expect(totals.failed).toBe(1)
		expect(totals.summary).toMatch(/^41 of 104 uploaded · [\d.]+ MB of [\d.]+ GB$/u)
		expect(uploadStatus(worstUploads[1]!)).toBe("queued")
		expect(uploadStatus(worstUploads[2]!)).toBe("done")
	})
})

describe("crop arithmetic", () => {
	const image = { width: 1600, height: 900 }
	it("starts at the largest centered area of the frame's aspect", () => {
		expect(coverArea(image, 1)).toEqual({ x: 350, y: 0, width: 900, height: 900 })
		expect(coverArea(image, 16 / 9)).toEqual({ x: 0, y: 0, width: 1600, height: 900 })
	})

	it("zooms around a point and never past the image or maxZoom", () => {
		const cover = coverArea(image, 1)
		const zoomed = zoomArea(image, 1, cover, 2, 0, 0, 4)
		expect(zoomed).toEqual({ x: 350, y: 0, width: 450, height: 450 })
		expect(zoomOf(image, 1, zoomArea(image, 1, cover, 100, 0.5, 0.5, 4))).toBeCloseTo(4)
		expect(zoomArea(image, 1, cover, 0.1, 0.5, 0.5, 4)).toEqual(cover)
		expect(zoomOf(image, 1, areaAtZoom(image, 1, cover, 2, 4))).toBeCloseTo(2)
	})

	it("pans with the drag and stops at the edges", () => {
		const area = zoomArea(image, 1, coverArea(image, 1), 2, 0.5, 0.5, 4)
		expect(panArea(image, 1, area, 0.1, 0, 4).x).toBeCloseTo(area.x - 45)
		expect(panArea(image, 1, area, 10, 10, 4)).toMatchObject({ x: 0, y: 0 })
		expect(panArea(image, 1, area, -10, -10, 4)).toMatchObject({ x: 1600 - 450, y: 900 - 450 })
		expect(clampArea(image, 1, { x: -50, y: 2000, width: 5000, height: 5000 }, 4)).toEqual({ x: 700, y: 0, width: 900, height: 900 })
		expect(roundArea(image, { x: 10.4, y: 0.6, width: 449.5, height: 449.5 })).toEqual({ x: 10, y: 1, width: 450, height: 450 })
	})
})

describe("Uploads service", () => {
	const run = <A>(effect: Effect.Effect<A, never, Uploads>, fail?: NonNullable<Parameters<typeof simulatedTransport>[0]>["fail"]) =>
		Effect.runPromise(effect.pipe(Effect.provide(Layer.effect(Uploads, makeUploads(simulatedTransport({ bytesPerSecond: 2_000_000, tick: "5 millis", ...(fail ? { fail } : {}) }), { concurrency: 2 })))))
	const latest = Effect.flatMap(Effect.service(Uploads), (u) => Stream.runHead(u.items).pipe(Effect.map((o) => (o._tag === "Some" ? o.value : []))))
	const until = (check: (items: ReadonlyArray<{ readonly outcome?: { readonly _tag: string } | undefined }>) => boolean) =>
		Effect.flatMap(Effect.service(Uploads), (u) => u.items.pipe(Stream.filter(check), Stream.runHead))
	const file = (name: string, size: number) => new File([new Uint8Array(size)], name)

	it("sends a few at a time and finishes every file", async () => {
		const items = await run(Effect.gen(function* () {
			const uploads = yield* Effect.service(Uploads)
			yield* uploads.add([file("a.pdf", 30_000), file("b.pdf", 30_000), file("c.pdf", 30_000)])
			const first = yield* latest
			expect(first.map(uploadStatus)).toEqual(["uploading", "uploading", "queued"])
			yield* until((all) => all.every((i) => i.outcome?._tag === "Accepted"))
			return yield* latest
		}))
		expect(items.map((i) => i.loaded)).toEqual([30_000, 30_000, 30_000])
	})

	it("pauses with the bytes kept, fails with a reason, and retries from there", async () => {
		const capture = file("capture.har", 200_000)
		const items = await run(Effect.gen(function* () {
			const uploads = yield* Effect.service(Uploads)
			const [id] = yield* uploads.add([capture])
			yield* Effect.sleep("30 millis")
			yield* uploads.change(id!, "pause")
			const paused = (yield* latest)[0]!
			expect(uploadStatus(paused)).toBe("paused")
			yield* Effect.sleep("30 millis")
			expect((yield* latest)[0]!.loaded).toBe(paused.loaded)
			yield* uploads.change(id!, "resume")
			const failed = (yield* until((all) => all[0]?.outcome?._tag === "Refused"))
			expect(failed._tag === "Some" && failed.value[0]?.outcome).toMatchObject({ _tag: "Refused", reason: "The connection dropped." })
			yield* uploads.change(id!, "retry")
			yield* until((all) => all[0]?.outcome?._tag === "Accepted")
			return yield* latest
		}), (f, attempt) => (f === capture && attempt === 1 ? { at: 0.6, reason: "The connection dropped." } : undefined))
		expect(uploadStatus(items[0]!)).toBe("done")
	})

	it("takes the caller's ids, and starts a file over when its id comes back", async () => {
		const items = await run(Effect.gen(function* () {
			const uploads = yield* Effect.service(Uploads)
			const ids = yield* uploads.add([file("a.png", 30_000), file("b.png", 30_000)], ["c1:file-1", "c1:file-2"])
			expect(ids).toEqual(["c1:file-1", "c1:file-2"])
			yield* uploads.add([file("again.png", 10_000)], ["c1:file-1"])
			yield* until((all) => all.length === 2 && all.every((i) => i.outcome?._tag === "Accepted"))
			return yield* latest
		}))
		expect(items.map((i) => [i.id, i.name])).toEqual([["c1:file-2", "b.png"], ["c1:file-1", "again.png"]])
	})
})
