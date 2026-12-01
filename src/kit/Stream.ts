import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { buttonStyle } from "../Button.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, space } from "../tokens.stylex.ts"
import { Prose } from "./Prose.ts"

// K-STREAM: a message an agent is still writing. It shows text as it arrives, a Stop button while it
// runs, and a clear end: done, stopped (and by whom), or failed (and why). Screen readers hear the
// end state, not every token.
//
//   Stream(h, { status: "streaming", text: frames.join(""), onStop: Msg.ClickedStop() })

export type StreamStatus = "waiting" | "streaming" | "done" | "stopped" | "failed"

const styles = stylex.create({
	message: { display: "flex", flexDirection: "column", gap: space.sm },
	caret: {
		display: "inline-block",
		width: 6,
		height: "1em",
		marginInlineStart: 2,
		verticalAlign: "text-bottom",
		borderRadius: 1,
		backgroundColor: color.fg,
		animationName: stylex.keyframes({ "0%, 100%": { opacity: 1 }, "50%": { opacity: 0.2 } }),
		animationDuration: { default: "1s", "@media (prefers-reduced-motion: reduce)": "0s" },
		animationIterationCount: "infinite",
	},
	waiting: { color: color.faint, fontSize: font.sm },
	footer: { display: "flex", alignItems: "center", gap: space.md, minHeight: 28, fontSize: font.sm, color: color.faint },
	failed: { color: color.danger },
	fade: { transitionProperty: "opacity", transitionDuration: motion.base },
})

export interface StreamOptions<M> {
	readonly status: StreamStatus
	/** everything received so far */
	readonly text: string
	/** shown while nothing has arrived yet */
	readonly waitingLabel?: string
	/** for "stopped": who stopped it */
	readonly stoppedBy?: string
	/** for "failed": why, in a sentence */
	readonly failure?: string
	/** send to stop it; omit when this person can't stop it */
	readonly onStop?: M
}

export const Stream = <M>(h: Html.H<M>, options: StreamOptions<M>) => {
	const running = options.status === "waiting" || options.status === "streaming"
	const end =
		options.status === "stopped"
			? `Stopped${options.stoppedBy === undefined ? "" : ` by ${options.stoppedBy}`}`
			: options.status === "failed"
				? `Failed${options.failure === undefined ? "" : `: ${options.failure}`}`
				: null
	return h.div.attrs({ "aria-busy": running ? "true" : "false", ...sx(styles.message) }).children(
		options.text === "" && running
			? h.span
					.attrs(sx(styles.waiting))
					.children(options.waitingLabel ?? "Working…", h.span.attrs({ "aria-hidden": "true", ...sx(styles.caret) }))
			: Prose(h, options.text),
		h.div.attrs({ role: "status", ...sx(styles.footer) }).children(
			options.status === "streaming" &&
				options.text !== "" &&
				h.span.children("Writing", h.span.attrs({ "aria-hidden": "true", ...sx(styles.caret) })),
			end !== null && h.span.attrs(sx(options.status === "failed" && styles.failed)).children(end),
			running &&
				options.onStop !== undefined &&
				h.button
					.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
					.on("click", options.onStop)
					.children("Stop"),
		),
	)
}
