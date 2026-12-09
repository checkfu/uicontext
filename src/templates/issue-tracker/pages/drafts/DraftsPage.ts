import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space, stroke } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { Button } from "../../../../Button.ts"
import { AiMenu } from "../../components/AiMenu.ts"
import { draftRoute, draftStanding } from "../../ai-menu.ts"
import { AssistDraft } from "../../domain/Assist.ts"
import { LoadDrafts } from "../../queries/Assist.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { AssistLive } from "../../services/Assist.ts"

// `/ai-drafts`: what the AI drafted for you from a page's AI menu and you haven't settled. Each opens
// here as the same draft the menu shows: edit it, pick where it goes and confirm, or discard it. The
// list is read on arrival, so a draft settled here stays in view, with what happened, until closed.

export const DraftsPageMessage = UiSchema.TaggedEnum({
	Loaded: { drafts: Schema.Array(AssistDraft) },
	Failed: {},
	ClickedRetry: {},
	ClosedDraft: { id: Schema.String },
})

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 880, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg }, boxSizing: "border-box", display: "grid", gap: space.lg },
	lede: { margin: 0, fontSize: font.sm, color: color.muted, maxWidth: "60ch" },
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
	row: { display: "grid", gap: space.xs, paddingBlock: space.lg, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	about: { margin: 0, fontSize: font.sm, color: color.muted, minWidth: 0, overflowWrap: "anywhere" },
	link: { color: color.fg, textUnderlineOffset: 3 },
	meta: { color: color.muted },
	problem: { display: "flex", alignItems: "center", gap: space.md, margin: 0, fontSize: font.sm, color: color.danger },
})

const load = LoadDrafts.make({}).pipe(Command.match({ onSuccess: (drafts) => DraftsPageMessage.Loaded({ drafts }), onFailure: () => DraftsPageMessage.Failed() }))

export const DraftsPageNoDeps = Html.component({
	name: "TrackerDraftsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ drafts: Schema.NullOr(Schema.Array(AssistDraft)), failed: Schema.Boolean, closed: Schema.Array(Schema.String) }),
	message: DraftsPageMessage,
}).make({
	init: ($) => $.set({ drafts: null, failed: false, closed: [] }).run(load),
	update: {
		Loaded: ($, { drafts }) => $.evolve({ drafts, failed: false }),
		Failed: ($) => $.evolve({ failed: true }),
		ClickedRetry: ($) => $.evolve({ failed: false }).run(load),
		ClosedDraft: ($, { id }) => $.evolve({ closed: (c) => [...c, id] }),
	},
	view: (h, model) => {
		const drafts = (model.drafts ?? []).filter((d) => !model.closed.includes(d.id))
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "AI drafts" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.p.attrs(sx(styles.lede)).children("What the AI wrote for you and you haven't settled. Edit a draft, pick where it goes and confirm, or discard it. Only you see these."),
				model.failed
					? h.p.attrs({ role: "alert", ...sx(styles.problem) }).children(
						"Couldn’t load your drafts.",
						Button(h, { size: "sm", emphasis: "outline" }).attr("type", "button").on("click", DraftsPageMessage.ClickedRetry()).children("Try again"),
					)
					: model.drafts === null
					? SkeletonList(h, { label: "Loading your drafts", shape: "rows", count: 3 })
					: drafts.length === 0
					? EmptyState(h, { headingLevel: 2, title: "No drafts waiting", hint: "Ask the AI from an issue, a project or any page’s AI menu. A draft you leave unsettled waits here.", actions: [h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.MyIssues()) }).children("Go to my issues")] })
					: h.ul.attrs({ "aria-label": "AI drafts", ...sx(styles.list) }).children(...drafts.map((d) =>
						h.li.key(d.id).attrs(sx(styles.row)).children(
							h.p.attrs(sx(styles.about)).children(
								"About ",
								h.a.attrs({ href: IssueTrackerRoute.print(draftRoute(d)), ...sx(styles.link) }).children(d.label),
								h.span.attrs(sx(styles.meta)).children(` · ${draftStanding(d, h.props.now)}`),
							),
							AiMenu(h, {
								key: `draft:${d.id}`,
								props: { entity: d.entity, ref: d.ref, label: d.label, resume: d.id },
								onEmit: { Closed: ({ draft }) => DraftsPageMessage.ClosedDraft({ id: draft ?? d.id }) },
							}),
						))),
			)),
		)
	},
})

export const DraftsPage = DraftsPageNoDeps.pipe(Component.provide(LoadDrafts.layer.pipe(Layer.provide(AssistLive))))
