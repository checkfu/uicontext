import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { AspectImage, AspectRatio } from "../../../../src/AspectRatio.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke } from "../../../../src/tokens.stylex.ts"
import { picture } from "../_shared/pictures.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.lg, inlineSize: "min(100%, 36rem)" },
	poster: { position: "relative", display: "grid", placeItems: "center", gridRow: "1", gridColumn: "1" },
	image: { gridRow: "1", gridColumn: "1", inlineSize: "100%", blockSize: "100%", objectFit: "cover" },
	play: {
		gridRow: "1",
		gridColumn: "1",
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		blockSize: 44,
		paddingInline: space.lg,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: "rgb(0 0 0 / 0.62)",
		color: "white",
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: 600,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": "2px solid white" },
		outlineOffset: stroke.focusGap,
	},
	row: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", alignItems: "center", gap: space.md },
	thumb: { inlineSize: 64 },
	who: { fontSize: font.sm, color: color.fg },
})

// a course lesson: the video's 16:9 frame holds its room before the player loads, and a round
// avatar is a 1:1 box with the circle shape
export const LessonVideo = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		AspectRatio(h, {
			ratio: "16 / 9",
			shape: "rounded",
			children: [
				h.img.attrs({ src: picture(1600, 900, 1), alt: "", ...sx(styles.image) }),
				h.div.attrs(sx(styles.poster)).children(h.button.attrs({ type: "button", ...sx(styles.play) }).children(h.span.attrs({ "aria-hidden": "true" }).children("▶ "), "Play lesson 4 · 12:04")),
			],
		}),
		h.div.attrs(sx(styles.row)).children(AspectImage(h, { ratio: "1", src: picture(400, 400, 3), alt: "", shape: "circle", style: styles.thumb }), h.span.attrs(sx(styles.who)).children("Lesson 4 · Priya Raman")),
	)

export const example = {
	title: "A video frame and a round avatar",
	description: "`AspectRatio` takes anything; give it a poster now and the player later, and the page doesn't move.",
	order: 1,
}
