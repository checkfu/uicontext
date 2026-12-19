import { Image } from "@effect/ui-native/kit/Image"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Effect, Option, Schema } from "effect"
import { type ComposerFile, type ComposerFormat, ComposerEvents, ComposerLogic, ComposerMessageFields, canSubmit, fileUpload, hasContent, isSending, modeOf, quoteLine, recalling, shownWords, showsStop, type Typeahead, typeahead } from "../Composer.core.ts"
import { isImage, PickedFile, PickFailure, PickFiles } from "../FilePicker.core.ts"
import { formatBytes } from "../domain/Upload.ts"
import { filePickerLabels } from "../locale/en/filePicker.ts"
import { only } from "../Emit.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { composerLabels } from "../locale/en/composer.ts"
import type { MenuEntry } from "../Menu.core.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import { Checkbox } from "./Checkbox.ts"
import { Icon } from "./Icon.ts"
import { Menu } from "./Menu.ts"
import { themed, themeOf, pressFeedback, trackOf } from "./Theme.ts"
import { a11yState, tabRole } from "./AccessibilityState.ts"

export { addQuote, ComposerEvents, ComposerProps, MAX_QUOTES, quoteLine, withQuotes } from "../Composer.core.ts"

const { t } = labels(composerLabels)
const picker = labels(filePickerLabels)

/** How many earlier messages a phone lists. */
const RECALL_LISTED = 5

/** A sent message as one line of a list: its first line, cut at about 60 characters. */
const oneLine = (text: string) => {
	const line = text.trim().split("\n")[0] ?? ""
	return line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line
}

/** What only a phone hears: where to attach from, what the app's picker answered, and Remove. */
const ComposerPhoneFields = {
	PickedAttachSource: { value: Schema.String },
	AttachedPicked: { files: Schema.Array(PickedFile) },
	FailedAttach: { reason: PickFailure, file: Schema.optional(Schema.String) },
	PressedRemoveFile: { id: Schema.String },
	PressedDismissAttach: {},
	FocusedField: {},
	BlurredField: {},
}
const ComposerPhoneMessage = /* @__PURE__ */ UiSchema.TaggedEnum(ComposerPhoneFields)
const ComposerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ ...ComposerMessageFields, ...ComposerPhoneFields })
type ComposerMessage = typeof ComposerMessage.Type

const PhoneModel = /* @__PURE__ */ Schema.Struct({
	attachFailed: Schema.NullOr(Schema.Struct({ reason: PickFailure, file: Schema.optional(Schema.String) })),
	/** whether the field has focus, which brings a collapsible composer's tools back */
	focused: Schema.Boolean,
})

// The app's picker when it provides one (`filePickerLayer`, see ../FilePicker.core.ts); without one,
// Attach says picking isn't available, so a composer without attachments needs no picker at all.
const PickAttachments = /* @__PURE__ */ Command.make("uicontext/ComposerPickAttachments", { args: { from: Schema.Literals(["files", "photos"]) }, mode: "switch" }, ({ from }) =>
	Effect.serviceOption(PickFiles).pipe(
		Effect.flatMap(Option.match({
			onNone: () => Effect.succeed(ComposerPhoneMessage.FailedAttach({ reason: "unavailable" })),
			onSome: (pick) => pick({ from, multiple: true }).pipe(Effect.match({
				onSuccess: (files) => ComposerPhoneMessage.AttachedPicked({ files }),
				onFailure: ({ reason, file }) => ComposerPhoneMessage.FailedAttach(file === undefined ? { reason } : { reason, file }),
			})),
		})),
	))

const attachList = (files: ReadonlyArray<ComposerFile>) => ComposerEvents.RequestedAttach({ names: files.map((f) => f.name), files, added: [] })

// The composer on a phone: the same draft, suggestions, formatting and sending as the browser's
// (../Composer.core.ts). The field grows with what's written; Return starts a new line and the
// Send button sends. "@", "#", ":" and "/" list people, files, channels, emoji or commands above
// the field, to tap. While an agent runs and nothing is written, Send is Stop. With `attachments`,
// Attach picks photos or files through the app's picker (`filePickerLayer`) and shows them above the
// field, each with its upload and Remove. The `tools` slot puts the caller's controls beside Attach.
// A `draftKey` keeps no draft on a phone: no `KeptDrafts` store is brought, so nothing fails either.
//
//   Composer(h, { props: { label: "Message Scout", mentionables }, onEmit: { RequestedSend: ({ text }) => ... } })

const HEADINGS: Record<Typeahead["kind"], string> = { command: "Commands", mention: "Mention", path: "Files", channel: "Channels", emoji: "Emoji" }

const FORMATS: ReadonlyArray<readonly [ComposerFormat, string, "composer.bold" | "composer.italic" | "composer.strikethrough" | "composer.code" | "composer.link" | "composer.bulletedList" | "composer.numberedList" | "composer.quote"]> = [
	["bold", "B", "composer.bold"],
	["italic", "I", "composer.italic"],
	["strike", "S", "composer.strikethrough"],
	["code", "</>", "composer.code"],
	["link", "↗", "composer.link"],
	["bullets", "•", "composer.bulletedList"],
	["numbers", "1.", "composer.numberedList"],
	["quote", "❝", "composer.quote"],
]

const styles = themed((t) => ({
	// as wide as the messages it sits under on a tablet: a reading measure, centered
	root: { gap: t.space.sm, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	suggestions: {
		backgroundColor: t.color.overlay,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		borderRadius: t.corner.popover,
		borderCurve: "continuous",
		paddingVertical: t.space.xs,
		...t.shadow.menu,
	},
	heading: { ...t.type.meta, color: t.color.faint, paddingHorizontal: t.space.lg, paddingTop: t.space.xs, paddingBottom: t.space.xxs },
	suggestion: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.lg },
	suggestionOn: { backgroundColor: t.color.selected },
	pressed: { backgroundColor: t.color.hover },
	suggestionText: { ...t.type.control, fontSize: t.font.base, color: t.color.fg, flexShrink: 0 },
	suggestionDetail: { ...t.type.meta, color: t.color.muted, flex: 1, minWidth: 0 },
	box: {
		backgroundColor: t.color.panel,
		borderWidth: t.stroke.control,
		borderColor: t.color.lineStrong,
		borderRadius: t.corner.card,
		borderCurve: "continuous",
		paddingTop: t.space.sm,
		paddingBottom: t.space.xs,
		paddingHorizontal: t.space.xs,
		gap: t.space.xs,
	},
	boxBlocked: { backgroundColor: t.color.raised },
	modes: { flexDirection: "row", gap: t.space.xxs },
	mode: { minHeight: t.density.control, paddingHorizontal: t.space.md, borderRadius: t.corner.pill, justifyContent: "center" },
	modeOn: { backgroundColor: t.color.selected },
	modeText: { ...t.type.control, color: t.color.muted },
	modeTextOn: { color: t.color.fg, fontWeight: t.weight.semibold },
	formats: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xxs, paddingHorizontal: t.space.xs, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, paddingBottom: t.space.xs },
	glyph: { ...t.type.control, fontSize: t.font.base, color: t.color.fg },
	glyphBold: { fontWeight: t.weight.bold },
	glyphItalic: { fontStyle: "italic" },
	glyphStrike: { textDecorationLine: "line-through" },
	input: {
		...t.type.body,
		fontSize: t.font.lg,
		lineHeight: undefined,
		color: t.color.fg,
		minHeight: t.density.control,
		maxHeight: 160,
		paddingHorizontal: t.space.md,
		paddingVertical: t.space.sm,
		textAlignVertical: "top",
	},
	bar: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingStart: t.space.xxs },
	tools: { flexGrow: 0, flexShrink: 1, minWidth: 0 },
	toolsRow: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	// the field, and Send beside it while a collapsible composer rests
	line: { flexDirection: "row", alignItems: "flex-end", gap: t.space.xs },
	lineField: { flex: 1, minWidth: 0 },
	boxResting: { paddingTop: t.space.xs },
	spacer: { flex: 1 },
	status: { ...t.type.meta, color: t.color.muted, flexShrink: 1 },
	reason: { ...t.type.meta, color: t.color.warning, paddingHorizontal: t.space.md },
	refusal: { ...t.type.meta, color: t.color.danger, paddingHorizontal: t.space.md },
	// a message waiting behind the one on its way, or refused words offered back: quiet lines at the top of the box
	offered: { paddingHorizontal: t.space.sm, gap: t.space.xxs },
	held: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.sm, minHeight: t.density.control },
	heldWords: { ...t.type.meta, flex: 1, color: t.color.muted },
	heldState: { ...t.type.meta, color: t.color.faint },
	// fixed shape: the stop glyph
	stop: { width: 10, height: 10, borderRadius: 2, backgroundColor: t.color.accentFg },
	files: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs, paddingHorizontal: t.space.xs },
	quotes: { gap: t.space.xs, paddingHorizontal: t.space.xs },
	quote: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingStart: t.space.sm, borderStartWidth: 2, borderStartColor: t.color.lineStrong },
	quoteText: { ...t.type.meta, flex: 1, color: t.color.muted },
	photoItem: { width: 72, gap: t.space.xxs },
	photo: { width: 72, height: 72, borderRadius: t.corner.control, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	photoFailed: { borderColor: t.color.danger, opacity: 0.6 },
	// a round mark on the picture's corner, inside a full touch target
	photoRemove: { position: "absolute", top: 0, end: 0, width: t.density.control, height: t.density.control, alignItems: "flex-end", padding: t.space.xs },
	mark: { width: 22, height: 22, borderRadius: t.corner.pill, alignItems: "center", justifyContent: "center", backgroundColor: t.color.mediaScrim },
	markPressed: { opacity: t.state.pressed },
	photoRetry: { position: "absolute", top: 18, start: 14 },
	file: { flexDirection: "row", alignItems: "center", gap: t.space.sm, padding: t.space.xs, flexBasis: "100%", borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	fileFailed: { borderColor: t.color.danger },
	tile: { width: 40, height: 40, borderRadius: t.corner.control - 2, alignItems: "center", justifyContent: "center", backgroundColor: t.color.hover },
	tileText: { fontSize: t.font.xxs, fontWeight: t.weight.semibold, color: t.color.muted, letterSpacing: trackOf(t, "caps", t.font.xxs) },
	fileText: { flex: 1, minWidth: 0 },
	fileName: { ...t.type.body, color: t.color.fg },
	fileState: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	fileStateFailed: { color: t.color.danger },
	attachFailed: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingStart: t.space.md },
	attachError: { ...t.type.meta, color: t.color.danger, flex: 1 },
} as const))

const extensionOf = (name: string) => {
	const dot = name.lastIndexOf(".")
	return dot <= 0 ? "FILE" : name.slice(dot + 1, dot + 5).toUpperCase()
}

export const Composer = Native.component(ComposerLogic, { message: ComposerPhoneMessage, model: PhoneModel }).make({
	init: () => ({ attachFailed: null, focused: false }),
	update: {
		PickedAttachSource: ($, { value }) =>
			$.props.attachments !== true || (value !== "photos" && value !== "files") ? $.model
				: $.evolve({ attachFailed: () => null }).run(PickAttachments.make({ from: value })),
		AttachedPicked: ($, { files: picked }) => {
			if ($.props.attachments !== true || picked.length === 0) return $.model
			const start = $.model.fileSequence ?? 0
			const added = picked.map((file, i): ComposerFile => ({ id: `file-${start + i + 1}`, name: file.name, size: file.size, type: file.type, preview: isImage(file) ? file.uri : null, uri: file.uri }))
			const files = [...$.model.files, ...added]
			return $.evolve({ files: () => files, fileSequence: () => start + added.length }).emit(attachList(files))
		},
		FailedAttach: ($, failed) => $.evolve({ attachFailed: () => (failed.file === undefined ? { reason: failed.reason } : { reason: failed.reason, file: failed.file }) }),
		PressedDismissAttach: ($) => $.evolve({ attachFailed: () => null }),
		FocusedField: ($) => $.evolve({ focused: () => true }),
		BlurredField: ($) => $.evolve({ focused: () => false }),
		PressedRemoveFile: ($, { id }) => {
			if (!$.model.files.some((f) => f.id === id)) return $.model
			const files = $.model.files.filter((f) => f.id !== id)
			return $.evolve({ files: () => files }).emit(attachList(files))
		},
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const blocked = (props.disabledReason ?? null) !== null
		const ongoing = model.submission?.send
		const sending = isSending(model)
		// the one on its way (or waiting for the browser), with those waiting behind it; refused words offered back
		const held = ongoing?._tag === "Sending" || ongoing?._tag === "Waiting" ? ongoing : undefined
		const offered = ongoing?._tag === "Offered" ? ongoing : undefined
		const refusal = ongoing?._tag === "PutBack" ? ongoing.why : null
		const stop = showsStop(model, props)
		const ahead = blocked ? null : typeahead(model, props)
		const active = ahead === null ? 0 : Math.min(model.mention ?? 0, ahead.items.length - 1)
		const placeholder = props.placeholder ?? ((props.mentionables ?? []).length > 0 ? t(h, "composer.writeAMessageTo") : t(h, "composer.writeAMessage"))
		const queue = props.busy === true

		const suggestion = (id: string, index: number, pick: ComposerMessage, text: string, detail?: string, lead?: Native.NoTextInput<ComposerMessage>) =>
			Pressable(h, { onPress: pick, props: { ...pressFeedback(s.pressed) } })
				.key(id)
				.style({ ...s.suggestion, ...(index === active ? s.suggestionOn : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", detail === undefined || detail === "" ? text : `${text}, ${detail}`)
				.children(
					lead,
					h.text.style(s.suggestionText).prop("numberOfLines", 1).children(text),
					detail !== undefined && detail !== "" && h.text.style(s.suggestionDetail).prop("numberOfLines", 1).children(detail),
				)

		const rows = (choices: Typeahead) => {
			switch (choices.kind) {
				case "command":
					return choices.items.map((c, i) => suggestion(`/${c.name}`, i, ComposerMessage.PickedCommand({ name: c.name }), `/${c.name}`, c.description))
				case "mention":
					return choices.items.map((a, i) =>
						suggestion(a.id, i, ComposerMessage.PickedMention({ actor: a.id }), a.name, a.kind === "person" ? undefined : a.kind === "integration" ? t(h, "composer.app") : t(h, "composer.agent"), Avatar(h, { id: a.id, name: a.name, size: "xs", agent: a.kind !== "person", decorative: true })),
					)
				case "path":
					return choices.items.map((path, i) => suggestion(`path:${path}`, i, ComposerMessage.PickedPath({ path }), path, undefined, Icon(h, "doc", { size: 16, color: theme.color.muted })))
				case "channel":
					return choices.items.map((c, i) => suggestion(`#${c.id}`, i, ComposerMessage.PickedChannel({ name: c.name }), `# ${c.name}`))
				case "emoji":
					return choices.items.map((e, i) => suggestion(`:${e.name}`, i, ComposerMessage.PickedEmoji({ emoji: e.emoji }), `${e.emoji}  :${e.name}:`))
			}
		}

		const modes = props.modes ?? []
		const sendLabel = props.submitLabel ?? (queue ? t(h, "composer.queue") : t(h, "composer.send"))

		// a collapsible composer with nothing in it rests as one line, the field beside Send; focus brings the tools
		const resting = props.collapsible === true && !model.focused && model.draft === "" && model.files.length === 0 && !blocked && !sending
		const send =
			stop
				? Button(h, {
						label: t(h, "composer.stop"),
						iconOnly: true,
						size: "sm",
						tone: "primary",
						onPress: ComposerMessage.ClickedStop(),
						icon: h.view.style(s.stop),
						testID: "composer-send",
					}).key("send")
				: Button(h, {
						label: sendLabel,
						size: "sm",
						tone: "primary",
						disabled: !canSubmit(model, props),
						onPress: ComposerMessage.SubmittedDraft(),
						...(props.submitLabel === undefined ? { iconOnly: true, icon: Icon(h, "send", { size: 16, color: theme.color.accentFg }) } : {}),
						testID: "composer-send",
					}).key("send")

		return h.view.style(s.root).children(
			ahead !== null &&
				h.view
					.key("suggestions")
					.style(s.suggestions)
					.prop("accessibilityLabel", ahead.kind === "mention" ? t(h, "composer.peopleAndAgents") : ahead.kind === "path" ? t(h, "composer.files") : HEADINGS[ahead.kind])
					.children(h.text.style(s.heading).prop("importantForAccessibility", "no").children(HEADINGS[ahead.kind]), ...rows(ahead)),
			h.view.key("box").style({ ...s.box, ...(blocked ? s.boxBlocked : {}), ...(resting ? s.boxResting : {}) }).children(
			// refused once other words were written: the refused ones, to put back before them
			offered !== undefined && h.view.key("offered").style(s.offered).children(
				h.text.style(s.refusal).prop("role", "alert").prop("accessibilityLiveRegion", "polite").children(offered.why),
				h.view.style(s.held).children(
					h.text.style(s.heldWords).prop("numberOfLines", 1).children(shownWords(offered)),
					Button(h, { label: t(h, "composer.putItBack"), size: "sm", emphasis: "ghost", onPress: ComposerMessage.ClickedPutBack() }),
				),
			),
			// those sent while one is on its way wait here, in the order they will go
			...(held === undefined ? [] : held.queued.map((queued, index) =>
				h.view.key(`queued:${index}`).style(s.held).prop("accessibilityLabel", shownWords(queued)).children(
					h.text.style(s.heldWords).prop("numberOfLines", 1).children(shownWords(queued)),
					h.text.style(s.heldState).children(t(h, "composer.waitingToSend")),
				),
			)),
				props.formatting === true && model.formatting === true && !blocked &&
					h.view.style(s.formats).prop("role", "toolbar").prop("accessibilityLabel", t(h, "composer.formatting")).children(
						...FORMATS.map(([format, glyph, label]) =>
							Button(h, {
								label: t(h, label),
								iconOnly: true,
								size: "sm",
								emphasis: "ghost",
								onPress: ComposerMessage.ClickedFormat({ format }),
								icon: h.text
									.style({ ...s.glyph, ...(format === "bold" ? s.glyphBold : format === "italic" ? s.glyphItalic : format === "strike" ? s.glyphStrike : {}) })
									.prop("importantForAccessibility", "no")
									.children(glyph),
							}).key(format),
						),
					),
				(props.quotes ?? []).length > 0 &&
					h.view.key("quotes").style(s.quotes).prop("role", "list").prop("accessibilityLabel", t(h, "composer.quotes")).children(
						...(props.quotes ?? []).map((quote, i) =>
							h.view.key(`${i}:${quote.length}`).style(s.quote).children(
								h.text.style(s.quoteText).prop("numberOfLines", 1).children(quoteLine(quote)),
								Button(h, { label: t(h, "composer.removeQuote", { n: String(i + 1) }), iconOnly: true, size: "sm", emphasis: "ghost", onPress: ComposerMessage.ClickedRemoveQuote({ index: i }), icon: Icon(h, "close", { size: 14, color: theme.color.muted }) }),
							),
						),
					),
				model.files.length > 0 &&
					h.view.key("files").style(s.files).prop("role", "list").prop("accessibilityLabel", t(h, "composer.attachedFiles")).children(
						...model.files.map((file) => {
							const upload = fileUpload(file, props)
							const failed = upload._tag === "Failed"
							const state = failed ? t(h, "composer.didntUpload") : upload._tag === "Uploading" ? `${Math.round(upload.fraction * 100)}%` : formatBytes(file.size, localeRead(h)?.locale)
							const remove = Button(h, { label: t(h, "composer.removeName", { name: file.name }), iconOnly: true, size: "sm", emphasis: "ghost", onPress: ComposerMessage.PressedRemoveFile({ id: file.id }), icon: Icon(h, "close", { size: 14, color: theme.color.muted }) })
							const retry = failed && Button(h, { label: t(h, "composer.retryName", { name: file.name }), iconOnly: true, size: "sm", emphasis: "ghost", onPress: ComposerMessage.ClickedRetryFile({ id: file.id }), icon: h.text.style(s.glyph).prop("importantForAccessibility", "no").children("↻") })
							// a photo is its picture: a small tile with its state under it, Remove in the corner
							if (file.preview !== null) {
								return h.view.key(file.id).style(s.photoItem).prop("accessibilityLabel", `${file.name}, ${state}`).children(
									Image(h, { source: { uri: file.preview }, resizeMode: "cover" }).style({ ...s.photo, ...(failed ? s.photoFailed : {}) }).prop("importantForAccessibility", "no"),
									upload._tag !== "Done" && h.text.style({ ...s.fileState, ...(failed ? s.fileStateFailed : {}) }).prop("numberOfLines", 1).children(state),
									Pressable(h, { onPress: ComposerMessage.PressedRemoveFile({ id: file.id }), props: { ...pressFeedback(s.markPressed) } })
										.style(s.photoRemove)
										.prop("role", "button")
										.prop("accessibilityLabel", t(h, "composer.removeName", { name: file.name }))
										.children(h.view.style(s.mark).children(Icon(h, "close", { size: 12, color: themeOf(h).color.onMedia }))),
									retry && h.view.style(s.photoRetry).children(retry),
								)
							}
							return h.view.key(file.id).style({ ...s.file, ...(failed ? s.fileFailed : {}) }).children(
								h.view.style(s.tile).prop("importantForAccessibility", "no-hide-descendants").children(h.text.style(s.tileText).children(extensionOf(file.name))),
								h.view.style(s.fileText).children(
									h.text.style(s.fileName).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").children(file.name),
									file.size > 0 || upload._tag !== "Done" ? h.text.style({ ...s.fileState, ...(failed ? s.fileStateFailed : {}) }).children(state) : null,
								),
								retry,
								remove,
							)
						}),
					),
				h.view.key("line").style(s.line).children(
					// iOS keeps typed text in the color it was typed in: a new field per scheme repaints it
					h.input
						.key(`field-${theme.scheme}`)
						.style({ ...s.input, ...s.lineField })
						.value(model.draft)
						.placeholder(placeholder)
						.prop("multiline", true)
						.prop("editable", !blocked)
						.prop("autoFocus", props.autoFocus === true)
						.prop("placeholderTextColor", theme.color.faint)
						.prop("selectionColor", theme.color.accent)
						.prop("accessibilityLabel", props.label)
						.prop("accessibilityHint", blocked ? (props.disabledReason ?? undefined) : undefined)
						.prop("testID", "composer-field")
						.on("input", ({ value }) => {
							// the text after the caret stays put as someone types, so the caret keeps its distance from the end
							const tail = Math.max(0, model.draft.length - (model.end ?? model.caret ?? model.draft.length))
							const caret = Math.max(0, value.length - tail)
							return ComposerMessage.UpdatedDraft({ text: value, caret, end: caret })
						})
						.on("selectionChange", ({ selection }) => ComposerMessage.MovedCaret({ caret: selection.start, end: selection.end }))
						.on("focus", ComposerMessage.FocusedField())
						.on("blur", ComposerMessage.BlurredField()),
					resting && send,
				),
				blocked && h.text.style(s.reason).prop("accessibilityLiveRegion", "polite").children(props.disabledReason ?? ""),
				refusal !== null && !blocked && h.text.style(s.refusal).prop("accessibilityLiveRegion", "polite").children(refusal),
				model.attachFailed !== null && h.view.style(s.attachFailed).children(
					h.text.style(s.attachError).prop("role", "alert").prop("accessibilityLiveRegion", "polite").children(
						model.attachFailed.reason === "denied" ? picker.t(h, "filePicker.deniedFiles")
							: model.attachFailed.reason === "unavailable" ? picker.t(h, "filePicker.unavailable")
								: model.attachFailed.reason === "unreadable" ? picker.t(h, "filePicker.unreadable", { name: model.attachFailed.file ?? "" })
									: picker.t(h, "filePicker.refused", { name: model.attachFailed.file ?? "" }),
					),
					Button(h, { label: picker.t(h, "filePicker.dismiss"), size: "sm", emphasis: "ghost", onPress: ComposerMessage.PressedDismissAttach() }),
				),
				!resting && h.view.style(s.bar).children(
					// the tools scroll sideways when they outgrow the row, so Send never leaves it
					h.scroll.key("tools").horizontal(true).prop("showsHorizontalScrollIndicator", false).style(s.tools).contentContainerStyle(s.toolsRow).children(
					props.attachments === true && !blocked &&
						Menu(h, {
							key: "attach",
							props: {
								label: t(h, "composer.attachFiles"),
								iconOnly: true,
								icon: "attach",
								emphasis: "ghost",
								size: "sm",
								entries: [
									{ _tag: "Item", value: "photos", label: t(h, "composer.photos") },
									{ _tag: "Item", value: "files", label: t(h, "composer.filesSource") },
								],
							},
							onEmit: only({ RequestedPick: ({ value }) => ComposerMessage.PickedAttachSource({ value }) }),
						}),
					// the modes sit in the bar, beside the tools, so the box is one row shorter on a phone
					modes.length > 1 && !blocked &&
						h.view.style(s.modes).prop("role", "tablist").prop("accessibilityLabel", t(h, "composer.mode")).children(
							...modes.map((m) => {
								const on = modeOf(model, props) === m.id
								return Pressable(h, { onPress: ComposerMessage.ChangedMode({ mode: m.id }), props: pressFeedback(s.pressed) })
									.key(m.id)
									.style({ ...s.mode, ...(on ? s.modeOn : {}) })
									.prop("role", tabRole(themeOf(h).os))
									.prop("accessibilityState", a11yState({ selected: on }))
									.children(h.text.style({ ...s.modeText, ...(on ? s.modeTextOn : {}) }).children(m.label))
							}),
						),
					// the caller's own tools: a mode picker, a + menu of connectors and commands
					!blocked && h.slots.tools,
					props.formatting === true && !blocked &&
						Button(h, {
							label: model.formatting === true ? t(h, "composer.hideFormatting") : t(h, "composer.showFormatting"),
							iconOnly: true,
							size: "sm",
							emphasis: model.formatting === true ? "soft" : "ghost",
							onPress: ComposerMessage.ClickedFormatting(),
							icon: h.text.style(s.glyph).prop("importantForAccessibility", "no").children(t(h, "composer.aa")),
						}).key("formatting"),
					// what the person sent before, newest first: a phone has no Up key, so it lists them
					(props.history ?? []).length > 0 && !blocked && (model.draft === "" || recalling(model, props.history)) &&
						Menu(h, {
							key: "recall",
							props: {
								label: t(h, "composer.earlierMessages"),
								iconOnly: true,
								icon: "clock",
								emphasis: "ghost",
								size: "sm",
								entries: (props.history ?? []).slice(-RECALL_LISTED).reverse().map((text, at): MenuEntry => ({ _tag: "Item", value: String(at), label: oneLine(text) })),
							},
							onEmit: only({ RequestedPick: ({ value }) => ComposerMessage.PickedRecall({ at: Number(value) }) }),
						}),
					(props.shortcuts ?? []).length > 0 && !blocked &&
						Menu(h, {
							key: "shortcuts",
							props: {
								label: t(h, "composer.shortcuts"),
								iconOnly: true,
								icon: "⚡︎",
								emphasis: "ghost",
								size: "sm",
								entries: (props.shortcuts ?? []).map((sc): MenuEntry => ({ _tag: "Item", value: sc.id, label: sc.label, ...(sc.description === undefined ? {} : { description: sc.description }) })),
							},
							onEmit: only({ RequestedPick: ({ value }) => ComposerMessage.PickedShortcutMenu({ value }) }),
						}),
					props.broadcast !== undefined && !blocked &&
						Checkbox(h, {
							key: "broadcast",
							checked: model.broadcast === true,
							label: props.broadcast,
							onToggle: (checked) => ComposerMessage.ToggledBroadcast({ checked }),
						}),
					),
					h.view.style(s.spacer),
					sending && h.text.style(s.status).prop("accessibilityLiveRegion", "polite").children(ongoing?._tag === "Waiting" ? t(h, "composer.waitingToSend") : queue ? t(h, "composer.queuing") : t(h, "composer.sending")),
					(props.schedule ?? []).length > 0 && !blocked && !stop &&
						Menu(h, {
							key: "schedule",
							props: {
								label: t(h, "composer.scheduleMessage"),
								iconOnly: true,
								icon: "chevron",
								emphasis: "ghost",
								size: "sm",
								disabled: !hasContent(model),
								entries: [
									...(props.schedule ?? []).map((preset): MenuEntry => ({ _tag: "Item", value: preset.id, label: preset.label })),
									{ _tag: "Separator" },
									{ _tag: "Item", value: "custom", label: t(h, "composer.customTime") },
								],
							},
							onEmit: only({ RequestedPick: ({ value }) => ComposerMessage.PickedScheduleMenu({ value }) }),
						}),
					send,
				),
			),
		)
	},
})
