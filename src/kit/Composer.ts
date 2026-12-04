import { Component, Mount, Subscription, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { touchArea } from "../touch.stylex.ts"
import { Effect, Queue, Schema, Stream } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Actor } from "../domain/Actor.ts"
import { Outcome, refusalOf } from "../domain/Outcome.ts"
import { formatBytes } from "../domain/Upload.ts"
import { buttonStyle } from "../Button.ts"
import { Avatar } from "../Glyph.ts"
import { formatKeys, Kbd } from "../Kbd.ts"
import { ariaShortcut, Menu, type MenuEntry } from "../Menu.ts"
import { sx } from "../Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke } from "../tokens.stylex.ts"
import { emojiMatches, emojiQuery, insertEmoji } from "./Emoji.ts"
import { FileName } from "./FileList.ts"
import { insertMention, mentionMatches, mentionQuery, mentionSegments, mentionsIn, pathMatches, pathsIn } from "./Mention.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { type Received, ReceiveFiles } from "../upload/Receive.ts"
import { iconStroke } from "../IconStroke.ts"
import { ownKeys } from "./PageKeys.ts"

// K-COMPOSER: where a person writes to an agent or a channel. Enter sends, Shift+Enter starts a new
// line. Typing "@" offers the people and agents in `mentionables`, and the files in `paths`; the
// picked name shows as a chip in the text, and `Sent` lists who and which files the message mentions. Attached files show as previews (a thumbnail
// for an image) until the message is sent. While the agent runs (`running`), the send button turns
// into Stop until the person writes again; while it's busy, a message is queued instead (where the
// product queues). When the person can't send (a usage limit, no access), the composer says why
// instead of failing on send.
//
// In a chat, "#" offers the channels in `channels` and ":" offers emoji by name (":tada" → 🎉), Up in
// an empty field asks to edit the person's last message (`RequestedEditLast`), and `Drafted` reports
// the text as it changes, so the app can keep a draft per channel and hand it back as `initialDraft`.
// In a thread, `broadcast` adds a checkbox that sends the reply to the channel too.

/** A file the person attached: plain facts about it, and a preview URL for an image. */
export const ComposerFile = Schema.Struct({
	/** unique within the composer: `Attached.added` pairs it with its `File`, and `Sent.files` names it */
	id: Schema.String,
	name: Schema.String,
	size: Schema.Number,
	type: Schema.String,
	/** an object URL for an image's thumbnail, or null */
	preview: Schema.NullOr(Schema.String),
})
export type ComposerFile = typeof ComposerFile.Type

/** A channel "#" offers: its id, and the name people type. */
export const ComposerChannel = Schema.Struct({ id: Schema.String, name: Schema.String })
export type ComposerChannel = typeof ComposerChannel.Type

/** A file the browser handed over, with its thumbnail URL when it's an image. */
const IncomingFile = Schema.Struct({ file: Schema.instanceOf(File), preview: Schema.NullOr(Schema.String) })

/** A slash command the composer offers when the message starts with "/". */
export const ComposerCommand = Schema.Struct({
	/** typed after the slash: "summarize" */
	name: Schema.String,
	/** what it does, in a few words: "Summarize this thread" */
	description: Schema.optional(Schema.String),
})
export type ComposerCommand = typeof ComposerCommand.Type

export const ComposerMessage = UiSchema.TaggedEnum({
	ChangedDraft: { text: Schema.String, caret: Schema.optional(Schema.NullOr(Schema.Number)), end: Schema.optional(Schema.NullOr(Schema.Number)) },
	MovedCaret: { caret: Schema.NullOr(Schema.Number), end: Schema.optional(Schema.NullOr(Schema.Number)) },
	ChangedMode: { mode: Schema.String },
	SubmittedDraft: {},
	ClickedFormatting: {},
	ClickedFormat: { format: Schema.String },
	PressedFormatKey: { format: Schema.String, start: Schema.NullOr(Schema.Number), end: Schema.NullOr(Schema.Number) },
	PickedScheduleMenu: { value: Schema.String },
	PickedShortcutMenu: { value: Schema.String },
	SettledSubmission: { outcome: Outcome },
	PickedFiles: { files: Schema.Array(IncomingFile) },
	PastedFiles: { files: Schema.Array(IncomingFile) },
	DroppedFiles: { files: Schema.Array(IncomingFile) },
	DraggedFilesIn: {},
	DraggedFilesOut: {},
	ClickedRemoveFile: { index: Schema.Number },
	/** an image's thumbnail couldn't be drawn (a damaged or unsupported file): show its tile instead */
	FailedPreview: { file: Schema.String },
	PressedMentionKey: { key: Schema.String },
	PickedMention: { actor: Schema.String },
	PickedChannel: { name: Schema.String },
	PickedPath: { path: Schema.String },
	PickedEmoji: { emoji: Schema.String },
	PressedEditLastKey: {},
	ToggledBroadcast: { checked: Schema.Boolean },
	PickedCommand: { name: Schema.String },
	ClickedStop: {},
	/** Escape in an empty field while the agent runs */
	PressedStopKey: {},
})

/** What the composer asks of the app. */
export const ComposerEvents = UiSchema.TaggedEnum({
	/** the person sent what they wrote, with the chosen mode; `queued` while the agent is busy */
	Sent: {
		text: Schema.String,
		mode: Schema.NullOr(Schema.String),
		queued: Schema.Boolean,
		request: Schema.optional(Schema.String),
		/** who the message mentions by "@Name", from `mentionables` */
		mentions: Schema.optional(Schema.Array(Actor)),
		/** the files the message names by "@path", from `paths` */
		paths: Schema.optional(Schema.Array(Schema.String)),
		/** the attached files, by the ids `Attached.added` gave their `File`s */
		files: Schema.optional(Schema.Array(ComposerFile)),
		/** the slash command the message starts with, from `commands`: "summarize" */
		command: Schema.optional(Schema.String),
		/** in a thread with `broadcast`: send the reply to the channel too */
		broadcast: Schema.optional(Schema.Boolean),
	},
	/**
	 * The attachments changed: picked, pasted, dropped or removed. `files` is the list now, and
	 * `added` hands over the new `File`s, to upload or keep until `Sent` names them.
	 */
	Attached: {
		names: Schema.Array(Schema.String),
		files: Schema.optional(Schema.Array(ComposerFile)),
		added: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, file: Schema.instanceOf(File) }))),
	},
	/** the person pressed Stop while the agent was running */
	RequestedStop: {},
	/** Up in an empty field: open the person's last message for editing */
	RequestedEditLast: {},
	/** the text changed, by typing, a pick or a send that emptied it: keep it as the draft */
	Drafted: { text: Schema.String },
	/**
	 * With `schedule`: send this later. `preset` is the id of one of `schedule`, or "custom" for a
	 * time the app asks for. The field empties, as on a send.
	 */
	RequestedSchedule: {
		preset: Schema.String,
		text: Schema.String,
		mentions: Schema.optional(Schema.Array(Actor)),
	},
	/** With `shortcuts`: one of them was picked from the lightning-bolt menu */
	PickedShortcut: { id: Schema.String },
})

/** When a message can go later: "Later today at 13:00". The composer adds "Custom time…" itself. */
export const ComposerSchedule = Schema.Struct({ id: Schema.String, label: Schema.String })
export type ComposerSchedule = typeof ComposerSchedule.Type

/** A shortcut the lightning-bolt menu offers: a workflow to run, a form to fill. */
export const ComposerShortcut = Schema.Struct({ id: Schema.String, label: Schema.String, description: Schema.optional(Schema.String) })
export type ComposerShortcut = typeof ComposerShortcut.Type

/** The formatting toolbar's buttons, each writing Markdown around the selection. */
export const ComposerFormat = Schema.Literals(["bold", "italic", "strike", "code", "link", "bullets", "numbers", "quote"])
export type ComposerFormat = typeof ComposerFormat.Type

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
	lineHeight: 1.5,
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
		borderColor: { default: color.lineStrong, ":focus-within": color.controlLine },
		backgroundColor: color.panel,
		boxShadow: {
			default: elevation.card,
			":focus-within": `0 0 0 3px color-mix(in srgb, ${color.fg} 6%, transparent)`,
		},
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.base,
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
		fontWeight: 500,
		pointerEvents: "none",
		backgroundColor: `color-mix(in srgb, ${color.panel} 70%, transparent)`,
	},
	commandName: { fontFamily: font.mono, fontVariantLigatures: "none", fontWeight: 500, whiteSpace: "nowrap" },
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
		backgroundColor: `color-mix(in srgb, ${color.info} 13%, transparent)`,
		boxShadow: `0 0 0 2px color-mix(in srgb, ${color.info} 13%, transparent)`,
	},
	agentChip: {
		backgroundColor: `color-mix(in srgb, ${color.agent} 14%, transparent)`,
		boxShadow: `0 0 0 2px color-mix(in srgb, ${color.agent} 14%, transparent)`,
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
	mentionHead: { paddingInline: space.sm, paddingBlock: space.xs, color: color.faint, fontSize: font.xs, fontWeight: 500 },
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
	optionName: { flexGrow: 1, minWidth: 0, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	optionKind: { color: color.faint, fontSize: font.xs },
	optionPath: { fontFamily: font.mono, fontSize: font.sm, fontWeight: 400 },
	optionGlyph: { display: "grid", placeItems: "center", flexShrink: 0, width: 22, height: 22, color: color.muted, fontSize: 16, lineHeight: 1 },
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
	select: {
		appearance: "none",
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInlineStart: space.sm,
		paddingInlineEnd: 24,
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
		outline: { default: "none", ":focus-within": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
		// a finger gets 44px around the small round button
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	attachDisabled: { opacity: 0.5, cursor: "not-allowed", pointerEvents: "none" },
	file: { position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden", clipPath: "inset(50%)" },
	icon16: { display: "block", width: 16, height: 16 },
	// attachments sit above the text as small cards: a thumbnail for an image, a tile for the rest
	files: { display: "flex", flexWrap: "wrap", gap: space.sm, margin: 0, padding: `${space.xs} ${space.xs} 0`, listStyle: "none" },
	fileCard: {
		position: "relative",
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		maxWidth: 220,
		height: 48,
		paddingInlineStart: 4,
		paddingInlineEnd: space.md,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.raised,
	},
	thumb: { display: "block", flexShrink: 0, width: 40, height: 40, borderRadius: `calc(${corner.card} - 4px)`, objectFit: "cover", backgroundColor: color.hover },
	fileTile: { display: "grid", placeItems: "center", flexShrink: 0, width: 40, height: 40, borderRadius: `calc(${corner.card} - 4px)`, backgroundColor: color.panel,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, color: color.muted, fontSize: 10, fontWeight: 600, letterSpacing: "0.02em" },
	fileText: { display: "flex", flexDirection: "column", minWidth: 0, lineHeight: 1.3 },
	fileName: { fontSize: font.xs, fontWeight: 500, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	fileMeta: { fontSize: font.xs, color: color.faint },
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
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 1,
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
		opacity: { default: 1, ":disabled": 0.3 },
	},
	stopIcon: { display: "block", width: 10, height: 10, borderRadius: `calc(${corner.tag} - 4px)`, backgroundColor: "currentColor" },
	// Send and its schedule menu read as one control
	split: { display: "inline-flex", alignItems: "center", gap: 2, flexShrink: 0 },
	formatBar: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: 2,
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
		lineHeight: 1,
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform, background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	toolOn: { backgroundColor: color.selected, color: color.fg },
	toolBold: { fontWeight: 700 },
	toolItalic: { fontStyle: "italic", fontFamily: "Georgia, serif" },
	toolStrike: { textDecorationLine: "line-through" },
})

type ComposerProps = {
	readonly agentId?: string | undefined
	readonly label: string
	readonly placeholder?: string | undefined
	readonly busy?: boolean | undefined
	readonly running?: boolean | undefined
	readonly disabledReason?: string | null | undefined
	readonly mentionables?: ReadonlyArray<Actor> | undefined
	readonly paths?: ReadonlyArray<string> | undefined
	readonly commands?: ReadonlyArray<ComposerCommand> | undefined
	readonly attachments?: boolean | undefined
	readonly channels?: ReadonlyArray<ComposerChannel> | undefined
	readonly emoji?: boolean | undefined
	readonly broadcast?: string | undefined
	readonly schedule?: ReadonlyArray<ComposerSchedule> | undefined
}

const ComposerModel = Schema.Struct({
	draft: Schema.String,
	caret: Schema.optional(Schema.NullOr(Schema.Number)),
	/** where the selection ends; the caret when nothing is selected */
	end: Schema.optional(Schema.NullOr(Schema.Number)),
	/** the formatting toolbar shows */
	formatting: Schema.optional(Schema.Boolean),
	mode: Schema.NullOr(Schema.String),
	files: Schema.Array(ComposerFile),
	/** the highlighted typeahead choice; null when the person dismissed it for this query */
	mention: Schema.optional(Schema.NullOr(Schema.Number)),
	/** how many files were ever attached, for the next file's id */
	fileSequence: Schema.optional(Schema.Number),
	/** files are being dragged over the composer */
	dropping: Schema.optional(Schema.Boolean),
	/** the thread reply goes to the channel too */
	broadcast: Schema.optional(Schema.Boolean),
	submission: Schema.optional(Schema.Struct({
		nonce: Schema.String,
		sequence: Schema.Number,
		request: Schema.NullOr(Schema.String),
		refusal: Schema.NullOr(Schema.String),
		accepted: Schema.NullOr(Schema.String),
	})),
})
type ComposerModel = typeof ComposerModel.Type

const Draft = Html.ref("Composer.draft", "textarea")
const FocusDraft = Mount.make("Composer.FocusDraft", { args: { focus: Schema.Boolean } }, (node: HTMLTextAreaElement, args) =>
	Effect.sync(() => {
		if (args.focus) node.focus({ preventScroll: true })
	}).pipe(Effect.as(Component.noop)),
)

/** Anchors the typeahead to the field through the CSSOM (anchor names are per instance). */
const AnchorTo = Mount.makeStream("Composer.AnchorTo", { args: { anchor: Schema.String } }, (node: HTMLElement, args) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const anchor = document.getElementById(args.anchor)
				if (anchor === null) return () => {}
				if (CSS.supports("anchor-name: --a")) {
					const name = `--${args.anchor.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}`
					anchor.style.setProperty("anchor-name", name)
					node.style.setProperty("position-anchor", name)
					return () => anchor.style.removeProperty("anchor-name")
				}
				const rect = anchor.getBoundingClientRect()
				node.style.setProperty("left", `${rect.left}px`)
				node.style.setProperty("bottom", `${window.innerHeight - rect.top + 6}px`)
				return () => {}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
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
const ReleasePreview = Mount.makeStream("Composer.ReleasePreview", { args: { url: Schema.String } }, (_node: HTMLImageElement, args) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(Effect.void, () =>
			Effect.sync(() => {
				if (args.url.startsWith("blob:")) URL.revokeObjectURL(args.url)
			}),
		),
	),
)

const FORMAT_MARKS: Partial<Record<ComposerFormat, string>> = { bold: "**", italic: "_", strike: "~~", code: "`" }
const LINE_MARKS: Partial<Record<ComposerFormat, (i: number) => string>> = { bullets: () => "- ", numbers: (i) => `${i + 1}. `, quote: () => "> " }
const LINE_PATTERN: Partial<Record<ComposerFormat, RegExp>> = { bullets: /^- /u, numbers: /^\d+\. /u, quote: /^> /u }

/**
 * The draft with Markdown for `format` around the selection `start`–`end`, and the selection after:
 * the same words inside the marks, or the caret between them. Marks already around the selection
 * come off instead; a list or a quote prefixes (or unprefixes) every line the selection touches. A
 * link puts the words in brackets and selects the address to type.
 */
export const applyFormat = (draft: string, start: number, end: number, format: ComposerFormat) => {
	const from = Math.max(0, Math.min(start, end, draft.length))
	const to = Math.min(Math.max(start, end), draft.length)
	const picked = draft.slice(from, to)
	const mark = FORMAT_MARKS[format]
	if (mark !== undefined) {
		const n = mark.length
		if (draft.slice(from - n, from) === mark && draft.slice(to, to + n) === mark) {
			return { text: draft.slice(0, from - n) + picked + draft.slice(to + n), start: from - n, end: to - n }
		}
		return { text: draft.slice(0, from) + mark + picked + mark + draft.slice(to), start: from + n, end: to + n }
	}
	if (format === "link") {
		const words = picked === "" ? "link" : picked
		const address = "https://"
		const text = `${draft.slice(0, from)}[${words}](${address})${draft.slice(to)}`
		const at = from + words.length + 3
		return { text, start: at, end: at + address.length }
	}
	const prefix = LINE_MARKS[format]!
	const pattern = LINE_PATTERN[format]!
	const lineStart = draft.lastIndexOf("\n", from - 1) + 1
	const next = draft.indexOf("\n", to)
	const lineEnd = next === -1 ? draft.length : next
	const lines = draft.slice(lineStart, lineEnd).split("\n")
	const off = lines.every((line) => pattern.test(line))
	const changed = lines.map((line, i) => (off ? line.replace(pattern, "") : prefix(i) + line)).join("\n")
	const text = draft.slice(0, lineStart) + changed + draft.slice(lineEnd)
	const moved = text.length - draft.length
	return picked === ""
		? { text, start: Math.max(lineStart, from + moved), end: Math.max(lineStart, from + moved) }
		: { text, start: lineStart, end: lineEnd + moved }
}

const initializeSubmission = () => ({ nonce: makeRequestNonce(), sequence: 0, request: null, refusal: null, accepted: null })
const isSending = (model: ComposerModel) => model.submission?.request != null
/** Something to send: words, or files on their own. */
const hasContent = (model: ComposerModel) => model.draft.trim() !== "" || model.files.length > 0
const canSubmit = (model: ComposerModel, props: ComposerProps) =>
	(props.disabledReason ?? null) === null && !isSending(model) && hasContent(model)
/** Stop shows in the send button's place while the agent runs and there's nothing to send. */
const showsStop = (model: ComposerModel, props: ComposerProps) =>
	props.running === true && !hasContent(model) && !isSending(model)

/** Puts "/name " in place of the "/partial" before the caret. */
const insertCommand = (draft: string, caret: number | null | undefined, command: ComposerCommand) => {
	const at = caret ?? draft.length
	const rest = draft.slice(at).replace(/^\S*/u, "").replace(/^ /u, "")
	const text = `/${command.name} ${rest}`
	return { text, caret: command.name.length + 2 }
}

/** The typeahead's choices at the caret, or none when it's closed or dismissed. */
const mentionChoices = (model: ComposerModel, props: ComposerProps) => {
	if (model.mention === null || (props.mentionables ?? []).length === 0) return []
	const query = mentionQuery(model.draft, model.caret)
	return query === null ? [] : mentionMatches(props.mentionables ?? [], query)
}

/** The files "@" offers at the caret, when no person or agent matches. */
const pathChoices = (model: ComposerModel, props: ComposerProps) => {
	if (model.mention === null || (props.paths ?? []).length === 0) return []
	const query = mentionQuery(model.draft, model.caret)
	return query === null ? [] : pathMatches(props.paths ?? [], query)
}

/** A path as the mention helpers read it: a name to put after "@". */
const pathActor = (path: string): Actor => ({ id: `path:${path}`, name: path, kind: "system" })

/** The "#query" just before the caret, or null. */
const channelQuery = (draft: string, caret?: number | null) =>
	/(?:^|\s)#([\p{L}\p{N}_-]*)$/u.exec(draft.slice(0, caret ?? draft.length))?.[1] ?? null

/** The channels "#" offers at the caret: names that start with what's typed, then names that hold it. */
const channelChoices = (model: ComposerModel, props: ComposerProps): ReadonlyArray<ComposerChannel> => {
	const channels = props.channels ?? []
	if (model.mention === null || channels.length === 0) return []
	const query = channelQuery(model.draft, model.caret)
	if (query === null) return []
	const q = query.toLowerCase()
	return [...channels.filter((c) => c.name.toLowerCase().startsWith(q)), ...channels.filter((c) => !c.name.toLowerCase().startsWith(q) && c.name.toLowerCase().includes(q))].slice(0, 6)
}

/** The emoji ":" offers at the caret. */
const emojiChoices = (model: ComposerModel, props: ComposerProps) => {
	if (model.mention === null || props.emoji !== true) return []
	const query = emojiQuery(model.draft, model.caret)
	return query === null ? [] : emojiMatches(query, 6)
}

/** The draft with "#query" before the caret replaced by "#name ". */
const insertChannel = (draft: string, caret: number | null | undefined, name: string) => {
	const at = Math.min(caret ?? draft.length, draft.length)
	const before = draft.slice(0, at).replace(/#([\p{L}\p{N}_-]*)$/u, `#${name} `)
	const after = draft.slice(at)
	return { text: before + (after.startsWith(" ") ? after.slice(1) : after), caret: before.length }
}

type Typeahead =
	| { readonly kind: "command"; readonly items: ReadonlyArray<ComposerCommand> }
	| { readonly kind: "mention"; readonly items: ReadonlyArray<Actor> }
	| { readonly kind: "path"; readonly items: ReadonlyArray<string> }
	| { readonly kind: "channel"; readonly items: ReadonlyArray<ComposerChannel> }
	| { readonly kind: "emoji"; readonly items: ReadonlyArray<{ readonly emoji: string; readonly name: string }> }

/** What the typeahead offers at the caret: commands, people, channels or emoji, whichever is being typed. */
const typeahead = (model: ComposerModel, props: ComposerProps): Typeahead | null => {
	const commands = commandChoices(model, props)
	if (commands.length > 0) return { kind: "command", items: commands }
	const mentions = mentionChoices(model, props)
	if (mentions.length > 0) return { kind: "mention", items: mentions }
	const paths = pathChoices(model, props)
	if (paths.length > 0) return { kind: "path", items: paths }
	const channels = channelChoices(model, props)
	if (channels.length > 0) return { kind: "channel", items: channels }
	const emoji = emojiChoices(model, props)
	if (emoji.length > 0) return { kind: "emoji", items: emoji }
	return null
}

/** The draft after picking the typeahead's `index`th choice. */
const pickChoice = (model: ComposerModel, choices: Typeahead, index: number) => {
	switch (choices.kind) {
		case "command":
			return insertCommand(model.draft, model.caret, choices.items[index]!)
		case "mention":
			return insertMention(model.draft, model.caret, choices.items[index]!)
		case "path":
			return insertMention(model.draft, model.caret, pathActor(choices.items[index]!))
		case "channel":
			return insertChannel(model.draft, model.caret, choices.items[index]!.name)
		case "emoji":
			return insertEmoji(model.draft, model.caret, choices.items[index]!.emoji)
	}
}

/** The slash commands that match what's typed, while the caret is still in a leading "/word". */
const commandChoices = (model: ComposerModel, props: ComposerProps): ReadonlyArray<ComposerCommand> => {
	const commands = props.commands ?? []
	if (model.mention === null || commands.length === 0) return []
	const caret = model.caret ?? model.draft.length
	const typed = /^\/([^\s/]*)$/u.exec(model.draft.slice(0, caret))
	if (typed === null) return []
	const query = typed[1]!.toLowerCase()
	return commands.filter((c) => c.name.toLowerCase().startsWith(query)).slice(0, 8)
}

/** The command a message starts with, when it names one of `commands`. */
const commandIn = (text: string, commands: ReadonlyArray<ComposerCommand>) => {
	const name = /^\/([^\s/]+)/u.exec(text)?.[1]
	return name === undefined ? undefined : commands.find((c) => c.name === name)?.name
}

const fileSize = (bytes: number) => formatBytes(bytes)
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
		event: ComposerEvents.Attached({
			names: all.map((f) => f.name),
			files: all,
			added: added.map(({ id, file }) => ({ id, file })),
		}),
	}
}

const formatTools: ReadonlyArray<{ readonly format: ComposerFormat; readonly label: string; readonly keys?: string }> = [
	{ format: "bold", label: "Bold", keys: "mod+b" },
	{ format: "italic", label: "Italic", keys: "mod+i" },
	{ format: "strike", label: "Strikethrough", keys: "mod+shift+x" },
	{ format: "code", label: "Code", keys: "mod+e" },
	{ format: "link", label: "Link" },
	{ format: "bullets", label: "Bulleted list" },
	{ format: "numbers", label: "Numbered list" },
	{ format: "quote", label: "Quote" },
]

/** The format a key press asks for in the field: Mod+B, Mod+I, Mod+Shift+X, Mod+E. */
const formatKey = (press: { readonly key: string; readonly meta: boolean; readonly ctrl: boolean; readonly shift: boolean; readonly alt: boolean }): ComposerFormat | undefined => {
	if (!(press.meta || press.ctrl) || press.alt) return undefined
	const key = press.key.toLowerCase()
	if (press.shift) return key === "x" ? "strike" : undefined
	return key === "b" ? "bold" : key === "i" ? "italic" : key === "e" ? "code" : undefined
}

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

const ComposerSnapshot = Schema.Struct({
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
			refusal: model.submission?.refusal ?? undefined,
			mentionable: props.mentionables === undefined ? undefined : props.mentionables.map((a) => a.name),
		}),
	},
	actions: {
		ChangedDraft: {
			description: 'Write the message (replaces the draft). Mention someone with "@Name" (see mentionable)',
			enabled: (model, props) => (props.disabledReason ?? null) === null && !isSending(model),
		},
		SubmittedDraft: {
			description: "Send the draft",
			enabled: canSubmit,
			settled: (model) => !isSending(model),
		},
	},
})

const ComposerDef = Html.component({
	name: "Composer",
	props: Schema.Struct({
		/** the id agents see this composer by; derived from `label` when left out */
		agentId: Schema.optional(Schema.String),
		/** puts the cursor in the field when it appears: a screen whose only job is to write */
		autoFocus: Schema.optional(Schema.Boolean),
		/** the field's accessible name: "Message the agent" */
		label: Schema.String,
		/** hint text in the empty field; "Write a message…" when left out */
		placeholder: Schema.optional(Schema.String),
		/** the agent is working: sending queues the message */
		busy: Schema.optional(Schema.Boolean),
		/** the agent is running a reply: with nothing written, the send button is Stop */
		running: Schema.optional(Schema.Boolean),
		/** why the person can't send right now ("You've used this week's limit"), or null */
		disabledReason: Schema.optional(Schema.NullOr(Schema.String)),
		/** modes or models to pick from ("Agent", "Ask"); the first is the default */
		modes: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String }))),
		/** let the person attach files */
		attachments: Schema.optional(Schema.Boolean),
		/** with `attachments`: files dropped or pasted anywhere on the page attach here, as in a chat that is the whole page */
		dropAnywhere: Schema.optional(Schema.Boolean),
		/** who "@" offers: the channel's members and agents */
		mentionables: Schema.optional(Schema.Array(Actor)),
		/** files "@" offers too, by path ("src/app/routes.ts"): a coding agent's repository; `Sent.paths` names the ones used */
		paths: Schema.optional(Schema.Array(Schema.String)),
		/** what "/" offers at the start of a message; `Sent.command` names the one used */
		commands: Schema.optional(Schema.Array(ComposerCommand)),
		/** what "#" offers: the channels a message can link to */
		channels: Schema.optional(Schema.Array(ComposerChannel)),
		/** Up in an empty field asks to edit the last message (`RequestedEditLast`) */
		editLast: Schema.optional(Schema.Boolean),
		/** ":" offers emoji by name */
		emoji: Schema.optional(Schema.Boolean),
		/** the text the field starts with: the draft the app kept from `Drafted` (read once, as it mounts) */
		initialDraft: Schema.optional(Schema.String),
		/** in a thread: the label of a checkbox that sends the reply to the channel too, "Also send to #general" */
		broadcast: Schema.optional(Schema.String),
		/** when a message can go later: Send gets a menu beside it with these and "Custom time…" (`RequestedSchedule`) */
		schedule: Schema.optional(Schema.Array(ComposerSchedule)),
		/** an "Aa" button that shows a formatting toolbar; Mod+B, Mod+I, Mod+Shift+X and Mod+Shift+C work either way */
		formatting: Schema.optional(Schema.Boolean),
		/** workflows and forms a lightning-bolt menu offers (`PickedShortcut`) */
		shortcuts: Schema.optional(Schema.Array(ComposerShortcut)),
		/** show the keyboard hints beside the send button (on by default where there's room) */
		hints: Schema.optional(Schema.Boolean),
		/**
		 * the key that sends: Enter (a chat), or Mod+Enter where messages run to paragraphs (an email, a
		 * support reply), so Enter starts a new line; Enter by default
		 */
		send: Schema.optional(Schema.Literals(["enter", "mod+enter"])),
		/**
		 * The app's answer to the latest send (`Sent.request`). Pass null on the first mount to keep the
		 * draft until the app accepts it; a refusal keeps the draft and shows the reason.
		 */
		outcome: Schema.optional(Schema.NullOr(Outcome)),
	}),
	model: ComposerModel,
	message: ComposerMessage,
	events: ComposerEvents,
	/** `tools`: controls beside the attach button, such as a model picker, a mic or a context meter */
	slots: ["tools"],
	restore: (model, props) => ({
		...model,
		// object URLs don't outlive the page
		files: model.files.map((file) => ({ ...file, preview: null })),
		dropping: false,
		submission: props.outcome === undefined ? undefined : initializeSubmission(),
	}),
})

/** Markdown for `format` around `start`–`end`, with the same words selected after. */
const formatted = (format: string, start: number, end: number) => ComposerDef.update(($) => {
	const known = ComposerFormat.literals.find((f) => f === format)
	if (known === undefined || isSending($.model) || ($.props.disabledReason ?? null) !== null) return $.model
	const next = applyFormat($.model.draft, start, end, known)
	return $.evolve({ draft: next.text, caret: next.start, end: next.end, mention: null })
		.emit(ComposerEvents.Drafted({ text: next.text }))
		.run(HtmlCommand.focus(Draft, silent))
		.run(HtmlCommand.select(Draft, silent, { start: next.start, end: next.end }))
})

export const Composer = ComposerDef.make({
	init: ($) => ({
		draft: $.props.initialDraft ?? "",
		caret: null,
		mode: $.props.modes?.[0]?.id ?? null,
		files: [],
		mention: 0,
		submission: $.props.outcome === undefined ? undefined : initializeSubmission(),
	}),
	subscriptions: ($) => {
		const outcome = $.props.outcome
		return [
			ComposerAgent($),
			outcome != null && outcome._tag !== "Pending" && outcome.request === $.model.submission?.request &&
				Subscription.make("composer-submission", outcome.request, () =>
					Stream.make(ComposerMessage.SettledSubmission({ outcome })),
				),
		]
	},
	update: {
		ChangedDraft: ($, { text, caret, end }) =>
			isSending($.model) ? $.model : $.evolve({ draft: text, caret: caret ?? null, end: end ?? caret ?? null, mention: 0 }).emit(ComposerEvents.Drafted({ text })),
		ClickedFormatting: ($) => $.evolve({ formatting: $.model.formatting !== true }),
		ClickedFormat: ($, { format }) =>
			$.combine(formatted(format, $.model.caret ?? $.model.draft.length, $.model.end ?? $.model.caret ?? $.model.draft.length)),
		PressedFormatKey: ($, { format, start, end }) =>
			$.combine(formatted(format, start ?? $.model.caret ?? $.model.draft.length, end ?? start ?? $.model.end ?? $.model.draft.length)),
		PickedScheduleMenu: ($, { value }) => {
			if ($.props.schedule === undefined || !canSubmit($.model, $.props)) return $.model
			const text = $.model.draft.trim()
			const mentions = $.props.mentionables === undefined ? undefined : [...mentionsIn(text, $.props.mentionables)]
			return $.evolve({ draft: "", caret: null, end: null, files: [], broadcast: false })
				.emit(ComposerEvents.RequestedSchedule({ preset: value, text, ...(mentions === undefined ? {} : { mentions }) }))
				.emit(ComposerEvents.Drafted({ text: "" }))
				.run(HtmlCommand.focus(Draft, silent))
		},
		PickedShortcutMenu: ($, { value }) =>
			($.props.shortcuts ?? []).some((s) => s.id === value) ? $.emit(ComposerEvents.PickedShortcut({ id: value })) : $.model,
		PressedEditLastKey: ($) => $.model.draft === "" && !isSending($.model) ? $.emit(ComposerEvents.RequestedEditLast()) : $.model,
		ToggledBroadcast: ($, { checked }) => $.evolve({ broadcast: checked }),
		PickedPath: ($, { path }) => {
			if (isSending($.model) || !($.props.paths ?? []).includes(path)) return $.model
			const next = insertMention($.model.draft, $.model.caret, pathActor(path))
			return $.evolve({ draft: next.text, caret: next.caret, mention: 0 })
				.emit(ComposerEvents.Drafted({ text: next.text }))
				.run(HtmlCommand.focus(Draft, silent))
				.run(HtmlCommand.select(Draft, silent, { start: next.caret }))
		},
		PickedChannel: ($, { name }) => {
			if (isSending($.model)) return $.model
			const next = insertChannel($.model.draft, $.model.caret, name)
			return $.evolve({ draft: next.text, caret: next.caret, mention: 0 })
				.emit(ComposerEvents.Drafted({ text: next.text }))
				.run(HtmlCommand.focus(Draft, silent))
				.run(HtmlCommand.select(Draft, silent, { start: next.caret }))
		},
		PickedEmoji: ($, { emoji }) => {
			if (isSending($.model)) return $.model
			const next = insertEmoji($.model.draft, $.model.caret, emoji)
			return $.evolve({ draft: next.text, caret: next.caret, mention: 0 })
				.emit(ComposerEvents.Drafted({ text: next.text }))
				.run(HtmlCommand.focus(Draft, silent))
				.run(HtmlCommand.select(Draft, silent, { start: next.caret }))
		},
		MovedCaret: ($, { caret, end }) =>
			$.model.caret === caret && ($.model.end ?? caret) === (end ?? caret) ? $.model : $.evolve({ caret, end: end ?? caret }),
		ChangedMode: ($, { mode }) => isSending($.model) ? $.model : $.evolve({ mode }),
		PickedFiles: ($, { files }) => {
			if (isSending($.model) || $.props.attachments !== true || files.length === 0) return $.model
			const { fields, event } = addFiles($, files)
			return $.evolve(fields).emit(event)
		},
		PastedFiles: ($, { files }) => {
			if (isSending($.model) || $.props.attachments !== true || files.length === 0) return $.model
			const { fields, event } = addFiles($, files)
			return $.evolve(fields).emit(event)
		},
		DroppedFiles: ($, { files }) => {
			if (isSending($.model) || $.props.attachments !== true || files.length === 0) return $.evolve({ dropping: false })
			const { fields, event } = addFiles($, files)
			return $.evolve(fields).emit(event).run(HtmlCommand.focus(Draft, silent))
		},
		DraggedFilesIn: ($) => (isSending($.model) || $.model.dropping === true ? $.model : $.evolve({ dropping: true })),
		DraggedFilesOut: ($) => ($.model.dropping === true ? $.evolve({ dropping: false }) : $.model),
		FailedPreview: ($, { file }) =>
			$.evolve({ files: (files) => files.map((f) => (f.id === file ? { ...f, preview: null } : f)) }),
		ClickedRemoveFile: ($, { index }) => {
			if (isSending($.model) || index < 0 || index >= $.model.files.length) return $.model
			const files = $.model.files.filter((_, i) => i !== index)
			return $.evolve({ files })
				.emit(ComposerEvents.Attached({ names: files.map((f) => f.name), files, added: [] }))
				.run(HtmlCommand.focus(Draft, silent))
		},
		PressedMentionKey: ($, { key }) => {
			const choices = typeahead($.model, $.props)
			if (choices === null) return $.model
			const count = choices.items.length
			const index = Math.min($.model.mention ?? 0, count - 1)
			if (key === "ArrowDown" || key === "ArrowUp") {
				return $.evolve({ mention: (index + (key === "ArrowDown" ? 1 : -1) + count) % count })
			}
			if (key === "Escape") return $.evolve({ mention: null })
			const next = pickChoice($.model, choices, index)
			return $.evolve({ draft: next.text, caret: next.caret, mention: 0 })
				.emit(ComposerEvents.Drafted({ text: next.text }))
				.run(HtmlCommand.select(Draft, silent, { start: next.caret }))
		},
		PickedCommand: ($, { name }) => {
			const command = ($.props.commands ?? []).find((c) => c.name === name)
			if (command === undefined || isSending($.model)) return $.model
			const next = insertCommand($.model.draft, $.model.caret, command)
			return $.evolve({ draft: next.text, caret: next.caret, mention: 0 })
				.run(HtmlCommand.focus(Draft, silent))
				.run(HtmlCommand.select(Draft, silent, { start: next.caret }))
		},
		PressedStopKey: ($) => (showsStop($.model, $.props) ? $.emit(ComposerEvents.RequestedStop()) : $.model),
		PickedMention: ($, { actor }) => {
			const who = ($.props.mentionables ?? []).find((a) => a.id === actor)
			if (who === undefined || isSending($.model)) return $.model
			const next = insertMention($.model.draft, $.model.caret, who)
			return $.evolve({ draft: next.text, caret: next.caret, mention: 0 })
				.run(HtmlCommand.focus(Draft, silent))
				.run(HtmlCommand.select(Draft, silent, { start: next.caret }))
		},
		ClickedStop: ($) => $.props.running === true ? $.emit(ComposerEvents.RequestedStop()) : $.model,
		// The field is controlled and messages arrive in order, so every key typed before Enter or Send
		// is in the draft by now, however slowly the device delivers them
		SubmittedDraft: ($) => {
			if (!canSubmit($.model, $.props)) return $.model
			const { draft, mode, submission, files } = $.model
			const text = draft.trim()
			const mentions = $.props.mentionables === undefined ? undefined : [...mentionsIn(text, $.props.mentionables)]
			const paths = $.props.paths === undefined ? undefined : [...pathsIn(text, $.props.paths)]
			const command = commandIn(text, $.props.commands ?? [])
			const sent = {
				text,
				mode,
				queued: $.props.busy === true,
				...(mentions === undefined ? {} : { mentions }),
				...(paths === undefined ? {} : { paths }),
				...(files.length === 0 ? {} : { files }),
				...(command === undefined ? {} : { command }),
				...($.props.broadcast === undefined ? {} : { broadcast: $.model.broadcast === true }),
			}
			if (submission === undefined) {
				return $.evolve({ draft: "", caret: null, files: [], broadcast: false })
					.emit(ComposerEvents.Sent(sent))
					.emit(ComposerEvents.Drafted({ text: "" }))
			}
			const request = `${submission.nonce}.${submission.sequence}`
			return $.evolve({
				submission: { ...submission, sequence: submission.sequence + 1, request, refusal: null },
			}).emit(ComposerEvents.Sent({ ...sent, request }))
		},
		SettledSubmission: ($, { outcome }) => {
			const { submission } = $.model
			if (outcome._tag === "Pending" || submission?.request !== outcome.request) return $.model
			const settled = { ...submission, request: null, refusal: refusalOf(outcome) }
			return outcome._tag === "Accepted"
				? $.evolve({ draft: "", caret: null, files: [], broadcast: false, submission: { ...settled, accepted: outcome.request } })
					.emit(ComposerEvents.Drafted({ text: "" }))
				: $.evolve({ submission: settled })
		},
	},
	view: (h, model) => {
		const blocked = (h.props.disabledReason ?? null) !== null
		const modSend = h.props.send === "mod+enter"
		const sending = isSending(model)
		const refusal = model.submission?.refusal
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
		const paths = h.props.paths ?? []
		// only the paths the draft names become chips: a whole repository is too many to match against
		const named = paths.length === 0 ? [] : pathsIn(model.draft, paths).map(pathActor)
		const chipped = named.length === 0 ? mentionables : [...mentionables, ...named]
		const segments = chipped.length === 0 ? [] : mentionSegments(model.draft, chipped)
		const hasChips = segments.some((s) => s._tag === "Mention")
		const suggests = mentionables.length > 0 || paths.length > 0 || (h.props.commands ?? []).length > 0 || (h.props.channels ?? []).length > 0 || h.props.emoji === true
		const heading = ahead === null ? "" : { command: "Commands", mention: "Mention", path: "Files", channel: "Channels", emoji: "Emoji" }[ahead.kind]
		const accepts = h.props.attachments === true && !blocked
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
			.attrs({ "aria-label": h.props.label, ...ownKeys, ...sx(styles.composer, model.dropping === true && styles.dropping) })
			.on("submit", ComposerMessage.SubmittedDraft())
		// files come in three ways: the picker, a paste, and a drop on the composer
		const receiving = accepts
			? form.onMount(ReceiveFiles({ page: h.props.dropAnywhere === true, disabled: sending }).pipe(Mount.map(receivedMessage)))
			: form
		return receiving
			.children(
				model.dropping === true && h.div.key("drop").attrs({ "aria-hidden": "true", ...sx(styles.dropHint) }).children("Drop to attach"),
				choices.length > 0 &&
					h.div.key("mentions").attrs(sx(styles.mentions)).popover("manual", true).onMount(AnchorTo({ anchor: fieldId })).children(
						h.div.attrs({ "aria-hidden": "true", ...sx(styles.mentionHead) }).children(heading),
						h.div.attrs({ id: listId, role: "listbox", "aria-label": ahead?.kind === "mention" ? "People and agents" : ahead?.kind === "path" ? "Files" : heading }).children(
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
										h.span.attrs(sx(styles.optionKind)).children(a.kind === "person" ? "" : "Agent"),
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
						h.div.attrs({ "aria-hidden": "true", ...sx(styles.mentionFoot) }).children(
							h.span.attrs(sx(styles.hint)).children(Kbd(h, ["up"], { size: "sm" }), Kbd(h, ["down"], { size: "sm" }), "to choose"),
							h.span.attrs(sx(styles.hint)).children(Kbd(h, "enter", { size: "sm" }), "to pick"),
							h.span.attrs(sx(styles.hint)).children(Kbd(h, "esc", { size: "sm" }), "to dismiss"),
						),
					),
				model.files.length > 0 &&
					h.ul.key("files").attrs({ "aria-label": "Attached files", ...sx(styles.files) }).children(
						...model.files.map((file, i) =>
							h.li.key(file.id).attrs({ title: file.name, ...sx(styles.fileCard, stylex.defaultMarker()) }).children(
								file.preview !== null
									? h.img
										.attrs({ src: file.preview, alt: "", width: "40", height: "40", ...sx(styles.thumb) })
										.on("error", () => ComposerMessage.FailedPreview({ file: file.id }))
										.onMount(ReleasePreview({ url: file.preview }))
									: h.span.attrs({ "aria-hidden": "true", ...sx(styles.fileTile) }).children(extensionOf(file.name)),
								h.span.attrs(sx(styles.fileText)).children(
									FileName(h, file.name, styles.fileName),
									h.span.attrs(sx(styles.fileMeta)).children(fileSize(file.size)),
								),
								!sending && h.button
									.attrs({ type: "button", "aria-label": `Remove ${file.name}`, title: "Remove", ...sx(styles.remove) })
									.on("click", ComposerMessage.ClickedRemoveFile({ index: i }))
									.children(h.svg.attrs({ viewBox: "0 0 10 10", width: "10", height: "10", "aria-hidden": "true" }).children(
										h.path.attrs({ d: "M2.5 2.5l5 5M7.5 2.5l-5 5", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", ...sx(iconStroke.w150) }),
									)),
							),
						),
					),
				h.props.formatting === true && model.formatting === true && !blocked &&
					h.div.key("format").attrs({ role: "toolbar", "aria-label": "Formatting", ...sx(styles.formatBar) }).children(
						...formatTools.map((tool, i) => [
							(i === 4 || i === 5) && h.span.key(`sep${i}`).attrs({ "aria-hidden": "true", ...sx(styles.formatSep) }),
							h.button.key(tool.format)
								.attrs({
									type: "button",
									"aria-label": tool.label,
									title: tool.keys === undefined ? tool.label : `${tool.label} (${formatKeys(tool.keys)})`,
									"aria-keyshortcuts": tool.keys === undefined ? undefined : ariaShortcut(tool.keys),
									...sx(styles.tool, tool.format === "bold" && styles.toolBold, tool.format === "italic" && styles.toolItalic, tool.format === "strike" && styles.toolStrike),
								})
								.disabled(sending)
								// the field keeps focus and its selection
								.on("mousedown", ComposerMessage.ClickedFormat({ format: tool.format }), { preventDefault: true })
								.on("click", ({ pointerType }) => pointerType === "" ? ComposerMessage.ClickedFormat({ format: tool.format }) : undefined)
								.children(toolIcons[tool.format] !== undefined
									? ToolIcon(h, toolIcons[tool.format]!)
									: h.span.attrs({ "aria-hidden": "true" }).children(tool.format === "bold" ? "B" : tool.format === "italic" ? "I" : "S")),
						]).flat(),
					),
				h.div.key("field").attrs({ id: fieldId, ...sx(styles.field) }).children(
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
							placeholder: h.props.placeholder ?? (mentionables.length > 0 || paths.length > 0 ? "Write a message… @ to mention" : "Write a message…"),
							rows: "2",
							// a phone keyboard labels its Enter key Send when Enter sends
							enterkeyhint: modSend ? "enter" : "send",
							"aria-keyshortcuts": modSend ? "Meta+Enter Control+Enter" : undefined,
							readonly: sending ? "" : undefined,
							"aria-controls": choices.length > 0 ? listId : undefined,
							role: suggests ? "combobox" : undefined,
							"aria-expanded": suggests ? `${choices.length > 0}` : undefined,
							"aria-autocomplete": suggests ? "list" : undefined,
							"aria-activedescendant": choices.length > 0 ? `${listId}-${active}` : undefined,
							...sx(styles.textarea),
						})
						.disabled(blocked)
						.value(model.draft)
						.on("input", ({ value, selectionStart, selectionEnd }) => ComposerMessage.ChangedDraft({ text: value, caret: selectionStart, end: selectionEnd }))
						.on("selectionchange", ({ selectionStart, selectionEnd }) => ComposerMessage.MovedCaret({ caret: selectionStart, end: selectionEnd }))
						.on(
							"keydown",
							({ key, shift, ctrl, meta, alt, composing, selectionStart, selectionEnd }) => composing
								? undefined
								: formatKey({ key, shift, ctrl, meta, alt }) !== undefined
									? ComposerMessage.PressedFormatKey({ format: formatKey({ key, shift, ctrl, meta, alt })!, start: selectionStart, end: selectionEnd })
								: choices.length > 0 && ["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(key)
									? ComposerMessage.PressedMentionKey({ key })
									: key === "ArrowUp" && model.draft === "" && h.props.editLast === true
										? ComposerMessage.PressedEditLastKey()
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
					(h.props.modes?.length ?? 0) > 1 &&
						h.select
							.attrs({ "aria-label": "Mode", ...sx(styles.select) })
							.disabled(sending)
							.value(model.mode ?? "")
							.on("change", ({ value }) => ComposerMessage.ChangedMode({ mode: value }))
							.children(...(h.props.modes ?? []).map((m) => h.option.attrs({ value: m.id }).children(m.label))),
					h.props.attachments === true &&
						h.label.key("attach").attrs({ title: "Attach files", ...sx(styles.attach, sending && styles.attachDisabled) }).children(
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
							h.input.key(model.submission?.accepted ?? "attachments")
								.attrs({ type: "file", multiple: "", "aria-label": "Attach files", ...sx(styles.file) })
								.disabled(sending)
								.on("change", ({ files }) => ComposerMessage.PickedFiles({
									files: incoming(files),
								})),
						),
					h.props.formatting === true && !blocked &&
						h.button.key("formatting")
							.attrs({
								type: "button",
								"aria-label": "Formatting",
								"aria-pressed": `${model.formatting === true}`,
								title: model.formatting === true ? "Hide formatting" : "Show formatting",
								...sx(styles.tool, model.formatting === true && styles.toolOn),
							})
							// the field keeps focus and its selection; a key press on the button toggles too
							.on("mousedown", ComposerMessage.ClickedFormatting(), { preventDefault: true })
							.on("click", ({ pointerType }) => (pointerType === "" ? ComposerMessage.ClickedFormatting() : undefined))
							.children(h.span.attrs({ "aria-hidden": "true" }).children("Aa")),
					(h.props.shortcuts ?? []).length > 0 && !blocked &&
						Menu(h, {
							key: "shortcuts",
							props: {
								label: "Shortcuts",
								iconOnly: true,
								icon: "\u26A1\uFE0E",
								emphasis: "ghost",
								size: "sm",
								disabled: sending,
								entries: [
									{ _tag: "Label", label: "Shortcuts" },
									...(h.props.shortcuts ?? []).map((s): MenuEntry => ({ _tag: "Item", value: s.id, label: s.description === undefined ? s.label : `${s.label} · ${s.description}` })),
								],
							},
							onEmit: {
								Picked: ({ value }) => ComposerMessage.PickedShortcutMenu({ value }),
								Toggled: () => undefined,
								PickedRadio: () => undefined,
							},
						}),
					h.slots.tools,
					h.props.broadcast !== undefined && !blocked &&
						h.label.key("broadcast").attrs(sx(styles.broadcast)).children(
							h.input.attrs({ type: "checkbox", ...sx(styles.broadcastBox) })
								.disabled(sending)
								.checked(model.broadcast === true)
								.on("change", ({ checked }) => ComposerMessage.ToggledBroadcast({ checked })),
							h.span.attrs(sx(styles.broadcastLabel)).children(h.props.broadcast),
						),
					blocked && h.span.attrs({ role: "status", ...sx(styles.reason) }).children(h.props.disabledReason ?? ""),
					sending && h.span.key("progress").attrs({ role: "status", ...sx(styles.progress) })
						.children(h.props.busy === true ? "Queuing…" : "Sending…"),
					h.span.attrs(sx(styles.spacer)),
					h.props.hints !== false && !blocked && !sending &&
						h.span.key("hints").attrs({ "aria-hidden": "true", ...sx(styles.hints) }).children(
							stop
								? h.span.attrs(sx(styles.hint)).children(Kbd(h, "esc", { size: "sm" }), "to stop")
								: h.span.attrs(sx(styles.hint)).children(Kbd(h, modSend ? "mod+enter" : "enter", { size: "sm" }), h.props.busy === true ? "to queue" : "to send"),
							!modSend && h.span.attrs(sx(styles.hint)).children(Kbd(h, "shift+enter", { size: "sm" }), "new line"),
						),
					// one slot: Send, or Stop while the agent runs and nothing is written
					stop
						? h.button.key("send")
							.attrs({ type: "button", "aria-label": "Stop", title: "Stop", ...sx(...buttonStyle({ tone: "primary", style: styles.send })) })
							.on("click", ComposerMessage.ClickedStop())
							.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.stopIcon) }))
						: h.span.key("split").attrs(sx(styles.split)).children(h.button.key("send")
							.attrs({
								type: "submit",
								"aria-label": h.props.busy === true ? "Queue" : "Send",
								title: h.props.busy === true ? "Queue" : "Send",
								"aria-disabled": sending ? "true" : undefined,
								...sx(...buttonStyle({ tone: "primary", style: styles.send })),
							})
							.disabled(blocked || !hasContent(model))
							.children(
								h.svg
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
									label: "Schedule message",
									iconOnly: true,
									icon: "chevron",
									emphasis: "ghost",
									size: "sm",
									align: "end",
									disabled: sending || !hasContent(model),
									entries: [
										{ _tag: "Label", label: "Schedule message" },
										...(h.props.schedule ?? []).map((preset): MenuEntry => ({ _tag: "Item", value: preset.id, label: preset.label })),
										{ _tag: "Separator" },
										{ _tag: "Item", value: "custom", label: "Custom time…" },
									],
								},
								onEmit: {
									Picked: ({ value }) => ComposerMessage.PickedScheduleMenu({ value }),
									Toggled: () => undefined,
									PickedRadio: () => undefined,
								},
							}),
						),
				),
			)
	},
})
