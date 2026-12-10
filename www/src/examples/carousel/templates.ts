import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Carousel } from "../../../../src/Carousel.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { inlineSize: "min(100%, 44rem)" },
	card: {
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr)",
		alignContent: "start",
		gap: space.sm,
		blockSize: "100%",
		boxSizing: "border-box",
		padding: space.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		color: color.fg,
		textDecoration: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	preview: { boxSizing: "border-box", minInlineSize: 0, aspectRatio: "4 / 3", borderRadius: corner.control, backgroundColor: color.raised, borderWidth: 1, borderStyle: "solid", borderColor: color.line },
	name: { fontSize: font.base, fontWeight: 500, overflowWrap: "anywhere" },
	meta: { fontSize: font.sm, color: color.muted },
})

const templates = [
	{ id: "roadmap", name: "Product roadmap", meta: "Timeline · 4 views" },
	{ id: "bugs", name: "Bug tracker", meta: "Board · 3 views" },
	{ id: "crm", name: "Sales pipeline", meta: "Board · 5 views" },
	{ id: "content", name: "Content calendar", meta: "Calendar · 2 views" },
	{ id: "hiring", name: "Hiring pipeline with interview scorecards and offer approvals", meta: "Board · 6 views" },
	{ id: "okrs", name: "Quarterly goals", meta: "List · 2 views" },
]

// three at a time on a wide page, two on a tablet, one and a peek on a phone; each card is a link
export const TemplateGallery = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		Carousel(h, {
			label: "Templates",
			items: templates,
			itemKey: (t) => t.id,
			perView: 3,
			slide: (t) =>
				h.a.attrs({ href: `#template-${t.id}`, ...sx(styles.card) }).children(
					h.div.attrs({ "aria-hidden": "true", ...sx(styles.preview) }),
					h.span.attrs(sx(styles.name)).children(t.name),
					h.span.attrs(sx(styles.meta)).children(t.meta),
				),
		}),
	)

export const example = { title: "Several in view", description: "`perView: 3` on a wide container; fewer as it narrows, with a peek of the next.", order: 1, stage: "fill" }
