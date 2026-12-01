import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "./Sx.ts"
import { color, font, radius, space } from "./tokens.stylex.ts"

const styles = stylex.create({
	base: {
		display: "grid",
		gap: space.xs,
		paddingBlock: space.md,
		paddingInline: space.lg,
		fontSize: font.sm,
		lineHeight: 1.5,
		overflowWrap: "anywhere",
		borderWidth: 1,
		borderStyle: "solid",
		borderRadius: radius.md,
	},
	// a quiet well; an error is a hairline card with red text, never a red-filled box
	info: { backgroundColor: color.raised, borderColor: color.line, color: color.fg },
	error: {
		backgroundColor: color.panel,
		borderColor: `color-mix(in srgb, ${color.danger} 35%, ${color.line})`,
		color: color.danger,
	},
})

export const Callout = <M, C extends View.Input<M, unknown>>(
	h: Pick<Html.H<M>, "div">,
	tone: "info" | "error",
	content: C,
) => h.div.attrs({ role: tone === "error" ? "alert" : "note", ...sx(styles.base, styles[tone]) }).children(content)
