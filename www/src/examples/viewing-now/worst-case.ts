import type { Html } from "effect/ui/html"
import { ViewingNow } from "../../../../src/ViewingNow.ts"

// a busy page: three faces, a count for the rest, and an agent editing
const names = ["Aleksandra Wiśniewska-Kowalczyk", "Bartholomew Fitzgerald", "李小龙", "Bo", "Eli Ross", "Fay Wu", "Gus Moreno"]

export const Crowded = <M>(h: Html.H<M>) =>
	ViewingNow(h, { viewers: [...names.map((name, i) => ({ id: `p${i}`, name })), { id: "scout", name: "Scout", kind: "agent" as const, doing: "editing" as const }] })

export const example = { title: "Crowded", description: "Long names, an agent editing, and more people than faces." }
