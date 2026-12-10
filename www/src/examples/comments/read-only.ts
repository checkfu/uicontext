import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Comments } from "../../../../src/Comments.ts"
import { sx } from "../../../../src/Sx.ts"
import { ben, mira, now } from "../_shared/team.ts"
import { space } from "../../../../src/tokens.stylex.ts"

// A guest with view access: the discussion and its reactions show, with nothing to press, and a
// line says why. Below it, an object nobody has discussed yet.

const styles = stylex.create({ frame: { display: "grid", gap: space.xxl, inlineSize: "min(100%, 36rem)" } })

const guest = { id: "guest", name: "Jordan Ellis", kind: "person" as const }

const handlers = {
	RequestedPost: () => undefined,
	RequestedEdit: () => undefined,
	RequestedDelete: () => undefined,
	RequestedResolve: () => undefined,
	RequestedReaction: () => undefined,
	RequestedStop: () => undefined,
	RequestedAction: () => undefined,
}

export const GuestComments = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		Comments(h, {
			key: "guest",
			props: {
				label: "Comments on the Q1 launch brief",
				agentId: "comments-read-only",
				threads: [
					{
						id: "r1",
						comments: [
							{
								id: "r1a",
								actor: mira,
								body: "Launch date moves to **February 3** so support can staff up.",
								at: "2026-11-30T14:00:00Z",
								reactions: [{ emoji: "👍", count: 4, mine: false, names: ["Ben Okafor", "Ada Lovelace", "Theo Robinson", "Maya Chen"] }],
							},
							{ id: "r1b", actor: ben, body: "Updated the timeline to match.", at: "2026-11-30T15:10:00Z" },
						],
					},
				],
				me: guest,
				can: [],
				cannotComment: "You're a guest with view access. Ask Mira Patel to let you comment.",
				now,
			},
			onEmit: handlers,
		}),
		Comments(h, {
			key: "empty",
			props: { label: "Comments on PAY-430", agentId: "comments-empty", threads: [], me: guest, now },
			onEmit: handlers,
		}),
	)

export const example = {
	title: "Read-only and empty",
	description: "With an empty `can`, reactions are shown but can't be pressed and `cannotComment` says why. With no threads, the box invites the first comment.",
	order: 3,
}
