import type { Html } from "effect/ui/html"
import { SankeyChart, type SankeyLink, type SankeyNode } from "../../../../src/charts/Sankey.ts"

export const Flows = <M>(h: Html.H<M>, nodes: ReadonlyArray<SankeyNode>, links: ReadonlyArray<SankeyLink>, open: (id: string) => M) =>
	SankeyChart(h, {
		props: { label: "Signups by source", nodes, links },
		onEmit: { RequestedOpen: ({ id }) => open(id) },
	})
