import { Pan } from "@effect/ui-native/kit/Pan"
import { Image } from "@effect/ui-native/kit/Image"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Dismiss } from "@effect/ui-native/kit/Keyboard"
import { KeyboardAvoidingView } from "@effect/ui-native/kit/KeyboardAvoidingView"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Renderer, UiSchema } from "effect/ui"
import { Effect, Option, Random, Schema } from "effect"
import {
	Block,
	deleteBlocks,
	duplicateBlocks,
	backspaceAtStart,
	indentBlocks,
	indentOf,
	insertMention,
	isListLike,
	isTextBlock,
	mentionRef,
	moveBlocks,
	moveBlocksTo,
	numbering,
	type Point,
	plainText,
	revision,
	setType,
	slice,
	updateBlock,
	mentionText,
	withChildren,
	BlockColor,
	columnRuns,
	deleteRange,
	dropDepths,
	insertColumns,
	blocksIn,
	colorBlocks,
	contentLength,
	textIn,
	toMarkdown,
	addTableColumn,
	removeTableRow,
	removeTableColumn,
	addTableRow,
	setCell,
	pasteCells,
	tsvRows,
	tableRows,
	type Inline,
	cardBefore,
	safeHref,
	fileEmbed,
	insertEmbed,
	insertImage,
	lineAfter,
} from "../Blocks.ts"
import { PickedFile, PickFailure, PickFiles } from "../FilePicker.core.ts"
import { filePickerLabels } from "../locale/en/filePicker.ts"
import { formatBytes } from "../domain/Upload.ts"
import { applyFormat, type ComposerFormat } from "../Composer.core.ts"
import {
	applyBlockType,
	dropBefore,
	EditorEvents,
	EditorProps,
	fieldMenuItems,
	fieldText,
	pastedPart,
	cellContent,
	fieldTrigger,
	insertBlockAfter,
	localBlockItems,
	type MenuItem,
	mentionRefsOf,
	mentionChoicesOf,
	menuItems,
	mintIds,
	recentKey,
	splitField,
	Trigger,
	triggerRange,
	typeInField,
	linkInField,
	linkPages,
	blockColorLabels,
	blockItems,
	pressButton,
} from "../Editor.core.ts"
import { searchMatches } from "../Menu.core.ts"
import { compactLayout, layoutSource, type LayoutValue } from "../layout/key.ts"
import { localeSource } from "../locale/key.ts"
import { labels } from "../locale/labels.ts"
import { editorLabels } from "../locale/en/editor.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { alpha, themed, themeOf, themeSource, pressFeedback, holdDelay } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"
import { fieldTargets, targetKey } from "../domain/Automation.ts"
import { type ButtonStep, stepFields } from "../domain/BlockButton.ts"

export { EditorEvents, EditorProps } from "../Editor.core.ts"

const { t } = labels(editorLabels)
const picker = labels(filePickerLabels)

// The block editor on a phone: the same blocks, events and `/` menu as the browser's Editor
// (../Editor.core.ts), drawn the platform's way. Each text block is its own field, its kind shown
// beside it; marks read as Markdown in the field (`**bold**`) and mentions as `@Name`. Return
// starts the next block and Backspace at the start joins it to the one above. While a field has
// focus, a toolbar above the keyboard marks the selection, adds a block, turns this one into
// another kind, indents a list item and closes the keyboard. "/" opens the block menu as a sheet;
// "@" offers people and pages in the toolbar. A long press picks a block up; carried a step across,
// it nests under the block above. On a tablet, columns sit side by side (the layout provider's size).
// A hardware keyboard's Tab nests the block and Escape opens its actions, which search like the web's.
//
//   Editor(h, { key: "body", props: { id: "page-1", label: "Page", blocks: model.blocks },
//     onEmit: { RequestedChange: ({ blocks }) => Msg.EditedBody({ blocks }) } })

const Selection = /* @__PURE__ */ Schema.Struct({ start: Schema.Number, end: Schema.Number })

const Draft = /* @__PURE__ */ Schema.Struct({ block: Schema.String, text: Schema.String, selection: Selection })

const SheetState = /* @__PURE__ */ Schema.Struct({
	/**
	 * `slash`: "/" typed in a field; `insert`: a block under this one; `turn`: this one, as another
	 * kind; `actions`: what can be done to this block, after a long press that didn't carry it;
	 * `moveTo`: the pages it can go to; `color`: the colors it can take; `button`: a button's label and steps;
	 * `link`: an address or a page for the picked words, `query` as typed
	 */
	mode: Schema.Literals(["slash", "insert", "turn", "actions", "moveTo", "color", "button", "link"]),
	block: Schema.String,
	query: Schema.String,
	/**
	 * In `button`, the list pushed over the steps: a step's database, the field it sets (`set` -1 for
	 * a new one), or that field's value. Back goes down a list.
	 */
	page: Schema.optional(Schema.Struct({ step: Schema.Number, pick: Schema.Literals(["database", "field", "value"]), set: Schema.Number, key: Schema.optional(Schema.String) })),
})
type ButtonPage = NonNullable<typeof SheetState.Type["page"]>

/** What a long press on a block offers. */
const BlockAction = /* @__PURE__ */ Schema.Literals(["turn", "color", "button", "duplicate", "moveUp", "moveDown", "moveTo", "delete"])
type BlockAction = typeof BlockAction.Type

const EditorModel = /* @__PURE__ */ Schema.Struct({
	/** the blocks as edited here, until the app sends back blocks other than those they came from */
	local: Schema.NullOr(Schema.Struct({ from: Schema.String, blocks: Schema.Array(Block) })),
	/** the field with focus, as typed: half-written marks stay as they are */
	draft: Schema.NullOr(Draft),
	/** the `/` or `@` the caret is in */
	trigger: Schema.NullOr(Trigger),
	sheet: Schema.NullOr(SheetState),
	/** the block whose field should take focus */
	target: Schema.NullOr(Schema.String),
	recent: Schema.Array(Schema.String),
	/** each row's top and height, for where a carried block lands; in a column, from the top of its run (`unit`) */
	boxes: Schema.Record(Schema.String, Schema.Struct({ y: Schema.Number, height: Schema.Number, unit: Schema.optional(Schema.String) })),
	/** the top and height of each run of columns drawn side by side, by its first block */
	units: Schema.Record(Schema.String, Schema.Struct({ y: Schema.Number, height: Schema.Number })),
	/**
	 * the block a long press picked up, and how far it has been carried; `released`: let go before
	 * it moved, so its actions open unless a carry starts right after
	 */
	drag: Schema.NullOr(Schema.Struct({ block: Schema.String, dx: Schema.Number, dy: Schema.Number, moved: Schema.Boolean, released: Schema.Boolean })),
	seed: Schema.String,
	minted: Schema.Number,
	/** the table cell written in last: Delete row and Delete column act on it */
	cell: Schema.NullOr(Schema.Struct({ block: Schema.String, row: Schema.Number, column: Schema.Number })),
	/** why the last pick of a picture or file didn't work */
	pickFailed: Schema.NullOr(Schema.Struct({ reason: PickFailure, file: Schema.optional(Schema.String) })),
})
type EditorModel = typeof EditorModel.Type

const Format = /* @__PURE__ */ Schema.Literals(["bold", "italic", "strike", "code"])

const EditorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	FocusedBlock: { block: Schema.String },
	BlurredBlock: { block: Schema.String },
	TypedText: { block: Schema.String, text: Schema.String },
	MovedSelection: { block: Schema.String, start: Schema.Number, end: Schema.Number },
	PressedReturn: { block: Schema.String },
	PressedBackspace: { block: Schema.String },
	TickedTodo: { block: Schema.String, checked: Schema.Boolean },
	PressedFormat: { format: Format },
	/** Link in the toolbar: the picked words (or the caret) get an address or a page */
	PressedLink: {},
	/** the address typed in the link sheet, or a page found there; `label` when no words were picked */
	PickedLink: { href: Schema.String, label: Schema.String },
	PressedAdd: {},
	PressedTurnInto: {},
	PressedIndent: { delta: Schema.Literals([1, -1]) },
	PressedDone: {},
	PressedEnd: {},
	PressedBlock: { block: Schema.String },
	MeasuredBlock: { block: Schema.String, y: Schema.Number, height: Schema.Number, unit: Schema.optional(Schema.String) },
	/** a run of columns drawn side by side, by its first block */
	MeasuredUnit: { unit: Schema.String, y: Schema.Number, height: Schema.Number },
	StartedDrag: { block: Schema.String },
	Dragged: { dx: Schema.Number, dy: Schema.Number },
	/** where the carried block lands: before this block, or at the end with null; at this depth, in this column (null: none) */
	Dropped: { before: Schema.NullOr(Schema.String), depth: Schema.Number, column: Schema.NullOr(Schema.Number) },
	CancelledDrag: {},
	/** the finger left a block a long press picked up */
	ReleasedBlock: { block: Schema.String },
	/** a moment after that, with no carry: the block's actions open */
	SettledRelease: { block: Schema.String },
	PickedBlockAction: { action: BlockAction },
	/** a button's label, typed in its sheet */
	EditedButtonLabel: { label: Schema.String },
	/** a button's steps: one added, taken away, or its Markdown written */
	AddedStep: { kind: Schema.Literals(["insert", "add", "edit"]) },
	RemovedStep: { step: Schema.Number },
	EditedStepMarkdown: { step: Schema.Number, markdown: Schema.String },
	RemovedSet: { step: Schema.Number, set: Schema.Number },
	/** a list pushed over the button's steps, and what's picked from it */
	OpenedPick: { step: Schema.Number, pick: Schema.Literals(["database", "field", "value"]), set: Schema.Number, key: Schema.optional(Schema.String) },
	PickedChoice: { value: Schema.String },
	PressedBack: {},
	/** a button block was pressed: its steps run */
	PressedButton: { block: Schema.String },
	/** a table's cell was written in */
	EditedCell: { block: Schema.String, row: Schema.Number, column: Schema.Number, text: Schema.String },
	/** + under a table: a row, or a column */
	PressedAddRow: { block: Schema.String },
	PressedAddColumn: { block: Schema.String },
	FocusedCell: { block: Schema.String, row: Schema.Number, column: Schema.Number },
	/** Backspace in a cell: a row with nothing written goes */
	PressedCellBackspace: { block: Schema.String, row: Schema.Number },
	PressedDeleteRow: { block: Schema.String },
	PressedDeleteColumn: { block: Schema.String },
	/** a kind the actions' search found ("Turn into Heading 1"): the block becomes it */
	PickedTurnType: { type: Schema.String },
	/** Tab or Escape from a hardware keyboard, in a field */
	PressedKey: { block: Schema.String, key: Schema.Literals(["Tab", "Escape"]) },
	/** a color from "Color", or "default" for none */
	PickedColor: { color: Schema.String },
	/** one of the app's actions (Comment), on the whole block */
	PickedAppAction: { action: Schema.String },
	/** a page from "Move to": the block goes there */
	PickedMoveTarget: { to: Schema.String },
	PressedMove: { block: Schema.String, delta: Schema.Literals([1, -1]) },
	PickedItem: { key: Schema.String },
	PickedMention: { kind: Schema.String, id: Schema.String },
	TypedQuery: { query: Schema.String },
	PressedDelete: {},
	ClosedSheet: {},
	Seeded: { seed: Schema.String },
	/** pictures or files chosen in the app's picker, to go in after block `at` */
	PickedFiles: { at: Schema.String, files: Schema.Array(PickedFile) },
	FailedPick: { reason: PickFailure, file: Schema.optional(Schema.String) },
	DismissedPickFailed: {},
	/** on a file's card: stop sending it (it leaves the page), send it again, or open it once stored */
	PressedCancelUpload: { block: Schema.String },
	PressedRetryUpload: { block: Schema.String },
	PressedOpenFile: { href: Schema.String },
})
type EditorMessage = typeof EditorMessage.Type

const Target = Native.ref("EditorTarget")

/** Puts focus in the target block's field once it's drawn, which shows the keyboard. */
const FocusTarget = Command.make("Editor.focusTarget", { args: {} }, () =>
	Effect.gen(function*() {
		const node = yield* Renderer.Refs.use((refs) => refs.lookup(Target))
		const host = yield* Effect.serviceOption(Native.Host)
		if (Option.isSome(node) && Option.isSome(host)) host.value.focus(node.value)
		return Component.noop
	}))

/** Picks this editor's random prefix for the blocks it makes, so they don't meet ids made before. */
const SeedIds = Command.make("Editor.seedIds", { args: {} }, () =>
	Random.nextIntBetween(0, 36 ** 6).pipe(Effect.map((n) => EditorMessage.Seeded({ seed: n.toString(36) }))))

// The app's picker when it provides one (`filePickerLayer`, see ../FilePicker.core.ts); without one,
// the pick says picking isn't available.
const PickBlockFiles = /* @__PURE__ */ Command.make("Editor.pickFiles", { args: { at: Schema.String, from: Schema.Literals(["files", "photos"]) }, mode: "switch" }, ({ at, from }) =>
	Effect.serviceOption(PickFiles).pipe(
		Effect.flatMap(Option.match({
			onNone: () => Effect.succeed(EditorMessage.FailedPick({ reason: "unavailable" })),
			onSome: (pick) => pick({ from, multiple: true }).pipe(Effect.match({
				onSuccess: (files) => EditorMessage.PickedFiles({ at, files }),
				onFailure: ({ reason, file }) => EditorMessage.FailedPick(file === undefined ? { reason } : { reason, file }),
			})),
		})),
	))

/** A press's release is told apart from the start of a carry, which also ends the press. */
const SettleRelease = Command.make("Editor.settleRelease", { args: { block: Schema.String } }, ({ block }) =>
	Effect.sleep("80 millis").pipe(Effect.as(EditorMessage.SettledRelease({ block }))))

/** The kinds a text block can turn into, as the web's Turn into lists them. */
const turnable = blockItems.filter((i) => i.type !== "divider" && i.type !== "image" && i.type !== "toc" && i.type !== "table" && i.columns === undefined && i.toggle === undefined)

const FORMATS: ReadonlyArray<readonly [typeof Format.Type, string, "editor.bold" | "editor.italic" | "editor.strikethrough" | "editor.code"]> = [
	["bold", "B", "editor.bold"],
	["italic", "I", "editor.italic"],
	["strike", "S", "editor.strikethrough"],
	["code", "</>", "editor.code"],
]

/** What the field shows for each kind before its text. */
const placeholderKey = (block: Block) =>
	block.type === "heading1" ? "editor.block.heading1" : block.type === "heading2" ? "editor.block.heading2" : block.type === "heading3" ? "editor.block.heading3" : block.type === "todo" ? "editor.block.todo" : block.type === "quote" ? "editor.block.quote" : block.type === "code" ? "editor.block.code" : null

/** The blocks this editor shows: its own edits, until the app sends other blocks. */
const blocksOf = (props: EditorProps, model: EditorModel): ReadonlyArray<Block> =>
	model.local !== null && model.local.from === revision(props.blocks) ? model.local.blocks : props.blocks

const styles = themed((t) => ({
	root: { flex: 1 },
	scroll: { flex: 1 },
	content: { paddingVertical: t.space.md, paddingHorizontal: t.space.xl },
	// compact (a comment, a description): the frame around it gives the room
	contentCompact: { paddingVertical: 0, paddingHorizontal: 0 },
	// the space between blocks is in each row, where the list measures it
	slot: { paddingBottom: t.space.xxs },
	shown: { paddingVertical: t.space.sm },
	link: { color: t.color.accent, fontWeight: t.weight.medium },
	inlineCode: { fontFamily: t.monospace, fontSize: t.font.sm, backgroundColor: t.color.raised },
	underline: { textDecorationLine: "underline" },
	row: { flexDirection: "row", alignItems: "flex-start", gap: t.space.sm, minHeight: t.density.control },
	marker: { ...t.type.body, fontSize: t.font.lg, color: t.color.muted, minWidth: 20, textAlign: "right", paddingTop: t.space.sm },
	check: { width: 20, height: 20, marginTop: t.space.sm + 2, borderRadius: t.corner.control / 2, borderWidth: t.stroke.control, borderColor: t.color.lineStrong, alignItems: "center", justifyContent: "center" },
	checkOn: { backgroundColor: t.color.accent, borderColor: t.color.accent },
	field: { ...t.type.body, fontSize: t.font.lg, lineHeight: undefined, flexGrow: 1, flexShrink: 1, minWidth: 0, color: t.color.fg, paddingVertical: t.space.sm, textAlignVertical: "top" },
	done: { color: t.color.muted, textDecorationLine: "line-through" },
	h1: { ...t.type.section, fontSize: t.font.xl + 4, lineHeight: undefined, color: t.color.fg },
	h2: { ...t.type.section, fontSize: t.font.xl, lineHeight: undefined, color: t.color.fg },
	h3: { ...t.type.cardTitle, fontSize: t.font.lg, lineHeight: undefined, color: t.color.fg },
	quote: { borderStartWidth: 3, borderColor: t.color.lineStrong, paddingStart: t.space.md },
	// a synced block's line down its side
	synced: { borderStartWidth: 2, borderColor: t.color.warning, paddingStart: t.space.sm },
	callout: { paddingHorizontal: t.space.md, borderRadius: t.corner.card, backgroundColor: t.color.raised },
	code: { fontFamily: t.monospace, fontSize: t.font.sm, paddingHorizontal: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	divider: { flex: 1, height: t.stroke.hairline, backgroundColor: t.color.line, marginVertical: t.space.lg },
	other: { ...t.type.meta, flex: 1, color: t.color.muted, paddingVertical: t.space.sm },
	end: { minHeight: t.density.row * 2 },
	endCompact: { minHeight: t.space.sm },
	toolbar: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.xxs,
		paddingHorizontal: t.space.sm,
		paddingVertical: t.space.xs,
		borderTopWidth: t.stroke.hairline,
		borderColor: t.color.line,
		backgroundColor: t.color.panel,
	},
	tools: { flex: 1 },
	grow: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
	toolRow: { flexDirection: "row", alignItems: "center", gap: t.space.xxs },
	glyph: { ...t.type.control, fontSize: t.font.base, color: t.color.fg },
	glyphBold: { fontWeight: t.weight.bold },
	glyphItalic: { fontStyle: "italic" },
	glyphStrike: { textDecorationLine: "line-through" },
	chips: { flex: 1, flexDirection: "row", gap: t.space.xs },
	chip: { minHeight: t.density.control, paddingHorizontal: t.space.md, borderRadius: t.corner.pill, justifyContent: "center", backgroundColor: t.color.raised },
	chipText: { ...t.type.control, color: t.color.fg },
	pressed: { backgroundColor: t.color.hover },
	search: { ...t.type.body, fontSize: t.font.lg, lineHeight: undefined, minHeight: t.density.control, paddingHorizontal: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.raised, color: t.color.fg },
	group: { ...t.type.meta, color: t.color.faint, paddingTop: t.space.md, paddingBottom: t.space.xxs },
	item: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row + t.space.sm, borderRadius: t.corner.control },
	tile: { width: 36, height: 36, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.app, alignItems: "center", justifyContent: "center" },
	tileText: { ...t.type.control, color: t.color.fg },
	swatch: { width: 14, height: 14, borderRadius: t.corner.pill },
	itemText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	itemLabel: { ...t.type.body, color: t.color.fg },
	itemDescription: { ...t.type.meta, color: t.color.muted },
	empty: { ...t.type.meta, color: t.color.muted, paddingVertical: t.space.lg, textAlign: "center" },
	steps: { gap: t.space.md },
	step: { gap: t.space.xs, padding: t.space.md, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	stepHead: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	setRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	remove: { minWidth: t.density.control, minHeight: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	markdown: { ...t.type.body, minHeight: 72, padding: t.space.sm, borderRadius: t.corner.control, backgroundColor: t.color.raised, color: t.color.fg, textAlignVertical: "top" },
	addRow: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	addText: { ...t.type.control, color: t.color.accent },
	back: { flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: t.density.control, alignSelf: "flex-start", paddingEnd: t.space.md, borderRadius: t.corner.control },
	backText: { ...t.type.control, color: t.color.fg },
	danger: { ...t.type.body, color: t.color.danger },
	lifted: { ...t.shadow.raised, zIndex: 10, borderRadius: t.corner.control, backgroundColor: t.color.panel, opacity: 0.96, marginHorizontal: -t.space.sm, paddingHorizontal: t.space.sm },
	carrying: { zIndex: 10 },
	buttonFace: { alignSelf: "flex-start", justifyContent: "center", minHeight: t.density.control, paddingHorizontal: t.space.md, marginVertical: t.space.xs, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	buttonText: { ...t.type.control, color: t.color.fg },
	table: { borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.control, overflow: "hidden" },
	tableRow: { flexDirection: "row", borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	cellBox: { width: 132, borderEndWidth: t.stroke.hairline, borderColor: t.color.line },
	cell: { ...t.type.body, lineHeight: undefined, minHeight: t.density.control, paddingHorizontal: t.space.sm, paddingVertical: t.space.xs, color: t.color.fg, textAlignVertical: "top" },
	headCell: { fontWeight: t.weight.semibold, backgroundColor: t.color.raised },
	tableAdds: { flexDirection: "row", gap: t.space.xs, marginTop: t.space.xxs },
	tableAdd: { flexDirection: "row", alignItems: "center", gap: t.space.xxs, minHeight: t.density.control, paddingHorizontal: t.space.sm, borderRadius: t.corner.control },
	tableAddText: { ...t.type.meta, color: t.color.muted },
	columns: { flexDirection: "row", alignItems: "flex-start", gap: t.space.xl },
	column: { flex: 1, minWidth: 0 },
	// a picture, and a file's card with its upload
	picture: { width: "100%", aspectRatio: 4 / 3, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	pictureUploading: { opacity: 0.55 },
	media: { flex: 1, gap: t.space.xs, paddingVertical: t.space.xs },
	fileCard: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md, paddingVertical: t.space.sm, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	fileKind: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.sm, borderRadius: t.corner.pill, backgroundColor: t.color.selected, overflow: "hidden" },
	fileTitle: { ...t.type.body, flex: 1, minWidth: 0, color: t.color.fg, fontWeight: t.weight.medium },
	fileDetail: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	upload: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.control, paddingStart: t.space.md },
	uploadTrack: { flex: 1, height: 4, borderRadius: t.corner.pill, overflow: "hidden", backgroundColor: t.color.selected },
	uploadFill: { height: 4, borderRadius: t.corner.pill, backgroundColor: t.color.accent },
	uploadStatus: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	uploadFailed: { flex: 1, color: t.color.danger },
	pickFailed: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingVertical: t.space.sm },
	pickFailedText: { ...t.type.meta, flex: 1, color: t.color.danger },
	// over the rows, so showing it moves nothing
	drop: { position: "absolute", top: -2, start: 0, end: 0, height: 3, borderRadius: t.corner.pill, backgroundColor: alpha(t.color.accent, 0.6), zIndex: 5 },
} as const))

// A row's screen-reader actions, the same array from one render to the next: a new one would be
// sent to every row on every keystroke.
const moveActions = new Map<string, ReadonlyArray<{ readonly name: string; readonly label: string }>>()
const movesFor = (up: string, down: string) => {
	const key = `${up}\n${down}`
	const known = moveActions.get(key)
	if (known !== undefined) return known
	const made = [{ name: "moveUp", label: up }, { name: "moveDown", label: down }]
	moveActions.set(key, made)
	return made
}

export const Editor = Native.component({
	name: "Editor",
	props: EditorProps,
	model: EditorModel,
	message: EditorMessage,
	events: EditorEvents,
	reads: { locale: localeSource, theme: themeSource, layout: layoutSource },
}).make({
	init: ($) => $.set({ local: null, draft: null, trigger: null, sheet: null, target: null, recent: $.props.recent ?? [], boxes: {}, units: {}, drag: null, seed: "", minted: 0, cell: null, pickFailed: null }).run(SeedIds.make({})),
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const blocks = blocksOf(props, model)
		const refs = mentionRefsOf(props, blocks)
		const ids = mintIds(model, props.id)
		// a typed Markdown prefix makes only a block type this editor holds
		const allowed = props.blockTypes === undefined ? undefined : new Set(props.blockTypes)
		const find = (id: string) => blocks.find((b) => b.id === id)
		/** The button whose sheet is open. */
		const sheetButton = () => (model.sheet?.mode === "button" ? blocks.find((b) => b.id === model.sheet!.block && b.type === "button") : undefined)
		/** The open button's steps, changed; the sheet stays open, as `sheet` (its list popped by a pick). */
		const putSteps = (f: (steps: ReadonlyArray<ButtonStep>) => ReadonlyArray<ButtonStep>, sheet = model.sheet) => {
			const button = sheetButton()
			if (button === undefined || props.readOnly === true) return $.model
			return change(blocks.map((b) => (b.id === button.id ? { ...b, button: { steps: f(button.button?.steps ?? []) } } : b)), null, { sheet })
		}
		const pageOf = (page: { readonly step: number; readonly pick: ButtonPage["pick"]; readonly set: number; readonly key?: string | undefined }): ButtonPage =>
			page.key === undefined ? { step: page.step, pick: page.pick, set: page.set } : { step: page.step, pick: page.pick, set: page.set, key: page.key }
		const focusedId = model.draft?.block ?? null

		/** Keeps `next` and reports it; `focus` is the block (or the place in one) whose field has focus after. */
		const change = (next: ReadonlyArray<Block>, focus: string | Point | null, extra: Partial<EditorModel> = {}) => {
			const id = typeof focus === "string" ? focus : (focus?.block ?? null)
			const block = id === null ? undefined : next.find((b) => b.id === id)
			const text = block === undefined ? "" : fieldText(block)
			// where the caret is now: the place given, the same place in an unchanged field, or the end
			const at = block === undefined ? 0
				: typeof focus === "object" && focus !== null ? fieldText({ ...block, content: slice(block.content, 0, focus.offset) }).length
				: model.draft?.block === id && model.draft.text === text ? model.draft.selection.end
				: text.length
			const draft = block === undefined || !isTextBlock(block) ? null : { block: block.id, text, selection: { start: at, end: at } }
			// a table takes focus in its first cell
			const table = block?.type === "table" ? block.id : null
			const step = $.evolve({ local: { from: revision(props.blocks), blocks: next }, draft, trigger: null, minted: ids.minted, target: draft?.block ?? table, ...extra })
				.emit(EditorEvents.RequestedChange({ id: props.id, blocks: next }))
			return draft === null && table === null ? step : step.run(FocusTarget.make({}))
		}

		const pick = (item: MenuItem) => {
			const sheet = model.sheet
			if (sheet === null) return $.model
			const recent = [recentKey(item), ...model.recent.filter((k) => k !== recentKey(item))].slice(0, 6)
			// "/" typed in a field: the menu's pick replaces it
			const trigger: Trigger = sheet.mode === "slash" && model.trigger !== null ? model.trigger : { kind: "slash", block: sheet.block, from: 0, query: "" }
			if (item._tag === "Command") {
				const cleared = sheet.mode === "slash" ? applyBlockType(blocks, trigger, find(sheet.block)?.type ?? "paragraph", ids.make).blocks : blocks
				return change(cleared, sheet.block, { sheet: null, recent }).emit(EditorEvents.RequestedPickCommand({ id: props.id, command: item.command.id, block: sheet.block }))
			}
			if (item._tag !== "Type") return $.model
			const type = item.item.type
			const toggle = item.item.toggle === true
			// a picture or a file comes from the app's picker; the "/" goes, and they go in below
			if (props.files === true && sheet.mode !== "turn" && (type === "image" || type === "embed")) {
				const cleared = sheet.mode === "slash" ? deleteRange(blocks, triggerRange(trigger)).blocks : blocks
				const closed = cleared === blocks ? $.evolve({ sheet: null, trigger: null, recent, pickFailed: null }) : change(cleared, null, { sheet: null, recent, pickFailed: null })
				return closed.run(PickBlockFiles.make({ at: sheet.block, from: type === "image" ? "photos" : "files" }))
			}
			if (sheet.mode === "turn") return change(setType(blocks, sheet.block, type, toggle ? { toggle } : {}), sheet.block, { sheet: null, recent })
			// columns are a layout: empty lines side by side, where the "/" was or under this block
			const columns = item.item.columns
			if (columns !== undefined) {
				const cleared = sheet.mode === "slash" ? deleteRange(blocks, triggerRange(trigger)).blocks : blocks
				const edit = insertColumns(cleared, sheet.block, columns, ids.make)
				return change(edit.blocks, edit.caret, { sheet: null, recent })
			}
			const placed = sheet.mode === "slash" ? applyBlockType(blocks, trigger, type, ids.make, toggle) : insertBlockAfter(blocks, sheet.block, type, ids.make)
			const edit = toggle && sheet.mode !== "slash" ? { ...placed, blocks: updateBlock(placed.blocks, placed.caret.block, { toggle: true }) } : placed
			// a new button opens its steps, so it does something from the start
			const button = type === "button" ? edit.blocks.find((b) => b.type === "button" && !blocks.some((x) => x.id === b.id && x.type === "button")) : undefined
			return change(edit.blocks, edit.caret, { sheet: button === undefined || props.readOnly === true ? null : { mode: "button", block: button.id, query: "" }, recent })
		}

		return EditorMessage.match(message, {
			FocusedBlock: ({ block }) => {
				if (model.draft?.block === block) return $.model
				const found = find(block)
				if (found === undefined) return $.model
				const text = fieldText(found)
				return $.evolve({ draft: { block, text, selection: { start: text.length, end: text.length } }, trigger: null, target: null })
			},
			BlurredBlock: ({ block }) => (model.draft?.block !== block || model.sheet !== null ? $.model : $.evolve({ draft: null, trigger: null, target: null }).emit(EditorEvents.Blurred({ id: props.id }))),
			PressedBlock: ({ block }) => {
				const found = find(block)
				if (found === undefined || props.readOnly === true) return $.model
				const text = fieldText(found)
				return $.evolve({ draft: { block, text, selection: { start: text.length, end: text.length } }, trigger: null, target: block }).run(FocusTarget.make({}))
			},
			TypedText: ({ block, text: raw }) => {
				const found = find(block)
				if (found === undefined) return $.model
				// a hardware Tab nests the block (PressedKey); the tab it typed into the field goes
				const text = found.type === "code" ? raw : raw.replaceAll("\t", "")
				if (text !== raw && model.draft?.block === block && model.draft.text === text) return $.model
				// the text after the caret stays put as someone types
				const before = model.draft?.block === block ? model.draft : null
				// picking a mention put a space after it, so a space typed out of habit isn't doubled
				if (before !== null && before.selection.start === before.selection.end) {
					const head = before.text.slice(0, before.selection.end)
					if (text === `${head} ${before.text.slice(before.selection.end)}` && found.content.some((i) => i.mention !== undefined && head.endsWith(`@${i.mention.label} `))) return $.model
				}
				const tail = before === null ? 0 : Math.max(0, before.text.length - before.selection.end)
				const caret = Math.max(0, text.length - tail)
				const typed = typeInField(blocks, block, text, caret, refs, ids.make, allowed)
				if (typed.caret !== null) return change(typed.blocks, typed.caret)
				const trigger = fieldTrigger(found, text, caret, refs, props.mentions === true)
				const local = { from: revision(props.blocks), blocks: typed.blocks }
				const step = $.evolve({ local, draft: { block, text, selection: { start: caret, end: caret } }, trigger, minted: ids.minted })
					.emit(EditorEvents.RequestedChange({ id: props.id, blocks: typed.blocks }))
				// "/" just typed opens the block menu; "@" asks the app for matches as the query grows
				if (trigger?.kind === "slash" && trigger.query === "" && model.trigger?.kind !== "slash") {
					return step.evolve({ sheet: { mode: "slash", block, query: "" } })
				}
				if (trigger?.kind === "mention" && trigger.query !== model.trigger?.query) {
					return step.emit(EditorEvents.RequestedQueryMention({ id: props.id, query: trigger.query }))
				}
				return step
			},
			MovedSelection: ({ block, start, end }) =>
				model.draft?.block !== block ? $.model : $.evolve({ draft: { ...model.draft, selection: { start, end } } }),
			PressedReturn: ({ block }) => {
				const text = model.draft?.block === block ? model.draft.text : fieldText(find(block) ?? { id: block, type: "paragraph", content: [] })
				const caret = model.draft?.block === block ? model.draft.selection.end : text.length
				const edit = splitField(blocks, block, text, caret, refs, ids.make)
				return change(edit.blocks, edit.caret)
			},
			PressedBackspace: ({ block }) => {
				// only at the very start: elsewhere the field deletes a character
				if (model.draft?.block !== block || model.draft.selection.start !== 0 || model.draft.selection.end !== 0) return $.model
				const index = blocks.findIndex((b) => b.id === block)
				const current = blocks[index]
				if (current === undefined || (index === 0 && current.type === "paragraph" && indentOf(current) === 0)) return $.model
				// a database, an embed or a button above isn't taken away at once: its actions open, Delete
				// among them; an empty line before it goes
				const card = current.type === "paragraph" && indentOf(current) === 0 ? cardBefore(blocks, block) : undefined
				if (card !== undefined) {
					const sheet = { mode: "actions" as const, block: card.id, query: "" }
					return contentLength(current.content) === 0 ? change(blocks.filter((b) => b.id !== block), null, { sheet }) : $.evolve({ sheet })
				}
				const edit = backspaceAtStart(blocks, block)
				return change(edit.blocks, edit.caret)
			},
			TickedTodo: ({ block, checked }) => change(updateBlock(blocks, block, { checked }), focusedId),
			PressedFormat: ({ format }) => {
				const draft = model.draft
				if (draft === null) return $.model
				const out = applyFormat(draft.text, draft.selection.start, draft.selection.end, format as ComposerFormat)
				const typed = typeInField(blocks, draft.block, out.text, out.end, refs, ids.make, allowed)
				return $.evolve({ local: { from: revision(props.blocks), blocks: typed.blocks }, draft: { block: draft.block, text: out.text, selection: { start: out.start, end: out.end } }, minted: ids.minted })
					.emit(EditorEvents.RequestedChange({ id: props.id, blocks: typed.blocks }))
			},
			PressedLink: () => (model.draft === null ? $.model : $.evolve({ sheet: { mode: "link", block: model.draft.block, query: "" }, trigger: null })),
			PickedLink: ({ href, label }) => {
				const draft = model.draft
				const safe = safeHref(href)
				if (draft === null || safe === undefined) return $.model
				const out = linkInField(draft.text, draft.selection.start, draft.selection.end, safe, label)
				const typed = typeInField(blocks, draft.block, out.text, out.end, refs, ids.make, allowed)
				return $.evolve({ local: { from: revision(props.blocks), blocks: typed.blocks }, draft: { block: draft.block, text: out.text, selection: { start: out.start, end: out.end } }, sheet: null, target: draft.block, minted: ids.minted })
					.run(FocusTarget.make({}))
					.emit(EditorEvents.RequestedChange({ id: props.id, blocks: typed.blocks }))
			},
			PressedAdd: () => $.evolve({ sheet: { mode: "insert", block: focusedId ?? blocks.at(-1)?.id ?? "", query: "" } }),
			PressedTurnInto: () => (focusedId === null ? $.model : $.evolve({ sheet: { mode: "turn", block: focusedId, query: "" } })),
			PressedIndent: ({ delta }) => (focusedId === null ? $.model : change(indentBlocks(blocks, [focusedId], delta), focusedId)),
			PressedDone: () => $.evolve({ draft: null, trigger: null, target: null }).run(Dismiss.make({}).pipe(Command.asNoop)).emit(EditorEvents.Blurred({ id: props.id })),
			PressedEnd: () => {
				// a tap under the last block: into it when it's an empty line, else a new line
				const last = blocks.at(-1)
				if (last !== undefined && last.type === "paragraph" && plainText(last.content) === "") return $.evolve({ target: last.id }).run(FocusTarget.make({}))
				const edit = insertBlockAfter(blocks, last?.id ?? null, "paragraph", ids.make)
				return change(edit.blocks, edit.caret)
			},
			PickedItem: ({ key }) => {
				const sheet = model.sheet
				if (sheet === null) return $.model
				const item = fieldMenuItems(props, { kind: "slash", block: sheet.block, from: 0, query: sheet.query }, model.recent, $).find((i) => i.key === key)
				return item === undefined ? $.model : pick(item)
			},
			PickedMention: ({ kind, id }) => {
				const trigger = model.trigger
				const option = trigger === null ? undefined : mentionChoicesOf(props, trigger.query).find((o) => o.kind === kind && o.id === id)
				if (trigger === null || option === undefined) return $.model
				const edit = insertMention(blocks, triggerRange(trigger), mentionRef(option.kind, option.id, option.label, option.href, option.icon))
				return change(edit.blocks, edit.caret)
			},
			TypedQuery: ({ query }) => (model.sheet === null ? $.model : $.evolve({ sheet: { ...model.sheet, query } })),
			PressedDelete: () => {
				const sheet = model.sheet
				if (sheet === null) return $.model
				const index = blocks.findIndex((b) => b.id === sheet.block)
				const next = deleteBlocks(blocks, [sheet.block], ids.make)
				const focus = next[Math.max(0, index - 1)]
				return change(next, focus !== undefined && isTextBlock(focus) ? focus.id : null, { sheet: null })
			},
			ClosedSheet: () => $.evolve({ sheet: null, trigger: null }),
			PickedFiles: ({ at, files }) => {
				if (files.length === 0 || props.readOnly === true) return $.model
				let next = blocks
				let after = find(at) === undefined ? (blocks.at(-1)?.id ?? "") : at
				const added: Array<{ readonly block: string; readonly file: PickedFile }> = []
				for (const file of files) {
					const picture = file.type.startsWith("image/")
					const edit = picture
						? insertImage(next, after, { src: file.uri, uploading: true, ...(file.width === undefined || file.height === undefined ? {} : { width: file.width, height: file.height }) }, ids.make)
						: insertEmbed(next, after, fileEmbed(file, file.uri), ids.make)
					next = edit.blocks
					// a picture's caret is in its caption; a file's is on the line after it
					after = picture ? edit.caret.block : next[next.findIndex((b) => b.id === edit.caret.block) - 1]!.id
					added.push({ block: after, file })
				}
				return change(lineAfter(next, after, ids.make).blocks, null)
					.emit(...added.map(({ block, file }) => EditorEvents.RequestedUpload({ id: props.id, block, name: file.name, size: file.size, type: file.type, preview: file.uri })))
			},
			FailedPick: ({ reason, file }) => $.evolve({ pickFailed: file === undefined ? { reason } : { reason, file } }),
			DismissedPickFailed: () => $.evolve({ pickFailed: null }),
			PressedCancelUpload: ({ block }) => {
				if (find(block) === undefined || props.readOnly === true) return $.model
				return change(deleteBlocks(blocks, [block], ids.make), null).emit(EditorEvents.RequestedCancelUpload({ id: props.id, block }))
			},
			PressedRetryUpload: ({ block }) => $.emit(EditorEvents.RequestedRetryUpload({ id: props.id, block })),
			PressedOpenFile: ({ href }) => $.emit(EditorEvents.RequestedOpenLink({ id: props.id, href })),
			Seeded: ({ seed }) => $.evolve({ seed }),
			MeasuredBlock: ({ block, y, height, unit }) => $.evolve({ boxes: { ...model.boxes, [block]: unit === undefined ? { y, height } : { y, height, unit } } }),
			MeasuredUnit: ({ unit, y, height }) => $.evolve({ units: { ...model.units, [unit]: { y, height } } }),
			StartedDrag: ({ block }) => (props.readOnly === true || find(block) === undefined ? $.model : $.evolve({ drag: { block, dx: 0, dy: 0, moved: false, released: false } })),
			Dragged: ({ dx, dy }) => (model.drag === null ? $.model : $.evolve({ drag: { ...model.drag, dx, dy, moved: model.drag.moved || Math.hypot(dx, dy) > 4, released: false } })),
			ReleasedBlock: ({ block }) => {
				const drag = model.drag
				return drag === null || drag.block !== block || drag.moved ? $.model : $.evolve({ drag: { ...drag, released: true } }).run(SettleRelease.make({ block }))
			},
			PickedMoveTarget: ({ to }) => {
				const sheet = model.sheet
				if (sheet === null || find(sheet.block) === undefined) return $.model
				const going = new Set(withChildren(blocks, [sheet.block]))
				const index = blocks.findIndex((b) => b.id === sheet.block)
				const next = deleteBlocks(blocks, [sheet.block], ids.make)
				const focus = next[Math.max(0, index - 1)]
				return change(next, focusedId === null || going.has(focusedId) ? (focus !== undefined && isTextBlock(focus) ? focus.id : null) : focusedId, { sheet: null })
					.emit(EditorEvents.RequestedMoveBlocks({ id: props.id, to, blocks: blocks.filter((b) => going.has(b.id)) }))
			},
			SettledRelease: ({ block }) => {
				const drag = model.drag
				if (drag === null || drag.block !== block || !drag.released || drag.moved) return $.model
				return $.evolve({ drag: null, sheet: { mode: "actions", block, query: "" } })
			},
			PickedBlockAction: ({ action }) => {
				const sheet = model.sheet
				if (sheet === null || find(sheet.block) === undefined) return $.model
				switch (action) {
					case "turn":
						return $.evolve({ sheet: { ...sheet, mode: "turn" } })
					case "color":
						return $.evolve({ sheet: { ...sheet, mode: "color" } })
					case "moveTo":
						return $.evolve({ sheet: { ...sheet, mode: "moveTo" } })
					case "button":
						return $.evolve({ sheet: { ...sheet, mode: "button", query: "" } })
					case "duplicate": {
						const copy = duplicateBlocks(blocks, [sheet.block], ids.make)
						return change(copy.blocks, focusedId, { sheet: null })
					}
					case "moveUp":
					case "moveDown": {
						const next = moveBlocks(blocks, [sheet.block], action === "moveUp" ? -1 : 1)
						return next === blocks ? $.evolve({ sheet: null }) : change(next, focusedId, { sheet: null })
					}
					case "delete": {
						const index = blocks.findIndex((b) => b.id === sheet.block)
						const next = deleteBlocks(blocks, [sheet.block], ids.make)
						const focus = next[Math.max(0, index - 1)]
						return change(next, focusedId === sheet.block ? (focus !== undefined && isTextBlock(focus) ? focus.id : null) : focusedId, { sheet: null })
					}
				}
			},
			EditedButtonLabel: ({ label }) => {
				const button = sheetButton()
				return button === undefined ? $.model : change(blocks.map((b) => (b.id === button.id ? { ...b, content: label === "" ? [] : [{ text: label }] } : b)), null)
			},
			AddedStep: ({ kind }) => {
				const first = props.buttonTargets?.[0]
				if ((kind === "add" && first === undefined) || (kind === "edit" && props.buttonRow === undefined)) return $.model
				return putSteps((steps) => [...steps, kind === "insert" ? { kind: "insert", markdown: "" } : kind === "edit" ? { kind: "edit", set: [] } : { kind: "add", collection: first!.id, set: [] }])
			},
			RemovedStep: ({ step }) => putSteps((steps) => steps.filter((_, i) => i !== step)),
			EditedStepMarkdown: ({ step, markdown }) => putSteps((steps) => steps.map((s, i) => (i === step && s.kind === "insert" ? { ...s, markdown } : s))),
			RemovedSet: ({ step, set }) => putSteps((steps) => steps.map((s, i) => (i === step && s.kind !== "insert" ? { ...s, set: s.set.filter((_, j) => j !== set) } : s))),
			OpenedPick: (page) => (model.sheet?.mode !== "button" ? $.model : $.evolve({ sheet: { ...model.sheet, page: pageOf(page) } })),
			PressedBack: () => {
				const sheet = model.sheet
				if (sheet?.page === undefined) return $.model
				// a new field's value goes back to its fields; anything else, to the steps
				const back = sheet.page.pick === "value" && sheet.page.set === -1 ? pageOf({ ...sheet.page, pick: "field" }) : undefined
				const { page: _, ...rest } = sheet
				return $.evolve({ sheet: back === undefined ? rest : { ...rest, page: back } })
			},
			PickedChoice: ({ value }) => {
				const sheet = model.sheet
				const page = sheet?.page
				const step = sheetButton()?.button?.steps[page?.step ?? -1]
				if (sheet === null || page === undefined || step === undefined || step.kind === "insert") return $.model
				const { page: _, ...steps } = sheet
				const fields = stepFields(step, props.buttonTargets ?? [], props.buttonRow)
				switch (page.pick) {
					case "database":
						return putSteps((all) => all.map((s, i) => (i === page.step ? { kind: "add", collection: value, set: [] } : s)), steps)
					case "field":
						// the field pushes its values
						return $.evolve({ sheet: { ...sheet, page: pageOf({ ...page, pick: "value", key: value }) } })
					case "value": {
						const field = fields.find((f) => f.key === page.key)
						const to = fieldTargets(field).find((c) => c.value === value)?.to
						if (field === undefined || to === undefined) return $.model
						const set = page.set === -1 ? [...step.set, { key: field.key, to }] : step.set.map((x, j) => (j === page.set ? { key: field.key, to } : x))
						return putSteps((all) => all.map((s, i) => (i === page.step ? { ...step, set } : s)), steps)
					}
				}
			},
			EditedCell: ({ block, row, column, text }) => {
				const table = find(block)
				if (props.readOnly === true || table?.type !== "table") return $.model
				// a cell is written as a text block's field is: its marks and links as Markdown
				const current = tableRows(table)[row]?.[column] ?? []
				const was = fieldText({ id: "", type: "paragraph", content: current })
				if (was === text) return $.model
				// a spreadsheet's cells pasted here spread from this one, and the table grows to hold them
				const cells = text.includes("\t") ? tsvRows(pastedPart(was, text)) : null
				const next =
					cells !== null && cells.flat().some((c) => c !== "")
						? pasteCells(blocks, block, row, column, cells)
						: setCell(blocks, block, row, column, cellContent(text.replaceAll("\t", " "), refs))
				return $.evolve({ local: { from: revision(props.blocks), blocks: next }, target: null }).emit(EditorEvents.RequestedChange({ id: props.id, blocks: next }))
			},
			PressedAddRow: ({ block }) => (props.readOnly === true ? $.model : change(addTableRow(blocks, block), null)),
			PressedAddColumn: ({ block }) => (props.readOnly === true ? $.model : change(addTableColumn(blocks, block), null)),
			FocusedCell: (cell) => $.evolve({ cell: { block: cell.block, row: cell.row, column: cell.column } }),
			PressedCellBackspace: ({ block, row }) => {
				const table = find(block)
				const rows = table?.type === "table" ? tableRows(table) : []
				if (props.readOnly === true || rows.length <= 1 || !rows[row]!.every((c) => plainText(c) === "")) return $.model
				return change(removeTableRow(blocks, block, row), null, { cell: { block, row: Math.max(0, row - 1), column: model.cell?.column ?? 0 } })
			},
			PressedDeleteRow: ({ block }) => {
				const cell = model.cell
				if (props.readOnly === true || cell?.block !== block) return $.model
				return change(removeTableRow(blocks, block, cell.row), null, { cell: null })
			},
			PressedDeleteColumn: ({ block }) => {
				const cell = model.cell
				if (props.readOnly === true || cell?.block !== block) return $.model
				return change(removeTableColumn(blocks, block, cell.column), null, { cell: null })
			},
			PressedButton: ({ block }) => {
				if (props.readOnly === true) return $.model
				// its blocks go in here; the rows it adds are the app's to make
				const pressed = pressButton(blocks, block, ids.make)
				const asked = EditorEvents.RequestedPressButton({ id: props.id, block, steps: pressed.steps })
				if (pressed.blocks === blocks) return pressed.steps.length === 0 ? $.model : $.emit(asked)
				const step = change(pressed.blocks, focusedId)
				return pressed.steps.length === 0 ? step : step.emit(asked)
			},
			PickedTurnType: ({ type }) => {
				const sheet = model.sheet
				const block = sheet === null ? undefined : find(sheet.block)
				const item = turnable.find((i) => i.type === type)
				if (sheet === null || block === undefined || item === undefined || !isTextBlock(block)) return $.model
				return change(setType(blocks, sheet.block, item.type), focusedId, { sheet: null })
			},
			// a tablet's keyboard: Tab nests the block under the one above; Escape opens its actions
			PressedKey: ({ block, key }) => {
				if (find(block) === undefined || props.readOnly === true) return $.model
				if (key === "Escape") return $.evolve({ sheet: { mode: "actions", block, query: "" } })
				const next = indentBlocks(blocks, [block], 1)
				return next === blocks ? $.model : change(next, block)
			},
			PickedColor: ({ color }) => {
				const sheet = model.sheet
				if (sheet === null || find(sheet.block) === undefined) return $.model
				return change(colorBlocks(blocks, [sheet.block], Schema.is(BlockColor)(color) ? color : undefined), focusedId, { sheet: null })
			},
			PickedAppAction: ({ action }) => {
				const sheet = model.sheet
				const block = sheet === null ? undefined : find(sheet.block)
				if (block === undefined || !(props.actions ?? []).some((a) => a.id === action)) return $.model
				const range = { anchor: { block: block.id, offset: 0 }, focus: { block: block.id, offset: contentLength(block.content) } }
				return $.evolve({ sheet: null }).emit(
					EditorEvents.RequestedAction({ id: props.id, action, range, text: textIn(blocks, range), markdown: toMarkdown(blocksIn(blocks, range)) }),
				)
			},
			// the view works out where it lands, from the rows it has drawn
			Dropped: ({ before, depth, column }) => {
				const drag = model.drag
				if (drag === null) return $.model
				const next = before !== null && find(before) === undefined ? blocks : moveBlocksTo(blocks, [drag.block], before, column, depth)
				return next === blocks ? $.evolve({ drag: null }) : change(next, focusedId, { drag: null })
			},
			CancelledDrag: () => $.evolve({ drag: null }),
			PressedMove: ({ block, delta }) => {
				const next = moveBlocks(blocks, [block], delta)
				return next === blocks ? $.model : change(next, focusedId)
			},
		})
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		// a text color, as the palette names it
		const toneOf = (tone: NonNullable<Block["color"]>) =>
			({ gray: theme.color.neutral, red: theme.color.danger, orange: theme.color.warning, yellow: theme.color.caution, green: theme.color.success, blue: theme.color.info, indigo: theme.color.done, purple: theme.color.agent })[tone]
		const blocks = blocksOf(props, model)
		const numbers = numbering(blocks)
		const editable = props.readOnly !== true
		const uploads = new Map((props.uploads ?? []).map((u) => [u.block, u]))
		const focused = model.draft === null ? null : (blocks.find((b) => b.id === model.draft?.block) ?? null)
		const placeholder = props.placeholder ?? t(h, "editor.typeForCommands")
		// a document with one empty line asks for its first words
		const blank = blocks.length === 0 || (blocks.length === 1 && blocks[0]!.type === "paragraph" && blocks[0]!.content.length === 0)
		const emptyPlaceholder = props.emptyPlaceholder ?? t(h, "editor.writeSomethingOrPress")

		const moves = movesFor(t(h, "editor.moveUp"), t(h, "editor.moveDown"))
		const moved = (block: string, action: string) =>
			action === "moveUp" ? EditorMessage.PressedMove({ block, delta: -1 }) : action === "moveDown" ? EditorMessage.PressedMove({ block, delta: 1 }) : undefined

		const drag = model.drag
		const compact = props.density === "compact" || props.compact === true
		const step = theme.space.xl
		// on a tablet, a run of columns sits side by side; on a phone, its blocks stack
		const layout = (h as { readonly reads?: { readonly layout?: LayoutValue } }).reads?.layout ?? compactLayout
		const sideBySide = layout.size === "compact" ? [] : columnRuns(blocks).filter((run) => run.columns.length > 1)
		/** where a block sits in a run drawn side by side: the run's first block, and its column */
		const placeOf = new Map<string, { readonly unit: string; readonly column: number }>()
		/** what the list draws, one after another: a block, or a run of columns */
		const units: Array<{ readonly key: string; readonly start: number; readonly end: number; readonly columns?: ReadonlyArray<ReadonlyArray<number>> }> = []
		for (let i = 0; i < blocks.length;) {
			const run = sideBySide.find((r) => r.start === i)
			if (run === undefined) {
				units.push({ key: blocks[i]!.id, start: i, end: i + 1 })
				i += 1
				continue
			}
			const key = blocks[i]!.id
			run.columns.forEach((column, c) => column.forEach((index) => placeOf.set(blocks[index]!.id, { unit: key, column: c })))
			units.push({ key, start: run.start, end: run.end, columns: run.columns })
			i = run.end
		}
		/**
		 * While a block is carried: where it would land among the rows drawn now, at what depth and in
		 * which column, unless that leaves it where it is. A row out of the window may have moved since
		 * it was measured, so only the drawn ones count; a drag can't reach past them, since the page
		 * doesn't scroll meanwhile. Across, a whole indent step nests it under the block above or steps
		 * it out. In columns side by side, a block moves within its own column, and a block from
		 * outside takes a run as one slot.
		 */
		const landingAmong = (drawn: ReadonlyArray<number>) => {
			const carried = drag === null ? undefined : blocks.find((b) => b.id === drag.block)
			if (drag === null || carried === undefined) return undefined
			const own = placeOf.get(carried.id)
			const boxes: Record<string, { readonly y: number; readonly height: number }> = {}
			for (const u of drawn) {
				const unit = units[u]
				if (unit === undefined) continue
				for (let i = unit.start; i < unit.end; i++) {
					const id = blocks[i]!.id
					const place = placeOf.get(id)
					if (own !== undefined && (place?.unit !== own.unit || place.column !== own.column)) continue
					if (own === undefined && place !== undefined) {
						const run = model.units[place.unit]
						if (id === place.unit && run !== undefined) boxes[id] = run
						continue
					}
					const box = model.boxes[id]
					const top = box?.unit === undefined ? 0 : model.units[box.unit]?.y
					if (box !== undefined && top !== undefined) boxes[id] = { y: top + box.y, height: box.height }
				}
			}
			let before = dropBefore(blocks, boxes, carried.id, drag.dy)
			if (before === undefined) return undefined
			let column: number | null = null
			if (own !== undefined) {
				// the end of its own column: before whatever follows that column's last block
				if (before === null) {
					const last = blocks.findLastIndex((b) => placeOf.get(b.id)?.unit === own.unit && placeOf.get(b.id)?.column === own.column)
					before = blocks[last + 1]?.id ?? null
				}
				column = carried.column ?? null
			} else if (layout.size === "compact" && before !== null) {
				// stacked on a phone, a block dropped into a column's blocks joins that column
				column = blocks.find((b) => b.id === before)?.column ?? null
			}
			const moving = withChildren(blocks, [carried.id])
			const range = dropDepths(blocks, moving, before)
			const stays = before === null ? blocks.findIndex((b) => b.id === carried.id) + moving.length === blocks.length : moving.includes(before) || blocks[blocks.findIndex((b) => b.id === carried.id) + moving.length]?.id === before
			const below = before === null ? undefined : blocks.find((b) => b.id === before)
			const base = stays ? indentOf(carried) : below === undefined ? 0 : indentOf(below)
			const shift = Math.sign(drag.dx) * Math.floor(Math.abs(drag.dx) / step)
			const depth = Math.max(range.min, Math.min(range.max, base + shift))
			return { before, column, depth }
		}
		const line = (depth: number) => h.view.key("drop").style({ ...s.drop, start: depth * step }).prop("importantForAccessibility", "no").prop("testID", "drop")

		/** A block's row: measured, and carried by a long press and a drag. */
		const placed = (block: Block, landing: ReturnType<typeof landingAmong>, target: string | null | undefined, unit?: string) => {
			const carried = drag?.block === block.id
			// carried, it sits at the depth it would land at
			const across = carried && landing !== undefined ? (landing.depth - indentOf(block)) * step : 0
			const body = h.view
				.style({ ...(block.synced === undefined ? {} : s.synced), ...(carried && drag !== null ? { ...s.lifted, transform: [{ translateX: across }, { translateY: drag.dy }, { scale: 1.02 }] } : {}) })
				.prop("testID", `drag-${block.id}`)
				.children(row(block))
			return h.view
				.key(block.id)
				.style(carried ? { ...s.slot, ...s.carrying } : s.slot)
				.prop("testID", `row-${block.id}`)
				.on("layout", ({ layout }) => EditorMessage.MeasuredBlock({ block: block.id, y: layout.y, height: layout.height, ...(unit === undefined ? {} : { unit }) }))
				.children(
					target === block.id && landing !== undefined && line(landing.depth),
					// the pan answers once a long press has picked the block up; until then the page scrolls
					Pan(h, {
						element: body,
						props: { threshold: carried ? 0 : 10_000, capture: carried },
						onMove: (g) => (carried ? EditorMessage.Dragged({ dx: g.dx, dy: g.dy }) : undefined),
						onEnd: () =>
							!carried || drag === null ? undefined
							// held and let go where it was: its actions
							: !drag.moved ? EditorMessage.ReleasedBlock({ block: block.id })
							: landing === undefined ? EditorMessage.CancelledDrag()
							: EditorMessage.Dropped(landing),
						onCancel: () => (carried ? EditorMessage.CancelledDrag() : undefined),
					}),
				)
		}

		/** A run of columns side by side, each its blocks one under another. */
		const columnsOf = (unit: (typeof units)[number], landing: ReturnType<typeof landingAmong>, target: string | null | undefined) =>
			h.view
				.key(unit.key)
				.style(s.columns)
				.prop("testID", `columns-${unit.key}`)
				.on("layout", ({ layout }) => EditorMessage.MeasuredUnit({ unit: unit.key, y: layout.y, height: layout.height }))
				.children(
					// a block from outside lands above the whole run
					target === unit.key && landing !== undefined && placeOf.get(drag?.block ?? "") === undefined && line(landing.depth),
					...(unit.columns ?? []).map((column, c) =>
						h.view.key(`c${c}`).style(s.column).children(...column.map((i) => placed(blocks[i]!, landing, placeOf.get(drag?.block ?? "") === undefined ? undefined : target, unit.key))),
					),
				)

		const runs = (block: Block) =>
			block.content.map((inline, i) => {
				const marks = inline.marks ?? []
				const style = {
					...(marks.includes("bold") ? s.glyphBold : {}),
					...(marks.includes("italic") ? s.glyphItalic : {}),
					...(marks.includes("strike") ? s.glyphStrike : {}),
					...(marks.includes("underline") ? s.underline : {}),
					...(marks.includes("code") ? s.inlineCode : {}),
					...(inline.mention !== undefined || inline.href !== undefined ? s.link : {}),
					...(inline.color === undefined ? {} : { color: toneOf(inline.color) }),
					...(inline.highlight === undefined ? {} : { backgroundColor: alpha(toneOf(inline.highlight), 0.22) }),
				}
				const text = inline.mention === undefined ? inline.text : mentionText(inline.mention)
				return h.text.key(`r${i}`).style(style).children(text)
			})

		const field = (block: Block, style: object) => {
			const own = model.draft?.block === block.id
			const key = placeholderKey(block)
			// a block not being edited reads as text, its marks drawn; a tap opens its field
			if (!own && model.target !== block.id && block.content.length > 0 && block.type !== "code") {
				const text = h.text.style({ ...s.field, ...s.shown, ...style }).children(...runs(block))
				return editable
					? Pressable(h, { onPress: EditorMessage.PressedBlock({ block: block.id }), onLongPress: EditorMessage.StartedDrag({ block: block.id }), onPressOut: EditorMessage.ReleasedBlock({ block: block.id }), props: { delayLongPress: holdDelay } })
							.style(s.grow)
							.prop("accessibilityActions", moves)
							.on("accessibilityAction", ({ actionName }) => moved(block.id, actionName))
							.prop("accessibilityLabel", plainText(block.content))
							.prop("accessibilityHint", t(h, "editor.edit"))
							.prop("testID", `text-${block.id}`)
							.children(text)
					: text
			}
			const input = h.input
				.style({ ...s.field, ...style })
				.value(own ? model.draft!.text : fieldText(block))
				.placeholder(blank ? emptyPlaceholder : own ? (key === null ? placeholder : t(h, key)) : key === null ? undefined : t(h, key))
				.prop("multiline", true)
				.prop("scrollEnabled", false)
				.prop("editable", editable)
				// Return makes the next block; in code it's a new line
				.prop("submitBehavior", block.type === "code" ? "newline" : "submit")
				.prop("returnKeyType", "default")
				.prop("autoCapitalize", block.type === "code" ? "none" : "sentences")
				.prop("autoCorrect", block.type !== "code")
				.prop("autoFocus", model.target === block.id)
				.prop("placeholderTextColor", theme.color.faint)
				.prop("selectionColor", theme.color.accent)
				.prop("accessibilityLabel", key === null ? props.label : `${t(h, key)}, ${props.label}`)
				.prop("testID", `block-${block.id}`)
				.on("focus", EditorMessage.FocusedBlock({ block: block.id }))
				.on("blur", EditorMessage.BlurredBlock({ block: block.id }))
				.on("input", ({ value }) => EditorMessage.TypedText({ block: block.id, text: value }))
				.on("selectionChange", ({ selection }) => EditorMessage.MovedSelection({ block: block.id, start: selection.start, end: selection.end }))
				.on("submit", EditorMessage.PressedReturn({ block: block.id }))
				.on("keyPress", ({ key }) =>
					key === "Backspace" ? EditorMessage.PressedBackspace({ block: block.id })
					: key === "Escape" || (key === "Tab" && block.type !== "code") ? EditorMessage.PressedKey({ block: block.id, key })
					: undefined)
			return model.target === block.id ? input.ref(Target) : input
		}

		/** A row with no field: a long press picks it up. */
		const held = (block: Block, label: string, child: Native.ViewElement<EditorMessage, never, Native.ViewEvents, string> | Native.TextElement<EditorMessage, never, Native.TextEvents, string>) =>
			editable
				? Pressable(h, { onLongPress: EditorMessage.StartedDrag({ block: block.id }), onPressOut: EditorMessage.ReleasedBlock({ block: block.id }), props: { delayLongPress: holdDelay } })
						.style(s.row)
						.prop("accessibilityLabel", label)
						.prop("accessibilityActions", moves)
						.on("accessibilityAction", ({ actionName }) => moved(block.id, actionName))
						.prop("testID", `text-${block.id}`)
						.children(child)
				: h.view.style(s.row).prop("accessibilityLabel", label).children(child)

		const row = (block: Block) => {
			const pad = { marginStart: indentOf(block) * theme.space.xl }
			const lead = (text: string) => h.text.style(s.marker).prop("importantForAccessibility", "no").children(text)
			switch (block.type) {
				case "paragraph": return h.view.style(pad).children(field(block, {}))
				case "heading1":
				case "heading2":
				case "heading3": {
					const size = block.type === "heading1" ? s.h1 : block.type === "heading2" ? s.h2 : s.h3
					return block.toggle === true ? h.view.style({ ...s.row, ...pad }).children(lead("▸"), field(block, size)) : field(block, size)
				}
				case "bulleted": return h.view.style({ ...s.row, ...pad }).children(lead("•"), field(block, {}))
				case "numbered": return h.view.style({ ...s.row, ...pad }).children(lead(`${numbers.get(block.id) ?? 1}.`), field(block, {}))
				case "toggle": return h.view.style({ ...s.row, ...pad }).children(lead("▸"), field(block, {}))
				case "todo": {
					const checked = block.checked === true
					return h.view.style({ ...s.row, ...pad }).children(
						Pressable(h, editable ? { onPress: EditorMessage.TickedTodo({ block: block.id, checked: !checked }), props: { hitSlop: 10 } } : {})
							.style({ ...s.check, ...(checked ? s.checkOn : {}) })
							.prop("role", "checkbox")
							.prop("accessibilityLabel", plainText(block.content) || t(h, "editor.block.todo"))
							.prop("accessibilityState", a11yState({ checked, disabled: !editable }))
							.prop("testID", `todo-${block.id}`)
							.children(checked && Icon(h, "check", { size: 14, color: theme.color.accentFg })),
						field(block, checked ? s.done : {}),
					)
				}
				case "quote": return h.view.style(s.quote).children(field(block, {}))
				case "callout": return h.view.style(s.callout).children(field(block, {}))
				case "code": return field(block, s.code)
				case "divider": return held(block, t(h, "editor.block.divider"), h.view.style(s.divider))
				case "button": {
					const label = plainText(block.content) || t(h, "editor.block.button")
					const face = h.text.style(s.buttonText).prop("numberOfLines", 1).children(label)
					return editable
						? h.view.style(s.row).children(
								Pressable(h, { onPress: EditorMessage.PressedButton({ block: block.id }), onLongPress: EditorMessage.StartedDrag({ block: block.id }), onPressOut: EditorMessage.ReleasedBlock({ block: block.id }), props: { delayLongPress: holdDelay, ...pressFeedback(s.pressed) } })
									.style(s.buttonFace)
									.prop("role", "button")
									.prop("accessibilityLabel", label)
									.prop("accessibilityActions", moves)
									.on("accessibilityAction", ({ actionName }) => moved(block.id, actionName))
									.prop("testID", `button-${block.id}`)
									.children(face),
							)
						: h.view.style(s.row).children(h.view.style(s.buttonFace).children(face))
				}
				case "table": {
					// a grid of fields, sideways when it's wider than the screen; + under it adds a row or a column
					const rows = tableRows(block)
					const head = block.table?.header === true
					const cell = (content: ReadonlyArray<Inline>, row: number, column: number) => {
						const style = { ...s.cell, ...(head && row === 0 ? s.headCell : {}) }
						const label = `${t(h, "editor.block.table")}, ${row + 1}, ${column + 1}`
						if (!editable) return h.view.key(String(column)).style(s.cellBox).children(h.text.style(style).prop("accessibilityLabel", label).children(plainText(content)))
						const input = h.input
							.style(style)
							.value(fieldText({ id: "", type: "paragraph", content }))
							.prop("multiline", true)
							.prop("scrollEnabled", false)
							.prop("autoFocus", model.target === block.id && row === 0 && column === 0)
							.prop("selectionColor", theme.color.accent)
							.prop("accessibilityLabel", label)
							.prop("testID", `cell-${block.id}-${row}-${column}`)
							.on("input", ({ value }) => EditorMessage.EditedCell({ block: block.id, row, column, text: value }))
							.on("focus", EditorMessage.FocusedCell({ block: block.id, row, column }))
							.on("keyPress", ({ key }) => (key === "Backspace" ? EditorMessage.PressedCellBackspace({ block: block.id, row }) : undefined))
						return h.view.key(String(column)).style(s.cellBox).children(model.target === block.id && row === 0 && column === 0 ? input.ref(Target) : input)
					}
					const add = (label: string, message: EditorMessage, id: string) =>
						Pressable(h, { onPress: message, props: { hitSlop: 6, ...pressFeedback(s.pressed) } })
							.style(s.tableAdd)
							.prop("role", "button")
							.prop("accessibilityLabel", label)
							.prop("testID", `${id}-${block.id}`)
							.children(Icon(h, "plus", { size: 14, color: theme.color.muted }), h.text.style(s.tableAddText).children(label))
					const remove = (label: string, message: EditorMessage, id: string) =>
						Pressable(h, { onPress: message, props: { hitSlop: 6, ...pressFeedback(s.pressed) } })
							.style(s.tableAdd)
							.prop("role", "button")
							.prop("accessibilityLabel", label)
							.prop("testID", `${id}-${block.id}`)
							.children(h.text.style(s.tableAddText).children(label))
					return h.view.style({ ...pad, paddingVertical: theme.space.xs }).children(
						h.scroll.horizontal(true).keyboardShouldPersistTaps("always").children(
							h.view.style(s.table).children(
								...rows.map((cells, row) => h.view.key(String(row)).style({ ...s.tableRow, ...(row === rows.length - 1 ? { borderBottomWidth: 0 } : {}) }).children(...cells.map((content, column) => cell(content, row, column)))),
							),
						),
						editable && h.view.style(s.tableAdds).children(
							add(t(h, "editor.addRow"), EditorMessage.PressedAddRow({ block: block.id }), "add-row"),
							add(t(h, "editor.addColumn"), EditorMessage.PressedAddColumn({ block: block.id }), "add-column"),
							// the cell written in last: its row or its column can go, while the table keeps one
							model.cell?.block === block.id && rows.length > 1 && remove(t(h, "editor.deleteRow"), EditorMessage.PressedDeleteRow({ block: block.id }), "delete-row"),
							model.cell?.block === block.id && (rows[0]?.length ?? 0) > 1 && remove(t(h, "editor.deleteColumn"), EditorMessage.PressedDeleteColumn({ block: block.id }), "delete-column"),
						),
					)
				}
				case "image": {
					const caption = plainText(block.content)
					const src = block.image?.src
					if (src === undefined || /^\s*javascript:/iu.test(src)) break
					const image = block.image!
					return held(block, caption === "" ? (image.alt ?? t(h, "editor.block.image")) : caption, h.view.style(s.media).children(
						Image(h, { source: { uri: src }, resizeMode: "cover" })
							.style({ ...s.picture, ...(image.width !== undefined && image.height !== undefined && image.height > 0 ? { aspectRatio: image.width / image.height } : {}), ...(image.uploading === true ? s.pictureUploading : {}) })
							.prop("accessibilityLabel", image.alt ?? caption)
							.prop("role", "img"),
						image.uploading === true && h.text.style(s.uploadStatus).prop("accessibilityLiveRegion", "polite").children(t(h, "editor.uploading")),
						caption !== "" && h.text.style(s.uploadStatus).children(caption),
					))
				}
				case "embed": {
					const file = block.embed
					if (file?.kind !== "file") break
					const upload = uploads.get(block.id)
					const failed = upload?.failed
					const href = file.uploading === true || file.href === undefined ? undefined : safeHref(file.href)
					const small = (label: string, onPress: EditorMessage, testID: string) =>
						Button(h, { label, size: "sm", emphasis: "ghost", onPress, testID }).key(testID)
					return held(block, file.title, h.view.style(s.media).children(
						h.view.style(s.fileCard).children(
							h.text.style(s.fileKind).prop("importantForAccessibility", "no").children(t(h, "editor.block.file")),
							h.text.style(s.fileTitle).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").children(file.title),
							file.detail !== undefined && h.text.style(s.fileDetail).children(file.detail),
							href !== undefined && small(t(h, "editor.open"), EditorMessage.PressedOpenFile({ href }), `open-${block.id}`),
						),
						file.uploading === true && h.view.style(s.upload).prop("accessibilityLiveRegion", "polite").children(
							failed === undefined && h.view.style(s.uploadTrack).children(
								h.view.style({ ...s.uploadFill, width: `${Math.round(100 * Math.min(1, upload === undefined || upload.size === 0 ? 0 : upload.loaded / upload.size))}%` }),
							),
							h.text.style({ ...s.uploadStatus, ...(failed === undefined ? {} : s.uploadFailed) }).children(
								failed ?? (upload === undefined ? t(h, "editor.uploading") : t(h, "editor.uploadProgress", { loaded: formatBytes(upload.loaded), size: formatBytes(upload.size) })),
							),
							editable && failed !== undefined && small(t(h, "editor.retry"), EditorMessage.PressedRetryUpload({ block: block.id }), `retry-${block.id}`),
							editable && small(failed === undefined ? t(h, "editor.cancel") : t(h, "editor.remove"), EditorMessage.PressedCancelUpload({ block: block.id }), `cancel-${block.id}`),
						),
					))
				}
			}
			// any other block: its name, or its caption
			const item = localBlockItems(h).find((i) => i.type === block.type && i.columns === undefined && i.toggle === undefined)
			const caption = plainText(block.content)
			const label = caption === "" ? (item?.label ?? block.type) : caption
			return held(block, label, h.text.style(s.other).children(label))
		}

		const glyph = (format: typeof Format.Type, text: string) =>
			h.text
				.style({ ...s.glyph, ...(format === "bold" ? s.glyphBold : format === "italic" ? s.glyphItalic : format === "strike" ? s.glyphStrike : {}) })
				.prop("importantForAccessibility", "no")
				.children(text)

		const mentionChoices = model.trigger?.kind === "mention" ? menuItems(props, model.trigger) : []
		const toolbar = editable && focused !== null && model.sheet === null &&
			h.view.key("toolbar").style(s.toolbar).prop("role", "toolbar").prop("accessibilityLabel", t(h, "editor.formatText")).children(
				model.trigger?.kind === "mention" && mentionChoices.length === 0 && props.mentionsLoading === true
					? h.view.style(s.chips).children(h.text.style(s.itemDescription).prop("accessibilityLiveRegion", "polite").children(t(h, "editor.searching")))
					: mentionChoices.length > 0
					? h.scroll.horizontal(true).keyboardShouldPersistTaps("always").style(s.chips).contentContainerStyle({ gap: theme.space.xs }).children(
							...mentionChoices.flatMap((item) =>
								item._tag !== "Mention" ? [] : [
									Pressable(h, { onPress: EditorMessage.PickedMention({ kind: item.option.kind, id: item.option.id }), props: { ...pressFeedback(s.pressed) } })
										.key(item.key)
										.style(s.chip)
										.prop("role", "button")
										.prop("accessibilityLabel", item.option.detail === undefined ? item.option.label : `${item.option.label}, ${item.option.detail}`)
										.prop("testID", `mention-${item.option.id}`)
										.children(h.text.style(s.chipText).prop("numberOfLines", 1).children(`${item.option.icon === undefined ? "" : `${item.option.icon} `}${item.option.label}`)),
								]),
						)
					: h.scroll.horizontal(true).keyboardShouldPersistTaps("always").style(s.tools).contentContainerStyle(s.toolRow).children(
							Button(h, { label: t(h, "editor.insert"), iconOnly: true, size: "sm", emphasis: "ghost", onPress: EditorMessage.PressedAdd(), icon: Icon(h, "plus", { size: 18, color: theme.color.fg }), testID: "editor-add" }).key("add"),
							Button(h, { label: t(h, "editor.turnInto"), iconOnly: true, size: "sm", emphasis: "ghost", onPress: EditorMessage.PressedTurnInto(), icon: h.text.style(s.glyph).prop("importantForAccessibility", "no").children("Aa"), testID: "editor-turn" }).key("turn"),
							...(focused.type === "code" ? [] : FORMATS.map(([format, text, label]) =>
								Button(h, { label: t(h, label), iconOnly: true, size: "sm", emphasis: "ghost", onPress: EditorMessage.PressedFormat({ format }), icon: glyph(format, text), testID: `editor-${format}` }).key(format))),
							...(focused.type === "code" ? [] : [
								Button(h, { label: t(h, "editor.link"), iconOnly: true, size: "sm", emphasis: "ghost", onPress: EditorMessage.PressedLink(), icon: Icon(h, "link", { size: 16, color: theme.color.fg }), testID: "editor-link" }).key("link"),
							]),
							...(!isListLike(focused.type) ? [] : [
								Button(h, { label: t(h, "editor.outdent"), iconOnly: true, size: "sm", emphasis: "ghost", disabled: indentOf(focused) === 0, onPress: EditorMessage.PressedIndent({ delta: -1 }), icon: h.text.style(s.glyph).prop("importantForAccessibility", "no").children("⇤") }).key("outdent"),
								Button(h, { label: t(h, "editor.indent"), iconOnly: true, size: "sm", emphasis: "ghost", onPress: EditorMessage.PressedIndent({ delta: 1 }), icon: h.text.style(s.glyph).prop("importantForAccessibility", "no").children("⇥") }).key("indent"),
							]),
						),
				Button(h, { label: t(h, "editor.done"), size: "sm", emphasis: "ghost", onPress: EditorMessage.PressedDone(), testID: "editor-done" }).key("done"),
			)

		// an address typed, or a page found by its name: the picked words link to it
		const linkSheet = (query: string) => {
			const address = safeHref(query.trim())
			const pages = linkPages(props.mentionOptions, query)
			return h.view.children(
				h.input
					.style(s.search)
					.value(query)
					.placeholder(t(h, "editor.linkOrPage"))
					.prop("placeholderTextColor", theme.color.faint)
					.prop("selectionColor", theme.color.accent)
					.prop("autoCapitalize", "none")
					.prop("autoCorrect", false)
					.prop("autoFocus", true)
					.prop("keyboardType", "url")
					.prop("returnKeyType", "done")
					.prop("accessibilityLabel", t(h, "editor.linkAddress"))
					.prop("testID", "editor-link-address")
					.on("input", ({ value }) => EditorMessage.TypedQuery({ query: value }))
					.on("submit", () => (address !== undefined ? EditorMessage.PickedLink({ href: address, label: query.trim() }) : pages[0] === undefined ? undefined : EditorMessage.PickedLink({ href: pages[0].href ?? "", label: pages[0].label }))),
				address !== undefined && Pressable(h, { onPress: EditorMessage.PickedLink({ href: address, label: query.trim() }), props: { ...pressFeedback(s.pressed) } })
					.key("address")
					.style(s.item)
					.prop("role", "button")
					.prop("accessibilityLabel", `${t(h, "editor.link")} ${query.trim()}`)
					.prop("testID", "editor-link-apply")
					.children(tile("↗"), h.text.style(s.itemLabel).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").children(query.trim())),
				pages.length > 0 && h.text.key("pages").style(s.group).prop("role", "heading").children(t(h, "editor.linkAPage")),
				...pages.map((page) =>
					Pressable(h, { onPress: EditorMessage.PickedLink({ href: page.href ?? "", label: page.label }), props: { ...pressFeedback(s.pressed) } })
						.key(page.id)
						.style(s.item)
						.prop("role", "button")
						.prop("accessibilityLabel", page.label)
						.prop("testID", `link-page-${page.id}`)
						.children(tile(page.icon ?? "📄"), h.text.style(s.itemLabel).prop("numberOfLines", 1).children(page.label))),
			)
		}

		const sheet = model.sheet
		const acting = sheet?.mode === "actions" || sheet?.mode === "moveTo" || sheet?.mode === "color" || sheet?.mode === "button"
		const sheetBlock = sheet === null ? undefined : blocks.find((b) => b.id === sheet.block)
		/** The app's actions (Comment) a text block offers from its actions. */
		const appActions = sheetBlock !== undefined && isTextBlock(sheetBlock) ? (props.actions ?? []) : []
		const items = sheet === null || acting ? [] : fieldMenuItems(props, { kind: "slash", block: sheet.block, from: 0, query: sheet.query }, model.recent, h)
		const groups = [...new Set(items.map((i) => i.group))]
		/** What a long press offers for a block: only the moves it can make, and turning text into another kind. */
		const blockActions = (id: string | undefined): ReadonlyArray<readonly [BlockAction, string, string, boolean]> => {
			const block = id === undefined ? undefined : blocks.find((b) => b.id === id)
			if (block === undefined) return []
			return [
				...(isTextBlock(block) ? [["turn", "Aa", t(h, "editor.turnInto"), false] as const] : []),
				...(block.type === "button" && props.readOnly !== true ? [["button", "✎", t(h, "editor.editButton"), false] as const] : []),
				["color", "◐", t(h, "editor.color"), false] as const,
				["duplicate", "⧉", t(h, "editor.duplicate"), false] as const,
				...(moveBlocks(blocks, [block.id], -1) === blocks ? [] : [["moveUp", "↑", t(h, "editor.moveUp"), false] as const]),
				...(moveBlocks(blocks, [block.id], 1) === blocks ? [] : [["moveDown", "↓", t(h, "editor.moveDown"), false] as const]),
				...((props.moveTargets ?? []).length === 0 ? [] : [["moveTo", "→", t(h, "editor.moveTo"), false] as const]),
				["delete", "✕", t(h, "editor.delete"), true] as const,
			]
		}
		// the actions' search: the actions, and the kinds and colors under Turn into and Color
		const query = sheet?.mode === "actions" ? sheet.query.trim() : ""
		const found = (label: string) => query === "" || searchMatches(label, query)
		const foundTypes = query === "" || sheetBlock === undefined || !isTextBlock(sheetBlock) ? [] : localBlockItems(h).filter((i) => i.columns === undefined && i.toggle === undefined && turnable.some((x) => x.type === i.type) && searchMatches(`${t(h, "editor.turnInto")} ${i.label}`, query))
		const foundColors = query === "" ? [] : BlockColor.literals.filter((tone) => searchMatches(`${t(h, "editor.color")} ${blockColorLabels[tone]}`, query))
		const tile = (text: string) => h.view.style(s.tile).prop("importantForAccessibility", "no").children(h.text.style(s.tileText).children(text))
		const menuRow = (item: MenuItem) => {
			const [glyphText, label, description] =
				item._tag === "Type" ? [item.item.glyph, item.item.label, item.item.description] : item._tag === "Command" ? [item.command.glyph ?? "/", item.command.label, item.command.description] : ["@", item.option.label, item.option.detail]
			return Pressable(h, { onPress: EditorMessage.PickedItem({ key: item.key }), props: { ...pressFeedback(s.pressed) } })
				.key(item.key)
				.style(s.item)
				.prop("role", "button")
				.prop("accessibilityLabel", description === undefined ? label : `${label}, ${description}`)
				.prop("testID", `menu-${item.key}`)
				.children(
					tile(glyphText),
					h.view.style(s.itemText).children(
						h.text.style(s.itemLabel).prop("numberOfLines", 1).children(label),
						description !== undefined && h.text.style(s.itemDescription).prop("numberOfLines", 1).children(description),
					),
				)
		}

		/**
		 * A button's label and steps. A step's database, a field to set and its value are lists pushed
		 * over the steps, inside this sheet; Back goes down one.
		 */
		const buttonSheet = (open: NonNullable<typeof sheet>) => {
			const steps = sheetBlock?.button?.steps ?? []
			const targets = props.buttonTargets ?? []
			const row = (key: string, testID: string, label: string, value: string, onPress: EditorMessage) =>
				Pressable(h, { onPress, props: { ...pressFeedback(s.pressed) } })
					.key(key)
					.style(s.item)
					.prop("role", "button")
					.prop("accessibilityLabel", `${label}, ${value}`)
					.prop("testID", testID)
					.children(
						h.text.style({ ...s.itemDescription, flex: 1 }).prop("numberOfLines", 1).children(label),
						h.text.style(s.itemLabel).prop("numberOfLines", 1).children(value),
						Icon(h, "forward", { size: 16, color: theme.color.faint }),
					)
			const remove = (label: string, testID: string, onPress: EditorMessage) =>
				Pressable(h, { onPress, props: { ...pressFeedback(s.pressed), hitSlop: 8 } }).style(s.remove).prop("role", "button").prop("accessibilityLabel", label).prop("testID", testID).children(h.text.style(s.danger).prop("importantForAccessibility", "no").children("✕"))
			const page = open.page
			const step = page === undefined ? undefined : steps[page.step]
			if (page !== undefined && step !== undefined && step.kind !== "insert") {
				const fields = stepFields(step, targets, props.buttonRow)
				const field = fields.find((f) => f.key === page.key)
				// a list pushed over the steps: one choice, a check by the one it has
				const [title, choices, current] =
					page.pick === "database"
						? [t(h, "editor.buttonDatabase"), targets.map((x) => ({ value: x.id, label: x.title })), step.kind === "add" ? step.collection : ""]
						: page.pick === "field"
							? [t(h, "editor.buttonField"), fields.filter((f) => !step.set.some((x) => x.key === f.key)).map((f) => ({ value: f.key, label: f.label })), ""]
							: [field?.label ?? t(h, "editor.buttonValue"), fieldTargets(field), page.set === -1 ? "" : targetKey(field, step.set[page.set]!.to)]
				return h.view.key(`page:${page.pick}`).children(
					Pressable(h, { onPress: EditorMessage.PressedBack(), props: { ...pressFeedback(s.pressed), hitSlop: 4 } })
						.style(s.back)
						.prop("role", "button")
						.prop("accessibilityLabel", t(h, "editor.back"))
						.prop("testID", "button-back")
						.children(Icon(h, "back", { size: 16, color: theme.color.muted }), h.text.style(s.backText).children(title)),
					...choices.map((c) =>
						Pressable(h, { onPress: EditorMessage.PickedChoice({ value: c.value }), props: { ...pressFeedback(s.pressed) } })
							.key(c.value)
							.style(s.item)
							.prop("role", "button")
							.prop("accessibilityLabel", c.label)
							.prop("accessibilityState", a11yState({ selected: c.value === current }))
							.prop("testID", `choice-${c.value}`)
							.children(h.text.style({ ...s.itemLabel, flex: 1 }).children(c.label), c.value === current && Icon(h, "check", { size: 16, color: theme.color.accent })),
					),
				)
			}
			return h.view.key("steps").style(s.steps).children(
				h.input
					.style(s.search)
					.value(sheetBlock === undefined ? "" : plainText(sheetBlock.content))
					.placeholder(t(h, "editor.block.button"))
					.prop("placeholderTextColor", theme.color.faint)
					.prop("selectionColor", theme.color.accent)
					.prop("accessibilityLabel", t(h, "editor.buttonLabel"))
					.prop("testID", "button-label")
					.on("input", ({ value }) => EditorMessage.EditedButtonLabel({ label: value })),
				steps.length === 0 && h.text.style(s.empty).children(t(h, "editor.buttonNoSteps")),
				...steps.map((step, i) =>
					h.view.key(`s${i}`).style(s.step).prop("testID", `step-${i}`).children(
						h.view.style(s.stepHead).children(
							h.text.style({ ...s.group, flex: 1, paddingTop: 0 }).prop("role", "heading").children(step.kind === "insert" ? t(h, "editor.buttonInsert") : step.kind === "add" ? t(h, "editor.buttonAddRow") : t(h, "editor.buttonEditPage")),
							remove(t(h, "editor.removeStep"), `remove-step-${i}`, EditorMessage.RemovedStep({ step: i })),
						),
						step.kind === "insert"
							? h.input
									.style(s.markdown)
									.value(step.markdown)
									.placeholder("- [ ] …")
									.prop("placeholderTextColor", theme.color.faint)
									.prop("multiline", true)
									.prop("autoCapitalize", "none")
									.prop("accessibilityLabel", t(h, "editor.buttonInsertHint"))
									.prop("testID", `step-markdown-${i}`)
									.on("input", ({ value }) => EditorMessage.EditedStepMarkdown({ step: i, markdown: value }))
							: (() => {
									const target = step.kind === "add" ? targets.find((x) => x.id === step.collection) : undefined
									const fields = stepFields(step, targets, props.buttonRow)
									return h.view.children(
										step.kind === "add" && row("db", `step-database-${i}`, t(h, "editor.buttonDatabase"), target?.title ?? step.collection, EditorMessage.OpenedPick({ step: i, pick: "database", set: -1 })),
										...step.set.map((set, j) => {
											const field = fields.find((f) => f.key === set.key)
											const value = fieldTargets(field).find((c) => c.value === targetKey(field, set.to))?.label ?? ""
											return h.view.key(`f${j}`).style(s.setRow).children(
												h.view.style({ flex: 1 }).children(row("v", `step-set-${i}-${j}`, field?.label ?? set.key, value, EditorMessage.OpenedPick({ step: i, pick: "value", set: j, key: set.key }))),
												remove(t(h, "editor.removeField"), `remove-set-${i}-${j}`, EditorMessage.RemovedSet({ step: i, set: j })),
											)
										}),
										fields.some((f) => !step.set.some((x) => x.key === f.key)) &&
											Pressable(h, { onPress: EditorMessage.OpenedPick({ step: i, pick: "field", set: -1 }), props: { ...pressFeedback(s.pressed) } })
												.style(s.item)
												.prop("role", "button")
												.prop("testID", `step-add-set-${i}`)
												.children(h.text.style(s.addText).children(`+ ${t(h, "editor.buttonSetField")}`)),
									)
								})(),
					),
				),
				h.view.style(s.addRow).children(
					Button(h, { label: `+ ${t(h, "editor.buttonInsert")}`, size: "sm", onPress: EditorMessage.AddedStep({ kind: "insert" }), testID: "button-add-insert" }).key("insert"),
					targets.length > 0 && Button(h, { label: `+ ${t(h, "editor.buttonAddRow")}`, size: "sm", onPress: EditorMessage.AddedStep({ kind: "add" }), testID: "button-add-row" }).key("add"),
					props.buttonRow !== undefined && Button(h, { label: `+ ${t(h, "editor.buttonEditPage")}`, size: "sm", onPress: EditorMessage.AddedStep({ kind: "edit" }), testID: "button-edit-page" }).key("edit"),
				),
			)
		}

		return KeyboardAvoidingView(h, {
			props: { behavior: "padding" },
			view: (avoiding) =>
				avoiding.root(h.view.style(s.root)).children(
					// a long page draws only the blocks near the screen; the one being typed in is kept in view
					VirtualList(h, {
						props: {
							keys: units.map((u) => u.key),
							itemSize: 40,
							initialCount: 24,
							...(model.target === null ? {} : { scrollTo: { target: { _tag: "Key" as const, key: model.target }, align: "nearest" as const } }),
						},
						view: (list) => {
							const landing = landingAmong(list.items)
							const target = drag === null || landing === undefined || moveBlocksTo(blocks, [drag.block], landing.before, landing.column, landing.depth) === blocks ? undefined : landing.before
							return list.list(h.scroll.style(s.scroll).prop("scrollEnabled", drag === null).keyboardShouldPersistTaps("handled").contentContainerStyle(compact ? { ...s.content, ...s.contentCompact } : s.content).prop("accessibilityLabel", props.label)).children(
								...list.items.map((index) => {
									const unit = units[index]!
									return list.item({ element: unit.columns === undefined ? placed(blocks[unit.start]!, landing, target) : columnsOf(unit, landing, target), index })
								}),
								blocks.length === 0 && h.text.key("empty").style({ ...s.field, color: theme.color.faint }).children(emptyPlaceholder),
								editable && Pressable(h, { onPress: EditorMessage.PressedEnd() }).key("end").style(compact ? { ...s.end, ...s.endCompact } : s.end).prop("accessibilityLabel", t(h, "editor.addABlockBelow")).prop("role", "button").prop("testID", "editor-end").children(target === null && landing !== undefined && line(landing.depth)),
							)
						},
					}),
					// a pick that didn't work says why, until it's dismissed or the next pick
					model.pickFailed !== null && h.view.key("pick-failed").style({ ...s.pickFailed, paddingHorizontal: theme.space.xl }).children(
						h.text.style(s.pickFailedText).prop("accessibilityLiveRegion", "polite").children(
							model.pickFailed.reason === "denied" ? picker.t(h, "filePicker.deniedFiles")
								: model.pickFailed.reason === "unavailable" ? picker.t(h, "filePicker.unavailable")
									: model.pickFailed.reason === "unreadable" ? picker.t(h, "filePicker.unreadable", { name: model.pickFailed.file ?? "" })
										: picker.t(h, "filePicker.refused", { name: model.pickFailed.file ?? "" }),
						),
						Button(h, { label: picker.t(h, "filePicker.dismiss"), size: "sm", emphasis: "ghost", onPress: EditorMessage.DismissedPickFailed(), testID: "editor-pick-dismiss" }),
					),
					toolbar,
					Sheet(h, {
						key: "menu",
						open: sheet !== null,
						title: sheet?.mode === "link" ? t(h, "editor.link") : sheet?.mode === "turn" ? t(h, "editor.turnInto") : sheet?.mode === "moveTo" ? t(h, "editor.moveTo") : sheet?.mode === "color" ? t(h, "editor.color") : sheet?.mode === "button" ? t(h, "editor.editButton") : acting ? t(h, "editor.blockActions") : t(h, "editor.insert"),
						onOpenChange: (open) => (open ? undefined : EditorMessage.ClosedSheet()),
						children: sheet?.mode === "link" ? linkSheet(sheet.query) : sheet?.mode === "button" ? buttonSheet(sheet) : sheet?.mode === "color" ? h.view.children(
							...(["default", ...BlockColor.literals] as const).map((tone) => {
								const on = (sheetBlock?.color ?? "default") === tone
								const label = tone === "default" ? t(h, "editor.default") : blockColorLabels[tone]
								return Pressable(h, { onPress: EditorMessage.PickedColor({ color: tone }), props: { ...pressFeedback(s.pressed) } })
									.key(tone)
									.style(s.item)
									.prop("role", "button")
									.prop("accessibilityLabel", label)
									.prop("accessibilityState", a11yState({ selected: on }))
									.prop("testID", `color-${tone}`)
									.children(
										h.view.style(s.tile).prop("importantForAccessibility", "no").children(
											h.view.style({ ...s.swatch, backgroundColor: tone === "default" ? theme.color.fg : toneOf(tone) }),
										),
										h.text.style({ ...s.itemLabel, flex: 1 }).children(label),
										on && Icon(h, "check", { size: 16, color: theme.color.accent }),
									)
							}),
						) : sheet?.mode === "moveTo" ? h.view.children(
							...(props.moveTargets ?? []).map((page) =>
								Pressable(h, { onPress: EditorMessage.PickedMoveTarget({ to: page.id }), props: { ...pressFeedback(s.pressed) } })
									.key(page.id)
									.style(s.item)
									.prop("role", "button")
									.prop("accessibilityLabel", page.label)
									.prop("testID", `move-to-${page.id}`)
									.children(tile(page.icon ?? "📄"), h.text.style(s.itemLabel).prop("numberOfLines", 1).children(page.label)),
							),
						) : acting ? h.view.children(
							h.input
								.style(s.search)
								.value(sheet?.query ?? "")
								.placeholder(t(h, "editor.searchActions"))
								.prop("placeholderTextColor", theme.color.faint)
								.prop("selectionColor", theme.color.accent)
								.prop("autoCapitalize", "none")
								.prop("autoCorrect", false)
								.prop("accessibilityLabel", t(h, "editor.searchActions"))
								.prop("testID", "editor-search-actions")
								.on("input", ({ value }) => EditorMessage.TypedQuery({ query: value })),
							...blockActions(sheet?.block).filter(([, , label]) => found(label)).map(([action, glyphText, label, danger]) =>
								Pressable(h, { onPress: EditorMessage.PickedBlockAction({ action }), props: { ...pressFeedback(s.pressed) } })
									.key(action)
									.style(s.item)
									.prop("role", "button")
									.prop("accessibilityLabel", label)
									.prop("testID", `block-action-${action}`)
									.children(tile(glyphText), h.text.style(danger ? s.danger : s.itemLabel).children(label)),
							),
							...appActions.filter((a) => found(a.label)).map((a) =>
								Pressable(h, { onPress: EditorMessage.PickedAppAction({ action: a.id }), props: { ...pressFeedback(s.pressed) } })
									.key(`action:${a.id}`)
									.style(s.item)
									.prop("role", "button")
									.prop("accessibilityLabel", a.label)
									.prop("testID", `block-action-app-${a.id}`)
									.children(tile(a.id === "comment" ? "💬" : "✦"), h.text.style(s.itemLabel).children(a.label)),
							),
							...foundTypes.map((i) =>
								Pressable(h, { onPress: EditorMessage.PickedTurnType({ type: i.type }), props: { ...pressFeedback(s.pressed) } })
									.key(`turn:${i.type}`)
									.style(s.item)
									.prop("role", "button")
									.prop("accessibilityLabel", `${t(h, "editor.turnInto")} ${i.label}`)
									.prop("testID", `block-action-turn-${i.type}`)
									.children(tile(i.glyph), h.text.style(s.itemLabel).children(i.label)),
							),
							...foundColors.map((tone) =>
								Pressable(h, { onPress: EditorMessage.PickedColor({ color: tone }), props: { ...pressFeedback(s.pressed) } })
									.key(`color:${tone}`)
									.style(s.item)
									.prop("role", "button")
									.prop("accessibilityLabel", `${t(h, "editor.color")} ${blockColorLabels[tone]}`)
									.prop("testID", `block-action-color-${tone}`)
									.children(h.view.style(s.tile).prop("importantForAccessibility", "no").children(h.view.style({ ...s.swatch, backgroundColor: toneOf(tone) })), h.text.style(s.itemLabel).children(blockColorLabels[tone])),
							),
							query !== "" && blockActions(sheet?.block).every(([, , label]) => !found(label)) && appActions.every((a) => !found(a.label)) && foundTypes.length === 0 && foundColors.length === 0 &&
								h.text.style(s.empty).children(t(h, "editor.noResults")),
						) : h.view.children(
							h.input
								.style(s.search)
								.value(sheet?.query ?? "")
								.placeholder(t(h, "editor.searchBlocks"))
								.prop("placeholderTextColor", theme.color.faint)
								.prop("selectionColor", theme.color.accent)
								.prop("autoCapitalize", "none")
								.prop("autoCorrect", false)
								.prop("accessibilityLabel", t(h, "editor.searchBlocks"))
								.prop("autoFocus", true)
								.prop("testID", "editor-search")
								.on("input", ({ value }) => EditorMessage.TypedQuery({ query: value }))
								.on("submit", () => (items[0] === undefined ? undefined : EditorMessage.PickedItem({ key: items[0].key }))),
							...groups.flatMap((group) => [
								h.text.key(`g:${group}`).style(s.group).prop("role", "heading").children(group),
								...items.filter((i) => i.group === group).map(menuRow),
							]),
							items.length === 0 && h.text.style(s.empty).children(t(h, "editor.noResults")),
						),
						...(sheet?.mode === "turn"
							? {
									footer: Pressable(h, { onPress: EditorMessage.PressedDelete(), props: { ...pressFeedback(s.pressed) } })
										.style(s.item)
										.prop("role", "button")
										.prop("testID", "editor-delete")
										.children(tile("✕"), h.text.style(s.danger).children(t(h, "editor.delete"))),
								}
							: {}),
					}),
				),
		})
	},
})
