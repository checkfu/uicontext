import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Effect, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Block, Embed, insertEmbed, plainText, Range, storedFile, storedImage } from "../../../../Blocks.ts"
import { LINK } from "../../domain/Previews.ts"
import { PreviewLink } from "../../queries/Settings.ts"
import { Open } from "@effect/ui-native/kit/Linking"
import { addUpload, cancelUpload, changeUpload, editorUploads, PageUpload, retryUpload, SendFile, SendStep } from "../../services/Files.ts"
import { writesBelow, writingActionsFor, writingKeepOptions } from "../../../../domain/Writing.ts"
import { InlineAi } from "../../../../native/InlineAi.ts"
import { SuggestedEdits } from "../../../../native/SuggestedEdits.ts"
import { ScreenActions } from "../../../../native/BarActions.ts"
import { ContextMenu } from "../../../../native/ContextMenu.ts"
import { contextMenuClosed, ContextMenuState } from "../../../../Menu.core.ts"
import { CopyText } from "../../../../Clipboard.ts"
import { pageMenu, pagePick } from "../../domain/PageMenu.ts"
import { answeredWriter, askWriter, keptWriting, openWriter, revealWords, stopWriter, Writer, WRITER, writerText } from "../../domain/Writer.ts"
import type { MentionOption } from "../../../../Editor.core.ts"
import { accepted, Outcome, pending } from "../../../../domain/Outcome.ts"
import { ancestorsOf, sectionOf } from "../../../../domain/PageTree.ts"
import { AccessRequest } from "../../../../native/AccessRequest.ts"
import { Button } from "../../../../native/Button.ts"
import { Whiteboard } from "../Whiteboard.ts"
import { Comments } from "../../../../native/Comments.ts"
import { only } from "../../../../Emit.ts"
import { Editor } from "../../../../native/Editor.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { FieldRows } from "../../../../native/Fields.ts"
import { Icon } from "../../../../native/Icon.ts"
import { PublicLink } from "../../../../native/PublicLink.ts"
import { Share } from "../../../../native/Share.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { type Theme, themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { since } from "../../../shared/clock.ts"
import { teamspaceOf } from "../../domain/Brain.ts"
import { fieldsOf, pageTrail, generalAccess, me, MOVED_BLOCKS, moveTargetsFor, nameOf, pageLink, people, plainStyle, publicLink, requestRoles, roles, shareCandidates, verificationLabel, verificationState } from "../../domain/Doc.ts"
import { GetMyRequest } from "../../queries/GetMyRequest.ts"
import { GetNotify } from "../../queries/GetNotify.ts"
import { ownLevel, watchChoices, WatchLevel } from "../../domain/Notify.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { GetPage } from "../../queries/GetPage.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { databaseRoute, DocWorkspaceRoute, pageHref, pageRoute } from "../../routes.ts"
import { Blocks } from "../blocks.ts"

import { ButtonStep } from "../../../../domain/BlockButton.ts"
import { AddRecord, ApplyRowTemplate, buttonRowOf, ChangeSharing, CreatePage, pressButton, DeleteComment, EditCollection, EditComment, EditPage, FavoritePage, MoveBlocks, MovePage, PostComment, PublishPage, RequestAccess, ResolveThread, SetNotify, TrashPage, VerifyPage, ViewPage, WriteWithAi, DecideChange, SettleSuggestion, SetPageStyle, PageMarkdown } from "../../writes.ts"
import { Share as ShareSheet } from "@effect/ui-native/kit/Share"
import { Switch } from "../../../../native/Switch.ts"
import { GroupedRow, GroupedSection } from "../../../../native/GroupedList.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"

// One page on a phone: its trail, title and trust, the blocks to read, the pages inside it and the
// pages that link here. Star, Comments and Edit sit under the title. Edit opens the page in the
// block editor: type in place, "/" for a new kind of block, "@" for a teammate or a page, a long
// press to move a block. More holds Verify, Publish to web, New subpage and Move to trash. A page
// the person can't open offers to ask for access.

const PageMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedOpen: { page: Schema.String },
	HeldLink: { page: Schema.String },
	ChangedLinkMenu: { menu: ContextMenuState },
	PickedLinkAction: { page: Schema.String, value: Schema.String },
	CopiedLink: { copied: Schema.Boolean },
	MovedPage: { page: Schema.String, to: Schema.String },
	TrashedLinked: { page: Schema.String },
	PickedDatabaseView: { collection: Schema.String, view: Schema.String },
	RenamedDatabase: { collection: Schema.String, title: Schema.String },
	PressedOpenDatabase: { collection: Schema.String },
	/** a row's empty page: one of its database's row templates */
	PressedRowTemplate: { template: Schema.String },
	PressedWhiteboard: {},
	PressedNewRecord: { collection: Schema.String },
	/** a button block was pressed: the rows it adds */
	PressedButton: { steps: Schema.Array(ButtonStep) },
	PressedFavorite: { favorite: Schema.Boolean },
	PressedEdit: {},
	PressedDone: {},
	PressedToggle: { block: Schema.String },
	TickedTodo: { block: Schema.String, checked: Schema.Boolean },
	PressedTitle: {},
	ChangedDraft: { text: Schema.String },
	PressedSaveDraft: {},
	/** the composer's Save: the text with its marks and mentions */
	EditedBlocks: { blocks: Schema.Array(Block) },
	/** "Move to" on a block: it left this page for page `to` */
	MovedBlocks: { to: Schema.String, blocks: Schema.Array(Block) },
	ClosedDraft: {},
	PressedComments: {},
	PressedMore: {},
	PressedExport: {},
	GotMarkdown: { title: Schema.String, markdown: Schema.String },
	PressedShare: {},
	RequestedShareRole: { id: Schema.String, role: Schema.String },
	RequestedShareRemove: { id: Schema.String },
	RequestedShareGeneral: { value: Schema.String },
	/** members by id, or email addresses, given a role on the page */
	AddedShare: { ids: Schema.Array(Schema.String), role: Schema.String },
	ClosedSheet: {},
	RequestedPost: { request: Schema.String, thread: Schema.NullOr(Schema.String), body: Schema.String },
	RequestedEditComment: { request: Schema.String, comment: Schema.String, body: Schema.String },
	RequestedDeleteComment: { request: Schema.String, comment: Schema.String },
	RequestedResolve: { thread: Schema.String, resolved: Schema.Boolean },
	Settled: { request: Schema.String },
	PressedVerify: { remove: Schema.Boolean },
	PressedNewSubpage: {},
	CreatedSubpage: { id: Schema.String },
	PressedTrash: {},
	Trashed: { next: Schema.NullOr(Schema.String) },
	PressedPublish: {},
	RequestedPublish: { published: Schema.Boolean, indexing: Schema.Boolean },
	RequestedAccess: { role: Schema.String, note: Schema.String },
	PressedHome: {},
	/** a level, or "inherit" to follow the workspace */
	PickedNotify: { level: Schema.String },
	PickedStyle: { font: Schema.optional(Schema.String), small: Schema.optional(Schema.Boolean) },
	/** Ask AI on the picked text, or from `/` on an empty line */
	OpenedWriter: { range: Range, text: Schema.String, picked: Schema.Boolean },
	PickedEditorCommand: { command: Schema.String, block: Schema.String },
	ChangedLink: { link: Schema.String },
	PressedAddLink: {},
	ClosedLink: {},
	GotLink: { block: Schema.String, embed: Embed },
	RefusedLink: { reason: Schema.String },
	AskedWriter: { prompt: Schema.String, preset: Schema.NullOr(Schema.String) },
	WroteAnswer: { run: Schema.Number, answer: Schema.String },
	RevealedWords: { run: Schema.Number },
	StoppedWriter: {},
	KeptWriting: { option: Schema.String },
	ClosedWriter: {},
	DecidedChange: { suggestion: Schema.String, index: Schema.Number, how: Schema.Literals(["accept", "reject"]), force: Schema.Boolean },
	SettledSuggestion: { suggestion: Schema.String, how: Schema.Literals(["accept", "reject"]) },
	FoundConflict: { conflict: Schema.NullOr(Schema.String) },
	/** a picture or file picked in the editor: `preview` is where it is on the phone */
	AddedFile: { block: Schema.String, name: Schema.String, size: Schema.Number, type: Schema.String, preview: Schema.String },
	/** a file's upload went a step further: on its way, stored, or stopped */
	SentFile: { block: Schema.String, step: SendStep },
	CanceledUpload: { block: Schema.String },
	RetriedUpload: { block: Schema.String },
	/** Open on a stored file, in the editor or the page */
	OpenedFile: { href: Schema.String },
})

const PageProps = Schema.Struct({
	id: Schema.String,
	now: Schema.String,
	/** the block a citation or a backlink opened the page at */
	block: Schema.NullOr(Schema.String),
	/** opens in the editor: a page New page just made */
	editing: Schema.optional(Schema.Boolean),
	/** names the scroll the bar's title follows: it fades in once the page's own title is under the bar */
	page: Schema.optional(PageProp),
})

/**
 * How far a page scrolls before the first line of its title is under the bar, from what heads it:
 * the path above it and its icon. The bar's title shows from there.
 */
export const titlePast = (t: Theme, head: { readonly trail: boolean; readonly icon: boolean }) =>
	t.space.xl + (head.trail ? 28 + t.space.sm : 0) + (head.icon ? 48 + t.space.sm : 0) + t.font.xl + 14

/** the title being renamed */
const Draft = Schema.Struct({ target: Schema.Literal("title"), text: Schema.String })

const PageModel = Schema.Struct({
	editing: Schema.Boolean,
	open: Schema.Array(Schema.String),
	draft: Schema.NullOr(Draft),
	sheet: Schema.NullOr(Schema.Literals(["comments", "more", "share", "publish"])),
	/** a link being made a card, after `block`: the address typed so far, and why the last one wasn't */
	linking: Schema.NullOr(Schema.Struct({ block: Schema.String, link: Schema.String, problem: Schema.NullOr(Schema.String) })),
	/** what the last Publish to web change asked, for its busy label */
	publishAsk: Schema.NullOr(Schema.Literals(["make", "stop", "indexing"])),
	outcomes: Schema.Array(Outcome),
	seq: Schema.Number,
	/** Ask AI, in a sheet over the editor */
	writer: Schema.NullOr(Writer),
	/** files on their way to storage, each shown on its card */
	uploads: Schema.Array(PageUpload),
	/** a linked page's actions, open from a long press on its link */
	linkMenu: ContextMenuState,
})

const DAY = 86_400_000

/** Sends a file to storage; each step comes back as `SentFile`. */
const send = (block: string, size: number, preview: string) =>
	SendFile.make({ block, size, preview }).pipe(Command.map((step) => PageMessage.SentFile({ block, step })))
const back = Router.Back.make().pipe(Command.asNoop)

/** An answer shows a few words at a time, as a model's stream would. */
const RevealWords = Command.make("doc-workspace/native/RevealWords", { args: { run: Schema.Number } }, ({ run }) =>
	Effect.as(Effect.sleep("40 millis"), PageMessage.RevealedWords({ run })))

/** Who "@" can name in a page: the people, and the workspace's pages. */
const mentionOptionsOf = (pages: ReadonlyArray<{ readonly id: string; readonly title: string; readonly icon?: string | undefined }>): ReadonlyArray<MentionOption> => [
	...people.filter((p) => p.id !== me.id).map((p) => ({ kind: "person", id: p.id, label: p.name })),
	...pages.map((p) => ({ kind: "page", id: p.id, label: p.title || "Untitled", href: pageHref(p.id), ...(p.icon === undefined ? {} : { icon: p.icon }) })),
]

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	notify: { gap: t.space.xs },
	// a control filling a grouped row
	groupedControl: { paddingHorizontal: t.space.lg, paddingVertical: t.space.md },
	notifyLabel: { ...t.type.meta, color: t.color.muted },
	// a page keeps a readable measure on a tablet
	content: { padding: t.space.xl, paddingBottom: t.space.xxl * 2, gap: t.space.xl, width: "100%", maxWidth: t.density.prose + t.space.xl * 2, alignSelf: "center" },
	trail: { ...t.type.meta, color: t.color.muted },
	trailLink: { alignSelf: "flex-start", maxWidth: "100%", minHeight: 28, justifyContent: "center", borderRadius: t.corner.control },
	trailDatabase: { color: t.color.accent },
	head: { gap: t.space.sm },
	toolEnd: { flexDirection: "row", alignItems: "center", marginStart: "auto" },
	boardHead: { flexDirection: "row", alignItems: "center", gap: t.space.xxs, paddingStart: t.space.lg, paddingEnd: t.space.sm, paddingVertical: t.space.xs, borderBottomWidth: t.stroke.hairline, borderBottomColor: t.color.line },
	boardTitle: { ...t.type.section, flex: 1, color: t.color.fg },
	icon: { fontSize: 40, lineHeight: 48 },
	title: { ...t.type.section, fontSize: t.font.xl + 6, lineHeight: t.font.xl + 14, color: t.color.fg },
	untitled: { color: t.color.faint },
	trust: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	trustText: { ...t.type.meta, flexShrink: 1, minWidth: 0, color: t.color.muted },
	tools: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	editBoard: { flexDirection: "row", paddingHorizontal: t.space.lg, paddingTop: t.space.sm },
	section: { gap: t.space.xs },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	link: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control, paddingHorizontal: t.space.sm, borderRadius: t.corner.control },
	linkPressed: { backgroundColor: t.color.hover },
	linkHeld: { backgroundColor: t.color.selected },
	linkText: { flex: 1, minWidth: 0, gap: 2 },
	linkTitle: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	excerpt: { ...t.type.meta, color: t.color.muted },
	emoji: { fontSize: t.font.lg, width: 24, textAlign: "center" },
	editHead: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.sm, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	editTitle: { flex: 1, minWidth: 0, borderRadius: t.corner.control },
} as const))

export const PageScreen = Native.component({
	name: "PageScreen",
	props: PageProps,
	model: PageModel,
	message: PageMessage,
	reads: {
		theme: themeSource,
		// while editing, Done sits in the app's bar
		bar: {
			provider: ScreenActions,
			optional: true,
			report: (model) => (model.editing ? [{ id: "done", label: "Done", tone: "primary" as const }] : []),
			onChange: ({ pressed }) => (pressed?.action === "done" ? PageMessage.PressedDone() : undefined),
		},
	},
	queries: {
		detail: { query: GetPage, args: ({ props }) => ({ id: props.id }) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		request: { query: GetMyRequest, args: ({ props }) => ({ page: props.id }) },
		notify: { query: GetNotify, args: () => ({}) },
	},
}).make({
	init: ($) => $.set({ editing: $.props.editing === true, open: [], draft: null, sheet: null, linking: null, publishAsk: null, outcomes: [], seq: 0, writer: null, uploads: [], linkMenu: contextMenuClosed }).run(ViewPage.make({ id: $.props.id })),
	update: {
		PressedRetry: ($) => $.run(ReloadDocs.make()),
		PressedOpen: ($, { page }) => $.run(Router.push(DocWorkspaceRoute, pageRoute(page)).pipe(Command.asNoop)),
		// a long press on a page's link offers its actions
		HeldLink: ($, { page }) => $.evolve({ linkMenu: { open: true, target: page, submenu: null } }),
		ChangedLinkMenu: ($, { menu }) => $.evolve({ linkMenu: menu }),
		PickedLinkAction: ($, { page, value }) => {
			const pick = pagePick(page, value)
			const closed = $.evolve({ linkMenu: contextMenuClosed })
			if (pick === undefined) return closed
			switch (pick._tag) {
				case "Open": return closed.run(Router.push(DocWorkspaceRoute, pageRoute(page)).pipe(Command.asNoop))
				case "Copy": return closed.run(CopyText.make({ text: pageLink(page) }).pipe(Command.map((copied) => PageMessage.CopiedLink({ copied }))))
				case "Move": return closed.run(MovePage.make(pick.move).pipe(Command.as(PageMessage.MovedPage({ page, to: pick.move.parent ?? pick.move.section }))))
				case "Trash": return closed.run(TrashPage.make({ page }).pipe(Command.as(PageMessage.TrashedLinked({ page }))))
			}
		},
		CopiedLink: ($, { copied }) => $.send(ToastProvider, showToast(copied ? { id: "link-copied", title: "Link copied", variant: "success" } : { id: "link-copied", title: "Couldn’t copy the link" })),
		MovedPage: ($, { page, to }) => {
			const tree = AsyncResult.getOrElse($.queries.workspace, () => null)?.pages ?? []
			const where = to === "workspace" ? "Teamspace" : to === "private" ? "Private" : tree.find((p) => p.id === to)?.title || "Untitled"
			return $.send(ToastProvider, showToast({ id: `moved:${page}`, title: `Moved to ${where}`, variant: "success" }))
		},
		TrashedLinked: ($, { page }) => $.send(ToastProvider, showToast({ id: `trashed:${page}`, title: "Moved to trash", variant: "success" })),
		PickedDatabaseView: ($, { collection, view }) => $.run(EditCollection.make({ collection, view })),
		RenamedDatabase: ($, { collection, title }) => $.run(EditCollection.make({ collection, title })),
		PressedRowTemplate: ($, { template }) => $.run(ApplyRowTemplate.make({ row: $.props.id, template })),
		PressedWhiteboard: ($) => $.evolve({ editing: false }).run(EditPage.make({ id: $.props.id, patch: { board: [] } })),
		PressedOpenDatabase: ($, { collection }) => $.run(Router.push(DocWorkspaceRoute, databaseRoute(collection)).pipe(Command.asNoop)),
		PressedNewRecord: ($, { collection }) => $.run(AddRecord.make({ collection })),
		PressedButton: ($, { steps }) => {
			if (!AsyncResult.isSuccess($.queries.detail)) return $.model
			const { page, collections } = $.queries.detail.value
			const { commands, problem } = pressButton(steps, page, collections, $.props.now)
			const ran = $.run(...commands)
			return problem === null ? ran : ran.send(ToastProvider, showToast({ id: `button:${page.id}`, title: "Couldn’t edit this page", description: problem, variant: "neutral" }))
		},
		PressedFavorite: ($, { favorite }) => $.run(FavoritePage.make({ page: $.props.id, favorite })),
		PressedEdit: ($) => $.evolve({ editing: true }),
		PressedDone: ($) => $.evolve({ editing: false, draft: null }),
		PressedToggle: ($, { block }) => $.evolve({ open: (open) => (open.includes(block) ? open.filter((b) => b !== block) : [...open, block]) }),
		TickedTodo: ($, { block, checked }) => {
			const page = AsyncResult.getOrElse($.queries.detail, () => null)?.page
			if (page === undefined) return $.model
			return $.run(EditPage.make({ id: $.props.id, patch: { blocks: page.blocks.map((b) => (b.id === block ? { ...b, checked } : b)) } }))
		},
		PressedTitle: ($) => {
			const page = AsyncResult.getOrElse($.queries.detail, () => null)?.page
			return page === undefined ? $.model : $.evolve({ draft: { target: "title", text: page.title } })
		},
		ChangedDraft: ($, { text }) => $.evolve({ draft: (d) => (d === null ? null : { ...d, text }) }),
		ClosedDraft: ($) => $.evolve({ draft: null }),
		PressedSaveDraft: ($) => {
			const title = $.model.draft?.text.trim()
			const closed = $.evolve({ draft: null })
			return title === undefined ? closed : closed.run(EditPage.make({ id: $.props.id, patch: { title } }))
		},
		EditedBlocks: ($, { blocks }) => $.run(EditPage.make({ id: $.props.id, patch: { blocks } })),
		AddedFile: ($, { block, name, size, type, preview }) => $.evolve({ uploads: (u) => addUpload(u, { block, name, size, type, preview }) }).run(send(block, size, preview)),
		SentFile: ($, { block, step }) => {
			const upload = $.model.uploads.find((u) => u.block === block)
			if (upload === undefined) return $.model
			if (step._tag === "Sent") return $.evolve({ uploads: (u) => changeUpload(u, block, (one) => ({ ...one, loaded: step.loaded })) })
			if (step._tag === "Failed") return $.evolve({ uploads: (u) => changeUpload(u, block, (one) => ({ ...one, failed: step.reason })) })
			const page = AsyncResult.getOrElse($.queries.detail, () => null)?.page
			const done = $.evolve({ uploads: (u) => changeUpload(u, block, () => null) })
			if (page === undefined) return done
			// the stored address replaces where it was on the phone
			const blocks = upload.type.startsWith("image/") ? storedImage(page.blocks, block, step.href) : storedFile(page.blocks, block, step.href, upload.type)
			return done.run(EditPage.make({ id: $.props.id, patch: { blocks } }))
		},
		CanceledUpload: ($, { block }) => $.evolve({ uploads: (u) => changeUpload(u, block, cancelUpload) }).run(Command.interrupt(SendFile, { block })),
		RetriedUpload: ($, { block }) => {
			const upload = $.model.uploads.find((u) => u.block === block)
			return upload === undefined ? $.model : $.evolve({ uploads: (u) => changeUpload(u, block, retryUpload) }).run(send(block, upload.size, upload.preview))
		},
		OpenedFile: ($, { href }) => $.run(Open.make({ url: href }).pipe(Command.asNoop)),
		OpenedWriter: ($, { range, text, picked }) => $.evolve({ writer: openWriter($.model.writer, range, text, picked) }),
		PickedEditorCommand: ($, { command, block }) => {
			const found = AsyncResult.getOrElse($.queries.detail, () => null)?.page.blocks.find((b) => b.id === block)
			if (command === LINK) return $.evolve({ linking: { block, link: "", problem: null } })
			if (command !== WRITER) return $.model
			const end = { block, offset: found === undefined ? 0 : plainText(found.content).length }
			return $.evolve({ writer: openWriter($.model.writer, { anchor: end, focus: end }, "", false) })
		},
		ChangedLink: ($, { link }) => ($.model.linking === null ? $.model : $.evolve({ linking: { ...$.model.linking, link, problem: null } })),
		PressedAddLink: ($) => {
			const asked = $.model.linking
			if (asked === null || asked.link.trim() === "") return $.model
			return $.run(PreviewLink.make({ link: asked.link }).pipe(Command.match({
				onSuccess: (embed) => PageMessage.GotLink({ block: asked.block, embed }),
				onFailure: (e) => PageMessage.RefusedLink({ reason: e.reason }),
			})))
		},
		ClosedLink: ($) => $.evolve({ linking: null }),
		RefusedLink: ($, { reason }) => ($.model.linking === null ? $.model : $.evolve({ linking: { ...$.model.linking, problem: reason } })),
		GotLink: ($, { block, embed }) => {
			const page = AsyncResult.getOrElse($.queries.detail, () => null)?.page
			if (page === undefined) return $.evolve({ linking: null })
			let n = 0
			return $.evolve({ linking: null }).run(EditPage.make({ id: $.props.id, patch: { blocks: insertEmbed(page.blocks, block, embed, () => `${embed.id}-b${n++}`).blocks } }))
		},
		AskedWriter: ($, { prompt, preset }) => {
			const w = $.model.writer
			const page = AsyncResult.getOrElse($.queries.detail, () => null)?.page
			if (w === null || page === undefined) return $.model
			const next = askWriter(w, prompt, preset)
			return $.evolve({ writer: next }).run(
				WriteWithAi.make({ action: preset, prompt, text: w.text, title: page.title, page: page.blocks.map((b) => plainText(b.content)).join("\n") })
					.pipe(Command.map((answer) => PageMessage.WroteAnswer({ run: next.run, answer }))),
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
			const page = AsyncResult.getOrElse($.queries.detail, () => null)?.page
			if (w === null || w.status !== "proposed" || page === undefined) return $.model
			return $.evolve({ writer: null, seq: (n) => n + 1 }).run(EditPage.make({ id: $.props.id, patch: { blocks: keptWriting(page.blocks, w, option, $.model.seq) } }))
		},
		ClosedWriter: ($) => $.evolve({ writer: null }),
		DecidedChange: ($, { suggestion, index, how, force }) =>
			$.run(DecideChange.make({ page: $.props.id, suggestion, index, how, force }).pipe(Command.match({
				onSuccess: (conflict) => PageMessage.FoundConflict({ conflict }),
				onFailure: () => PageMessage.FoundConflict({ conflict: "missing" }),
			}))),
		SettledSuggestion: ($, { suggestion, how }) => $.run(SettleSuggestion.make({ page: $.props.id, suggestion, how }).pipe(Command.match({
			onSuccess: () => PageMessage.FoundConflict({ conflict: null }),
			onFailure: () => PageMessage.FoundConflict({ conflict: "missing" }),
		}))),
		FoundConflict: ($, { conflict }) =>
			conflict === null ? $.model : $.send(ToastProvider, showToast(conflict === "missing"
				? { id: `conflict:${$.model.seq}`, title: "This page is gone", description: "It may be in the trash.", variant: "neutral" }
				: { id: `conflict:${$.model.seq}`, title: conflict === "gone" ? "That block is gone from the page" : "The page changed there since", description: "Accept anyway to take the suggestion over it.", variant: "neutral" })),
		MovedBlocks: ($, { to, blocks }) => {
			const target = AsyncResult.isSuccess($.queries.workspace) ? $.queries.workspace.value.pages.find((p) => p.id === to) : undefined
			const count = blocks.length === 1 ? "Block" : `${blocks.length} blocks`
			return $.run(MoveBlocks.make({ to, blocks })).send(ToastProvider, showToast({ id: `${MOVED_BLOCKS}${to}`, title: `${count} moved to ${target?.title || "another page"}`, variant: "success" }))
		},
		PressedComments: ($) => $.evolve({ sheet: "comments" }),
		PressedMore: ($) => $.evolve({ sheet: "more" }),
		// the page as Markdown, its databases as tables, to the phone's share sheet
		PressedExport: ($) => $.evolve({ sheet: null }).run(PageMarkdown.make({ page: $.props.id }).pipe(Command.match({
			onSuccess: ({ title, markdown }) => PageMessage.GotMarkdown({ title, markdown }),
			onFailure: () => PageMessage.FoundConflict({ conflict: "missing" }),
		}))),
		GotMarkdown: ($, { title, markdown }) => $.run(ShareSheet.make({ message: markdown, title, subject: title }).pipe(Command.asNoop)),
		PressedShare: ($) => $.evolve({ sheet: "share" }),
		RequestedShareRole: ($, { id, role }) => $.run(ChangeSharing.make({ page: $.props.id, role: { id, role } })),
		RequestedShareRemove: ($, { id }) => $.run(ChangeSharing.make({ page: $.props.id, remove: id })),
		RequestedShareGeneral: ($, { value }) => $.run(ChangeSharing.make({ page: $.props.id, general: value })),
		AddedShare: ($, { ids, role }) => $.run(ChangeSharing.make({ page: $.props.id, add: { ids, role } })),
		ClosedSheet: ($) => $.evolve({ sheet: null }),
		RequestedPost: ($, { request, thread, body }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-20), pending(request)] }).run(
				PostComment.make({ comment: { page: $.props.id, thread, body, anchor: null } }).pipe(Command.map(() => PageMessage.Settled({ request }))),
			),
		RequestedEditComment: ($, { request, comment, body }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-20), pending(request)] }).run(EditComment.make({ page: $.props.id, comment, body }).pipe(Command.map(() => PageMessage.Settled({ request })))),
		RequestedDeleteComment: ($, { request, comment }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-20), pending(request)] }).run(DeleteComment.make({ page: $.props.id, comment }).pipe(Command.map(() => PageMessage.Settled({ request })))),
		Settled: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		RequestedResolve: ($, { thread, resolved }) => $.run(ResolveThread.make({ page: $.props.id, thread, resolved })),
		PressedVerify: ($, { remove }) =>
			$.evolve({ sheet: null, seq: (n) => n + 1 })
				.run(VerifyPage.make({ page: $.props.id, until: new Date(Date.parse($.props.now) + 90 * DAY).toISOString(), remove, at: $.props.now }))
				.send(ToastProvider, showToast({ id: `verify:${$.props.id}:${$.model.seq}`, title: remove ? "Verification removed" : "Verified for 90 days", variant: "success" })),
		PressedNewSubpage: ($) => {
			const pages = AsyncResult.getOrElse($.queries.workspace, () => null)?.pages ?? []
			return $.evolve({ sheet: null }).run(CreatePage.make({ parent: $.props.id, section: sectionOf(pages, $.props.id) }).pipe(Command.map((id) => PageMessage.CreatedSubpage({ id }))))
		},
		CreatedSubpage: ($, { id }) => $.run(Router.push(DocWorkspaceRoute, pageRoute(id)).pipe(Command.asNoop)),
		PressedTrash: ($) => $.evolve({ sheet: null }).run(TrashPage.make({ page: $.props.id }).pipe(Command.map((next) => PageMessage.Trashed({ next })))),
		PickedStyle: ($, change) => {
			const page = AsyncResult.getOrElse($.queries.detail, () => null)?.page
			if (page == null) return $.model
			const was = page.style ?? plainStyle
			const font = change.font === "serif" || change.font === "mono" || change.font === "default" ? change.font : was.font
			return $.run(SetPageStyle.make({ page: page.id, style: { ...was, font, small: change.small ?? was.small } }).pipe(Command.match({ onSuccess: () => PageMessage.FoundConflict({ conflict: null }), onFailure: () => PageMessage.FoundConflict({ conflict: "missing" }) })))
		},
		PickedNotify: ($, { level }) => $.run(SetNotify.make({ change: { page: { page: $.props.id, level: Schema.is(WatchLevel)(level) ? level : null } } })),
		PressedPublish: ($) => $.evolve({ sheet: "publish" }),
		RequestedPublish: ($, { published, indexing }) => {
			const was = AsyncResult.getOrElse($.queries.detail, () => null)?.web.published ?? null
			return $.evolve({ publishAsk: !published ? "stop" : was === null ? "make" : "indexing" }).run(PublishPage.make({ page: $.props.id, published, indexing }))
		},
		RequestedAccess: ($, { role, note }) => $.run(RequestAccess.make({ page: $.props.id, role, note })),
		PressedHome: ($) => $.run(Router.push(DocWorkspaceRoute, DocWorkspaceRoute.Home()).pipe(Command.asNoop)),
		Trashed: ($) => $.send(ToastProvider, showToast({ id: `trashed:${$.props.id}`, title: "Moved to trash", variant: "success" })).run(back),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { id, now } = h.props
		const result = h.queries.detail
		// a page that's gone reads the same as one the person can't open, so a link gives nothing away
		if (AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "PageNotFound")) {
			const mine = AsyncResult.getOrElse(h.queries.request, () => null)
			return h.scroll.style(s.screen).contentContainerStyle({ ...s.content, alignItems: "center" }).children(
				AccessRequest(h, {
					key: `access:${id}`,
					props: {
						roles: requestRoles, defaultRole: "edit", title: "You can’t open this page",
						status: mine?.status ?? "none", ...(mine?.role === undefined ? {} : { asked: mine.role }), busy: h.isRunning(RequestAccess),
					},
					onEmit: { RequestedAccess: ({ role, note }) => PageMessage.RequestedAccess({ role, note }) },
				}),
				Button(h, { label: "Go to the wiki", size: "sm", emphasis: "ghost", onPress: PageMessage.PressedHome() }),
			)
		}
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the page", fill: true, retry: PageMessage.PressedRetry(), copy: { PageNotFound: { sentence: "This page is gone.", nextStep: "It may be in the trash." } }, ready: () => null }),
			)
		}
		const { page, collections, threads, linkedFrom, editedAt, sharing, web, suggestions } = result.value
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => null)
		const tree = workspace?.pages ?? []
		const byId = new Map(tree.map((p) => [p.id, p]))
		// a row's page runs through the page holding its database, then the database, which a tap opens
		const trail = page.row === undefined
			? ancestorsOf(tree, id).toReversed().map((p) => byId.get(p)?.title || "Untitled")
			: pageTrail(tree, page, { title: collections[page.row]?.title ?? "", href: "" }).slice(0, -1).map((c) => c.label)
		const rowTemplates = page.row === undefined ? [] : collections[page.row]?.templates ?? []
		const subpages = tree.filter((p) => p.parent === id)
		const favorite = workspace?.favorites.includes(id) ?? false
		const open = threads.filter((t) => t.resolved !== true)
		const state = verificationState(page.verification, now)

		const pageRow = (key: string, target: string, icon: string | undefined, title: string, excerpt?: string) =>
			Pressable(h, { onPress: PageMessage.PressedOpen({ page: target }), onLongPress: PageMessage.HeldLink({ page: target }), props: { ...pressFeedback(s.linkPressed) } })
				.key(key)
				// marked while its actions are open
				.style({ ...s.link, ...(model.linkMenu.open && model.linkMenu.target === target ? s.linkHeld : {}) })
				.prop("role", "link")
				.prop("accessibilityLabel", excerpt === undefined ? title : `${title}. ${excerpt}`)
				.children(
					h.text.style(s.emoji).prop("importantForAccessibility", "no").children(icon ?? "📄"),
					h.view.style(s.linkText).children(
						h.text.style(s.linkTitle).prop("numberOfLines", 1).children(title || "Untitled"),
						excerpt !== undefined && h.text.style(s.excerpt).prop("numberOfLines", 2).children(excerpt),
					),
				)

		const titleText = h.text.style({ ...s.title, ...(page.title === "" ? s.untitled : {}) }).prop("role", "heading").children(page.title || "Untitled")

		const editButton = Button(h, { label: "Edit", size: "sm", icon: Icon(h, "pencil", 14), onPress: PageMessage.PressedEdit(), testID: "page-edit" })

		// editing, the page is the block editor under its title: it scrolls, and its toolbar rides the keyboard
		const editor = h.view.style(s.screen).children(
			h.view.style(s.editHead).children(
				Pressable(h, { onPress: PageMessage.PressedTitle(), props: { ...pressFeedback(s.linkPressed) } })
					.style(s.editTitle)
					.prop("role", "button")
					.prop("accessibilityLabel", `Edit title: ${page.title || "Untitled"}`)
					.prop("testID", "page-title")
					.children(h.text.style({ ...s.title, ...(page.title === "" ? s.untitled : {}) }).prop("numberOfLines", 2).children(`${page.icon === undefined ? "" : `${page.icon} `}${page.title || "Untitled"}`)),
			),
			// a page with nothing on it yet can still become a whiteboard
			page.blocks.length === 0 && page.row === undefined && h.view.style(s.editBoard).children(
				Button(h, { label: "Make it a whiteboard", size: "sm", emphasis: "ghost", icon: Icon(h, "board", 14), onPress: PageMessage.PressedWhiteboard(), testID: "page-whiteboard" }),
			),
			Editor(h, {
				key: `editor:${id}`,
				props: { id: `page-${id}`, label: page.title || "Untitled", blocks: page.blocks, mentions: true, mentionOptions: mentionOptionsOf(tree), dates: { now, reminders: true }, emptyPlaceholder: "Write something, or type / for blocks", moveTargets: moveTargetsFor(id, tree, workspace?.favorites ?? []),
					// the page's own databases, which a button can add rows to
					actions: [{ id: WRITER, label: "Ask AI", agent: true, icon: "spark" }],
					// pictures and files from the phone, each sent to storage from its card
					files: true,
					uploads: editorUploads(model.uploads),
					commands: [
						{ id: WRITER, label: "Ask AI", description: "Summarize, brainstorm or keep writing.", group: "AI", glyph: "✦", keywords: ["ai", "write", "summarize", "brainstorm", "continue"] },
						{ id: LINK, label: "Link preview", description: "A link as a card: a doc or ticket from a connected app, or a bookmark.", group: "Media", glyph: "🔗", keywords: ["link", "bookmark", "preview", "url", "embed"] },
					],
					buttonTargets: page.blocks.flatMap((block) => {
						const found = block.type === "database" && block.embed !== undefined ? collections[block.embed.id] : undefined
						return found === undefined ? [] : [{ id: block.embed!.id, title: found.title, fields: fieldsOf(found) }]
					}),
					...buttonRowOf(page, collections) },
				onEmit: only({
					RequestedChange: ({ blocks }) => PageMessage.EditedBlocks({ blocks }),
					RequestedUpload: ({ block, name, size, type, preview }) => PageMessage.AddedFile({ block, name, size, type, preview }),
					RequestedCancelUpload: ({ block }) => PageMessage.CanceledUpload({ block }),
					RequestedRetryUpload: ({ block }) => PageMessage.RetriedUpload({ block }),
					RequestedOpenLink: ({ href }) => (page.blocks.some((b) => b.embed?.kind === "file" && b.embed.href === href) ? PageMessage.OpenedFile({ href }) : undefined),
					RequestedMoveBlocks: ({ to, blocks }) => PageMessage.MovedBlocks({ to, blocks }),
					RequestedPressButton: ({ steps }) => PageMessage.PressedButton({ steps }),
					RequestedAction: ({ action, range, text }) => (action === WRITER ? PageMessage.OpenedWriter({ range, text, picked: text.trim() !== "" }) : undefined),
					RequestedPickCommand: ({ command, block }) => PageMessage.PickedEditorCommand({ command, block }),
				}),
			}),
		)

		// a whiteboard: the page's head in a line, then the canvas, which takes the drags the scroll would
		const board = page.board === undefined ? null : h.view.style(s.screen).children(
			h.view.style(s.boardHead).children(
				h.text.style({ ...s.boardTitle, ...(page.title === "" ? s.untitled : {}) }).prop("role", "heading").prop("numberOfLines", 1).children(`${page.icon === undefined ? "" : `${page.icon} `}${page.title || "Untitled"}`),
				Button(h, { label: open.length > 0 ? `Comments, ${open.length} open` : "Comments", size: "sm", iconOnly: true, emphasis: "ghost", icon: Icon(h, "chat", 16), onPress: PageMessage.PressedComments(), testID: "page-comments" }),
				Button(h, { label: "Share", size: "sm", iconOnly: true, emphasis: "ghost", icon: Icon(h, "people", 16), onPress: PageMessage.PressedShare(), testID: "page-share" }),
				Button(h, { label: "More", size: "sm", iconOnly: true, emphasis: "ghost", icon: Icon(h, "more", 16), onPress: PageMessage.PressedMore() }),
			),
			Whiteboard(h, { key: `board:${id}`, props: { page: id, title: page.title, shapes: page.board } }),
		)

		return h.view.style(s.screen).prop("testID", `page-${id}`).children(
			model.editing ? editor : board !== null ? board : h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").pipe(pageScroll(h, h.props.page)).children(
				h.view.style(s.head).children(
					trail.length > 0 && (page.row === undefined
						? h.text.style(s.trail).prop("numberOfLines", 1).children(trail.join(" / "))
						: Pressable(h, { onPress: PageMessage.PressedOpenDatabase({ collection: page.row }), props: { ...pressFeedback(s.linkPressed) } })
							.style(s.trailLink)
							.prop("role", "link")
							.prop("accessibilityLabel", `Open ${trail.at(-1)}`)
							.prop("testID", "page-database")
							.children(h.text.style({ ...s.trail, ...s.trailDatabase }).prop("numberOfLines", 1).children(trail.join(" / ")))),
					page.icon !== undefined && h.text.style(s.icon).prop("importantForAccessibility", "no").children(page.icon),
					titleText,
					h.view.style(s.trust).children(
						state !== "none" && Icon(h, "check", { size: 14, color: state === "verified" ? theme.color.success : theme.color.warning }),
						h.text.style(s.trustText).children([
							state === "none" ? null : verificationLabel(page.verification, now),
							page.owner === undefined ? null : `Owner ${nameOf(page.owner)}`,
							`Edited ${since(editedAt, now)}`,
							web.published !== null || web.via !== null ? "On the web" : null,
						// each part kept whole, so a narrow screen breaks the line between them
						].filter((x) => x !== null).map((x) => x.replaceAll(" ", "\u00a0")).join(" · ")),
					),
					page.record !== undefined && page.row !== undefined && FieldRows(h, { fields: fieldsOf(collections[page.row] ?? { title: "", items: [] }), item: { ...page.record, title: page.title } }),
					h.view.style(s.tools).children(
						Button(h, { label: open.length > 0 ? `Comments ${open.length}` : "Comments", size: "sm", icon: Icon(h, "chat", 14), onPress: PageMessage.PressedComments(), testID: "page-comments" }),
						editButton,
						// the rest as icons, so the row stays one line on a phone
						h.view.style(s.toolEnd).children(
							Button(h, { label: "Share", size: "sm", iconOnly: true, emphasis: "ghost", icon: Icon(h, "people", 16), onPress: PageMessage.PressedShare(), testID: "page-share" }),
							Button(h, { label: favorite ? "Starred" : "Star", size: "sm", iconOnly: true, emphasis: "ghost", icon: Icon(h, "star", { size: 16, color: favorite ? theme.color.warning : theme.color.muted }), onPress: PageMessage.PressedFavorite({ favorite: !favorite }) }),
							Button(h, { label: "More", size: "sm", iconOnly: true, emphasis: "ghost", icon: Icon(h, "more", 16), onPress: PageMessage.PressedMore() }),
						),
					),
				),
				...suggestions.map((suggestion) => SuggestedEdits(h, {
					key: `suggestion:${suggestion.id}`,
					props: { id: suggestion.id, by: suggestion.by, summary: suggestion.summary, changes: suggestion.changes },
					onEmit: {
						RequestedAccept: ({ index, force }) => PageMessage.DecidedChange({ suggestion: suggestion.id, index, how: "accept", force }),
						RequestedReject: ({ index }) => PageMessage.DecidedChange({ suggestion: suggestion.id, index, how: "reject", force: false }),
						RequestedSettle: ({ how }) => PageMessage.SettledSuggestion({ suggestion: suggestion.id, how }),
					},
				})),
				page.blocks.length === 0 && rowTemplates.length > 0
					? h.view.style(s.section).children(
						h.text.style(s.heading).prop("role", "heading").children("Start from a template"),
						h.view.style(s.tools).children(...rowTemplates.map((t) => Button(h, { label: t.label, size: "sm", onPress: PageMessage.PressedRowTemplate({ template: t.id }), testID: `row-template-${t.id}` }).key(t.id))),
					)
					// a page with nothing written but pages inside (a folder) reads as its pages
					: page.blocks.length === 0 && subpages.length > 0
					? null
					: page.blocks.length === 0
					? h.view.style(s.section).children(
						EmptyState(h, { title: "This page is empty", hint: page.row === undefined ? "Tap Edit to write something, or make it a whiteboard." : "Tap Edit to write something.", density: "compact" }),
						page.row === undefined && h.view.style({ ...s.tools, justifyContent: "center" }).children(Button(h, { label: "Whiteboard", size: "sm", onPress: PageMessage.PressedWhiteboard(), testID: "page-whiteboard" })),
					)
					: Blocks(h, {
						blocks: page.blocks,
						face: page.style,
						collections,
						open: model.open,
						onTick: (block, checked) => PageMessage.TickedTodo({ block, checked }),
						onToggle: (block) => PageMessage.PressedToggle({ block }),
						onOpen: (target) => PageMessage.PressedOpen({ page: target }),
						onHold: (target) => PageMessage.HeldLink({ page: target }),
						onFile: (href) => PageMessage.OpenedFile({ href }),
						onDatabase: (collection, request) => {
							switch (request._tag) {
								case "View": return PageMessage.PickedDatabaseView({ collection, view: request.view })
								case "Rename": return PageMessage.RenamedDatabase({ collection, title: request.title })
								case "Open": return PageMessage.PressedOpenDatabase({ collection })
								case "Create": return PageMessage.PressedNewRecord({ collection })
								case "OpenRow": return PageMessage.PressedOpen({ page: request.row })
							}
						},
					}),
				subpages.length > 0 && h.view.style(s.section).children(
					h.text.style(s.heading).prop("role", "heading").children("Pages inside"),
					...subpages.map((p) => pageRow(`sub-${p.id}`, p.id, p.icon, p.title)),
				),
				linkedFrom.length > 0 && h.view.style(s.section).children(
					h.text.style(s.heading).prop("role", "heading").children("Linked from"),
					...linkedFrom.map((l) => pageRow(`from-${l.id}`, l.id, l.icon, l.title, l.excerpt)),
				),
			),
			Sheet(h, {
				key: "writer",
				open: model.writer !== null,
				title: "Ask AI",
				onOpenChange: (o) => (o ? undefined : PageMessage.ClosedWriter()),
				children: model.writer === null ? [] : [
					InlineAi(h, {
						key: "writer",
						props: {
							id: `writer-${id}`,
							status: model.writer.status,
							result: writerText(model.writer),
							...(writesBelow(model.writer.preset, model.writer.picked) ? {} : { original: model.writer.text }),
							prompt: model.writer.prompt,
							presets: writingActionsFor(model.writer.picked).map(({ id: action, label, prompt, group }) => ({ id: action, label, prompt, group })),
							keepOptions: writingKeepOptions(model.writer.preset, model.writer.picked),
							placeholder: model.writer.picked ? "Ask AI to edit or write…" : "Ask AI to write…",
						},
						onEmit: {
							RequestedGenerate: ({ prompt, preset }) => PageMessage.AskedWriter({ prompt, preset }),
							RequestedRetry: ({ prompt }) => PageMessage.AskedWriter({ prompt, preset: model.writer?.preset ?? null }),
							RequestedKeep: ({ option }) => PageMessage.KeptWriting({ option }),
							RequestedDiscard: () => PageMessage.ClosedWriter(),
							RequestedStop: () => PageMessage.StoppedWriter(),
						},
					}),
				],
			}),
			// a linked page's actions, from a long press on its link
			ContextMenu(h, {
				key: "link-menu",
				state: model.linkMenu,
				onStateChange: (menu) => PageMessage.ChangedLinkMenu({ menu }),
				title: tree.find((p) => p.id === model.linkMenu.target)?.title || "Untitled",
				entries: model.linkMenu.target === null ? [] : pageMenu(tree, model.linkMenu.target),
				onSelect: (event, target) => (event._tag === "RequestedPick" && target !== null ? PageMessage.PickedLinkAction({ page: target, value: event.value }) : undefined),
				view: () => h.view,
			}),
			Sheet(h, {
				key: "link",
				open: model.linking !== null,
				title: "Link preview",
				onOpenChange: (o) => (o ? undefined : PageMessage.ClosedLink()),
				children: model.linking === null ? [] : [
					TextField(h, { key: "link", label: "Link", value: model.linking.link, placeholder: "https://drive.oakline.example/doc/q1-planning", autoCapitalize: "none", keyboard: "url", onSubmit: PageMessage.PressedAddLink(), onChange: (link) => PageMessage.ChangedLink({ link }), testID: "link-address",
						...(model.linking.problem === null ? {} : { error: model.linking.problem }) }),
				],
				footer: [Button(h, { label: h.isRunning(PreviewLink) ? "Adding…" : "Add", tone: "primary", disabled: model.linking === null || model.linking.link.trim() === "" || h.isRunning(PreviewLink), onPress: PageMessage.PressedAddLink(), testID: "link-add" })],
			}),
			Sheet(h, {
				key: "draft",
				open: model.draft !== null,
				title: "Title",
				onOpenChange: (o) => (o ? undefined : PageMessage.ClosedDraft()),
				children: [
					TextField(h, { key: "draft", label: "Title", value: model.draft?.text ?? "", onChange: (text) => PageMessage.ChangedDraft({ text }), testID: "page-draft" }),
				],
				footer: [Button(h, { label: "Save", tone: "primary", onPress: PageMessage.PressedSaveDraft(), testID: "page-draft-save" })],
			}),
			Sheet(h, {
				key: "comments",
				open: model.sheet === "comments",
				title: "Comments",
				onOpenChange: (o) => (o ? undefined : PageMessage.ClosedSheet()),
				children: [
					Comments(h, {
						key: `comments:${id}`,
						props: { label: `Comments on ${page.title || "Untitled"}`, threads, me, mentionables: people, can: ["comment", "resolve"], now, outcomes: model.outcomes, empty: "No comments yet." },
						onEmit: {
							RequestedPost: ({ request, thread, body }) => PageMessage.RequestedPost({ request, thread, body }),
							RequestedEdit: ({ request, comment, body }) => PageMessage.RequestedEditComment({ request, comment, body }),
							RequestedDelete: ({ request, comment }) => PageMessage.RequestedDeleteComment({ request, comment }),
							RequestedResolve: ({ thread, resolved }) => PageMessage.RequestedResolve({ thread, resolved }),
							RequestedReaction: () => undefined,
							RequestedStop: () => undefined,
						},
					}),
				],
			}),
			Share(h, {
				key: `share:${id}`,
				props: {
					objectName: page.title || "Untitled",
					roles,
					entries: sharing.entries,
					candidates: shareCandidates(sharing.entries),
					inviteEmails: true,
					defaultRole: "edit",
					can: ["manage"],
					layout: "dialog",
					open: model.sheet === "share",
					link: pageLink(page.id),
					general: generalAccess(sharing.general, workspace === null ? undefined : teamspaceOf({ tree: workspace.pages, teamspaces: workspace.teamspaces }, page.id)?.name),
				},
				onEmit: only({
					RequestedRole: ({ id, role }) => PageMessage.RequestedShareRole({ id, role }),
					RequestedRemove: ({ id }) => PageMessage.RequestedShareRemove({ id }),
					RequestedGeneral: ({ value }) => PageMessage.RequestedShareGeneral({ value }),
					RequestedAdd: ({ id, role }) => PageMessage.AddedShare({ ids: [id], role }),
					RequestedInvite: ({ emails, role }) => PageMessage.AddedShare({ ids: emails, role }),
					RequestedClose: () => PageMessage.ClosedSheet(),
				}),
			}),
			Sheet(h, {
				key: "publish",
				open: model.sheet === "publish",
				title: "Publish to web",
				onOpenChange: (o) => (o ? undefined : PageMessage.ClosedSheet()),
				children: [
					PublicLink(h, {
						key: `publish:${id}`,
						props: {
							id,
							title: page.title || "Untitled",
							url: web.published === null ? null : publicLink(web.published.link),
							scope: "Anyone with the link can read it and the pages under it, without signing in.",
							indexing: web.published?.indexing ?? false,
							via: web.via?.title ?? null,
							can: ["share"],
							pending: h.isRunning(PublishPage) ? model.publishAsk : null,
						},
						onEmit: {
							RequestedLink: () => PageMessage.RequestedPublish({ published: true, indexing: false }),
							RequestedStop: () => PageMessage.RequestedPublish({ published: false, indexing: false }),
							RequestedIndexing: ({ indexing }) => PageMessage.RequestedPublish({ published: true, indexing }),
						},
					}),
				],
			}),
			Sheet(h, {
				key: "more",
				open: model.sheet === "more",
				title: page.title || "Untitled",
				onOpenChange: (o) => (o ? undefined : PageMessage.ClosedSheet()),
				ground: "grouped",
				children: [
					GroupedSection(h, { key: "page", icons: true, rows: [
						state === "none" || state === "expired" || state === "expiring"
							? GroupedRow(h, { label: "Verify for 90 days", icon: "check", role: "button", onPress: PageMessage.PressedVerify({ remove: false }) })
							: GroupedRow(h, { label: "Remove verification", icon: "check", role: "button", onPress: PageMessage.PressedVerify({ remove: true }) }),
						GroupedRow(h, { label: web.published !== null ? "On the web" : "Publish to web", icon: "globe", onPress: PageMessage.PressedPublish(), testID: "page-publish" }),
						GroupedRow(h, { label: "New page inside", icon: "plus", role: "button", onPress: PageMessage.PressedNewSubpage() }),
						GroupedRow(h, { label: "Export as Markdown", icon: "upload", role: "button", onPress: PageMessage.PressedExport(), testID: "page-export" }),
					] }),
					AsyncResult.isSuccess(h.queries.notify) && GroupedSection(h, { key: "notify", title: "Notify me", rows: [
						h.view.key("notify").style(s.groupedControl).children(SegmentedControl(h, {
							key: "notify",
							label: "Notify me",
							value: ownLevel(h.queries.notify.value, id) ?? "inherit",
							fullWidth: true,
							size: "sm",
							options: [{ value: "inherit", label: "Workspace" }, ...watchChoices.map((c) => ({ value: c.id, label: c.short }))],
							onChange: (level) => PageMessage.PickedNotify({ level }),
							testID: "page-notify",
						})),
					] }),
					GroupedSection(h, { key: "style", title: "Text", rows: [
						h.view.key("font").style(s.groupedControl).children(SegmentedControl(h, {
							key: "font",
							label: "Font",
							value: (page.style ?? plainStyle).font,
							fullWidth: true,
							size: "sm",
							options: [{ value: "default", label: "Default" }, { value: "serif", label: "Serif" }, { value: "mono", label: "Mono" }],
							onChange: (font) => PageMessage.PickedStyle({ font }),
							testID: "page-font",
						})),
						GroupedRow(h, { key: "small", label: "Small text", end: Switch(h, { ariaLabel: "Small text", checked: (page.style ?? plainStyle).small, onToggle: (small) => PageMessage.PickedStyle({ small }), testID: "page-small" }) }),
					] }),
					GroupedSection(h, { key: "trash", rows: [
						GroupedRow(h, { label: "Move to trash", tone: "danger", role: "button", onPress: PageMessage.PressedTrash(), testID: "page-trash" }),
					] }),
				],
			}),
		)
	},
})
