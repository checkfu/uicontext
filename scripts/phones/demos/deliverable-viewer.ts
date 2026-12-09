import { DeliverableCard, DeliverableViewer } from "../../../src/native/Deliverable.ts"
import { themeOf } from "../../../src/native/Theme.ts"
import { scene, styles } from "../demo.ts"

const deliverableDeck = {
	_tag: "Slides" as const,
	slides: [
		{ title: "Q4 plan", eyebrow: "Planning", subtitle: "Where we grow next quarter", cover: true },
		{ title: "Revenue by region", eyebrow: "Forecast", stats: [{ value: "$2.4M", label: "Current ARR" }, { value: "+18%", label: "Next quarter" }],
			chart: { label: "ARR by region", bars: [{ label: "NA", value: 1.2, display: "$1.2M", highlight: true }, { label: "EU", value: 0.8, display: "$0.8M" }, { label: "APAC", value: 0.4, display: "$0.4M" }] },
			source: "Billing, Nov 30" },
		{ title: "Next steps", bullets: ["Close the Halden pilot by Jan 15", "Hire two account managers", "Ship audit logs"] },
	],
}

export default scene((h, s) => s.get("open", false)
	? DeliverableViewer(h, { key: "deck", props: { id: "deck", name: "Q4-Plan.pptx", content: deliverableDeck }, onEmit: { RequestedClose: () => s.to("open", false) } })
	: h.view.style(styles(themeOf(h)).body).children(DeliverableCard(h, { name: "Q4-Plan.pptx", content: deliverableDeck, onOpen: s.to("open", true) })))
