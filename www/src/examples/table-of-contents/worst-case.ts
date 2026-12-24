import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../../../src/Sx.ts"
import { TableOfContents } from "../../../../src/TableOfContents.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle, longUrl } from "../_shared/worst-data.ts"

const styles = stylex.create({ column: { display: "grid", gap: space.xxl, inlineSize: "min(100%, 200px)" } })

// a narrow column: a whole sentence, an address and a German compound, four levels deep, then Arabic
// read right to left; none of the headings are on the page
export const TableOfContentsWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.column)).children(
		TableOfContents(h, {
			title: "On this page",
			items: [longTitle, longUrl, germanLabel, "🎉"].map((text, i) => ({ id: `worst-heading-${i}`, text, level: i + 1 })),
		}),
		h.div.attr("dir", "rtl").children(
			TableOfContents(h, { title: "في هذه الصفحة", items: [{ id: "worst-rtl-1", text: "قبل أن تبدأ" }, { id: "worst-rtl-2", text: "ربط الحساب", level: 3 }] }),
		),
	)

export const example = { title: "Worst case" }
