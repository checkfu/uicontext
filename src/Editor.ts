import { Command, Component, Mount, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Random, Schema } from "effect"
import { contract } from "./agent/Agent.ts"
import { EditorComment } from "./domain/Comment.ts"
import { formatKeys, KeyHint } from "./Kbd.ts"
import { Menu, type MenuEntry } from "./Menu.ts"
import { type Style, sx, varName } from "./Sx.ts"
import { toolbarFade } from "./editor.stylex.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight, family } from "./tokens.stylex.ts"
import {
	Block,
	BlockColor,
	BlockType,
	blocksIn,
	colorBlocks,
	deleteBlocks,
	duplicateBlocks,
	moveBlocks,
	setTypes,
	subtreeEnd,
	contentLength,
	deleteRange,
	ensureLine,
	fromMarkdown,
	insertImage,
	insertColumns,
	insertMention,
	isCollapsed,
	isTextBlock,
	makeBlock,
	Mark,
	MentionRef,
	type MakeId,
	newBlockId,
	offsetText,
	paragraph,
	plainText,
	pressEnter,
	Range,
	rangeHasMark,
	rangeHref,
	linkAt,
	safeHref,
	revision,
	setLink,
	setType,
	textIn,
	toggleMark,
	toMarkdown,
	updateBlock,
} from "./Blocks.ts"
import { blockStyles, BlocksView, isPerson } from "./EditorBlocks.ts"
import { AttachEditor, EditorChangeToken, type EditorReport, EditorSync, ImageFile, Trigger } from "./EditorMount.ts"
import { iconStroke } from "./IconStroke.ts"
import { only } from "./Emit.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { editorLabels } from "./locale/en/editor.ts"
import { editorBlocksLabels } from "./locale/en/editorBlocks.ts"

const english = editorLabels
const { t } = labels(english)
const docWords = labels(editorBlocksLabels).t
type LabelKey = keyof typeof english

export { EditorChangeToken, EditorSync } from "./EditorMount.ts"

// Editor: a block editor for documents, descriptions, comments and instructions. One native
// contenteditable run by a Mount (EditorMount.ts); blocks are plain data (Blocks.ts) and controlled:
// the app keeps them and the editor reports every change as `RequestedChange`. Type `/` for the block menu,
// `@` for mentions (the app answers `RequestedQueryMention` with `mentionOptions`), Markdown at the start of
// a line (`# `, `- `, `1. `, `[] `, `> `, ```` ``` ````, `---`) or around words (`**bold**`), and
// select text for the toolbar: marks, link, turn into, and the app's own actions such as "Ask AI".
//
//   Editor(h, { key: "body", props: { id: "page-1", label: "Page", blocks: model.blocks },
//     onEmit: { RequestedChange: ({ blocks }) => Msg.EditedBody({ blocks }), ... } })
//
// Before the Mount runs (on the server, in tests, while a read-only person views it) the same blocks
// render as plain elements with the same styles, so the page doesn't move when it goes live.
//
// Blocks have handles (on by default, off in a compact editor): hovering a block shows "+" and a
// drag handle in the left gutter. Drag the handle to move the block (a line shows where it lands);
// click it for the block menu: turn into, color, duplicate, copy link, move, delete. From the
// keyboard: Escape chooses the blocks the caret is in (Up and Down move, Shift extends, Enter goes
// back to the text), Shift+click adds blocks, Alt+Shift+Up and Down move them, Mod+/ opens the menu,
// Mod+D duplicates, Backspace deletes. Escape then Tab reaches "+" and the handle.
//
// A `database` block is a view of the app's records: the app draws it in the `databases` slot, as
// an element with `data-database-for` set to the block's id (InlineDatabase does), and the editor
// places it over the block. Comments on a range (`comments`) are highlighted, each with a bubble in
// the right margin; clicking either reports `RequestedOpenComment`.

export const SlashCommand = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	description: Schema.optional(Schema.String),
	keywords: Schema.optional(Schema.Array(Schema.String)),
	/** the menu heading it sits under: "AI", "Embeds" */
	group: Schema.optional(Schema.String),
	/** one or two characters for its tile */
	glyph: Schema.optional(Schema.String),
	/** shown in the agent color: an AI command */
	agent: Schema.optional(Schema.Boolean),
})
export type SlashCommand = typeof SlashCommand.Type

export const ToolbarAction = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** outward or destructive (share, publish, delete): an agent running it names the revision, and a person confirms */
	consequential: Schema.optional(Schema.Boolean),
	/** shown in the agent color, first in the toolbar */
	agent: Schema.optional(Schema.Boolean),
})
export type ToolbarAction = typeof ToolbarAction.Type

export const MentionOption = /* @__PURE__ */ Schema.Struct({
	kind: Schema.String,
	id: Schema.String,
	label: Schema.String,
	href: Schema.optional(Schema.String),
	/** a second line: an email, a page's path */
	detail: Schema.optional(Schema.String),
	/** a page's icon (an emoji) */
	icon: Schema.optional(Schema.String),
})
export type MentionOption = typeof MentionOption.Type

export { EditorComment }

export const EditorProps = /* @__PURE__ */ Schema.Struct({
	/** this editor's id for agents, unique on the page; `editor:<id>` by default */
	agentId: Schema.optional(Schema.String),
	/** unique on the page */
	id: Schema.String,
	/** the accessible name: "Page content", "Description" */
	label: Schema.String,
	/** the document's blocks, in order; edits come back as events */
	blocks: Schema.Array(Block),
	/** Opt in from the first mount when persisting native changes asynchronously. */
	sync: Schema.optional(EditorSync),
	/** shown as plain elements, with no editing (below Can edit, a locked page) */
	readOnly: Schema.optional(Schema.Boolean),
	/** `compact`: smaller type and no block handles, for comments and descriptions in a dense app */
	density: Schema.optional(Schema.Literals(["comfortable", "compact"])),
	/** @deprecated Use `density: "compact"`. */
	compact: Schema.optional(Schema.Boolean),
	/** on the empty line with the caret */
	placeholder: Schema.optional(Schema.String),
	/** when the whole document is empty */
	emptyPlaceholder: Schema.optional(Schema.String),
	/** the block types the menu offers (default: every type but embed) */
	blockTypes: Schema.optional(Schema.Array(BlockType)),
	/** the app's own `/` commands, sent as `RequestedPickCommand` */
	commands: Schema.optional(Schema.Array(SlashCommand)),
	/** `@` opens the mention menu */
	mentions: Schema.optional(Schema.Boolean),
	/** for `@` and `[[`: people, agents and pages (a page option's `detail` is its path) */
	mentionOptions: Schema.optional(Schema.Array(MentionOption)),
	/** shows a loading row in the mention menu while results for the query arrive */
	mentionsLoading: Schema.optional(Schema.Boolean),
	/** the app's buttons on the selection toolbar, sent as `RequestedAction` */
	actions: Schema.optional(Schema.Array(ToolbarAction)),
	/** a range the app holds highlighted, such as the text an AI is rewriting */
	held: Schema.optional(Schema.NullOr(Range)),
	/** shows the `aside` slot under the held range (or the selection): an AI prompt, a comment box */
	aside: Schema.optional(Schema.Boolean),
	/** block handles, the block menu and block selection; on unless `density` is `compact` */
	handles: Schema.optional(Schema.Boolean),
	/** the page's address: "Copy link to block" copies it with `#` and the block's id */
	blockLink: Schema.optional(Schema.String),
	/** discussions on ranges of the text: highlighted, with a bubble each in the margin */
	comments: Schema.optional(Schema.Array(EditorComment)),
	/** the discussion that is open now: its highlight is stronger */
	activeComment: Schema.optional(Schema.NullOr(Schema.String)),
	/** block menu keys picked lately (newest first), shown as "Recent" in the `/` menu */
	recent: Schema.optional(Schema.Array(Schema.String)),
	/** the `id` of the PageTitle above this body: ArrowUp on the first line goes back into the title */
	pageTitle: Schema.optional(Schema.String),
})
export type EditorProps = typeof EditorProps.Type

const Toolbar = /* @__PURE__ */ Schema.Literals(["auto", "link", "hidden"])

const EditorModel = /* @__PURE__ */ Schema.Struct({
	live: Schema.Boolean,
	focused: Schema.Boolean,
	selection: Schema.NullOr(Range),
	trigger: Schema.NullOr(Trigger),
	active: Schema.Number,
	toolbar: Toolbar,
	linkDraft: Schema.String,
	linkRange: Schema.NullOr(Range),
	/** the address in the link form isn't one the editor can link */
	linkError: Schema.Boolean,
	select: Schema.NullOr(Schema.Struct({ range: Range, nonce: Schema.Number, slash: Schema.optional(Schema.Boolean) })),
	nonce: Schema.Number,
	/** the block the gutter is beside */
	hovered: Schema.NullOr(Schema.String),
	/** whole blocks chosen with Escape, Shift+click or the handle */
	chosen: Schema.Array(Schema.String),
	/** `/` menu keys picked in this editor, newest first */
	recent: Schema.Array(Schema.String),
	/** this editor's random prefix for the blocks it makes, and how many it has made */
	seed: Schema.String,
	minted: Schema.Number,
})
type EditorModel = typeof EditorModel.Type

const MenuKey = /* @__PURE__ */ Schema.Literals(["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"])

export const EditorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	// from the Mount
	WentLive: {},
	EditedBlocks: { blocks: Schema.Array(Block), selection: Schema.NullOr(Range), change: Schema.optional(EditorChangeToken) },
	MovedSelection: { selection: Schema.NullOr(Range) },
	Triggered: { trigger: Schema.NullOr(Trigger) },
	/** `blocks`: the document as the person sees it, when the app hasn't sent the latest edit back yet */
	PressedMenuKey: { key: MenuKey, blocks: Schema.optional(Schema.Array(Block)) },
	PressedShortcut: { shortcut: Schema.Literals(["link", "toolbar", "escape"]) },
	ClickedLink: { href: Schema.String },
	ClickedMention: { mention: MentionRef },
	HoveredBlock: { block: Schema.String },
	PickedBlocks: { blocks: Schema.Array(Schema.String) },
	ClickedComment: { comment: Schema.String },
	AddedImage: { block: Schema.String, file: ImageFile },
	// people
	MovedFocus: { within: Schema.Boolean },
	HoveredItem: { index: Schema.Number },
	PickedItem: { index: Schema.Number },
	HeldSelection: {},
	ClickedMark: { mark: Mark },
	ClickedLinkButton: {},
	UpdatedLinkDraft: { value: Schema.String },
	SubmittedLink: {},
	ClickedRemoveLink: {},
	ClickedEditLink: {},
	ClickedOpenLink: {},
	PressedToolbarEscape: {},
	PickedTurnInto: { type: BlockType },
	ClickedAction: { action: Schema.String },
	CompletedFocus: {},
	ClickedAddBlock: {},
	PickedBlockAction: { value: Schema.String },
	PickedBlockOption: { group: Schema.String, value: Schema.String },
	// agents
	AgentInserted: { after: Schema.NullOr(Schema.String), markdown: Schema.String },
	AgentReplaced: { block: Schema.String, markdown: Schema.String },
	AgentDeleted: { block: Schema.String },
	AgentChecked: { block: Schema.String, checked: Schema.Boolean },
	/** selects whole blocks, or the first `text` in one block, then runs a toolbar action on it */
	AgentRanSelectionAction: { action: Schema.String, blocks: Schema.Array(Schema.String), text: Schema.optional(Schema.String) },
	// from the Command that picks this editor's id prefix
	CompletedSeedBlockIds: { seed: Schema.String },
})
export type EditorMessage = typeof EditorMessage.Type

/** Picks this editor's random id prefix; a story answers it with `CompletedSeedBlockIds`. */
export const SeedBlockIds = /* @__PURE__ */ Command.make("Editor.SeedBlockIds", {}, () =>
	Random.nextIntBetween(0, 36 ** 6).pipe(Effect.map((n) => EditorMessage.CompletedSeedBlockIds({ seed: n.toString(36) }))))

/** Ids for the blocks one update makes: this editor's prefix and a count, so update stays pure. */
const mint = (model: EditorModel, editorId: string) => {
	let minted = model.minted
	const prefix = model.seed === "" ? editorId.replaceAll(/[^a-zA-Z0-9]/gu, "") : model.seed
	return {
		make: (): string => `b${prefix}-${(minted++).toString(36)}`,
		get minted() {
			return minted
		},
	}
}

export const EditorEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** Keep blocks immediately. Native edits include an acknowledgement token in revisioned mode. */
	RequestedChange: { id: Schema.String, blocks: Schema.Array(Block), change: Schema.optional(EditorChangeToken) },
	/** one of the app's `/` commands; the `/query` is already gone from the line */
	RequestedPickCommand: { id: Schema.String, command: Schema.String, block: Schema.String },
	/** the person typed after `@`: answer with `mentionOptions` */
	RequestedQueryMention: { id: Schema.String, query: Schema.String },
	/** a toolbar action on the selection */
	RequestedAction: { id: Schema.String, action: Schema.String, range: Range, text: Schema.String, markdown: Schema.String },
	/** Mod+click on a link, or a click on a card */
	RequestedOpenLink: { id: Schema.String, href: Schema.String },
	/** a click on a mention of a person, agent or page: open it */
	RequestedOpenMention: { id: Schema.String, mention: MentionRef },
	/** focus left the editor and its parts: a good time to save */
	Blurred: { id: Schema.String },
	/** a comment's highlight or bubble was clicked: show its thread */
	RequestedOpenComment: { id: Schema.String, comment: Schema.String },
	/**
	 * A picture was pasted, dropped or chosen. Its block shows the local `preview` while uploading;
	 * store the file (fetch it from `preview`), then send the block back with its address and without
	 * `uploading`. A refused upload: remove the block, or keep it with a caption saying why.
	 */
	RequestedUpload: {
		id: Schema.String,
		block: Schema.String,
		name: Schema.String,
		size: Schema.Number,
		type: Schema.String,
		preview: Schema.String,
	},
})

// ---------------------------------------------------------------------------
// The menu
// ---------------------------------------------------------------------------

type BlockItem = {
	readonly type: BlockType
	readonly label: string
	readonly description: string
	readonly hint?: string
	/** the key that turns a line into it: Mod+Alt and this */
	readonly key?: string
	readonly glyph: string
	readonly keywords: ReadonlyArray<string>
	/** a layout, not a type: this many columns of empty lines (`insertColumns`) */
	readonly columns?: 2 | 3
}

/** The key a block item is known by in the menu and in `recent`. */
const itemKey = (item: BlockItem) => (item.columns === undefined ? `t:${item.type}` : `t:columns-${item.columns}`)

/** The block types, as the `/` menu offers them. */
export const blockItems: ReadonlyArray<BlockItem> = [
	{ type: "paragraph", label: "Text", description: "Just start writing with plain text.", key: "0", glyph: "Aa", keywords: ["plain", "paragraph"] },
	{ type: "heading1", label: "Heading 1", description: "Big section heading.", hint: "#", key: "1", glyph: "H1", keywords: ["h1", "title"] },
	{ type: "heading2", label: "Heading 2", description: "Medium section heading.", hint: "##", key: "2", glyph: "H2", keywords: ["h2", "subtitle"] },
	{ type: "heading3", label: "Heading 3", description: "Small section heading.", hint: "###", key: "3", glyph: "H3", keywords: ["h3"] },
	{ type: "bulleted", label: "Bulleted list", description: "A simple bulleted list.", hint: "-", key: "5", glyph: "•", keywords: ["bullet", "ul", "unordered"] },
	{ type: "numbered", label: "Numbered list", description: "A list with numbering.", hint: "1.", key: "6", glyph: "1.", keywords: ["ol", "ordered", "number"] },
	{ type: "todo", label: "To-do list", description: "Track tasks with check boxes.", hint: "[]", key: "4", glyph: "☐", keywords: ["todo", "task", "checkbox", "check"] },
	{ type: "toggle", label: "Toggle list", description: "Hide and show what's inside.", hint: "|>", key: "7", glyph: "▶", keywords: ["collapse", "details", "fold"] },
	{ type: "quote", label: "Quote", description: "Capture a quote.", hint: ">", glyph: "❝", keywords: ["blockquote", "citation"] },
	{ type: "callout", label: "Callout", description: "Make writing stand out.", hint: "!", glyph: "💡", keywords: ["note", "info", "tip", "warning"] },
	{ type: "code", label: "Code", description: "Capture a code snippet.", hint: "```", key: "8", glyph: "</>", keywords: ["snippet", "pre"] },
	{ type: "divider", label: "Divider", description: "Visually divide blocks.", hint: "---", glyph: "—", keywords: ["hr", "line", "separator", "rule"] },
	{ type: "image", label: "Image", description: "Upload or paste a picture.", glyph: "▣", keywords: ["picture", "photo", "screenshot", "img", "upload"] },
	{ type: "paragraph", columns: 2, label: "2 columns", description: "Two columns side by side.", glyph: "▥", keywords: ["columns", "layout", "side by side", "split"] },
	{ type: "paragraph", columns: 3, label: "3 columns", description: "Three columns side by side.", glyph: "▥", keywords: ["columns", "layout", "side by side", "split"] },
	{ type: "toc", label: "Table of contents", description: "Links to every heading on the page.", glyph: "≡", keywords: ["toc", "contents", "outline", "headings"] },
]

// each block's name and description, by its menu key
const blockWords: Readonly<Record<string, readonly [LabelKey, LabelKey]>> = {
	"t:paragraph": ["editor.block.paragraph", "editor.block.paragraphDescription"],
	"t:heading1": ["editor.block.heading1", "editor.block.heading1Description"],
	"t:heading2": ["editor.block.heading2", "editor.block.heading2Description"],
	"t:heading3": ["editor.block.heading3", "editor.block.heading3Description"],
	"t:bulleted": ["editor.block.bulleted", "editor.block.bulletedDescription"],
	"t:numbered": ["editor.block.numbered", "editor.block.numberedDescription"],
	"t:todo": ["editor.block.todo", "editor.block.todoDescription"],
	"t:toggle": ["editor.block.toggle", "editor.block.toggleDescription"],
	"t:quote": ["editor.block.quote", "editor.block.quoteDescription"],
	"t:callout": ["editor.block.callout", "editor.block.calloutDescription"],
	"t:code": ["editor.block.code", "editor.block.codeDescription"],
	"t:divider": ["editor.block.divider", "editor.block.dividerDescription"],
	"t:image": ["editor.block.image", "editor.block.imageDescription"],
	"t:columns-2": ["editor.block.columns2", "editor.block.columns2Description"],
	"t:columns-3": ["editor.block.columns3", "editor.block.columns3Description"],
	"t:toc": ["editor.block.toc", "editor.block.tocDescription"],
}

/** The block types with their names and descriptions in the reader's language. */
export const localBlockItems = (from: object): ReadonlyArray<BlockItem> =>
	blockItems.map((item) => {
		const words = blockWords[itemKey(item)]
		return words === undefined ? item : { ...item, label: t(from, words[0]), description: t(from, words[1]) }
	})

type MenuItem =
	| { readonly _tag: "Type"; readonly key: string; readonly item: BlockItem; readonly group: string; readonly match?: ReadonlyArray<number> }
	| { readonly _tag: "Command"; readonly key: string; readonly command: SlashCommand; readonly group: string; readonly match?: ReadonlyArray<number> }
	| { readonly _tag: "Mention"; readonly key: string; readonly option: MentionOption; readonly group: string }

/** The menu heading for each kind of mention. */
const kindGroups: ReadonlyMap<string, string> = new Map([
	["person", "People"],
	["user", "People"],
	["agent", "Agents"],
	["page", "Pages"],
	["issue", "Issues"],
	["project", "Projects"],
	["date", "Dates"],
	["file", "Files"],
])

/**
 * Where the letters of `query` fall in `text`, in order, or null when they don't all appear. Each
 * letter prefers the start of a word, so "bl" finds the b and l of "Bulleted list".
 */
export const fuzzyIndexes = (query: string, text: string): ReadonlyArray<number> | null => {
	const q = query.toLowerCase().replaceAll(/\s+/gu, "")
	const t = text.toLowerCase()
	const out: Array<number> = []
	let from = 0
	for (const ch of q) {
		let at = -1
		for (let i = from; i < t.length; i += 1) {
			if (t[i] !== ch) continue
			const start = i === 0 || /[\s\-_/]/u.test(t[i - 1] ?? "")
			if (at < 0) at = i
			if (start) {
				at = i
				break
			}
			// a letter right after the last match keeps the run going
			if (out.length > 0 && i === out.at(-1)! + 1) break
		}
		if (at < 0) return null
		out.push(at)
		from = at + 1
	}
	return out
}

/** How well `query` matches a label and its keywords: 0 for not at all. */
export const fuzzyScore = (query: string, label: string, keywords: ReadonlyArray<string>) => {
	const q = query.trim().toLowerCase()
	if (q === "") return 1
	const l = label.toLowerCase()
	if (l.startsWith(q)) return 100 - l.length / 100
	if (keywords.some((k) => k.toLowerCase() === q)) return 90
	if (l.split(/\s+/u).some((word) => word.startsWith(q))) return 80
	if (keywords.some((k) => k.toLowerCase().startsWith(q))) return 70
	if (l.includes(q)) return 60
	const indexes = fuzzyIndexes(q, label)
	// the first letters of its words: "bl" for Bulleted list
	if (indexes !== null && q.length > 1 && indexes.every((i) => i === 0 || /\s/u.test(label[i - 1] ?? ""))) return 75
	if (indexes !== null) {
		// tighter runs and earlier letters rank higher
		const spread = indexes.at(-1)! - indexes[0]!
		return 40 - Math.min(20, spread) - Math.min(10, indexes[0]!)
	}
	return keywords.some((k) => fuzzyIndexes(q, k) !== null) ? 10 : 0
}

const labelMatch = (query: string, label: string) => {
	const q = query.trim()
	if (q === "") return undefined
	const at = label.toLowerCase().indexOf(q.toLowerCase())
	if (at >= 0) return Array.from({ length: q.length }, (_, i) => at + i)
	return fuzzyIndexes(q, label) ?? undefined
}

/**
 * What the menu shows for the current trigger, best first. With nothing typed after `/`, the items
 * picked lately (`recent`, newest first) come first under "Recent".
 */
export const menuItems = (
	props: EditorProps,
	trigger: Trigger | null,
	recent: ReadonlyArray<string> = [],
	from: object = {},
): ReadonlyArray<MenuItem> => {
	if (trigger === null) return []
	if (trigger.kind === "mention" || trigger.kind === "page") {
		// `[[` links a page: people and agents aren't offered
		// what's typed narrows the list, best match first, also when the app answers with every option
		const options = (props.mentionOptions ?? [])
			.filter((option) => trigger.kind === "mention" || !isPerson({ kind: option.kind, id: option.id, label: option.label }))
			.map((option) => ({ option, score: trigger.query === "" ? 1 : fuzzyScore(trigger.query, option.label, option.detail === undefined ? [] : [option.detail]) }))
			.filter(({ score }) => score > 0)
			.sort((a, b) => b.score - a.score)
			.map(({ option }) => option)
		return options.map((option) => ({
			_tag: "Mention",
			key: `${option.kind}:${option.id}`,
			option,
			group: kindGroups.get(option.kind) ?? `${option.kind.slice(0, 1).toUpperCase()}${option.kind.slice(1)}`,
		}))
	}
	const allowed = new Set(props.blockTypes ?? blockItems.map((i) => i.type))
	const types = localBlockItems(from).flatMap((item) => {
		// columns are a layout: offered only to an app that takes every block type
		const offered = allowed.has(item.type) && (item.columns === undefined || props.blockTypes === undefined)
		const score = offered ? fuzzyScore(trigger.query, item.label, [...item.keywords, item.type]) : 0
		return score > 0 ? [{ item, score }] : []
	})
	const commands = (props.commands ?? []).flatMap((command) => {
		const score = fuzzyScore(trigger.query, command.label, command.keywords ?? [])
		return score > 0 ? [{ command, score }] : []
	})
	const query = trigger.query.trim() !== ""
	const ranked = <T extends { readonly score: number }>(xs: ReadonlyArray<T>) => (query ? [...xs].sort((a, b) => b.score - a.score) : xs)
	const commandItem = (command: SlashCommand, key: string, group: string): MenuItem => {
		const match = labelMatch(trigger.query, command.label)
		return match === undefined ? { _tag: "Command", key, command, group } : { _tag: "Command", key, command, group, match }
	}
	const typeItem = (item: BlockItem, key: string, group: string): MenuItem => {
		const match = labelMatch(trigger.query, item.label)
		return match === undefined ? { _tag: "Type", key, item, group } : { _tag: "Type", key, item, group, match }
	}
	if (query) {
		// one list, best match first, each under its own heading
		const all = [
			...commands.map(({ command, score }) => ({ score, item: commandItem(command, `c:${command.id}`, command.group ?? t(from, "editor.groupActions")) })),
			...types.map(({ item, score }) => ({ score, item: typeItem(item, itemKey(item), t(from, "editor.groupBasicBlocks")) })),
		].sort((a, b) => b.score - a.score)
		return all.map((x) => x.item)
	}
	const recentItems = recent.slice(0, 3).flatMap((key): ReadonlyArray<MenuItem> => {
		const type = types.find(({ item }) => itemKey(item) === key)
		if (type !== undefined) return [typeItem(type.item, `r:${key}`, t(from, "editor.groupRecent"))]
		const command = commands.find(({ command }) => `c:${command.id}` === key)
		return command === undefined ? [] : [commandItem(command.command, `r:${key}`, t(from, "editor.groupRecent"))]
	})
	// the app's commands come first, as their own groups ("AI"), then the basic blocks
	return [
		...recentItems,
		...ranked(commands).map(({ command }) => commandItem(command, `c:${command.id}`, command.group ?? t(from, "editor.groupActions"))),
		...ranked(types).map(({ item }) => typeItem(item, itemKey(item), t(from, "editor.groupBasicBlocks"))),
	]
}

/** The text a trigger covers: `/query`, `@query`, or `[[query`. */
const triggerRange = (trigger: Trigger): Range => ({
	anchor: { block: trigger.block, offset: trigger.kind === "page" ? trigger.from - 1 : trigger.from },
	focus: { block: trigger.block, offset: trigger.from + 1 + trigger.query.length },
})

/** The key a `/` menu item is remembered by in `recent`. */
const recentKey = (item: MenuItem) => item.key.replace(/^r:/u, "")

/** Picks a block type from the `/` menu: an empty line becomes it; otherwise it goes below. */
export const applyBlockType = (blocks: ReadonlyArray<Block>, trigger: Trigger, type: BlockType, makeId: MakeId = newBlockId) => {
	const cleared = deleteRange(blocks, triggerRange(trigger))
	const index = cleared.blocks.findIndex((b) => b.id === trigger.block)
	const block = cleared.blocks[index]
	if (block === undefined) return cleared
	const empty = isTextBlock(block) && contentLength(block.content) === 0
	if (type === "image") return insertImage(cleared.blocks, block.id, undefined, makeId)
	if (type === "divider" || type === "toc") {
		const next = paragraph(makeId())
		const divider: Block = { id: empty ? block.id : makeId(), type, content: [] }
		const out = empty
			? [...cleared.blocks.slice(0, index), divider, next, ...cleared.blocks.slice(index + 1)]
			: [...cleared.blocks.slice(0, index + 1), divider, next, ...cleared.blocks.slice(index + 1)]
		return { blocks: out, caret: { block: next.id, offset: 0 } }
	}
	if (empty || cleared.caret.offset === 0) {
		return { blocks: setType(cleared.blocks, block.id, type), caret: cleared.caret }
	}
	const fresh = makeBlock(makeId(), type, [], { indent: block.indent, checked: type === "todo" ? false : undefined })
	return {
		blocks: [...cleared.blocks.slice(0, index + 1), fresh, ...cleared.blocks.slice(index + 1)],
		caret: { block: fresh.id, offset: 0 },
	}
}

// ---------------------------------------------------------------------------
// The agent contract
// ---------------------------------------------------------------------------

const editable = (props: EditorProps) => props.readOnly !== true
const excerpt = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text)

/**
 * The range an agent names: whole blocks (from the first one's start to the last one's end), or the
 * first occurrence of `text` inside a single block. A string says why it can't be found.
 */
export const agentRange = (
	blocks: ReadonlyArray<Block>,
	ids: ReadonlyArray<string>,
	text?: string,
): Range | string => {
	if (ids.length === 0) return "Name at least one block."
	const indexes = ids.map((id) => blocks.findIndex((b) => b.id === id))
	const missing = ids.find((_, i) => indexes[i]! < 0)
	if (missing !== undefined) return `No block ${missing}.`
	const first = blocks[Math.min(...indexes)]!
	const last = blocks[Math.max(...indexes)]!
	if (text === undefined || text === "") {
		const end = isTextBlock(last) ? contentLength(last.content) : 0
		return { anchor: { block: first.id, offset: 0 }, focus: { block: last.id, offset: end } }
	}
	if (ids.length > 1) return "Name one block when you give text to find."
	const at = isTextBlock(first) ? offsetText(first.content).indexOf(text) : -1
	if (at < 0) return `"${excerpt(text, 40)}" isn't in block ${first.id}.`
	return { anchor: { block: first.id, offset: at }, focus: { block: first.id, offset: at + text.length } }
}

const EditorAgent = contract({
	component: "Editor",
	message: EditorMessage,
	id: (props: EditorProps) => props.agentId ?? `editor:${props.id}`,
	label: (_model: EditorModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			readOnly: Schema.Boolean,
			revision: Schema.String,
			blocks: Schema.Number,
			markdown: Schema.String,
			selection: Schema.NullOr(Schema.String),
			/** the selection toolbar's actions, for AgentRanSelectionAction */
			selectionActions: Schema.Array(Schema.String),
		}),
		from: (model, props) => ({
			readOnly: !editable(props),
			revision: revision(props.blocks),
			blocks: props.blocks.length,
			markdown: excerpt(toMarkdown(props.blocks), 900),
			selection: model.selection === null || isCollapsed(model.selection) ? null : excerpt(textIn(props.blocks, model.selection), 200),
			selectionActions: editable(props) ? (props.actions ?? []).map((a) => a.id) : [],
		}),
	},
	// page_query lists the blocks, so an agent can name one
	choices: (_model, props) =>
		props.blocks.map((b) => ({ value: b.id, label: `${b.type}: ${excerpt(isTextBlock(b) ? plainText(b.content) : (b.embed?.title ?? ""), 80)}` })),
	actions: {
		AgentInserted: {
			description: "Insert Markdown as new blocks after a block (by id, see page_query), or at the end with after: null",
			enabled: (_model, props) => editable(props),
			check: (_model, props, message: { readonly after: string | null }) =>
				message.after === null || props.blocks.some((b) => b.id === message.after) ? undefined : `No block ${message.after}.`,
			settled: (_model, props, message: { readonly markdown: string }) => message.markdown.trim() === "" || props.blocks.length > 0,
		},
		AgentReplaced: {
			description: "Replace one block (by id) with Markdown. Overwrites a person's text: name the revision you read",
			enabled: (_model, props) => editable(props),
			consequential: true,
			target: (_model, props) => ({ revision: revision(props.blocks) }),
			check: (_model, props, message: { readonly block: string }) =>
				props.blocks.some((b) => b.id === message.block) ? undefined : `No block ${message.block}.`,
		},
		AgentDeleted: {
			description: "Delete one block (by id). Name the revision you read",
			enabled: (_model, props) => editable(props) && props.blocks.length > 0,
			consequential: true,
			target: (_model, props) => ({ revision: revision(props.blocks) }),
			check: (_model, props, message: { readonly block: string }) =>
				props.blocks.some((b) => b.id === message.block) ? undefined : `No block ${message.block}.`,
		},
		AgentChecked: {
			description: "Check or uncheck a to-do block (by id)",
			enabled: (_model, props) => editable(props) && props.blocks.some((b) => b.type === "todo"),
			check: (_model, props, message: { readonly block: string }) =>
				props.blocks.some((b) => b.id === message.block && b.type === "todo") ? undefined : `${message.block} isn't a to-do.`,
			settled: (_model, props, message: { readonly block: string; readonly checked: boolean }) =>
				props.blocks.some((b) => b.id === message.block && (b.checked === true) === message.checked),
		},
		AgentRanSelectionAction: {
			description:
				"Select text and run a selection toolbar action on it (see selectionActions), as a person would: whole blocks by id, or `text` found in one block",
			enabled: (_model, props) => editable(props) && (props.actions ?? []).length > 0,
			check: (_model, props, message: { readonly action: string; readonly blocks: ReadonlyArray<string>; readonly text?: string }) => {
				if (!(props.actions ?? []).some((a) => a.id === message.action)) return `${message.action} isn't one of the selection actions.`
				const range = agentRange(props.blocks, message.blocks, message.text)
				return typeof range === "string" ? range : undefined
			},
			consequential: (_model, props, message: { readonly action: string }) =>
				(props.actions ?? []).find((a) => a.id === message.action)?.consequential === true,
			target: (_model, props) => ({ revision: revision(props.blocks) }),
		},
	},
})

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = stylex.create({
	wrap: { position: "relative" },
	root: { position: "relative", minHeight: "1.5em", cursor: "text" },
	layer: { position: "absolute", inset: 0, pointerEvents: "none" },
	popover: {
		boxSizing: "border-box",
		// never wider than a phone screen, less its margins
		maxInlineSize: "calc(100vw - 16px)",
		margin: 0,
		padding: 0,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.popover,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		fontSize: font.base,
		opacity: { default: 0, ":popover-open": { default: 1, "@starting-style": 0 } },
		transitionProperty: "opacity, display, overlay",
		transitionDuration: motion.fast,
		transitionBehavior: "allow-discrete",
		inset: "auto",
	},
	group: {
		paddingInline: space.sm,
		paddingTop: space.md,
		paddingBottom: space.xs,
		fontSize: font.xs,
		fontWeight: weight.medium,
		color: color.muted,
	},
	item: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: density.control,
		paddingBlock: space.xs,
		paddingInline: space.sm,
		borderRadius: `calc(${corner.control} - 2px)`,
		cursor: "pointer",
		userSelect: "none",
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	active: { backgroundColor: color.hover },
	tile: {
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 32,
		height: 32,
		borderRadius: corner.tag,
		borderWidth: 0,
		backgroundColor: color.panel,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.fg,
		fontSize: font.base,
		fontWeight: weight.medium,
	},
	tileAgent: { color: color.agent },
	avatar: { width: 24, height: 24, borderRadius: corner.pill, fontSize: font.xs },
	itemText: { display: "flex", flexDirection: "column", gap: 1, minWidth: 0, flexGrow: 1 },
	itemLabel: {
		fontSize: font.sm,
		fontWeight: weight.medium,
		color: color.fg,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	itemDescription: { fontSize: font.xs, color: color.faint, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	hint: { flexShrink: 0, fontSize: font.xs, color: color.faint, fontFamily: family.mono, fontVariantLigatures: "none" },
	empty: { paddingBlock: space.md, paddingInline: space.lg, fontSize: font.sm, color: color.faint },
	toolbar: {
		display: "flex",
		alignItems: "center",
		gap: space.xxs,
		padding: space.xs,
		borderRadius: `calc(${corner.control} + 4px)`,
		// on a phone the toolbar scrolls sideways rather than running off the screen, its edges fading
		// where more buttons wait (FadeHiddenEdges sets `toolbarFade`)
		maxInlineSize: "100%",
		overflowX: "auto",
		overscrollBehaviorX: "contain",
		scrollbarWidth: "none",
		"::-webkit-scrollbar": { display: "none" },
		maskImage: {
			default: `linear-gradient(to right, transparent 0, #000 ${toolbarFade.start}, #000 calc(100% - ${toolbarFade.end}), transparent 100%)`,
			":dir(rtl)": `linear-gradient(to left, transparent 0, #000 ${toolbarFade.start}, #000 calc(100% - ${toolbarFade.end}), transparent 100%)`,
		},
	},
	tool: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xs,
		flexShrink: 0,
		minWidth: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	toolPressed: { color: color.fg, backgroundColor: color.selected },
	toolAgent: { color: color.agent, fontWeight: weight.medium },
	b: { fontWeight: weight.bold },
	i: { fontStyle: "italic" },
	u: { textDecorationLine: "underline" },
	s: { textDecorationLine: "line-through" },
	mono: { fontFamily: family.mono, fontVariantLigatures: "none", fontSize: font.sm },
	sep: { width: 1, alignSelf: "stretch", marginBlock: space.xs, marginInline: space.xxs, backgroundColor: color.line },
	turn: {
		height: 28,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	linkForm: { display: "flex", flexDirection: "column", gap: space.xxs, padding: space.xxs, maxInlineSize: "calc(100vw - 16px)" },
	linkRow: { display: "flex", alignItems: "center", gap: space.xs },
	linkInputInvalid: { borderColor: { default: color.danger, ":focus": color.danger } },
	linkError: { margin: 0, paddingInline: space.sm, paddingBottom: space.xs, fontSize: font.xs, color: color.danger },
	toolStrong: { fontWeight: weight.medium },
	linkHref: { maxInlineSize: 260, justifyContent: "flex-start", color: color.muted },
	linkHrefText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.sm },
	linkIcon: { inlineSize: 14, blockSize: 14, flexShrink: 0 },
	linkInput: {
		boxSizing: "border-box",
		width: 240,
		minWidth: 0,
		flexShrink: 1,
		height: `calc(${density.control} - 4px)`,
		paddingInline: space.sm,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus": color.fg },
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus": "2px solid transparent" },
		boxShadow: { default: "none", ":focus": `0 0 0 3px ${tint.fgWash}` },
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		"::placeholder": { color: color.faint },
	},
	aside: { padding: 0, borderWidth: 0, backgroundColor: "transparent", boxShadow: "none", overflow: "visible" },
	hidden: { display: "none" },
	// the `/` menu: the list, a preview of the active block type beside it, and the keys below
	// flex only while open: a closed popover stays hidden
	menuFrame: { display: { default: "none", ":popover-open": "flex" }, flexDirection: "column", overflow: "hidden" },
	menuColumns: { display: "flex", minHeight: 0 },
	menuList: { width: 300, maxHeight: "min(360px, 42dvh)", overflowY: "auto", overscrollBehavior: "contain", padding: space.xs, flexShrink: 0, scrollPaddingBlock: space.xl },
	preview: {
		display: { default: "flex", "@media (max-width: 639px)": "none" },
		flexDirection: "column",
		gap: space.md,
		width: 232,
		padding: space.lg,
		borderInlineStartWidth: stroke.hairline,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
		backgroundColor: color.raised,
	},
	previewPage: {
		padding: space.lg,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.panel,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		fontSize: 12,
		lineHeight: 1.45,
		pointerEvents: "none",
		overflow: "hidden",
		maxHeight: 150,
	},
	previewLabel: { fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	previewText: { margin: 0, fontSize: font.xs, color: color.muted, lineHeight: 1.5 },
	menuFooter: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.lg,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		color: color.faint,
		fontSize: font.xs,
	},
	footerKey: { display: "inline-flex", alignItems: "center", gap: space.xs },
	cap: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		minWidth: 16,
		height: 16,
		paddingInline: 3,
		borderRadius: `calc(${corner.tag} - 2px)`,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.lineStrong}`,
		backgroundColor: color.panel,
		color: color.muted,
		fontFamily: "inherit",
		fontSize: 10,
		fontWeight: weight.medium,
	},
	shortcut: { flexShrink: 0, fontSize: font.xs, color: color.faint, letterSpacing: "0.04em", fontFamily: "inherit" },
	matched: { color: color.fg, fontWeight: `calc(${weight.semibold} + 50)`, textDecorationLine: "underline", textDecorationColor: tint.fgEdge, textUnderlineOffset: "0.2em" },
	// the gutter beside the hovered block: "+" and the handle
	gutter: {
		position: "absolute",
		top: 0,
		insetInlineStart: 0,
		zIndex: 2,
		display: "flex",
		alignItems: "center",
		gap: 1,
		opacity: { default: 0, ":is([data-visible])": 1, ":focus-within": 1, ":has([data-popup-open])": 1 },
		pointerEvents: { default: "none", ":is([data-visible])": "auto", ":focus-within": "auto", ":has([data-popup-open])": "auto" },
		transitionProperty: "opacity",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.ease,
	},
	gutterButton: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: { default: `calc(${density.control} - 8px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 8px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	plus: { width: 14, height: 14 },
	handle: { display: "inline-flex", cursor: "grab", touchAction: "none" },
	// where a dragged block lands
	drop: {
		position: "absolute",
		// hidden until a drag shows it where the blocks would land
		display: "none",
		zIndex: 3,
		width: 0,
		height: 3,
		borderRadius: corner.pill,
		backgroundColor: color.info,
		boxShadow: `0 0 0 1px ${tint.infoStrong}`,
		pointerEvents: "none",
	},
	// the app's database views, placed over their blocks
	databases: { position: "absolute", inset: 0, pointerEvents: "none", zIndex: 1 },
	// the comment bubbles, in the right margin
	// on a narrow page there's no margin: the highlight itself opens the discussion
	bubbles: {
		display: { default: "block", "@media (max-width: 760px)": "none" },
		position: "absolute",
		top: 0,
		bottom: 0,
		insetInlineStart: { default: "calc(100% + 20px)", "@media (max-width: 760px)": "auto" },
		insetInlineEnd: { default: "auto", "@media (max-width: 760px)": -8 },
		width: 0,
		pointerEvents: "none",
	},
	bubble: {
		position: "absolute",
		top: 0,
		insetInlineStart: { default: 0, "@media (max-width: 760px)": "auto" },
		insetInlineEnd: { default: "auto", "@media (max-width: 760px)": 0 },
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		height: 24,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		boxShadow: `${elevation.card}, inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		fontVariantNumeric: "tabular-nums",
		cursor: "pointer",
		pointerEvents: "auto",
		whiteSpace: "nowrap",
		transitionProperty: "background-color, color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	bubbleActive: {
		color: color.fg,
		backgroundColor: { default: `color-mix(in srgb, ${color.caution} 18%, ${color.panel})`, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `color-mix(in srgb, ${color.caution} 26%, ${color.panel})` } },
		boxShadow: `${elevation.control}, inset 0 0 0 1px color-mix(in srgb, ${color.caution} 50%, transparent)`,
	},
	bubbleIcon: { width: 13, height: 13 },
})

const TurnSelect = /* @__PURE__ */ Html.ref("Editor.turn", "select")
const LinkInput = /* @__PURE__ */ Html.ref("Editor.link", "input")
const silent = () => Component.noop

/** Copies a link to a block. Nothing to report: the menu has closed. */
const CopyBlockLink = /* @__PURE__ */ Command.make("Editor.CopyBlockLink", { args: { text: Schema.String } }, ({ text }) =>
	Effect.tryPromise(() => navigator.clipboard.writeText(text)).pipe(Effect.ignore, Effect.as(Component.noop)),
)

const colorLabels: Readonly<Record<BlockColor, string>> = {
	gray: "Gray",
	red: "Red",
	orange: "Orange",
	yellow: "Yellow",
	green: "Green",
	blue: "Blue",
	indigo: "Indigo",
	purple: "Purple",
}

/** The blocks the block menu acts on: the chosen blocks when the handle's block is one of them. */
const menuTargets = (model: EditorModel) =>
	model.hovered === null ? model.chosen : model.chosen.includes(model.hovered) ? model.chosen : [model.hovered]

/** The block menu, for the blocks it acts on. */
export const blockMenuEntries = (props: EditorProps, targets: ReadonlyArray<string>, from: object = {}): ReadonlyArray<MenuEntry> => {
	const blocks = targets.flatMap((id) => props.blocks.filter((b) => b.id === id))
	const types = new Set(blocks.map((b) => b.type))
	const colors = new Set(blocks.map((b) => b.color ?? "default"))
	const text = blocks.some((b) => isTextBlock(b))
	const allowed = new Set(props.blockTypes ?? blockItems.map((i) => i.type))
	const many = blocks.length > 1
	return [
		{
			_tag: "Submenu",
			value: "turn",
			label: t(from, "editor.turnInto"),
			disabled: !text,
			entries: [
				{
					_tag: "Radio",
					group: "type",
					value: types.size === 1 ? [...types][0]! : null,
					options: turnable.filter((i) => allowed.has(i.type)).map((i) => ({ value: i.type, label: t(from, blockWords[itemKey(i)]![0]) })),
				},
			],
		},
		{
			_tag: "Submenu",
			value: "color",
			label: t(from, "editor.color"),
			entries: [
				{
					_tag: "Radio",
					group: "color",
					value: colors.size === 1 ? [...colors][0]! : null,
					options: [
						{ value: "default", label: t(from, "editor.default") },
						...BlockColor.literals.map((tone) => ({ value: tone, label: colorLabels[tone] })),
					],
				},
			],
		},
		{ _tag: "Separator" },
		{ _tag: "Item", value: "duplicate", label: many ? "Duplicate blocks" : "Duplicate", shortcut: "mod+d" },
		...(props.blockLink === undefined || many
			? []
			: [{ _tag: "Item" as const, value: "copy-link", label: t(from, "editor.copyLinkToBlock") }]),
		{ _tag: "Item", value: "move-up", label: t(from, "editor.moveUp"), shortcut: "alt+shift+up" },
		{ _tag: "Item", value: "move-down", label: t(from, "editor.moveDown"), shortcut: "alt+shift+down" },
		{ _tag: "Separator" },
		{ _tag: "Item", value: "delete", label: many ? `Delete ${blocks.length} blocks` : "Delete", tone: "danger", shortcut: "backspace" },
	]
}

/** A small sample of a block type, drawn in the `/` menu's preview. */
const previewBlocks = (type: BlockType): ReadonlyArray<Block> => {
	const line = (id: string, text: string, t: BlockType = "paragraph", extra: Partial<Block> = {}): Block => ({
		id,
		type: t,
		content: [{ text }],
		...extra,
	})
	switch (type) {
		case "heading1":
		case "heading2":
		case "heading3":
			return [line("a", "Launch plan", type), line("b", "Goals, owners and dates.")]
		case "bulleted":
		case "numbered":
			return [line("a", "Draft the brief", type), line("b", "Review with design", type), line("c", "Ship it", type)]
		case "todo":
			return [line("a", "Write the spec", "todo", { checked: true }), line("b", "Share for review", "todo", { checked: false })]
		case "toggle":
			return [line("a", "Open questions", "toggle"), line("b", "Pricing for teams", "paragraph", { indent: 1 })]
		case "quote":
			return [line("a", "Make it simple, then make it fast.", "quote")]
		case "callout":
			return [line("a", "Ship behind a flag first.", "callout")]
		case "code":
			return [{ id: "a", type: "code", content: [{ text: "const ok = checks.every(Boolean)" }] }]
		case "divider":
			return [line("a", "Above the line"), { id: "b", type: "divider", content: [] }, line("c", "Below it")]
		case "toc":
			return [{ id: "t", type: "toc", content: [] }, line("a", "Overview", "heading1"), line("b", "How it works", "heading2"), line("c", "Next steps", "heading2")]
		case "image":
			return [{ id: "a", type: "image", content: [{ text: "The new onboarding flow" }], image: { src: PREVIEW_PICTURE, width: 4, height: 3 } }]
		default:
			return [line("a", "Plain text, the way you'd write it.")]
	}
}

const turnable = blockItems.filter((i) => i.type !== "divider" && i.type !== "image" && i.type !== "toc" && i.columns === undefined)

/** A soft gradient that stands in for a picture in the `/` menu's preview. */
const PREVIEW_PICTURE =
	"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 3'><defs><linearGradient id='g' x2='1' y2='1'><stop offset='0' stop-color='%23c7d2fe'/><stop offset='1' stop-color='%23fbcfe8'/></linearGradient></defs><rect width='4' height='3' fill='url(%23g)'/></svg>"

const reportToMessage = (report: EditorReport): EditorMessage => {
	switch (report._tag) {
		case "Live":
			return EditorMessage.WentLive()
		case "Edited":
			return EditorMessage.EditedBlocks({ blocks: report.blocks, selection: report.selection, change: report.change })
		case "Selected":
			return EditorMessage.MovedSelection({ selection: report.selection })
		case "Triggered":
			return EditorMessage.Triggered({ trigger: report.trigger })
		case "PressedMenuKey":
			return EditorMessage.PressedMenuKey({ key: report.key, blocks: report.blocks })
		case "PressedShortcut":
			return EditorMessage.PressedShortcut({ shortcut: report.shortcut })
		case "OpenedLink":
			return EditorMessage.ClickedLink({ href: report.href })
		case "OpenedMention":
			return EditorMessage.ClickedMention({ mention: report.mention })
		case "Hovered":
			return EditorMessage.HoveredBlock({ block: report.block })
		case "SelectedBlocks":
			return EditorMessage.PickedBlocks({ blocks: report.blocks })
		case "OpenedComment":
			return EditorMessage.ClickedComment({ comment: report.comment })
		case "AddedImage":
			return EditorMessage.AddedImage({ block: report.block, file: report.file })
	}
}

const compactOf = (props: EditorProps) => (props.density ?? (props.compact === true ? "compact" : "comfortable")) === "compact"
const handlesOn = (props: EditorProps) => props.handles ?? !compactOf(props)

const partId = (props: EditorProps, part: string) => `editor-${props.id.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}-${part}`

/** The link the caret rests in, when nothing is selected: its card offers open, edit and remove. */
const caretLink = (model: EditorModel, props: EditorProps) =>
	model.live &&
	editable(props) &&
	model.focused &&
	model.trigger === null &&
	props.aside !== true &&
	model.toolbar === "auto" &&
	model.selection !== null &&
	isCollapsed(model.selection)
		? linkAt(props.blocks, model.selection.focus)
		: undefined

/** Fades a scrolling row's start or end while buttons are hidden past it, so the row reads as one that scrolls. */
const FadeHiddenEdges = /* @__PURE__ */ Mount.make("Editor.FadeHiddenEdges", {}, (node: HTMLElement) =>
	Effect.acquireRelease(
		Effect.sync(() => {
			const edges = () => {
				const room = node.scrollWidth - node.clientWidth
				const start = Math.abs(node.scrollLeft)
				node.style.setProperty(varName(toolbarFade.start), room > 1 && start > 1 ? "20px" : "0px")
				node.style.setProperty(varName(toolbarFade.end), room > 1 && start < room - 1 ? "28px" : "0px")
			}
			const sizes = new ResizeObserver(edges)
			sizes.observe(node)
			node.addEventListener("scroll", edges, { passive: true })
			edges()
			return () => (sizes.disconnect(), node.removeEventListener("scroll", edges))
		}),
		(stop) => Effect.sync(stop),
	).pipe(Effect.andThen(Effect.never), Effect.as(Component.noop)),
)

const showToolbar = (model: EditorModel, props: EditorProps) =>
	model.live &&
	editable(props) &&
	(model.focused || model.toolbar === "link") &&
	model.trigger === null &&
	props.aside !== true &&
	model.toolbar !== "hidden" &&
	(model.toolbar === "link" || (model.selection !== null && !isCollapsed(model.selection)))

export const Editor = /* @__PURE__ */ Html.component({
	name: "Editor",
	props: EditorProps,
	model: EditorModel,
	message: EditorMessage,
	events: EditorEvents,
	reads: { locale: localeSource },
	slots: ["aside", "databases"],
}).make({
	// the prefix is random, so two people's new blocks never collide; a server runs no Command, so the
	// browser picks it
	init: ($) => $.set({
		live: false,
		focused: false,
		selection: null,
		trigger: null,
		active: 0,
		toolbar: "auto" as const,
		linkDraft: "",
		linkRange: null,
		linkError: false,
		select: null,
		nonce: 0,
		hovered: null,
		chosen: [],
		recent: [],
		seed: "",
		minted: 0,
	}).run(SeedBlockIds.make()),
	subscriptions: ($) => [EditorAgent($)],
	update: ($, message) => {
		const p = $.props
		const ids = mint($.model, p.id)
		const changed = (blocks: ReadonlyArray<Block>) => EditorEvents.RequestedChange({ id: p.id, blocks })
		const putBack = (range: Range) => ({ range, nonce: $.model.nonce + 1 })
		const recentList = () => [...(p.recent ?? []), ...$.model.recent.filter((k) => !(p.recent ?? []).includes(k))]
		const caretAt = (id: string, blocks: ReadonlyArray<Block>) => {
			const block = blocks.find((b) => b.id === id)
			const offset = block === undefined || !isTextBlock(block) ? 0 : contentLength(block.content)
			return { anchor: { block: id, offset }, focus: { block: id, offset } }
		}
		const remember = (item: MenuItem) => {
			const key = recentKey(item)
			return [key, ...$.model.recent.filter((k) => k !== key)].slice(0, 5)
		}
		// the menu edits the document the person sees: a key can come before the app sends the
		// latest typing back, and the `/query` must go with it
		const pick = (index: number, blocks: ReadonlyArray<Block> = p.blocks) => {
			const trigger = $.model.trigger
			const item = menuItems(p, trigger, recentList(), $)[index]
			if (trigger === null || item === undefined || !editable(p)) return $.evolve({ trigger: null })
			if (item._tag === "Mention") {
				const { detail: _, ...ref } = item.option
				const edit = insertMention(blocks, triggerRange(trigger), ref)
				return $.evolve({ trigger: null, select: putBack({ anchor: edit.caret, focus: edit.caret }), nonce: (n) => n + 1 }).emit(
					changed(edit.blocks),
				)
			}
			if (item._tag === "Command") {
				const cleared = deleteRange(blocks, triggerRange(trigger))
				return $.evolve({
					trigger: null,
					select: putBack({ anchor: cleared.caret, focus: cleared.caret }),
					nonce: (n) => n + 1,
					recent: remember(item),
				})
					.emit(changed(cleared.blocks))
					.emit(EditorEvents.RequestedPickCommand({ id: p.id, command: item.command.id, block: trigger.block }))
			}
			const edit =
				item.item.columns === undefined
					? applyBlockType(blocks, trigger, item.item.type, ids.make)
					: (() => {
							const cleared = deleteRange(blocks, triggerRange(trigger))
							return insertColumns(cleared.blocks, trigger.block, item.item.columns, ids.make)
						})()
			return $.evolve({
				trigger: null,
				select: putBack({ anchor: edit.caret, focus: edit.caret }),
				nonce: (n) => n + 1,
				recent: remember(item),
				minted: ids.minted,
			}).emit(
				changed(edit.blocks),
			)
		}
		const formatted = (blocks: ReadonlyArray<Block>, range: Range) =>
			$.evolve({ toolbar: "auto", linkRange: null, linkError: false, select: putBack(range), nonce: (n) => n + 1 }).emit(changed(blocks))
		// what Mod+K and the Link button edit: the selection, or the whole link the caret is in
		const linkTarget = (): Range | null => {
			const range = $.model.selection
			if (range === null) return null
			if (!isCollapsed(range)) return range
			return linkAt(p.blocks, range.focus)?.range ?? null
		}
		const openLinkForm = () => {
			const range = linkTarget()
			if (range === null || !editable(p)) return $.model
			return $.evolve({ toolbar: "link", linkDraft: rangeHref(p.blocks, range) ?? "", linkRange: range, linkError: false }).run(
				HtmlCommand.focus(LinkInput, silent),
			)
		}
		switch (message._tag) {
			case "CompletedSeedBlockIds":
				return $.evolve({ seed: message.seed })
			case "WentLive":
				return $.evolve({ live: true })
			case "EditedBlocks": {
				const { change } = message
				if (change !== undefined && p.sync !== undefined && change.revision < p.sync.revision) return $.model
				return $.evolve({ selection: message.selection }).emit(
					change === undefined
						? changed(message.blocks)
						: EditorEvents.RequestedChange({ id: p.id, blocks: message.blocks, change }),
				)
			}
			case "MovedSelection":
				return $.evolve({
					selection: message.selection,
					toolbar: $.model.toolbar === "link" ? "link" : "auto",
				})
			case "Triggered": {
				const next = message.trigger
				const query =
					next !== null && next.kind !== "slash" && next.query !== $.model.trigger?.query
						? [EditorEvents.RequestedQueryMention({ id: p.id, query: next.query })]
						: []
				const evolved = $.evolve({ trigger: next, active: 0 })
				return query.length > 0 ? evolved.emit(query[0]!) : evolved
			}
			case "PressedMenuKey": {
				const count = menuItems(p, $.model.trigger, recentList(), $).length
				// the Mount keeps the active option in view
				const reveal = (active: number) => $.evolve({ active })
				if (message.key === "Escape") return $.evolve({ trigger: null })
				const trigger = $.model.trigger
				// nothing matches (the menu was never shown): Enter makes the new line it would have made
				if (count === 0) {
					if (message.key !== "Enter" || trigger === null || !editable(p)) return $.evolve({ trigger: null })
					const end = triggerRange(trigger).focus
					const edit = pressEnter(message.blocks ?? p.blocks, { anchor: end, focus: end }, ids.make)
					return $.evolve({ trigger: null, select: putBack({ anchor: edit.caret, focus: edit.caret }), nonce: (n) => n + 1, minted: ids.minted }).emit(
						changed(edit.blocks),
					)
				}
				if (message.key === "ArrowDown") return reveal(($.model.active + 1) % count)
				if (message.key === "ArrowUp") return reveal(($.model.active - 1 + count) % count)
				return pick($.model.active, message.blocks ?? p.blocks)
			}
			case "HoveredBlock":
				return $.model.hovered === message.block ? $.model : $.evolve({ hovered: message.block })
			case "PickedBlocks":
				return $.evolve({ chosen: message.blocks })
			case "ClickedComment":
				return $.emit(EditorEvents.RequestedOpenComment({ id: p.id, comment: message.comment }))
			case "ClickedAddBlock": {
				// "+" opens the `/` menu on a fresh line below the block (or on the block, when it's empty)
				const id = $.model.hovered
				const index = id === null ? -1 : p.blocks.findIndex((b) => b.id === id)
				const block = p.blocks[index]
				if (!editable(p) || block === undefined) return $.model
				const empty = block.type === "paragraph" && contentLength(block.content) === 0
				const line: Block = empty
					? { ...block, content: [{ text: "/" }] }
					: { id: ids.make(), type: "paragraph", content: [{ text: "/" }], ...(block.indent === undefined ? {} : { indent: block.indent }) }
				const end = subtreeEnd(p.blocks, index)
				const blocks = empty
					? p.blocks.map((b) => (b.id === block.id ? line : b))
					: [...p.blocks.slice(0, end), line, ...p.blocks.slice(end)]
				const at = { block: line.id, offset: 1 }
				return $.evolve({ select: { range: { anchor: at, focus: at }, nonce: $.model.nonce + 1, slash: true }, nonce: (n) => n + 1, minted: ids.minted }).emit(
					changed(blocks),
				)
			}
			case "PickedBlockAction": {
				const targets = menuTargets($.model).filter((id) => p.blocks.some((b) => b.id === id))
				const first = targets[0]
				if (first === undefined) return $.model
				if (message.value === "copy-link") {
					return p.blockLink === undefined ? $.model : $.run(CopyBlockLink.make({ text: `${p.blockLink}#${first}` }))
				}
				if (!editable(p)) return $.model
				const settle = (blocks: ReadonlyArray<Block>, caret: string) =>
					$.evolve({ select: putBack(caretAt(caret, blocks)), nonce: (n) => n + 1, chosen: [] }).emit(
						changed(blocks),
					)
				switch (message.value) {
					case "duplicate": {
						const copy = duplicateBlocks(p.blocks, targets)
						return settle(copy.blocks, copy.ids[0] ?? first)
					}
					case "move-up":
						return settle(moveBlocks(p.blocks, targets, -1), first)
					case "move-down":
						return settle(moveBlocks(p.blocks, targets, 1), first)
					case "delete": {
						const index = p.blocks.findIndex((b) => b.id === first)
						const blocks = deleteBlocks(p.blocks, targets)
						return settle(blocks, blocks[Math.max(0, index - 1)]?.id ?? blocks[0]!.id)
					}
					default:
						return $.model
				}
			}
			case "PickedBlockOption": {
				const targets = menuTargets($.model).filter((id) => p.blocks.some((b) => b.id === id))
				const first = targets[0]
				if (first === undefined || !editable(p)) return $.model
				const blocks =
					message.group === "type"
						? Schema.is(BlockType)(message.value)
							? setTypes(p.blocks, targets, message.value)
							: p.blocks
						: colorBlocks(p.blocks, targets, Schema.is(BlockColor)(message.value) ? message.value : undefined)
				return $.evolve({ select: putBack(caretAt(first, blocks)), nonce: (n) => n + 1, chosen: [] }).emit(changed(blocks))
			}
			case "HoveredItem":
				return $.evolve({ active: message.index })
			case "PickedItem":
				return pick(message.index)
			case "PressedShortcut":
				if (message.shortcut === "escape") return $.evolve({ toolbar: "hidden", trigger: null })
				if (message.shortcut === "link") return openLinkForm()
				return showToolbar($.model, p) ? $.run(HtmlCommand.focus(TurnSelect, silent)) : $.model
			case "ClickedLink":
				return $.emit(EditorEvents.RequestedOpenLink({ id: p.id, href: message.href }))
			case "AddedImage":
				return $.emit(EditorEvents.RequestedUpload({ id: p.id, block: message.block, ...message.file }))
			case "ClickedMention":
				return $.emit(EditorEvents.RequestedOpenMention({ id: p.id, mention: message.mention }))
			case "MovedFocus":
				if (message.within) return $.evolve({ focused: true })
				return $.evolve({ focused: false, trigger: null, toolbar: "auto" }).emit(EditorEvents.Blurred({ id: p.id }))
			case "HeldSelection":
			case "CompletedFocus":
				return $.model
			case "ClickedMark": {
				const range = $.model.selection
				if (range === null || isCollapsed(range) || !editable(p)) return $.model
				return formatted(toggleMark(p.blocks, range, message.mark), range)
			}
			case "ClickedLinkButton":
			case "ClickedEditLink":
				return openLinkForm()
			case "ClickedOpenLink": {
				const range = $.model.selection
				const link = range === null ? undefined : linkAt(p.blocks, range.focus)
				return link === undefined ? $.model : $.emit(EditorEvents.RequestedOpenLink({ id: p.id, href: link.href }))
			}
			case "UpdatedLinkDraft":
				return $.evolve({ linkDraft: message.value, linkError: false })
			case "SubmittedLink": {
				const range = $.model.linkRange
				if (range === null || !editable(p)) return $.evolve({ toolbar: "auto" })
				const href = $.model.linkDraft.trim()
				// an address the editor can't link (a script, a typo) keeps the form open and says so
				if (href !== "" && safeHref(href) === undefined) return $.evolve({ linkError: true })
				return formatted(setLink(p.blocks, range, href === "" ? undefined : href), range)
			}
			case "ClickedRemoveLink": {
				const range = $.model.linkRange ?? linkTarget()
				if (range === null || !editable(p)) return $.evolve({ toolbar: "auto" })
				return formatted(setLink(p.blocks, range, undefined), isCollapsed(range) ? range : { anchor: range.focus, focus: range.focus })
			}
			case "PressedToolbarEscape": {
				const range = $.model.linkRange ?? $.model.selection
				return range === null
					? $.evolve({ toolbar: "auto", linkRange: null, linkError: false })
					: $.evolve({ toolbar: "auto", linkRange: null, linkError: false, select: putBack(range), nonce: (n) => n + 1 })
			}
			case "PickedTurnInto": {
				const range = $.model.selection
				if (range === null || !editable(p)) return $.model
				const ids = blocksIn(p.blocks, range).map((b) => b.id)
				const blocks = ids.reduce((acc, id) => {
					const block = acc.find((b) => b.id === id)
					return block !== undefined && isTextBlock(block) ? setType(acc, id, message.type) : acc
				}, p.blocks)
				return formatted(blocks, range)
			}
			case "ClickedAction": {
				const range = $.model.selection
				if (range === null || !(p.actions ?? []).some((a) => a.id === message.action)) return $.model
				return $.emit(
					EditorEvents.RequestedAction({
						id: p.id,
						action: message.action,
						range,
						text: textIn(p.blocks, range),
						markdown: toMarkdown(blocksIn(p.blocks, range)),
					}),
				)
			}
			case "AgentInserted": {
				if (!editable(p)) return $.model
				const fresh = fromMarkdown(message.markdown, ids.make)
				if (fresh.length === 0) return $.model
				const index = message.after === null ? p.blocks.length - 1 : p.blocks.findIndex((b) => b.id === message.after)
				if (message.after !== null && index < 0) return $.model
				const onlyEmpty = p.blocks.length === 1 && isTextBlock(p.blocks[0]!) && contentLength(p.blocks[0]!.content) === 0
				const blocks = onlyEmpty ? fresh : [...p.blocks.slice(0, index + 1), ...fresh, ...p.blocks.slice(index + 1)]
				return $.evolve({ minted: ids.minted }).emit(changed(blocks))
			}
			case "AgentReplaced": {
				const index = p.blocks.findIndex((b) => b.id === message.block)
				if (!editable(p) || index < 0) return $.model
				const fresh = fromMarkdown(message.markdown, ids.make).map((b, i) => (i === 0 ? { ...b, id: message.block } : b))
				const blocks = ensureLine([...p.blocks.slice(0, index), ...fresh, ...p.blocks.slice(index + 1)], ids.make)
				return $.evolve({ minted: ids.minted }).emit(changed(blocks))
			}
			case "AgentDeleted":
				if (!editable(p) || !p.blocks.some((b) => b.id === message.block)) return $.model
				const blocks = ensureLine(p.blocks.filter((b) => b.id !== message.block), ids.make)
				return $.evolve({ minted: ids.minted }).emit(changed(blocks))
			case "AgentChecked":
				if (!editable(p) || !p.blocks.some((b) => b.id === message.block && b.type === "todo")) return $.model
				return $.emit(changed(updateBlock(p.blocks, message.block, { checked: message.checked })))
			case "AgentRanSelectionAction": {
				// the same path as a toolbar click: select the range (in the page too), then ask the app
				const range = agentRange(p.blocks, message.blocks, message.text)
				if (!editable(p) || typeof range === "string" || !(p.actions ?? []).some((a) => a.id === message.action)) return $.model
				return $.evolve({ selection: range, select: putBack(range), nonce: (n) => n + 1, trigger: null }).emit(
					EditorEvents.RequestedAction({
						id: p.id,
						action: message.action,
						range,
						text: textIn(p.blocks, range),
						markdown: toMarkdown(blocksIn(p.blocks, range)),
					}),
				)
			}
		}
	},
	view: (h, model) => {
		const p = h.props
		const ids = {
			menu: partId(p, "menu"),
			list: partId(p, "list"),
			toolbar: partId(p, "toolbar"),
			aside: partId(p, "aside"),
			layer: partId(p, "held"),
			gutter: partId(p, "gutter"),
			drop: partId(p, "drop"),
			bubbles: partId(p, "bubbles"),
			databases: partId(p, "databases"),
		}
		if (!editable(p)) {
			return h.div.attrs(sx(styles.wrap)).children(BlocksView(h, { blocks: p.blocks, label: p.label, density: compactOf(p) ? "compact" : "comfortable" }))
		}
		const recent = [...(p.recent ?? []), ...model.recent.filter((k) => !(p.recent ?? []).includes(k))]
		const items = menuItems(p, model.trigger, recent, h)
		const menuOpen = model.live && model.trigger !== null && (items.length > 0 || model.trigger.kind !== "slash")
		const handles = handlesOn(p)
		const comments = (p.comments ?? []).filter((c) => c.resolved !== true)
		const activeItem = items[model.active]
		const optionId = (i: number) => `${ids.menu}-${i}`
		const card = caretLink(model, p)
		const toolbarOpen = showToolbar(model, p) || card !== undefined
		const range = model.selection
		const pressed = (mark: Mark) => range !== null && !isCollapsed(range) && rangeHasMark(p.blocks, range, mark)
		const keep = { preventDefault: true } as const
		const tool = (label: string, mark: Mark, glyph: string, style: Style) =>
			h.button
				.attrs({
					type: "button",
					"aria-label": label,
					title: label,
					"aria-pressed": pressed(mark) ? "true" : "false",
					...sx(styles.tool, pressed(mark) && styles.toolPressed),
				})
				.on("mousedown", () => EditorMessage.HeldSelection(), keep)
				.on("click", EditorMessage.ClickedMark({ mark }))
				.children(h.span.attrs({ "aria-hidden": "true", ...sx(style) }).children(glyph))
		const currentType = (() => {
			if (range === null) return "paragraph"
			const block = p.blocks.find((b) => b.id === range.focus.block)
			return block?.type ?? "paragraph"
		})()
		let lastGroup = ""
		return h.div
			.attrs(sx(styles.wrap))
			.on("focusin", () => EditorMessage.MovedFocus({ within: true }))
			.on("focusout", ({ within }) => (within ? undefined : EditorMessage.MovedFocus({ within: false })))
			.children(
				// keyed: the static copy goes away when the editor is live, and nothing else may move
				!model.live && BlocksView(h, { blocks: p.blocks, density: compactOf(p) ? "compact" : "comfortable" }).key("static"),
				h.div.key("layer").attrs({ id: ids.layer, "aria-hidden": "true", ...sx(styles.layer) }),
				h.div
					.key("root")
					.attrs({
						role: "textbox",
						"aria-multiline": "true",
						"aria-label": p.label,
						"aria-autocomplete": "list",
						"aria-controls": menuOpen ? ids.list : undefined,
						"aria-activedescendant": menuOpen && items.length > 0 ? optionId(model.active) : undefined,
						contenteditable: "true",
						spellcheck: "true",
						"data-editor": p.id,
						...sx(blockStyles.doc, compactOf(p) && blockStyles.compact, styles.root, !model.live && styles.hidden),
					})
					.onMount(
						AttachEditor({
							blocks: p.blocks,
							sync: p.sync,
							placeholder: p.placeholder ?? t(h, "editor.typeForCommands"),
							emptyPlaceholder: p.emptyPlaceholder ?? t(h, "editor.writeSomethingOrPress"),
							menuOpen,
							trigger: model.trigger,
							slash: true,
							mentions: p.mentions === true,
							select: model.select,
							// the text being linked stays marked while focus is in the link form
							held: p.held ?? (model.toolbar === "link" ? model.linkRange : null),
							menuId: ids.menu,
							toolbarId: ids.toolbar,
							asideId: ids.aside,
							layerId: ids.layer,
							handles,
							gutterId: ids.gutter,
							dropId: ids.drop,
							comments: comments.map((c) => ({ id: c.id, range: c.range, active: c.id === p.activeComment })),
							bubblesId: ids.bubbles,
							databasesId: ids.databases,
							words: { contents: docWords(h, "editorBlocks.tableOfContents"), contentsEmpty: docWords(h, "editorBlocks.addHeadingsToThe"), database: docWords(h, "editorBlocks.database") },
							...(p.pageTitle === undefined ? {} : { pageTitle: p.pageTitle }),
						}).pipe(Mount.map(reportToMessage)),
					),
				// the app's database views, which the editor places over their blocks
				h.div
					.key("databases")
					.attrs({ id: ids.databases, ...sx(styles.databases, !model.live && styles.hidden) })
					// a root (on the server, in a test) has no parent to fill the slot
					.children(model.live && h.slots.databases),
				// "+" and the handle, beside the block under the pointer
				handles &&
					model.live &&
					h.div
						.key("gutter")
						.attrs({ id: ids.gutter, ...sx(styles.gutter) })
						.children(
							h.button
								.attrs({
									type: "button",
									"aria-label": t(h, "editor.addABlockBelow"),
									title: t(h, "editor.addABlockBelow"),
									"data-block-add": "",
									...sx(styles.gutterButton),
								})
								.on("mousedown", () => EditorMessage.HeldSelection(), keep)
								.on("click", EditorMessage.ClickedAddBlock())
								.children(
									h.svg
										.attrs({ viewBox: "0 0 16 16", "aria-hidden": "true", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", ...sx(iconStroke.w160, styles.plus) })
										.children(h.path.attr("d", "M8 3v10M3 8h10")),
								),
							h.span
								.attrs({ "data-block-handle": "", title: t(h, "editor.dragToMoveClick"), ...sx(styles.handle) })
								.children(
									Menu(h, {
										key: "block-menu",
										props: {
											label: model.chosen.length > 1 && model.hovered !== null && model.chosen.includes(model.hovered) ? t(h, "editor.actionsForLengthBlocks", { length: model.chosen.length }) : t(h, "editor.blockActions"),
											entries: blockMenuEntries(p, menuTargets(model), h),
											iconOnly: true,
											icon: "⠿",
											emphasis: "ghost",
											size: "xs",
										},
										onEmit: only({
											RequestedPick: ({ value }) => EditorMessage.PickedBlockAction({ value }),
											RequestedPickRadio: ({ group, value }) => EditorMessage.PickedBlockOption({ group, value }),
										}),
									}),
								),
						),
				handles && h.div.key("drop").attrs({ id: ids.drop, "aria-hidden": "true", ...sx(styles.drop) }),
				// a bubble in the margin for each discussion on the text
				comments.length > 0 &&
					h.div
						.key("bubbles")
						.attrs({ id: ids.bubbles, ...sx(styles.bubbles, !model.live && styles.hidden) })
						.children(
							...comments.map((c) => {
								const count = c.count ?? 1
								const active = c.id === p.activeComment
								return h.button
									.key(c.id)
									.attrs({
										type: "button",
										"data-comment-bubble": c.id,
										"aria-label": t(h, "editor.formatcountOnExcerpt", { formatCount: countLabel(h, count, "comment"), excerpt: excerpt(textIn(p.blocks, c.range), 60) }),
										"aria-pressed": active ? "true" : "false",
										...sx(styles.bubble, active && styles.bubbleActive),
									})
									.on("click", EditorMessage.ClickedComment({ comment: c.id }))
									.children(
										h.svg
											.attrs({ viewBox: "0 0 16 16", "aria-hidden": "true", fill: "none", stroke: "currentColor", "stroke-width": "1.4", "stroke-linejoin": "round", ...sx(iconStroke.w140, styles.bubbleIcon) })
											.children(h.path.attr("d", "M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z")),
										String(count),
									)
							}),
						),
				// the `/` and `@` menu: focus stays in the text, the active option is aria-activedescendant
				h.div
					.key("menu")
					.attrs({ id: ids.menu, ...sx(styles.popover, styles.menuFrame) })
					.popover("manual", menuOpen)
					.children(
						h.div.attrs(sx(styles.menuColumns)).children(
							h.div
								.attrs({
									id: ids.list,
									role: "listbox",
									"aria-label": model.trigger?.kind === "slash" ? t(h, "editor.blocks") : (model.trigger?.kind === "page" ? t(h, "editor.linkAPage") : t(h, "editor.mention")),
									...sx(styles.menuList),
								})
								.children(
									...items.flatMap((item, index) => {
										const heading = item.group !== lastGroup ? item.group : null
										lastGroup = item.group
										const active = index === model.active
										const option = h.div
											.key(item.key)
											.attrs({
												id: optionId(index),
												role: "option",
												"aria-selected": active ? "true" : "false",
												...sx(styles.item, active && styles.active),
											})
											.on("mousedown", () => EditorMessage.PickedItem({ index }), keep)
											// a pointer that moves takes the highlight, not a row that opens under a resting one
											.on("pointermove", ({ pointerType }) => (active || pointerType === "touch" ? undefined : EditorMessage.HoveredItem({ index })))
											.children(...menuRow(h, item, active))
										return heading === null
											? [option]
											: [h.div.key(`g:${heading}:${index}`).attrs({ role: "presentation", ...sx(styles.group) }).children(heading), option]
									}),
									items.length === 0 &&
										model.trigger !== null &&
										model.trigger.kind !== "slash" &&
										h.div.attrs(sx(styles.empty)).children(p.mentionsLoading === true ? t(h, "editor.searching") : t(h, "editor.noResults")),
								),
							// what the active block type looks like
							model.trigger?.kind === "slash" &&
								activeItem?._tag === "Type" &&
								h.div.attrs({ "aria-hidden": "true", ...sx(styles.preview) }).children(
									h.div.attrs(sx(styles.previewPage)).children(BlocksView(h, {
											blocks:
												activeItem.item.columns === undefined
													? previewBlocks(activeItem.item.type)
													: Array.from({ length: activeItem.item.columns }, (_, column): Block => ({
															id: `c${column}`,
															type: "paragraph",
															content: [{ text: ["Plan", "Build", "Ship"][column]! }],
															column,
														})),
											density: "compact",
										})),
									h.span.attrs(sx(styles.previewLabel)).children(activeItem.item.label),
									h.p.attrs(sx(styles.previewText)).children(activeItem.item.description),
								),
						),
						KeyHint(h).children(h.div.attrs({ "aria-hidden": "true", ...sx(styles.menuFooter) }).children(
							h.span.attrs(sx(styles.footerKey)).children(h.kbd.attrs(sx(styles.cap)).children("↑"), h.kbd.attrs(sx(styles.cap)).children("↓"), t(h, "editor.navigate")),
							h.span.attrs(sx(styles.footerKey)).children(h.kbd.attrs(sx(styles.cap)).children("↵"), model.trigger?.kind === "slash" ? t(h, "editor.insert") : t(h, "editor.link")),
							h.span.attrs(sx(styles.footerKey)).children(h.kbd.attrs(sx(styles.cap)).children("Esc"), t(h, "editor.close")),
						)),
					),
				// the selection toolbar
				h.div
					.key("toolbar")
					.attrs({
						id: ids.toolbar,
						role: "toolbar",
						"aria-label": t(h, "editor.formatText"),
						...sx(styles.popover),
					})
					.popover("manual", toolbarOpen)
					.on("keydown", ({ key }) => (key === "Escape" ? EditorMessage.PressedToolbarEscape() : undefined), keep)
					.children(
						model.toolbar === "link"
							? h.form
									// the editor checks the address itself: a bare domain is fine, a script isn't
									.attrs({ novalidate: "", ...sx(styles.linkForm) })
									.on("submit", EditorMessage.SubmittedLink())
									.children(
										h.div.attrs(sx(styles.linkRow)).children(
											h.input
												.ref(LinkInput)
												.attrs({
													type: "url",
													name: "href",
													"aria-label": t(h, "editor.linkAddress"),
													"aria-invalid": model.linkError ? "true" : undefined,
													"aria-describedby": model.linkError ? `${ids.toolbar}-error` : undefined,
													placeholder: t(h, "editor.pasteOrTypeA"),
													autocomplete: "url",
													...sx(styles.linkInput, model.linkError && styles.linkInputInvalid),
												})
												.value(model.linkDraft)
												.on("input", ({ value }) => EditorMessage.UpdatedLinkDraft({ value })),
											h.button
												.attrs({ type: "submit", ...sx(styles.tool, styles.toolStrong) })
												.children(model.linkRange !== null && rangeHref(p.blocks, model.linkRange) !== undefined ? t(h, "editor.save") : t(h, "editor.link")),
											model.linkRange !== null &&
												rangeHref(p.blocks, model.linkRange) !== undefined &&
												h.button
													.attrs({ type: "button", ...sx(styles.tool) })
													.on("click", EditorMessage.ClickedRemoveLink())
													.children(t(h, "editor.remove")),
										),
										model.linkError &&
											h.p
												.attrs({ id: `${ids.toolbar}-error`, role: "alert", ...sx(styles.linkError) })
												.children(t(h, "editor.enterAWebOr")),
									)
							: card !== undefined
								? h.div.attrs(sx(styles.toolbar)).children(
										h.button
											.attrs({ type: "button", title: t(h, "editor.openHref", { href: card.href }), "aria-label": t(h, "editor.openHref", { href: card.href }), ...sx(styles.tool, styles.linkHref) })
											.on("mousedown", () => EditorMessage.HeldSelection(), keep)
											.on("click", EditorMessage.ClickedOpenLink())
											.children(
												h.svg
													.attrs({ viewBox: "0 0 16 16", "aria-hidden": "true", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", ...sx(iconStroke.w150, styles.linkIcon) })
													.children(h.path.attr("d", "M9 3h4v4M13 3 7.5 8.5M11 9.5V13H3V5h3.5")),
												h.span.attrs(sx(styles.linkHrefText)).children(card.href.replace(/^https?:\/\//u, "").replace(/^mailto:/u, "")),
											),
										h.span.attrs({ role: "separator", ...sx(styles.sep) }),
										h.button
											.attrs({ type: "button", ...sx(styles.tool) })
											.on("mousedown", () => EditorMessage.HeldSelection(), keep)
											.on("click", EditorMessage.ClickedEditLink())
											.children(t(h, "editor.edit")),
										h.button
											.attrs({ type: "button", ...sx(styles.tool) })
											.on("mousedown", () => EditorMessage.HeldSelection(), keep)
											.on("click", EditorMessage.ClickedRemoveLink())
											.children(t(h, "editor.remove")),
									)
								: h.div.attrs(sx(styles.toolbar)).onMount(FadeHiddenEdges({})).children(
									...(p.actions ?? []).map((action) =>
										h.button
											.key(action.id)
											.attrs({ type: "button", ...sx(styles.tool, action.agent && styles.toolAgent) })
											.on("mousedown", () => EditorMessage.HeldSelection(), keep)
											.on("click", EditorMessage.ClickedAction({ action: action.id }))
											.children(action.agent === true ? `✦ ${action.label}` : action.label),
									),
									(p.actions ?? []).length > 0 && h.span.attrs({ role: "separator", ...sx(styles.sep) }),
									h.select
										.ref(TurnSelect)
										.attrs({ "aria-label": t(h, "editor.turnInto"), title: t(h, "editor.turnInto"), ...sx(styles.turn) })
										.on("change", ({ value }) => EditorMessage.PickedTurnInto({ type: value as BlockType }))
										.children(
											...turnable.flatMap((i) =>
												(p.blockTypes ?? blockItems.map((x) => x.type)).includes(i.type)
													? [h.option.key(i.type).attrs({ value: i.type }).selected(i.type === currentType).children(t(h, blockWords[itemKey(i)]![0]))]
													: [],
											),
										),
									h.span.attrs({ role: "separator", ...sx(styles.sep) }),
									h.button
										.attrs({
											type: "button",
											"aria-label": t(h, "editor.link"),
											title: t(h, "editor.linkModK"),
											"aria-pressed": range !== null && rangeHref(p.blocks, range) !== undefined ? "true" : "false",
											...sx(styles.tool, range !== null && rangeHref(p.blocks, range) !== undefined && styles.toolPressed),
										})
										.on("mousedown", () => EditorMessage.HeldSelection(), keep)
										.on("click", EditorMessage.ClickedLinkButton())
										.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.u) }).children(t(h, "editor.link"))),
									h.span.attrs({ role: "separator", ...sx(styles.sep) }),
									tool("Bold", "bold", "B", styles.b),
									tool("Italic", "italic", "i", styles.i),
									tool("Underline", "underline", "U", styles.u),
									tool("Strikethrough", "strike", "S", styles.s),
									tool("Code", "code", "<>", styles.mono),
								),
					),
				// the app's aside (an AI prompt), under the held range
				h.div
					.key("aside")
					.attrs({ id: ids.aside, ...sx(styles.popover, styles.aside) })
					.popover("manual", model.live && p.aside === true)
					.children(model.live && p.aside === true && h.slots.aside),
			)
	},
})

/** A label with the letters the query matched drawn stronger. */
const Matched = <M>(h: Html.H<M>, label: string, match: ReadonlyArray<number> | undefined) => {
	if (match === undefined || match.length === 0) return [label]
	const hit = new Set(match)
	const parts: Array<{ text: string; on: boolean }> = []
	for (let i = 0; i < label.length; i += 1) {
		const on = hit.has(i)
		const last = parts.at(-1)
		if (last !== undefined && last.on === on) last.text += label[i]
		else parts.push({ text: label[i]!, on })
	}
	return parts.map((part, i) => (part.on ? h.span.key(String(i)).attrs(sx(styles.matched)).children(part.text) : part.text))
}

const menuRow = <M>(h: Html.H<M>, item: MenuItem, active: boolean) => {
	switch (item._tag) {
		case "Type":
			return [
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.tile) }).children(item.item.glyph),
				h.span
					.attrs(sx(styles.itemText))
					.children(
						h.span.attrs(sx(styles.itemLabel)).children(...Matched(h, item.item.label, item.match)),
						h.span.attrs(sx(styles.itemDescription)).children(item.item.description),
					),
				// the Markdown that makes it, or its shortcut while it's the active row
				!active && item.item.hint !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(styles.hint) }).children(item.item.hint),
				active &&
					item.item.key !== undefined &&
					h.kbd
						.attrs({ "aria-hidden": "true", ...sx(styles.shortcut) })
						.children(formatKeys(`mod+alt+${item.item.key}`)),
			]
		case "Command":
			return [
				h.span
					.attrs({ "aria-hidden": "true", ...sx(styles.tile, item.command.agent && styles.tileAgent) })
					.children(item.command.glyph ?? (item.command.agent === true ? "✦" : "›")),
				h.span
					.attrs(sx(styles.itemText))
					.children(
						h.span.attrs(sx(styles.itemLabel)).children(...Matched(h, item.command.label, item.match)),
						item.command.description !== undefined && h.span.attrs(sx(styles.itemDescription)).children(item.command.description),
					),
			]
		case "Mention":
			return [
				h.span
					.attrs({ "aria-hidden": "true", ...sx(styles.tile, styles.avatar) })
					.children(
						item.option.kind === "person" || item.option.kind === "agent" || item.option.kind === "user"
							? item.option.label.slice(0, 1).toUpperCase()
							: (item.option.icon ?? "↗"),
					),
				h.span
					.attrs(sx(styles.itemText))
					.children(
						h.span.attrs(sx(styles.itemLabel)).children(item.option.label),
						item.option.detail !== undefined && h.span.attrs(sx(styles.itemDescription)).children(item.option.detail),
					),
			]
	}
}
