import { Command, Component, Mount, Router, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Avatar } from "../../../../Avatar.ts"
import { buttonStyle } from "../../../../Button.ts"
import { accepted, Outcome, pending } from "../../../../domain/Outcome.ts"
import { Value } from "../../../../domain/Record.ts"
import { Block, Embed, insertDatabase, plainText, Range } from "../../../../Blocks.ts"
import { Board } from "../../../../Board.ts"
import { SidebarButton } from "../../../../AppShell.ts"
import { Breadcrumbs } from "../../../../Breadcrumbs.ts"
import { Comments, type CommentThread } from "../../../../Comments.ts"
import { Editor, type MentionOption } from "../../../../Editor.ts"
import { unsentBlocks } from "../../../../EditorMount.ts"
import { InlineDatabase } from "../../../../InlineDatabase.ts"
import { pageColumn, PageTitle } from "../../../../PageTitle.ts"
import { trailOf, type TreePage } from "../../../../PageTree.ts"
import { Share } from "../../../../Share.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { DataGrid } from "../../../../DataGrid.ts"
import { Menu } from "../../../../Menu.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke } from "../../../../tokens.stylex.ts"
import { since } from "../../../shared/clock.ts"
import { frame, FrameIcon } from "../../../../AppFrame.ts"
import { SaveOnLeave } from "../../../shared/leave.ts"
import { LinkedFrom } from "../../components/LinkedFrom.ts"
import { PageAnalyticsPanel, PageHistory } from "../../components/PagePanels.ts"
import { VerifiedBadge } from "../../components/VerifiedBadge.ts"
import { WikiIndex } from "../../components/WikiIndex.ts"
import { pathOf, teamspaceOf } from "../../domain/Brain.ts"
import {
	accessOptions,
	type Collection,
	company,
	homePage,
	me,
	nameOf,
	NewComment,
	type PageDetail,
	pageFields,
	pageLink,
	PagePatch,
	PagesTag,
	people,
	roles,
	schemaOf,
	TreeTag,
} from "../../domain/Doc.ts"
import { pageTemplates, templateBlocks } from "../../domain/Templates.ts"
import { GetPage } from "../../queries/GetPage.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { DuplicatePage, PagesSidebarMessage, TrashPage } from "../../components/PagesSidebar.ts"
import { DocWorkspaceRoute, homeHref, pageHref, pageRoute, SIDEBAR, teamspaceHref } from "../../routes.ts"
import { Docs, DocsLive } from "../../services/Docs.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { iconStroke } from "../../../../IconStroke.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { ViewPage } from "../../writes.ts"

// `/pages/:id` (and `/`, the company wiki): one page. A cover, an icon, a big title and, for a page
// that is a record, its properties; a wiki page's owner and verification; then blocks you move with
// their handles, `/` to insert anything, `@` to mention a person or a page, databases, and comments
// on a range of the text. An empty page offers templates. Long pages get a table of contents, wiki
// pages list their pages, and every page lists the pages that link to it. The top bar holds the
// breadcrumb, Share, comments, history, analytics and the star. `?block=` opens the page scrolled
// to that block, as a citation or a backlink does.
//
// The title and the body are what the person is writing, kept in the Model and saved half a second
// after typing stops (and when focus leaves the body), so a fast typist never waits on a queue of
// saves. Every other change is a Command below with an optimistic patch of the page.

const PanelKind = Schema.Literals(["comments", "history", "analytics"])

export const PagePageMessage = UiSchema.TaggedEnum({
	ClickedRetry: {},
	// the page
	EditedTitle: { title: Schema.String },
	PickedIcon: { icon: Schema.NullOr(Schema.String) },
	PickedCover: { cover: Schema.NullOr(Schema.String) },
	EditedBody: { blocks: Schema.Array(Block) },
	/** typing paused, or focus left the body: save what changed */
	RequestedSave: {},
	PickedEditorCommand: { command: Schema.String, block: Schema.String },
	/** the database asked for in the body exists: its block goes after `block` */
	CreatedCollection: { block: Schema.String, embed: Embed },
	OpenedMention: { page: Schema.String },
	BreadcrumbOpened: { page: Schema.String },
	PickedTemplate: { template: Schema.String },
	ClickedFavorite: {},
	PickedPageMenu: { value: Schema.String },
	TrashedPage: { next: Schema.NullOr(Schema.String) },
	OpenedWikiPage: { page: Schema.String },
	// panels
	ToggledPanel: { panel: PanelKind },
	ClickedClosePanel: {},
	RequestedRestoreVersion: { version: Schema.String },
	// trust
	RequestedVerify: { until: Schema.NullOr(Schema.String) },
	RequestedUnverify: {},
	RequestedOwner: { person: Schema.String },
	// comments
	AskedToComment: { range: Range, text: Schema.String },
	OpenedComment: { comment: Schema.String },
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
	// other pages' "Linked from" read this page's links, and search reads its words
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

/** Waits until `find` finds something inside `node`: child components and the editor fill it in after the commit. */
const inside = <A>(node: HTMLElement, find: () => A | null) => Effect.callback<A>((resume) => {
	const now = find()
	if (now !== null) return resume(Effect.succeed(now))
	const observer = new MutationObserver(() => {
		const found = find()
		if (found === null) return
		observer.disconnect()
		resume(Effect.succeed(found))
	})
	observer.observe(node, { subtree: true, childList: true, attributes: true, attributeFilter: ["contenteditable"] })
	return Effect.sync(() => observer.disconnect())
})

/** Puts the caret in the comments panel's box each time a new comment is asked for, so it starts with typing. */
const FocusCommentBox = Mount.makeStream("DocPage/FocusCommentBox", { args: { asked: Schema.Number } }, (node: HTMLElement, _args, changes) =>
	Stream.suspend(() => {
		let last = 0
		return changes.pipe(
			Stream.switchMap(({ asked }) => {
				const fresh = asked !== 0 && asked !== last
				last = asked
				return fresh ? Stream.fromEffect(Effect.map(inside(node, () => node.querySelector<HTMLTextAreaElement>("textarea")), (box) => box.focus())) : Stream.empty
			}),
			Stream.drain,
		)
	}))

/**
 * Puts the caret where writing starts on a page with nothing in it yet: the title of an untitled
 * one (a page just made), so the person names it first, or the body of a titled one (a daily note).
 */
const StartWriting = Mount.make("DocPage/StartWriting", { args: { start: Schema.Literals(["none", "title", "body"]) } }, (node: HTMLElement, { start }) =>
	Effect.gen(function* () {
		if (start === "none") return Component.noop
		if (start === "title") {
			const title = yield* inside(node, () => node.querySelector<HTMLTextAreaElement>("textarea[data-page-title]"))
			const active = document.activeElement
			if (!(active instanceof HTMLElement && (active.isContentEditable || active.matches("input, textarea, select")))) title.focus()
			return Component.noop
		}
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

/**
 * Scrolls the page to a block and marks it for a moment, as a citation or a backlink asks: once the
 * editor has taken over its element, so the mark lands on the block it keeps. The mark is a fade of
 * the block's background: it stays a plain fade when motion is reduced.
 */
const RevealBlock = Mount.makeStream("DocPage/RevealBlock", { args: { block: Schema.String, restored: Schema.Number } }, (node: HTMLElement, _args, changes) =>
	changes.pipe(
		Stream.switchMap(({ block }) => block === "" ? Stream.empty : Stream.fromEffect(Effect.map(
			inside(node, () => node.querySelector<HTMLElement>("[data-editor]")?.isContentEditable === true ? node.querySelector<HTMLElement>(`[data-block="${CSS.escape(block)}"]`) : null),
			(target) => {
				node.setAttribute("data-revealed", block)
				target.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
				target.animate(
					[{ backgroundColor: `color-mix(in srgb, ${color.caution} 24%, transparent)` }, { backgroundColor: `color-mix(in srgb, ${color.caution} 24%, transparent)`, offset: 0.6 }, { backgroundColor: "transparent" }],
					{ duration: 2400, easing: "ease-out" },
				)
			},
		))),
		Stream.drain,
	))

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

/** Verifies the page until a time, with no end (null), or removes its verification (`remove`). */
export class VerifyPage extends Command.Service<VerifyPage>()("doc-workspace/VerifyPage", {
	args: { page: Schema.String, until: Schema.NullOr(Schema.String), remove: Schema.Boolean, at: Schema.String },
	mode: "queue",
	invalidates: () => [PagesTag, TreeTag],
	optimistic: ({ page, until, remove, at }) => [
		GetPage.patch({ id: page }, (detail) => {
			const { verification: _, ...rest } = detail.page
			return { ...detail, page: remove ? rest : { ...rest, owner: detail.page.owner ?? me.id, verification: { by: me.id, at, until } } }
		}),
		GetWorkspace.patchAll((w) => {
			const info = w.info[page]
			if (info === undefined) return w
			const { verification: _, ...rest } = info
			return { ...w, info: { ...w.info, [page]: remove ? rest : { ...rest, owner: info.owner ?? me.id, verification: { by: me.id, at, until } } } }
		}),
	],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page, until, remove }) => Effect.ignore(docs.verifyPage(page, remove ? undefined : until))))
}

export class SetOwner extends Command.Service<SetOwner>()("doc-workspace/SetOwner", {
	args: { page: Schema.String, owner: Schema.String },
	mode: "queue",
	invalidates: () => [PagesTag, TreeTag],
	optimistic: ({ page, owner }) => [GetPage.patch({ id: page }, (detail) => ({ ...detail, page: { ...detail.page, owner } }))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page, owner }) => Effect.ignore(docs.setOwner(page, owner))))
}

export class SetWiki extends Command.Service<SetWiki>()("doc-workspace/SetWiki", {
	args: { page: Schema.String, wiki: Schema.Boolean },
	mode: "queue",
	invalidates: () => [PagesTag, TreeTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page, wiki }) => Effect.ignore(docs.setWiki(page, wiki))))
}

export class RestoreVersion extends Command.Service<RestoreVersion>()("doc-workspace/RestoreVersion", {
	args: { page: Schema.String, version: Schema.String },
	mode: "queue",
	invalidates: () => [PagesTag, TreeTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page, version }) => Effect.ignore(docs.restoreVersion(page, version))))
}

export class FavoriteThisPage extends Command.Service<FavoriteThisPage>()("doc-workspace/FavoriteThisPage", {
	args: { page: Schema.String, favorite: Schema.Boolean },
	mode: "queue",
	optimistic: ({ page, favorite }) => [GetWorkspace.patchAll((w) => ({
		...w, favorites: favorite ? [...w.favorites.filter((f) => f !== page), page] : w.favorites.filter((f) => f !== page),
	}))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page, favorite }) => docs.favoritePage(page, favorite)))
}

/** Copies a page's link. Nothing to report. */
const CopyLink = Command.make("doc-workspace/CopyLink", { args: { text: Schema.String } }, ({ text }) =>
	Effect.tryPromise(() => navigator.clipboard.writeText(text)).pipe(Effect.ignore, Effect.as(Component.noop)))

const editorId = (page: string) => `page-body-${page}`
const push = (id: string, block?: string | null) => Router.push(DocWorkspaceRoute, pageRoute(id, block)).pipe(Command.asNoop)

const mentionOptions = (pages: ReadonlyArray<TreePage>): ReadonlyArray<MentionOption> => [
	...people.map((a) => ({ kind: a.kind === "agent" ? "agent" : "person", id: a.id, label: a.name })),
	...pages.map((pg) => ({ kind: "page", id: pg.id, label: pg.title || "Untitled", href: pageHref(pg.id), ...(pg.icon === undefined ? {} : { icon: pg.icon }), detail: pathOf(pages, pg.id) || "Page" })),
]

const wide = "@container (min-width: 1180px)"
const narrow = "@container (max-width: 560px)"

const styles = stylex.create({
	bar: {
		position: "relative", display: "flex", flexShrink: 0, alignItems: "center", justifyContent: "space-between", gap: space.md,
		minHeight: `calc(${density.header} - 4px)`, paddingInline: space.md, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
	},
	barLeft: { display: "flex", alignItems: "center", gap: space.xs, minWidth: 0, overflow: "hidden" },
	barRight: { display: "flex", alignItems: "center", gap: space.xxs, flexShrink: 0 },
	edited: { color: color.faint, fontSize: font.sm, marginInlineEnd: space.sm, whiteSpace: "nowrap", display: { default: "inline", "@container (max-width: 860px)": "none" } },
	iconButton: {
		display: "inline-flex", alignItems: "center", justifyContent: "center", gap: space.xs, height: { default: `calc(${density.control} - 2px)`, "@media (pointer: coarse)": density.control }, minWidth: { default: `calc(${density.control} - 2px)`, "@media (pointer: coarse)": density.control }, paddingInline: space.sm,
		borderWidth: 0, borderRadius: corner.control,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, fontFamily: "inherit", fontSize: font.sm, fontWeight: 500, fontVariantNumeric: "tabular-nums", cursor: "pointer",
		transform: { default: null, ":active": `scale(${motion.press})` }, transitionProperty: "transform, background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	hideNarrow: { display: { default: "inline-flex", [narrow]: "none" } },
	iconButtonOn: { backgroundColor: color.selected, color: color.fg },
	starOn: { color: color.caution },
	body: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", alignItems: "start", minWidth: 0, minHeight: "100%" },
	split: { position: "relative", display: "flex", flexGrow: 1, minHeight: 0, minWidth: 0 },
	doc: { minWidth: 0, paddingBottom: 120 },
	row: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr)", [wide]: "minmax(0, 1fr) minmax(0, 832px) minmax(0, 1fr)" }, alignItems: "start" },
	column: { gridColumn: { default: "1", [wide]: "2" }, paddingTop: space.md },
	toc: {
		display: { default: "none", [wide]: "block" }, gridColumn: "3", position: "sticky", top: space.xxl, alignSelf: "start",
		maxWidth: 220, paddingTop: space.xxl, paddingInlineEnd: space.xl,
	},
	tocTitle: { margin: 0, marginBottom: space.sm, color: color.faint, fontSize: font.xs, fontWeight: 500 },
	tocList: { display: "grid", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	tocLink: {
		display: "block", paddingBlock: space.xxs, borderRadius: `calc(${corner.control} - 2px)`, color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, fontSize: font.sm, lineHeight: 1.4,
		textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	toc2: { paddingInlineStart: space.md },
	toc3: { paddingInlineStart: space.xl },
	panel: {
		display: "flex", flexDirection: "column", gap: space.md, flexShrink: 0, boxSizing: "border-box", width: 340, minWidth: 0, overflowY: "auto", overscrollBehavior: "contain",
		padding: space.lg, borderInlineStartWidth: stroke.hairline, borderInlineStartStyle: "solid", borderInlineStartColor: color.line, backgroundColor: color.panel,
		// a narrow page keeps its width: the panel floats over its end instead
		position: { default: "relative", "@container (max-width: 760px)": "absolute" },
		insetBlock: 0, insetInlineEnd: 0, zIndex: 5,
		maxWidth: "100%",
		boxShadow: { default: "none", "@container (max-width: 760px)": elevation.menu },
	},
	panelHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	panelTitle: { margin: 0, fontSize: font.base, fontWeight: 600 },
	quote: {
		margin: 0, paddingInlineStart: space.md, borderInlineStartWidth: 2, borderInlineStartStyle: "solid", borderInlineStartColor: color.caution,
		color: color.muted, fontSize: font.sm, lineHeight: 1.5,
	},
	link: {
		alignSelf: "flex-start", padding: 0, borderWidth: 0, backgroundColor: "transparent", color: color.muted, fontFamily: "inherit", fontSize: font.sm,
		textDecorationLine: "underline", textUnderlineOffset: "0.2em", cursor: "pointer",
	},
	stage: { minWidth: 0 },
	height: (height: string) => ({ height }),
	empty: { margin: 0, color: color.faint, fontSize: font.sm },
	loading: { width: "100%", maxWidth: 720, marginInline: "auto", padding: space.xl },
	templates: { display: "grid", gap: space.xs, marginTop: space.md },
	templatesHint: { margin: 0, color: color.faint, fontSize: font.sm },
	templateList: { display: "flex", flexWrap: "wrap", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	template: {
		display: "inline-flex", alignItems: "center", gap: space.sm, minHeight: { default: 32, "@media (pointer: coarse)": 44 }, paddingInline: space.md,
		borderWidth: 0, borderRadius: corner.control, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.fg, fontFamily: "inherit", fontSize: font.sm, cursor: "pointer",
		transform: { default: null, ":active": `scale(${motion.press})` }, transitionProperty: "transform, background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	teamspace: {
		display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md, marginBlock: space.md,
		paddingBlock: space.md, paddingInline: space.lg, borderRadius: corner.card, backgroundColor: color.raised, fontSize: font.sm,
	},
	teamspaceText: { display: "grid", gap: space.xxs, minWidth: 0, flexBasis: 240, flexGrow: 1 },
	teamspaceMeta: { color: color.muted, fontSize: font.xs },
	faces: { display: "flex", alignItems: "center", flexShrink: 0 },
	face: { marginInlineStart: -6, borderRadius: corner.pill, boxShadow: `0 0 0 2px ${color.raised}` },
})

const Glyph = <M>(h: Html.H<M>, d: string) =>
	h.svg
		.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.35", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w135) })
		.children(h.path.attr("d", d))
const commentIcon = "M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z"

const PagePageModel = Schema.Struct({
	panel: Schema.NullOr(PanelKind),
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
	/** a restored version, while its page refetches: the editor starts over with it */
	restored: Schema.Number,
	/** counts asks for a new comment, each of which puts the caret in the comments panel's box */
	commentAsked: Schema.Number,
})
type PagePageModel = typeof PagePageModel.Type
/** what the autosave would send: the title and body as written */
const unsavedPatch = ({ title, body }: PagePageModel): PagePatch => ({ ...(title === null ? {} : { title }), ...(body === null ? {} : { blocks: body }) })
const PagePageProps = Schema.Struct({ id: Schema.String, now: Schema.String, block: Schema.NullOr(Schema.String) })
type PagePageProps = typeof PagePageProps.Type

const PageAgent = Agent.contract({
	component: "DocPage",
	message: PagePageMessage,
	id: (props: PagePageProps) => `doc-workspace-page:${props.id}`,
	label: (_model: PagePageModel, props) => `Page ${props.id}`,
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, panel: Schema.NullOr(Schema.String), sharing: Schema.Boolean }),
		from: (model, props) => ({ page: props.id, panel: model.panel, sharing: model.sharing }),
	},
	actions: {
		EditedTitle: { description: "Rename the page" },
		ToggledPanel: { description: "Show or hide a side panel: comments, history or analytics" },
		PostedComment: { description: "Reply on a comment thread by its id; request is any unique string" },
		ResolvedThread: { description: "Resolve or reopen a comment thread by its id" },
		ToggledShare: { description: "Open or close the share dialog" },
		RequestedVerify: { description: "Verify the page until an ISO time, or with no end (null)" },
		RequestedRestoreVersion: { description: "Restore the page to a saved version by its id", consequential: true, reversible: true },
		PickedTemplate: { description: "Fill an empty page from a template: meeting, spec, postmortem, how-to or decision" },
	},
})

const closedPanel = { panel: null, active: null, draft: null } as const

export const PagePageNoDeps = Html.component({
	name: "DocPage",
	props: PagePageProps,
	model: PagePageModel,
	message: PagePageMessage,
	reads: { locale: localeSource },
	queries: {
		detail: { query: GetPage, args: ({ props }) => ({ id: props.id }) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
	restore: (model) => ({ ...model, draft: null, outcomes: [], sharing: false }),
}).make({
	init: ($) => $.set({ panel: null, active: null, draft: null, outcomes: [], sharing: false, title: null, body: null, unsaved: false, edits: 0, restored: 0, commentAsked: 0 })
		.run(ViewPage.make({ id: $.props.id })),
	subscriptions: ($) => [
		PageAgent($),
		// autosave while something is unsaved; `edits` in the key makes it a debounce
		$.model.unsaved && Subscription.make("DocPage/autosave", $.model.edits, () =>
			Stream.fromEffect(Effect.as(Effect.sleep("500 millis"), PagePageMessage.RequestedSave()))),
	],
	update: {
		ClickedRetry: ($) => $.run(ReloadDocs.make()),
		EditedTitle: ($, { title }) => $.evolve({ title, unsaved: true, edits: (n) => n + 1 }),
		RequestedSave: ($) => ($.model.unsaved ? $.evolve({ unsaved: false }).run(EditPage.make({ id: $.props.id, patch: unsavedPatch($.model) })) : $.model),
		PickedIcon: ($, { icon }) => $.run(EditPage.make({ id: $.props.id, patch: { icon } })),
		PickedCover: ($, { cover }) => $.run(EditPage.make({ id: $.props.id, patch: { cover } })),
		EditedBody: ($, { blocks }) => $.evolve({ body: blocks, unsaved: true, edits: (n) => n + 1 }),
		PickedEditorCommand: ($, { command, block }) => (command === "database" ? $.run(CreateCollection.make({ block })) : $.model),
		CreatedCollection: ($, { block, embed }) => {
			const shown = $.model.body ?? (AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.page.blocks : null)
			if (shown === null) return $.model
			// ids from the collection's, so the update stays pure
			let n = 0
			const { blocks } = insertDatabase(shown, block, embed, () => `${embed.id}-b${n++}`)
			return $.evolve({ body: blocks, unsaved: true, edits: (e) => e + 1 })
		},
		OpenedMention: ($, { page }) => $.run(push(page)),
		BreadcrumbOpened: ($, { page }) => $.run(push(page)),
		OpenedWikiPage: ($, { page }) => $.run(push(page)),
		PickedTemplate: ($, { template }) => {
			const found = pageTemplates.find((t) => t.id === template)
			const detail = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value : null
			if (found === undefined || detail === null) return $.model
			const title = ($.model.title ?? detail.page.title) === "" ? found.label : null
			return $.evolve({ body: templateBlocks(found, $.props.id), ...(title === null ? {} : { title }), unsaved: true, edits: (n) => n + 1, restored: (n) => n + 1 })
				.run(EditPage.make({ id: $.props.id, patch: { blocks: templateBlocks(found, $.props.id), ...(title === null ? {} : { title }), ...(detail.page.icon === undefined ? { icon: found.icon } : {}) } }))
		},
		ClickedFavorite: ($) => {
			const favorites = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value.favorites : []
			return $.run(FavoriteThisPage.make({ page: $.props.id, favorite: !favorites.includes($.props.id) }))
		},
		PickedPageMenu: ($, { value }) => {
			if (value === "copy-link") return $.run(CopyLink.make({ text: pageLink($.props.id) }))
			if (value === "share") return $.evolve({ sharing: true })
			if (value === "favorite") {
				const favorites = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value.favorites : []
				return $.run(FavoriteThisPage.make({ page: $.props.id, favorite: !favorites.includes($.props.id) }))
			}
			if (value === "wiki" || value === "unwiki") return $.run(SetWiki.make({ page: $.props.id, wiki: value === "wiki" }))
			if (value === "history" || value === "analytics" || value === "comments") return $.evolve({ ...closedPanel, panel: value })
			// the sidebar's tree had the only way to duplicate or trash a page; a host frame draws no tree
			if (value === "duplicate") return $.run(DuplicatePage.make({ page: $.props.id }))
			if (value === "trash") return $.run(TrashPage.make({ page: $.props.id }).pipe(
				Command.map((message) => PagePageMessage.TrashedPage({ next: PagesSidebarMessage.is("SucceededTrashPage")(message) ? message.next : null })),
			))
			return $.model
		},
		TrashedPage: ($, { next }) => $.run(next === null ? Router.push(DocWorkspaceRoute, DocWorkspaceRoute.Home()).pipe(Command.asNoop) : push(next)),
		ToggledPanel: ($, { panel }) => $.evolve({ ...closedPanel, panel: $.model.panel === panel ? null : panel }),
		ClickedClosePanel: ($) => $.evolve(closedPanel),
		RequestedRestoreVersion: ($, { version }) =>
			// what's typed but unsaved is in the version history too once the restore lands
			$.evolve({ title: null, body: null, unsaved: false, restored: (n) => n + 1 })
				.run(RestoreVersion.make({ page: $.props.id, version })),
		RequestedVerify: ($, { until }) => $.run(VerifyPage.make({ page: $.props.id, until, remove: false, at: $.props.now })),
		RequestedUnverify: ($) => $.run(VerifyPage.make({ page: $.props.id, until: null, remove: true, at: $.props.now })),
		RequestedOwner: ($, { person }) => $.run(SetOwner.make({ page: $.props.id, owner: person })),
		AskedToComment: ($, { range, text }) => $.evolve({ draft: { range, quote: text }, panel: "comments", active: null, commentAsked: (n) => n + 1 }),
		OpenedComment: ($, { comment }) => $.evolve({ active: comment, panel: "comments", draft: null }),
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
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => null)
		const tree = workspace?.pages ?? []
		const favorite = workspace?.favorites.includes(id) === true
		const detail = h.queries.detail
		const loaded = AsyncResult.isSuccess(detail) ? detail.value : null
		const threads = loaded?.threads ?? []
		const open = threads.filter((t) => t.resolved !== true)
		const wiki = loaded?.page.kind === "wiki"
		const panelButton = (panel: "comments" | "history" | "analytics", label: string, icon: "comment" | "clock" | "chart", extra: string | false = false, hideNarrow = false) =>
			h.button.attrs({
				type: "button", "aria-pressed": `${model.panel === panel}`, "aria-label": label, title: label,
				...sx(styles.iconButton, model.panel === panel && styles.iconButtonOn, hideNarrow && styles.hideNarrow),
			}).on("click", PagePageMessage.ToggledPanel({ panel })).children(icon === "comment" ? Glyph(h, commentIcon) : FrameIcon(h, icon, 16), extra)
		const bar = h.header.attrs(sx(styles.bar)).children(
			h.div.attrs(sx(styles.barLeft)).children(
				SidebarButton(h, { sidebarId: SIDEBAR, label: "Show navigation" }),
				tree.some((p) => p.id === id) && Breadcrumbs(h, {
					props: { trail: trailOf(tree, id), max: 3 },
					onEmit: { RequestedOpen: ({ id }) => PagePageMessage.BreadcrumbOpened({ page: id }) },
				}),
			),
			loaded !== null && h.div.attrs(sx(styles.barRight)).children(
				h.span.attrs(sx(styles.edited)).children(`Edited ${since(loaded.editedAt, now, localeOf(h, undefined) ?? "en-US")}`),
				// on a phone, Share and the star move into the ••• menu, so the page's name keeps its room
				h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), styles.hideNarrow) })
					.on("click", PagePageMessage.ToggledShare({ open: true })).children("Share"),
				panelButton("comments", `Comments, ${open.length} open`, "comment", open.length > 0 && String(open.length)),
				panelButton("history", "Page history", "clock", false, true),
				panelButton("analytics", "Page analytics", "chart", false, true),
				h.button.attrs({ type: "button", "aria-pressed": `${favorite}`, "aria-label": favorite ? "Remove from favorites" : "Add to favorites", title: favorite ? "Remove from favorites" : "Add to favorites",
					...sx(styles.iconButton, favorite && styles.starOn, styles.hideNarrow) })
					.on("click", PagePageMessage.ClickedFavorite())
					.children(h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 24 24", fill: favorite ? "currentColor" : "none", stroke: "currentColor", "stroke-width": "1.7", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w170) })
						.children(h.path.attr("d", "m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"))),
				Menu(h, {
					key: "page-menu",
					props: {
						label: "More actions", iconOnly: true, emphasis: "ghost", size: "sm", align: "end",
						entries: [
							{ _tag: "Item", value: "share", label: "Share…" },
							{ _tag: "Item", value: "favorite", label: favorite ? "Remove from favorites" : "Add to favorites" },
							{ _tag: "Item", value: "copy-link", label: "Copy link" },
							{ _tag: "Item", value: wiki ? "unwiki" : "wiki", label: wiki ? "Turn into a regular page" : "Turn into wiki" },
							{ _tag: "Separator" },
							{ _tag: "Item", value: "history", label: "Page history" },
							{ _tag: "Item", value: "analytics", label: "Page analytics" },
							{ _tag: "Separator" },
							{ _tag: "Item", value: "duplicate", label: "Duplicate" },
							{ _tag: "Item", value: "trash", label: "Move to trash" },
						],
					},
					onEmit: only({ RequestedPick: ({ value }) => PagePageMessage.PickedPageMenu({ value }) }),
				}),
			),
		)
		if (loaded === null) {
			return h.div.attrs(sx(frame.page)).children(bar, h.div.attrs(sx(frame.scroll)).children(AsyncResult.isFailure(detail) && Option.exists(AsyncResult.error(detail), (e) => e._tag === "PageNotFound")
				? EmptyState(h, { headingLevel: 2, title: "This page doesn’t exist", hint: "It may have moved to the trash, or the link is mistyped.",
					actions: [h.a.attrs({ href: homeHref() }).children("Go to the wiki")] })
				: QueryView(h, detail, {
					label: "Loading page",
					fill: true,
					loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading page", shape: "text", count: 8 })),
					copy: { Unreachable: "Couldn’t load this page." },
					retry: PagePageMessage.ClickedRetry(),
					ready: () => null,
				})))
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
		const headings = page.blocks.filter((b) => (b.type === "heading1" || b.type === "heading2" || b.type === "heading3") && plainText(b.content).trim() !== "")
		const teamspace = workspace?.teamspaces.find((t) => t.page === page.id)
		const inTeamspace = workspace === null ? undefined : teamspaceOf({ tree: workspace.pages, teamspaces: workspace.teamspaces }, page.id)
		const empty = page.blocks.length === 0 || (page.blocks.length === 1 && plainText(page.blocks[0]!.content).trim() === "" && page.blocks[0]!.type === "paragraph")
		const panelTitle = model.panel === "history" ? "Page history" : model.panel === "analytics" ? "Page analytics"
			: model.draft !== null ? "New comment" : model.active !== null ? "Discussion" : "Comments"
		return h.div.attrs(sx(frame.page)).children(
			bar,
			h.div.attrs(sx(styles.split)).children(h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).onMount(SavePageOnLeave({ id: page.id, title: page.title, patch: model.unsaved ? unsavedPatch(model) : null })).children(
				h.article.key(page.id).attrs(sx(styles.doc)).onMount(StartWriting({ start: loaded.page.blocks.length > 0 ? "none" : loaded.page.title === "" ? "title" : "body" })).children(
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
							RequestedIcon: ({ icon }) => PagePageMessage.PickedIcon({ icon }),
							RequestedCover: ({ cover }) => PagePageMessage.PickedCover({ cover }),
						},
					}),
					h.div.attrs(sx(styles.row)).children(
						h.div.attrs(sx(...pageColumn(), styles.column)).onMount(RevealBlock({ block: h.props.block ?? "", restored: model.restored })).children(
							(wiki || page.verification !== undefined) && VerifiedBadge(h, {
								key: page.id,
								props: { page: page.id, owner: page.owner ?? page.author ?? me.id, now, ...(page.verification === undefined ? {} : { verification: page.verification }) },
								onEmit: {
									RequestedVerify: ({ until }) => PagePageMessage.RequestedVerify({ until }),
									RequestedUnverify: () => PagePageMessage.RequestedUnverify(),
									RequestedOwner: ({ person }) => PagePageMessage.RequestedOwner({ person }),
								},
							}),
							teamspace !== undefined && h.div.attrs({ role: "group", "aria-label": `${teamspace.name} teamspace`, ...sx(styles.teamspace) }).children(
								h.div.attrs(sx(styles.teamspaceText)).children(
									h.span.children(teamspace.description),
									h.span.attrs(sx(styles.teamspaceMeta)).children(
										`${formatCount(teamspace.members.length, "member")} · ${accessOptions.find((a) => a.value === teamspace.access)?.label ?? ""} teamspace`),
								),
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.faces) }).children(teamspace.members.slice(0, 5).map((m) =>
									h.span.key(m.person).attrs(sx(styles.face)).children(Avatar(h, { id: m.person, name: nameOf(m.person), size: "xs", decorative: true })))),
								h.a.attrs({ href: teamspaceHref(teamspace.id), ...sx(...buttonStyle({ size: "sm" })) }).children("Members and permissions"),
							),
							Editor(h, {
								key: `${page.id}:${model.restored}`,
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
									emptyPlaceholder: "Write something, press ‘/’ for blocks, or ‘@’ to mention…",
								},
								onEmit: only({
									RequestedChange: ({ blocks }) => PagePageMessage.EditedBody({ blocks }),
									RequestedPickCommand: ({ command, block }) => PagePageMessage.PickedEditorCommand({ command, block }),
									RequestedAction: ({ action, range, text }) => (action === "comment" ? PagePageMessage.AskedToComment({ range, text }) : undefined),
									RequestedOpenMention: ({ mention }) => (mention.kind === "page" ? PagePageMessage.OpenedMention({ page: mention.id }) : undefined),
									RequestedOpenComment: ({ comment }) => PagePageMessage.OpenedComment({ comment }),
									Blurred: () => PagePageMessage.RequestedSave(),
								}),
								slots: {
									databases: databases.map((block) => {
										const collection = block.embed!.id
										const found = collections[collection] ?? { title: block.embed!.title, items: [], view: "all" }
										const schema = schemaOf(found)
										const view = schema.views.find((v) => v.id === found.view) ?? schema.views[0]!
										const items = view.id === "mine" ? found.items.filter((i) => i.values["owner"] === me.id) : found.items
										return InlineDatabase(h, {
											key: block.id,
											props: { block: block.id, title: found.title, views: schema.views, view: view.id, count: items.length, create: schema.create },
											onEmit: only({
												RequestedView: ({ view }) => PagePageMessage.PickedDatabaseView({ collection, view }),
												RequestedTitle: ({ title }) => PagePageMessage.RenamedDatabase({ collection, title }),
												RequestedCreate: () => PagePageMessage.AddedRecord({ collection }),
											}),
											slots: {
												view: view.layout === "board"
													? Board(h, {
														key: `${block.id}:board`,
														props: {
															label: found.title,
															agentId: `doc-workspace-board:${block.id}`,
															columnWidth: "narrow",
															records: items,
															fields: schema.fields,
															view: { layout: "board", groupBy: schema.groupBy },
															card: schema.card.map((key) => ({ key })),
															create: schema.create,
														},
														onEmit: only({
															RequestedEdit: ({ item, key, value }) => PagePageMessage.EditedRecord({ collection, item, key, value }),
															RequestedCreate: () => PagePageMessage.AddedRecord({ collection }),
														}),
													})
													: h.div
														.attrs(sx(styles.stage, styles.height(`${Math.max(3, items.length + 1) * 37 + 46}px`)))
														.children(
															DataGrid(h, {
																key: `${block.id}:${view.id}`,
																props: {
																	label: found.title,
																	agentId: `doc-workspace-table:${block.id}:${view.id}`,
																	records: items,
																	fields: schema.fields,
																	view: schema.view,
																	title: { label: schema.title, width: 260 },
																	selectable: false,
																	resizable: true,
																	rowHeight: 37,
																},
																onEmit: only({
																	RequestedEdit: ({ item, key, value }) => PagePageMessage.EditedRecord({ collection, item, key, value }),
																	RequestedCreate: () => PagePageMessage.AddedRecord({ collection }),
																}),
															}),
														),
											},
										})
									}),
								},
							}),
							empty && h.div.attrs(sx(styles.templates)).children(
								h.p.attrs(sx(styles.templatesHint)).children("Start from a template"),
								h.ul.attrs({ "aria-label": "Templates", ...sx(styles.templateList) }).children(pageTemplates.map((t) => h.li.key(t.id).children(
									h.button.attrs({ type: "button", title: t.description, ...sx(styles.template) }).on("click", PagePageMessage.PickedTemplate({ template: t.id }))
										.children(h.span.attrs({ "aria-hidden": "true" }).children(t.icon), t.label),
								))),
							),
							wiki && workspace !== null && WikiIndex(h, {
								wiki: page.id, workspace, everywhere: page.id === homePage, now,
								onOpen: (target) => PagePageMessage.OpenedWikiPage({ page: target }),
							}),
							LinkedFrom(h, page.id, loaded.linkedFrom),
						),
						headings.length >= 3 && h.nav.attrs({ "aria-label": "On this page", ...sx(styles.toc) }).children(
							h.h2.attrs(sx(styles.tocTitle)).children("On this page"),
							h.ul.attrs(sx(styles.tocList)).children(headings.map((b) => h.li.key(b.id).children(
								h.a.attrs({ href: pageHref(page.id, b.id), ...sx(styles.tocLink, b.type === "heading2" && styles.toc2, b.type === "heading3" && styles.toc3) })
									.children(plainText(b.content)),
							))),
						),
					),
				),
				)),
				model.panel !== null &&
					h.aside.attrs({ "aria-label": panelTitle, ...sx(styles.panel) }).onMount(FocusCommentBox({ asked: model.draft === null ? 0 : model.commentAsked })).children(
						h.div.attrs(sx(styles.panelHead)).children(
							h.h2.attrs(sx(styles.panelTitle)).children(panelTitle),
							h.button
								.attrs({ type: "button", "aria-label": `Close ${panelTitle.toLowerCase()}`, ...sx(styles.iconButton) })
								.on("click", PagePageMessage.ClickedClosePanel())
								.children(FrameIcon(h, "close", 15)),
						),
						model.panel === "history" && PageHistory(h, {
							key: page.id,
							props: { page: page.id, now },
							onEmit: { RequestedRestore: ({ version }) => PagePageMessage.RequestedRestoreVersion({ version }) },
						}),
						model.panel === "analytics" && PageAnalyticsPanel(h, { key: page.id, props: { page: page.id, now } }),
						model.panel === "comments" && [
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
								onEmit: only({
									RequestedPost: ({ request, thread, body }) => PagePageMessage.PostedComment({ request, thread, body }),
									RequestedEdit: ({ comment, body }) => PagePageMessage.EditedComment({ comment, body }),
									RequestedDelete: ({ comment }) => PagePageMessage.DeletedComment({ comment }),
									RequestedResolve: ({ thread, resolved }) => PagePageMessage.ResolvedThread({ thread, resolved }),
								}),
							}),
							model.draft === null && threads.length === 0 && h.p.attrs(sx(styles.empty)).children("Select text and choose Comment to start a discussion."),
						],
					),
			),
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
							{ value: "workspace", label: `Everyone at ${company}`, description: inTeamspace === undefined ? "Anyone in the workspace can comment" : `Anyone in the workspace can comment; ${inTeamspace.name} members follow the teamspace’s role` },
						],
					},
				},
				onEmit: only({
					RequestedRole: ({ id, role }) => PagePageMessage.ChangedShareRole({ id, role }),
					RequestedRemove: ({ id }) => PagePageMessage.RemovedShareEntry({ id }),
					RequestedGeneral: ({ value }) => PagePageMessage.ChangedGeneralAccess({ value }),
					RequestedClose: () => PagePageMessage.ToggledShare({ open: false }),
				}),
			}),
		)
	},
})

/** The page with its queries and Commands, over the root's `Docs`. */
export const PagePage = PagePageNoDeps.pipe(Component.provide(
	Layer.mergeAll(
		GetPage.layer, GetWorkspace.layer, EditPage.layer, ViewPage.layer, CreateCollection.layer, AddDatabase.layer, EditCollection.layer, AddRecord.layer, EditRecord.layer,
		PostComment.layer, EditComment.layer, DeleteComment.layer, ResolveThread.layer, ChangeSharing.layer,
		VerifyPage.layer, SetOwner.layer, SetWiki.layer, RestoreVersion.layer, FavoriteThisPage.layer, DuplicatePage.layer, TrashPage.layer,
	).pipe(Layer.provide(DocsLive)),
))
