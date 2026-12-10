import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Carousel } from "../../../../src/Carousel.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, tracking } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { inlineSize: "min(100%, 34rem)" },
	card: {
		display: "grid",
		alignContent: "end",
		gap: space.xs,
		aspectRatio: "16 / 10",
		padding: space.xl,
		borderRadius: corner.card,
		color: "#ffffff",
		userSelect: "none",
	},
	title: { margin: 0, fontSize: font.xl, fontWeight: 600, letterSpacing: tracking.display },
	text: { margin: 0, fontSize: font.sm, opacity: 0.85, maxInlineSize: "40ch" },
	s1: { backgroundImage: "linear-gradient(135deg, #1d4ed8, #6d3fd6)" },
	s2: { backgroundImage: "linear-gradient(135deg, #13723a, #0e7490)" },
	s3: { backgroundImage: "linear-gradient(135deg, #a34a0b, #c4302b)" },
	s4: { backgroundImage: "linear-gradient(135deg, #27272a, #52525b)" },
})

const tour = [
	{ id: "inbox", title: "One inbox for the team", text: "Every email, chat and form lands in one queue you can split by team.", tone: styles.s1 },
	{ id: "assign", title: "Assign in a keystroke", text: "Press A to take a ticket, or let rules route it to whoever's free.", tone: styles.s2 },
	{ id: "sla", title: "Never miss a deadline", text: "Tickets close to their reply time move to the top and turn orange.", tone: styles.s3 },
	{ id: "macros", title: "Answer the same question once", text: "Save a reply as a macro and send it with two keys.", tone: styles.s4 },
]

// a product tour: swipe on a phone, the arrows or the arrow keys on a computer, or a dot to jump
export const ProductTour = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		Carousel(h, {
			label: "Product tour",
			items: tour,
			itemKey: (s) => s.id,
			slide: (s) => h.div.attrs(sx(styles.card, s.tone)).children(h.h3.attrs(sx(styles.title)).children(s.title), h.p.attrs(sx(styles.text)).children(s.text)),
		}),
	)

export const example = { title: "Product tour" }
