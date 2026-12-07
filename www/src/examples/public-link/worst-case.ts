import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { PublicLink } from "../../../../src/PublicLink.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({
	frame: { inlineSize: "min(100%, 22rem)" },
})

// a long address, a long title, and a refusal, in a narrow column
export const PublicLinkWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		PublicLink(h, {
			props: {
				id: "long",
				url: "https://reports.example.com/p/northwind-regional-roastery-weekly-sales-and-inventory-summary-2026-12-07-7f3kq9m2b4tz",
				title: "Northwind regional roastery: weekly sales, stock on hand and what to reorder",
				can: ["share"],
				refusal: "Only the page's owner can turn its link off.",
			},
		}),
	)
export const example = { title: "Worst case" }
