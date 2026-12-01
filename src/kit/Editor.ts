import { Component, Mount, UiSchema } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { contract } from "../agent/Agent.ts"
import { type Style, sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import {
	Block,
	BlockType,
	blocksIn,
	contentLength,
	deleteRange,
	ensureLine,
	fromMarkdown,
	insertMention,
	isCollapsed,
	isTextBlock,
	makeBlock,
	Mark,
	MentionRef,
	newBlockId,
	offsetText,
	paragraph,
	plainText,
	Range,
	rangeHasMark,
	rangeHref,
	revision,
	setLink,
	setType,
	textIn,
	toggleMark,
	toMarkdown,
	updateBlock,
} from "./Blocks.ts"
import { blockStyles, BlocksView } from "./EditorBlocks.ts"
import { AttachEditor, EditorChangeToken, type EditorReport, EditorSync, Trigger } from "./EditorMount.ts"

export { EditorChangeToken, EditorSync } from "./EditorMount.ts"

// K-EDITOR: a block editor for documents, descriptions, comments and instructions. One native
// contenteditable run by a Mount (EditorMount.ts); blocks are plain data (Blocks.ts) and controlled:
// the app keeps them and the editor reports every change as `Changed`. Type `/` for the block menu,
// `@` for mentions (the app answers `QueriedMention` with `mentionOptions`), Markdown at the start of
// a line (`# `, `- `, `1. `, `[] `, `> `, ```` ``` ````, `---`) or around words (`**bold**`), and
// select text for the toolbar: marks, link, turn into, and the app's own actions such as "Ask AI".
//
//   Editor(h, { key: "body", props: { id: "page-1", label: "Page", blocks: model.blocks },
//     onEmit: { Changed: ({ blocks }) => Msg.EditedBody({ blocks }), ... } })
//
// Before the Mount runs (on the server, in tests, while a read-only person views it) the same blocks
// render as plain elements with the same styles, so the page doesn't move when it goes live.

export const SlashCommand = Schema.Struct({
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

export const ToolbarAction = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** outward or destructive (share, publish, delete): an agent running it names the revision, and a person confirms */
	consequential: Schema.optional(Schema.Boolean),
	/** shown in the agent color, first in the toolbar */
	agent: Schema.optional(Schema.Boolean),
})
export type ToolbarAction = typeof ToolbarAction.Type

export const MentionOption = Schema.Struct({
	kind: Schema.String,
	id: Schema.String,
	label: Schema.String,
	href: Schema.optional(Schema.String),
	/** a second line: an email, a page's path */
	detail: Schema.optional(Schema.String),
})
export type MentionOption = typeof MentionOption.Type

export const EditorProps = Schema.Struct({
	agentId: Schema.optional(Schema.String),
	/** unique on the page */
	id: Schema.String,
	/** the accessible name: "Page content", "Description" */
	label: Schema.String,
	blocks: Schema.Array(Block),
	/** Opt in from the first mount when persisting native changes asynchronously. */
	sync: Schema.optional(EditorSync),
	/** shown as plain elements, with no editing (below Can edit, a locked page) */
	readOnly: Schema.optional(Schema.Boolean),
	/** smaller type, for comments and descriptions in a dense app */
	compact: Schema.optional(Schema.Boolean),
	/** on the empty line with the caret */
	placeholder: Schema.optional(Schema.String),
	/** when the whole document is empty */
	emptyPlaceholder: Schema.optional(Schema.String),
	/** the block types the menu offers (default: every type but embed) */
	blockTypes: Schema.optional(Schema.Array(BlockType)),
	/** the app's own `/` commands, sent as `ChoseCommand` */
	commands: Schema.optional(Schema.Array(SlashCommand)),
	/** `@` opens the mention menu */
	mentions: Schema.optional(Schema.Boolean),
	mentionOptions: Schema.optional(Schema.Array(MentionOption)),
	mentionsLoading: Schema.optional(Schema.Boolean),
	/** the app's buttons on the selection toolbar, sent as `RequestedAction` */
	actions: Schema.optional(Schema.Array(ToolbarAction)),
	/** a range the app holds highlighted, such as the text an AI is rewriting */
	held: Schema.optional(Schema.NullOr(Range)),
	/** shows the `aside` slot under the held range (or the selection): an AI prompt, a comment box */
	aside: Schema.optional(Schema.Boolean),
})
export type EditorProps = typeof EditorProps.Type

const Toolbar = Schema.Literals(["auto", "link", "hidden"])

const EditorModel = Schema.Struct({
	live: Schema.Boolean,
	focused: Schema.Boolean,
	selection: Schema.NullOr(Range),
	trigger: Schema.NullOr(Trigger),
	active: Schema.Number,
	toolbar: Toolbar,
	linkDraft: Schema.String,
	linkRange: Schema.NullOr(Range),
	select: Schema.NullOr(Schema.Struct({ range: Range, nonce: Schema.Number })),
	nonce: Schema.Number,
})
type EditorModel = typeof EditorModel.Type

const MenuKey = Schema.Literals(["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"])

export const EditorMessage = UiSchema.TaggedEnum({
	// from the Mount
	WentLive: {},
	EditedBlocks: { blocks: Schema.Array(Block), selection: Schema.NullOr(Range), change: Schema.optional(EditorChangeToken) },
	MovedSelection: { selection: Schema.NullOr(Range) },
	Triggered: { trigger: Schema.NullOr(Trigger) },
	PressedMenuKey: { key: MenuKey },
	PressedShortcut: { shortcut: Schema.Literals(["link", "toolbar", "escape"]) },
	ClickedLink: { href: Schema.String },
	ClickedMention: { mention: MentionRef },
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
	PressedToolbarEscape: {},
	ChoseTurnInto: { type: BlockType },
	ClickedAction: { action: Schema.String },
	CompletedFocus: {},
	// agents
	AgentInserted: { after: Schema.NullOr(Schema.String), markdown: Schema.String },
	AgentReplaced: { block: Schema.String, markdown: Schema.String },
	AgentDeleted: { block: Schema.String },
	AgentChecked: { block: Schema.String, checked: Schema.Boolean },
	/** selects whole blocks, or the first `text` in one block, then runs a toolbar action on it */
	AgentRanSelectionAction: { action: Schema.String, blocks: Schema.Array(Schema.String), text: Schema.optional(Schema.String) },
})
export type EditorMessage = typeof EditorMessage.Type

export const EditorEvents = UiSchema.TaggedEnum({
	/** Keep blocks immediately. Native edits include an acknowledgement token in revisioned mode. */
	Changed: { id: Schema.String, blocks: Schema.Array(Block), change: Schema.optional(EditorChangeToken) },
	/** one of the app's `/` commands; the `/query` is already gone from the line */
	ChoseCommand: { id: Schema.String, command: Schema.String, block: Schema.String },
	/** the person typed after `@`: answer with `mentionOptions` */
	QueriedMention: { id: Schema.String, query: Schema.String },
	/** a toolbar action on the selection */
	RequestedAction: { id: Schema.String, action: Schema.String, range: Range, text: Schema.String, markdown: Schema.String },
	/** Mod+click on a link, or a click on a card */
	OpenedLink: { id: Schema.String, href: Schema.String },
	OpenedMention: { id: Schema.String, mention: MentionRef },
	/** focus left the editor and its parts: a good time to save */
	Blurred: { id: Schema.String },
})

// ---------------------------------------------------------------------------
// The menu
// ---------------------------------------------------------------------------

type BlockItem = {
	readonly type: BlockType
	readonly label: string
	readonly description: string
	readonly hint?: string
	readonly glyph: string
	readonly keywords: ReadonlyArray<string>
}

/** The block types, as the `/` menu offers them. */
export const blockItems: ReadonlyArray<BlockItem> = [
	{ type: "paragraph", label: "Text", description: "Just start writing with plain text.", glyph: "Aa", keywords: ["plain", "paragraph"] },
	{ type: "heading1", label: "Heading 1", description: "Big section heading.", hint: "#", glyph: "H1", keywords: ["h1", "title"] },
	{ type: "heading2", label: "Heading 2", description: "Medium section heading.", hint: "##", glyph: "H2", keywords: ["h2", "subtitle"] },
	{ type: "heading3", label: "Heading 3", description: "Small section heading.", hint: "###", glyph: "H3", keywords: ["h3"] },
	{ type: "bulleted", label: "Bulleted list", description: "A simple bulleted list.", hint: "-", glyph: "•", keywords: ["bullet", "ul", "unordered"] },
	{ type: "numbered", label: "Numbered list", description: "A list with numbering.", hint: "1.", glyph: "1.", keywords: ["ol", "ordered", "number"] },
	{ type: "todo", label: "To-do list", description: "Track tasks with check boxes.", hint: "[]", glyph: "☐", keywords: ["todo", "task", "checkbox", "check"] },
	{ type: "toggle", label: "Toggle list", description: "Hide and show what's inside.", hint: "|>", glyph: "▶", keywords: ["collapse", "details", "fold"] },
	{ type: "quote", label: "Quote", description: "Capture a quote.", hint: ">", glyph: "❝", keywords: ["blockquote", "citation"] },
	{ type: "callout", label: "Callout", description: "Make writing stand out.", hint: "!", glyph: "💡", keywords: ["note", "info", "tip", "warning"] },
	{ type: "code", label: "Code", description: "Capture a code snippet.", hint: "```", glyph: "</>", keywords: ["snippet", "pre"] },
	{ type: "divider", label: "Divider", description: "Visually divide blocks.", hint: "---", glyph: "—", keywords: ["hr", "line", "separator", "rule"] },
]

type MenuItem =
	| { readonly _tag: "Type"; readonly key: string; readonly item: BlockItem; readonly group: string }
	| { readonly _tag: "Command"; readonly key: string; readonly command: SlashCommand; readonly group: string }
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

const matches = (query: string, label: string, keywords: ReadonlyArray<string>) => {
	const q = query.trim().toLowerCase()
	if (q === "") return 2
	const l = label.toLowerCase()
	if (l.startsWith(q)) return 3
	if (keywords.some((k) => k.toLowerCase().startsWith(q))) return 2
	return l.includes(q) ? 1 : 0
}

/** What the menu shows for the current trigger, best first. */
export const menuItems = (props: EditorProps, trigger: Trigger | null): ReadonlyArray<MenuItem> => {
	if (trigger === null) return []
	if (trigger.kind === "mention") {
		return (props.mentionOptions ?? []).map((option) => ({
			_tag: "Mention",
			key: `${option.kind}:${option.id}`,
			option,
			group: kindGroups.get(option.kind) ?? `${option.kind.slice(0, 1).toUpperCase()}${option.kind.slice(1)}`,
		}))
	}
	const allowed = new Set(props.blockTypes ?? blockItems.map((i) => i.type))
	const types = blockItems.flatMap((item) => {
		const score = allowed.has(item.type) ? matches(trigger.query, item.label, [...item.keywords, item.type]) : 0
		return score > 0 ? [{ item, score }] : []
	})
	const commands = (props.commands ?? []).flatMap((command) => {
		const score = matches(trigger.query, command.label, command.keywords ?? [])
		return score > 0 ? [{ command, score }] : []
	})
	const query = trigger.query.trim() !== ""
	const ranked = <T extends { readonly score: number }>(xs: ReadonlyArray<T>) => (query ? [...xs].sort((a, b) => b.score - a.score) : xs)
	// the app's commands come first, as their own groups ("AI"), then the basic blocks
	return [
		...ranked(commands).map(
			({ command }): MenuItem => ({ _tag: "Command", key: `c:${command.id}`, command, group: command.group ?? "Actions" }),
		),
		...ranked(types).map(({ item }): MenuItem => ({ _tag: "Type", key: `t:${item.type}`, item, group: "Basic blocks" })),
	]
}

const triggerRange = (trigger: Trigger): Range => ({
	anchor: { block: trigger.block, offset: trigger.from },
	focus: { block: trigger.block, offset: trigger.from + 1 + trigger.query.length },
})

/** Picks a block type from the `/` menu: an empty line becomes it; otherwise it goes below. */
export const applyBlockType = (blocks: ReadonlyArray<Block>, trigger: Trigger, type: BlockType) => {
	const cleared = deleteRange(blocks, triggerRange(trigger))
	const index = cleared.blocks.findIndex((b) => b.id === trigger.block)
	const block = cleared.blocks[index]
	if (block === undefined) return cleared
	const empty = isTextBlock(block) && contentLength(block.content) === 0
	if (type === "divider") {
		const next = paragraph(newBlockId())
		const divider: Block = { id: empty ? block.id : newBlockId(), type: "divider", content: [] }
		const out = empty
			? [...cleared.blocks.slice(0, index), divider, next, ...cleared.blocks.slice(index + 1)]
			: [...cleared.blocks.slice(0, index + 1), divider, next, ...cleared.blocks.slice(index + 1)]
		return { blocks: out, caret: { block: next.id, offset: 0 } }
	}
	if (empty || cleared.caret.offset === 0) {
		return { blocks: setType(cleared.blocks, block.id, type), caret: cleared.caret }
	}
	const fresh = makeBlock(newBlockId(), type, [], { indent: block.indent, checked: type === "todo" ? false : undefined })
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
		margin: 0,
		padding: 0,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: radius.lg,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: shadow.lg,
		fontSize: font.base,
		opacity: { default: 0, ":popover-open": { default: 1, "@starting-style": 0 } },
		transitionProperty: "opacity, display, overlay",
		transitionDuration: motion.fast,
		transitionBehavior: "allow-discrete",
		inset: "auto",
	},
	menu: { width: 320, maxHeight: "min(380px, 45vh)", overflowY: "auto", padding: space.xs },
	group: {
		paddingInline: space.sm,
		paddingTop: space.md,
		paddingBottom: space.xs,
		fontSize: font.xs,
		fontWeight: 500,
		color: color.muted,
	},
	item: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: 32,
		paddingBlock: space.xs,
		paddingInline: space.sm,
		borderRadius: radius.sm,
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
		borderRadius: radius.sm,
		borderWidth: 0,
		backgroundColor: color.panel,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		color: color.fg,
		fontSize: font.base,
		fontWeight: 500,
	},
	tileAgent: { color: color.agent },
	avatar: { width: 24, height: 24, borderRadius: radius.full, fontSize: font.xs },
	itemText: { display: "flex", flexDirection: "column", gap: 1, minWidth: 0, flexGrow: 1 },
	itemLabel: {
		fontSize: font.sm,
		fontWeight: 500,
		color: color.fg,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	itemDescription: { fontSize: font.xs, color: color.faint, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	hint: { flexShrink: 0, fontSize: font.xs, color: color.faint, fontFamily: font.mono },
	empty: { paddingBlock: space.md, paddingInline: space.lg, fontSize: font.sm, color: color.faint },
	toolbar: { display: "flex", alignItems: "center", gap: space.xxs, padding: space.xs, borderRadius: radius.lg },
	tool: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xs,
		minWidth: 28,
		height: 28,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover": color.hover },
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
	toolAgent: { color: color.agent, fontWeight: 500 },
	b: { fontWeight: 700 },
	i: { fontStyle: "italic" },
	u: { textDecorationLine: "underline" },
	s: { textDecorationLine: "line-through" },
	mono: { fontFamily: font.mono, fontSize: font.sm },
	sep: { width: 1, alignSelf: "stretch", marginBlock: space.xs, marginInline: space.xxs, backgroundColor: color.line },
	turn: {
		height: 28,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: 500,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	linkForm: { display: "flex", alignItems: "center", gap: space.xs, padding: space.xxs },
	linkInput: {
		boxSizing: "border-box",
		width: 240,
		height: 28,
		paddingInline: space.sm,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus": color.fg },
		borderRadius: radius.md,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		outline: { default: "none", ":focus": "2px solid transparent" },
		boxShadow: { default: "none", ":focus": `0 0 0 3px color-mix(in srgb, ${color.fg} 8%, transparent)` },
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		"::placeholder": { color: color.faint },
	},
	aside: { padding: 0, borderWidth: 0, backgroundColor: "transparent", boxShadow: "none", overflow: "visible" },
	hidden: { display: "none" },
})

const TurnSelect = Html.ref("Editor.turn", "select")
const LinkInput = Html.ref("Editor.link", "input")
const silent = () => Component.noop

const turnable = blockItems.filter((i) => i.type !== "divider")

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
			return EditorMessage.PressedMenuKey({ key: report.key })
		case "PressedShortcut":
			return EditorMessage.PressedShortcut({ shortcut: report.shortcut })
		case "OpenedLink":
			return EditorMessage.ClickedLink({ href: report.href })
		case "OpenedMention":
			return EditorMessage.ClickedMention({ mention: report.mention })
	}
}

const partId = (props: EditorProps, part: string) => `editor-${props.id.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}-${part}`

const showToolbar = (model: EditorModel, props: EditorProps) =>
	model.live &&
	editable(props) &&
	(model.focused || model.toolbar === "link") &&
	model.trigger === null &&
	props.aside !== true &&
	model.toolbar !== "hidden" &&
	(model.toolbar === "link" || (model.selection !== null && !isCollapsed(model.selection)))

export const Editor = Html.component({
	name: "Editor",
	props: EditorProps,
	model: EditorModel,
	message: EditorMessage,
	events: EditorEvents,
	slots: ["aside"],
}).make({
	init: () => ({
		live: false,
		focused: false,
		selection: null,
		trigger: null,
		active: 0,
		toolbar: "auto" as const,
		linkDraft: "",
		linkRange: null,
		select: null,
		nonce: 0,
	}),
	subscriptions: ($) => [EditorAgent($)],
	update: ($, message) => {
		const p = $.props
		const changed = (blocks: ReadonlyArray<Block>) => EditorEvents.Changed({ id: p.id, blocks })
		const putBack = (range: Range) => ({ range, nonce: $.model.nonce + 1 })
		const pick = (index: number) => {
			const trigger = $.model.trigger
			const item = menuItems(p, trigger)[index]
			if (trigger === null || item === undefined || !editable(p)) return $.evolve({ trigger: null })
			if (item._tag === "Mention") {
				const { detail: _, ...ref } = item.option
				const edit = insertMention(p.blocks, triggerRange(trigger), ref)
				return $.evolve({ trigger: null, select: putBack({ anchor: edit.caret, focus: edit.caret }), nonce: (n) => n + 1 }).emit(
					changed(edit.blocks),
				)
			}
			if (item._tag === "Command") {
				const cleared = deleteRange(p.blocks, triggerRange(trigger))
				return $.evolve({ trigger: null, select: putBack({ anchor: cleared.caret, focus: cleared.caret }), nonce: (n) => n + 1 })
					.emit(changed(cleared.blocks))
					.emit(EditorEvents.ChoseCommand({ id: p.id, command: item.command.id, block: trigger.block }))
			}
			const edit = applyBlockType(p.blocks, trigger, item.item.type)
			return $.evolve({ trigger: null, select: putBack({ anchor: edit.caret, focus: edit.caret }), nonce: (n) => n + 1 }).emit(
				changed(edit.blocks),
			)
		}
		const formatted = (blocks: ReadonlyArray<Block>, range: Range) =>
			$.evolve({ toolbar: "auto", select: putBack(range), nonce: (n) => n + 1 }).emit(changed(blocks))
		switch (message._tag) {
			case "WentLive":
				return $.evolve({ live: true })
			case "EditedBlocks": {
				const { change } = message
				if (change !== undefined && p.sync !== undefined && change.revision < p.sync.revision) return $.model
				return $.evolve({ selection: message.selection }).emit(
					change === undefined
						? changed(message.blocks)
						: EditorEvents.Changed({ id: p.id, blocks: message.blocks, change }),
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
					next !== null && next.kind === "mention" && next.query !== $.model.trigger?.query
						? [EditorEvents.QueriedMention({ id: p.id, query: next.query })]
						: []
				const evolved = $.evolve({ trigger: next, active: 0 })
				return query.length > 0 ? evolved.emit(query[0]!) : evolved
			}
			case "PressedMenuKey": {
				const count = menuItems(p, $.model.trigger).length
				if (message.key === "Escape") return $.evolve({ trigger: null })
				if (message.key === "ArrowDown") return $.evolve({ active: count === 0 ? 0 : ($.model.active + 1) % count })
				if (message.key === "ArrowUp") return $.evolve({ active: count === 0 ? 0 : ($.model.active - 1 + count) % count })
				return count === 0 ? $.evolve({ trigger: null }) : pick($.model.active)
			}
			case "HoveredItem":
				return $.evolve({ active: message.index })
			case "PickedItem":
				return pick(message.index)
			case "PressedShortcut":
				if (message.shortcut === "escape") return $.evolve({ toolbar: "hidden", trigger: null })
				if (message.shortcut === "link") {
					const range = $.model.selection
					if (range === null || isCollapsed(range) || !editable(p)) return $.model
					return $.evolve({ toolbar: "link", linkDraft: rangeHref(p.blocks, range) ?? "", linkRange: range }).run(
						HtmlCommand.focus(LinkInput, silent),
					)
				}
				return showToolbar($.model, p) ? $.run(HtmlCommand.focus(TurnSelect, silent)) : $.model
			case "ClickedLink":
				return $.emit(EditorEvents.OpenedLink({ id: p.id, href: message.href }))
			case "ClickedMention":
				return $.emit(EditorEvents.OpenedMention({ id: p.id, mention: message.mention }))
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
			case "ClickedLinkButton": {
				const range = $.model.selection
				if (range === null || isCollapsed(range)) return $.model
				return $.evolve({ toolbar: "link", linkDraft: rangeHref(p.blocks, range) ?? "", linkRange: range }).run(
					HtmlCommand.focus(LinkInput, silent),
				)
			}
			case "UpdatedLinkDraft":
				return $.evolve({ linkDraft: message.value })
			case "SubmittedLink": {
				const range = $.model.linkRange
				if (range === null || !editable(p)) return $.evolve({ toolbar: "auto" })
				const href = $.model.linkDraft.trim()
				return formatted(setLink(p.blocks, range, href === "" ? undefined : href), range)
			}
			case "ClickedRemoveLink": {
				const range = $.model.linkRange ?? $.model.selection
				if (range === null || !editable(p)) return $.evolve({ toolbar: "auto" })
				return formatted(setLink(p.blocks, range, undefined), range)
			}
			case "PressedToolbarEscape": {
				const range = $.model.linkRange ?? $.model.selection
				return range === null
					? $.evolve({ toolbar: "auto" })
					: $.evolve({ toolbar: "auto", select: putBack(range), nonce: (n) => n + 1 })
			}
			case "ChoseTurnInto": {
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
				const fresh = fromMarkdown(message.markdown)
				if (fresh.length === 0) return $.model
				const index = message.after === null ? p.blocks.length - 1 : p.blocks.findIndex((b) => b.id === message.after)
				if (message.after !== null && index < 0) return $.model
				const onlyEmpty = p.blocks.length === 1 && isTextBlock(p.blocks[0]!) && contentLength(p.blocks[0]!.content) === 0
				const blocks = onlyEmpty ? fresh : [...p.blocks.slice(0, index + 1), ...fresh, ...p.blocks.slice(index + 1)]
				return $.emit(changed(blocks))
			}
			case "AgentReplaced": {
				const index = p.blocks.findIndex((b) => b.id === message.block)
				if (!editable(p) || index < 0) return $.model
				const fresh = fromMarkdown(message.markdown).map((b, i) => (i === 0 ? { ...b, id: message.block } : b))
				return $.emit(changed(ensureLine([...p.blocks.slice(0, index), ...fresh, ...p.blocks.slice(index + 1)])))
			}
			case "AgentDeleted":
				if (!editable(p) || !p.blocks.some((b) => b.id === message.block)) return $.model
				return $.emit(changed(ensureLine(p.blocks.filter((b) => b.id !== message.block))))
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
			toolbar: partId(p, "toolbar"),
			aside: partId(p, "aside"),
			layer: partId(p, "held"),
		}
		if (!editable(p)) {
			return h.div.attrs(sx(styles.wrap)).children(BlocksView(h, { blocks: p.blocks, label: p.label, compact: p.compact === true }))
		}
		const items = menuItems(p, model.trigger)
		const menuOpen = model.live && model.trigger !== null && (items.length > 0 || model.trigger.kind === "mention")
		const optionId = (i: number) => `${ids.menu}-${i}`
		const toolbarOpen = showToolbar(model, p)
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
				!model.live && BlocksView(h, { blocks: p.blocks, compact: p.compact === true }).key("static"),
				h.div.key("layer").attrs({ id: ids.layer, "aria-hidden": "true", ...sx(styles.layer) }),
				h.div
					.key("root")
					.attrs({
						role: "textbox",
						"aria-multiline": "true",
						"aria-label": p.label,
						"aria-autocomplete": "list",
						"aria-controls": menuOpen ? ids.menu : undefined,
						"aria-activedescendant": menuOpen && items.length > 0 ? optionId(model.active) : undefined,
						contenteditable: "true",
						spellcheck: "true",
						"data-editor": p.id,
						...sx(blockStyles.doc, p.compact === true && blockStyles.compact, styles.root, !model.live && styles.hidden),
					})
					.onMount(
						AttachEditor({
							blocks: p.blocks,
							sync: p.sync,
							placeholder: p.placeholder ?? "Type '/' for commands",
							emptyPlaceholder: p.emptyPlaceholder ?? "Write something, or press '/' for commands…",
							menuOpen,
							slash: true,
							mentions: p.mentions === true,
							select: model.select,
							held: p.held ?? null,
							menuId: ids.menu,
							toolbarId: ids.toolbar,
							asideId: ids.aside,
							layerId: ids.layer,
						}).pipe(Mount.map(reportToMessage)),
					),
				// the `/` and `@` menu: focus stays in the text, the active option is aria-activedescendant
				h.div
					.key("menu")
					.attrs({
						id: ids.menu,
						role: "listbox",
						"aria-label": model.trigger?.kind === "mention" ? "Mention" : "Blocks",
						...sx(styles.popover, styles.menu),
					})
					.popover("manual", menuOpen)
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
								.on("mouseenter", () => (active ? undefined : EditorMessage.HoveredItem({ index })))
								.children(...menuRow(h, item))
							return heading === null
								? [option]
								: [h.div.key(`g:${heading}`).attrs({ role: "presentation", ...sx(styles.group) }).children(heading), option]
						}),
						items.length === 0 &&
							model.trigger?.kind === "mention" &&
							h.div.attrs(sx(styles.empty)).children(p.mentionsLoading === true ? "Searching…" : "No results"),
					),
				// the selection toolbar
				h.div
					.key("toolbar")
					.attrs({
						id: ids.toolbar,
						role: "toolbar",
						"aria-label": "Format text",
						...sx(styles.popover),
					})
					.popover("manual", toolbarOpen)
					.on("keydown", ({ key }) => (key === "Escape" ? EditorMessage.PressedToolbarEscape() : undefined), keep)
					.children(
						model.toolbar === "link"
							? h.form
									.attrs(sx(styles.linkForm))
									.on("submit", EditorMessage.SubmittedLink())
									.children(
										h.input
											.ref(LinkInput)
											.attrs({
												type: "url",
												name: "href",
												"aria-label": "Link address",
												placeholder: "Paste or type a link…",
												autocomplete: "url",
												...sx(styles.linkInput),
											})
											.value(model.linkDraft)
											.on("input", ({ value }) => EditorMessage.UpdatedLinkDraft({ value })),
										h.button.attrs({ type: "submit", ...sx(styles.tool) }).children("Link"),
										model.linkRange !== null &&
											rangeHref(p.blocks, model.linkRange) !== undefined &&
											h.button
												.attrs({ type: "button", ...sx(styles.tool) })
												.on("click", EditorMessage.ClickedRemoveLink())
												.children("Remove"),
									)
							: h.div.attrs(sx(styles.toolbar)).children(
									...(p.actions ?? []).map((action) =>
										h.button
											.key(action.id)
											.attrs({ type: "button", ...sx(styles.tool, action.agent === true && styles.toolAgent) })
											.on("mousedown", () => EditorMessage.HeldSelection(), keep)
											.on("click", EditorMessage.ClickedAction({ action: action.id }))
											.children(action.agent === true ? `✦ ${action.label}` : action.label),
									),
									(p.actions ?? []).length > 0 && h.span.attrs({ role: "separator", ...sx(styles.sep) }),
									h.select
										.ref(TurnSelect)
										.attrs({ "aria-label": "Turn into", title: "Turn into", ...sx(styles.turn) })
										.on("change", ({ value }) => EditorMessage.ChoseTurnInto({ type: value as BlockType }))
										.children(
											...turnable.flatMap((i) =>
												(p.blockTypes ?? blockItems.map((x) => x.type)).includes(i.type)
													? [h.option.key(i.type).attrs({ value: i.type }).selected(i.type === currentType).children(i.label)]
													: [],
											),
										),
									h.span.attrs({ role: "separator", ...sx(styles.sep) }),
									h.button
										.attrs({
											type: "button",
											"aria-label": "Link",
											title: "Link (Mod+K)",
											"aria-pressed": range !== null && rangeHref(p.blocks, range) !== undefined ? "true" : "false",
											...sx(styles.tool, range !== null && rangeHref(p.blocks, range) !== undefined && styles.toolPressed),
										})
										.on("mousedown", () => EditorMessage.HeldSelection(), keep)
										.on("click", EditorMessage.ClickedLinkButton())
										.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.u) }).children("Link")),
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

const menuRow = <M>(h: Html.H<M>, item: MenuItem) => {
	switch (item._tag) {
		case "Type":
			return [
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.tile) }).children(item.item.glyph),
				h.span
					.attrs(sx(styles.itemText))
					.children(
						h.span.attrs(sx(styles.itemLabel)).children(item.item.label),
						h.span.attrs(sx(styles.itemDescription)).children(item.item.description),
					),
				item.item.hint !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(styles.hint) }).children(item.item.hint),
			]
		case "Command":
			return [
				h.span
					.attrs({ "aria-hidden": "true", ...sx(styles.tile, item.command.agent === true && styles.tileAgent) })
					.children(item.command.glyph ?? (item.command.agent === true ? "✦" : "›")),
				h.span
					.attrs(sx(styles.itemText))
					.children(
						h.span.attrs(sx(styles.itemLabel)).children(item.command.label),
						item.command.description !== undefined && h.span.attrs(sx(styles.itemDescription)).children(item.command.description),
					),
			]
		case "Mention":
			return [
				h.span
					.attrs({ "aria-hidden": "true", ...sx(styles.tile, styles.avatar) })
					.children(item.option.kind === "person" || item.option.kind === "agent" ? item.option.label.slice(0, 1).toUpperCase() : "↗"),
				h.span
					.attrs(sx(styles.itemText))
					.children(
						h.span.attrs(sx(styles.itemLabel)).children(item.option.label),
						item.option.detail !== undefined && h.span.attrs(sx(styles.itemDescription)).children(item.option.detail),
					),
			]
	}
}
