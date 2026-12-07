import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Prose } from "../../../Prose.ts"
import { type ConversationMessage, ConversationViewWithBodies } from "../../../Conversation.ts"
import { sx } from "../../../Sx.ts"
import { choice, color, corner, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { timeZone } from "../../shared/clock.ts"
import { channelLabels, type Post } from "../domain/Helpdesk.ts"
import { iconStroke } from "../../../IconStroke.ts"
import { localeOf } from "../../../Locale.ts"

// A ticket's conversation, oldest first. The customer's messages and the team's public replies read
// as one email thread; internal notes sit on an amber card with a lock, so nobody mistakes what the
// customer saw. Each message says how it travelled: by email, chat or the web form, or that it came
// from a merged ticket. A reply still sending shows faded until the service has it.

const styles = stylex.create({
	note: {
		display: "grid", gap: space.xs, paddingBlock: space.sm, paddingInline: space.md, borderRadius: `calc(${corner.card} - 4px)`,
		borderWidth: stroke.hairline, borderStyle: "solid",
		borderColor: `color-mix(in srgb, ${choice.yellow} 38%, transparent)`,
		backgroundColor: `color-mix(in srgb, ${choice.yellow} 10%, ${color.panel})`,
	},
	noteLabel: { display: "inline-flex", alignItems: "center", gap: space.xs, color: choice.yellow, fontSize: font.xs, fontWeight: weight.semibold },
	reply: { borderInlineStartWidth: 2, borderInlineStartStyle: "solid", borderInlineStartColor: `color-mix(in srgb, ${color.info} 55%, transparent)`, paddingInlineStart: space.md },
	sending: { opacity: 0.55 },
})

const lock = "M5 7V5a3 3 0 0 1 6 0v2M4 7h8v6H4z"

/** How a post travelled, after its time. */
const metaOf = (post: Post, requester: string) => {
	const merged = post.mergedFrom === null ? "" : ` · from #${post.mergedFrom}`
	if (post.kind === "note") return `Internal note${merged}`
	if (post.kind === "reply") return `Replied by email to ${requester}${merged}`
	return `${post.via === null ? "Email" : channelLabels[post.via]}${merged}`
}

export const asMessage = (post: Post, requester: string): ConversationMessage => ({
	id: post.id,
	actor: post.actor,
	body: post.body,
	at: post.at,
	meta: metaOf(post, requester),
	...(post.attachments.length === 0 ? {} : { attachments: post.attachments }),
	actions: [{ id: "copy", label: "Copy", consequential: false }],
})

export interface ConversationOptions {
	readonly ticket: string
	readonly posts: ReadonlyArray<Post>
	/** the requester's first name, for "Replied by email to Rosa" */
	readonly requester: string
	/** a reply or note on its way, shown faded at the end */
	readonly sending: Post | null
}

export const Conversation = <M>(h: Html.H<M>, options: ConversationOptions) => {
	const posts = options.sending === null ? options.posts : [...options.posts, options.sending]
	const byId = new Map(posts.map((p) => [p.id, p]))
	return ConversationViewWithBodies(h, {
		key: `conversation:${options.ticket}`,
		props: { label: "Conversation", agentId: `helpdesk-conversation:${options.ticket}`, messages: posts.map((p) => asMessage(p, options.requester)), locale: localeOf(h, undefined) ?? "en-US", timeZone },
		renderBody: (message) => {
			const post = byId.get(message.id)
			if (post === undefined) return undefined
			const faded = post === options.sending
			if (post.kind === "note") {
				return h.div.attrs({ "data-note": "", ...sx(styles.note, faded && styles.sending) }).children(
					h.span.attrs(sx(styles.noteLabel)).children(
						h.svg.attrs({ width: "12", height: "12", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" })
							.children(h.path.attrs({ d: lock, stroke: "currentColor", "stroke-width": "1.6", "stroke-linejoin": "round", ...sx(iconStroke.w160) })),
						"Only your team sees this",
					),
					Prose(h, post.body),
				)
			}
			return h.div.attrs({ "data-post": post.kind, ...sx(post.kind === "reply" && styles.reply, faded && styles.sending) }).children(Prose(h, post.body))
		},
	})
}
