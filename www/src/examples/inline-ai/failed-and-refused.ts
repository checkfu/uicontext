import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { InlineAi } from "../../../../src/InlineAi.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	column: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.lg, inlineSize: "min(100%, 38rem)" },
})

const silent = {
	RequestedGenerate: () => undefined,
	RequestedRetry: () => undefined,
	RequestedKeep: () => undefined,
	RequestedDiscard: () => undefined,
	RequestedStop: () => undefined,
}

export const InlineAiProblems = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.column)).children(
		InlineAi(h, {
			key: "failed",
			props: {
				id: "release-notes",
				agentId: "inline-ai-failed",
				status: "failed",
				result: "",
				prompt: "Write release notes from the merged pull requests",
				notice: "The model took too long to answer. Try again, or ask for something shorter.",
				usage: "Uses 1 credit",
			},
			onEmit: silent,
		}),
		InlineAi(h, {
			key: "refused",
			props: {
				id: "contract-summary",
				agentId: "inline-ai-refused",
				status: "refused",
				result: "",
				notice: "AI is off for this workspace. An admin can turn it on in Settings.",
			},
			onEmit: silent,
		}),
	)

export const example = {
	title: "Failed and refused",
	description: "A run that failed says what happened, with Try again. One the workspace doesn't allow says why, and offers no run.",
	order: 3,
}
