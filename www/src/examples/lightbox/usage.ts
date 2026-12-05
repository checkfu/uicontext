import type { Html } from "effect/ui/html"
import { Lightbox, type LightboxItem } from "../../../../src/Lightbox.ts"

export const Photos = <M>(h: Html.H<M>, photos: ReadonlyArray<LightboxItem>, viewed: (id: string) => M) =>
	Lightbox(h, {
		props: { label: "Photos", items: photos },
		onEmit: { ViewedItem: ({ id }) => viewed(id) },
	})
