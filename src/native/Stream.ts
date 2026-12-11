import type * as Native from "@effect/ui-native/Native"
import { thoughtFor } from "../Conversation.core.ts"
import type { Actor } from "../domain/Actor.ts"
import { labels } from "../locale/labels.ts"
import { streamLabels } from "../locale/en/stream.ts"
import { Button } from "./Button.ts"
import { Prose } from "./Prose.ts"
import { themed, themeOf } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

const { t } = labels(streamLabels)

// A reply an agent is still writing, on a phone. Before the first word it says "Thinking…", never
// an empty row; then the text as it arrives with a caret, and Stop while it runs; then a clear end:
// done, stopped and by whom, or failed and why, with Retry. A screen reader hears the end, not each word.
//
//   Stream(h, { status: "streaming", text, onStop: Msg.PressedStop() })

/** Waiting for the first words, streaming, or ended. */
export type StreamStatus = "waiting" | "streaming" | "succeeded" | "stopped" | "failed"

export interface StreamOptions<M> {
	/** waiting for the first words, streaming, or ended: succeeded, stopped or failed */
	readonly status: StreamStatus
	/** everything received so far */
	readonly text: string
	/** shown while nothing has arrived yet; "Thinking…" when left out */
	readonly waitingLabel?: string | undefined
	/** how long the agent thought, shown as "Thought for Ns" above the reply */
	readonly reasoning?: { readonly text?: string | undefined; readonly seconds?: number | undefined } | undefined
	/** for "stopped": who stopped it */
	readonly stoppedBy?: Actor | undefined
	/** for "failed": why, in a sentence */
	readonly failure?: string | undefined
	/** sent to stop it; omit when this person can't stop it */
	readonly onStop?: M | undefined
	/** sent to try again once it failed or was stopped; omit when it can't be retried */
	readonly onRetry?: M | undefined
	/** tells this reply apart from others on the screen: the message id */
	readonly key?: string | undefined
}

const styles = themed((t) => ({
	root: { gap: t.space.sm },
	thinking: { ...t.type.body, color: t.color.muted, fontStyle: "italic" },
	meta: { ...t.type.meta, color: t.color.muted },
	footer: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: t.space.sm, minHeight: 24 },
	end: { ...t.type.meta, color: t.color.muted, flexShrink: 1 },
	failed: { color: t.color.danger },
} as const))

export const Stream = <M>(h: Native.H<M>, options: StreamOptions<M>) => {
	const s = styles(themeOf(h))
	const running = options.status === "waiting" || options.status === "streaming"
	const empty = options.text.trim() === ""
	const end = options.status === "stopped"
		? `Stopped${options.stoppedBy === undefined ? "" : ` by ${options.stoppedBy.name}`}`
		: options.status === "failed"
			? `Failed${options.failure === undefined ? "" : `: ${options.failure}`}`
			: null
	const key = options.key ?? "stream"
	return h.view.key(key).style(s.root).prop("accessibilityState", a11yState({ busy: running })).children(
		empty && running
			? h.text.key("thinking").style(s.thinking).children(options.waitingLabel ?? t(h, "stream.thinking"))
			: [
				options.reasoning !== undefined && h.text.key("reasoning").style(s.meta).children(options.reasoning.seconds === undefined ? "Thought" : thoughtFor(options.reasoning.seconds)),
				!empty && Prose(h, { key: `body:${key}`, props: { text: options.text, size: "reading", streaming: options.status === "streaming" } }),
			],
		(end !== null || (running && options.onStop !== undefined) || (!running && options.status !== "succeeded" && options.onRetry !== undefined)) &&
			h.view.key("footer").style(s.footer).children(
				end !== null && h.text.style({ ...s.end, ...(options.status === "failed" ? s.failed : {}) }).prop("accessibilityLiveRegion", "polite").prop("role", options.status === "failed" ? "alert" : undefined).children(end),
				running && options.onStop !== undefined && Button(h, { label: t(h, "stream.stop"), size: "sm", onPress: options.onStop }),
				!running && options.status !== "succeeded" && options.onRetry !== undefined && Button(h, { label: t(h, "stream.retry"), size: "sm", onPress: options.onRetry }),
			),
	)
}
