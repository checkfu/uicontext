import type { Html } from "effect/ui/html"
import { Teams } from "../../../../src/Teams.ts"

// long names, a team of one, an empty team, a big team, and a name in another script
const people = ["Aleksandra Wiśniewska-Kowalczyk", "Bartholomew Fitzgerald", "李小龙", "Bo", ...Array.from({ length: 36 }, (_, i) => `Teammate ${i + 1}`)].map((name, i) => ({ id: `p${i}`, name, kind: "person" as const }))

export const WorstCase = <M>(h: Html.H<M>) =>
	Teams(h, {
		key: "worst",
		props: {
			teams: [
				{ id: "a", name: "Customer Experience, Billing and Account Recovery (EMEA)", key: "CXBAR", members: people.map((p) => p.id) },
				{ id: "b", name: "Bo", members: ["p3"] },
				{ id: "c", name: "インフラ", key: "INF", members: [] },
			],
			people,
		},
	})

export const example = { title: "Worst case" }
