import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../src/Sx.ts"
import { preview } from "./previewLayout.ts"
import { color, font, leading, space } from "../../src/tokens.stylex.ts"

// The frame of one preview section, and small helpers sections share. The page around it gives the
// title; the stage shows only the live example.

export const gallery = stylex.create({
	section: {
		display: "flex",
		flexDirection: "column",
		gap: space.xl,
		minWidth: 0,
	},
	note: { margin: 0, color: color.muted, fontSize: font.base, lineHeight: leading.body },
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md },
	// Centered on the stage, so a narrow example doesn't hug the left edge with empty space beside it.
	column: { display: "flex", flexDirection: "column", gap: space.md, width: "100%", maxWidth: 640, marginInline: "auto" },
	label: { width: 72, color: color.faint, fontSize: font.sm },
})

/** A preview section's live examples, named by `title` for screen readers. */
export const Section = <M, C extends View.Children<M>>(
	h: Html.H<M>,
	options: { readonly title: string; readonly children: C },
) =>
	h.section
		.attrs({ "aria-label": options.title, ...sx(gallery.section) })
		.children(h.div.attrs(sx(preview.gallery)).children(options.children))
