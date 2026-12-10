import { Command, Component, Router, UiSchema } from "effect/ui"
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
import { color, font, space, weight } from "../../../../tokens.stylex.ts"
import { showToast, ToastProvider } from "../../../../Toast.ts"
import { ProjectEditor } from "../../components/ProjectEditor.ts"
import { ago } from "../../components/ago.ts"
import { statusGlyph } from "../../domain/Issue.ts"
import { DraftList, draftHeading, draftPreview } from "../../../../DraftList.ts"
import { emptyWorkspace } from "../../domain/Workspace.ts"
import { projectDraftCard } from "../../projectForm.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssueDrafts } from "../../queries/IssueDrafts.ts"
import { ListProjectDrafts } from "../../queries/ProjectDrafts.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { DiscardIssueDrafts, DiscardProjectDrafts } from "../../writes.ts"

// `/drafts`: the new issues and projects put aside before they were created, newest first, as cards.
// An issue's card reopens it in the new-issue dialog, a project's in the project form; a card's trash
// throws it away; the bar's trash throws them all away.

export const IssueDraftsPageMessage = UiSchema.TaggedEnum({
	ClickedDraft: { id: Schema.String },
	ClickedDiscard: { id: Schema.String },
	ClickedProjectDraft: { id: Schema.String },
	ClickedDiscardProject: { id: Schema.String },
	ClosedProjectDraft: {},
	KeptProjectDraft: {},
	CreatedProject: { id: Schema.String, name: Schema.String },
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
	section: { display: "grid", gap: space.md },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.muted },
})

export const IssueDraftsPageNoDeps = Html.component({
	name: "TrackerIssueDraftsPage",
	props: Schema.Struct({ now: Schema.String }),
	/** `editing`: the project draft open in the form */
	model: Schema.Struct({ confirming: Schema.Boolean, editing: Schema.NullOr(Schema.String) }),
	message: IssueDraftsPageMessage,
	events: IssueDraftsPageEvents,
	reads: { toast: { provider: ToastProvider, optional: true } },
	queries: {
		drafts: { query: ListIssueDrafts, args: () => ({}) },
		projectDrafts: { query: ListProjectDrafts, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ confirming: false, editing: null }),
	update: {
		ClickedDraft: ($, { id }) => $.emit(IssueDraftsPageEvents.RequestedOpenDraft({ id })),
		ClickedDiscard: ($, { id }) => $.run(DiscardIssueDrafts.make({ ids: [id] }).pipe(Command.map(() => IssueDraftsPageMessage.Discarded()))),
		ClickedDiscardAll: ($) => $.evolve({ confirming: true }),
		CanceledDiscardAll: ($) => $.evolve({ confirming: false }),
		ConfirmedDiscardAll: ($) => $.evolve({ confirming: false })
			.run(DiscardIssueDrafts.make({ ids: null }).pipe(Command.map(() => IssueDraftsPageMessage.Discarded())))
			.run(DiscardProjectDrafts.make({ ids: null }).pipe(Command.map(() => IssueDraftsPageMessage.Discarded()))),
		ClickedProjectDraft: ($, { id }) => $.evolve({ editing: id }),
		ClickedDiscardProject: ($, { id }) => $.run(DiscardProjectDrafts.make({ ids: [id] }).pipe(Command.map(() => IssueDraftsPageMessage.Discarded()))),
		ClosedProjectDraft: ($) => $.evolve({ editing: null }),
		KeptProjectDraft: ($) => $.evolve({ editing: null }),
		CreatedProject: ($, { id, name }) => $.evolve({ editing: null })
			.send(ToastProvider, showToast({ id: `project:${id}`, title: `Created ${name}`, variant: "success" }))
			.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Project({ params: { id } })).pipe(Command.asNoop)),
		Discarded: ($) => $.model,
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h, model) => {
		const drafts = AsyncResult.getOrElse(h.queries.drafts, () => [])
		const projectDrafts = AsyncResult.getOrElse(h.queries.projectDrafts, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const cards = drafts.map((d) => ({ id: d.id, heading: draftHeading(d), preview: draftPreview(d), meta: ago(d.at, h.props.now), glyph: statusGlyph(workspace.states, d.values["status"]) }))
		const projectCards = projectDrafts.map((d) => projectDraftCard(d, workspace.projectStatuses, ago(d.at, h.props.now)))
		const total = drafts.length + projectDrafts.length
		const both = drafts.length > 0 && projectDrafts.length > 0
		const editing = projectDrafts.find((d) => d.id === model.editing)
		// a heading per kind once there are both
		const section = (label: string) => h.section.key(label).attrs(sx(styles.section))
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, {
				sidebarId: SIDEBAR,
				trail: [{ label: "Drafts" }],
				actions: total > 0 && Button(h, { size: "sm", emphasis: "ghost", iconOnly: true })
					.attrs({ type: "button", "aria-label": "Discard all drafts", title: "Discard all drafts" })
					.on("click", IssueDraftsPageMessage.ClickedDiscardAll())
					.children(FrameIcon(h, "trash", 15)),
			}),
			h.div.attrs(sx(frame.scroll, total === 0 && frame.middle)).children(QueryView(h, AsyncResult.all({ drafts: h.queries.drafts, projects: h.queries.projectDrafts }), {
				label: "Loading your drafts",
				loading: () => h.div.attrs(sx(styles.body)).children(SkeletonList(h, { label: "Loading your drafts", shape: "rows", count: 3 })),
				isEmpty: () => total === 0,
				empty: () => EmptyState(h, { headingLevel: 2, art: "drafts", title: "Nothing to pick up", hint: "Close a new issue or project before you create it and it waits here, words and fields intact." }),
				copy: { Unreachable: "Couldn’t load your drafts." },
				retry: IssueDraftsPageMessage.ClickedRetry(),
				ready: () => h.div.attrs(sx(styles.body)).children(
					cards.length > 0 && section("Issues").children(both && h.h2.attrs(sx(styles.heading)).children("Issues"), DraftList(h, {
						label: "Issue drafts",
						drafts: cards,
						onOpen: (id) => IssueDraftsPageMessage.ClickedDraft({ id }),
						onDiscard: (id) => IssueDraftsPageMessage.ClickedDiscard({ id }),
					})),
					projectCards.length > 0 && section("Projects").children(both && h.h2.attrs(sx(styles.heading)).children("Projects"), DraftList(h, {
						label: "Project drafts",
						drafts: projectCards,
						onOpen: (id) => IssueDraftsPageMessage.ClickedProjectDraft({ id }),
						onDiscard: (id) => IssueDraftsPageMessage.ClickedDiscardProject({ id }),
					})),
				),
			})),
			editing !== undefined && ProjectEditor(h, {
				key: `project-draft:${editing.id}`,
				props: { project: null, projects: workspace.projects, me: "kwame", now: h.props.now, kept: editing },
				onEmit: {
					Saved: ({ id, name }) => IssueDraftsPageMessage.CreatedProject({ id, name }),
					Kept: () => IssueDraftsPageMessage.KeptProjectDraft(),
					Trashed: () => IssueDraftsPageMessage.ClosedProjectDraft(),
					Closed: () => IssueDraftsPageMessage.ClosedProjectDraft(),
				},
			}),
			ConfirmDialog(h, {
				open: model.confirming,
				title: `Discard ${formatCount(total, "draft")}?`,
				description: "They can't be brought back.",
				confirmLabel: "Discard all",
				onCancel: IssueDraftsPageMessage.CanceledDiscardAll(),
				onConfirm: IssueDraftsPageMessage.ConfirmedDiscardAll(),
			}),
		)
	},
})

export const IssueDraftsPage = IssueDraftsPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListIssueDrafts.layer, ListProjectDrafts.layer, GetWorkspace.layer, DiscardIssueDrafts.layer, DiscardProjectDrafts.layer).pipe(Layer.provide(IssuesLive))))
