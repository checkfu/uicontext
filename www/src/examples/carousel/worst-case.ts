import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Carousel } from "../../../../src/Carousel.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, tracking } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle, longUrl } from "../_shared/worst-data.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.xxl, inlineSize: "min(100%, 34rem)" },
	card: {
		display: "grid",
		alignContent: "end",
		gap: space.xs,
		aspectRatio: "16 / 10",
		padding: space.xl,
		boxSizing: "border-box",
		overflow: "hidden",
		borderRadius: corner.card,
		backgroundImage: "linear-gradient(135deg, #27272a, #52525b)",
		color: "#ffffff",
		userSelect: "none",
	},
	title: { margin: 0, fontSize: font.xl, fontWeight: 600, letterSpacing: tracking.display, overflowWrap: "anywhere" },
	text: { margin: 0, fontSize: font.sm, opacity: 0.85, maxInlineSize: "40ch", overflowWrap: "anywhere" },
	tile: { display: "grid", placeItems: "center", aspectRatio: "1", borderRadius: corner.card, backgroundColor: color.raised, color: color.fg, fontSize: font.lg },
})

const slides = [
	{ id: "long", title: longTitle, text: "The invoice now wraps the legal name and keeps the registration number on its own line." },
	{ id: "word", title: germanLabel, text: longUrl },
	{ id: "rtl", title: "صندوق وارد واحد للفريق", text: "كل بريد ومحادثة ونموذج يصل إلى قائمة واحدة يمكنك تقسيمها حسب الفريق." },
	{ id: "cjk", title: "一键分配", text: "按 A 接手工单，或让规则自动分配给空闲的人。" },
	{ id: "empty", title: "x", text: "" },
	...Array.from({ length: 25 }, (_, i) => ({ id: `s${i}`, title: `Step ${i + 6} of 30`, text: "🦊" })),
]

// 30 slides and their dots, a 120-character title, a word and a link with no spaces, Arabic, Chinese, an empty slide; and a carousel of one
export const CarouselWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		Carousel(h, {
			key: "tour",
			label: "Product tour",
			items: slides,
			itemKey: (s) => s.id,
			slide: (s) =>
				h.div.attrs({ dir: "auto", ...sx(styles.card) }).children(
					h.h3.attrs(sx(styles.title)).children(s.title),
					s.text === "" ? null : h.p.attrs(sx(styles.text)).children(s.text),
				),
		}),
		Carousel(h, {
			key: "one",
			label: "Templates",
			items: ["Blank"],
			itemKey: (s) => s,
			perView: 3,
			slide: (s) => h.div.attrs(sx(styles.tile)).children(s),
		}),
	)

export const example = { title: "Worst case" }
