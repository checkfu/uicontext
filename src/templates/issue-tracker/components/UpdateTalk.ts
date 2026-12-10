import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Comments } from "../../../Comments.ts"
import type { Outcome } from "../../../domain/Outcome.ts"
import { only } from "../../../Emit.ts"
import { Reactions } from "../../../Reactions.ts"
import { sx } from "../../../Sx.ts"
import { color, font, space } from "../../../tokens.stylex.ts"
import { members, meActor } from "../domain/Issue.ts"
import { type ProjectUpdate, updateChanges } from "../domain/Workspace.ts"

// Under a project update: what changed since the one before it, the reactions, and the replies (one
// running thread, as an issue's comments are). The page keeps the requests; this draws them.

const styles = stylex.create({
	changes: { display: "flex", flexWrap: "wrap", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	change: { color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums", "::after": { content: '"·"', marginInlineStart: space.xs, color: color.faint } },
	last: { "::after": { content: "none" } },
})

const mentionable = members.filter((m) => m.id !== meActor.id)

export interface UpdateTalkOptions<M> {
	readonly update: ProjectUpdate
	/** the update before it, for what changed */
	readonly previous: ProjectUpdate | undefined
	readonly now: string
	readonly locale: string
	/** the emoji grid is open on this update */
	readonly picking: boolean
	readonly outcomes: ReadonlyArray<Outcome>
	readonly onPicker: (open: boolean) => M
	/** a reaction to the update (`comment` null) or to a reply */
	readonly onReact: (comment: string | null, emoji: string, on: boolean) => M
	readonly onReply: (request: string, body: string) => M
	readonly onEdit: (request: string, comment: string, body: string) => M
	readonly onDelete: (request: string, comment: string) => M
}

export const UpdateTalk = <M>(h: Html.H<M>, o: UpdateTalkOptions<M>) => {
	const changes = updateChanges(o.previous?.snapshot, o.update.snapshot, o.locale)
	const comments = o.update.comments ?? []
	return [
		changes.length > 0 && h.ul.key(`changes:${o.update.id}`).attrs({ "aria-label": "Since the last update", ...sx(styles.changes) }).children(
			...changes.map((line, i) => h.li.key(line).attrs(sx(styles.change, i === changes.length - 1 && styles.last)).children(line)),
		),
		Reactions(h, {
			reactions: o.update.reactions ?? [],
			onToggle: (emoji, on) => o.onReact(null, emoji, on),
			picker: { id: `react-${o.update.id}`, open: o.picking, onOpenChange: o.onPicker },
		}),
		Comments(h, {
			key: `replies:${o.update.id}`,
			props: {
				label: "Replies to this update", agentId: `replies:${o.update.id}`,
				threads: comments.length === 0 ? [] : [{ id: o.update.id, comments }],
				me: meActor, mentionables: mentionable, can: ["comment", "react"], newThread: comments.length === 0,
				empty: "", outcomes: o.outcomes, now: o.now, locale: o.locale,
			},
			onEmit: only({
				RequestedPost: ({ request, body }) => o.onReply(request, body),
				RequestedReaction: ({ comment, emoji, on }) => o.onReact(comment, emoji, on),
				RequestedEdit: ({ request, comment, body }) => o.onEdit(request, comment, body),
				RequestedDelete: ({ request, comment }) => o.onDelete(request, comment),
			}),
		}),
	]
}
