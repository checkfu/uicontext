import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import * as Agent from "../../../../agent/Agent.ts"
import { Button } from "../../../../Button.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space, stroke } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { TrashTag, TreeTag } from "../../domain/Doc.ts"
import { ListTrash } from "../../queries/ListTrash.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { DocWorkspaceRoute, homeHref, SIDEBAR } from "../../routes.ts"
import { Docs, DocsLive } from "../../services/Docs.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { iconStroke } from "../../../../IconStroke.ts"
import { formatTime } from "../../../../domain/Time.ts"
import { RowMenu } from "../../../shared/RowMenu.ts"
import { localeSource } from "../../../../Locale.ts"

// `/trash`: pages moved to the trash, with the subpages they took along. Restore one to put it
// back where it was (or at the top of the workspace when its parent is gone too), or delete it
// forever.

export const TrashPageMessage = UiSchema.TaggedEnum({
	RequestedRestore: { page: Schema.String },
	RequestedDeleteForever: { page: Schema.String },
	SucceededRestorePage: { page: Schema.String },
	ClickedRetry: {},
})

export class RestorePage extends Command.Service<RestorePage>()("doc-workspace/RestorePage", {
	args: { page: Schema.String },
	success: TrashPageMessage,
	invalidates: () => [TrashTag, TreeTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page }) =>
		docs.restorePage(page).pipe(Effect.match({
			onSuccess: (restored) => TrashPageMessage.SucceededRestorePage({ page: restored }),
			onFailure: () => TrashPageMessage.SucceededRestorePage({ page }),
		}))))
}

export class DeletePageForever extends Command.Service<DeletePageForever>()("doc-workspace/DeletePageForever", {
	args: { page: Schema.String },
	invalidates: () => [TrashTag, TreeTag],
	optimistic: ({ page }) => [ListTrash.patchAll((trash) => trash.filter((t) => t.page.id !== page))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page }) => docs.deleteForever(page)))
}

const day = (value: string | number | Date) => formatTime(value, { locale: "en" }, { month: "short", day: "numeric" })

const styles = stylex.create({
	body: { width: "100%", maxWidth: 720, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, "@container (max-width: 640px)": space.lg } },
	intro: { margin: 0, marginBottom: space.lg, color: color.muted, fontSize: font.sm },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none", borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	row: { display: "flex", alignItems: "center", gap: space.md, paddingBlock: space.md, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	icon: { fontSize: font.lg },
	text: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0 },
	title: { fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	when: { color: color.faint, fontSize: font.xs },
})

const TrashAgent = Agent.contract({
	component: "DocTrash",
	message: TrashPageMessage,
	id: () => "doc-workspace-trash",
	label: () => "Trash",
	snapshot: { schema: Schema.Struct({}), from: () => ({}) },
	actions: {
		RequestedRestore: { description: "Restore a page from the trash by its id" },
		RequestedDeleteForever: { description: "Delete a page in the trash forever, by its id", consequential: true, targetOf: (_m, _p, message) => message.page },
	},
})

export const TrashPageNoDeps = Html.component({
	name: "DocTrash",
	model: Schema.Struct({}),
	message: TrashPageMessage,
	reads: { locale: localeSource },
	queries: { trash: { query: ListTrash, args: () => ({}) } },
}).make({
	init: () => ({}),
	subscriptions: ($) => [TrashAgent($)],
	update: {
		RequestedRestore: ($, { page }) => $.run(RestorePage.make({ page }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededRestorePage: ($, { page }) => $.run(Router.push(DocWorkspaceRoute, DocWorkspaceRoute.Page({ params: { id: page } })).pipe(Command.asNoop)),
		RequestedDeleteForever: ($, { page }) => $.run(DeletePageForever.make({ page })),
		ClickedRetry: ($) => $.run(ReloadDocs.make()),
	},
	view: (h) => h.div.attrs(sx(frame.page)).children(
		PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Fieldnotes", href: homeHref() }, { label: "Trash" }] }),
		h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
			h.p.attrs(sx(styles.intro)).children("Pages stay here until you delete them forever."),
			QueryView(h, h.queries.trash, {
				label: "Loading the trash",
				fill: true,
				loading: () => SkeletonList(h, { label: "Loading the trash", shape: "rows", count: 3 }),
				copy: { Unreachable: "Couldn’t load the trash." },
				retry: TrashPageMessage.ClickedRetry(),
				isEmpty: (trash) => trash.length === 0,
				empty: () => EmptyState(h, { icon: "🗑", title: "The trash is empty", hint: "Pages you delete show here, with their subpages." }),
				ready: (trash) => h.ul.attrs(sx(styles.list)).children(trash.map(({ page, children, deletedAt }) =>
						h.li.key(page.id).attrs(sx(styles.row)).children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(page.icon ?? "📄"),
							h.span.attrs(sx(styles.text)).children(
								h.span.attrs(sx(styles.title)).children(page.title || "Untitled"),
								h.span.attrs(sx(styles.when)).children(
									`Deleted ${day(Date.parse(deletedAt))}${children.length > 0 ? `, with ${formatCount(children.length, "subpage")}` : ""}`,
								),
							),
							Button(h, { size: "sm" }).on("click", TrashPageMessage.RequestedRestore({ page: page.id })).children("Restore"),
							RowMenu(h, { key: `menu-${page.id}`, label: `More for ${page.title || "Untitled"}`, items: [{ value: "delete", label: "Delete forever", tone: "danger" }], picked: () => TrashPageMessage.RequestedDeleteForever({ page: page.id }) }),
						))),
			}),
		)),
	),
})

export const TrashPage = TrashPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListTrash.layer, RestorePage.layer, DeletePageForever.layer).pipe(Layer.provide(DocsLive)),
))
