import type { Html } from "effect/ui/html"
import { Prose } from "../../../../src/Prose.ts"

// Markdown from a person or an agent, drawn as elements: what it can't read stays as the words written
export const Reply = <M>(h: Html.H<M>, markdown: string) => Prose(h, markdown)
