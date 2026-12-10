import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { Diff } from "../../../../Diff.ts"
import { Prose } from "../../../../Prose.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, tracking, weight } from "../../../../tokens.stylex.ts"
import { localeSource } from "../../../../Locale.ts"
import { formatCount } from "../../../../domain/Format.ts"
import type { SharedWorkspace } from "../../domain/Share.ts"
import { GetShared } from "../../queries/GetShared.ts"
import { WorkspacesLive } from "../../services/Workspaces.ts"

// `/s/:token`: a workspace shared by link, read-only and with no sign-in: what was asked and
// answered in each chat, then the change file by file. Tool calls and terminal output stay private.

const SharedPageMessage = UiSchema.TaggedEnum({ ClickedRetry: {} })

const Reload = Command.make("agent-studio/ReloadShared", { args: { token: Schema.String } }, ({ token }) => Effect.as(GetShared.invalidate({ token }), Component.noop))

const styles = stylex.create({
	page: { position: "relative", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", backgroundColor: color.app },
	body: { display: "flex", flexDirection: "column", gap: space.xxl, inlineSize: "100%", maxInlineSize: 820, marginInline: "auto", padding: { default: space.xxl, "@container (max-width: 639px)": space.lg } },
	head: { display: "flex", flexDirection: "column", gap: space.xs },
	badge: { alignSelf: "flex-start", paddingInline: space.sm, borderRadius: corner.pill, backgroundColor: color.raised, fontSize: font.xs, color: color.muted },
	title: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: tracking.title, overflowWrap: "anywhere" },
	meta: { margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	section: { display: "flex", flexDirection: "column", gap: space.lg },
	heading: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	turn: { display: "flex", flexDirection: "column", gap: space.md },
	prompt: { alignSelf: "flex-end", maxInlineSize: "85%", margin: 0, paddingBlock: space.sm, paddingInline: space.md, borderRadius: corner.card, backgroundColor: color.raised, fontSize: font.sm, whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	answer: { minWidth: 0 },
	quiet: { margin: 0, fontSize: font.sm, color: color.faint },
	files: { display: "flex", flexDirection: "column", gap: space.md },
	rule: { paddingBlockStart: space.xl, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
})

export const SharedPageNoDeps = Html.component({
	name: "SharedPage",
	props: Schema.Struct({ token: Schema.String }),
	model: Schema.Struct({}),
	message: SharedPageMessage,
	reads: { locale: localeSource },
	queries: { shared: { query: GetShared, args: ({ props }) => ({ token: props.token }) } },
}).make({
	init: () => ({}),
	update: { ClickedRetry: ($) => $.run(Reload.make({ token: $.props.token })) },
	view: (h) => {
		const ready = (s: SharedWorkspace) => h.article.attrs(sx(styles.body)).children(
			h.header.attrs(sx(styles.head)).children(
				h.span.attrs(sx(styles.badge)).children("Shared read-only"),
				h.h1.attrs(sx(styles.title)).children(s.title),
				h.p.attrs(sx(styles.meta)).children(`${s.repo} · ${s.branch} · shared by ${s.by}`),
			),
			s.chats.map((chat) => h.section.key(chat.id).attrs({ "aria-label": chat.title, ...sx(styles.section) }).children(
				s.chats.length > 1 && h.h2.attrs(sx(styles.heading)).children(chat.title),
				chat.turns.map((t) => h.div.key(t.id).attrs(sx(styles.turn)).children(
					h.p.attrs({ "aria-label": `Asked: ${t.prompt.split("\n")[0]}`, ...sx(styles.prompt) }).children(t.prompt),
					t.answers.length === 0
						? h.p.attrs(sx(styles.quiet)).children("No answer yet.")
						: t.answers.map((a, i) => h.div.key(`${i}`).attrs(sx(styles.answer)).children(Prose(h, a))),
				)),
			)),
			h.section.attrs({ "aria-labelledby": "shared-changes", ...sx(styles.section, styles.rule) }).children(
				h.h2.attrs({ id: "shared-changes", ...sx(styles.heading) }).children(s.files.length === 0 ? "No changes" : `Changes · ${formatCount(s.files.length, "file")}`),
				h.div.attrs(sx(styles.files)).children(s.files.map((f) => Diff(h, {
					key: f.path,
					props: { id: f.path, title: f.path, before: f.before, after: f.after, kind: "code", collapsible: true, agentId: `agent-studio-shared-diff:${f.path}` },
				}))),
			),
		)
		return h.div.attrs(sx(styles.page)).children(QueryView(h, h.queries.shared, {
			label: "Loading the shared workspace",
			loading: () => h.div.attrs(sx(styles.body)).children(SkeletonList(h, { label: "Loading the shared workspace", shape: "block" })),
			copy: { WorkspaceNotFound: { sentence: "This link doesn’t work anymore.", nextStep: "Its owner may have turned it off. Ask them for a new one." } },
			retry: SharedPageMessage.ClickedRetry(),
			ready,
		}))
	},
})

/** The shared page, reading through `Workspaces`. */
export const SharedPage = SharedPageNoDeps.pipe(Component.provide(GetShared.layer.pipe(Layer.provide(WorkspacesLive))))
