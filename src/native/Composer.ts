import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { type ComposerFormat, ComposerLogic, ComposerMessage, canSubmit, hasContent, isSending, showsStop, type Typeahead, typeahead } from "../Composer.core.ts"
import { only } from "../Emit.ts"
import { labels } from "../locale/labels.ts"
import { composerLabels } from "../locale/en/composer.ts"
import type { MenuEntry } from "../Menu.core.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import { Checkbox } from "./Checkbox.ts"
import { Icon } from "./Icon.ts"
import { Menu } from "./Menu.ts"
import { themed, themeOf } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

export { ComposerEvents, ComposerProps } from "../Composer.core.ts"

const { t } = labels(composerLabels)

// The composer on a phone: the same draft, suggestions, formatting and sending as the browser's
// (../Composer.core.ts). The field grows with what's written; Return starts a new line and the
// Send button sends. "@", "#", ":" and "/" list people, files, channels, emoji or commands above
// the field, to tap. While an agent runs and nothing is written, Send is Stop. Files attach in the
// browser only, for now.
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
	modes: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs, paddingHorizontal: t.space.sm },
	mode: { minHeight: t.density.control, paddingHorizontal: t.space.lg, borderRadius: t.corner.pill, justifyContent: "center" },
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
	spacer: { flex: 1 },
	status: { ...t.type.meta, color: t.color.muted, flexShrink: 1 },
	reason: { ...t.type.meta, color: t.color.warning, paddingHorizontal: t.space.md },
	refusal: { ...t.type.meta, color: t.color.danger, paddingHorizontal: t.space.md },
	stop: { width: 10, height: 10, borderRadius: 2, backgroundColor: t.color.accentFg },
} as const))

export const Composer = Native.component(ComposerLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const blocked = (props.disabledReason ?? null) !== null
		const sending = isSending(model)
		const refusal = model.submission?.refusal ?? null
		const stop = showsStop(model, props)
		const ahead = blocked ? null : typeahead(model, props)
		const active = ahead === null ? 0 : Math.min(model.mention ?? 0, ahead.items.length - 1)
		const placeholder = props.placeholder ?? ((props.mentionables ?? []).length > 0 ? t(h, "composer.writeAMessageTo") : t(h, "composer.writeAMessage"))
		const queue = props.busy === true

		const suggestion = (id: string, index: number, pick: ComposerMessage, text: string, detail?: string, lead?: Native.NoTextInput<ComposerMessage>) =>
			Pressable(h, { onPress: pick, props: { pressedStyle: s.pressed } })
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

		return h.view.style(s.root).children(
			ahead !== null &&
				h.view
					.key("suggestions")
					.style(s.suggestions)
					.prop("accessibilityLabel", ahead.kind === "mention" ? t(h, "composer.peopleAndAgents") : ahead.kind === "path" ? t(h, "composer.files") : HEADINGS[ahead.kind])
					.children(h.text.style(s.heading).prop("importantForAccessibility", "no").children(HEADINGS[ahead.kind]), ...rows(ahead)),
			h.view.key("box").style({ ...s.box, ...(blocked ? s.boxBlocked : {}) }).children(
				modes.length > 1 && !blocked &&
					h.view.style(s.modes).prop("role", "tablist").prop("accessibilityLabel", t(h, "composer.mode")).children(
						...modes.map((m) => {
							const on = model.mode === m.id
							return Pressable(h, { ...(sending ? {} : { onPress: ComposerMessage.ChangedMode({ mode: m.id }) }), props: { disabled: sending, pressedStyle: s.pressed } })
								.key(m.id)
								.style({ ...s.mode, ...(on ? s.modeOn : {}) })
								.prop("role", "tab")
								.prop("accessibilityState", a11yState({ selected: on, disabled: sending }))
								.children(h.text.style({ ...s.modeText, ...(on ? s.modeTextOn : {}) }).children(m.label))
						}),
					),
				props.formatting === true && model.formatting === true && !blocked &&
					h.view.style(s.formats).prop("role", "toolbar").prop("accessibilityLabel", t(h, "composer.formatting")).children(
						...FORMATS.map(([format, glyph, label]) =>
							Button(h, {
								label: t(h, label),
								iconOnly: true,
								size: "sm",
								emphasis: "ghost",
								disabled: sending,
								onPress: ComposerMessage.ClickedFormat({ format }),
								icon: h.text
									.style({ ...s.glyph, ...(format === "bold" ? s.glyphBold : format === "italic" ? s.glyphItalic : format === "strike" ? s.glyphStrike : {}) })
									.prop("importantForAccessibility", "no")
									.children(glyph),
							}).key(format),
						),
					),
				h.input
					.style(s.input)
					.value(model.draft)
					.placeholder(placeholder)
					.prop("multiline", true)
					.prop("editable", !blocked && !sending)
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
					.on("selectionChange", ({ selection }) => ComposerMessage.MovedCaret({ caret: selection.start, end: selection.end })),
				blocked && h.text.style(s.reason).prop("accessibilityLiveRegion", "polite").children(props.disabledReason ?? ""),
				refusal !== null && !blocked && h.text.style(s.refusal).prop("accessibilityLiveRegion", "polite").children(refusal),
				h.view.style(s.bar).children(
					props.formatting === true && !blocked &&
						Button(h, {
							label: model.formatting === true ? t(h, "composer.hideFormatting") : t(h, "composer.showFormatting"),
							iconOnly: true,
							size: "sm",
							emphasis: model.formatting === true ? "soft" : "ghost",
							onPress: ComposerMessage.ClickedFormatting(),
							icon: h.text.style(s.glyph).prop("importantForAccessibility", "no").children(t(h, "composer.aa")),
						}).key("formatting"),
					(props.shortcuts ?? []).length > 0 && !blocked &&
						Menu(h, {
							key: "shortcuts",
							props: {
								label: t(h, "composer.shortcuts"),
								iconOnly: true,
								icon: "⚡︎",
								emphasis: "ghost",
								size: "sm",
								disabled: sending,
								entries: (props.shortcuts ?? []).map((sc): MenuEntry => ({ _tag: "Item", value: sc.id, label: sc.label, ...(sc.description === undefined ? {} : { description: sc.description }) })),
							},
							onEmit: only({ RequestedPick: ({ value }) => ComposerMessage.PickedShortcutMenu({ value }) }),
						}),
					props.broadcast !== undefined && !blocked &&
						Checkbox(h, {
							key: "broadcast",
							checked: model.broadcast === true,
							disabled: sending,
							label: props.broadcast,
							onToggle: (checked) => ComposerMessage.ToggledBroadcast({ checked }),
						}),
					h.view.style(s.spacer),
					sending && h.text.style(s.status).prop("accessibilityLiveRegion", "polite").children(queue ? t(h, "composer.queuing") : t(h, "composer.sending")),
					(props.schedule ?? []).length > 0 && !blocked && !stop &&
						Menu(h, {
							key: "schedule",
							props: {
								label: t(h, "composer.scheduleMessage"),
								iconOnly: true,
								icon: "chevron",
								emphasis: "ghost",
								size: "sm",
								disabled: sending || !hasContent(model),
								entries: [
									...(props.schedule ?? []).map((preset): MenuEntry => ({ _tag: "Item", value: preset.id, label: preset.label })),
									{ _tag: "Separator" },
									{ _tag: "Item", value: "custom", label: t(h, "composer.customTime") },
								],
							},
							onEmit: only({ RequestedPick: ({ value }) => ComposerMessage.PickedScheduleMenu({ value }) }),
						}),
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
							}).key("send"),
				),
			),
		)
	},
})
