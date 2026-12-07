import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { localeSource } from "../locale/key.ts"
import { labels } from "../locale/labels.ts"
import { tagInputLabels } from "../locale/en/tagInput.ts"
import { admit, CREATE, shownOf, splitTags, TagInputEvents, TagInputProps } from "../TagInput.core.ts"
import { Icon } from "./Icon.ts"
import { themed, themeOf, themeSource } from "./Theme.ts"

const { t } = labels(tagInputLabels)

// TagInput on a phone: tags as chips, and a field after them. Return or a comma adds what's typed,
// a pasted "design, docs, api" adds all three, and each chip has its own remove button. Matching
// suggestions show under the field as you type; a press adds one. The rules are the browser's
// (../TagInput.core.ts): no duplicates, the most allowed, and an address's shape for `email`.
//
//   TagInput(h, { props: { label: "Labels", tags: model.labels, suggestions: allLabels },
//     onEmit: { RequestedChange: ({ tags }) => Msg.RequestedLabels({ tags }) } })

const TagInputMessage = UiSchema.TaggedEnum({
	Typed: { text: Schema.String },
	Submitted: {},
	Picked: { value: Schema.String },
	Removed: { tag: Schema.String },
})

const styles = themed((t) => ({
	root: { gap: t.space.xs },
	label: { ...t.type.control, color: t.color.fg },
	chips: {
		flexDirection: "row",
		flexWrap: "wrap",
		alignItems: "center",
		gap: t.space.xs,
		minHeight: t.density.control,
		paddingVertical: t.space.xs,
		paddingHorizontal: t.space.sm,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
		backgroundColor: t.color.panel,
	},
	invalid: { borderColor: t.color.danger },
	disabled: { opacity: 0.5 },
	chip: { flexDirection: "row", alignItems: "center", maxWidth: "100%", paddingStart: t.space.md, borderRadius: t.corner.tag, backgroundColor: t.color.selected },
	chipText: { ...t.type.control, color: t.color.fg, flexShrink: 1, paddingVertical: t.space.xs },
	chipAlone: { paddingEnd: t.space.md },
	remove: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
	pressed: { opacity: 0.6 },
	input: { ...t.type.body, fontSize: t.font.lg, lineHeight: undefined, color: t.color.fg, flexGrow: 1, minWidth: 96, minHeight: t.density.control - t.space.md, paddingHorizontal: t.space.xs },
	list: { borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.control, backgroundColor: t.color.overlay, overflow: "hidden" },
	item: { minHeight: t.density.row, justifyContent: "center", paddingHorizontal: t.space.lg, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	first: { borderTopWidth: 0 },
	itemPressed: { backgroundColor: t.color.hover },
	itemText: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	create: { color: t.color.muted },
	hint: { ...t.type.meta, fontWeight: t.weight.regular, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

/** The most suggestions shown under the field; typing narrows them. */
const SHOWN = 6

export const TagInput = Native.component({
	name: "TagInput",
	props: TagInputProps,
	model: Schema.Struct({ text: Schema.String, error: Schema.NullOr(Schema.String) }),
	message: TagInputMessage,
	events: TagInputEvents,
	reads: { theme: themeSource, locale: localeSource },
}).make({
	init: () => ({ text: "", error: null }),
	update: {
		Typed: ($, { text }) => {
			// a comma or a paste of several adds what's before it, and keeps typing after it
			if (!/[,;\n]/u.test(text)) return $.set({ text, error: text === "" ? $.model.error : null })
			const parts = text.split(/[,;\n]/u)
			const rest = parts.at(-1) ?? ""
			const { tags, error } = admit($.props, $.props.tags, splitTags(parts.slice(0, -1).join(",")))
			const out = $.set({ text: rest.trimStart(), error })
			return tags.length === $.props.tags.length ? out : out.emit(TagInputEvents.RequestedChange({ tags }))
		},
		Submitted: ($) => {
			if ($.model.text.trim() === "") return $.model
			const { tags, error } = admit($.props, $.props.tags, [$.model.text])
			return tags.length === $.props.tags.length ? $.set({ ...$.model, error }) : $.set({ text: "", error }).emit(TagInputEvents.RequestedChange({ tags }))
		},
		Picked: ($, { value }) => {
			const { tags, error } = admit($.props, $.props.tags, [value.startsWith(CREATE) ? value.slice(CREATE.length) : value])
			return tags.length === $.props.tags.length ? $.set({ ...$.model, error }) : $.set({ text: "", error }).emit(TagInputEvents.RequestedChange({ tags }))
		},
		Removed: ($, { tag }) => $.set({ ...$.model, error: null }).emit(TagInputEvents.RequestedChange({ tags: $.props.tags.filter((t) => t !== tag) })),
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const disabled = props.disabled === true
		const full = props.max !== undefined && props.tags.length >= props.max
		const typed = model.text.trim()
		// with nothing to suggest, an "Add" row would only repeat what return does
		const offered = (props.suggestions ?? []).length > 0
		const shown = typed === "" || disabled || !offered ? [] : shownOf(props, model.text).slice(0, SHOWN)
		const message = model.error ?? props.description
		// with only suggestions allowed, return takes the best match rather than the text
		const first = shown[0]
		const submit = props.suggestionsOnly === true ? (first === undefined ? undefined : TagInputMessage.Picked({ value: first.value })) : TagInputMessage.Submitted()
		let input = h.input
			.style(s.input)
			.value(model.text)
			.placeholder(props.tags.length === 0 ? props.placeholder : undefined)
			.prop("placeholderTextColor", theme.color.faint)
			.prop("selectionColor", theme.color.accent)
			.prop("editable", !disabled && !full)
			.prop("keyboardType", props.kind === "email" ? "email-address" : "default")
			.prop("autoCapitalize", "none")
			.prop("autoCorrect", false)
			.prop("returnKeyType", "done")
			.prop("submitBehavior", "submit")
			.prop("accessibilityLabel", t(h, "tagInput.addLabel", { label: props.label }))
			.prop("accessibilityHint", message)
			.on("input", ({ value }) => TagInputMessage.Typed({ text: value }))
		if (submit !== undefined) input = input.on("submit", submit)
		return h.view.style({ ...s.root, ...(disabled ? s.disabled : {}) }).children(
			h.text.style(s.label).prop("importantForAccessibility", "no").children(props.label),
			h.view.style({ ...s.chips, ...(model.error === null ? {} : s.invalid) }).prop("role", "list").prop("accessibilityLabel", props.label).children(
				props.tags.map((tag) =>
					h.view.key(tag).style({ ...s.chip, ...(disabled ? s.chipAlone : {}) }).prop("role", "listitem").children(
						h.text.style(s.chipText).prop("numberOfLines", 1).children(tag),
						!disabled &&
							Pressable(h, { onPress: TagInputMessage.Removed({ tag }), props: { pressedStyle: s.pressed, hitSlop: 6 } })
								.style(s.remove)
								.prop("role", "button")
								.prop("accessibilityLabel", t(h, "tagInput.removeTag", { tag }))
								.children(Icon(h, "close", 14)),
					),
				),
				input,
			),
			shown.length > 0 &&
				h.view.style(s.list).prop("role", "list").children(
					shown.map(({ value, label }, index) =>
						Pressable(h, { onPress: TagInputMessage.Picked({ value }), props: { pressedStyle: s.itemPressed } })
							.key(value)
							.style({ ...s.item, ...(index === 0 ? s.first : {}) })
							.prop("role", "button")
							.prop("accessibilityLabel", value.startsWith(CREATE) ? t(h, "tagInput.addLabel", { label: `“${label}”` }) : label)
							.children(
								value.startsWith(CREATE)
									? h.text.style({ ...s.itemText, ...s.create }).children(t(h, "tagInput.addLabel", { label: `“${label}”` }))
									: h.text.style(s.itemText).children(label),
							),
					),
				),
			message !== undefined &&
				h.text
					.style(model.error === null ? s.hint : s.error)
					.prop("importantForAccessibility", model.error === null ? "no" : "auto")
					.prop("accessibilityLiveRegion", model.error === null ? "none" : "polite")
					.children(message),
		)
	},
})
