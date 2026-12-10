import { Command, Component, Mount, Router, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Avatar } from "../../../../Avatar.ts"
import { Button, buttonStyle } from "../../../../Button.ts"
import { FormField, Input } from "../../../../FormControls.ts"
import { PreviewLink } from "../../queries/Settings.ts"
import { LINK } from "../../domain/Previews.ts"
import { accepted, Outcome, pending } from "../../../../domain/Outcome.ts"
import { Block, blockPrint, Embed, insertBlocks, insertDatabase, insertEmbed, mergeBlocks, othersIn, plainText, Range, storedFile, storedImage, followQuote } from "../../../../Blocks.ts"
import { writesBelow, writingActionsFor, writingKeepOptions } from "../../../../domain/Writing.ts"
import { answeredWriter, askWriter, keptWriting, openWriter, revealWords, stopWriter, Writer, WRITER, writerText } from "../../domain/Writer.ts"
import { SidebarButton } from "../../../../AppShell.ts"
import { Breadcrumbs } from "../../../../Breadcrumbs.ts"
import { Editor, type MentionOption } from "../../../../Editor.ts"
import { unsentBlocks } from "../../../../EditorMount.ts"
import { pageColumn, PageTitle } from "../../../../PageTitle.ts"
import { trailOf, type TreePage } from "../../../../PageTree.ts"
import { showToast, ToastProvider } from "../../../../Toast.ts"
import { AccessRequest } from "../../../../AccessRequest.ts"
import { Dialog, DialogBody } from "../../../../Dialog.ts"
import { PublicLink } from "../../../../PublicLink.ts"
import { QueryView } from "../../../../QueryView.ts"
import { Skeleton, SkeletonGroup } from "../../../../Skeleton.ts"
import { Menu } from "../../../../Menu.ts"
import { sx } from "../../../../Sx.ts"
import { tint } from "../../../../tints.stylex.ts"
import { color, corner, density, elevation, family, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { editor } from "../../../../editor.stylex.ts"
import { since } from "../../../shared/clock.ts"
import { frame, FrameIcon } from "../../../../AppFrame.ts"
import { SaveOnLeave } from "../../../shared/leave.ts"
import { blockHeight, Database, DatabaseLoading } from "../../components/DatabaseLazy.ts"
import { LinkedFrom } from "../../components/LinkedFrom.ts"
import { VerifiedBadge } from "../../components/VerifiedBadge.ts"
import { WikiIndex } from "../../components/WikiIndex.ts"
import { pathOf, teamspaceOf } from "../../domain/Brain.ts"
import {
	accessOptions,
	homePage,
	me,
	nameOf,
	NewComment,
	type PageDetail,
	pageFields,
	generalAccess,
	pageLink,
	PagePatch,
	publicLink,
	requestRoles,
	PagesTag,
	people,
	roles,
	TreeTag,
	MOVED_BLOCKS,
	moveTargetsFor,
	fieldsOf,
	shareCandidates,
	plainStyle,
	pageTrail,
} from "../../domain/Doc.ts"
import { ButtonStep } from "../../../../domain/BlockButton.ts"
import { pageTemplates, templateBlocks } from "../../domain/Templates.ts"
import { GetDatabase } from "../../queries/GetDatabase.ts"
import { GetMyRequest } from "../../queries/GetMyRequest.ts"
import { GetNotify } from "../../queries/GetNotify.ts"
import { ownLevel, watchChoices, WatchLevel } from "../../domain/Notify.ts"
import { GetPage } from "../../queries/GetPage.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { DuplicatePage, ExportPage } from "../../components/PagesSidebar.ts"
import { databaseHref, DocWorkspaceRoute, homeHref, pageHref, pageRoute, SIDEBAR, teamspaceHref } from "../../routes.ts"
import { Docs, DocsLive } from "../../services/Docs.ts"
import { addUpload, cancelUpload, changeUpload, editorUploads, PageUpload, retryUpload, SendFile, SendStep, STOPPED } from "../../services/Files.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { iconStroke } from "../../../../IconStroke.ts"
import { only } from "../../../../Emit.ts"
import { TitleDrafts, TitleDraftsMessage } from "../../components/TitleDrafts.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { AddRecord, ApplyRowTemplate, buttonRowOf, ChangeSharing, DeleteComment, pressButton, EditCollection, EditComment, EditPage, EditRecord, FillAi, GenerateRow, ImportRows, SetRowDefault, MoveBlocks, SetProperty, PostComment, PublishPage, RequestAccess, ResolveThread, SetNotify, SubmitForm, TrashPage, VerifyPage, ViewPage, WriteWithAi, DecideChange, SettleSuggestion, SetPageStyle } from "../../writes.ts"

// `/pages/:id` (and `/`, the company wiki): one page. A cover, an icon, a big title and, for a page
// that is a record, its properties; a wiki page's owner and verification; then blocks you move with
// their handles, `/` to insert anything, `@` to mention a person or a page, databases, and comments
// on a range of the text. An empty page offers templates. Long pages get a table of contents, wiki
// pages list their pages, and every page lists the pages that link to it. The top bar holds the
// breadcrumb, Share, comments, history, analytics and the star; Publish to web puts the page and the
// pages under it on a public link. `?block=` opens the page scrolled to that block, as a citation
// or a backlink does. A page the person can't open offers to ask for access.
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
	/** "Move to" in the block menu: the blocks left this page for page `to` */
	MovedBlocks: { to: Schema.String, blocks: Schema.Array(Block) },
	/** a button block in the body was pressed: the rows it adds */
	PressedButton: { steps: Schema.Array(ButtonStep) },
	/** a picture or another file pasted, dropped or chosen in the body: `preview` is the browser's copy of it */
	AddedFile: { block: Schema.String, name: Schema.String, size: Schema.Number, type: Schema.String, preview: Schema.String },
	/** a file's upload went a step further: on its way, stored, or stopped */
	SentFile: { block: Schema.String, step: SendStep },
	CanceledUpload: { block: Schema.String },
	RetriedUpload: { block: Schema.String },
	/** a click on a card, or Mod+click on a link in the text */
	OpenedLink: { href: Schema.String },
	/** the picture is stored: `src` replaces its preview */
	StoredPicture: { block: Schema.String, src: Schema.String },
	/** typing paused, or focus left the body: save what changed */
	RequestedSave: {},
	PickedEditorCommand: { command: Schema.String, block: Schema.String },
	/** Ask AI on the picked text (`picked`), or on an empty line from `/` */
	OpenedWriter: { range: Range, text: Schema.String, picked: Schema.Boolean },
	AskedWriter: { prompt: Schema.String, preset: Schema.NullOr(Schema.String) },
	WroteAnswer: { run: Schema.Number, answer: Schema.String },
	RevealedWords: { run: Schema.Number },
	StoppedWriter: {},
	KeptWriting: { option: Schema.String },
	ClosedWriter: {},
	/** a suggested change taken or turned down, or all of a suggestion's at once */
	DecidedChange: { suggestion: Schema.String, index: Schema.Number, how: Schema.Literals(["accept", "reject"]), force: Schema.Boolean },
	SettledSuggestion: { suggestion: Schema.String, how: Schema.Literals(["accept", "reject"]) },
	FoundConflict: { conflict: Schema.NullOr(Schema.String) },
	/** the database asked for in the body exists: its block goes after `block` */
	CreatedCollection: { block: Schema.String, embed: Embed },
	OpenedMention: { page: Schema.String },
	BreadcrumbOpened: { page: Schema.String },
	PickedTemplate: { template: Schema.String },
	/** a row's page: one of its database's row templates */
	PickedRowTemplate: { template: Schema.String },
	PickedWhiteboard: {},
	ClickedFavorite: {},
	PickedPageMenu: { value: Schema.String },
	TrashedPage: { next: Schema.NullOr(Schema.String) },
	FailedExport: { reason: Schema.String },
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
	// sharing
	ToggledShare: { open: Schema.Boolean },
	ChangedShareRole: { id: Schema.String, role: Schema.String },
	RemovedShareEntry: { id: Schema.String },
	ChangedGeneralAccess: { value: Schema.String },
	/** members by id, or email addresses, given a role on the page */
	AddedShare: { ids: Schema.Array(Schema.String), role: Schema.String },
	// the web
	ToggledPublish: { open: Schema.Boolean },
	EditedLink: { link: Schema.String },
	SubmittedLink: {},
	ClosedLink: {},
	GotLink: { block: Schema.String, embed: Embed },
	RefusedLink: { reason: Schema.String },
	RequestedPublish: { published: Schema.Boolean, indexing: Schema.Boolean },
	// a page the person can't open
	RequestedAccess: { role: Schema.String, note: Schema.String },
	/** how loudly the person hears about this page: a level, or "inherit" to follow the workspace */
	PickedNotify: { level: Schema.String },
	PickedStyle: { font: Schema.optional(Schema.String), small: Schema.optional(Schema.Boolean), wide: Schema.optional(Schema.Boolean) },
})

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

// The side panels and the share dialog load after the page draws, not with it: Share once it's
// placed (closed), the panels once the page mounts, so each opens without a wait.
const Comments = Component.lazy("Comments", () => import("../../../../Comments.ts").then((module) => module.Comments))
const Share = Component.lazy("Share", () => import("../../../../Share.ts").then((module) => module.Share))
const PageHistory = Component.lazy("PageHistory", () => import("../../components/PagePanels.ts").then((module) => module.PageHistory))
const PageAnalyticsPanel = Component.lazy("PageAnalyticsPanel", () => import("../../components/PagePanels.ts").then((module) => module.PageAnalyticsPanel))
// Ask AI loads with the panels, so the first pick of it opens at once
const SuggestedEdits = Component.lazy("SuggestedEdits", () => import("../../../../SuggestedEdits.ts").then((module) => module.SuggestedEdits))
const InlineAi = Component.lazy("InlineAi", () => import("../../../../InlineAi.ts").then((module) => module.InlineAi))
// A whiteboard page draws on the canvas, which text pages never load; it loads with the panels
const Whiteboard = Component.lazy("Whiteboard", () => import("../../components/Whiteboard.ts").then((module) => module.Whiteboard))
const LoadPanels = Mount.make("DocPage/LoadPanels", {}, () =>
	Effect.promise(() => Promise.all([Comments.preload(), PageHistory.preload(), PageAnalyticsPanel.preload(), InlineAi.preload(), Whiteboard.preload()])).pipe(Effect.as(Component.noop)))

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
					[{ backgroundColor: tint.cautionStrong }, { backgroundColor: tint.cautionStrong, offset: 0.6 }, { backgroundColor: "transparent" }],
					{ duration: 2400, easing: "ease-out" },
				)
			},
		))),
		Stream.drain,
	))

/** The `/` command that makes a linked view of a database, before its id. */
const LINKED = "linked:"
/** The `/` command that places a synced block, before its id. */
const SYNCED = "synced:"

export class CreateCollection extends Command.Service<CreateCollection>()("doc-workspace/CreateCollection", {
	/** `source`: a linked view of that database */
	args: { block: Schema.String, source: Schema.NullOr(Schema.String) },
	success: PagePageMessage,
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ block, source }) =>
		Effect.map(docs.createCollection(source ?? undefined), (embed) => PagePageMessage.CreatedCollection({ block, embed }))))
}

export class AddDatabase extends Command.Service<AddDatabase>()("doc-workspace/AddDatabase", {
	args: { page: Schema.String, block: Schema.String },
	mode: "queue",
	invalidates: () => [PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page, block }) => Effect.ignore(docs.addDatabase(page, block))))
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
// Ask AI's card loads the first time someone opens it
// suggested edits load with the first page that has some

/** An answer shows a few words at a time, as a model's stream would. */
const RevealWords = Command.make("doc-workspace/RevealWords", { args: { run: Schema.Number } }, ({ run }) =>
	Effect.as(Effect.sleep("40 millis"), PagePageMessage.RevealedWords({ run })))

const CopyLink = Command.make("doc-workspace/CopyLink", { args: { text: Schema.String } }, ({ text }) =>
	Effect.tryPromise(() => navigator.clipboard.writeText(text)).pipe(Effect.ignore, Effect.as(Component.noop)))

/** Keeps a pasted picture with the page: read into a data address, which outlives the browser's preview. */
const StorePicture = Command.make("doc-workspace/StorePicture", { args: { block: Schema.String, preview: Schema.String } }, ({ block, preview }) =>
	Effect.tryPromise(async () => {
		const blob = await (await fetch(preview)).blob()
		return await new Promise<string>((resolve, reject) => {
			const reader = new FileReader()
			reader.onload = () => resolve(String(reader.result))
			reader.onerror = () => reject(reader.error)
			reader.readAsDataURL(blob)
		})
	}).pipe(
		Effect.map((src) => PagePageMessage.StoredPicture({ block, src })),
		Effect.orElseSucceed(() => PagePageMessage.StoredPicture({ block, src: preview })),
	))

/** Sends a file to storage; each step comes back as `SentFile`. */
const send = (block: string, size: number, preview: string) =>
	SendFile.make({ block, size, preview }).pipe(Command.map((step) => PagePageMessage.SentFile({ block, step })))

/** Opens a stored file in a new tab. */
const OpenFile = Command.make("doc-workspace/OpenFile", { args: { href: Schema.String } }, ({ href }) =>
	Effect.sync(() => void window.open(href, "_blank", "noopener")).pipe(Effect.as(Component.noop)))

const editorId = (page: string) => `page-body-${page}`
const push = (id: string, block?: string | null) => Router.push(DocWorkspaceRoute, pageRoute(id, block)).pipe(Command.asNoop)

// made once per page tree, not on every keystroke's render
const mentionsFor = new WeakMap<ReadonlyArray<TreePage>, ReadonlyArray<MentionOption>>()
const mentionOptions = (pages: ReadonlyArray<TreePage>): ReadonlyArray<MentionOption> => {
	const known = mentionsFor.get(pages)
	if (known !== undefined) return known
	// one index for every page's path: a map per page made opening a page in a 2,000-page tree cost 400ms
	const byId = new Map(pages.map((p) => [p.id, p]))
	const made: ReadonlyArray<MentionOption> = [
		...people.map((a) => ({ kind: a.kind === "agent" ? "agent" : "person", id: a.id, label: a.name })),
		...pages.map((pg) => ({ kind: "page", id: pg.id, label: pg.title || "Untitled", href: pageHref(pg.id), ...(pg.icon === undefined ? {} : { icon: pg.icon }), detail: pathOf(pages, pg.id, byId) || "Page" })),
	]
	mentionsFor.set(pages, made)
	return made
}

const wide = "@container (min-width: 1180px)"
const narrow = "@container (max-width: 560px)"

/** A full-width page's column, in pixels. */
const WIDE = 1200

/** Small text: the page's body a size down. */
const smallText = stylex.createTheme(editor, { body: "14px", bodyCompact: "13px", lineHeight: "1.5", h1: "1.875em", h2: "1.5em", h3: "1.25em", indent: "1.625em", gap: "2px", marker: "1.625em" })

const styles = stylex.create({
	writerFailed: { margin: 0, padding: space.md, borderRadius: corner.popover, backgroundColor: color.overlay, boxShadow: elevation.menu, color: color.danger, fontSize: font.sm },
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
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, fontFamily: "inherit", fontSize: font.sm, fontWeight: weight.medium, fontVariantNumeric: "tabular-nums", cursor: "pointer",
		transform: { default: null, ":active": `scale(${motion.press})` }, transitionProperty: "transform, background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	hideNarrow: { display: { default: "inline-flex", [narrow]: "none" } },
	iconButtonOn: { backgroundColor: color.selected, color: color.fg },
	webOn: { color: color.accent },
	locked: { display: "flex", flexDirection: "column", alignItems: "center", gap: space.md, paddingBlock: space.xxl, paddingInline: space.xl },
	starOn: { color: color.caution },
	body: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", alignItems: "start", minWidth: 0, minHeight: "100%" },
	split: { position: "relative", display: "flex", flexGrow: 1, minHeight: 0, minWidth: 0 },
	doc: { minWidth: 0, paddingBottom: 120 },
	row: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr)", [wide]: "minmax(0, 1fr) minmax(0, 832px) minmax(0, 1fr)" }, alignItems: "start" },
	column: { gridColumn: { default: "1", [wide]: "2" }, paddingTop: space.md },
	// a page's own style: its typeface, and the whole width with the outline still beside it
	serif: { fontFamily: family.serif },
	mono: { fontFamily: family.mono },
	// full width: the title and the body share one wide column, and the outline steps aside
	wideRow: { gridTemplateColumns: "minmax(0, 1fr)" },
	wideColumn: { gridColumn: "1" },
	toc: {
		display: { default: "none", [wide]: "block" }, gridColumn: "3", position: "sticky", top: space.xxl, alignSelf: "start",
		maxWidth: 220, paddingTop: space.xxl, paddingInlineEnd: space.xl,
	},
	tocTitle: { margin: 0, marginBottom: space.sm, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	tocList: { display: "grid", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	tocLink: {
		display: "block", paddingBlock: space.xxs, borderRadius: `calc(${corner.control} - 2px)`, color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, fontSize: font.sm, lineHeight: 1.4,
		textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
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
	panelTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	quote: {
		margin: 0, paddingInlineStart: space.md, borderInlineStartWidth: 2, borderInlineStartStyle: "solid", borderInlineStartColor: color.caution,
		color: color.muted, fontSize: font.sm, lineHeight: 1.5,
	},
	link: {
		alignSelf: "flex-start", padding: 0, borderWidth: 0, backgroundColor: "transparent", color: color.muted, fontFamily: "inherit", fontSize: font.sm,
		textDecorationLine: "underline", textUnderlineOffset: "0.2em", cursor: "pointer",
	},
	empty: { margin: 0, color: color.faint, fontSize: font.sm },
	// a page while it loads: its title and paragraphs where they will be
	loading: { display: "grid", alignContent: "start", gap: space.xl, width: "100%", maxWidth: 720, marginInline: "auto", paddingInline: space.xl, paddingBlock: `calc(${space.xl} * 3)` },
	loadingTitle: { inlineSize: "45%" },
	templates: { display: "grid", gap: space.xs, marginTop: space.md },
	templatesHint: { margin: 0, color: color.faint, fontSize: font.sm },
	templateList: { display: "flex", flexWrap: "wrap", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	template: {
		display: "inline-flex", alignItems: "center", gap: space.sm, minHeight: { default: 32, "@media (pointer: coarse)": 44 }, paddingInline: space.md,
		borderWidth: 0, borderRadius: corner.control, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.fg, fontFamily: "inherit", fontSize: font.sm, cursor: "pointer",
		transform: { default: null, ":active": `scale(${motion.press})` }, transitionProperty: "transform, background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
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
	/** the Publish to web dialog is open */
	publishing: Schema.Boolean,
	/** a link being made a card, after `block`: the address typed so far, and why the last one wasn't */
	linking: Schema.NullOr(Schema.Struct({ block: Schema.String, link: Schema.String, problem: Schema.NullOr(Schema.String) })),
	/** what the last Publish to web change asked, for its busy label */
	publishAsk: Schema.NullOr(Schema.Literals(["make", "stop", "indexing"])),
	/** the title and body as the person is writing them; null until they change */
	title: Schema.NullOr(Schema.String),
	body: Schema.NullOr(Schema.Array(Block)),
	/** the saved blocks `body` was written on: what others save since merges in against it */
	base: Schema.NullOr(Schema.Array(Block)),
	/** prints of the blocks this page saved, so they come back as the person's own (`othersIn`) */
	sent: Schema.Array(Schema.String),
	/** the title or body changed since the last save */
	unsaved: Schema.Boolean,
	/** changes so far: each restarts the autosave's wait */
	edits: Schema.Number,
	/** a restored version, while its page refetches: the editor starts over with it */
	restored: Schema.Number,
	/** counts asks for a new comment, each of which puts the caret in the comments panel's box */
	commentAsked: Schema.Number,
	/** Ask AI: the text it works on, where the run stands and the answer, shown a few words at a time */
	writer: Schema.NullOr(Writer),
	/** files on their way to storage, each shown on its card */
	uploads: Schema.Array(PageUpload),
})
type PagePageModel = typeof PagePageModel.Type
/** what the autosave would send: the title and body as written */
const unsavedPatch = ({ title, body }: PagePageModel): PagePatch => ({ ...(title === null ? {} : { title }), ...(body === null ? {} : { blocks: body }) })

/** What others saved since the person started writing, without this page's own saves. */
/** A synced block's name in the `/` menu: its first words. */
const syncedName = (blocks: ReadonlyArray<Block>) => {
	const text = blocks.map((b) => plainText(b.content)).find((t) => t.trim() !== "")?.trim() ?? "Empty block"
	return text.length > 40 ? `${text.slice(0, 40).trimEnd()}…` : text
}

const othersOf = (model: PagePageModel, saved: ReadonlyArray<Block>) =>
	model.body === null ? saved : othersIn(saved, model.body, model.base ?? saved, new Set(model.sent))

/** The page as the person is writing it, with what others saved meanwhile merged in block by block. */
const writing = (model: PagePageModel, saved: ReadonlyArray<Block>): ReadonlyArray<Block> => {
	if (model.body === null) return saved
	// asked again for every key and every render: a long page merges once per change
	const last = lastWriting
	if (last !== null && last.body === model.body && last.base === model.base && last.saved === saved && last.sent === model.sent) return last.out
	const out = mergeBlocks(model.base ?? saved, model.body, othersOf(model, saved))
	lastWriting = { body: model.body, base: model.base, saved, sent: model.sent, out }
	return out
}
let lastWriting: {
	readonly body: ReadonlyArray<Block>
	readonly base: ReadonlyArray<Block> | null
	readonly saved: ReadonlyArray<Block>
	readonly sent: ReadonlyArray<string>
	readonly out: ReadonlyArray<Block>
} | null = null

/** A save remembers its blocks, the last few hundred, to know them when they come back. */
const MOST_SENT = 400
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
		ToggledPublish: { description: "Open or close the Publish to web dialog" },
		EditedLink: { description: "Type the address of a link to add as a card" },
		SubmittedLink: { description: "Add the typed link as a card: a connected app's preview, or a bookmark" },
		RequestedVerify: { description: "Verify the page until an ISO time, or with no end (null)" },
		RequestedRestoreVersion: { description: "Restore the page to a saved version by its id", consequential: true, reversible: true },
		PickedTemplate: { description: "Fill an empty page from a template: meeting, spec, postmortem, how-to or decision" },
		PickedRowTemplate: { description: "Fill a row's empty page from one of its database's row templates, by id" },
		PickedWhiteboard: { description: "Turn an empty page into a whiteboard: a canvas of sticky notes, shapes and arrows" },
	},
})

const closedPanel = { panel: null, active: null, draft: null } as const

/** A page while it loads, drawn at once: its title and a few paragraphs in the page's column. */
export const pageSkeleton = <M>(h: Html.H<M>) =>
	SkeletonGroup(h, { label: "Loading page", delay: false, style: styles.loading }).children(
		Skeleton(h, { text: "xxl", style: styles.loadingTitle }),
		Skeleton(h, { text: "base", lines: 3 }),
		Skeleton(h, { text: "base", lines: 4 }),
		Skeleton(h, { text: "base", lines: 2 }),
	)


export const PagePageNoDeps = Html.component({
	name: "DocPage",
	props: PagePageProps,
	model: PagePageModel,
	message: PagePageMessage,
	reads: { locale: localeSource, toast: { provider: ToastProvider, optional: true }, titles: { provider: TitleDrafts, optional: true } },
	queries: {
		detail: { query: GetPage, args: ({ props }) => ({ id: props.id }) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		request: { query: GetMyRequest, args: ({ props }) => ({ page: props.id }) },
		notify: { query: GetNotify, args: () => ({}) },
	},
	// a file being sent when the page went stopped with it: its card offers Retry
	restore: (model) => ({ ...model, draft: null, outcomes: [], sharing: false, publishing: false, linking: null, writer: null, uploads: model.uploads.map((u) => (u.failed === undefined ? { ...u, failed: STOPPED } : u)) }),
}).make({
	init: ($) => $.set({ panel: null, active: null, draft: null, outcomes: [], sharing: false, publishing: false, linking: null, publishAsk: null, title: null, body: null, base: null, sent: [], unsaved: false, edits: 0, restored: 0, commentAsked: 0, writer: null, uploads: [] })
		.run(ViewPage.make({ id: $.props.id })),
	subscriptions: ($) => [
		PageAgent($),
		// autosave while something is unsaved; `edits` in the key makes it a debounce
		$.model.unsaved && Subscription.make("DocPage/autosave", $.model.edits, () =>
			Stream.fromEffect(Effect.as(Effect.sleep("500 millis"), PagePageMessage.RequestedSave()))),
	],
	update: {
		ClickedRetry: ($) => $.run(ReloadDocs.make()),
		// the sidebar shows the title as it's typed; the save after a pause takes over from there
		EditedTitle: ($, { title }) => $.evolve({ title, unsaved: true, edits: (n) => n + 1 }).send(TitleDrafts, TitleDraftsMessage.TypedTitle({ page: $.props.id, title })),
		RequestedSave: ($) => {
			if (!$.model.unsaved) return $.model
			// what others saved since the last edit goes out with the person's words, not over them
			const saved = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.page.blocks : null
			const body = $.model.body === null || saved === null ? $.model.body : writing($.model, saved)
			const next = { ...$.model, body, base: saved ?? $.model.base, sent: body === null ? $.model.sent : [...$.model.sent, ...body.map(blockPrint)].slice(-MOST_SENT) }
			const step = $.set({ ...next, unsaved: false }).run(EditPage.make({ id: $.props.id, patch: unsavedPatch(next) }))
			return next.title === null ? step : step.send(TitleDrafts, TitleDraftsMessage.SavedTitle({ page: $.props.id }))
		},
		PickedIcon: ($, { icon }) => $.run(EditPage.make({ id: $.props.id, patch: { icon } })),
		PickedCover: ($, { cover }) => $.run(EditPage.make({ id: $.props.id, patch: { cover } })),
		EditedBody: ($, { blocks }) => {
			// the editor wrote on the merged page, so what others saved is in `blocks` now
			const saved = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.page.blocks : null
			return $.evolve({ body: blocks, base: saved === null ? $.model.base : othersOf($.model, saved), unsaved: true, edits: (n) => n + 1 })
		},
		AddedFile: ($, { block, name, size, type, preview }) =>
			type.startsWith("image/")
				? $.run(StorePicture.make({ block, preview }))
				: $.evolve({ uploads: (u) => addUpload(u, { block, name, size, type, preview }) }).run(send(block, size, preview)),
		SentFile: ($, { block, step }) => {
			const upload = $.model.uploads.find((u) => u.block === block)
			if (upload === undefined) return $.model
			if (step._tag === "Sent") return $.evolve({ uploads: (u) => changeUpload(u, block, (one) => ({ ...one, loaded: step.loaded })) })
			if (step._tag === "Failed") return $.evolve({ uploads: (u) => changeUpload(u, block, (one) => ({ ...one, failed: step.reason })) })
			const saved = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.page.blocks : null
			if (saved === null) return $.model
			// the stored file's address replaces the preview, and its card links there
			const shown = storedFile(writing($.model, saved), block, step.href, upload.type)
			return $.evolve({ body: shown, base: othersOf($.model, saved), unsaved: true, edits: (e) => e + 1, uploads: (u) => changeUpload(u, block, () => null) })
		},
		CanceledUpload: ($, { block }) => $.evolve({ uploads: (u) => changeUpload(u, block, cancelUpload) }).run(Command.interrupt(SendFile, { block })),
		RetriedUpload: ($, { block }) => {
			const upload = $.model.uploads.find((u) => u.block === block)
			return upload === undefined ? $.model : $.evolve({ uploads: (u) => changeUpload(u, block, retryUpload) }).run(send(block, upload.size, upload.preview))
		},
		OpenedLink: ($, { href }) => {
			const blocks = $.model.body ?? (AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.page.blocks : [])
			// a file opens on its own, in a new tab
			return blocks.some((b) => b.embed?.kind === "file" && b.embed.href === href) ? $.run(OpenFile.make({ href })) : $.model
		},
		StoredPicture: ($, { block, src }) => {
			const saved = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.page.blocks : null
			if (saved === null) return $.model
			const shown = writing($.model, saved)
			// the stored picture replaces the preview; "Uploading…" comes off
			return $.evolve({ body: storedImage(shown, block, src), base: othersOf($.model, saved), unsaved: true, edits: (e) => e + 1 })
		},
		PressedButton: ($, { steps }) => {
			if (!AsyncResult.isSuccess($.queries.detail)) return $.model
			const { page, collections } = $.queries.detail.value
			const { commands, problem } = pressButton(steps, page, collections, $.props.now)
			const ran = $.run(...commands)
			return problem === null ? ran : ran.send(ToastProvider, showToast({ id: `button:${page.id}`, title: "Couldn’t edit this page", description: problem, variant: "neutral" }))
		},
		MovedBlocks: ($, { to, blocks }) => {
			const target = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value.pages.find((p) => p.id === to) : undefined
			const title = target === undefined ? "another page" : `${target.icon === undefined ? "" : `${target.icon} `}${target.title || "Untitled"}`
			const count = blocks.length === 1 ? "Block" : `${blocks.length} blocks`
			return $.run(MoveBlocks.make({ to, blocks })).send(ToastProvider, showToast({ id: `${MOVED_BLOCKS}${to}:${$.model.edits}`, title: `${count} moved to ${title}`, variant: "success" }))
		},
		OpenedWriter: ($, { range, text, picked }) => $.evolve({ draft: null, writer: openWriter($.model.writer, range, text, picked) }),
		AskedWriter: ($, { prompt, preset }) => {
			const w = $.model.writer
			if (w === null || !AsyncResult.isSuccess($.queries.detail)) return $.model
			const { page } = $.queries.detail.value
			const next = askWriter(w, prompt, preset)
			return $.evolve({ writer: next }).run(
				WriteWithAi.make({ action: preset, prompt, text: w.text, title: $.model.title ?? page.title, page: writing($.model, page.blocks).map((b) => plainText(b.content)).join("\n") })
					.pipe(Command.map((answer) => PagePageMessage.WroteAnswer({ run: next.run, answer }))),
			)
		},
		WroteAnswer: ($, { run, answer }) => {
			const next = answeredWriter($.model.writer, run, answer)
			return next === null ? $.model : $.evolve({ writer: next }).run(RevealWords.make({ run }))
		},
		RevealedWords: ($, { run }) => {
			const next = revealWords($.model.writer, run)
			return next === null ? $.model : next.status === "streaming" ? $.evolve({ writer: next }).run(RevealWords.make({ run })) : $.evolve({ writer: next })
		},
		StoppedWriter: ($) => ($.model.writer === null ? $.model : $.evolve({ writer: stopWriter($.model.writer) })),
		KeptWriting: ($, { option }) => {
			const w = $.model.writer
			const saved = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.page.blocks : null
			if (w === null || w.status !== "proposed" || saved === null) return $.model
			return $.evolve({ writer: null, body: keptWriting(writing($.model, saved), w, option, $.model.edits), base: othersOf($.model, saved), unsaved: true, edits: (e) => e + 1 })
		},
		ClosedWriter: ($) => $.evolve({ writer: null }),
		DecidedChange: ($, { suggestion, index, how, force }) =>
			$.run(DecideChange.make({ page: $.props.id, suggestion, index, how, force }).pipe(Command.match({
				onSuccess: (conflict) => PagePageMessage.FoundConflict({ conflict }),
				onFailure: () => PagePageMessage.FoundConflict({ conflict: "missing" }),
			}))),
		SettledSuggestion: ($, { suggestion, how }) => $.run(SettleSuggestion.make({ page: $.props.id, suggestion, how }).pipe(Command.match({
			onSuccess: () => PagePageMessage.FoundConflict({ conflict: null }),
			onFailure: () => PagePageMessage.FoundConflict({ conflict: "missing" }),
		}))),
		FailedExport: ($, { reason }) => $.send(ToastProvider, showToast({ id: `export:${$.props.id}`, title: "Couldn’t export", description: reason, variant: "neutral" })),
		FoundConflict: ($, { conflict }) =>
			conflict === null ? $.model : $.send(ToastProvider, showToast(conflict === "missing"
				? { id: `conflict:${$.model.edits}`, title: "This page is gone", description: "It may be in the trash.", variant: "neutral" }
				: { id: `conflict:${$.model.edits}`, title: conflict === "gone" ? "That block is gone from the page" : "The page changed there since", description: "Accept anyway to take the suggestion over it.", variant: "neutral" })),
		PickedEditorCommand: ($, { command, block }) =>
			command === WRITER ? (() => {
				const saved = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.page.blocks : null
				const found = saved === null ? undefined : writing($.model, saved).find((b) => b.id === block)
				const end = { block, offset: found === undefined ? 0 : plainText(found.content).length }
				return $.evolve({ draft: null, writer: openWriter($.model.writer, { anchor: end, focus: end }, "", false) })
			})()
			: command === "database" ? $.run(CreateCollection.make({ block, source: null }))
			: command === LINK ? $.evolve({ linking: { block, link: "", problem: null } })
				: command.startsWith(LINKED) ? $.run(CreateCollection.make({ block, source: command.slice(LINKED.length) }))
					: command.startsWith(SYNCED) ? (() => {
						const saved = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.page.blocks : null
						const found = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value.synced.find((b) => b.id === command.slice(SYNCED.length)) : undefined
						if (saved === null || found === undefined) return $.model
						// ids from the block's and the edit count, so the update stays pure
						let n = 0
						const { blocks } = insertBlocks(writing($.model, saved), block, found.blocks, () => `${block}-${$.model.edits}-${n++}`)
						return $.evolve({ body: blocks, base: othersOf($.model, saved), unsaved: true, edits: (e) => e + 1 })
					})()
						: $.model,
		CreatedCollection: ($, { block, embed }) => {
			const saved = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.page.blocks : null
			if (saved === null) return $.model
			const shown = writing($.model, saved)
			// ids from the collection's, so the update stays pure
			let n = 0
			const { blocks } = insertDatabase(shown, block, embed, () => `${embed.id}-b${n++}`)
			return $.evolve({ body: blocks, base: othersOf($.model, saved), unsaved: true, edits: (e) => e + 1 })
		},
		OpenedMention: ($, { page }) => $.run(push(page)),
		BreadcrumbOpened: ($, { page }) => $.run(push(page)),
		OpenedWikiPage: ($, { page }) => $.run(push(page)),
		PickedTemplate: ($, { template }) => {
			const found = pageTemplates.find((t) => t.id === template)
			const detail = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value : null
			if (found === undefined || detail === null) return $.model
			const title = ($.model.title ?? detail.page.title) === "" ? found.label : null
			return $.evolve({ body: templateBlocks(found, $.props.id), base: null, sent: [], ...(title === null ? {} : { title }), unsaved: true, edits: (n) => n + 1, restored: (n) => n + 1 })
				.run(EditPage.make({ id: $.props.id, patch: { blocks: templateBlocks(found, $.props.id), ...(title === null ? {} : { title }), ...(detail.page.icon === undefined ? { icon: found.icon } : {}) } }))
		},
		PickedWhiteboard: ($) => $.run(EditPage.make({ id: $.props.id, patch: { board: [] } })),
		PickedRowTemplate: ($, { template }) =>
			// the editor starts over with the template's body, which the write shows at once
			$.evolve({ body: null, base: null, sent: [], unsaved: false, restored: (n) => n + 1 })
				.run(ApplyRowTemplate.make({ row: $.props.id, template })),
		ClickedFavorite: ($) => {
			const favorites = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value.favorites : []
			return $.run(FavoriteThisPage.make({ page: $.props.id, favorite: !favorites.includes($.props.id) }))
		},
		PickedPageMenu: ($, { value }) => {
			if (value === "copy-link") return $.run(CopyLink.make({ text: pageLink($.props.id) }))
			if (value === "share") return $.evolve({ sharing: true })
			if (value === "publish") return $.evolve({ publishing: true })
			if (value === "favorite") {
				const favorites = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value.favorites : []
				return $.run(FavoriteThisPage.make({ page: $.props.id, favorite: !favorites.includes($.props.id) }))
			}
			if (value === "wiki" || value === "unwiki") return $.run(SetWiki.make({ page: $.props.id, wiki: value === "wiki" }))
			if (value === "history" || value === "analytics" || value === "comments") return $.evolve({ ...closedPanel, panel: value })
			// the sidebar's tree had the only way to duplicate or trash a page; a host frame draws no tree
			if (value === "duplicate") return $.run(DuplicatePage.make({ page: $.props.id }))
			if (value === "export") return $.run(ExportPage.make({ page: $.props.id }).pipe(Command.match({ onSuccess: () => Component.noop, onFailure: (reason) => PagePageMessage.FailedExport({ reason }) })))
			if (value === "trash") return $.run(TrashPage.make({ page: $.props.id }).pipe(
				Command.map((next) => PagePageMessage.TrashedPage({ next })),
			))
			return $.model
		},
		PickedStyle: ($, change) => {
			const page = AsyncResult.getOrElse($.queries.detail, () => null)?.page
			if (page == null) return $.model
			const was = page.style ?? plainStyle
			const font = change.font === "serif" || change.font === "mono" || change.font === "default" ? change.font : was.font
			return $.run(SetPageStyle.make({ page: page.id, style: { font, small: change.small ?? was.small, wide: change.wide ?? was.wide } }).pipe(Command.match({ onSuccess: () => PagePageMessage.FoundConflict({ conflict: null }), onFailure: () => PagePageMessage.FoundConflict({ conflict: "missing" }) })))
		},
		PickedNotify: ($, { level }) => $.run(SetNotify.make({ change: { page: { page: $.props.id, level: Schema.is(WatchLevel)(level) ? level : null } } })),
		TrashedPage: ($, { next }) => $.run(next === null ? Router.push(DocWorkspaceRoute, DocWorkspaceRoute.Home()).pipe(Command.asNoop) : push(next)),
		ToggledPanel: ($, { panel }) => $.evolve({ ...closedPanel, panel: $.model.panel === panel ? null : panel }),
		ClickedClosePanel: ($) => $.evolve(closedPanel),
		RequestedRestoreVersion: ($, { version }) =>
			// what's typed but unsaved is in the version history too once the restore lands
			$.evolve({ title: null, body: null, base: null, sent: [], unsaved: false, restored: (n) => n + 1 })
				.run(RestoreVersion.make({ page: $.props.id, version })),
		RequestedVerify: ($, { until }) => $.run(VerifyPage.make({ page: $.props.id, until, remove: false, at: $.props.now })),
		RequestedUnverify: ($) => $.run(VerifyPage.make({ page: $.props.id, until: null, remove: true, at: $.props.now })),
		RequestedOwner: ($, { person }) => $.run(SetOwner.make({ page: $.props.id, owner: person })),
		AskedToComment: ($, { range, text }) => $.evolve({ draft: { range, quote: text }, panel: "comments", active: null, commentAsked: (n) => n + 1 }),
		OpenedComment: ($, { comment }) => $.evolve({ active: comment, panel: "comments", draft: null }),
		ShowedAllComments: ($) => $.evolve({ active: null, draft: null }),
		PostedComment: ($, { request, thread, body }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-20), pending(request)] }).run(PostComment.make({
				comment: { page: $.props.id, thread, body, anchor: thread === null ? $.model.draft : null },
			}).pipe(
				Command.map((posted) => PagePageMessage.SucceededPostComment({ request, thread: posted, opened: thread === null })),
				Command.afterRefetch("3 seconds"),
			)),
		SucceededPostComment: ($, { request, thread, opened }) => {
			const settled = $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] })
			return opened ? settled.evolve({ draft: null, active: thread }) : settled
		},
		EditedComment: ($, { comment, body }) => $.run(EditComment.make({ page: $.props.id, comment, body })),
		DeletedComment: ($, { comment }) => $.run(DeleteComment.make({ page: $.props.id, comment })),
		ResolvedThread: ($, { thread, resolved }) =>
			$.evolve({ active: resolved && $.model.active === thread ? null : $.model.active }).run(ResolveThread.make({ page: $.props.id, thread, resolved })),
		ToggledShare: ($, { open }) => $.evolve({ sharing: open }),
		ChangedShareRole: ($, { id, role }) => $.run(ChangeSharing.make({ page: $.props.id, role: { id, role } })),
		RemovedShareEntry: ($, { id }) => $.run(ChangeSharing.make({ page: $.props.id, remove: id })),
		ChangedGeneralAccess: ($, { value }) => $.run(ChangeSharing.make({ page: $.props.id, general: value })),
		AddedShare: ($, { ids, role }) => $.run(ChangeSharing.make({ page: $.props.id, add: { ids, role } })),
		ToggledPublish: ($, { open }) => $.evolve({ publishing: open }),
		EditedLink: ($, { link }) => ($.model.linking === null ? $.model : $.evolve({ linking: { ...$.model.linking, link, problem: null } })),
		SubmittedLink: ($) => {
			const asked = $.model.linking
			if (asked === null || asked.link.trim() === "") return $.model
			return $.run(PreviewLink.make({ link: asked.link }).pipe(Command.match({
				onSuccess: (embed) => PagePageMessage.GotLink({ block: asked.block, embed }),
				onFailure: (e) => PagePageMessage.RefusedLink({ reason: e.reason }),
			})))
		},
		ClosedLink: ($) => $.evolve({ linking: null }),
		RefusedLink: ($, { reason }) => ($.model.linking === null ? $.model : $.evolve({ linking: { ...$.model.linking, problem: reason } })),
		GotLink: ($, { block, embed }) => {
			const saved = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.page.blocks : null
			if (saved === null) return $.evolve({ linking: null })
			// ids from the card's, so the update stays pure
			let n = 0
			const { blocks } = insertEmbed(writing($.model, saved), block, embed, () => `${embed.id}-b${n++}`)
			return $.evolve({ linking: null, body: blocks, base: othersOf($.model, saved), unsaved: true, edits: (e) => e + 1 })
		},
		RequestedPublish: ($, { published, indexing }) => {
			const was = AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value.web.published : null
			return $.evolve({ publishAsk: !published ? "stop" : was === null ? "make" : "indexing" }).run(PublishPage.make({ page: $.props.id, published, indexing }))
		},
		RequestedAccess: ($, { role, note }) => $.run(RequestAccess.make({ page: $.props.id, role, note })),
	},
	view: (h, model) => {
		const { id, now } = h.props
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => null)
		const tree = workspace?.pages ?? []
		const sources = workspace?.databases ?? []
		const syncedBlocks = workspace?.synced ?? []
		const favorite = workspace?.favorites.includes(id) === true
		const detail = h.queries.detail
		const loaded = AsyncResult.isSuccess(detail) ? detail.value : null
		const threads = loaded?.threads ?? []
		const open = threads.filter((t) => t.resolved !== true)
		const wiki = loaded?.page.kind === "wiki"
		const board = loaded?.page.board
		// a whiteboard takes the page's full width
		const pageStyle = board === undefined ? (loaded?.page.style ?? plainStyle) : { ...(loaded?.page.style ?? plainStyle), wide: true }
		const onWeb = loaded !== null && (loaded.web.published !== null || loaded.web.via !== null)
		const panelButton = (panel: "comments" | "history" | "analytics", label: string, icon: "comment" | "clock" | "chart", extra: string | false = false, hideNarrow = false) =>
			h.button.attrs({
				type: "button", "aria-pressed": `${model.panel === panel}`, "aria-label": label, title: label,
				...sx(styles.iconButton, model.panel === panel && styles.iconButtonOn, hideNarrow && styles.hideNarrow),
			}).on("click", PagePageMessage.ToggledPanel({ panel })).children(icon === "comment" ? Glyph(h, commentIcon) : FrameIcon(h, icon, 16), extra)
		// the title as it's typed, not as last saved
		const titled = model.title === null ? tree : tree.map((p) => (p.id === id ? { ...p, title: model.title! } : p))
		const rowOf = loaded?.page.row
		const trail = loaded === null || rowOf === undefined
			? (tree.some((p) => p.id === id) ? trailOf(titled, id) : [])
			: pageTrail(titled, { ...loaded.page, title: model.title ?? loaded.page.title }, { title: loaded.collections[rowOf]?.title ?? "", href: databaseHref(rowOf) })
		const bar = h.header.attrs(sx(styles.bar)).children(
			h.div.attrs(sx(styles.barLeft)).children(
				SidebarButton(h, { sidebarId: SIDEBAR, label: "Show navigation" }),
				trail.length > 0 && Breadcrumbs(h, {
					// a row's trail keeps its database in sight
					props: { trail, max: rowOf === undefined ? 3 : 4 },
					onEmit: { RequestedOpen: ({ id }) => PagePageMessage.BreadcrumbOpened({ page: id }) },
				}),
			),
			loaded !== null && h.div.attrs(sx(styles.barRight)).children(
				h.span.attrs(sx(styles.edited)).children(`Edited ${since(loaded.editedAt, now, localeOf(h, undefined) ?? "en-US")}`),
				// on a phone, Share and the star move into the ••• menu, so the page's name keeps its room
				h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), styles.hideNarrow) })
					.on("click", PagePageMessage.ToggledShare({ open: true })).children("Share"),
				onWeb && h.button.attrs({ type: "button", "aria-label": "On the web", title: "On the web", ...sx(styles.iconButton, styles.webOn) })
					.on("click", PagePageMessage.ToggledPublish({ open: true })).children(FrameIcon(h, "globe", 16)),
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
							{ _tag: "Item", value: "publish", label: "Publish to web…" },
							{ _tag: "Item", value: "favorite", label: favorite ? "Remove from favorites" : "Add to favorites" },
							{ _tag: "Item", value: "copy-link", label: "Copy link" },
							{ _tag: "Submenu", value: "notify", label: "Notify me", entries: [{
								_tag: "Radio", group: "notify", value: AsyncResult.isSuccess(h.queries.notify) ? ownLevel(h.queries.notify.value, id) ?? "inherit" : null,
								options: [{ value: "inherit", label: "Follow the workspace" }, ...watchChoices.map((c) => ({ value: c.id, label: c.label }))],
							}] },
							{ _tag: "Submenu", value: "style", label: "Style", entries: [
								{ _tag: "Radio", group: "font", label: "Font", value: pageStyle.font, options: [{ value: "default", label: "Default" }, { value: "serif", label: "Serif" }, { value: "mono", label: "Mono" }] },
								{ _tag: "Separator" },
								{ _tag: "Checkbox", value: "small", label: "Small text", checked: pageStyle.small },
								{ _tag: "Checkbox", value: "wide", label: "Full width", checked: pageStyle.wide },
							] },
							{ _tag: "Item", value: wiki ? "unwiki" : "wiki", label: wiki ? "Turn into a regular page" : "Turn into wiki" },
							{ _tag: "Separator" },
							{ _tag: "Item", value: "history", label: "Page history" },
							{ _tag: "Item", value: "analytics", label: "Page analytics" },
							{ _tag: "Separator" },
							{ _tag: "Item", value: "export", label: "Export as Markdown & CSV" },
							{ _tag: "Item", value: "duplicate", label: "Duplicate" },
							{ _tag: "Item", value: "trash", label: "Move to trash" },
						],
					},
					onEmit: only({
						RequestedPick: ({ value }) => PagePageMessage.PickedPageMenu({ value }),
						RequestedPickRadio: ({ group, value }) => (group === "font" ? PagePageMessage.PickedStyle({ font: value }) : PagePageMessage.PickedNotify({ level: value })),
						RequestedToggle: ({ value, checked }) => PagePageMessage.PickedStyle(value === "small" ? { small: checked } : { wide: checked }),
					}),
				}),
			),
		)
		if (loaded === null) {
			return h.div.attrs(sx(frame.page)).children(bar, h.div.attrs(sx(frame.scroll)).children(AsyncResult.isFailure(detail) && Option.exists(AsyncResult.error(detail), (e) => e._tag === "PageNotFound")
				// a page that's gone reads the same as one the person can't open, so a link gives nothing away
				? h.div.attrs(sx(styles.locked)).children(
					AccessRequest(h, {
						key: id,
						props: {
							roles: requestRoles, defaultRole: "edit", title: "You can’t open this page",
							status: AsyncResult.isSuccess(h.queries.request) ? h.queries.request.value.status : "none",
							...(AsyncResult.isSuccess(h.queries.request) && h.queries.request.value.role !== undefined ? { asked: h.queries.request.value.role } : {}),
							pending: h.isRunning(RequestAccess),
						},
						onEmit: { RequestedAccess: ({ role, note }) => PagePageMessage.RequestedAccess({ role, note }) },
					}),
					h.a.attrs({ href: homeHref(), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).children("Go to the wiki"),
				)
				: QueryView(h, detail, {
					label: "Loading page",
					fill: true,
					loading: () => pageSkeleton(h),
					copy: { Unreachable: "Couldn’t load this page." },
					retry: PagePageMessage.ClickedRetry(),
					ready: () => null,
				})))
		}
		const { collections, anchors, sharing } = loaded
		// the page as the person is writing it
		const page = { ...loaded.page, title: model.title ?? loaded.page.title, blocks: writing(model, loaded.page.blocks) }
		const shownAnchors = anchors.map((a) => {
			const thread = threads.find((t) => t.id === a.id)
			// the words commented on, wherever the writing since has moved them
			const range = thread?.quote === undefined ? a.range : followQuote(page.blocks, a.range, thread.quote)
			return { ...a, range, count: thread?.comments.length ?? a.count ?? 1, ...(thread?.resolved === true ? { resolved: true } : {}) }
		})
		const shown = model.active === null ? threads : threads.filter((t) => t.id === model.active)
		const databases = page.blocks.filter((b) => b.type === "database" && b.embed !== undefined)
		const commentsKey = model.draft !== null ? "draft" : (model.active ?? "all")
		const headings = page.blocks.filter((b) => (b.type === "heading1" || b.type === "heading2" || b.type === "heading3") && plainText(b.content).trim() !== "")
		const teamspace = workspace?.teamspaces.find((t) => t.page === page.id)
		const inTeamspace = workspace === null ? undefined : teamspaceOf({ tree: workspace.pages, teamspaces: workspace.teamspaces }, page.id)
		const rowTemplates = page.row === undefined ? [] : collections[page.row]?.templates ?? []
		const empty = page.blocks.length === 0 || (page.blocks.length === 1 && plainText(page.blocks[0]!.content).trim() === "" && page.blocks[0]!.type === "paragraph")
		const panelTitle = model.panel === "history" ? "Page history" : model.panel === "analytics" ? "Page analytics"
			: model.draft !== null ? "New comment" : model.active !== null ? "Discussion" : "Comments"
		return h.div.attrs(sx(frame.page)).children(
			bar,
			h.div.attrs(sx(styles.split)).onMount(LoadPanels({})).children(h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).onMount(SavePageOnLeave({ id: page.id, title: page.title, patch: model.unsaved ? unsavedPatch(model) : null })).children(
				h.article.key(page.id).attrs(sx(styles.doc, pageStyle.font === "serif" && styles.serif, pageStyle.font === "mono" && styles.mono, pageStyle.small && smallText)).onMount(StartWriting({ start: loaded.page.blocks.length > 0 ? "none" : loaded.page.title === "" ? "title" : "body" })).children(
					PageTitle(h, {
						key: page.id,
						props: {
							id: page.id,
							title: page.title,
							icon: page.icon ?? null,
							cover: page.cover ?? null,
							body: editorId(page.id),
							...(pageStyle.wide ? { width: WIDE } : {}),
							...(page.record === undefined ? {} : { record: { fields: page.row === undefined ? pageFields : fieldsOf(collections[page.row] ?? { title: "", items: [] }), item: { ...page.record, title: page.title } } }),
						},
						onEmit: {
							RequestedTitle: ({ title }) => PagePageMessage.EditedTitle({ title }),
							RequestedIcon: ({ icon }) => PagePageMessage.PickedIcon({ icon }),
							RequestedCover: ({ cover }) => PagePageMessage.PickedCover({ cover }),
						},
					}),
					h.div.attrs(sx(styles.row, pageStyle.wide && styles.wideRow)).children(
						h.div.attrs(sx(...pageColumn(pageStyle.wide ? WIDE : undefined), styles.column, pageStyle.wide && styles.wideColumn)).onMount(RevealBlock({ block: h.props.block ?? "", restored: model.restored })).children(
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
							...loaded.suggestions.map((suggestion) => SuggestedEdits(h, {
								key: `suggestion:${suggestion.id}`,
								props: { id: suggestion.id, by: suggestion.by, summary: suggestion.summary, changes: suggestion.changes },
								onEmit: {
									RequestedAccept: ({ index, force }) => PagePageMessage.DecidedChange({ suggestion: suggestion.id, index, how: "accept", force }),
									RequestedReject: ({ index }) => PagePageMessage.DecidedChange({ suggestion: suggestion.id, index, how: "reject", force: false }),
									RequestedSettle: ({ how }) => PagePageMessage.SettledSuggestion({ suggestion: suggestion.id, how }),
								},
							})),
							board !== undefined ? Whiteboard(h, { key: `board:${page.id}`, props: { page: page.id, title: page.title, shapes: board } }) : Editor(h, {
								key: `${page.id}:${model.restored}`,
								props: {
									id: editorId(page.id),
									pageTitle: page.id,
									label: `${page.title || "Untitled"} content`,
									blocks: page.blocks,
									mentions: true,
									mentionOptions: mentionOptions(tree),
									dates: { now, reminders: true },
									commands: [
										{ id: LINK, label: "Link preview", description: "A link as a card: a doc or ticket from a connected app, or a bookmark.", group: "Media", glyph: "🔗", keywords: ["link", "bookmark", "preview", "url", "embed"] },
										{ id: "database", label: "Database", description: "A table of records inside the page.", group: "Databases", glyph: "▦", keywords: ["table", "records", "inline"] },
										{ id: WRITER, label: "Ask AI", description: "Summarize, brainstorm or keep writing.", group: "AI", glyph: "✦", keywords: ["ai", "write", "summarize", "brainstorm", "continue"] },
										// a linked view of each database: its records, through views of this page's own
										// each synced block, to show here too: it stays alike on every page that holds it
										...syncedBlocks.filter((b) => !page.blocks.some((x) => x.synced === b.id)).map((b) => ({ id: `${SYNCED}${b.id}`, label: `Synced: ${syncedName(b.blocks)}`, description: `Alike here and in ${tree.find((p) => p.id === b.page)?.title || "Untitled"}.`, group: "Synced blocks", glyph: "⟳", keywords: ["synced", "block", "copy"] })),
										...sources.map((d) => ({ id: `${LINKED}${d.id}`, label: `Linked view of ${d.title}`, description: "Its records, with views of this page’s own.", group: "Databases", glyph: "↗", keywords: ["linked", "view", "database", d.title] })),
									],
									actions: [{ id: WRITER, label: "Ask AI", agent: true, icon: "spark" }, { id: "comment", label: "Comment", icon: "chat" }],
									comments: shownAnchors,
									activeComment: model.active,
									held: model.writer?.range ?? model.draft?.range ?? null,
									aside: model.writer !== null,
									blockLink: pageLink(page.id),
									moveTargets: moveTargetsFor(page.id, tree, workspace?.favorites ?? []),
									// the size each database's view will have, for the page before it's live
									databaseHeights: Object.fromEntries(databases.flatMap((block) => {
										const found = collections[block.embed!.id]
										return found === undefined ? [] : [[block.id, blockHeight(found, h.props.now)]]
									})),
									// the page's own databases, which a button can add rows to
									buttonTargets: databases.flatMap((block) => {
										const found = collections[block.embed!.id]
										return found === undefined ? [] : [{ id: block.embed!.id, title: found.title, fields: fieldsOf(found) }]
									}),
									...buttonRowOf(page, collections),
									syncs: true,
									uploads: editorUploads(model.uploads),
									emptyPlaceholder: "Write something, press ‘/’ for blocks, or ‘@’ to mention…",
								},
								onEmit: only({
									RequestedChange: ({ blocks }) => PagePageMessage.EditedBody({ blocks }),
									RequestedPickCommand: ({ command, block }) => PagePageMessage.PickedEditorCommand({ command, block }),
									RequestedAction: ({ action, range, text }) =>
										action === "comment" ? PagePageMessage.AskedToComment({ range, text })
											: action === WRITER ? PagePageMessage.OpenedWriter({ range, text, picked: text.trim() !== "" })
												: undefined,
									RequestedOpenMention: ({ mention }) => (mention.kind === "page" ? PagePageMessage.OpenedMention({ page: mention.id }) : undefined),
									RequestedOpenComment: ({ comment }) => PagePageMessage.OpenedComment({ comment }),
									RequestedMoveBlocks: ({ to, blocks }) => PagePageMessage.MovedBlocks({ to, blocks }),
									RequestedPressButton: ({ steps }) => PagePageMessage.PressedButton({ steps }),
									RequestedUpload: ({ block, name, size, type, preview }) => PagePageMessage.AddedFile({ block, name, size, type, preview }),
									RequestedCancelUpload: ({ block }) => PagePageMessage.CanceledUpload({ block }),
									RequestedRetryUpload: ({ block }) => PagePageMessage.RetriedUpload({ block }),
									RequestedOpenLink: ({ href }) => PagePageMessage.OpenedLink({ href }),
									Blurred: () => PagePageMessage.RequestedSave(),
								}),
								slots: {
									aside: model.writer === null ? null : InlineAi(h, {
										key: "writer",
										props: {
											id: `writer-${page.id}`,
											status: model.writer.status,
											result: writerText(model.writer),
											// a rewrite shows as a diff against the picked text; an answer that adds shows alone
											...(writesBelow(model.writer.preset, model.writer.picked) ? {} : { original: model.writer.text }),
											prompt: model.writer.prompt,
											presets: writingActionsFor(model.writer.picked).map(({ id, label, prompt, group }) => ({ id, label, prompt, group })),
											keepOptions: writingKeepOptions(model.writer.preset, model.writer.picked),
											placeholder: model.writer.picked ? "Ask AI to edit or write…" : "Ask AI to write…",
										},
										onEmit: {
											RequestedGenerate: ({ prompt, preset }) => PagePageMessage.AskedWriter({ prompt, preset }),
											RequestedRetry: ({ prompt }) => PagePageMessage.AskedWriter({ prompt, preset: model.writer?.preset ?? null }),
											RequestedKeep: ({ option }) => PagePageMessage.KeptWriting({ option }),
											RequestedDiscard: () => PagePageMessage.ClosedWriter(),
											RequestedStop: () => PagePageMessage.StoppedWriter(),
										},
										fallback: (result) => (result._tag === "Failure" ? h.p.attrs({ role: "alert", ...sx(styles.writerFailed) }).children("Couldn’t load Ask AI. Try again.") : h.span),
									}),
									databases: databases.map((block) => {
										const collection = block.embed!.id
										const found = collections[collection] ?? { title: block.embed!.title, items: [], view: "all" }
										return Database(h, {
											key: block.id,
											props: { block: block.id, collection, now: h.props.now, found, loading: collections[collection] === undefined },
											// while the views load, the block keeps their size
											fallback: () => DatabaseLoading(h, { block: block.id, found, now: h.props.now }),
										})
									}),
								},
							}),
							// a row's page starts from its database's row templates, any other page from the page templates
							empty && board === undefined && page.row === undefined && h.div.attrs(sx(styles.templates)).children(
								h.p.attrs(sx(styles.templatesHint)).children("Start from a template"),
								h.ul.attrs({ "aria-label": "Templates", ...sx(styles.templateList) }).children(
									...pageTemplates.map((t) => h.li.key(t.id).children(
										h.button.attrs({ type: "button", title: t.description, ...sx(styles.template) }).on("click", PagePageMessage.PickedTemplate({ template: t.id }))
											.children(h.span.attrs({ "aria-hidden": "true" }).children(t.icon), t.label),
									)),
									// or no text at all: the page becomes a canvas
									h.li.key("whiteboard").children(
										h.button.attrs({ type: "button", title: "Sticky notes, shapes, arrows and drawing, in place of text.", ...sx(styles.template) }).on("click", PagePageMessage.PickedWhiteboard())
											.children(h.span.attrs({ "aria-hidden": "true" }).children("🧩"), "Whiteboard"),
									),
								),
							),
							empty && board === undefined && rowTemplates.length > 0 && h.div.attrs(sx(styles.templates)).children(
								h.p.attrs(sx(styles.templatesHint)).children("Start from a template"),
								h.ul.attrs({ "aria-label": "Row templates", ...sx(styles.templateList) }).children(rowTemplates.map((t) => h.li.key(t.id).children(
									h.button.attrs({ type: "button", ...sx(styles.template) }).on("click", PagePageMessage.PickedRowTemplate({ template: t.id })).children(t.label),
								))),
							),
							wiki && workspace !== null && WikiIndex(h, {
								wiki: page.id, workspace, everywhere: page.id === homePage, now,
								onOpen: (target) => PagePageMessage.OpenedWikiPage({ page: target }),
							}),
							LinkedFrom(h, page.id, loaded.linkedFrom),
						),
						headings.length >= 3 && !pageStyle.wide && h.nav.attrs({ "aria-label": "On this page", ...sx(styles.toc) }).children(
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
					candidates: shareCandidates(sharing.entries),
					inviteEmails: true,
					defaultRole: "edit",
					can: ["manage"],
					layout: "dialog",
					open: model.sharing,
					link: pageLink(page.id),
					general: generalAccess(sharing.general, inTeamspace?.name),
				},
				onEmit: only({
					RequestedRole: ({ id, role }) => PagePageMessage.ChangedShareRole({ id, role }),
					RequestedRemove: ({ id }) => PagePageMessage.RemovedShareEntry({ id }),
					RequestedGeneral: ({ value }) => PagePageMessage.ChangedGeneralAccess({ value }),
					RequestedAdd: ({ id, role }) => PagePageMessage.AddedShare({ ids: [id], role }),
					RequestedInvite: ({ emails, role }) => PagePageMessage.AddedShare({ ids: emails, role }),
					RequestedClose: () => PagePageMessage.ToggledShare({ open: false }),
				}),
			}),
			Dialog(h, {
				key: "link",
				open: model.linking !== null,
				title: "Link preview",
				description: "Links into a connected app show what they are. Any other link shows as a bookmark.",
				size: "sm",
				onOpenChange: (open) => (open ? undefined : PagePageMessage.ClosedLink()),
				onSubmit: PagePageMessage.SubmittedLink(),
				children: model.linking === null ? [] : [DialogBody(h, [
					FormField(h, { id: h.id("link"), label: "Link", ...(model.linking.problem === null ? {} : { error: model.linking.problem }) }, (attrs) =>
						Input(h).attrs({ ...attrs, type: "url", inputmode: "url", autocomplete: "off", placeholder: "https://drive.oakline.example/doc/q1-planning" }).value(model.linking!.link)
							.on("input", ({ value }) => PagePageMessage.EditedLink({ link: value }))),
				])],
				footer: [
					Button(h, { emphasis: "ghost" }).on("click", PagePageMessage.ClosedLink()).children("Cancel"),
					Button(h, { tone: "primary", type: "submit" }).disabled(model.linking === null || model.linking.link.trim() === "" || h.isRunning(PreviewLink)).children(h.isRunning(PreviewLink) ? "Adding…" : "Add"),
				],
			}),
			Dialog(h, {
				key: "publish",
				open: model.publishing,
				title: "Publish to web",
				description: "Anyone with the link can read this page and the pages under it, without signing in. They can’t edit or comment.",
				size: "sm",
				onOpenChange: (open) => (open ? undefined : PagePageMessage.ToggledPublish({ open: false })),
				children: [DialogBody(h, [
					PublicLink(h, {
						key: page.id,
						props: {
							id: page.id,
							title: page.title || "Untitled",
							url: loaded.web.published === null ? null : publicLink(loaded.web.published.link),
							scope: "Anyone with the link can read it and the pages under it.",
							indexing: loaded.web.published?.indexing ?? false,
							via: loaded.web.via?.title ?? null,
							can: ["share"],
							pending: h.isRunning(PublishPage) ? model.publishAsk : null,
						},
						onEmit: {
							RequestedLink: () => PagePageMessage.RequestedPublish({ published: true, indexing: false }),
							RequestedStop: () => PagePageMessage.RequestedPublish({ published: false, indexing: false }),
							RequestedIndexing: ({ indexing }) => PagePageMessage.RequestedPublish({ published: true, indexing }),
						},
					}),
				])],
			}),
		)
	},
})

/** The page with its queries and Commands, over the root's `Docs`. */
export const PagePage = PagePageNoDeps.pipe(Component.provide(
	Layer.mergeAll(
		GetPage.layer, GetWorkspace.layer, EditPage.layer, ApplyRowTemplate.layer, MoveBlocks.layer, ViewPage.layer, CreateCollection.layer, AddDatabase.layer, EditCollection.layer, AddRecord.layer, EditRecord.layer, SetProperty.layer, FillAi.layer, GenerateRow.layer, ImportRows.layer, SetRowDefault.layer, SubmitForm.layer, GetDatabase.layer,
		PostComment.layer, EditComment.layer, DeleteComment.layer, ResolveThread.layer, ChangeSharing.layer, WriteWithAi.layer, DecideChange.layer, SettleSuggestion.layer, SetPageStyle.layer,
		SendFile.layer, VerifyPage.layer, SetOwner.layer, SetWiki.layer, RestoreVersion.layer, FavoriteThisPage.layer, DuplicatePage.layer, ExportPage.layer, TrashPage.layer,
		PublishPage.layer, PreviewLink.layer, RequestAccess.layer, GetMyRequest.layer, GetNotify.layer, SetNotify.layer,
	).pipe(Layer.provide(DocsLive)),
))
