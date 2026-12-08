import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, weight } from "../../../../src/tokens.stylex.ts"
import { ViewingNow } from "../../../../src/ViewingNow.ts"

const styles = stylex.create({
	card: {
		display: "grid",
		gap: space.sm,
		inlineSize: "min(100%, 30rem)",
		padding: space.xl,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
	},
	key: { fontSize: font.sm, color: color.faint, fontVariantNumeric: "tabular-nums" },
	title: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, color: color.fg },
})

// a ticket's header: Bo started a reply, so that comes first; Ana is only looking
export const TicketHeader = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.card)).children(
		h.span.attrs(sx(styles.key)).children("#4821"),
		h.h3.attrs(sx(styles.title)).children("Refund didn’t reach my card"),
		ViewingNow(h, { viewers: [{ id: "ana", name: "Ana Lima" }, { id: "bo", name: "Bo Chen", doing: "replying" }] }),
	)

export const example = { title: "Viewing now" }
