import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Comments } from "../../../../src/Comments.ts"
import { sx } from "../../../../src/Sx.ts"
import { ada, ben, members, mira, now, scout } from "../_shared/team.ts"

// Settled discussions stay where they happened, folded to one line: how many comments, who took
// part, and what was decided. Open one to read it again or reopen it.

const styles = stylex.create({ frame: { inlineSize: "min(100%, 36rem)" } })

export const ResolvedThreads = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		Comments(h, {
			props: {
				label: "Comments on DATA-81",
				agentId: "comments-resolved",
				me: ada,
				mentionables: members,
				now,
				threads: [
					{
						id: "scope",
						resolved: true,
						summary: "Only the invoices table moves this sprint; payments follow in January.",
						comments: [
							{ id: "s1", actor: ben, body: "Do we move invoices and payments together?", at: "2026-11-28T10:00:00Z" },
							{ id: "s2", actor: mira, body: "Payments has the audit freeze until January.", at: "2026-11-28T10:40:00Z" },
							{ id: "s3", actor: ada, body: "Invoices first, then.", at: "2026-11-28T11:05:00Z", mine: true },
							{ id: "s4", actor: scout, body: "Split the plan into two issues and linked them.", at: "2026-11-28T11:06:00Z" },
						],
					},
					{
						id: "backfill",
						comments: [
							{ id: "b1", actor: mira, body: "The backfill needs a quiet hour. Saturday morning works for finance.", at: "2026-12-01T09:00:00Z" },
							{ id: "b2", actor: ada, body: "Saturday it is. I'll post the window in the channel.", at: "2026-12-01T09:30:00Z", mine: true },
						],
					},
				],
			},
		}),
	)

export const example = {
	title: "Resolved threads",
	description: 'A resolved thread folds in place to one line with its people and `summary`. `resolved: "hide"` moves them behind a toggle at the end instead.',
	order: 4,
}
