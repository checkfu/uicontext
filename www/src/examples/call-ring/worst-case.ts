import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { CallRing } from "../../../../src/CallRing.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { worstActors } from "../_shared/worst-data.ts"

const styles = stylex.create({ stack: { display: "flex", flexWrap: "wrap", alignItems: "start", gap: space.lg } })

// the longest names, a right-to-left one, and a reason the call couldn't start
export const CallRingWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.stack)).children(
		CallRing(h, { key: "long", props: { direction: "incoming", person: worstActors[0]!, video: true, status: "ringing" } }),
		CallRing(h, { key: "rtl", props: { direction: "outgoing", person: { id: "mohammed", name: "محمد عبد الرحمن" }, video: false, status: "declined" } }),
		CallRing(h, { key: "failed", props: { direction: "outgoing", person: worstActors[1]!, video: true, status: "failed", reason: "Your camera is blocked. Allow it in the browser’s site settings, then call again." } }),
	)

export const example = { title: "Worst case" }
