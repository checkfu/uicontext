import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Masonry } from "../../../../src/Masonry.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke } from "../../../../src/tokens.stylex.ts"
import { picture } from "../_shared/pictures.ts"

const styles = stylex.create({
	wrap: { inlineSize: "100%" },
	card: {
		display: "grid",
		gridTemplateRows: "minmax(0, 1fr) auto",
		blockSize: "100%",
		overflow: "hidden",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		color: color.fg,
		textDecoration: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	image: { display: "block", inlineSize: "100%", blockSize: "100%", objectFit: "cover" },
	body: { display: "grid", alignContent: "start", gap: space.xxs, blockSize: 64, boxSizing: "border-box", paddingBlock: space.sm, paddingInline: space.md },
	name: { fontSize: font.sm, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	meta: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
})

const recipes = [
	{ id: "r1", name: "Charred leeks, romesco", minutes: 35, serves: 4, w: 4, h: 5 },
	{ id: "r2", name: "Miso butter noodles", minutes: 20, serves: 2, w: 1, h: 1 },
	{ id: "r3", name: "Slow-roast tomatoes", minutes: 150, serves: 6, w: 3, h: 4 },
	{ id: "r4", name: "Lemon ricotta pancakes", minutes: 25, serves: 4, w: 4, h: 3 },
	{ id: "r5", name: "Lamb shoulder, flatbreads", minutes: 240, serves: 8, w: 2, h: 3 },
	{ id: "r6", name: "Green shakshuka", minutes: 30, serves: 2, w: 1, h: 1 },
	{ id: "r7", name: "Burnt basque cheesecake", minutes: 70, serves: 10, w: 4, h: 5 },
	{ id: "r8", name: "Crispy rice salad", minutes: 25, serves: 3, w: 16, h: 9 },
]

const time = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 === 0 ? "" : ` ${m % 60} min`}`)

// a recipe wall: whole cards are links, at most three across
export const RecipeWall = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		Masonry(h, {
			label: "Recipes",
			maxColumns: 3,
			items: recipes.map((r) => ({ key: r.id, ratio: r.h / r.w, extra: 64 })),
			item: (_, i) => {
				const r = recipes[i]!
				return h.a.attrs({ href: `#${r.id}`, ...sx(styles.card) }).children(
					h.img.attrs({ src: picture(r.w * 100, r.h * 100, i + 2), alt: "", loading: "lazy", ...sx(styles.image) }),
					h.span.attrs(sx(styles.body)).children(h.span.attrs(sx(styles.name)).children(r.name), h.span.attrs(sx(styles.meta)).children(`${time(r.minutes)} · serves ${r.serves}`)),
				)
			},
		}),
	)

export const example = {
	title: "Cards, at most three across",
	description: "`extra` is the card's fixed part under its picture. `maxColumns` caps the columns for wider cards.",
	order: 1,
	stage: "fill",
}
