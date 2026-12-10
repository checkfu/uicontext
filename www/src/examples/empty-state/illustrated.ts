import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "../../../../src/Button.ts"
import { Kbd } from "../../../../src/Kbd.ts"
import { EmptyState } from "../../../../src/States.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, space } from "../../../../src/tokens.stylex.ts"

// A drawing over the title for a screen that's empty the first time: the kit's line art takes the
// theme's colors, or pass your own. Keep it to screens people land on, not every list.

const styles = stylex.create({
	grid: { display: "grid", gap: space.lg, gridTemplateColumns: "repeat(auto-fit, minmax(15rem, 1fr))", inlineSize: "100%" },
	panel: { display: "grid", placeItems: "center", minBlockSize: 260, padding: space.lg, borderRadius: corner.card, backgroundColor: color.panel, boxShadow: `inset 0 0 0 1px ${color.line}` },
})

export const IllustratedEmpty = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.grid)).children(
		h.div.attrs(sx(styles.panel)).children(
			EmptyState(h, { art: "tray", title: "You're all caught up", hint: "Mentions, assignments and replies land here." }),
		),
		h.div.attrs(sx(styles.panel)).children(
			EmptyState(h, {
				art: "views",
				title: "No saved views",
				hint: "Save a filter to come back to it.",
				actions: Button(h, { tone: "accent" }).children("New view", Kbd(h, "v", { size: "sm" })),
			}),
		),
		h.div.attrs(sx(styles.panel)).children(
			EmptyState(h, { art: "statuses", title: "No issues in this project", hint: "Issues you add show here by status." }),
		),
		h.div.attrs(sx(styles.panel)).children(EmptyState(h, { art: "drafts", title: "No drafts", hint: "Issues you start and don't send wait here." })),
		h.div.attrs(sx(styles.panel)).children(EmptyState(h, { art: "docs", title: "No documents yet", hint: "Specs and notes for this team." })),
		h.div.attrs(sx(styles.panel)).children(EmptyState(h, { art: "review", title: "Nothing to review", hint: "Changes waiting on you show here." })),
	)

export const example = { title: "With a drawing", description: "The kit's line art, in the theme's colors, over the title of a screen that's empty the first time.", uses: "kbd", stage: "fill" }
