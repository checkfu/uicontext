import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { RecordLinks } from "../../../../src/RecordLinks.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { longTitle, longUrl } from "../_shared/worst-data.ts"

const styles = stylex.create({
	stack: { display: "grid", gap: space.xl, inlineSize: "min(100%, 24rem)" },
})

// a long title, an address with nowhere to break, a title in Arabic, 12 links, and a refused attach
export const RecordLinksWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.stack)).children(
		RecordLinks(h, {
			key: "worst-many",
			props: {
				id: "worst-many",
				can: ["attach", "detach"],
				links: [
					{ id: "a", url: "https://code.example/acme/checkout/pull/311", title: longTitle },
					{ id: "b", url: longUrl },
					{ id: "c", url: "https://docs.example.com/ar/release", title: "ملاحظات الإصدار للربع الثالث" },
					...Array.from({ length: 9 }, (_, i) => ({ id: `n${i}`, url: `https://dashboards.example.com/checkout/${i + 1}`, title: `Checkout dashboard ${i + 1}` })),
				],
				outcome: { _tag: "Refused", request: "x", reason: "That link is already on this issue." },
			},
		}),
		RecordLinks(h, { key: "worst-none", props: { id: "worst-none", can: [], links: [] } }),
	)

export const example = { title: "Worst case" }
