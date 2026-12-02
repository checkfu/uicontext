import { Command, Component, Mount, Router, Subscription, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Button } from "../../../../Button.ts"
import { accepted, Outcome, pending } from "../../../../domain/Outcome.ts"
import { Value } from "../../../../domain/Record.ts"
import { Block, Embed, insertDatabase, Range } from "../../../../kit/Blocks.ts"
import { Breadcrumbs } from "../../../../kit/Breadcrumbs.ts"
import { Comments, type CommentThread } from "../../../../kit/Comments.ts"
import { Editor, type MentionOption } from "../../../../kit/Editor.ts"
import { unsentBlocks } from "../../../../kit/EditorMount.ts"
import { Board } from "../../../../kit/Board.ts"
import { InlineDatabase } from "../../../../kit/InlineDatabase.ts"
import { PageTitle } from "../../../../kit/PageTitle.ts"
import { trailOf, type TreePage } from "../../../../kit/PageTree.ts"
import { Share } from "../../../../kit/Share.ts"
import { Empty, Skeleton } from "../../../../kit/States.ts"
import { Table } from "../../../../kit/Table.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, radius, space } from "../../../../tokens.stylex.ts"
import { frame } from "../../../shared/Frame.ts"
import { SaveOnLeave } from "../../../shared/leave.ts"
import { LinkedFrom } from "../../components/LinkedFrom.ts"
import {
	type Collection,
	me,
	NewComment,
	type PageDetail,
	pageFields,
	pageLink,
	PagePatch,
	PagesTag,
	people,
	roles,
	taskFields,
	taskView,
	taskViews,
} from "../../domain/Doc.ts"
import { GetPage } from "../../queries/GetPage.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { DocWorkspaceRoute, homeHref, pageHref } from "../../routes.ts"
import { Docs, DocsLive } from "../../services/Docs.ts"

// `/pages/:id` (and `/`, the start page): one page. A cover, an icon, a big title and, for a page
// that is a record, its properties; then blocks you move with their handles, `/` to insert anything,
// an inline database of tasks, mentions, and comments on a range of the text. Share the page from
// the header. The title and the body are what the person is writing, kept in the Model and saved
// half a second after typing stops (and when focus leaves the body), so a fast typist never waits on
// a queue of saves. Every other change is a Command below with an optimistic patch of the page, so
// editing a cell or resolving a thread shows at once and settles when the page refetches.

export const PagePageMessage = UiSchema.TaggedEnum({
	// the page
	EditedTitle: { title: Schema.String },
	ChoseIcon: { icon: Schema.NullOr(Schema.String) },
	ChoseCover: { cover: Schema.NullOr(Schema.String) },
	EditedBody: { blocks: Schema.Array(Block) },
	/** typing paused, or focus left the body: save what changed */
	RequestedSave: {},
	ChoseEditorCommand: { command: Schema.String, block: Schema.String },
	/** the database asked for in the body exists: its block goes after `block` */
	CreatedCollection: { block: Schema.String, embed: Embed },
	OpenedMention: { page: Schema.String },
	BreadcrumbOpened: { page: Schema.String },
	// comments
	AskedToComment: { range: Range, text: Schema.String },
	OpenedComment: { comment: Schema.String },
	ToggledComments: {},
	ShowedAllComments: {},
	PostedComment: { request: Schema.String, thread: Schema.NullOr(Schema.String), body: Schema.String },
	EditedComment: { comment: Schema.String, body: Schema.String },
	DeletedComment: { comment: Schema.String },
	ResolvedThread: { thread: Schema.String, resolved: Schema.Boolean },
	SucceededPostComment: { request: Schema.String, thread: Schema.String, opened: Schema.Boolean },
	// the database
	PickedDatabaseView: { collection: Schema.String, view: Schema.String },
	RenamedDatabase: { collection: Schema.String, title: Schema.String },
	AddedRecord: { collection: Schema.String },
	EditedRecord: { collection: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	// sharing
	ToggledShare: { open: Schema.Boolean },
	ChangedShareRole: { id: Schema.String, role: Schema.String },
	RemovedShareEntry: { id: Schema.String },
	ChangedGeneralAccess: { value: Schema.String },
})

const patchDetail = (detail: PageDetail, patch: PagePatch): PageDetail => {
	const { icon: _icon, cover: _cover, ...rest } = detail.page
	const icon = patch.icon === undefined ? detail.page.icon : patch.icon
	const cover = patch.cover === undefined ? detail.page.cover : patch.cover
	return {
		...detail,
		page: {
			...rest,
			...(patch.title === undefined ? {} : { title: patch.title }),
			...(patch.blocks === undefined ? {} : { blocks: patch.blocks }),
			...(icon == null ? {} : { icon }),
			...(cover == null ? {} : { cover }),
		},
	}
}
const patchCollection = (id: string, change: (c: Collection) => Collection) => (detail: PageDetail): PageDetail => {
	const found = detail.collections[id]
	return found === undefined ? detail : { ...detail, collections: { ...detail.collections, [id]: change(found) } }
}
const patchThreads = (change: (thread: CommentThread) => CommentThread) => (detail: PageDetail): PageDetail =>
	({ ...detail, threads: detail.threads.map(change) })

/** Saves a change to the page's header or body. Queued, so every keystroke lands in order. */
export class EditPage extends Command.Service<EditPage>()("doc-workspace/EditPage", {
	args: { id: Schema.String, patch: PagePatch },
	mode: "queue",
	// other pages' "Linked from" read this page's links
	invalidates: () => [PagesTag],
	optimistic: ({ id, patch }) => [
		GetPage.patch({ id }, (detail) => patchDetail(detail, patch)),
		...(patch.title === undefined && patch.icon === undefined ? [] : [GetWorkspace.patchAll((w) => ({
			...w,
			pages: w.pages.map((p): TreePage => {
				if (p.id !== id) return p
				const { icon: _, ...rest } = p
				const icon = patch.icon === undefined ? p.icon : patch.icon
				return { ...rest, ...(patch.title === undefined ? {} : { title: patch.title }), ...(icon == null ? {} : { icon }) }
			}),
		}))]),
	],
}) {
	// a save outlives the page: leaving right after typing (the blur saves) mustn't cancel it
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ id, patch }) => Effect.uninterruptible(Effect.ignore(docs.editPage(id, patch)))))
}

/** Saves the title and body still waiting on the autosave when the person leaves the page. */
const SavePageOnLeave = SaveOnLeave(
	"DocPage.SavePageOnLeave",
	Schema.Struct({ id: Schema.String, title: Schema.String, patch: Schema.NullOr(PagePatch) }),
	// the autosave's change, and what the title and body hold that the page hasn't heard yet
	(node, { id, title, patch }) => {
		const editor = node.querySelector("[data-editor]")
		const blocks = editor === null ? null : unsentBlocks(editor)
		const typed = node.querySelector<HTMLTextAreaElement>('textarea[aria-label="Page title"]')?.value
		const next: PagePatch = { ...patch, ...(blocks === null ? {} : { blocks }), ...(typed === undefined || typed === title ? {} : { title: typed }) }
		return next.title === undefined && next.blocks === undefined ? null : { id, patch: next }
	},
	({ id, patch }) =>
		Effect.gen(function* () {
			yield* (yield* Docs).keepPage(id, patch)
			yield* GetPage.invalidate({ id })
			yield* GetWorkspace.invalidate()
		}),
)

/** Puts the caret in the comments panel's box once it shows, so a new comment starts with typing. */
const FocusCommentBox = Command.make("doc-workspace/FocusCommentBox", {}, () =>
	Effect.gen(function* () {
		for (let tries = 0; tries < 40; tries++) {
			const box = document.querySelector<HTMLTextAreaElement>('[data-comments-panel] textarea')
			if (box !== null) {
				box.focus()
				return Component.noop
			}
			yield* Effect.sleep("25 millis")
		}
		return Component.noop
	}))

/** A titled page with nothing in it yet (a new daily note) opens with the caret in its body. */
const StartWriting = Mount.make("DocPage/StartWriting", { args: { empty: Schema.Boolean } }, (node: HTMLElement, { empty }) =>
	Effect.gen(function* () {
		if (!empty) return Component.noop
		for (let tries = 0; tries < 20; tries++) {
			const body = node.querySelector<HTMLElement>("[data-editor]")
			const line = body?.querySelector("[data-text]")
			if (body !== null && body !== undefined && line !== null && line !== undefined && body.isContentEditable) {
				// never take the caret from a field the person is typing in
				const active = document.activeElement
				if (active instanceof HTMLElement && (active.isContentEditable || active.matches("input, textarea, select"))) return Component.noop
				body.focus({ preventScroll: true })
				const range = document.createRange()
				range.setStart(line, 0)
				range.collapse(true)
				document.getSelection()?.removeAllRanges()
				document.getSelection()?.addRange(range)
				// the editor may still be taking over its element; done once the caret stays
				yield* Effect.sleep("100 millis")
				if (document.activeElement === body) return Component.noop
				continue
			}
			yield* Effect.sleep("50 millis")
		}
		return Component.noop
	}))

export class CreateCollection extends Command.Service<CreateCollection>()("doc-workspace/CreateCollection", {
	args: { block: Schema.String },
	success: PagePageMessage,
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ block }) =>
		Effect.map(docs.createCollection, (embed) => PagePageMessage.CreatedCollection({ block, embed }))))
}

export class AddDatabase extends Command.Service<AddDatabase>()("doc-workspace/AddDatabase", {
	args: { page: Schema.String, block: Schema.String },
	mode: "queue",
	invalidates: () => [PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page, block }) => Effect.ignore(docs.addDatabase(page, block))))
}

export class EditCollection extends Command.Service<EditCollection>()("doc-workspace/EditCollection", {
	args: { page: Schema.String, collection: Schema.String, title: Schema.optional(Schema.String), view: Schema.optional(Schema.String) },
	mode: "queue",
	optimistic: ({ page, collection, title, view }) => [GetPage.patch({ id: page }, patchCollection(collection, (c) => ({
		...c, ...(title === undefined ? {} : { title }), ...(view === undefined ? {} : { view }),
	})))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ collection, title, view }) => docs.editCollection(collection, { title, view })))
}

export class AddRecord extends Command.Service<AddRecord>()("doc-workspace/AddRecord", {
	args: { collection: Schema.String },
	mode: "queue",
	invalidates: () => [PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ collection }) => Effect.asVoid(docs.addRecord(collection))))
}

export class EditRecord extends Command.Service<EditRecord>()("doc-workspace/EditRecord", {
	args: { page: Schema.String, collection: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	mode: "queue",
	optimistic: ({ page, collection, item, key, value }) => [GetPage.patch({ id: page }, patchCollection(collection, (c) => ({
		...c,
		items: c.items.map((i) => (i.id !== item ? i : key === "title" ? { ...i, title: String(value ?? "") } : { ...i, values: { ...i.values, [key]: value } })),
	})))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ collection, item, key, value }) => docs.editRecord(collection, item, key, value)))
}

export class PostComment extends Command.Service<PostComment>()("doc-workspace/PostComment", {
	args: { request: Schema.String, comment: NewComment },
	success: PagePageMessage,
	mode: "queue",
	invalidates: () => [PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ request, comment }) =>
		Effect.map(docs.postComment(comment), (thread) => PagePageMessage.SucceededPostComment({ request, thread, opened: comment.thread === null }))))
}

export class EditComment extends Command.Service<EditComment>()("doc-workspace/EditComment", {
	args: { page: Schema.String, comment: Schema.String, body: Schema.String },
	mode: "queue",
	optimistic: ({ page, comment, body }) => [GetPage.patch({ id: page }, patchThreads((t) => ({ ...t, comments: t.comments.map((c) => (c.id === comment ? { ...c, body } : c)) })))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ comment, body }) => docs.editComment(comment, body)))
}

export class DeleteComment extends Command.Service<DeleteComment>()("doc-workspace/DeleteComment", {
	args: { page: Schema.String, comment: Schema.String },
	mode: "queue",
	optimistic: ({ page, comment }) => [GetPage.patch({ id: page }, patchThreads((t) => ({ ...t, comments: t.comments.filter((c) => c.id !== comment) })))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ comment }) => docs.deleteComment(comment)))
}

export class ResolveThread extends Command.Service<ResolveThread>()("doc-workspace/ResolveThread", {
	args: { page: Schema.String, thread: Schema.String, resolved: Schema.Boolean },
	mode: "queue",
	optimistic: ({ page, thread, resolved }) => [GetPage.patch({ id: page }, (detail) => ({
		...patchThreads((t) => (t.id === thread ? { ...t, resolved } : t))(detail),
		anchors: detail.anchors.map((a) => (a.id === thread ? { ...a, resolved } : a)),
	}))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ thread, resolved }) => docs.resolveThread(thread, resolved)))
}

export class ChangeSharing extends Command.Service<ChangeSharing>()("doc-workspace/ChangeSharing", {
	args: {
		page: Schema.String,
		role: Schema.optional(Schema.Struct({ id: Schema.String, role: Schema.String })),
		remove: Schema.optional(Schema.String),
		general: Schema.optional(Schema.String),
	},
	mode: "queue",
	optimistic: ({ role, remove, general }) => [GetPage.patchAll((detail) => ({
		...detail,
		sharing: {
			general: general ?? detail.sharing.general,
			entries: detail.sharing.entries.filter((e) => e.id !== remove).map((e) => (role !== undefined && e.id === role.id ? { ...e, role: role.role } : e)),
		},
	}))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ role, remove, general }) => docs.changeSharing({
		...(role === undefined ? {} : { role }), ...(remove === undefined ? {} : { remove }), ...(general === undefined ? {} : { general }),
	})))
}

const editorId = (page: string) => `page-body-${page}`
const push = (route: DocWorkspaceRoute) => Router.push(DocWorkspaceRoute, route).pipe(Command.asNoop)

/** "just now", "5 min ago", "3 hr ago", or the day. */
const edited = (at: string, now: string) => {
	const minutes = Math.round((Date.parse(now) - Date.parse(at)) / 60_000)
	if (minutes < 1) return "Edited just now"
	if (minutes < 60) return `Edited ${minutes} min ago`
	if (minutes < 24 * 60) return `Edited ${Math.round(minutes / 60)} hr ago`
	return `Edited ${new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(Date.parse(at))}`
}

const mentionOptions = (pages: ReadonlyArray<TreePage>): ReadonlyArray<MentionOption> => [
	...people.map((a) => ({ kind: a.kind === "agent" ? "agent" : "person", id: a.id, label: a.name })),
	...pages.map((pg) => ({ kind: "page", id: pg.id, label: pg.title || "Untitled", href: pageHref(pg.id), ...(pg.icon === undefined ? {} : { icon: pg.icon }), detail: "Page" })),
]

const styles = stylex.create({
	bar: {
		position: "relative",
		zIndex: 4,
		display: "flex",
		flexShrink: 0,
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.md,
		minHeight: 52,
		paddingInline: space.md,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	barLeft: { display: "flex", alignItems: "center", gap: space.xs, minWidth: 0, overflow: "hidden" },
	barRight: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0 },
	edited: { color: color.faint, fontSize: font.sm, marginInlineEnd: space.sm, whiteSpace: "nowrap", display: { default: "inline", "@container (max-width: 760px)": "none" } },
	iconButton: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xs,
		height: 30,
		minWidth: 30,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: radius.md,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: { default: color.muted, ":hover": color.fg },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: 500,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	iconButtonOn: { backgroundColor: color.selected, color: color.fg },
	body: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", alignItems: "start", minWidth: 0, minHeight: "100%" },
	bodyWithPanel: { gridTemplateColumns: { default: "minmax(0, 1fr) 320px", "@container (max-width: 1100px)": "minmax(0, 1fr)" } },
	doc: { minWidth: 0, paddingBottom: 120 },
	column: {
		boxSizing: "border-box",
		width: "100%",
		maxWidth: 832,
		marginInline: "auto",
		paddingInline: { default: 56, "@container (max-width: 760px)": space.xl },
		paddingTop: space.lg,
	},
	panel: {
		position: { default: "sticky", "@container (max-width: 1100px)": "relative" },
		top: 0,
		order: { default: 0, "@container (max-width: 1100px)": -1 },
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		minWidth: 0,
		maxHeight: { default: "100%", "@container (max-width: 1100px)": "none" },
		overflowY: "auto",
		margin: { default: 0, "@container (max-width: 1100px)": space.md },
		padding: space.lg,
		borderInlineStartWidth: { default: 1, "@container (max-width: 1100px)": 0 },
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
		borderRadius: { default: 0, "@container (max-width: 1100px)": radius.lg },
		boxShadow: { default: "none", "@container (max-width: 1100px)": `inset 0 0 0 1px ${color.line}` },
		backgroundColor: { default: color.panel, "@container (max-width: 1100px)": color.raised },
	},
	panelHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	panelTitle: { margin: 0, fontSize: font.base, fontWeight: 600 },
	quote: {
		margin: 0,
		paddingInlineStart: space.md,
		borderInlineStartWidth: 2,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.caution,
		color: color.muted,
		fontSize: font.sm,
		lineHeight: 1.5,
	},
	link: {
		alignSelf: "flex-start",
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.sm,
		textDecorationLine: "underline",
		textUnderlineOffset: "0.2em",
		cursor: "pointer",
	},
	stage: { height: "var(--table-height)", minWidth: 0 },
	empty: { margin: 0, color: color.faint, fontSize: font.sm },
	loading: { width: "100%", maxWidth: 720, marginInline: "auto", padding: space.xl },
})

const Glyph = <M>(h: Html.H<M>, d: string) =>
	h.svg
		.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.35", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })
		.children(h.path.attr("d", d))
const commentIcon = "M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z"

const PagePageModel = Schema.Struct({
	commentsOpen: Schema.Boolean,
	/** the thread shown alone in the panel */
	active: Schema.NullOr(Schema.String),
	/** a new thread being written on this range */
	draft: Schema.NullOr(Schema.Struct({ range: Range, quote: Schema.String })),
	outcomes: Schema.Array(Outcome),
	sharing: Schema.Boolean,
	/** the title and body as the person is writing them; null until they change */
	title: Schema.NullOr(Schema.String),
	body: Schema.NullOr(Schema.Array(Block)),
	/** the title or body changed since the last save */
	unsaved: Schema.Boolean,
	/** changes so far: each restarts the autosave's wait */
	edits: Schema.Number,
})
type PagePageModel = typeof PagePageModel.Type
/** what the autosave would send: the title and body as written */
const unsavedPatch = ({ title, body }: PagePageModel): PagePatch => ({ ...(title === null ? {} : { title }), ...(body === null ? {} : { blocks: body }) })
const PagePageProps = Schema.Struct({ id: Schema.String, now: Schema.String })
type PagePageProps = typeof PagePageProps.Type

const PageAgent = Agent.contract({
	component: "DocPage",
	message: PagePageMessage,
	id: (props: PagePageProps) => `doc-workspace-page:${props.id}`,
	label: (_model: PagePageModel, props) => `Page ${props.id}`,
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, commentsOpen: Schema.Boolean, sharing: Schema.Boolean }),
		from: (model, props) => ({ page: props.id, commentsOpen: model.commentsOpen, sharing: model.sharing }),
	},
	actions: {
		EditedTitle: { description: "Rename the page" },
		ToggledComments: { description: "Show or hide the comments panel" },
		PostedComment: { description: "Reply on a comment thread by its id; request is any unique string" },
		ResolvedThread: { description: "Resolve or reopen a comment thread by its id" },
		ToggledShare: { description: "Open or close the share dialog" },
	},
})

export const PagePageNoDeps = Html.component({
	name: "DocPage",
	props: PagePageProps,
	model: PagePageModel,
	message: PagePageMessage,
	queries: {
		detail: { query: GetPage, args: ({ props }) => ({ id: props.id }) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
	restore: (model) => ({ ...model, draft: null, outcomes: [], sharing: false }),
}).make({
	init: () => ({ commentsOpen: false, active: null, draft: null, outcomes: [], sharing: false, title: null, body: null, unsaved: false, edits: 0 }),
	subscriptions: ($) => [
		PageAgent($),
		// autosave while something is unsaved; `edits` in the key makes it a debounce
		$.model.unsaved && Subscription.make("DocPage/autosave", $.model.edits, () =>
			Stream.fromEffect(Effect.as(Effect.sleep("500 millis"), PagePageMessage.RequestedSave()))),
	],
	update: {
		EditedTitle: ($, { title }) => $.evolve({ title, unsaved: true, edits: (n) => n + 1 }),
		RequestedSave: ($) => ($.model.unsaved ? $.evolve({ unsaved: false }).run(EditPage.make({ id: $.props.id, patch: unsavedPatch($.model) })) : $.model),
		ChoseIcon: ($, { icon }) => $.run(EditPage.make({ id: $.props.id, patch: { icon } })),
		ChoseCover: ($, { cover }) => $.run(EditPage.make({ id: $.props.id, patch: { cover } })),
		EditedBody: ($, { blocks }) => $.evolve({ body: blocks, unsaved: true, edits: (n) => n + 1 }),
		ChoseEditorCommand: ($, { command, block }) => (command === "database" ? $.run(CreateCollection.make({ block })) : $.model),
		CreatedCollection: ($, { block, embed }) => {
			const shown = $.model.body ?? (AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.page.blocks : null)
			if (shown === null) return $.model
			// ids from the collection's, so the update stays pure
			let n = 0
			const { blocks } = insertDatabase(shown, block, embed, () => `${embed.id}-b${n++}`)
			return $.evolve({ body: blocks, unsaved: true, edits: (e) => e + 1 })
		},
		OpenedMention: ($, { page }) => $.run(push(DocWorkspaceRoute.Page({ params: { id: page } }))),
		BreadcrumbOpened: ($, { page }) => $.run(push(DocWorkspaceRoute.Page({ params: { id: page } }))),
		AskedToComment: ($, { range, text }) => $.evolve({ draft: { range, quote: text }, commentsOpen: true, active: null }).run(FocusCommentBox.make()),
		OpenedComment: ($, { comment }) => $.evolve({ active: comment, commentsOpen: true, draft: null }),
		ToggledComments: ($) => $.evolve({ commentsOpen: !$.model.commentsOpen, active: null, draft: null }),
		ShowedAllComments: ($) => $.evolve({ active: null, draft: null }),
		PostedComment: ($, { request, thread, body }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-20), pending(request)] }).run(PostComment.make({
				request,
				comment: { page: $.props.id, thread, body, anchor: thread === null ? $.model.draft : null },
			}).pipe(Command.afterRefetch("3 seconds"))),
		SucceededPostComment: ($, { request, thread, opened }) => {
			const settled = $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] })
			return opened ? settled.evolve({ draft: null, active: thread }) : settled
		},
		EditedComment: ($, { comment, body }) => $.run(EditComment.make({ page: $.props.id, comment, body })),
		DeletedComment: ($, { comment }) => $.run(DeleteComment.make({ page: $.props.id, comment })),
		ResolvedThread: ($, { thread, resolved }) =>
			$.evolve({ active: resolved && $.model.active === thread ? null : $.model.active }).run(ResolveThread.make({ page: $.props.id, thread, resolved })),
		PickedDatabaseView: ($, { collection, view }) => $.run(EditCollection.make({ page: $.props.id, collection, view })),
		RenamedDatabase: ($, { collection, title }) => $.run(EditCollection.make({ page: $.props.id, collection, title })),
		AddedRecord: ($, { collection }) => $.run(AddRecord.make({ collection })),
		EditedRecord: ($, { collection, item, key, value }) => $.run(EditRecord.make({ page: $.props.id, collection, item, key, value })),
		ToggledShare: ($, { open }) => $.evolve({ sharing: open }),
		ChangedShareRole: ($, { id, role }) => $.run(ChangeSharing.make({ page: $.props.id, role: { id, role } })),
		RemovedShareEntry: ($, { id }) => $.run(ChangeSharing.make({ page: $.props.id, remove: id })),
		ChangedGeneralAccess: ($, { value }) => $.run(ChangeSharing.make({ page: $.props.id, general: value })),
	},
	view: (h, model) => {
		const { id, now } = h.props
		const tree = AsyncResult.getOrElse(h.queries.workspace, () => ({ pages: [], favorites: [], trashed: 0 })).pages
		const detail = h.queries.detail
		const loaded = AsyncResult.isSuccess(detail) ? detail.value : null
		const threads = loaded?.threads ?? []
		const open = threads.filter((t) => t.resolved !== true)
		const bar = h.header.attrs(sx(styles.bar)).children(
			h.div.attrs(sx(styles.barLeft)).children(
				tree.some((p) => p.id === id) && Breadcrumbs(h, {
					props: { trail: trailOf(tree, id), max: 3 },
					onEmit: { RequestedOpen: ({ id }) => PagePageMessage.BreadcrumbOpened({ page: id }) },
				}),
			),
			loaded !== null && h.div.attrs(sx(styles.barRight)).children(
				h.span.attrs(sx(styles.edited)).children(edited(loaded.editedAt, now)),
				h.button
					.attrs({
						type: "button",
						"aria-pressed": String(model.commentsOpen),
						"aria-label": `Comments, ${open.length} open`,
						title: "Comments",
						...sx(styles.iconButton, model.commentsOpen && styles.iconButtonOn),
					})
					.on("click", PagePageMessage.ToggledComments())
					.children(Glyph(h, commentIcon), open.length > 0 && String(open.length)),
				Button(h, { size: "sm", tone: "primary" }).on("click", PagePageMessage.ToggledShare({ open: true })).children("Share"),
			),
		)
		if (loaded === null) {
			return h.div.attrs(sx(frame.page)).children(bar, h.div.attrs(sx(frame.scroll)).children(AsyncResult.isFailure(detail)
				? Empty(h, { heading: "h2", title: "This page doesn’t exist", hint: "It may have moved to the trash, or the link is mistyped.",
					actions: [h.a.attrs({ href: homeHref() }).children("Go to the start page")] })
				: h.div.attrs(sx(styles.loading)).children(Skeleton(h, { label: "Loading page", shape: "text", count: 8 }))))
		}
		const { collections, anchors, sharing } = loaded
		// the page as the person is writing it
		const page = { ...loaded.page, title: model.title ?? loaded.page.title, blocks: model.body ?? loaded.page.blocks }
		const shownAnchors = anchors.map((a) => {
			const thread = threads.find((t) => t.id === a.id)
			return { ...a, count: thread?.comments.length ?? a.count ?? 1, ...(thread?.resolved === true ? { resolved: true } : {}) }
		})
		const shown = model.active === null ? threads : threads.filter((t) => t.id === model.active)
		const databases = page.blocks.filter((b) => b.type === "database" && b.embed !== undefined)
		const commentsKey = model.draft !== null ? "draft" : (model.active ?? "all")
		return h.div.attrs(sx(frame.page)).children(
			bar,
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body, model.commentsOpen && styles.bodyWithPanel)).onMount(SavePageOnLeave({ id: page.id, title: page.title, patch: model.unsaved ? unsavedPatch(model) : null })).children(
				h.article.key(page.id).attrs(sx(styles.doc)).onMount(StartWriting({ empty: loaded.page.title !== "" && loaded.page.blocks.length === 0 })).children(
					PageTitle(h, {
						key: page.id,
						props: {
							id: page.id,
							title: page.title,
							icon: page.icon ?? null,
							cover: page.cover ?? null,
							body: editorId(page.id),
							...(page.record === undefined ? {} : { record: { fields: pageFields, item: { ...page.record, title: page.title } } }),
						},
						onEmit: {
							RequestedTitle: ({ title }) => PagePageMessage.EditedTitle({ title }),
							RequestedIcon: ({ icon }) => PagePageMessage.ChoseIcon({ icon }),
							RequestedCover: ({ cover }) => PagePageMessage.ChoseCover({ cover }),
						},
					}),
					h.div.attrs(sx(styles.column)).children(
						Editor(h, {
							key: page.id,
							props: {
								id: editorId(page.id),
								pageTitle: page.id,
								label: `${page.title || "Untitled"} content`,
								blocks: page.blocks,
								mentions: true,
								mentionOptions: mentionOptions(tree),
								commands: [{ id: "database", label: "Database", description: "A table of records inside the page.", group: "Databases", glyph: "▦", keywords: ["table", "records", "inline"] }],
								actions: [{ id: "comment", label: "Comment" }],
								comments: shownAnchors,
								activeComment: model.active,
								held: model.draft?.range ?? null,
								blockLink: pageLink(page.id),
								emptyPlaceholder: "Write something, or press '/' for commands…",
							},
							onEmit: {
								Changed: ({ blocks }) => PagePageMessage.EditedBody({ blocks }),
								ChoseCommand: ({ command, block }) => PagePageMessage.ChoseEditorCommand({ command, block }),
								QueriedMention: () => undefined,
								RequestedAction: ({ action, range, text }) => (action === "comment" ? PagePageMessage.AskedToComment({ range, text }) : undefined),
								OpenedLink: () => undefined,
								OpenedMention: ({ mention }) => (mention.kind === "page" ? PagePageMessage.OpenedMention({ page: mention.id }) : undefined),
								OpenedComment: ({ comment }) => PagePageMessage.OpenedComment({ comment }),
								Blurred: () => PagePageMessage.RequestedSave(),
								RequestedUpload: () => undefined,
							},
							slots: {
								databases: databases.map((block) => {
									const collection = block.embed!.id
									const found = collections[collection] ?? { title: block.embed!.title, items: [], view: "all" }
									const items = found.view === "mine" ? found.items.filter((i) => i.values["owner"] === me.id) : found.items
									return InlineDatabase(h, {
										key: block.id,
										props: { block: block.id, title: found.title, views: taskViews, view: found.view, count: items.length, create: "New task" },
										onEmit: {
											RequestedView: ({ view }) => PagePageMessage.PickedDatabaseView({ collection, view }),
											RequestedTitle: ({ title }) => PagePageMessage.RenamedDatabase({ collection, title }),
											RequestedOpen: () => undefined,
											RequestedCreate: () => PagePageMessage.AddedRecord({ collection }),
										},
										slots: {
											view: found.view === "board"
												? Board(h, {
													key: `${block.id}:board`,
													props: {
														label: found.title,
														agentId: `doc-workspace-board:${block.id}`,
														records: items,
														fields: taskFields,
														view: { layout: "board", groupBy: "status" },
														card: [{ key: "owner" }, { key: "due" }],
														create: "New task",
													},
													onEmit: {
														RequestedEdit: ({ item, key, value }) => PagePageMessage.EditedRecord({ collection, item, key, value }),
														RequestedOpen: () => undefined,
														RequestedCreate: () => PagePageMessage.AddedRecord({ collection }),
														RequestedAction: () => undefined,
														RequestedReorder: () => undefined,
														RequestedView: () => undefined,
														Selected: () => undefined,
													},
												})
												: h.div
												.attrs(sx(styles.stage))
												.style({ "--table-height": `${Math.max(3, items.length + 1) * 37 + 46}px` })
												.children(
													Table(h, {
														key: `${block.id}:${found.view}`,
														props: {
															label: found.title,
															agentId: `doc-workspace-table:${block.id}:${found.view}`,
															records: items,
															fields: taskFields,
															view: taskView,
															title: { label: "Task", width: 300 },
															selectable: false,
															resizable: true,
															rowHeight: 37,
														},
														onEmit: {
															RequestedEdit: ({ item, key, value }) => PagePageMessage.EditedRecord({ collection, item, key, value }),
															RequestedOpen: () => undefined,
															RequestedCreate: () => PagePageMessage.AddedRecord({ collection }),
															RequestedAction: () => undefined,
															RequestedAddColumn: () => undefined,
															RequestedCellAction: () => undefined,
															RequestedColumnAction: () => undefined,
															RequestedView: () => undefined,
															RequestedReorder: () => undefined,
															Selected: () => undefined,
														},
													}),
												),
										},
									})
								}),
							},
						}),
						LinkedFrom(h, page.id, loaded.linkedFrom),
					),
				),
				model.commentsOpen &&
					h.aside.attrs({ "aria-label": "Comments", "data-comments-panel": "", ...sx(styles.panel) }).children(
						h.div.attrs(sx(styles.panelHead)).children(
							h.h2.attrs(sx(styles.panelTitle)).children(model.draft !== null ? "New comment" : model.active !== null ? "Discussion" : "Comments"),
							h.button
								.attrs({ type: "button", "aria-label": "Close comments", ...sx(styles.iconButton) })
								.on("click", PagePageMessage.ToggledComments())
								.children("✕"),
						),
						model.active !== null &&
							h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", PagePageMessage.ShowedAllComments()).children(`All comments (${threads.length})`),
						model.draft !== null && h.blockquote.attrs(sx(styles.quote)).children(model.draft.quote),
						Comments(h, {
							key: commentsKey,
							props: {
								label: "Comments on this page",
								agentId: `doc-workspace-comments:${page.id}:${commentsKey}`,
								threads: model.draft !== null ? [] : shown,
								me,
								mentionables: people,
								newThread: model.draft !== null,
								outcomes: model.outcomes,
								now,
								can: ["comment", "resolve"],
								empty: "",
							},
							onEmit: {
								RequestedPost: ({ request, thread, body }) => PagePageMessage.PostedComment({ request, thread, body }),
								RequestedEdit: ({ comment, body }) => PagePageMessage.EditedComment({ comment, body }),
								RequestedDelete: ({ comment }) => PagePageMessage.DeletedComment({ comment }),
								RequestedResolve: ({ thread, resolved }) => PagePageMessage.ResolvedThread({ thread, resolved }),
								RequestedStop: () => undefined,
								RequestedReaction: () => undefined,
							},
						}),
						model.draft === null && threads.length === 0 && h.p.attrs(sx(styles.empty)).children("Select text and choose Comment to start a discussion."),
					),
			)),
			Share(h, {
				props: {
					objectName: page.title || "Untitled",
					agentId: `doc-workspace-share:${page.id}`,
					roles,
					entries: sharing.entries,
					can: ["manage"],
					layout: "dialog",
					open: model.sharing,
					link: pageLink(page.id),
					general: {
						value: sharing.general,
						role: "comment",
						options: [
							{ value: "restricted", label: "Only people invited", description: "Only the people above can open it" },
							{ value: "workspace", label: "Everyone at Fieldnotes", description: "Anyone in the workspace can comment" },
						],
					},
				},
				onEmit: {
					RequestedAdd: () => undefined,
					RequestedRole: ({ id, role }) => PagePageMessage.ChangedShareRole({ id, role }),
					RequestedRemove: ({ id }) => PagePageMessage.RemovedShareEntry({ id }),
					RequestedGeneral: ({ value }) => PagePageMessage.ChangedGeneralAccess({ value }),
					RequestedInviteLink: () => undefined,
					RequestedInvite: () => undefined,
					RequestedClose: () => PagePageMessage.ToggledShare({ open: false }),
				},
			}),
		)
	},
})

/** The page with its queries and Commands, over the root's `Docs`. */
export const PagePage = PagePageNoDeps.pipe(Component.provide(
	Layer.mergeAll(
		GetPage.layer, GetWorkspace.layer, EditPage.layer, CreateCollection.layer, AddDatabase.layer, EditCollection.layer, AddRecord.layer, EditRecord.layer,
		PostComment.layer, EditComment.layer, DeleteComment.layer, ResolveThread.layer, ChangeSharing.layer,
	).pipe(Layer.provide(DocsLive)),
))

