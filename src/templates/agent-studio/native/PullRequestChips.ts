import * as Native from "@effect/ui-native/Native"
import { Open } from "@effect/ui-native/kit/Linking"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Schema, Stream } from "effect"
import { pressFeedback, themed, themeOf, themeSource } from "../../../native/Theme.ts"
import { PullRequestLink, pullRequestLinksIn } from "../domain/Workspace.ts"
import { chipLabel, checksWords, PULL_REQUEST_POLL, PullRequestStatuses, stateWords } from "../queries/PullRequestStatuses.ts"

// The browser's pull request chips on a phone: under a message that links to a pull request, where
// it stands now and whether its checks pass, asked again every 30 seconds. A tap opens it.

const Message = UiSchema.TaggedEnum({
	Ask: {},
	Answered: { links: Schema.NullOr(Schema.Array(PullRequestLink)) },
	Pressed: { url: Schema.String },
})

const ask = (urls: ReadonlyArray<string>) => PullRequestStatuses.make({ urls }).pipe(Command.map((links) => Message.Answered({ links })))

const styles = themed((t) => ({
	list: { gap: t.space.xs, marginTop: t.space.sm, alignItems: "flex-start" },
	chip: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: t.space.sm, rowGap: t.space.xxs, maxWidth: "100%", paddingHorizontal: t.space.md, paddingVertical: t.space.xs,
		borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	pressed: { backgroundColor: t.color.selected },
	state: { ...t.type.meta, fontWeight: t.weight.semibold },
	open: { color: t.color.success },
	draft: { color: t.color.muted },
	merged: { color: t.color.info },
	closed: { color: t.color.danger },
	title: { ...t.type.meta, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	passed: { ...t.type.meta, color: t.color.success },
	failed: { ...t.type.meta, color: t.color.danger },
	pending: { ...t.type.meta, color: t.color.muted },
} as const))

export const PullRequestChips = Native.component({
	name: "PullRequestChips",
	props: Schema.Struct({ text: Schema.String }),
	model: Schema.Struct({ links: Schema.Array(PullRequestLink) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: ($) => {
		const urls = pullRequestLinksIn($.props.text)
		return urls.length === 0 ? { links: [] } : $.set({ links: [] }).run(ask(urls))
	},
	subscriptions: ($) => pullRequestLinksIn($.props.text).length === 0 ? [] : [
		Subscription.make("pull-request-chips-poll", PULL_REQUEST_POLL, () => Stream.tick(PULL_REQUEST_POLL).pipe(Stream.map(() => Message.Ask()))),
	],
	update: {
		Ask: ($) => {
			const urls = pullRequestLinksIn($.props.text)
			return urls.length === 0 ? $.model : $.run(ask(urls))
		},
		// a miss keeps what was shown: the host may only be slow
		Answered: ($, { links }) => (links === null ? $.model : $.evolve({ links })),
		Pressed: ($, { url }) => $.run(Open.make({ url }).pipe(Command.asNoop)),
	},
	view: (h, { links }) => {
		const s = styles(themeOf(h))
		return h.view.style(links.length === 0 ? { display: "none" } : s.list).children(links.map((l) =>
			Pressable(h, { onPress: Message.Pressed({ url: l.url }), props: { ...pressFeedback(s.pressed) } })
				.key(l.url).style(s.chip).prop("role", "link").prop("accessibilityLabel", chipLabel(l)).prop("accessibilityHint", "Opens the pull request")
				.children(
					h.text.style({ ...s.state, ...s[l.state] }).children(stateWords[l.state]),
					h.text.style(s.title).children(`#${l.number} ${l.title}`),
					h.text.style(s.meta).children(`into ${l.base}`),
					checksWords[l.checks] !== "" && h.text.style(s[l.checks === "none" ? "pending" : l.checks]).children(checksWords[l.checks]),
				)))
	},
})
