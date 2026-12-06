import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { TimeTracker } from "../../../../src/TimeTracker.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 30rem)" } })

// a support desk, before the first ticket of the day
export const Fresh = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		TimeTracker(h, {
			key: "fresh",
			props: { id: "fresh", entries: [], projects: [{ id: "tickets", label: "Tickets", color: 2 }, { id: "calls", label: "Calls", color: 4 }] },
		}),
	)

export const example = { title: "Nothing logged yet", description: "Before the first entry it waits with the box and Start, and says what to do.", order: 1 }
