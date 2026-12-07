import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { type Block, linkMentions, type MentionRef, mentionRef, parseInline, plainText, toMarkdown } from "../../../../Blocks.ts"
import { accepted, Outcome, pending } from "../../../../domain/Outcome.ts"
import { ancestorsOf, sectionOf } from "../../../../domain/PageTree.ts"
import { Button } from "../../../../native/Button.ts"
import { Comments } from "../../../../native/Comments.ts"
import { Composer } from "../../../../native/Composer.ts"
import { only } from "../../../../Emit.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Icon } from "../../../../native/Icon.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { since } from "../../../shared/clock.ts"
import { me, nameOf, people, verificationLabel, verificationState } from "../../domain/Doc.ts"
import { GetPage } from "../../queries/GetPage.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { DocWorkspaceRoute, pageRoute } from "../../routes.ts"
import { Blocks } from "../blocks.ts"

import { CreatePage, DeleteComment, EditComment, EditPage, FavoritePage, PostComment, ResolveThread, TrashPage, VerifyPage, ViewPage } from "../../writes.ts"

// One page on a phone: its trail, title and trust, the blocks to read, the pages inside it and the
// pages that link here. Star, Comments and Edit sit under the title. In edit mode a tap on a block
// opens its text in a sheet; Add text writes a new paragraph at the end. More holds Verify, New
// subpage and Move to trash.

const PageMessage = UiSchema.TaggedEnum({
	PressedOpen: { page: Schema.String },
	PressedFavorite: { favorite: Schema.Boolean },
	PressedEdit: {},
	PressedDone: {},
	PressedToggle: { block: Schema.String },
	TickedTodo: { block: Schema.String, checked: Schema.Boolean },
	PressedBlock: { block: Schema.String },
	PressedTitle: {},
	PressedAddText: {},
	ChangedDraft: { text: Schema.String },
	PressedSaveDraft: {},
	/** the composer's Save: the text with its marks and mentions */
	SavedText: { text: Schema.String },
	PressedDeleteBlock: {},
	ClosedDraft: {},
	PressedComments: {},
	PressedMore: {},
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
})

const PageProps = Schema.Struct({
	id: Schema.String,
	now: Schema.String,
	/** the block a citation or a backlink opened the page at */
	block: Schema.NullOr(Schema.String),
})

/** `title`, a block's id, or `new` for a paragraph at the end */
const Draft = Schema.Struct({ target: Schema.String, text: Schema.String })

const PageModel = Schema.Struct({
	editing: Schema.Boolean,
	open: Schema.Array(Schema.String),
	draft: Schema.NullOr(Draft),
	sheet: Schema.NullOr(Schema.Literals(["comments", "more"])),
	outcomes: Schema.Array(Outcome),
	seq: Schema.Number,
})

const DAY = 86_400_000
const back = Router.Back.make().pipe(Command.asNoop)

/** A block's text as the field edits it: Markdown marks, no block prefix. */
/** Who and what "@" can name in a page's text: the people, and every page already mentioned in it. */
const mentionRefsOf = (blocks: ReadonlyArray<Block>): ReadonlyArray<MentionRef> => [
	...people.map((p) => mentionRef("person", p.id, p.name)),
	...blocks.flatMap((b) => b.content.flatMap((i) => (i.mention === undefined || i.mention.kind === "person" ? [] : [i.mention]))),
]

/** What saving a draft changes: the title, a new paragraph at the end, or one block's text; null for nothing. */
const patchOf = (blocks: ReadonlyArray<Block>, draft: { readonly target: string; readonly text: string }, newId: string) => {
	const inline = (text: string) => linkMentions(parseInline(text), mentionRefsOf(blocks))
	if (draft.target === "title") return { title: draft.text.trim() }
	if (draft.target === "new") {
		if (draft.text.trim() === "") return null
		const block: Block = { id: newId, type: "paragraph", content: inline(draft.text) }
		return { blocks: [...blocks, block] }
	}
	return {
		blocks: blocks.map((b) =>
			b.id !== draft.target ? b : { ...b, content: b.type === "code" ? [{ text: draft.text }] : inline(draft.text.replace(/\n+/gu, " ")) }),
	}
}

const blockText = (block: Block) =>
	block.type === "code" ? plainText(block.content) : toMarkdown([{ ...block, type: "paragraph", indent: 0 }])

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	// a page keeps a readable measure on a tablet
	content: { padding: t.space.xl, paddingBottom: t.space.xxl * 2, gap: t.space.xl, width: "100%", maxWidth: t.density.prose + t.space.xl * 2, alignSelf: "center" },
	trail: { ...t.type.meta, color: t.color.muted },
	head: { gap: t.space.sm },
	icon: { fontSize: 40, lineHeight: 48 },
	title: { ...t.type.section, fontSize: t.font.xl + 6, lineHeight: t.font.xl + 14, color: t.color.fg },
	untitled: { color: t.color.faint },
	trust: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	trustText: { ...t.type.meta, flexShrink: 1, minWidth: 0, color: t.color.muted },
	tools: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	section: { gap: t.space.xs },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	link: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control, paddingHorizontal: t.space.sm, borderRadius: t.corner.control },
	linkPressed: { backgroundColor: t.color.hover },
	linkText: { flex: 1, minWidth: 0, gap: 2 },
	linkTitle: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	excerpt: { ...t.type.meta, color: t.color.muted },
	emoji: { fontSize: t.font.lg, width: 24, textAlign: "center" },
	loading: { padding: t.space.xl, gap: t.space.lg },
} as const))

export const PageScreen = Native.component({
	name: "PageScreen",
	props: PageProps,
	model: PageModel,
	message: PageMessage,
	reads: { theme: themeSource },
	queries: {
		detail: { query: GetPage, args: ({ props }) => ({ id: props.id }) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: ($) => $.set({ editing: false, open: [], draft: null, sheet: null, outcomes: [], seq: 0 }).run(ViewPage.make({ id: $.props.id })),
	update: {
		PressedOpen: ($, { page }) => $.run(Router.push(DocWorkspaceRoute, pageRoute(page)).pipe(Command.asNoop)),
		PressedFavorite: ($, { favorite }) => $.run(FavoritePage.make({ page: $.props.id, favorite })),
		PressedEdit: ($) => $.evolve({ editing: true }),
		PressedDone: ($) => $.evolve({ editing: false, draft: null }),
		PressedToggle: ($, { block }) => $.evolve({ open: (open) => (open.includes(block) ? open.filter((b) => b !== block) : [...open, block]) }),
		TickedTodo: ($, { block, checked }) => {
			const page = AsyncResult.getOrElse($.queries.detail, () => null)?.page
			if (page === undefined) return $.model
			return $.run(EditPage.make({ id: $.props.id, patch: { blocks: page.blocks.map((b) => (b.id === block ? { ...b, checked } : b)) } }))
		},
		PressedBlock: ($, { block }) => {
			const found = AsyncResult.getOrElse($.queries.detail, () => null)?.page.blocks.find((b) => b.id === block)
			return found === undefined ? $.model : $.evolve({ draft: { target: block, text: blockText(found) } })
		},
		PressedTitle: ($) => {
			const page = AsyncResult.getOrElse($.queries.detail, () => null)?.page
			return page === undefined ? $.model : $.evolve({ draft: { target: "title", text: page.title } })
		},
		PressedAddText: ($) => $.evolve({ draft: { target: "new", text: "" } }),
		ChangedDraft: ($, { text }) => $.evolve({ draft: (d) => (d === null ? null : { ...d, text }) }),
		ClosedDraft: ($) => $.evolve({ draft: null }),
		PressedSaveDraft: ($) => {
			const page = AsyncResult.getOrElse($.queries.detail, () => null)?.page
			const patch = $.model.draft === null || page === undefined ? null : patchOf(page.blocks, $.model.draft, `${$.props.id}-m${$.props.now.replace(/\D/gu, "")}-${$.model.seq}`)
			const closed = $.evolve({ draft: null, seq: (n) => n + 1 })
			return patch === null ? closed : closed.run(EditPage.make({ id: $.props.id, patch }))
		},
		SavedText: ($, { text }) => {
			const page = AsyncResult.getOrElse($.queries.detail, () => null)?.page
			const patch = $.model.draft === null || page === undefined ? null : patchOf(page.blocks, { ...$.model.draft, text }, `${$.props.id}-m${$.props.now.replace(/\D/gu, "")}-${$.model.seq}`)
			const closed = $.evolve({ draft: null, seq: (n) => n + 1 })
			return patch === null ? closed : closed.run(EditPage.make({ id: $.props.id, patch }))
		},
		PressedDeleteBlock: ($) => {
			const draft = $.model.draft
			const page = AsyncResult.getOrElse($.queries.detail, () => null)?.page
			if (draft === null || page === undefined) return $.model
			return $.evolve({ draft: null }).run(EditPage.make({ id: $.props.id, patch: { blocks: page.blocks.filter((b) => b.id !== draft.target) } }))
		},
		PressedComments: ($) => $.evolve({ sheet: "comments" }),
		PressedMore: ($) => $.evolve({ sheet: "more" }),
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
			$.evolve({ sheet: null })
				.run(VerifyPage.make({ page: $.props.id, until: new Date(Date.parse($.props.now) + 90 * DAY).toISOString(), remove, at: $.props.now }))
				.send(ToastProvider, showToast({ id: `verify:${$.props.id}:${$.model.seq}`, title: remove ? "Verification removed" : "Verified for 90 days", variant: "success" })),
		PressedNewSubpage: ($) => {
			const pages = AsyncResult.getOrElse($.queries.workspace, () => null)?.pages ?? []
			return $.evolve({ sheet: null }).run(CreatePage.make({ parent: $.props.id, section: sectionOf(pages, $.props.id) }).pipe(Command.map((id) => PageMessage.CreatedSubpage({ id }))))
		},
		CreatedSubpage: ($, { id }) => $.run(Router.push(DocWorkspaceRoute, pageRoute(id)).pipe(Command.asNoop)),
		PressedTrash: ($) => $.evolve({ sheet: null }).run(TrashPage.make({ page: $.props.id }).pipe(Command.map((next) => PageMessage.Trashed({ next })))),
		Trashed: ($) => $.send(ToastProvider, showToast({ id: `trashed:${$.props.id}`, title: "Moved to trash", variant: "success" })).run(back),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { id, now } = h.props
		const result = h.queries.detail
		if (AsyncResult.isInitial(result)) {
			return h.view.style(s.screen).children(h.view.style(s.loading).children(Skeleton(h, { lines: 2 }), Skeleton(h, { shape: "rect", height: 200 })))
		}
		if (!AsyncResult.isSuccess(result)) {
			const missing = Option.exists(AsyncResult.error(result), (e) => e._tag === "PageNotFound")
			return h.view.style(s.screen).children(
				EmptyState(h, missing ? { title: "This page is gone", hint: "It may be in the trash." } : { title: "Couldn't load this page", hint: "Check your connection and go back." }),
			)
		}
		const { page, collections, threads, linkedFrom, editedAt } = result.value
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => null)
		const tree = workspace?.pages ?? []
		const byId = new Map(tree.map((p) => [p.id, p]))
		const trail = ancestorsOf(tree, id).toReversed().map((p) => byId.get(p)?.title || "Untitled")
		const subpages = tree.filter((p) => p.parent === id)
		const favorite = workspace?.favorites.includes(id) ?? false
		const open = threads.filter((t) => t.resolved !== true)
		const state = verificationState(page.verification, now)
		const draftBlock = model.draft === null ? undefined : page.blocks.find((b) => b.id === model.draft?.target)
		// a title and code are plain text; everything else is written with marks and mentions
		const plainDraft = model.draft?.target === "title" || draftBlock?.type === "code"

		const pageRow = (key: string, target: string, icon: string | undefined, title: string, excerpt?: string) =>
			Pressable(h, { onPress: PageMessage.PressedOpen({ page: target }), props: { pressedStyle: s.linkPressed } })
				.key(key)
				.style(s.link)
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

		return h.view.style(s.screen).prop("testID", `page-${id}`).children(
			h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
				h.view.style(s.head).children(
					trail.length > 0 && h.text.style(s.trail).prop("numberOfLines", 1).children(trail.join(" / ")),
					page.icon !== undefined && h.text.style(s.icon).prop("importantForAccessibility", "no").children(page.icon),
					model.editing
						? Pressable(h, { onPress: PageMessage.PressedTitle(), props: { pressedStyle: s.linkPressed } }).prop("role", "button").prop("accessibilityLabel", `Edit title: ${page.title || "Untitled"}`).prop("testID", "page-title").children(titleText)
						: titleText,
					h.view.style(s.trust).children(
						state !== "none" && Icon(h, "check", { size: 14, color: state === "verified" ? theme.color.success : theme.color.warning }),
						h.text.style(s.trustText).children([
							state === "none" ? null : verificationLabel(page.verification, now),
							page.owner === undefined ? null : `Owner ${nameOf(page.owner)}`,
							`Edited ${since(editedAt, now)}`,
						// each part kept whole, so a narrow screen breaks the line between them
						].filter((x) => x !== null).map((x) => x.replaceAll(" ", "\u00a0")).join(" · ")),
					),
					h.view.style(s.tools).children(
						Button(h, { label: favorite ? "Starred" : "Star", size: "sm", emphasis: favorite ? "soft" : "outline", icon: Icon(h, "star", { size: 14, color: favorite ? theme.color.warning : theme.color.muted }), onPress: PageMessage.PressedFavorite({ favorite: !favorite }) }),
						Button(h, { label: open.length > 0 ? `Comments ${open.length}` : "Comments", size: "sm", icon: Icon(h, "chat", 14), onPress: PageMessage.PressedComments(), testID: "page-comments" }),
						model.editing
							? Button(h, { label: "Done", size: "sm", tone: "primary", onPress: PageMessage.PressedDone(), testID: "page-done" })
							: Button(h, { label: "Edit", size: "sm", icon: Icon(h, "pencil", 14), onPress: PageMessage.PressedEdit(), testID: "page-edit" }),
						Button(h, { label: "More", size: "sm", iconOnly: true, emphasis: "ghost", icon: Icon(h, "more", 16), onPress: PageMessage.PressedMore() }),
					),
				),
				page.blocks.length === 0 && !model.editing
					? EmptyState(h, { title: "This page is empty", hint: "Tap Edit to write something.", density: "compact" })
					: Blocks(h, {
						blocks: page.blocks,
						collections,
						open: model.open,
						editing: model.editing,
						onTick: (block, checked) => PageMessage.TickedTodo({ block, checked }),
						onToggle: (block) => PageMessage.PressedToggle({ block }),
						onEdit: (block) => PageMessage.PressedBlock({ block }),
						onOpen: (target) => PageMessage.PressedOpen({ page: target }),
					}),
				model.editing && Button(h, { label: "Add text", emphasis: "ghost", icon: Icon(h, "plus", 14), onPress: PageMessage.PressedAddText(), testID: "page-add-text" }),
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
				key: "draft",
				open: model.draft !== null,
				title: model.draft?.target === "title" ? "Title" : model.draft?.target === "new" ? "Add text" : "Edit text",
				onOpenChange: (o) => (o ? undefined : PageMessage.ClosedDraft()),
				children: [
					plainDraft
						? TextField(h, {
							key: "draft",
							label: model.draft?.target === "title" ? "Title" : "Code",
							value: model.draft?.text ?? "",
							onChange: (text) => PageMessage.ChangedDraft({ text }),
							multiline: model.draft?.target !== "title",
							testID: "page-draft",
						})
						// text keeps its marks and mentions: the format bar marks the selection, and @ names a teammate
						: Composer(h, {
							key: `draft:${model.draft?.target ?? ""}`,
							props: {
								label: "Text",
								placeholder: "Write something…",
								initialDraft: model.draft?.text ?? "",
								formatting: true,
								mentionables: people.filter((p) => p.id !== me.id),
								submitLabel: "Save",
							},
							onEmit: only({ RequestedSend: ({ text }) => PageMessage.SavedText({ text }) }),
						}),
				],
				footer: plainDraft
					? [
						draftBlock !== undefined && Button(h, { label: "Delete block", tone: "danger", emphasis: "ghost", onPress: PageMessage.PressedDeleteBlock() }),
						Button(h, { label: "Save", tone: "primary", onPress: PageMessage.PressedSaveDraft(), testID: "page-draft-save" }),
					]
					: draftBlock !== undefined ? [Button(h, { label: "Delete block", tone: "danger", emphasis: "ghost", onPress: PageMessage.PressedDeleteBlock() })] : [],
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
			Sheet(h, {
				key: "more",
				open: model.sheet === "more",
				title: page.title || "Untitled",
				onOpenChange: (o) => (o ? undefined : PageMessage.ClosedSheet()),
				children: [
					state === "none" || state === "expired" || state === "expiring"
						? Button(h, { label: "Verify for 90 days", icon: Icon(h, "check", 14), onPress: PageMessage.PressedVerify({ remove: false }) })
						: Button(h, { label: "Remove verification", onPress: PageMessage.PressedVerify({ remove: true }) }),
					Button(h, { label: "New page inside", icon: Icon(h, "plus", 14), onPress: PageMessage.PressedNewSubpage() }),
					Button(h, { label: "Move to trash", tone: "danger", emphasis: "outline", icon: Icon(h, "trash", { size: 14, color: theme.color.danger }), onPress: PageMessage.PressedTrash(), testID: "page-trash" }),
				],
			}),
		)
	},
})
