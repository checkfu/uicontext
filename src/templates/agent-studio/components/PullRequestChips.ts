import { Command, Component, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema, Stream } from "effect"
import { sx } from "../../../Sx.ts"
import { color, corner, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { PullRequestLink, pullRequestLinksIn } from "../domain/Workspace.ts"
import { chipLabel, checksWords, PULL_REQUEST_POLL, PullRequestStatuses, stateWords } from "../queries/PullRequestStatuses.ts"
import { WorkspacesLive } from "../services/Workspaces.ts"

// Under a message that links to a pull request, one chip per pull request says where it stands now:
// open, draft, merged or closed, and whether its checks pass. It asks again every 30 seconds, so it
// follows the pull request while the chat stays open; a hidden tab doesn't ask. A link the runner
// can't read shows nothing.

const Message = UiSchema.TaggedEnum({
	Ask: {},
	Answered: { links: Schema.NullOr(Schema.Array(PullRequestLink)) },
})

const ask = (urls: ReadonlyArray<string>) => PullRequestStatuses.make({ urls }).pipe(Command.map((links) => Message.Answered({ links })))

const styles = stylex.create({
	list: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: space.xs, margin: 0, marginBlockStart: space.sm, padding: 0, listStyle: "none" },
	chip: {
		display: "inline-flex", alignItems: "center", flexWrap: "wrap", columnGap: space.sm, rowGap: space.xxs, maxInlineSize: "100%",
		paddingInline: space.md, paddingBlock: space.xs, borderRadius: corner.control,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: { default: color.line, ":hover": { default: color.line, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		backgroundColor: color.panel, color: color.fg, fontSize: font.sm, textDecoration: "none", overflowWrap: "anywhere",
		transitionProperty: "border-color", transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	state: { fontWeight: weight.semibold },
	open: { color: color.success },
	draft: { color: color.muted },
	merged: { color: color.info },
	closed: { color: color.danger },
	meta: { color: color.muted, fontSize: font.xs },
	passed: { color: color.success, fontSize: font.xs },
	failed: { color: color.danger, fontSize: font.xs },
	pending: { color: color.muted, fontSize: font.xs },
})

/** A text's pull request links, each with where its pull request stands. */
export const PullRequestChipsNoDeps = Html.component({
	name: "PullRequestChips",
	props: Schema.Struct({ text: Schema.String }),
	model: Schema.Struct({ links: Schema.Array(PullRequestLink) }),
	message: Message,
	restore: false,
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
	},
	view: (h, { links }) => links.length === 0
		? h.span.attrs({ hidden: "" })
		: h.ul.attrs({ "aria-label": "Pull requests linked here", ...sx(styles.list) }).children(links.map((l) => h.li.key(l.url).children(
			h.a.attrs({
				href: l.url, target: "_blank", rel: "noopener",
				"aria-label": chipLabel(l),
				...sx(styles.chip),
			}).children(
				h.span.attrs(sx(styles.state, styles[l.state])).children(stateWords[l.state]),
				h.span.children(`#${l.number} ${l.title}`),
				h.span.attrs(sx(styles.meta)).children(`${l.repo}, into ${l.base}`),
				checksWords[l.checks] !== "" && h.span.attrs(sx(l.checks === "passed" ? styles.passed : l.checks === "failed" ? styles.failed : styles.pending)).children(checksWords[l.checks]),
			),
		))),
})

export const PullRequestChips = PullRequestChipsNoDeps.pipe(Component.provide(PullRequestStatuses.layer.pipe(Layer.provide(WorkspacesLive))))
