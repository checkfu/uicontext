import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { sx } from "../../../../Sx.ts"
import { Tabs } from "../../../../Tabs.ts"
import { showToast, Toaster, ToastProvider } from "../../../../Toast.ts"
import { color, font, space, weight } from "../../../../tokens.stylex.ts"
import { TrashList } from "../../../../TrashList.ts"
import { archivedEntries, deletedIssueEntries, deletedProjectEntries } from "../../archive.ts"
import { emptyWorkspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListPutAway } from "../../queries/ListPutAway.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { SetIssueValues, TrashProject } from "../../writes.ts"

// `/archive` and `/archive/deleted`: issues archived by hand, each with Unarchive, and the issues and
// projects deleted in the last 30 days, each with Restore and its days left. A title opens the issue.

const ArchivePageMessage = UiSchema.TaggedEnum({
	SelectedTab: { tab: Schema.String },
	PressedOpen: { id: Schema.String },
	PressedUnarchive: { id: Schema.String },
	PressedRestoreIssue: { id: Schema.String },
	PressedRestoreProject: { id: Schema.String, name: Schema.String },
	Restored: { title: Schema.String },
	ClickedRetry: {},
})

const styles = stylex.create({
	body: { width: "100%", maxWidth: 880, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xxl, "@container (max-width: 639px)": space.lg }, boxSizing: "border-box", display: "grid", alignContent: "start", gap: space.lg },
	stack: { display: "grid", gap: space.xl },
	group: { display: "grid", gap: space.xs },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.muted },
})

const push = (route: IssueTrackerRoute) => Router.push(IssueTrackerRoute, route).pipe(Command.asNoop)

export const ArchivePageNoDeps = Html.component({
	name: "TrackerArchivePage",
	props: Schema.Struct({ tab: Schema.Literals(["archived", "deleted"]), now: Schema.String }),
	model: Schema.Struct({}),
	message: ArchivePageMessage,
	reads: { toast: { provider: ToastProvider, optional: true } },
	queries: {
		putAway: { query: ListPutAway, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		SelectedTab: ($, { tab }) => $.run(push(tab === "deleted" ? IssueTrackerRoute.Deleted() : IssueTrackerRoute.Archive())),
		PressedOpen: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id } }))),
		PressedUnarchive: ($, { id }) => $.run(SetIssueValues.make({ edits: [{ item: id, key: "archivedAt", value: null }] }).pipe(Command.map(() => ArchivePageMessage.Restored({ title: `Unarchived ${id}` })))),
		PressedRestoreIssue: ($, { id }) => $.run(SetIssueValues.make({ edits: [{ item: id, key: "deletedAt", value: null }] }).pipe(Command.map(() => ArchivePageMessage.Restored({ title: `Restored ${id}` })))),
		PressedRestoreProject: ($, { id, name }) => $.run(TrashProject.make({ id, trashed: false }).pipe(Command.match({
			onSuccess: () => ArchivePageMessage.Restored({ title: `Restored ${name}` }),
			onFailure: ({ reason }) => ArchivePageMessage.Restored({ title: reason }),
		}))),
		Restored: ($, { title }) => $.send(ToastProvider, showToast({ id: "archive-restored", title })),
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h) => {
		const { tab, now } = h.props
		const putAway = AsyncResult.getOrElse(h.queries.putAway, () => ({ issues: [], projects: [] }))
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const open = (id: string) => ArchivePageMessage.PressedOpen({ id })
		const archived = () => TrashList(h, {
			label: "Archived issues", entries: archivedEntries(putAway.issues, workspace.states, now), now, keepDays: null, restoreLabel: "Unarchive",
			onRestore: (id) => ArchivePageMessage.PressedUnarchive({ id }), onOpen: open,
			empty: EmptyState(h, { headingLevel: 2, art: "tray", title: "Nothing archived", hint: "Archive a done or canceled issue to take it out of every list. It waits here." }),
		})
		const deleted = () => {
			const issues = deletedIssueEntries(putAway.issues, workspace.states)
			const projects = deletedProjectEntries(putAway.projects)
			const issueList = TrashList(h, { label: "Deleted issues", entries: issues, now, onRestore: (id) => ArchivePageMessage.PressedRestoreIssue({ id }), onOpen: open })
			const projectList = TrashList(h, {
				label: "Deleted projects", entries: projects, now,
				onRestore: (id) => ArchivePageMessage.PressedRestoreProject({ id, name: projects.find((p) => p.id === id)?.heading ?? "the project" }),
			})
			if (issueList === null && projectList === null) {
				return EmptyState(h, { headingLevel: 2, art: "tray", title: "Nothing deleted lately", hint: "Deleted issues and projects wait here for 30 days, in case you want them back." })
			}
			return h.div.attrs(sx(styles.stack)).children(
				issueList !== null && h.section.attrs({ "aria-labelledby": "deleted-issues", ...sx(styles.group) }).children(h.h2.attrs({ id: "deleted-issues", ...sx(styles.heading) }).children("Issues"), issueList),
				projectList !== null && h.section.attrs({ "aria-labelledby": "deleted-projects", ...sx(styles.group) }).children(h.h2.attrs({ id: "deleted-projects", ...sx(styles.heading) }).children("Projects"), projectList),
			)
		}
		return h.div.attrs(sx(frame.page)).children(Toaster(h, { style: frame.page, children: [h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Archive" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(Tabs(h, {
				label: "Archive",
				value: tab,
				items: [{ value: "archived", label: "Archived" }, { value: "deleted", label: "Recently deleted" }],
				onChange: (tab) => ArchivePageMessage.SelectedTab({ tab }),
				panel: () => QueryView(h, h.queries.putAway, {
					label: "Loading the archive",
					loading: () => SkeletonList(h, { label: "Loading the archive", shape: "rows", count: 4 }),
					copy: { Unreachable: "Couldn’t load the archive." },
					retry: ArchivePageMessage.ClickedRetry(),
					ready: () => (tab === "archived" ? archived() : deleted()),
				}),
			}))),
		)] }))
	},
})

export const ArchivePage = ArchivePageNoDeps.pipe(Component.provide(Layer.mergeAll(ListPutAway.layer, GetWorkspace.layer, SetIssueValues.layer, TrashProject.layer).pipe(Layer.provide(IssuesLive))))
