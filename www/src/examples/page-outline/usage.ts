import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { PageOutline } from "../../../../src/PageOutline.ts"

// first inside what scrolls the page; each section's id is an element on the page
export const ReportOutline = <M>(h: Html.H<M>, body: View.Content<M>) =>
	h.div.children(
		PageOutline(h, { props: { label: "Sections", sections: [{ id: "summary", label: "Summary" }, { id: "findings", label: "Findings" }, { id: "method", label: "Method", level: 2 }, { id: "next", label: "Next steps" }] } }),
		body,
	)
