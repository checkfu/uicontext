import { Component, Mount, UiSchema } from "effect/ui"
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { touchArea } from "./touch.stylex.ts"
import { Effect, Queue, Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import { formatBytes } from "./domain/Upload.ts"
import { buttonStyle } from "./Button.ts"
import { Avatar } from "./Glyph.ts"
import { formatKeys, Kbd, KeyHint } from "./Kbd.ts"
import { ariaShortcut, Menu, type MenuEntry } from "./Menu.ts"
import { sx, liveRegion, visuallyHidden } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, tracking, weight, family, state } from "./tokens.stylex.ts"
import { FileName } from "./FileList.ts"
import { mentionSegments, pathsIn } from "./Mention.ts"
import { type Received, ReceiveFiles } from "./upload/Receive.ts"
import { iconStroke } from "./IconStroke.ts"
import {
	canSubmit,
	ComposerEvents,
	type ComposerFormat,
	ComposerLogic,
	ComposerMessageFields,
	type ComposerModel,
	type ComposerProps,
	formatApplies,
	fileUpload,
	type FileUpload,
	formatKey,
	hasContent,
	isSending,
	modeOf,
	recalling,
	refusalIn,
	shownWords,
	showsStop,
	pathActor,
	quoted,
	quoteLine,
	typeahead,
	waitingFiles,
} from "./Composer.core.ts"
import { anchoredTo, anchorName, followAnchor, withAttr } from "./Anchor.ts"

// K-COMPOSER: where a person writes to an agent or a channel. Enter sends, Shift+Enter starts a new
// line. Typing "@" offers the people and agents in `mentionables`, and the files in `paths`; the
// picked name shows as a chip in the text, and `Sent` lists who and which files the message mentions. Attached files show as previews (a thumbnail
// for an image) until the message is sent. While the agent runs (`running`), the send button turns
// into Stop until the person writes again; while it's busy, a message is queued instead (where the
// product queues). When the person can't send (a usage limit, no access), the composer says why
// instead of failing on send.
//
// In a chat, "#" offers the channels in `channels` and ":" offers emoji by name (":tada" → 🎉), Up in
// an empty field asks to edit the person's last message (`RequestedEditLast`), and `RequestedDraft`
// reports the text as it changes, so the app can keep a draft per channel and hand it back as
// `initialDraft`. With `draftKey` the composer keeps the draft itself (./KeptDraft.ts), in this tab's
// session storage under that key: it comes back after a reload, and is let go of once sent.
// In a thread, `broadcast` adds a checkbox that sends the reply to the channel too.
//
// What it suggests, formats and sends is ./Composer.core.ts, shared with the terminal; this file draws
// it in the browser and adds focus, the selection, and files picked, pasted or dropped.

export {
	addQuote,
	MAX_QUOTE_CHARS,
	MAX_QUOTES,
	quoted,
	quoteLine,
	withQuotes,
	applyFormat,
	ComposerChannel,
	ComposerCommand,
	ComposerEvents,
	ComposerFile,
	ComposerFormat,
	ComposerSchedule,
	ComposerShortcut,
	ComposerUpload,
} from "./Composer.core.ts"
import { only } from "./Emit.ts"
import { hostKeptDrafts, storageKeptDrafts } from "./KeptDraft.ts"
import { labels, localeSource } from "./Locale.ts"
import { composerLabels } from "./locale/en/composer.ts"

const english = composerLabels
const { t } = labels(english)
type LabelKey = keyof typeof english

/** A file the browser handed over, with its thumbnail URL when it's an image. */
const IncomingFile = /* @__PURE__ */ Schema.Struct({ file: Schema.instanceOf(File), preview: Schema.NullOr(Schema.String) })

/** What only the browser hears: files picked, pasted or dropped, and a thumbnail that couldn't draw. */
const ComposerBrowserFields = {
	PickedFiles: { files: Schema.Array(IncomingFile) },
	PastedFiles: { files: Schema.Array(IncomingFile) },
	DroppedFiles: { files: Schema.Array(IncomingFile) },
	DraggedFilesIn: {},
	DraggedFilesOut: {},
	ClickedRemoveFile: { index: Schema.Number },
	/** an image's thumbnail couldn't be drawn (a damaged or unsupported file): show its tile instead */
	FailedPreview: { file: Schema.String },
}
const ComposerBrowserMessage = /* @__PURE__ */ UiSchema.TaggedEnum(ComposerBrowserFields)

/** Every message the browser's composer takes: the shared ones and its own. */
export const ComposerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ ...ComposerMessageFields, ...ComposerBrowserFields })

const narrow = "@container composer (max-width: 420px)"
const mirrorText = {
	boxSizing: "border-box",
	width: "100%",
	paddingBlock: space.xs,
	paddingInline: space.sm,
	borderWidth: 0,
	fontFamily: "inherit",
	// 16px on touch screens, so a phone doesn't zoom into the field when it takes focus
	fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
	lineHeight: leading.body,
	letterSpacing: "normal",
	whiteSpace: "pre-wrap",
	overflowWrap: "break-word",
} as const

const styles = stylex.create({
	// one white surface with a hairline and a soft drop; focus darkens the hairline and adds a halo
	composer: {
		position: "relative",
		containerName: "composer",
		containerType: "inline-size",
		display: "flex",
		flexDirection: "column",
		gap: space.xs,
		padding: space.md,
		borderRadius: `calc(${corner.card} + 4px)`,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.lineStrong, ":has(textarea:focus-visible)": color.focusRing },
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		transitionProperty: "border-color",
		transitionDuration: motion.base,
		outline: { default: "none", ":has(textarea:focus-visible)": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: 0,
	},
	// files dragged over the composer: the surface says it will take them
	dropping: {
		borderColor: { default: color.accent, ":focus-within": color.accent },
		borderStyle: "dashed",
		backgroundColor: `color-mix(in srgb, ${color.accent} 5%, ${color.panel})`,
	},
	dropHint: {
		position: "absolute",
		inset: 0,
		zIndex: 1,
		display: "grid",
		placeItems: "center",
		borderRadius: `calc(${corner.card} + 4px)`,
		color: color.fg,
		fontSize: font.sm,
		fontWeight: weight.medium,
		pointerEvents: "none",
		backgroundColor: `color-mix(in srgb, ${color.panel} 70%, transparent)`,
	},
	commandName: { fontFamily: family.mono, fontVariantLigatures: "none", fontWeight: weight.medium, whiteSpace: "nowrap" },
	commandText: { flexGrow: 1, minWidth: 0, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	field: { position: "relative", display: "grid", minWidth: 0 },
	textarea: {
		...mirrorText,
		gridRow: "1", gridColumn: "1",
		minHeight: 44,
		maxHeight: 240,
		margin: 0,
		resize: "none",
		fieldSizing: "content",
		backgroundColor: "transparent",
		color: color.fg,
		caretColor: color.fg,
		outline: { default: "none", ":focus": "2px solid transparent" },
		"::placeholder": { color: color.faint },
	},
	// the same text under the field, invisible but for each mention's chip behind its name
	mirror: { ...mirrorText, gridRow: "1", gridColumn: "1", color: "transparent", pointerEvents: "none", userSelect: "none", overflow: "hidden" },
	chip: {
		borderRadius: corner.tag,
		backgroundColor: tint.infoSoft,
		boxShadow: `0 0 0 2px ${tint.infoSoft}`,
	},
	agentChip: {
		backgroundColor: tint.agentSoft,
		boxShadow: `0 0 0 2px ${tint.agentSoft}`,
	},
	// the typeahead opens above the field, so it never covers what the person is writing
	// in the top layer, anchored above the field, so no scrolling or clipping parent cuts it off
	mentions: {
		position: "fixed",
		inset: "auto",
		bottom: "anchor(top)",
		insetInlineStart: "anchor(self-start)",
		margin: 0,
		marginBottom: space.sm,
		positionTryFallbacks: "flip-block",
		boxSizing: "border-box",
		width: "min(20rem, calc(100vw - 32px))",
		color: color.fg,
		padding: space.xs,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
	},
	mentionHead: { paddingInline: space.sm, paddingBlock: space.xs, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	option: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		width: "100%",
		minHeight: `calc(${density.control} + 2px)`,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
	},
	optionActive: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	optionName: { flexGrow: 1, minWidth: 0, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	optionKind: { color: color.faint, fontSize: font.xs },
	optionPath: { fontFamily: family.mono, fontSize: font.sm, fontWeight: weight.regular },
	optionGlyph: { display: "grid", placeItems: "center", flexShrink: 0, width: 22, height: 22, color: color.muted, fontSize: font.lg, lineHeight: leading.solid },
	broadcast: { display: "inline-flex", alignItems: "center", gap: space.sm, minWidth: 0, minBlockSize: { default: 28, "@media (pointer: coarse)": density.control },
		color: color.muted, fontSize: font.sm, cursor: "pointer" },
	broadcastBox: { flexShrink: 0, width: 15, height: 15, margin: 0, accentColor: color.accent, cursor: "pointer" },
	broadcastLabel: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	mentionFoot: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		marginBlockStart: space.xs,
		paddingInline: space.sm,
		paddingBlock: space.xs,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		color: color.faint,
		fontSize: font.xs,
	},
	hint: { display: "inline-flex", alignItems: "center", gap: space.xs },
	row: { display: "flex", alignItems: "center", gap: space.sm, minHeight: `calc(${density.row} - 4px)`, minWidth: 0 },
	spacer: { flexGrow: 1 },
	hints: {
		display: { default: "inline-flex", [narrow]: "none", "@media (hover: none)": "none" },
		alignItems: "center",
		gap: space.md,
		color: color.faint,
		fontSize: font.xs,
		whiteSpace: "nowrap",
	},
	reason: { fontSize: font.sm, color: color.warning },
	progress: { fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	refusal: { margin: 0, fontSize: font.sm, color: color.danger },
	// a message waiting behind the one on its way, or refused words offered back: quiet lines above the field
	heldBlock: { display: "grid", gap: space.xxs, paddingInline: space.xs },
	held: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, minHeight: 28, fontSize: font.sm, color: color.muted },
	heldWords: { flexGrow: 1, minWidth: 0, color: color.faint, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	select: {
		appearance: "none",
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInlineStart: space.sm,
		paddingInlineEnd: space.xxl,
		backgroundImage: `linear-gradient(45deg, transparent calc(50% - .75px), ${color.muted} calc(50% - .75px), ${color.muted} calc(50% + .75px), transparent calc(50% + .75px)), linear-gradient(-45deg, transparent calc(50% - .75px), ${color.muted} calc(50% - .75px), ${color.muted} calc(50% + .75px), transparent calc(50% + .75px))`,
		backgroundRepeat: "no-repeat",
		backgroundPosition: { default: "right 12px center, right 8px center", ":dir(rtl)": "left 8px center, left 12px center" },
		backgroundSize: "4px 4px",
		borderRadius: corner.pill,
		borderWidth: 0,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		cursor: "pointer",
	},
	// the native picker stays in the page for keyboards and assistive tech; a round icon button shows it
	attach: {
		position: "relative",
		display: "inline-grid",
		placeItems: "center",
		flexShrink: 0,
		width: 28,
		height: 28,
		borderRadius: corner.pill,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		cursor: "pointer",
		outline: { default: "none", ":focus-within": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		// a finger gets 44px around the small round button
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	file: { opacity: 0 },
	icon16: { display: "block", width: 16, height: 16 },
	// quotes sit above the text as one-line chips, each behind a bar like a quote in the message
	quotes: { display: "grid", gap: space.xs, margin: 0, padding: `${space.xs} ${space.xs} 0`, listStyle: "none" },
	quote: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minWidth: 0,
		paddingBlock: space.xs,
		paddingInlineStart: space.sm,
		borderInlineStartWidth: 2,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.lineStrong,
		color: color.muted,
		fontSize: font.sm,
	},
	quoteText: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	quoteRemove: {
		position: "relative",
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: 20,
		height: 20,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: null, ":hover": color.hover } },
		color: "inherit",
		cursor: "pointer",
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	// the Quote button ends where the selection does, and stays on screen
	quoteFloat: { position: "fixed", zIndex: 30, boxShadow: elevation.menu, borderRadius: corner.control, backgroundColor: color.raised },
	// x is measured from the reading start: the button begins where the selection ends, and stays on screen
	quoteAt: (x: string, y: string) => ({ insetInlineStart: `min(${x}, calc(100vw - 6rem))`, top: y }),
	// attachments sit above the text as small cards: a thumbnail for an image, a tile for the rest
	files: { display: "flex", flexWrap: "wrap", gap: space.sm, margin: 0, padding: `${space.xs} ${space.xs} 0`, listStyle: "none" },
	fileCard: {
		position: "relative",
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		maxWidth: 220,
		height: 48,
		paddingInlineStart: space.xs,
		paddingInlineEnd: space.md,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.raised,
	},
	thumb: { display: "block", flexShrink: 0, width: 40, height: 40, borderRadius: `calc(${corner.card} - 4px)`, objectFit: "cover", backgroundColor: color.hover },
	fileTile: { display: "grid", placeItems: "center", flexShrink: 0, width: 40, height: 40, borderRadius: `calc(${corner.card} - 4px)`, backgroundColor: color.panel,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, color: color.muted, fontSize: font.xxs, fontWeight: weight.semibold, letterSpacing: tracking.label },
	fileText: { display: "flex", flexDirection: "column", minWidth: 0, lineHeight: leading.label },
	fileName: { fontSize: font.xs, fontWeight: weight.medium, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	fileMeta: { fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums" },
	fileFailed: { borderColor: tint.dangerEdge },
	failedMeta: { display: "flex", alignItems: "center", gap: space.xs, minWidth: 0, fontSize: font.xs, color: color.danger },
	failedReason: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	retry: {
		flexShrink: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", color: color.accent, fontFamily: "inherit", fontSize: font.xs, fontWeight: weight.semibold,
		cursor: "pointer", textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
	},
	// a hairline along the card's foot fills as the file goes up
	track: { position: "absolute", insetInline: space.sm, insetBlockEnd: 3, blockSize: 3, borderRadius: corner.pill, backgroundColor: color.hover, overflow: "hidden" },
	fill: { blockSize: "100%", borderRadius: corner.pill, backgroundColor: color.accent, transformOrigin: "left", transitionProperty: "transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut },
	scale: (fraction: number) => ({ transform: `scaleX(${fraction})` }),
	// a file that didn't upload keeps its Remove showing
	removeShown: { opacity: 1 },
	remove: {
		position: "absolute",
		insetBlockStart: -6,
		insetInlineEnd: -6,
		display: "grid",
		placeItems: "center",
		width: 20,
		height: 20,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: color.fg,
		color: color.panel,
		cursor: "pointer",
		opacity: { default: 0, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, ":focus-visible": 1, "@media (hover: none)": 1 },
		transitionProperty: "opacity",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		// a 20px dot looks right on the card; a finger gets 40px around it
		"::after": { content: '""', position: "absolute", inset: -10 },
	},
	// a round ink button with an arrow, the shape people know from chat apps; Stop takes its place
	send: {
		width: density.control,
		height: density.control,
		paddingInline: 0,
		borderRadius: corner.pill,
		// unavailable reads as the same button, faded: never a dead gray
		opacity: { default: 1, ":disabled": state.disabled },
	},
	// Send as words ("Save"), for a composer that edits
	sendWords: { height: density.control, paddingInline: space.lg, borderRadius: corner.pill, opacity: { default: 1, ":disabled": state.disabled } },
	stopIcon: { display: "block", width: 10, height: 10, borderRadius: `calc(${corner.tag} - 4px)`, backgroundColor: "currentColor" },
	// Send and its schedule menu read as one control
	split: { display: "inline-flex", alignItems: "center", gap: space.xxs, flexShrink: 0 },
	formatBar: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.xxs,
		paddingBlockEnd: space.xs,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	formatSep: { inlineSize: 1, blockSize: 16, marginInline: space.xs, backgroundColor: color.line },
	tool: {
		display: "inline-grid",
		placeItems: "center",
		flexShrink: 0,
		minInlineSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		blockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: {
			default: "transparent",
			"@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover },
		},
		color: {
			default: color.muted,
			"@media (hover: hover) and (pointer: fine)": { default: color.muted, ":hover": color.fg },
		},
		fontFamily: "inherit",
		fontSize: font.sm,
		lineHeight: leading.solid,
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform, background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	toolOn: { backgroundColor: color.selected, color: color.fg },
	toolBold: { fontWeight: weight.bold },
	toolItalic: { fontStyle: "italic", fontFamily: "Georgia, serif" },
	toolStrike: { textDecorationLine: "line-through" },
	// a collapsible composer at rest: one line, the field beside Send; focus or a draft brings the tools back
	resting: { flexDirection: { default: "column", ":not(:focus-within)": "row" }, alignItems: { default: "stretch", ":not(:focus-within)": "flex-end" } },
	grows: { flexGrow: 1 },
	tools: { display: "contents" },
	restingTools: { display: { default: "contents", [stylex.when.ancestor(":not(:focus-within)")]: "none" } },
})

const Draft = /* @__PURE__ */ Html.ref("Composer.draft", "textarea")
const FocusDraft = /* @__PURE__ */ Mount.make("Composer.FocusDraft", { args: { focus: Schema.Boolean } }, (node: HTMLTextAreaElement, args) =>
	Effect.sync(() => {
		// a touch screen would raise its keyboard over the page that just opened
		const touch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches
		if (args.focus && !touch) node.focus({ preventScroll: true })
	}).pipe(Effect.as(Component.noop)),
)

const silent = () => Component.noop

/** A thumbnail for an image the browser can show; nothing for other files (or off the browser). */
const previewOf = (file: File) =>
	file.type.startsWith("image/") && typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
		? URL.createObjectURL(file)
		: null
const incoming = (files: ReadonlyArray<File>) => files.map((file) => ({ file, preview: previewOf(file) }))

/**
 * Files dragged onto the composer (or, with `dropAnywhere`, anywhere on the page) and files pasted
 * into it (a screenshot, a copied file) attach like picked ones; pasted text goes into the field as
 * usual. The upload components' listener does the work, so a drop or a paste behaves the same here.
 */
const receivedMessage = (received: Received) =>
	received._tag === "Over"
		? received.where === "none" ? ComposerMessage.DraggedFilesOut() : ComposerMessage.DraggedFilesIn()
		: received.via === "paste"
			? ComposerMessage.PastedFiles({ files: incoming(received.files) })
			: ComposerMessage.DroppedFiles({ files: incoming(received.files) })

/** An image thumbnail's object URL lives as long as its <img>. */
const ReleasePreview = /* @__PURE__ */ Mount.makeStream("Composer.ReleasePreview", { args: { url: Schema.String } }, (_node: HTMLImageElement, args) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(Effect.void, () =>
			Effect.sync(() => {
				if (args.url.startsWith("blob:")) URL.revokeObjectURL(args.url)
			}),
		),
	),
)

const fileSize = (bytes: number) => formatBytes(bytes)
const fractionOf = (upload: FileUpload) => (upload._tag === "Uploading" ? upload.fraction : 1)
const failureOf = (upload: FileUpload) => (upload._tag === "Failed" ? upload.reason : null)
const extensionOf = (name: string) => {
	const dot = name.lastIndexOf(".")
	return dot <= 0 ? "FILE" : name.slice(dot + 1, dot + 5).toUpperCase()
}

/** New files join the list with ids of their own; the app gets their `File`s once, in `Attached`. */
const addFiles = (
	$: { readonly model: ComposerModel },
	files: ReadonlyArray<{ readonly file: File; readonly preview: string | null }>,
) => {
	const start = $.model.fileSequence ?? 0
	const added = files.map(({ file, preview }, i) => ({
		id: `file-${start + i + 1}`,
		name: file.name === "" ? "Pasted file" : file.name,
		size: file.size,
		type: file.type,
		preview,
		file,
	}))
	const all = [...$.model.files, ...added.map(({ file: _, ...meta }) => meta)]
	return {
		fields: { files: all, fileSequence: start + added.length, dropping: false },
		event: ComposerEvents.RequestedAttach({
			names: all.map((f) => f.name),
			files: all,
			added: added.map(({ id, file }) => ({ id, file })),
		}),
	}
}

const formatTools: ReadonlyArray<{ readonly format: ComposerFormat; readonly label: LabelKey; readonly keys?: string }> = [
	{ format: "bold", label: "composer.bold", keys: "mod+b" },
	{ format: "italic", label: "composer.italic", keys: "mod+i" },
	{ format: "strike", label: "composer.strikethrough", keys: "mod+shift+x" },
	{ format: "code", label: "composer.code", keys: "mod+e" },
	{ format: "link", label: "composer.link" },
	{ format: "bullets", label: "composer.bulletedList" },
	{ format: "numbers", label: "composer.numberedList" },
	{ format: "quote", label: "composer.quote" },
]

const toolIcons: Partial<Record<ComposerFormat, string>> = {
	code: "M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5",
	link: "M7 9a2.5 2.5 0 0 0 3.5 0l2-2A2.5 2.5 0 0 0 9 3.5l-.7.7M9 7a2.5 2.5 0 0 0-3.5 0l-2 2A2.5 2.5 0 0 0 7 12.5l.7-.7",
	bullets: "M6 4h8M6 8h8M6 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01",
	numbers: "M7 4h7M7 8h7M7 12h7M2 3h1.2v3M2 6h2.4M2 10h2.2L2 12.5h2.4",
	quote: "M3 3v10M6.5 5h7M6.5 8h7M6.5 11h4",
}
const ToolIcon = <M>(h: Html.H<M>, d: string) =>
	h.svg.attrs({ viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(styles.icon16) })
		.children(h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }))

const ComposerSnapshot = /* @__PURE__ */ Schema.Struct({
	draft: Schema.String,
	busy: Schema.Boolean,
	disabledReason: Schema.NullOr(Schema.String),
	sending: Schema.optional(Schema.Boolean),
	refusal: Schema.optional(Schema.String),
	mentionable: Schema.optional(Schema.Array(Schema.String)),
})

/** Agents write a message and send it, as a person would. */
const ComposerAgent = Agent.contract<ComposerModel, ComposerProps, typeof ComposerMessage.Type, typeof ComposerSnapshot.Type>({
	component: "Composer",
	message: ComposerMessage,
	id: (props) => props.agentId ?? `composer:${props.label}`,
	label: (_model, props) => props.label,
	snapshot: {
		schema: ComposerSnapshot,
		from: (model, props) => ({
			draft: model.draft,
			busy: props.busy === true,
			disabledReason: props.disabledReason ?? null,
			sending: model.submission === undefined ? undefined : isSending(model),
			refusal: refusalIn(model) ?? undefined,
			mentionable: props.mentionables === undefined ? undefined : props.mentionables.map((a) => a.name),
		}),
	},
	actions: {
		UpdatedDraft: {
			description: 'Write the message (replaces the draft). Mention someone with "@Name" (see mentionable)',
			enabled: (_model, props) => (props.disabledReason ?? null) === null,
		},
		// while a message is on its way, sending queues the draft behind it: settled once the draft has left the box
		SubmittedDraft: {
			description: "Send the draft",
			enabled: canSubmit,
			settled: (model) => !hasContent(model),
		},
	},
})

const focusDraft = () => HtmlCommand.focus(Draft, silent)
/** Puts the caret where the core left it. */
const caretBack = (model: ComposerModel) => HtmlCommand.select(Draft, silent, { start: model.caret ?? model.draft.length })

/** Where the browser keeps `draftKey` drafts: the tab's session storage, so a reload brings one back and a closed tab lets it go, unless a component above keeps them elsewhere. */
const sessionKeptDrafts = /* @__PURE__ */ hostKeptDrafts(() => storageKeptDrafts(() => globalThis.sessionStorage))

// The core decides what changes; these run after it, on the Model it returned, and add the browser's
// part: focus and the selection back in the field, files, and whether the browser is online.
export const Composer = /* @__PURE__ */ Html.component(ComposerLogic, { message: ComposerBrowserMessage }).make({
	subscriptions: ($) => [
		ComposerAgent($),
		// with `keepsSending`: a send written offline goes once the browser is back
		$.props.keepsSending === true && HtmlSubscription.onConnectivity((online) => ComposerMessage.ChangedConnection({ online })),
	],
	update: {
		ReceivedFocusRequest: ($) => $.run(focusDraft()).run(caretBack($.model)),
		// sent by Send as by Enter, the caret is in the box for what comes next: Send goes quiet (disabled)
		// once nothing is left to send, and the focus on it would fall to the page, where letters run
		// the page's keys
		SubmittedDraft: ($) => $.run(focusDraft()),
		// refused words go back before what was written since, with the caret after them
		ClickedPutBack: ($) => $.run(focusDraft()).run(caretBack($.model)),
		ClickedFormat: ($, { format }) =>
			formatApplies($.model, $.props, format)
				? $.run(focusDraft()).run(HtmlCommand.select(Draft, silent, { start: $.model.caret ?? 0, end: $.model.end ?? $.model.caret ?? 0 }))
				: $.model,
		PressedFormatKey: ($, { format }) =>
			formatApplies($.model, $.props, format)
				? $.run(focusDraft()).run(HtmlCommand.select(Draft, silent, { start: $.model.caret ?? 0, end: $.model.end ?? $.model.caret ?? 0 }))
				: $.model,
		// a scheduled message empties the field, as a send does
		PickedScheduleMenu: ($) => ($.props.schedule !== undefined && $.model.draft === "" ? $.run(focusDraft()) : $.model),
		PickedChannel: ($) => $.run(focusDraft()).run(caretBack($.model)),
		PickedPath: ($, { path }) => (($.props.paths ?? []).includes(path) ? $.run(focusDraft()).run(caretBack($.model)) : $.model),
		PickedEmoji: ($) => $.run(focusDraft()).run(caretBack($.model)),
		// a ":name:" typed whole became its emoji: the field shows other words than were typed
		UpdatedDraft: ($, { text }) => ($.model.draft === text ? $.model : $.run(caretBack($.model))),
		// a pick by key: the field already has focus
		PressedMentionKey: ($, { key }) =>
			key === "ArrowDown" || key === "ArrowUp" || key === "Escape" || $.model.mention !== 0 ? $.model : $.run(caretBack($.model)),
		PickedCommand: ($, { name }) =>
			($.props.commands ?? []).some((c) => c.name === name) ? $.run(focusDraft()).run(caretBack($.model)) : $.model,
		PickedMention: ($, { actor }) =>
			($.props.mentionables ?? []).some((a) => a.id === actor) ? $.run(focusDraft()).run(caretBack($.model)) : $.model,
		// a file picked or pasted leaves the caret in the field, as a dropped one does: the field grows
		// with its card, and the next keys are still the message's
		PickedFiles: ($, { files }) => {
			if ($.props.attachments !== true || files.length === 0) return $.model
			const { fields, event } = addFiles($, files)
			return $.evolve(fields).emit(event).run(focusDraft())
		},
		PastedFiles: ($, { files }) => {
			if ($.props.attachments !== true || files.length === 0) return $.model
			const { fields, event } = addFiles($, files)
			return $.evolve(fields).emit(event).run(focusDraft())
		},
		DroppedFiles: ($, { files }) => {
			if ($.props.attachments !== true || files.length === 0) return $.evolve({ dropping: false })
			const { fields, event } = addFiles($, files)
			return $.evolve(fields).emit(event).run(focusDraft())
		},
		DraggedFilesIn: ($) => ($.model.dropping === true ? $.model : $.evolve({ dropping: true })),
		DraggedFilesOut: ($) => ($.model.dropping === true ? $.evolve({ dropping: false }) : $.model),
		FailedPreview: ($, { file }) =>
			$.evolve({ files: (files) => files.map((f) => (f.id === file ? { ...f, preview: null } : f)) }),
		ClickedRemoveFile: ($, { index }) => {
			if (index < 0 || index >= $.model.files.length) return $.model
			const files = $.model.files.filter((_, i) => i !== index)
			return $.evolve({ files })
				.emit(ComposerEvents.RequestedAttach({ names: files.map((f) => f.name), files, added: [] }))
				.run(focusDraft())
		},
	},
	view: (h, model) => {
		const blocked = (h.props.disabledReason ?? null) !== null
		const modSend = h.props.send === "mod+enter"
		const send = model.submission?.send
		const sending = isSending(model)
		// the one on its way (or waiting for the browser), with those waiting behind it; refused words offered back
		const held = send?._tag === "Sending" || send?._tag === "Waiting" ? send : undefined
		const offered = send?._tag === "Offered" ? send : undefined
		const refusal = send?._tag === "PutBack" ? send.why : null
		const mentionables = h.props.mentionables ?? []
		const ahead = typeahead(model, h.props)
		const commands = ahead?.kind === "command" ? ahead.items : []
		const mentions = ahead?.kind === "mention" ? ahead.items : []
		const pathItems = ahead?.kind === "path" ? ahead.items : []
		const channelItems = ahead?.kind === "channel" ? ahead.items : []
		const emojiItems = ahead?.kind === "emoji" ? ahead.items : []
		const choices = ahead?.items ?? []
		const active = Math.min(model.mention ?? 0, Math.max(0, choices.length - 1))
		const listId = h.id("mentions")
		const fieldId = h.id("field")
		const stop = showsStop(model, h.props)
		const quotes = h.props.quotes ?? []
		const paths = h.props.paths ?? []
		// only the paths the draft names become chips: a whole repository is too many to match against
		const named = paths.length === 0 ? [] : pathsIn(model.draft, paths).map(pathActor)
		const chipped = named.length === 0 ? mentionables : [...mentionables, ...named]
		const segments = chipped.length === 0 ? [] : mentionSegments(model.draft, chipped)
		const hasChips = segments.some((s) => s._tag === "Mention")
		const suggests = mentionables.length > 0 || paths.length > 0 || (h.props.commands ?? []).length > 0 || (h.props.channels ?? []).length > 0 || h.props.emoji === true
		const heading = ahead === null ? "" : { command: "Commands", mention: "Mention", path: "Files", channel: "Channels", emoji: "Emoji" }[ahead.kind]
		const accepts = h.props.attachments === true && !blocked
		const uploads = model.files.map((file) => fileUpload(file, h.props))
		const waiting = waitingFiles(model, h.props)
		const failed = waiting.some((w) => w.upload._tag === "Failed")
		const collapsible = h.props.collapsible === true
		// nothing written or attached: a collapsible composer rests as one line until the field takes focus
		const resting = collapsible && model.draft === "" && model.files.length === 0
		const fileState = (file: (typeof model.files)[number], upload: (typeof uploads)[number]) =>
			upload._tag === "Failed"
				? h.span.attrs(sx(styles.failedMeta)).children(
					h.span.attrs(sx(styles.failedReason)).children(upload.reason === "" ? t(h, "composer.didntUpload") : upload.reason),
					h.button
						.attrs({ type: "button", "aria-label": t(h, "composer.retryName", { name: file.name }), ...sx(styles.retry) })
						.on("click", ComposerMessage.ClickedRetryFile({ id: file.id }))
						.children(t(h, "composer.retry")),
				)
				: h.span.attrs(sx(styles.fileMeta)).children(
					upload._tag === "Uploading" ? `${Math.floor(upload.fraction * 100)}% · ${fileSize(file.size)}` : fileSize(file.size),
				)
		const option = (key: string, i: number) =>
			h.button.key(key).attrs({
				type: "button",
				id: `${listId}-${i}`,
				role: "option",
				tabindex: "-1",
				"aria-selected": `${i === active}`,
				...sx(styles.option, i === active && styles.optionActive),
			})
		const form = h.form
			.attrs({ "aria-label": h.props.label, ...sx(styles.composer, model.dropping && styles.dropping, resting && styles.resting, resting && stylex.defaultMarker()) })
			.on("submit", ComposerMessage.SubmittedDraft())
		// files come in three ways: the picker, a paste, and a drop on the composer
		const receiving = accepts
			? form.onMount(ReceiveFiles({ page: h.props.dropAnywhere === true, disabled: false }).pipe(Mount.map(receivedMessage)))
			: form
		return receiving
			.children(
				// refused once other words were written: the refused ones, to put back before them
				offered !== undefined &&
					h.div.key("offered").attrs(sx(styles.heldBlock)).children(
						h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(offered.why),
						h.div.attrs(sx(styles.held)).children(
							h.span.attrs(sx(styles.heldWords)).children(shownWords(offered)),
							h.button.key("put-back")
								.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
								.on("click", ComposerMessage.ClickedPutBack())
								.children(t(h, "composer.putItBack")),
						),
					),
				// those sent while one is on its way wait here, in the order they will go
				...(held === undefined ? [] : held.queued.map((queued, index) =>
					h.div.key(`queued:${index}`).attrs({ role: "status", ...sx(styles.held) }).children(
						h.span.attrs(sx(styles.heldWords)).children(shownWords(queued)),
						h.span.attrs(sx(styles.progress)).children(t(h, "composer.waitingToSend")),
					),
				)),
				model.dropping === true && h.div.key("drop").attrs({ "aria-hidden": "true", ...sx(styles.dropHint) }).children(t(h, "composer.dropToAttach")),
				choices.length > 0 &&
					h.div.key("mentions").attrs(sx(styles.mentions, anchoredTo(fieldId))).popover("manual", true).onMount(followAnchor(withAttr("id", fieldId), { side: "top", align: "start", sideOffset: 6 })).children(
						h.div.attrs({ "aria-hidden": "true", ...sx(styles.mentionHead) }).children(heading),
						h.div.attrs({ id: listId, role: "listbox", "aria-label": ahead?.kind === "mention" ? t(h, "composer.peopleAndAgents") : (ahead?.kind === "path" ? t(h, "composer.files") : heading) }).children(
							...commands.map((c, i) =>
								option(`/${c.name}`, i)
									.on("mousedown", ComposerMessage.PickedCommand({ name: c.name }), { preventDefault: true })
									.children(
										h.span.attrs(sx(styles.commandName)).children(`/${c.name}`),
										c.description !== undefined && h.span.attrs(sx(styles.commandText)).children(c.description),
									),
							),
							...mentions.map((a, i) =>
								option(a.id, i)
									.on("mousedown", ComposerMessage.PickedMention({ actor: a.id }), { preventDefault: true })
									.children(
										Avatar(h, { id: a.id, name: a.name, agent: a.kind !== "person" }, 22),
										h.span.attrs(sx(styles.optionName)).children(a.name),
										h.span.attrs(sx(styles.optionKind)).children(a.kind === "person" ? "" : a.kind === "integration" ? t(h, "composer.app") : t(h, "composer.agent")),
									),
							),
							...pathItems.map((path, i) =>
								option(`path:${path}`, i)
									.on("mousedown", ComposerMessage.PickedPath({ path }), { preventDefault: true })
									.children(
										h.span.attrs({ "aria-hidden": "true", ...sx(styles.optionGlyph) }).children("@"),
										h.span.attrs({ title: path, ...sx(styles.optionName, styles.optionPath) }).children(path),
									),
							),
							...channelItems.map((c, i) =>
								option(`#${c.id}`, i)
									.on("mousedown", ComposerMessage.PickedChannel({ name: c.name }), { preventDefault: true })
									.children(
										h.span.attrs({ "aria-hidden": "true", ...sx(styles.optionGlyph) }).children("#"),
										h.span.attrs(sx(styles.optionName)).children(c.name),
									),
							),
							...emojiItems.map((e, i) =>
								option(`:${e.name}`, i)
									.on("mousedown", ComposerMessage.PickedEmoji({ emoji: e.emoji }), { preventDefault: true })
									.children(
										h.span.attrs({ "aria-hidden": "true", ...sx(styles.optionGlyph) }).children(e.emoji),
										h.span.attrs(sx(styles.optionName)).children(`:${e.name}:`),
									),
							),
						),
						KeyHint(h).children(h.div.attrs({ "aria-hidden": "true", ...sx(styles.mentionFoot) }).children(
							h.span.attrs(sx(styles.hint)).children(Kbd(h, ["up"], { size: "sm" }), Kbd(h, ["down"], { size: "sm" }), t(h, "composer.toChoose")),
							h.span.attrs(sx(styles.hint)).children(Kbd(h, "enter", { size: "sm" }), t(h, "composer.toPick")),
							h.span.attrs(sx(styles.hint)).children(Kbd(h, "esc", { size: "sm" }), t(h, "composer.toDismiss")),
						)),
					),
				quotes.length > 0 &&
					h.ul.key("quotes").attrs({ "aria-label": t(h, "composer.quotes"), ...sx(styles.quotes) }).children(
						...quotes.map((quote, i) =>
							h.li.key(`${i}:${quote.length}`).attrs({ title: quote, ...sx(styles.quote) }).children(
								h.span.attrs(sx(styles.quoteText)).children(quoteLine(quote)),
								h.button
									.attrs({ type: "button", "aria-label": t(h, "composer.removeQuote", { n: String(i + 1) }), title: t(h, "composer.remove"), ...sx(styles.quoteRemove) })
									.on("click", ComposerMessage.ClickedRemoveQuote({ index: i }))
									.children(h.svg.attrs({ viewBox: "0 0 10 10", width: "10", height: "10", "aria-hidden": "true" }).children(
										h.path.attrs({ d: "M2.5 2.5l5 5M7.5 2.5l-5 5", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", ...sx(iconStroke.w150) }),
									)),
							),
						),
					),
				model.files.length > 0 &&
					h.ul.key("files").attrs({ "aria-label": t(h, "composer.attachedFiles"), ...sx(styles.files) }).children(
						...model.files.map((file, i) =>
							h.li.key(file.id).attrs({ title: failureOf(uploads[i]!) === null ? file.name : `${file.name}: ${failureOf(uploads[i]!)}`, ...sx(styles.fileCard, uploads[i]!._tag === "Failed" && styles.fileFailed, stylex.defaultMarker()) }).children(
								file.preview !== null
									? h.img
										.attrs({ src: file.preview, alt: "", width: "40", height: "40", ...sx(styles.thumb) })
										.on("error", () => ComposerMessage.FailedPreview({ file: file.id }))
										.onMount(ReleasePreview({ url: file.preview }))
									: h.span.attrs({ "aria-hidden": "true", ...sx(styles.fileTile) }).children(extensionOf(file.name)),
								h.span.attrs(sx(styles.fileText)).children(
									FileName(h, file.name, styles.fileName),
									fileState(file, uploads[i]!),
								),
								uploads[i]!._tag === "Uploading" && h.span.attrs({ "aria-hidden": "true", ...sx(styles.track) }).children(
									h.span.attrs(sx(styles.fill, styles.scale(fractionOf(uploads[i]!)))),
								),
								h.button
									.attrs({ type: "button", "aria-label": t(h, "composer.removeName", { name: file.name }), title: t(h, "composer.remove"), ...sx(styles.remove, uploads[i]!._tag === "Failed" && styles.removeShown) })
									.on("click", ComposerMessage.ClickedRemoveFile({ index: i }))
									.children(h.svg.attrs({ viewBox: "0 0 10 10", width: "10", height: "10", "aria-hidden": "true" }).children(
										h.path.attrs({ d: "M2.5 2.5l5 5M7.5 2.5l-5 5", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", ...sx(iconStroke.w150) }),
									)),
							),
						),
					),
				h.props.formatting === true && model.formatting === true && !blocked &&
					h.div.key("format").attrs({ role: "toolbar", "aria-label": t(h, "composer.formatting"), ...sx(styles.formatBar) }).children(
						...formatTools.map((tool, i) => [
							(i === 4 || i === 5) && h.span.key(`sep${i}`).attrs({ "aria-hidden": "true", ...sx(styles.formatSep) }),
							h.button.key(tool.format)
								.attrs({
									type: "button",
									"aria-label": t(h, tool.label),
									title: tool.keys === undefined ? t(h, tool.label) : `${t(h, tool.label)} (${formatKeys(tool.keys)})`,
									"aria-keyshortcuts": tool.keys === undefined ? undefined : ariaShortcut(tool.keys),
									...sx(styles.tool, tool.format === "bold" && styles.toolBold, tool.format === "italic" && styles.toolItalic, tool.format === "strike" && styles.toolStrike),
								})
								// the field keeps focus and its selection
								.on("mousedown", ComposerMessage.ClickedFormat({ format: tool.format }), { preventDefault: true })
								.on("click", ({ pointerType }) => pointerType === "" ? ComposerMessage.ClickedFormat({ format: tool.format }) : undefined)
								.children(toolIcons[tool.format] !== undefined
									? ToolIcon(h, toolIcons[tool.format]!)
									: h.span.attrs({ "aria-hidden": "true" }).children(tool.format === "bold" ? "B" : tool.format === "italic" ? "I" : "S")),
						]).flat(),
					),
				h.div.key("field").attrs({ id: fieldId, ...sx(styles.field, collapsible && styles.grows, anchorName(fieldId)) }).children(
					hasChips && h.div.key("mirror").attrs({ "aria-hidden": "true", ...sx(styles.mirror) }).children(
						...segments.map((s, i) => s._tag === "Text"
							? s.text
							: h.span.key(`m${i}`).attrs(sx(styles.chip, s.actor.kind !== "person" && styles.agentChip)).children(s.text)),
						// a trailing line break needs something after it to take up its line
						"​",
					),
					h.textarea.key("draft")
						.ref(Draft)
						.onMount(FocusDraft({ focus: h.props.autoFocus === true }))
						.attrs({
							// typed text runs the way its language does, whatever the page's direction
							dir: "auto",
							"aria-label": h.props.label,
							placeholder: h.props.placeholder ?? (mentionables.length > 0 || paths.length > 0 ? t(h, "composer.writeAMessageTo") : t(h, "composer.writeAMessage")),
							rows: "2",
							// a phone keyboard labels its Enter key Send when Enter sends
							enterkeyhint: modSend ? "enter" : "send",
							"aria-keyshortcuts": modSend ? "Meta+Enter Control+Enter" : undefined,
							"aria-controls": choices.length > 0 ? listId : undefined,
							role: suggests ? "combobox" : undefined,
							"aria-expanded": suggests ? `${choices.length > 0}` : undefined,
							"aria-autocomplete": suggests ? "list" : undefined,
							"aria-activedescendant": choices.length > 0 ? `${listId}-${active}` : undefined,
							...sx(styles.textarea),
						})
						.disabled(blocked)
						.value(model.draft)
						.on("input", ({ value, selectionStart, selectionEnd }) => ComposerMessage.UpdatedDraft({ text: value, caret: selectionStart, end: selectionEnd }))
						.on("selectionchange", ({ selectionStart, selectionEnd }) => ComposerMessage.MovedCaret({ caret: selectionStart, end: selectionEnd }))
						.on(
							"keydown",
							({ key, shift, ctrl, meta, alt, composing, selectionStart, selectionEnd }) => composing
								? undefined
								: formatKey({ key, shift, ctrl, meta, alt }) !== undefined
									? ComposerMessage.PressedFormatKey({ format: formatKey({ key, shift, ctrl, meta, alt })!, start: selectionStart, end: selectionEnd })
								: choices.length > 0 && ["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(key)
									? ComposerMessage.PressedMentionKey({ key })
									: (h.props.history ?? []).length > 0 && ((key === "ArrowUp" && (model.draft === "" || recalling(model, h.props.history))) || (key === "ArrowDown" && recalling(model, h.props.history)))
										? ComposerMessage.PressedRecallKey({ direction: key === "ArrowUp" ? "up" : "down" })
									: key === "ArrowUp" && model.draft === "" && h.props.editLast === true
										? ComposerMessage.PressedEditLastKey()
									: key === "Enter" && (meta || ctrl) && !hasContent(model)
										? ComposerMessage.PressedConfirmKey()
									: key === "Enter" && (modSend ? meta || ctrl : !shift)
										? ComposerMessage.SubmittedDraft()
										: key === "Escape" && stop
											? ComposerMessage.PressedStopKey()
											: undefined,
							{ preventDefault: true },
						),
				),
				refusal != null && h.p.key("refusal").attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
				h.div.key("actions").attrs(sx(styles.row)).children(
					// the tools, in a box of their own that a resting collapsible composer puts away
					h.span.key("tools").attrs(sx(styles.tools, collapsible && styles.restingTools)).children(
					(h.props.modes?.length ?? 0) > 1 &&
						h.select
							.attrs({ "aria-label": t(h, "composer.mode"), ...sx(styles.select) })
							.value(modeOf(model, h.props) ?? "")
							.on("change", ({ value }) => ComposerMessage.ChangedMode({ mode: value }))
							.children(...(h.props.modes ?? []).map((m) => h.option.attrs({ value: m.id }).children(m.label))),
					h.props.attachments === true &&
						h.label.key("attach").attrs({ title: t(h, "composer.attachFiles"), ...sx(styles.attach) }).children(
							h.svg
								.attrs({ viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(styles.icon16) })
								.children(
									h.path.attrs({
										d: "m13.5 7.5-5.3 5.3a3.2 3.2 0 0 1-4.5-4.5l5.6-5.6a2.1 2.1 0 0 1 3 3L6.7 11.3a1 1 0 0 1-1.5-1.5l5-5",
										stroke: "currentColor",
										"stroke-width": "1.5",
										"stroke-linecap": "round",
										"stroke-linejoin": "round",
									}),
								),
							// a new picker whenever the attached files change: the ones sent are not still picked in it
							h.input.key(model.files.map((file) => file.id).join(" ") || "attachments")
								.attrs({ type: "file", multiple: "", "aria-label": t(h, "composer.attachFiles"), ...sx(visuallyHidden, styles.file) })
								.on("change", ({ files }) => ComposerMessage.PickedFiles({
									files: incoming(files),
								})),
						),
					h.props.formatting === true && !blocked &&
						h.button.key("formatting")
							.attrs({
								type: "button",
								"aria-label": t(h, "composer.formatting"),
								"aria-pressed": `${model.formatting === true}`,
								title: model.formatting === true ? t(h, "composer.hideFormatting") : t(h, "composer.showFormatting"),
								...sx(styles.tool, model.formatting && styles.toolOn),
							})
							// the field keeps focus and its selection; a key press on the button toggles too
							.on("mousedown", ComposerMessage.ClickedFormatting(), { preventDefault: true })
							.on("click", ({ pointerType }) => (pointerType === "" ? ComposerMessage.ClickedFormatting() : undefined))
							.children(h.span.attrs({ "aria-hidden": "true" }).children(t(h, "composer.aa"))),
					(h.props.shortcuts ?? []).length > 0 && !blocked &&
						Menu(h, {
							key: "shortcuts",
							props: {
								label: t(h, "composer.shortcuts"),
								iconOnly: true,
								icon: "\u26A1\uFE0E",
								emphasis: "ghost",
								size: "sm",
								entries: [
									{ _tag: "Label", label: t(h, "composer.shortcuts") },
									...(h.props.shortcuts ?? []).map((s): MenuEntry => ({ _tag: "Item", value: s.id, label: s.description === undefined ? s.label : `${s.label} · ${s.description}` })),
								],
							},
							onEmit: only({
								RequestedPick: ({ value }) => ComposerMessage.PickedShortcutMenu({ value }),
							}),
						}),
					h.slots.tools,
					h.props.broadcast !== undefined && !blocked &&
						h.label.key("broadcast").attrs(sx(styles.broadcast)).children(
							h.input.attrs({ type: "checkbox", ...sx(styles.broadcastBox) })
								.checked(model.broadcast === true)
								.on("change", ({ checked }) => ComposerMessage.ToggledBroadcast({ checked })),
							h.span.attrs(sx(styles.broadcastLabel)).children(h.props.broadcast),
						),
					),
					h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.reason) }).children(blocked ? h.props.disabledReason ?? "" : null),
					h.span.key("progress").attrs({ role: "status", ...sx(liveRegion.quiet, styles.progress) })
						.children(send?._tag === "Waiting" ? t(h, "composer.waitingToSend") : sending ? h.props.busy === true ? t(h, "composer.queuing") : t(h, "composer.sending") : failed ? t(h, "composer.retryOrRemove") : waiting.length > 0 ? t(h, "composer.uploading") : null),
					h.span.attrs(sx(styles.spacer)),
					h.props.hints !== false && !blocked &&
						KeyHint(h).key("hints").children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.hints) }).children(
							stop
								? h.span.attrs(sx(styles.hint)).children(Kbd(h, "esc", { size: "sm" }), t(h, "composer.toStop"))
								: h.span.attrs(sx(styles.hint)).children(Kbd(h, modSend ? "mod+enter" : "enter", { size: "sm" }), h.props.busy === true ? t(h, "composer.toQueue") : t(h, "composer.toSend")),
							!modSend && h.span.attrs(sx(styles.hint)).children(Kbd(h, "shift+enter", { size: "sm" }), t(h, "composer.newLine")),
						)),
					// one slot: Send, or Stop while the agent runs and nothing is written
					stop
						? h.button.key("send")
							.attrs({ type: "button", "aria-label": t(h, "composer.stop"), title: t(h, "composer.stop"), ...sx(...buttonStyle({ tone: "primary", style: styles.send })) })
							.on("click", ComposerMessage.ClickedStop())
							.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.stopIcon) }))
						: h.span.key("split").attrs(sx(styles.split)).children(h.button.key("send")
							.attrs({
								type: "submit",
								"aria-label": h.props.submitLabel ?? (h.props.busy === true ? t(h, "composer.queue") : t(h, "composer.send")),
								title: h.props.submitLabel ?? (h.props.busy === true ? t(h, "composer.queue") : t(h, "composer.send")),
								...sx(...buttonStyle({ tone: "primary", style: h.props.submitLabel === undefined ? styles.send : styles.sendWords })),
							})
							.disabled(blocked || !(hasContent(model) || quotes.length > 0) || waiting.length > 0)
							.children(
								h.props.submitLabel !== undefined ? h.props.submitLabel : h.svg
									.attrs({ viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(styles.icon16) })
									.children(
										h.path.attrs({
											d: "M8 13V3M3.5 7.5 8 3l4.5 4.5",
											stroke: "currentColor",
											"stroke-width": "1.75",
											"stroke-linecap": "round",
											"stroke-linejoin": "round",
										}),
									),
							),
							(h.props.schedule ?? []).length > 0 && !blocked && Menu(h, {
								key: "schedule",
								props: {
									label: t(h, "composer.scheduleMessage"),
									iconOnly: true,
									icon: "chevron",
									emphasis: "ghost",
									size: "sm",
									align: "end",
									disabled: !hasContent(model),
									entries: [
										{ _tag: "Label", label: t(h, "composer.scheduleMessage") },
										...(h.props.schedule ?? []).map((preset): MenuEntry => ({ _tag: "Item", value: preset.id, label: preset.label })),
										{ _tag: "Separator" },
										{ _tag: "Item", value: "custom", label: t(h, "composer.customTime") },
									],
								},
								onEmit: only({
									RequestedPick: ({ value }) => ComposerMessage.PickedScheduleMenu({ value }),
								}),
							}),
						),
				),
			)
	},
}).pipe(Component.provide(sessionKeptDrafts))

// --- Quoting the conversation

const macLike = () => /mac|iphone|ipad/iu.test(globalThis.navigator?.platform ?? "")

/** Where a quotable selection is: its words as Markdown, and the corner of its last line to put Quote by. */
export type QuoteSelectionEvent =
	| { readonly _tag: "Selected"; readonly markdown: string; readonly x: number; readonly y: number }
	| { readonly _tag: "Cleared" }
	| { readonly _tag: "Quoted"; readonly markdown: string }

const inlineMarkdown = (nodes: ReadonlyArray<Node>): string => nodes.map((node) => {
	if (node.nodeType === 3) return node.textContent ?? ""
	if (!(node instanceof Element)) return ""
	const inner = inlineMarkdown(Array.from(node.childNodes))
	switch (node.tagName.toLowerCase()) {
		case "code": return node.closest("pre") === null ? `\`${inner}\`` : inner
		case "strong": case "b": return inner.trim() === "" ? inner : `**${inner}**`
		case "em": case "i": return inner.trim() === "" ? inner : `_${inner}_`
		case "a": return node.getAttribute("href") === null ? inner : `[${inner}](${node.getAttribute("href")})`
		case "br": return "\n"
		default: return inner
	}
}).join("")

const blockMarkdown = (nodes: ReadonlyArray<Node>): string => {
	const out: Array<string> = []
	let line: Array<Node> = []
	const flush = () => {
		const text = inlineMarkdown(line).trim()
		if (text !== "") out.push(text)
		line = []
	}
	for (const node of nodes) {
		const tag = node instanceof Element ? node.tagName.toLowerCase() : ""
		if (tag === "pre") {
			flush()
			out.push(`\`\`\`\n${(node.textContent ?? "").replace(/\n$/u, "")}\n\`\`\``)
		} else if (tag === "li") {
			flush()
			out.push(`- ${blockMarkdown(Array.from(node.childNodes))}`)
		} else if (["p", "div", "ul", "ol", "blockquote", "h1", "h2", "h3", "h4", "table", "section"].includes(tag)) {
			flush()
			const inner = blockMarkdown(Array.from(node.childNodes))
			if (inner !== "") out.push(tag === "blockquote" ? quoted(inner) : inner)
		} else line.push(node)
	}
	flush()
	// list items stay on adjacent lines; other blocks are paragraphs
	return out.join(nodes.some((n) => n instanceof Element && n.tagName === "LI") ? "\n" : "\n\n")
}

/** What a selection says, as Markdown: code, bold, links and lists kept. */
export const selectionMarkdown = (range: Range): string => blockMarkdown(Array.from(range.cloneContents().childNodes)).trim()

/**
 * Follows the selection under the element it hangs on, inside what can be quoted (elements marked
 * `data-find`, the words people and agents wrote): `Selected` with where to put a Quote button (x from
 * the reading start, y from the top),
 * `Cleared` when it's gone, and `Quoted` on Mod+L, which quotes it without the button.
 *
 *   h.div.onMount(QuoteSelection({}).pipe(Mount.map(quoteMessage)))
 */
export const QuoteSelection = /* @__PURE__ */ Mount.makeStream("Composer.QuoteSelection", { args: {} }, (root: HTMLElement) =>
	Stream.callback<QuoteSelectionEvent>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const doc = root.ownerDocument
				const quotable = (node: Node | null) => {
					const el = node === null ? null : node instanceof Element ? node : node.parentElement
					return el !== null && root.contains(el) && el.closest("[data-find]") !== null
				}
				const current = () => {
					const selection = doc.getSelection()
					if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) return null
					if (!quotable(selection.anchorNode) || !quotable(selection.focusNode)) return null
					const range = selection.getRangeAt(0)
					const markdown = selectionMarkdown(range)
					if (markdown === "") return null
					const rects = range.getClientRects()
					const rect = rects.length === 0 ? range.getBoundingClientRect() : rects[rects.length - 1]!
					const rtl = doc.defaultView?.getComputedStyle(root).direction === "rtl"
					return { markdown, x: rtl ? (doc.defaultView?.innerWidth ?? 0) - rect.left : rect.right, y: rect.bottom }
				}
				let shown = false
				let frame = 0
				const changed = () => {
					if (frame !== 0) return
					frame = requestAnimationFrame(() => {
						frame = 0
						const found = current()
						if (found !== null) {
							shown = true
							Queue.offerUnsafe(queue, { _tag: "Selected", ...found })
						} else if (shown) {
							shown = false
							Queue.offerUnsafe(queue, { _tag: "Cleared" })
						}
					})
				}
				const key = (event: KeyboardEvent) => {
					const mod = macLike() ? event.metaKey : event.ctrlKey
					if (!mod || event.altKey || event.shiftKey || event.key.toLowerCase() !== "l") return
					const found = current()
					if (found === null) return
					event.preventDefault()
					shown = false
					Queue.offerUnsafe(queue, { _tag: "Quoted", markdown: found.markdown })
				}
				doc.addEventListener("selectionchange", changed)
				doc.addEventListener("keydown", key)
				return () => {
					doc.removeEventListener("selectionchange", changed)
					doc.removeEventListener("keydown", key)
					if (frame !== 0) cancelAnimationFrame(frame)
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

/** The small Quote button that follows a selection, at the viewport point `QuoteSelection` gave. */
export const QuoteButton = <M>(h: Html.H<M>, o: { readonly x: number; readonly y: number; readonly quoted: () => M }) =>
	h.div.key("quote-button").attrs(sx(styles.quoteFloat, styles.quoteAt(`${Math.round(o.x)}px`, `${Math.round(o.y + 6)}px`))).children(
		h.button
			.attrs({ type: "button", title: t(h, "composer.quoteKeys", { keys: macLike() ? "⌘L" : "Ctrl+L" }), "aria-keyshortcuts": "Meta+L Control+L", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
			// pressing it must not clear the selection it quotes
			.on("mousedown", () => undefined, { preventDefault: true })
			.on("click", o.quoted())
			.children(t(h, "composer.quote")),
	)
