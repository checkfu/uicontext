import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Separator } from "../../../../src/Separator.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, leading, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 30rem)" },
	message: { margin: 0, fontSize: font.sm, color: color.fg, lineHeight: leading.body },
	who: { fontWeight: 600, marginInlineEnd: space.sm },
	footer: { display: "flex", alignItems: "center", gap: space.md, fontSize: font.sm, color: color.muted },
})

const line = <M>(h: Html.H<M>, who: string, text: string) => h.p.attrs(sx(styles.message)).children(h.span.attrs(sx(styles.who)).children(who), text)

// a thread: the day, then "New" above what you haven't read; and a vertical line in a footer row
export const ThreadDividers = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		Separator(h, { label: "Yesterday" }),
		line(h, "Priya", "Pushed the pricing page copy. Can someone check the annual toggle?"),
		line(h, "Kenji", "Looks right on mobile. Merging after lunch."),
		Separator(h, { label: "Today" }),
		line(h, "Ada", "Merged. Deploy is going out now."),
		Separator(h, { label: "New", align: "start", tone: "accent" }),
		line(h, "Tomas", "Annual prices show monthly in the receipt email."),
		line(h, "Priya", "On it."),
		h.div.attrs(sx(styles.footer)).children("12 replies", Separator(h, { orientation: "vertical", decorative: true }), "3 people", Separator(h, { orientation: "vertical", decorative: true }), "Last reply 4 min ago"),
	)

export const example = {
	title: "Days and unread in a thread",
	description: "`align: \"start\"` and `tone: \"accent\"` for a New line. A `decorative` vertical one only draws.",
	order: 1,
}
