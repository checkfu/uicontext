import { Schema } from "effect"
import { formatCount } from "../../../domain/Format.ts"
import type { Turn, TurnItem } from "./Workspace.ts"

// "Catch me up": coming back to a long chat, the person asks an agent for a short account of what
// happened in it. It covers the finished turns after the first `since` (all of them, or what's new),
// the newest CATCH_UP_TURNS at most, and goes out of date when another turn finishes.

export const CatchUp = /* @__PURE__ */ Schema.Struct({
	/** Markdown, one point per turn */
	summary: Schema.String,
	/** the newest turn it covers */
	through: Schema.String,
	/** finished turns it starts after */
	since: Schema.Number,
	covered: Schema.Number,
	/** older turns left out, past CATCH_UP_TURNS */
	skipped: Schema.Number,
})
export type CatchUp = typeof CatchUp.Type

export const CATCH_UP_TURNS = 12

export const finishedTurns = (turns: ReadonlyArray<Turn>): ReadonlyArray<Turn> => turns.filter((t) => t.state !== "running")

/** A chat worth catching up on has two finished turns, or one the person hasn't seen. */
export const mayCatchUp = (turns: ReadonlyArray<Turn>, unseen = 0): boolean => finishedTurns(turns).length >= (unseen > 0 ? 1 : 2)

/** Turns that finished after the summary was written: it's out of date once there's one. */
export const newSince = (turns: ReadonlyArray<Turn>, through: string): number => {
	const done = finishedTurns(turns)
	const at = done.findIndex((t) => t.id === through)
	return at === -1 ? done.length : done.length - 1 - at
}

const firstLine = (text: string, limit: number) => {
	const line = text.replaceAll(/```[\s\S]*?```/gu, " ").replaceAll(/^>.*$/gmu, " ").replaceAll(/^#+\s/gmu, "").replaceAll(/[*_`]/gu, "").replaceAll(/\s+/gu, " ").trim()
	const sentence = /^.+?[.!?](?=\s|$)/u.exec(line)?.[0] ?? line
	return sentence.length > limit ? `${sentence.slice(0, limit - 1).trimEnd()}…` : sentence
}

const answerOf = (items: ReadonlyArray<TurnItem>) => {
	const texts = items.flatMap((item) => (item._tag === "Text" && item.body.trim() !== "" ? [item.body] : []))
	return texts.at(-1)
}

const asked = (turn: Turn) => {
	if (turn.relay !== undefined) {
		const from = turn.relay.source === "ci" ? `Checks on #${turn.relay.pullRequest}` : `${turn.relay.author ?? "A comment"} on #${turn.relay.pullRequest}`
		return `${from}: ${firstLine(turn.prompt, 80)}`
	}
	if (turn.comments !== undefined) return `Your review, ${formatCount(turn.comments, "comment")}`
	return firstLine(turn.prompt, 90) || "A message with files"
}

const outcome = (turn: Turn) => {
	const answer = answerOf(turn.items)
	const said = answer === undefined ? "" : firstLine(answer, 160)
	if (turn.state === "failed") return said === "" ? "It failed." : `It failed: ${said}`
	if (turn.state === "stopped") return said === "" ? "You stopped it." : `${said} (stopped)`
	if (turn.plan !== undefined && turn.plan.state === "proposed") return "It proposed a plan and is waiting for you."
	return said === "" ? "It finished without a reply." : said
}

/**
 * What the sample agent writes: one point per finished turn after the first `since`, newest last, the
 * person's ask in bold and what came of it. Null when there's nothing to cover.
 */
export const writeCatchUp = (turns: ReadonlyArray<Turn>, since: number): CatchUp | null => {
	const done = finishedTurns(turns).slice(Math.max(0, since))
	const kept = done.slice(-CATCH_UP_TURNS)
	const last = kept.at(-1)
	if (last === undefined) return null
	const summary = kept.map((turn) => `- **${asked(turn).replaceAll("*", "")}** ${outcome(turn)}`).join("\n")
	return { summary, through: last.id, since, covered: kept.length, skipped: done.length - kept.length }
}

/** "Covers 4 turns (2 older left out)." */
export const catchUpScope = (c: CatchUp): string =>
	`Covers ${formatCount(c.covered, "turn")}${c.skipped > 0 ? ` (${c.skipped} older left out)` : ""}.`
