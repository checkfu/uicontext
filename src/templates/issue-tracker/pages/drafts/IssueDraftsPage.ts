import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame, FrameIcon, PageBar } from "../../../../AppFrame.ts"
import { Button } from "../../../../Button.ts"
import { ConfirmDialog } from "../../../../Dialog.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { ago } from "../../components/ago.ts"
import { statusGlyph } from "../../domain/Issue.ts"
import { DraftList, draftHeading, draftPreview } from "../../../../DraftList.ts"
import { emptyWorkspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssueDrafts } from "../../queries/IssueDrafts.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { DiscardIssueDrafts } from "../../writes.ts"

// `/drafts`: the new issues closed before they were created, newest first, as cards. A card reopens its
// draft in the new-issue dialog; its trash throws it away; the bar's trash throws them all away.

export const IssueDraftsPageMessage = UiSchema.TaggedEnum({
	ClickedDraft: { id: Schema.String },
	ClickedDiscard: { id: Schema.String },
	ClickedDiscardAll: {},
	ConfirmedDiscardAll: {},
	CanceledDiscardAll: {},
	Discarded: {},
	ClickedRetry: {},
})

export const IssueDraftsPageEvents = UiSchema.TaggedEnum({
	/** open this draft in the new-issue dialog */
	RequestedOpenDraft: { id: Schema.String },
})

const styles = stylex.create({
	body: { width: "100%", maxWidth: 1120, paddingBlock: space.xl, paddingInline: { default: space.xxl, "@container (max-width: 639px)": space.lg }, boxSizing: "border-box", display: "grid", alignContent: "start", gap: space.md },
})

export const IssueDraftsPageNoDeps = Html.component({
	name: "TrackerIssueDraftsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ confirming: Schema.Boolean }),
	message: IssueDraftsPageMessage,
	events: IssueDraftsPageEvents,
	queries: {
		drafts: { query: ListIssueDrafts, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ confirming: false }),
	update: {
		ClickedDraft: ($, { id }) => $.emit(IssueDraftsPageEvents.RequestedOpenDraft({ id })),
		ClickedDiscard: ($, { id }) => $.run(DiscardIssueDrafts.make({ ids: [id] }).pipe(Command.map(() => IssueDraftsPageMessage.Discarded()))),
		ClickedDiscardAll: ($) => $.evolve({ confirming: true }),
		CanceledDiscardAll: ($) => $.evolve({ confirming: false }),
		ConfirmedDiscardAll: ($) => $.evolve({ confirming: false }).run(DiscardIssueDrafts.make({ ids: null }).pipe(Command.map(() => IssueDraftsPageMessage.Discarded()))),
		Discarded: ($) => $.model,
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h, model) => {
		const drafts = AsyncResult.getOrElse(h.queries.drafts, () => [])
		const { states } = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const cards = drafts.map((d) => ({ id: d.id, heading: draftHeading(d), preview: draftPreview(d), meta: ago(d.at, h.props.now), glyph: statusGlyph(states, d.values["status"]) }))
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, {
				sidebarId: SIDEBAR,
				trail: [{ label: "Drafts" }],
				actions: drafts.length > 0 && Button(h, { size: "sm", emphasis: "ghost", iconOnly: true })
					.attrs({ type: "button", "aria-label": "Discard all drafts", title: "Discard all drafts" })
					.on("click", IssueDraftsPageMessage.ClickedDiscardAll())
					.children(FrameIcon(h, "trash", 15)),
			}),
			h.div.attrs(sx(frame.scroll, drafts.length === 0 && frame.middle)).children(QueryView(h, h.queries.drafts, {
				label: "Loading your drafts",
				loading: () => h.div.attrs(sx(styles.body)).children(SkeletonList(h, { label: "Loading your drafts", shape: "rows", count: 3 })),
				isEmpty: () => drafts.length === 0,
				empty: () => EmptyState(h, { headingLevel: 2, icon: FrameIcon(h, "pencil", 28), title: "Nothing to pick up", hint: "Close a new issue before you create it and it waits here, words and fields intact." }),
				copy: { Unreachable: "Couldn’t load your drafts." },
				retry: IssueDraftsPageMessage.ClickedRetry(),
				ready: () => h.div.attrs(sx(styles.body)).children(DraftList(h, {
					label: "Issue drafts",
					drafts: cards,
					onOpen: (id) => IssueDraftsPageMessage.ClickedDraft({ id }),
					onDiscard: (id) => IssueDraftsPageMessage.ClickedDiscard({ id }),
				})),
			})),
			ConfirmDialog(h, {
				open: model.confirming,
				title: `Discard ${formatCount(drafts.length, "draft")}?`,
				description: "They can't be brought back.",
				confirmLabel: "Discard all",
				onCancel: IssueDraftsPageMessage.CanceledDiscardAll(),
				onConfirm: IssueDraftsPageMessage.ConfirmedDiscardAll(),
			}),
		)
	},
})

export const IssueDraftsPage = IssueDraftsPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListIssueDrafts.layer, GetWorkspace.layer, DiscardIssueDrafts.layer).pipe(Layer.provide(IssuesLive))))
