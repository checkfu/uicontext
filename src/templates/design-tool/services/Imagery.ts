import { Context, Effect, Layer } from "effect"
import { roundTrip, type Unreachable } from "../../shared/sample.ts"
import { type Drawing, drawSample, ImageRefused, type ImageRequest, type MadeImage, requestProblem } from "../domain/Imagery.ts"

// The image studio's service: it takes a request and answers with new images. To use a real image
// model, implement `Imagery` and point `ImageryLive` at it. The sample draws abstract pictures from
// the prompt, so the studio works offline and the same every time; it remembers what it drew, so it
// can edit, cut out and enlarge its own pictures, and says no for anything else. An edit redraws the
// cells of the picture it names, so the part that changed shows.

export class Imagery extends Context.Service<Imagery, {
	readonly make: (request: ImageRequest, id: string) => Effect.Effect<ReadonlyArray<MadeImage>, ImageRefused | Unreachable>
}>()("design-tool/Imagery") {
	/** Abstract pictures from the prompt, after a short wait. */
	static readonly sample = Layer.sync(Imagery, () => {
		const drawn = new Map<string, Drawing>()
		/** pixels drawn for a picture shown at w × h: small, so a data address stays light */
		const draw = (d: Drawing, w: number, h: number, scale = 1) => {
			const k = Math.min(1, 240 / Math.max(w, h)) * scale
			const src = drawSample(d, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)))
			drawn.set(src, d)
			return src
		}
		return {
			make: (request, id) => roundTrip(Effect.suspend(() => {
				const problem = requestProblem(request)
				if (problem !== null) return Effect.fail(new ImageRefused({ reason: problem }))
				const source = request.source
				const count = Math.max(1, Math.min(4, Math.round(request.count)))
				const known = source === undefined ? undefined : drawn.get(source.src)
				switch (request.op) {
					case "generate":
						return Effect.succeed(Array.from({ length: count }, (_, i) => ({ id: `${id}-${i}`, src: draw({ seed: `${request.prompt}#${i}`, cutout: false }, 400, 300), w: 400, h: 300, name: request.prompt.trim().slice(0, 40) })))
					case "variation":
						return Effect.succeed(Array.from({ length: count }, (_, i) => ({ id: `${id}-${i}`, src: draw({ seed: `${known?.seed ?? source!.src.slice(-64)}${request.prompt}#v${i + 1}`, cutout: false }, source!.w, source!.h), w: source!.w, h: source!.h, name: `${source!.name} variation ${i + 1}` })))
					case "edit":
						return known === undefined
							? Effect.fail(new ImageRefused({ reason: "The sample image service only edits pictures it drew. Connect an image model for photos." }))
							: Effect.succeed([{ id: `${id}-0`, src: draw({ ...known, edits: [...(known.edits ?? []), { seed: `${known.seed}|${request.prompt}`, area: request.area ?? [] }] }, source!.w, source!.h), w: source!.w, h: source!.h, name: `${source!.name} edited` }])
					case "fill": {
						const layer = request.layer!
						return Effect.succeed(Array.from({ length: count }, (_, i) => ({ id: `${id}-${i}`, src: draw({ seed: `${request.prompt}#f${i}`, cutout: false }, layer.w, layer.h), w: Math.round(layer.w), h: Math.round(layer.h), name: `${layer.name} fill` })))
					}
					case "removeBackground":
						return known === undefined
							? Effect.fail(new ImageRefused({ reason: "The sample image service only cuts out pictures it drew. Connect an image model for photos." }))
							: Effect.succeed([{ id: `${id}-0`, src: draw({ ...known, cutout: true }, source!.w, source!.h), w: source!.w, h: source!.h, name: `${source!.name} cut out` }])
					case "upscale": {
						const k = request.scale >= 4 ? 4 : 2
						// its own pictures come back with more pixels; anything else keeps its pixels at the new size
						const src = known === undefined ? source!.src : draw(known, source!.w, source!.h, k)
						return Effect.succeed([{ id: `${id}-0`, src, w: source!.w * k, h: source!.h * k, name: `${source!.name} ${k}x` }])
					}
				}
			})),
		}
	})
}

export const ImageryLive = Imagery.sample
