import type { Html } from "effect/ui/html"
import { ImageCompare } from "../../../../src/ImageCompare.ts"

export const BeforeAfter = <M>(h: Html.H<M>, before: string, after: string) =>
	ImageCompare(h, {
		props: {
			label: "Retouched portrait",
			before: { src: before, alt: "Portrait as shot" },
			after: { src: after, alt: "Portrait after retouching" },
			width: 1200,
			height: 900,
		},
	})
