import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { areaName, type MadeImage, madeNote, pngUrl, requestProblem, toggleCell, useImageOn } from "../src/templates/design-tool/domain/Imagery.ts"
import { inflateSync } from "node:zlib"
import { Imagery } from "../src/templates/design-tool/services/Imagery.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"

type Request = Parameters<Imagery["Service"]["make"]>[0]
const run = (requests: (make: (r: Request) => Promise<ReadonlyArray<MadeImage>>) => Promise<void>) =>
	Effect.runPromise(Effect.gen(function*() {
		const imagery = yield* Effect.service(Imagery)
		const ctx = yield* Effect.context<never>()
		yield* Effect.promise(() => requests((r) => Effect.runPromise(imagery.make(r, "t").pipe(Effect.provide(ctx), Effect.provide(Layer.succeed(SampleLatency, 0))))))
	}).pipe(Effect.provide(Imagery.sample)))

const photo = { src: "https://example.com/photo.jpg", w: 300, h: 200, name: "Hero photo" }

describe("the image studio's sample service", () => {
	it("makes as many new images as asked, the same for the same prompt", () => run(async (make) => {
		const a = await make({ op: "generate", prompt: "teal and sand", count: 4, scale: 2 })
		const b = await make({ op: "generate", prompt: "teal and sand", count: 4, scale: 2 })
		expect(a).toHaveLength(4)
		expect(a.map((x) => x.src)).toEqual(b.map((x) => x.src))
		expect(new Set(a.map((x) => x.src)).size).toBe(4)
		expect(a[0]!.src).toMatch(/^data:image\/png;base64,iVBORw0KGgo/u)
	}))

	it("works on the selected image: variations its size, a cut out, an enlarged copy", () => run(async (make) => {
		const variations = await make({ op: "variation", prompt: "", source: photo, count: 2, scale: 2 })
		expect(variations.map((v) => [v.w, v.h, v.name])).toEqual([[300, 200, "Hero photo variation 1"], [300, 200, "Hero photo variation 2"]])
		await expect(make({ op: "removeBackground", prompt: "", source: photo, count: 1, scale: 2 })).rejects.toMatchObject({ _tag: "ImageRefused" })
		const [big] = await make({ op: "upscale", prompt: "", source: photo, count: 1, scale: 4 })
		expect(big).toMatchObject({ w: 1200, h: 800, name: "Hero photo 4x", src: photo.src })
		// its own pictures it can cut out, and enlarge with more pixels
		const mine = { ...variations[0]!, name: "Sky" }
		const [cut] = await make({ op: "removeBackground", prompt: "", source: mine, count: 1, scale: 2 })
		expect(cut).toMatchObject({ w: 300, h: 200, name: "Sky cut out" })
		const [bigger] = await make({ op: "upscale", prompt: "", source: mine, count: 1, scale: 2 })
		expect(bigger!.src.length).toBeGreaterThan(mine.src.length * 3)
	}))

	it("edits its own pictures, only in the part picked, and fills a layer at its size", () => run(async (make) => {
		const [sky] = await make({ op: "generate", prompt: "dunes", count: 1, scale: 2 })
		const source = { src: sky!.src, w: sky!.w, h: sky!.h, name: "Sky" }
		await expect(make({ op: "edit", prompt: "purple", source: photo, count: 1, scale: 2 })).rejects.toMatchObject({ _tag: "ImageRefused" })
		const [whole] = await make({ op: "edit", prompt: "purple", source, count: 1, scale: 2 })
		const [part] = await make({ op: "edit", prompt: "purple", source, area: [2], count: 1, scale: 2 })
		expect(part).toMatchObject({ w: 400, h: 300, name: "Sky edited" })
		// the top-right ninth changed as the whole edit did; the bottom-left stayed as it was
		const pixels = (src: string) => {
			const bytes = Buffer.from(src.split(",")[1]!, "base64")
			const w = bytes.readUInt32BE(16)
			const raw = inflateSync(bytes.subarray(41, 41 + bytes.readUInt32BE(33)))
			return { w, at: (x: number, y: number) => [...raw.subarray(y * (w * 4 + 1) + 1 + x * 4, y * (w * 4 + 1) + 1 + x * 4 + 4)] }
		}
		const [a, b, c] = [pixels(sky!.src), pixels(whole!.src), pixels(part!.src)]
		const [right, top, left, bottom] = [a.w - 2, 2, 2, Math.round((a.w * 3) / 4) - 2]
		expect(c.at(right, top)).toEqual(b.at(right, top))
		expect(c.at(right, top)).not.toEqual(a.at(right, top))
		expect(c.at(left, bottom)).toEqual(a.at(left, bottom))
		// a fill is drawn at the layer's size
		await expect(make({ op: "fill", prompt: "dunes", count: 1, scale: 2 })).rejects.toMatchObject({ reason: "Select a frame or shape to fill." })
		const fills = await make({ op: "fill", prompt: "dunes", layer: { id: "card", name: "Card", w: 320, h: 120 }, count: 2, scale: 2 })
		expect(fills.map((f) => [f.w, f.h, f.name])).toEqual([[320, 120, "Card fill"], [320, 120, "Card fill"]])
	}))

	it("puts a picture on a layer: an image takes it, a frame is filled with it over its fills, a line can't", () => {
		const image = { id: "m", src: "data:image/png;base64,AA", w: 10, h: 10, name: "Dunes" }
		expect(useImageOn({ id: "i", kind: "image", name: "Photo", x: 0, y: 0, w: 1, h: 1, src: "old" }, image)).toEqual({ id: "i", patch: { src: image.src } })
		const card = { id: "c", kind: "frame" as const, name: "Card", x: 0, y: 0, w: 1, h: 1, fills: [{ id: "f", color: "#FFFFFF" }, { id: "old", color: "#000", image: "old" }] }
		expect(useImageOn(card, image)?.patch.fills).toEqual([{ id: "f", color: "#FFFFFF" }, { id: "m-fill", color: "#D4D4D8", image: image.src }])
		expect(useImageOn({ id: "l", kind: "line", name: "Line", x: 0, y: 0, w: 1, h: 1 }, image)).toBeNull()
		expect(areaName(toggleCell(toggleCell([], 4), 0))).toBe("top left, middle")
		expect(areaName([])).toBe("the whole image")
	})

	it("writes a PNG a decoder reads", () => {
		const src = pngUrl(2, 1, new Uint8Array([255, 0, 0, 255, 0, 0, 255, 0]))
		const bytes = Buffer.from(src.split(",")[1]!, "base64")
		expect(bytes.subarray(12, 16).toString()).toBe("IHDR")
		expect(bytes.readUInt32BE(16)).toBe(2)
		expect(require("node:zlib").inflateSync(bytes.subarray(41, 41 + bytes.readUInt32BE(33)))).toEqual(Buffer.from([0, 255, 0, 0, 255, 0, 0, 255, 0]))
	})

	it("says what's missing before it asks, and what came back after", () => run(async (make) => {
		expect(requestProblem({ op: "upscale", prompt: "" })).toBe("Select an image to work on.")
		expect(requestProblem({ op: "generate", prompt: " " })).toBe("Say what to make.")
		await expect(make({ op: "removeBackground", prompt: "", count: 1, scale: 2 })).rejects.toMatchObject({ reason: "Select an image to work on." })
		expect(madeNote("generate", 2)).toBe("Made 2 images. Nothing on the page changed.")
		expect(requestProblem({ op: "edit", prompt: "", source: photo })).toBe("Say what to change.")
		expect(madeNote("fill", 1)).toBe("Made 1 picture. Fill the layer with one.")
	}))
})
