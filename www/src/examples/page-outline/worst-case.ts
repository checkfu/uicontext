import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { PageOutline } from "../../../../src/PageOutline.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke } from "../../../../src/tokens.stylex.ts"
import { germanLabel } from "../_shared/worst-data.ts"

// twenty sections, a long German name, Arabic, emoji, a one-letter name and a part inside a part
const styles = stylex.create({
	frame: { containerType: "inline-size", blockSize: 360, inlineSize: "100%", overflowY: "auto", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card },
	body: { paddingBlock: space.lg, paddingInlineStart: `calc(${space.xxl} + ${space.md})`, paddingInlineEnd: space.lg },
	block: { margin: 0, minBlockSize: 120, fontSize: font.base },
})

const names = [germanLabel, "ملخص المشروع", "🚀 Launch", "Q", ...Array.from({ length: 16 }, (_, i) => `Part ${i + 5}`)]
const sections = names.map((label, i) => ({ id: `worst-outline-${i}`, label, ...(i % 4 === 3 ? { level: 2 as const } : {}) }))

export const PageOutlineWorstCase = Html.component({ name: "PageOutlineWorstCase", model: Schema.Struct({}) }).make({
	init: () => ({}),
	view: (h) =>
		h.div.attrs(sx(styles.frame)).children(
			PageOutline(h, { props: { label: "Sections", sections } }),
			h.div.attrs(sx(styles.body)).children(...sections.map((s) => h.p.key(s.id).attrs({ id: s.id, ...sx(styles.block) }).children(s.label))),
		),
})

export const example = { title: "Worst case" }
