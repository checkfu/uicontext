import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Bubble, BubbleGroup } from "../../../../src/Messaging.ts"
import { Receipt, SeenBy } from "../../../../src/ReadReceipts.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { worstActors } from "../_shared/worst-data.ts"

const styles = stylex.create({
	thread: { display: "flex", flexDirection: "column", gap: space.lg, inlineSize: "min(100%, 34rem)" },
	group: { display: "flex", flexDirection: "column", gap: 0 },
})

// a failed one-letter message, Read years away, nine readers with the longest names and an emoji,
// and a two-person "Seen"
export const ReadReceiptsWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.thread)).children(
		h.div.attrs(sx(styles.group)).children(
			BubbleGroup(h, { mine: true, children: [Bubble(h, { mine: true, text: "k" })] }),
			Receipt(h, { status: "failed" }),
		),
		h.div.attrs(sx(styles.group)).children(
			BubbleGroup(h, { mine: true, children: [Bubble(h, { mine: true, text: "Sent the board deck." })] }),
			Receipt(h, { status: "read", at: "2031-12-31T23:59:00Z", timeZone: "UTC" }),
		),
		h.div.attrs(sx(styles.group)).children(
			BubbleGroup(h, { children: [Bubble(h, { text: "Posted in #launch for everyone." })] }),
			SeenBy(h, { people: worstActors, start: true }),
		),
		h.div.attrs(sx(styles.group)).children(
			BubbleGroup(h, { mine: true, children: [Bubble(h, { mine: true, text: "Thanks!" })] }),
			SeenBy(h, { people: worstActors.slice(0, 1), direct: true }),
		),
	)

export const example = { title: "Worst case", uses: "messaging" }
