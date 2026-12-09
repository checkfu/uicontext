import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { type MadeImage, madeNote, pngUrl, requestProblem } from "../src/templates/design-tool/domain/Imagery.ts"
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
	}))
})
