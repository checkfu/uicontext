import { Command, Component, Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Queue, Schema, Stream } from "effect"
import { Button, buttonStyle } from "../../../Button.ts"
import { DateTimePicker } from "../../../DateTimePicker.ts"
import { Dialog, DialogBody, DialogFooter, DialogHeader } from "../../../Dialog.ts"
import { Block, isTextBlock, plainText } from "../../../kit/Blocks.ts"
import { Editor } from "../../../kit/Editor.ts"
import { unsentBlocks } from "../../../kit/EditorMount.ts"
import { FileName, KindTile } from "../../../kit/FileList.ts"
import { formatKeys } from "../../../Kbd.ts"
import { Menu } from "../../../Menu.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke } from "../../../tokens.stylex.ts"
import { ReceiveFiles } from "../../../upload/Receive.ts"
import { timeZone } from "../../shared/clock.ts"
import { SaveOnLeave } from "../../shared/leave.ts"
import { Address, Attachment, Contact, Draft, MailTag, Signature, validEmail } from "../domain/Mail.ts"
import { Mail, MailLive, MAX_MESSAGE_BYTES } from "../services/Mail.ts"
import { bytes, laterPresets, laterTime } from "./format.ts"
import { IconButton, MailIcon } from "./parts.ts"
import { RecipientField } from "./RecipientField.ts"

// A message being written, in a window that floats over the mailbox so you can keep reading while
// you write. Several can be open: each minimizes to its title bar, expands to fill the screen, and
// on a phone takes the whole screen. To, Cc and Bcc take chips from your contacts; the body is the
// block editor; files come by the paperclip, a drop on the window, or a paste. The draft saves
// itself a second after you stop typing, and as you close the window or leave the page, so nothing
// is lost. Send goes after a short window that Undo can take back; Send later picks a time.

export const ComposeMode = Schema.Literals(["open", "minimized", "expanded"])
export type ComposeMode = typeof ComposeMode.Type

export const ComposeWindowEvents = UiSchema.TaggedEnum({
	RequestedMode: { mode: ComposeMode },
	/** close the window; the draft is saved, or dropped when it's empty */
	RequestedClose: { draft: Draft, empty: Schema.Boolean },
	/** send now (at null) or at a time */
	RequestedSend: { draft: Draft, at: Schema.NullOr(Schema.String) },
	RequestedDiscard: { draft: Draft },
})

export const ComposeWindowMessage = UiSchema.TaggedEnum({
	ChangedTo: { addresses: Schema.Array(Address) },
	ChangedCc: { addresses: Schema.Array(Address) },
	ChangedBcc: { addresses: Schema.Array(Address) },
	ClickedShowCc: {},
	ClickedShowBcc: {},
	TypedSubject: { subject: Schema.String },
	EditedBody: { blocks: Schema.Array(Block) },
	ClickedQuoted: {},
	AddedFiles: { files: Schema.Array(Attachment), via: Schema.Literals(["drop", "paste", "picker"]) },
	MovedFilesOver: { where: Schema.Literals(["none", "page", "zone"]) },
	ClickedRemoveFile: { id: Schema.String },
	PickedSignature: { signature: Schema.String },
	ReachedSaveTime: { revision: Schema.Number },
	SucceededSaveDraft: { revision: Schema.Number, at: Schema.String },
	/** `blocks`: what the editor holds that the window hasn't heard yet, so the last words typed go too */
	ClickedSend: { blocks: Schema.NullOr(Schema.Array(Block)) },
	PressedSendKey: { blocks: Schema.NullOr(Schema.Array(Block)) },
	PressedEscape: {},
	PickedLater: { value: Schema.String },
	PickedScheduleTime: { value: Schema.NullOr(Schema.String), instant: Schema.NullOr(Schema.String) },
	ClosedSchedule: {},
	SubmittedSchedule: {},
	ClickedTitle: {},
	ClickedMinimize: {},
	ClickedExpand: {},
	ClickedClose: {},
	ClickedDiscard: {},
	ChangedTip: { tip: Schema.NullOr(Schema.String) },
	DismissedProblem: {},
})
type ComposeWindowMessage = typeof ComposeWindowMessage.Type

/** Saves the draft as it stands. */
export class SaveDraft extends Command.Service<SaveDraft>()("email/SaveDraft", {
	args: { draft: Draft, revision: Schema.Number },
	success: ComposeWindowMessage,
	mode: "queue",
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ draft, revision }) =>
		Effect.map(mail.saveDraft(draft), (saved) => ComposeWindowMessage.SucceededSaveDraft({ revision, at: saved.updatedAt }))))
}

/** Waits for a pause in the typing before the draft saves. */
const WaitToSave = Command.make("email/WaitToSave", { args: { revision: Schema.Number } }, ({ revision }) =>
	Effect.as(Effect.sleep("900 millis"), ComposeWindowMessage.ReachedSaveTime({ revision })))

/**
 * Puts the caret where writing starts: the To field for a new message, the body for a reply. The
 * window's fields mount over a few frames (the editor attaches itself), so it tries for a moment.
 */
const FocusCompose = Command.make("email/FocusCompose", { args: { id: Schema.String, target: Schema.Literals(["to", "body"]) } }, ({ id, target }) =>
	Effect.as(Effect.sync(() => {
		let tries = 0
		const attempt = () => {
			const root = document.querySelector(`[data-compose="${CSS.escape(id)}"]`)
			const field = target === "to" ? root?.querySelector<HTMLElement>(`#${CSS.escape(`${id}-to`)}`) : root?.querySelector<HTMLElement>("[contenteditable=true]")
			if (field != null) {
				field.focus()
				if (document.activeElement === field) return
			}
			if (++tries < 30) requestAnimationFrame(attempt)
		}
		requestAnimationFrame(attempt)
	}), Component.noop))

/**
 * Mod+Enter and the Send button send, and Escape minimizes, from anywhere in the window: native
 * listeners, so a field's own keys don't hide them. A send carries the editor's latest text: on a
 * slow device the last keys can still be on their way to the window as Send is pressed.
 */
const ComposeKeys = Mount.makeStream("email/ComposeKeys", {}, (node: HTMLElement) =>
	Stream.callback<ComposeWindowMessage>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const latest = () => {
					const editor = node.querySelector("[data-editor]")
					return editor === null ? null : unsentBlocks(editor)
				}
				const keydown = (event: KeyboardEvent) => {
					if (event.isComposing) return
					if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
						event.preventDefault()
						Queue.offerUnsafe(queue, ComposeWindowMessage.PressedSendKey({ blocks: latest() }))
						return
					}
					// Tab from To goes on to Subject; Cc and Bcc, at the end of the To row, are a Shift+Tab back
					if (event.key === "Tab" && !event.shiftKey && !event.defaultPrevented && (event.target as Element | null)?.matches?.('input[id$="-to"]') === true) {
						const subject = node.querySelector<HTMLInputElement>('input[id$="-subject"]')
						if (subject !== null) {
							event.preventDefault()
							subject.focus()
						}
						return
					}
					if (event.key !== "Escape" || event.defaultPrevented) return
					// Escape in a menu, a suggestion list or the editor's own popup belongs to them
					const target = event.target as Element | null
					if (target?.closest("[popover], [role=listbox], [role=menu]") != null) return
					if (target instanceof HTMLInputElement && target.getAttribute("aria-expanded") === "true") return
					Queue.offerUnsafe(queue, ComposeWindowMessage.PressedEscape())
				}
				const click = (event: MouseEvent) => {
					if ((event.target as Element | null)?.closest("[data-send]") == null) return
					Queue.offerUnsafe(queue, ComposeWindowMessage.ClickedSend({ blocks: latest() }))
				}
				node.addEventListener("keydown", keydown)
				node.addEventListener("click", click)
				return () => {
					node.removeEventListener("keydown", keydown)
					node.removeEventListener("click", click)
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	))

/** Files as attachments: a picture gets an address for its thumbnail. */
const attachmentsOf = (files: ReadonlyArray<File>): ReadonlyArray<Attachment> => files.map((file) => ({
	id: crypto.randomUUID(),
	name: file.name,
	size: file.size,
	type: file.type || "application/octet-stream",
	...(file.type.startsWith("image/") ? { preview: URL.createObjectURL(file) } : {}),
}))

const narrow = "@container email-app (max-width: 640px)"
const styles = stylex.create({
	window: {
		position: "relative", display: "flex", flexDirection: "column", width: { default: 520, [narrow]: "100%" }, maxWidth: "100%",
		height: { default: "min(600px, calc(100cqb - 72px))", [narrow]: "100%" }, minHeight: 0, overflow: "hidden", pointerEvents: "auto",
		borderStartStartRadius: { default: corner.modal, [narrow]: 0 }, borderStartEndRadius: { default: corner.modal, [narrow]: 0 },
		backgroundColor: color.panel, boxShadow: elevation.menu, color: color.fg,
		opacity: { default: 1, "@starting-style": 0 }, transform: { default: "none", "@starting-style": `translateY(${motion.shift})` },
		transitionProperty: "opacity, transform", transitionDuration: motion.enter, transitionTimingFunction: motion.easeOut,
	},
	phone: { position: { default: "relative", [narrow]: "fixed" }, inset: { default: "auto", [narrow]: 0 }, zIndex: { default: "auto", [narrow]: 30 } },
	expanded: { position: "fixed", insetBlock: "5%", insetInline: "max(4%, calc((100% - 960px) / 2))", width: "auto", height: "auto", zIndex: 30, borderRadius: corner.card },
	contents: { display: "contents" },
	gone: { display: "none" },
	scrim: { position: "fixed", inset: 0, zIndex: 29, backgroundColor: "rgb(0 0 0 / 0.32)", pointerEvents: "auto", borderWidth: 0, padding: 0, cursor: "default",
		opacity: { default: 1, "@starting-style": 0 }, transitionProperty: "opacity", transitionDuration: motion.enter, transitionTimingFunction: motion.easeOut },
	bar: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0, height: `calc(${density.header} - 12px)`, paddingInlineStart: space.lg, paddingInlineEnd: space.xs,
		backgroundColor: color.raised, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	minimized: { width: { default: 280, [narrow]: "100%" }, height: "auto", borderRadius: { default: `${corner.card} ${corner.card} 0 0`, [narrow]: 0 } },
	title: { flexGrow: 1, minWidth: 0, height: "100%", padding: 0, borderWidth: 0, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit", fontSize: font.sm, fontWeight: 600,
		textAlign: "start", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2 },
	form: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 },
	row: { display: "flex", alignItems: "start", gap: space.sm, minHeight: `calc(${density.row} + 4px)`, paddingInline: space.lg, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	rowLabel: { flexShrink: 0, width: 32, paddingTop: 11, fontSize: font.sm, color: color.muted },
	toggles: { display: "flex", gap: space.xxs, paddingTop: space.xs, flexShrink: 0 },
	toggle: { height: density.control, paddingInline: space.sm, borderWidth: 0, borderRadius: `calc(${corner.control} - 2px)`, backgroundColor: "transparent", color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit", fontSize: font.sm, cursor: "pointer", outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	subject: { flexGrow: 1, minWidth: 0, height: 40, padding: 0, borderWidth: 0, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit", fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" }, fontWeight: 500, outline: "none" },
	body: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", paddingBlock: space.md, paddingInline: space.lg, display: "grid", alignContent: "start", gap: space.md },
	quoteToggle: { justifySelf: "start", display: "inline-grid", placeItems: "center", width: 32, height: 20, padding: 0, borderWidth: 0, borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: color.raised, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, color: color.muted, cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	quote: { margin: 0, paddingInlineStart: space.lg, borderInlineStartWidth: 2, borderInlineStartStyle: "solid", borderInlineStartColor: color.lineStrong,
		color: color.muted, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: font.sm },
	signature: { margin: 0, whiteSpace: "pre-wrap", color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
	files: { display: "flex", flexWrap: "wrap", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	file: { display: "flex", alignItems: "center", gap: space.sm, width: "min(100%, 15rem)", minWidth: 0, height: 44, paddingInlineStart: space.xs, paddingInlineEnd: space.xxs,
		borderRadius: corner.control, backgroundColor: color.raised, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, fontSize: font.xs },
	fileThumb: { width: 36, height: 36, flexShrink: 0, borderRadius: corner.tag, objectFit: "cover" },
	fileText: { display: "grid", minWidth: 0, flexGrow: 1 },
	fileSize: { color: color.faint, fontVariantNumeric: "tabular-nums" },
	problem: { display: "flex", alignItems: "start", gap: space.sm, margin: 0, marginInline: space.lg, marginBottom: space.sm, padding: space.md, borderRadius: corner.control,
		fontSize: font.sm, color: color.fg, backgroundColor: `color-mix(in srgb, ${color.danger} 9%, ${color.panel})` },
	problemText: { flexGrow: 1, minWidth: 0, overflowWrap: "anywhere" },
	footer: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0, paddingBlock: space.md, paddingInline: space.lg, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	sendGroup: { display: "inline-flex", alignItems: "stretch", flexShrink: 0 },
	sendMain: { borderStartEndRadius: 0, borderEndEndRadius: 0 },
	status: { flexGrow: 1, minWidth: 0, textAlign: "end", fontSize: font.xs, color: color.faint, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", paddingInline: space.sm },
	fileInput: { position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" },
	drop: { position: "absolute", inset: space.md, zIndex: 3, display: "grid", placeItems: "center", borderRadius: corner.control, pointerEvents: "none",
		borderWidth: 2, borderStyle: "dashed", borderColor: color.focusRing, backgroundColor: `color-mix(in srgb, ${color.panel} 88%, transparent)`, color: color.fg, fontWeight: 600 },
	schedule: { display: "grid", gap: space.lg },
	scheduleHint: { margin: 0, color: color.muted, fontSize: font.sm },
	hidden: { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
})

const ComposeWindowProps = Schema.Struct({
	initial: Draft,
	mode: ComposeMode,
	now: Schema.String,
	contacts: Schema.Array(Contact),
	signatures: Schema.Array(Signature),
	/** a reply starts in the body; a new message in To */
	focus: Schema.Literals(["to", "body"]),
	/** the window's place among the open ones, for its accessible name */
	index: Schema.Number,
})
type ComposeWindowProps = typeof ComposeWindowProps.Type

const ComposeWindowModel = Schema.Struct({
	to: Schema.Array(Address),
	cc: Schema.Array(Address),
	bcc: Schema.Array(Address),
	showCc: Schema.Boolean,
	showBcc: Schema.Boolean,
	subject: Schema.String,
	body: Schema.Array(Block),
	quoted: Schema.NullOr(Schema.String),
	showQuoted: Schema.Boolean,
	attachments: Schema.Array(Attachment),
	signature: Schema.NullOr(Schema.String),
	revision: Schema.Number,
	savedRevision: Schema.Number,
	savedAt: Schema.NullOr(Schema.String),
	over: Schema.Literals(["none", "page", "zone"]),
	problem: Schema.NullOr(Schema.String),
	scheduling: Schema.Boolean,
	schedule: Schema.Struct({ value: Schema.NullOr(Schema.String), instant: Schema.NullOr(Schema.String) }),
	tip: Schema.NullOr(Schema.String),
})
type ComposeWindowModel = typeof ComposeWindowModel.Type

/** The draft the window holds now. */
const draftOf = (model: ComposeWindowModel, props: ComposeWindowProps): Draft => ({
	id: props.initial.id, thread: props.initial.thread, to: model.to, cc: model.cc, bcc: model.bcc, subject: model.subject, body: model.body,
	quoted: model.quoted, attachments: model.attachments, signature: model.signature, updatedAt: model.savedAt ?? props.initial.updatedAt,
})

const bodyText = (blocks: ReadonlyArray<Block>) => blocks.filter(isTextBlock).map((b) => plainText(b.content)).join("").trim()
const isEmpty = (model: ComposeWindowModel) => model.to.length + model.cc.length + model.bcc.length === 0 && model.subject.trim() === "" && bodyText(model.body) === "" && model.attachments.length === 0

/** Why the message can't go yet, or null when it can. */
const sendProblem = (model: ComposeWindowModel): string | null => {
	const everyone = [...model.to, ...model.cc, ...model.bcc]
	if (everyone.length === 0) return "Add at least one recipient."
	const bad = everyone.find((a) => !validEmail(a.email))
	if (bad !== undefined) return `“${bad.email}” isn’t an email address. Fix it or remove it.`
	if (model.attachments.reduce((sum, a) => sum + a.size, 0) > MAX_MESSAGE_BYTES) return "Attachments are over 25 MB. Remove some, or share a link instead."
	return null
}

const edited = (model: ComposeWindowModel) => ({ revision: model.revision + 1 })

const ComposeWindowDef = Html.component({
	name: "ComposeWindow",
	props: ComposeWindowProps,
	model: ComposeWindowModel,
	message: ComposeWindowMessage,
	events: ComposeWindowEvents,
	restore: (model) => ({ ...model, over: "none" as const, scheduling: false, tip: null }),
})

/** Sends now, with `blocks` in place of the body when the editor had text the window hadn't heard. */
const send = (blocks: ReadonlyArray<Block> | null) => ComposeWindowDef.update(($) => {
	const model = blocks === null ? $.model : { ...$.model, body: blocks }
	const problem = sendProblem(model)
	const step = blocks === null ? $.evolve({}) : $.evolve({ body: blocks })
	return problem !== null ? step.evolve({ problem }) : step.emit(ComposeWindowEvents.RequestedSend({ draft: draftOf(model, $.props), at: null }))
})

export const ComposeWindowNoDeps = ComposeWindowDef.make({
	init: ($) => {
		const d = $.props.initial
		return $.set({
			to: d.to, cc: d.cc, bcc: d.bcc, showCc: d.cc.length > 0, showBcc: d.bcc.length > 0, subject: d.subject, body: d.body.length === 0 ? [{ id: `${d.id}-b0`, type: "paragraph", content: [] }] : d.body,
			quoted: d.quoted, showQuoted: false, attachments: d.attachments, signature: d.signature, revision: 0, savedRevision: 0, savedAt: null, over: "none", problem: null,
			scheduling: false, schedule: { value: null, instant: null }, tip: null,
		}).run(FocusCompose.make({ id: d.id, target: $.props.focus }))
	},
	update: {
		ChangedTo: ($, { addresses }) => $.evolve({ to: addresses, problem: null, ...edited($.model) }).run(WaitToSave.make({ revision: $.model.revision + 1 })),
		ChangedCc: ($, { addresses }) => $.evolve({ cc: addresses, problem: null, ...edited($.model) }).run(WaitToSave.make({ revision: $.model.revision + 1 })),
		ChangedBcc: ($, { addresses }) => $.evolve({ bcc: addresses, problem: null, ...edited($.model) }).run(WaitToSave.make({ revision: $.model.revision + 1 })),
		ClickedShowCc: ($) => $.evolve({ showCc: true }),
		ClickedShowBcc: ($) => $.evolve({ showBcc: true }),
		TypedSubject: ($, { subject }) => $.evolve({ subject, ...edited($.model) }).run(WaitToSave.make({ revision: $.model.revision + 1 })),
		EditedBody: ($, { blocks }) => $.evolve({ body: blocks, ...edited($.model) }).run(WaitToSave.make({ revision: $.model.revision + 1 })),
		ClickedQuoted: ($) => $.evolve({ showQuoted: (q) => !q }),
		AddedFiles: ($, { files }) => {
			const total = [...$.model.attachments, ...files].reduce((sum, a) => sum + a.size, 0)
			return $.evolve({ attachments: (a) => [...a, ...files], over: "none", problem: total > MAX_MESSAGE_BYTES ? "Attachments are over 25 MB. Remove some, or share a link instead." : null, ...edited($.model) })
				.run(WaitToSave.make({ revision: $.model.revision + 1 }))
		},
		MovedFilesOver: ($, { where }) => $.evolve({ over: where }),
		ClickedRemoveFile: ($, { id }) => $.evolve({ attachments: (a) => a.filter((x) => x.id !== id), problem: null, ...edited($.model) }).run(WaitToSave.make({ revision: $.model.revision + 1 })),
		PickedSignature: ($, { signature }) => $.evolve({ signature: signature === "none" ? null : signature, ...edited($.model) }).run(WaitToSave.make({ revision: $.model.revision + 1 })),
		ReachedSaveTime: ($, { revision }) => (revision !== $.model.revision || revision === $.model.savedRevision || isEmpty($.model)
			? $.model
			: $.run(SaveDraft.make({ draft: draftOf($.model, $.props), revision }))),
		SucceededSaveDraft: ($, { revision, at }) => $.evolve({ savedRevision: (r) => Math.max(r, revision), savedAt: at }),
		ClickedSend: ($, { blocks }) => $.combine(send(blocks)),
		PressedSendKey: ($, { blocks }) => $.combine(send(blocks)),
		PressedEscape: ($) => ($.props.mode === "expanded" ? $.emit(ComposeWindowEvents.RequestedMode({ mode: "open" })) : $.emit(ComposeWindowEvents.RequestedMode({ mode: "minimized" }))),
		PickedLater: ($, { value }) => {
			if (value === "custom") return $.evolve({ scheduling: true })
			const preset = laterPresets($.props.now).find((p) => p.id === value)
			if (preset === undefined) return $.model
			const problem = sendProblem($.model)
			return problem !== null ? $.evolve({ problem }) : $.emit(ComposeWindowEvents.RequestedSend({ draft: draftOf($.model, $.props), at: preset.at }))
		},
		PickedScheduleTime: ($, { value, instant }) => $.evolve({ schedule: { value, instant } }),
		ClosedSchedule: ($) => $.evolve({ scheduling: false }),
		SubmittedSchedule: ($) => {
			const at = $.model.schedule.instant
			if (at === null || at <= $.props.now) return $.model
			const problem = sendProblem($.model)
			return problem !== null ? $.evolve({ problem, scheduling: false }) : $.evolve({ scheduling: false }).emit(ComposeWindowEvents.RequestedSend({ draft: draftOf($.model, $.props), at }))
		},
		ClickedTitle: ($) => $.emit(ComposeWindowEvents.RequestedMode({ mode: $.props.mode === "minimized" ? "open" : "minimized" })),
		ClickedMinimize: ($) => $.emit(ComposeWindowEvents.RequestedMode({ mode: "minimized" })),
		ClickedExpand: ($) => $.emit(ComposeWindowEvents.RequestedMode({ mode: $.props.mode === "expanded" ? "open" : "expanded" })),
		ClickedClose: ($) => $.emit(ComposeWindowEvents.RequestedClose({ draft: draftOf($.model, $.props), empty: isEmpty($.model) })),
		ClickedDiscard: ($) => $.emit(ComposeWindowEvents.RequestedDiscard({ draft: draftOf($.model, $.props) })),
		ChangedTip: ($, { tip }) => $.evolve({ tip }),
		DismissedProblem: ($) => $.evolve({ problem: null }),
	},
	view: (h, model) => {
		const props = h.props
		const id = props.initial.id
		const title = model.subject.trim() === "" ? (props.initial.thread === null ? "New message" : "Reply") : model.subject
		const tip = (key: string, icon: Parameters<typeof IconButton>[1]["icon"], label: string, message: ComposeWindowMessage, shortcut?: string) =>
			IconButton(h, { key, icon, label, tip: model.tip, onTip: (t) => ComposeWindowMessage.ChangedTip({ tip: t }), onClick: message, ...(shortcut === undefined ? {} : { shortcut }) })
		const status = model.savedAt !== null && model.savedRevision === model.revision ? "Draft saved"
			: model.revision > model.savedRevision && model.savedAt !== null ? "Saving…" : ""
		const signature = props.signatures.find((s) => s.id === model.signature)
		const presets = laterPresets(props.now)
		const minimized = props.mode === "minimized"
		// a minimized window's bar, and an open one's footer, keep toasts above them
		const bar = h.div.attrs({ "data-toast-avoid": minimized ? "" : undefined, ...sx(styles.bar) }).children(
			h.button.attrs({ type: "button", "aria-expanded": `${!minimized}`, ...sx(styles.title) }).on("click", ComposeWindowMessage.ClickedTitle()).children(title),
			minimized ? tip("restore", "up", "Open", ComposeWindowMessage.ClickedTitle()) : tip("minimize", "minimize", "Minimize", ComposeWindowMessage.ClickedMinimize(), "Esc"),
			tip("expand", props.mode === "expanded" ? "shrink" : "expand", props.mode === "expanded" ? "Exit full screen" : "Full screen", ComposeWindowMessage.ClickedExpand()),
			tip("close", "close", "Save and close", ComposeWindowMessage.ClickedClose()),
		)
		const recipients = (key: "to" | "cc" | "bcc", label: string, list: ReadonlyArray<Address>, toMessage: (addresses: ReadonlyArray<Address>) => ComposeWindowMessage) =>
			h.div.attrs(sx(styles.row)).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.rowLabel) }).children(label),
				RecipientField(h, { key, props: { id: `${id}-${key}`, label, addresses: list, contacts: props.contacts }, onEmit: { RequestedAddresses: ({ addresses }) => toMessage(addresses) } }),
				key === "to" && h.div.attrs(sx(styles.toggles)).children(
					!model.showCc && h.button.attrs({ type: "button", "aria-label": "Add Cc recipients", ...sx(styles.toggle) }).on("click", ComposeWindowMessage.ClickedShowCc()).children("Cc"),
					!model.showBcc && h.button.attrs({ type: "button", "aria-label": "Add Bcc recipients", ...sx(styles.toggle) }).on("click", ComposeWindowMessage.ClickedShowBcc()).children("Bcc"),
				),
			)
		const form = h.div.attrs(sx(styles.form)).onMount(ComposeKeys()).children(
			recipients("to", "To", model.to, (addresses) => ComposeWindowMessage.ChangedTo({ addresses })),
			model.showCc && recipients("cc", "Cc", model.cc, (addresses) => ComposeWindowMessage.ChangedCc({ addresses })),
			model.showBcc && recipients("bcc", "Bcc", model.bcc, (addresses) => ComposeWindowMessage.ChangedBcc({ addresses })),
			h.div.attrs(sx(styles.row)).children(
				h.label.attrs({ for: `${id}-subject`, ...sx(styles.hidden) }).children("Subject"),
				h.input.attrs({ id: `${id}-subject`, type: "text", placeholder: "Subject", autocomplete: "off", ...sx(styles.subject) }).value(model.subject)
					.on("input", ({ value }) => ComposeWindowMessage.TypedSubject({ subject: value })),
			),
			h.div.attrs(sx(styles.body)).onMount(SaveOnLeaveDraft({ ...draftOf(model, props), pending: model.revision > model.savedRevision && !isEmpty(model) })).children(
				Editor(h, {
					key: `body:${id}`,
					props: {
						id: `${id}-body`, label: "Message", blocks: model.body, compact: true, handles: false,
						blockTypes: ["paragraph", "heading3", "bulleted", "numbered", "quote", "code", "divider"],
						placeholder: "Write your message", emptyPlaceholder: "Write your message",
					},
					onEmit: {
						Changed: ({ blocks }) => ComposeWindowMessage.EditedBody({ blocks }),
						Blurred: () => undefined, ChoseCommand: () => undefined, QueriedMention: () => undefined, RequestedAction: () => undefined,
						OpenedLink: () => undefined, OpenedMention: () => undefined, OpenedComment: () => undefined, RequestedUpload: () => undefined,
					},
				}),
				signature !== undefined && h.p.attrs({ "aria-label": "Signature", ...sx(styles.signature) }).children(`--\n${signature.body}`),
				model.quoted !== null && [
					h.button.attrs({ type: "button", "aria-expanded": `${model.showQuoted}`, "aria-label": model.showQuoted ? "Hide quoted text" : "Show quoted text", ...sx(styles.quoteToggle) })
						.on("click", ComposeWindowMessage.ClickedQuoted()).children(MailIcon(h, "more", 16)),
					model.showQuoted && h.blockquote.attrs(sx(styles.quote)).children(model.quoted),
				],
				model.attachments.length > 0 && h.ul.attrs({ "aria-label": "Attachments", ...sx(styles.files) }).children(model.attachments.map((a) => h.li.key(a.id).attrs(sx(styles.file)).children(
					a.preview !== undefined && a.type.startsWith("image/") ? h.img.attrs({ src: a.preview, alt: "", ...sx(styles.fileThumb) }) : KindTile(h, a.name),
					h.span.attrs(sx(styles.fileText)).children(FileName(h, a.name), h.span.attrs(sx(styles.fileSize)).children(bytes(a.size))),
					tip(`remove-${a.id}`, "close", `Remove ${a.name}`, ComposeWindowMessage.ClickedRemoveFile({ id: a.id })),
				))),
			),
			model.problem !== null && h.p.attrs({ role: "alert", ...sx(styles.problem) }).children(
				MailIcon(h, "spam", 16), h.span.attrs(sx(styles.problemText)).children(model.problem),
			),
			h.div.attrs({ "data-toast-avoid": "", ...sx(styles.footer) }).children(
				h.div.attrs({ role: "group", "aria-label": "Send", ...sx(styles.sendGroup) }).children(
					// ComposeKeys hears the press, with the editor's latest text
					Button(h, { tone: "primary", size: "md", style: styles.sendMain }).attrs({ "data-send": "", "aria-keyshortcuts": "Meta+Enter Control+Enter", title: `Send (${formatKeys(["mod", "enter"])})` })
						.children("Send"),
					Menu(h, {
						key: "later",
						props: {
							label: "Send later", iconOnly: true, icon: "▾", size: "md", align: "start",
							entries: [
								{ _tag: "Label", label: "Send later" },
								...presets.map((p) => ({ _tag: "Item" as const, value: p.id, label: `${p.label} · ${laterTime(p.at, props.now)}` })),
								{ _tag: "Separator" },
								{ _tag: "Item", value: "custom", label: "Pick a date and time…" },
							],
						},
						onEmit: { Picked: ({ value }) => ComposeWindowMessage.PickedLater({ value }), Toggled: () => undefined, PickedRadio: () => undefined },
					}),
				),
				h.label.attrs({ ...sx(...buttonStyle({ size: "md", emphasis: "ghost", iconOnly: true })), title: "Attach files", "aria-label": "Attach files" }).children(
					MailIcon(h, "clip"),
					h.input.attrs({ type: "file", multiple: "", tabindex: "-1", "aria-hidden": "true", ...sx(styles.fileInput) })
						.on("input", ({ files }) => (files.length === 0 ? undefined : ComposeWindowMessage.AddedFiles({ files: attachmentsOf(files), via: "picker" }))),
				),
				props.signatures.length > 0 && Menu(h, {
					key: "signature",
					props: {
						label: "Signature", emphasis: "ghost", size: "sm", align: "start",
						entries: [{ _tag: "Radio", group: "signature", value: model.signature ?? "none", options: [...props.signatures.map((s) => ({ value: s.id, label: s.name })), { value: "none", label: "No signature" }] }],
					},
					onEmit: { Picked: () => undefined, Toggled: () => undefined, PickedRadio: ({ value }) => ComposeWindowMessage.PickedSignature({ signature: value }) },
				}),
				h.span.attrs({ role: "status", ...sx(styles.status) }).children(status),
				tip("discard", "trash", "Discard draft", ComposeWindowMessage.ClickedDiscard()),
			),
			Dialog(h, {
				key: "schedule", open: model.scheduling, label: "Schedule send", size: "sm", onClose: ComposeWindowMessage.ClosedSchedule(),
				children: !model.scheduling ? [] : [h.form.attrs({ novalidate: "", ...sx(styles.schedule) }).on("submit", ComposeWindowMessage.SubmittedSchedule()).children(
					DialogHeader(h, { title: "Schedule send", description: "It waits in Scheduled until then. You can cancel it there." }),
					DialogBody(h, [
						DateTimePicker(h, {
							key: "when",
							props: { label: "Send at", hideLabel: true, value: model.schedule.value as never, now: props.now, timeZone, step: 15, id: `${id}-when` },
							onEmit: { Picked: ({ value, instant }) => ComposeWindowMessage.PickedScheduleTime({ value, instant }) },
						}),
						model.schedule.instant !== null && model.schedule.instant <= props.now && h.p.attrs({ role: "alert", ...sx(styles.scheduleHint) }).children("Pick a time in the future."),
					]),
					DialogFooter(h, [
						Button(h).on("click", ComposeWindowMessage.ClosedSchedule()).children("Cancel"),
						Button(h, { tone: "primary", type: "submit" }).attrs({ disabled: model.schedule.instant === null || model.schedule.instant <= props.now ? "" : undefined }).children("Schedule send"),
					]),
				)],
			}),
		)
		// full screen dims the mailbox; a press on it comes back to the window's usual size
		return h.div.attrs(sx(styles.contents)).children(props.mode === "expanded" && h.button.attrs({
			type: "button", tabindex: "-1", "aria-label": "Exit full screen", ...sx(styles.scrim),
		}).on("click", ComposeWindowMessage.ClickedExpand()), h.section.attrs({
			"data-compose": id, role: "dialog", "aria-modal": "false", "aria-label": `${title}, draft ${props.index + 1}`,
			...sx(styles.window, props.mode === "expanded" ? styles.expanded : minimized ? styles.minimized : styles.phone),
		}).onMount(ReceiveFiles({ page: false, disabled: minimized }).pipe(Mount.map((received) =>
			received._tag === "Over" ? ComposeWindowMessage.MovedFilesOver({ where: received.where }) : ComposeWindowMessage.AddedFiles({ files: attachmentsOf(received.files), via: received.via }),
		))).children(
			bar,
			// a minimized window keeps its fields, hidden, so what was typed and where the caret was stay
			h.div.attrs({ hidden: minimized ? "" : undefined, ...sx(styles.form, minimized && styles.gone) }).children(form),
			model.over === "zone" && h.div.attrs({ "aria-hidden": "true", ...sx(styles.drop) }).children("Drop to attach"),
		))
	},
})

/** Saves an unsaved draft as the window goes or the tab hides. */
const SaveOnLeaveDraft = SaveOnLeave(
	"email/SaveDraftOnLeave",
	Schema.Struct({ ...Draft.fields, pending: Schema.Boolean }),
	// what the editor holds that the window hasn't heard yet counts as unsaved too
	(node, state) => {
		const editor = node.querySelector("[data-editor]")
		const latest = editor === null ? null : unsentBlocks(editor)
		return latest !== null ? { ...state, body: latest } : state.pending ? state : null
	},
	({ pending: _, ...draft }) => Effect.gen(function* () {
		const mail = yield* Mail
		yield* mail.saveDraft(draft)
	}),
)

/** The window with its Commands, over the root's `Mail`. */
export const ComposeWindow = ComposeWindowNoDeps.pipe(Component.provide(SaveDraft.layer.pipe(Layer.provideMerge(MailLive))))
