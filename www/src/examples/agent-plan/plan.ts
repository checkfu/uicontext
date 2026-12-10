import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Checklist } from "../../../../src/AgentPlan.ts"
import { Thinking } from "../../../../src/Stream.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, leading, space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "An assistant's live plan",
	description: "The job in one sentence, then the plan in plain verbs: done steps step back, the current one is bold with an open ring, and one shimmering line says what it's on.",
	order: 3,
	uses: "streaming-text",
}

const styles = stylex.create({
	column: { display: "flex", flexDirection: "column", gap: space.md, width: "min(100%, 34rem)" },
	text: { margin: 0, fontSize: font.base, lineHeight: leading.body, color: color.fg },
	card: { paddingBlock: space.sm, paddingInline: space.lg, borderRadius: corner.card, borderWidth: 1, borderStyle: "solid", borderColor: color.line },
})

export const LivePlan = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.column)).children(
		h.p.attrs(sx(styles.text)).children("I'll check the invoice, then what Alder says they sent, then whether the money ever arrived."),
		h.div.attrs(sx(styles.card)).children(Checklist(h, {
			variant: "plan",
			items: [
				{ id: "open", label: "Open invoice 4410", status: "done" },
				{ id: "read", label: "Read what Alder sent", status: "done" },
				{ id: "look", label: "Look for the money", status: "in-progress" },
				{ id: "match", label: "Match it to the invoice", status: "not-started" },
			],
		})),
		Thinking(h, "Looking for the money…"),
	)
