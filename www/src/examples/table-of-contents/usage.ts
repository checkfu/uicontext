import type { Html } from "effect/ui/html"
import { TableOfContents } from "../../../../src/TableOfContents.ts"

// each `id` is a heading's element id; `level` indents an h3 under its h2
export const GuideContents = <M>(h: Html.H<M>, headings: ReadonlyArray<{ id: string; text: string; level: number }>) =>
	TableOfContents(h, { items: headings })
