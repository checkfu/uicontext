import { Command, Component, Router, UiSchema } from "effect/ui"
import { zipFiles } from "../../../domain/Zip.ts"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../agent/Agent.ts"
import { ancestorsOf, movePage, PageSection, PageTree } from "../../../PageTree.ts"
import { QueryView } from "../../../QueryView.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { sx } from "../../../Sx.ts"
import { space } from "../../../tokens.stylex.ts"
import { me, outsidePages, PageMove, pageLink, PagesTag, TreeTag } from "../domain/Doc.ts"
import { GetWorkspace } from "../queries/GetWorkspace.ts"
import { ReloadDocs } from "../queries/ReloadDocs.ts"
import { DocWorkspaceRoute } from "../routes.ts"
import { Docs, DocsLive } from "../services/Docs.ts"
import { only } from "../../../Emit.ts"
import { localeSource } from "../../../Locale.ts"
import { CreatePage, FavoritePage, TrashPage } from "../writes.ts"
import { TitleDrafts, TitleDraftsMessage, withTitleDrafts } from "./TitleDrafts.ts"

// The sidebar's page tree: favorites, the teamspaces (each a top-level page) and private pages. Every row is a link to its
// page; the tree's own menus create, rename, move, star, duplicate and trash pages through the
// Commands below. Renames, moves and stars show at once (an optimistic patch of the tree) and
// settle when the workspace refetches.

export const PagesSidebarMessage = UiSchema.TaggedEnum({
	ClickedRetry: {},
	RequestedOpenPage: { page: Schema.String },
	RequestedCreatePage: { parent: Schema.NullOr(Schema.String), section: PageSection },
	RequestedRenamePage: { page: Schema.String, title: Schema.String },
	RequestedMovePage: PageMove.fields,
	RequestedFavoritePage: { page: Schema.String, favorite: Schema.Boolean },
	RequestedDuplicatePage: { page: Schema.String },
	RequestedTrashPage: { page: Schema.String },
	RequestedCopyPageLink: { page: Schema.String },
	SucceededCreatePage: { id: Schema.String },
	SucceededTrashPage: { page: Schema.String, next: Schema.NullOr(Schema.String) },
})

export class RenamePage extends Command.Service<RenamePage>()("doc-workspace/RenamePage", {
	args: { page: Schema.String, title: Schema.String },
	mode: "queue",
	invalidates: () => [PagesTag],
	optimistic: ({ page, title }) => [GetWorkspace.patchAll((w) => ({ ...w, pages: w.pages.map((p) => (p.id === page ? { ...p, title } : p)) }))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page, title }) => Effect.ignore(docs.editPage(page, { title }))))
}

export class MovePage extends Command.Service<MovePage>()("doc-workspace/MovePage", {
	args: PageMove.fields,
	mode: "queue",
	optimistic: (move) => [GetWorkspace.patchAll((w) => ({ ...w, pages: movePage(w.pages, move) }))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => (move) => docs.movePage(move)))
}

export class DuplicatePage extends Command.Service<DuplicatePage>()("doc-workspace/DuplicatePage", {
	args: { page: Schema.String },
	invalidates: () => [TreeTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page }) => Effect.ignore(docs.duplicatePage(page))))
}

/**
 * Downloads a page and the pages under it as a zip of Markdown and CSV, named as the page. A failure
 * says why.
 */
export class ExportPage extends Command.Service<ExportPage>()("doc-workspace/ExportPage", {
	args: { page: Schema.String },
	error: Schema.String,
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page }) =>
		docs.exportPage(page).pipe(
			Effect.mapError(() => "The page is gone."),
			Effect.flatMap((files) => Effect.try({
				try: () => {
					const zip = zipFiles(files, new Date())
					const name = (files.find((f) => f.path.endsWith(".md") && !f.path.includes("/"))?.path ?? "Export.md").replace(/\.md$/u, ".zip")
					const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }))
					const a = document.createElement("a")
					a.href = url
					a.download = name
					document.body.append(a)
					a.click()
					a.remove()
					setTimeout(() => URL.revokeObjectURL(url), 1000)
				},
				catch: () => "The browser didn’t save the file.",
			})),
		)))
}

/** Copies a page's link. Nothing to report. */
const CopyPageLink = Command.make("doc-workspace/CopyPageLink", { args: { text: Schema.String } }, ({ text }) =>
	Effect.tryPromise(() => navigator.clipboard.writeText(text)).pipe(Effect.ignore, Effect.as(Component.noop)),
)

const styles = stylex.create({ loading: { paddingInline: space.sm } })

const push = (route: DocWorkspaceRoute) => Router.push(DocWorkspaceRoute, route).pipe(Command.asNoop)

const SidebarAgent = Agent.contract({
	component: "DocPages",
	message: PagesSidebarMessage,
	id: () => "doc-workspace-sidebar",
	label: () => "Pages",
	snapshot: {
		schema: Schema.Struct({ current: Schema.NullOr(Schema.String) }),
		from: (_model: Record<string, never>, props: { readonly current: string | null }) => ({ current: props.current }),
	},
	actions: {
		RequestedOpenPage: { description: "Open a page by its id" },
		RequestedCreatePage: { description: "Create a page inside a parent page (by id), or at the top of the workspace or private section when parent is null" },
		RequestedRenamePage: { description: "Rename a page by its id" },
		RequestedFavoritePage: { description: "Star or unstar a page by its id" },
		RequestedTrashPage: { description: "Move a page and its subpages to the trash; it can be restored", consequential: true, reversible: true, targetOf: (_m, _p, message) => message.page },
	},
})

export const PagesSidebarNoDeps = Html.component({
	name: "PagesSidebar",
	props: Schema.Struct({ current: Schema.NullOr(Schema.String) }),
	model: Schema.Struct({}),
	message: PagesSidebarMessage,
	reads: { locale: localeSource, titles: { provider: TitleDrafts, optional: true } },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: () => ({}),
	subscriptions: ($) => [SidebarAgent($)],
	update: {
		ClickedRetry: ($) => $.run(ReloadDocs.make()),
		RequestedOpenPage: ($, { page }) => $.run(push(DocWorkspaceRoute.Page({ params: { id: page } }))),
		RequestedCreatePage: ($, place) => $.run(CreatePage.make(place).pipe(Command.map((id) => PagesSidebarMessage.SucceededCreatePage({ id })), Command.afterRefetch("3 seconds"))),
		SucceededCreatePage: ($, { id }) => $.run(push(DocWorkspaceRoute.Page({ params: { id } }))),
		RequestedRenamePage: ($, change) => $.run(RenamePage.make(change)).send(TitleDrafts, TitleDraftsMessage.SavedTitle({ page: change.page })),
		RequestedMovePage: ($, move) => $.run(MovePage.make(move)),
		RequestedFavoritePage: ($, change) => $.run(FavoritePage.make(change)),
		RequestedDuplicatePage: ($, { page }) => $.run(DuplicatePage.make({ page })),
		RequestedTrashPage: ($, { page }) => $.run(TrashPage.make({ page }).pipe(Command.map((next) => PagesSidebarMessage.SucceededTrashPage({ page, next })), Command.afterRefetch("3 seconds"))),
		SucceededTrashPage: ($, { page, next }) => {
			const current = $.props.current
			const pages = AsyncResult.getOrElse($.queries.workspace, () => ({ pages: [] })).pages
			// the page on screen went to the trash, or a page above it did: show the next one
			const gone = current !== null && (current === page || ancestorsOf(pages, current).includes(page) || !pages.some((p) => p.id === current))
			if (!gone) return $.model
			return $.run(push(next === null ? DocWorkspaceRoute.Home() : DocWorkspaceRoute.Page({ params: { id: next } })))
		},
		RequestedCopyPageLink: ($, { page }) => $.run(CopyPageLink.make({ text: pageLink(page) })),
	},
	view: (h) => h.div.children(QueryView(h, h.queries.workspace, {
		label: "Loading pages",
		loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading pages", shape: "rows", count: 7 })),
		copy: { Unreachable: "Couldn’t load the pages." },
		retry: PagesSidebarMessage.ClickedRetry(),
		ready: ({ pages: saved, favorites, teamspaces }) => {
			// a title being typed shows here at once
			const pages = withTitleDrafts(saved, h.reads.titles)
			// a teamspace's pages join the tree once the person joins it
			const outside = outsidePages(pages, teamspaces, me.id)
			return PageTree(h, {
				props: { label: "Pages", agentId: "doc-workspace-pages", pages: outside.size === 0 ? pages : pages.filter((p) => !outside.has(p.id)), favorites, current: h.props.current, sectionLabels: { workspace: "Teamspaces" } },
				onEmit: only({
					RequestedOpen: ({ page }) => PagesSidebarMessage.RequestedOpenPage({ page }),
					RequestedCreate: ({ parent, section }) => PagesSidebarMessage.RequestedCreatePage({ parent, section }),
					RequestedRename: ({ page, title }) => PagesSidebarMessage.RequestedRenamePage({ page, title }),
					RequestedMove: (move) => PagesSidebarMessage.RequestedMovePage(move),
					RequestedFavorite: ({ page, favorite }) => PagesSidebarMessage.RequestedFavoritePage({ page, favorite }),
					RequestedDuplicate: ({ page }) => PagesSidebarMessage.RequestedDuplicatePage({ page }),
					RequestedDelete: ({ page }) => PagesSidebarMessage.RequestedTrashPage({ page }),
					RequestedCopyLink: ({ page }) => PagesSidebarMessage.RequestedCopyPageLink({ page }),
				}),
			})
		},
	})),
})

/** The sidebar with its query and Commands, over the root's `Docs`. */
export const PagesSidebar = PagesSidebarNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetWorkspace.layer, CreatePage.layer, RenamePage.layer, MovePage.layer, FavoritePage.layer, DuplicatePage.layer, TrashPage.layer)
		.pipe(Layer.provide(DocsLive)),
))
