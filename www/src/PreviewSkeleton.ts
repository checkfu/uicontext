import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Skeleton, SkeletonGroup } from "../../src/Skeleton.ts"
import { sx } from "../../src/Sx.ts"
import { color, density, space } from "../../src/tokens.stylex.ts"

// An app's frame while its code loads: a sidebar (wide boxes only), a header and grey rows, in the
// template's own theme, so the preview never opens on an empty box. Kept apart from Starters.ts so
// the site can draw it before that file arrives too.

const narrow = "@container (max-width: 639px)"

const styles = stylex.create({
	frame: { containerType: "inline-size", inlineSize: "100%", blockSize: "100%", backgroundColor: color.panel },
	app: {
		display: "grid",
		gridTemplateColumns: { default: `${density.sidebar} minmax(0, 1fr)`, [narrow]: "minmax(0, 1fr)" },
		gap: 0,
		blockSize: "100%",
		overflow: "hidden",
	},
	sidebar: {
		display: { default: "grid", [narrow]: "none" },
		alignContent: "start",
		gap: space.xs,
		paddingBlock: space.lg,
		paddingInline: space.lg,
		backgroundColor: color.sidebar,
		borderInlineEndWidth: 1,
		borderInlineEndStyle: "solid",
		borderInlineEndColor: color.line,
	},
	workspace: { display: "flex", alignItems: "center", gap: space.md, marginBlockEnd: space.md },
	navRow: { display: "flex", alignItems: "center", gap: space.md, blockSize: 28 },
	mark: { inlineSize: 22, blockSize: 22, borderRadius: 6 },
	main: { display: "flex", flexDirection: "column", minInlineSize: 0 },
	header: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		blockSize: density.header,
		flexShrink: 0,
		paddingInline: space.lg,
		borderBlockEndWidth: 1,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
	},
	menu: { display: { default: "none", [narrow]: "block" }, inlineSize: 20, blockSize: 20 },
	title: { inlineSize: 120 },
	spacer: { flexGrow: 1 },
	pill: { inlineSize: 64, blockSize: 24, borderRadius: 999 },
	rows: { display: "grid", alignContent: "start", paddingBlock: space.sm, paddingInline: space.lg },
	row: {
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		blockSize: density.row,
		borderBlockEndWidth: 1,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
	},
	dot: { inlineSize: 16, blockSize: 16 },
	text: { flexShrink: 1, minInlineSize: 0 },
	meta: { inlineSize: 48, display: { default: "block", [narrow]: "none" } },
	w0: { inlineSize: "58%" },
	w1: { inlineSize: "44%" },
	w2: { inlineSize: "66%" },
	w3: { inlineSize: "38%" },
	w4: { inlineSize: "52%" },
	w5: { inlineSize: "47%" },
})
const widths = [styles.w0, styles.w1, styles.w2, styles.w3, styles.w4, styles.w5]

/**
 * A template's preview before its code arrives. It carries `data-preview-wait`, which the site's
 * scripts wait on, and draws at once: it is the preview's first paint.
 */
export const PreviewSkeleton = <M>(h: Html.H<M>, label = "Loading preview") =>
	h.div.attrs({ "data-preview-wait": "", "data-preview-skeleton": "", ...sx(styles.frame) }).children(
		SkeletonGroup(h, { label, delay: false, style: styles.app }).children(
			h.div.attrs(sx(styles.sidebar)).children(
				h.div.attrs(sx(styles.workspace)).children(Skeleton(h, { shape: "rect", style: styles.mark }), Skeleton(h, { text: "sm", style: styles.title })),
				widths.slice(0, 5).map((width, i) => h.div.key(`nav${i}`).attrs(sx(styles.navRow)).children(
					Skeleton(h, { shape: "circle", style: styles.dot }),
					Skeleton(h, { text: "sm", style: [styles.text, width] }),
				)),
			),
			h.div.attrs(sx(styles.main)).children(
				h.div.attrs(sx(styles.header)).children(
					Skeleton(h, { shape: "rect", style: styles.menu }),
					Skeleton(h, { text: "base", style: styles.title }),
					h.span.attrs(sx(styles.spacer)),
					Skeleton(h, { shape: "rect", style: styles.pill }),
				),
				h.div.attrs(sx(styles.rows)).children(
					Array.from({ length: 12 }, (_, i) => h.div.key(String(i)).attrs(sx(styles.row)).children(
						Skeleton(h, { shape: "circle", style: styles.dot }),
						Skeleton(h, { text: "sm", style: [styles.text, widths[i % widths.length]] }),
						h.span.attrs(sx(styles.spacer)),
						Skeleton(h, { text: "xs", style: styles.meta }),
					)),
				),
			),
		),
	)
