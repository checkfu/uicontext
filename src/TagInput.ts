import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Combobox } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { motionStyles } from "./Motion.ts"
import { type Style, sx } from "./Sx.ts"
import { touchArea } from "./touch.stylex.ts"
import { color, corner, density, elevation, font, motion, space, stroke } from "./tokens.stylex.ts"
import { formatCount } from "./domain/Format.ts"
import { iconStroke } from "./IconStroke.ts"
import { only } from "./Emit.ts"
import { labels, localeSource } from "./Locale.ts"
import { tagInputLabels } from "./locale/en/tagInput.ts"

const { t, tParts } = labels(tagInputLabels)

// TagInput: a field that turns what you type into tags: labels on an issue, people to invite by
// email, keywords. Type and press Enter or a comma to add; Backspace in the empty field removes the
// last tag, and each tag has its own remove button. Suggestions filter as you type, and pasting
// "design, docs, api" adds all three. Tags are checked as they're added: duplicates, the most allowed,
// and for `kind: "email"`, the address's shape.
//
//   TagInput(h, { props: { label: "Labels", tags: model.labels, suggestions: allLabels },
//     onEmit: { RequestedChange: ({ tags }) => Msg.RequestedLabels({ tags }) } })
//
// The kit's Combobox owns the keys, the chips and the list: arrows move through the suggestions and
// the chips, and Escape closes the list.

const styles = stylex.create({
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.sm, minInlineSize: 0 },
	label: { justifySelf: "start", fontSize: font.sm, fontWeight: 500, color: color.fg },
	chips: {
		boxSizing: "border-box",
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.xs,
		inlineSize: "100%",
		minBlockSize: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": `calc(${density.control} + 2px)` },
		// on a touch screen the typing line fills the box, so it's a whole target
		paddingBlock: { default: space.xs, "@media (pointer: coarse)": 0 },
		paddingInline: space.xs,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: {
			default: color.controlLine,
			":focus-within": color.fg,
			":is([data-invalid])": color.danger,
			":is([data-disabled])": color.lineStrong,
		},
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":is([data-disabled])": color.raised },
		boxShadow: { default: "none", ":focus-within": `0 0 0 3px color-mix(in srgb, ${color.focusRing} 24%, transparent)` },
		cursor: "text",
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	chip: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xxs,
		maxInlineSize: "100%",
		minInlineSize: 0,
		blockSize: { default: `calc(${density.control} - 8px)`, "@media (pointer: coarse)": 30 },
		paddingInlineStart: space.sm,
		paddingInlineEnd: space.xxs,
		borderRadius: corner.tag,
		backgroundColor: { default: color.selected, ":focus-visible": color.lineStrong },
		color: color.fg,
		fontSize: font.sm,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		cursor: "default",
	},
	chipText: { minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	remove: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		inlineSize: { default: 20, "@media (pointer: coarse)": 26 },
		blockSize: { default: 20, "@media (pointer: coarse)": 26 },
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		cursor: "pointer",
		WebkitTapHighlightColor: "transparent",
		// a finger gets 44px around the small ×
		position: { default: null, "@media (pointer: coarse)": "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	input: {
		flexGrow: 1,
		flexBasis: 80,
		minInlineSize: 80,
		blockSize: { default: `calc(${density.control} - 8px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.xs,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		outline: "none",
		"::placeholder": { color: color.faint },
	},
	positioner: { margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", overflow: "visible", zIndex: 50 },
	popup: {
		boxSizing: "border-box",
		inlineSize: "var(--anchor-width)",
		maxBlockSize: "min(280px, var(--available-height))",
		overflowY: "auto",
		overscrollBehavior: "contain",
		padding: space.xs,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.popover,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
	},
	item: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minBlockSize: density.control,
		paddingInline: space.md,
		borderRadius: `calc(${corner.control} - 2px)`,
		fontSize: font.base,
		cursor: "default",
		backgroundColor: { default: "transparent", ":is([data-highlighted])": color.hover },
		overflowWrap: "anywhere",
	},
	create: { color: color.muted },
	createValue: { color: color.fg, fontWeight: 500 },
	hint: { margin: 0, fontSize: font.sm, color: color.muted },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
})

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u

/** The tags a typed or pasted text asks for: split on commas, semicolons and new lines, trimmed. */
export const splitTags = (text: string): ReadonlyArray<string> =>
	text.split(/[,;\n\r\t]+/u).map((t) => t.trim()).filter((t) => t !== "")

export const TagInputProps = Schema.Struct({
	/** What the tags are: "Labels", "Invite by email". */
	label: Schema.String,
	/** The tags so far. The caller keeps them and stores what `RequestedChange` asks for. */
	tags: Schema.Array(Schema.String),
	/** Tags to offer as you type: the labels a workspace already has, the people you work with. */
	suggestions: Schema.optional(Schema.Array(Schema.String)),
	/** Only suggestions can be added, not new text: a fixed set of labels. */
	suggestionsOnly: Schema.optional(Schema.Boolean),
	/** `email` checks each tag is an address and opens the email keyboard on a phone. */
	kind: Schema.optional(Schema.Literals(["text", "email"])),
	/** The most tags allowed. */
	max: Schema.optional(Schema.Number),
	placeholder: Schema.optional(Schema.String),
	/** A line under the field. */
	description: Schema.optional(Schema.String),
	disabled: Schema.optional(Schema.Boolean),
	/** Submits each tag under this form field name. */
	name: Schema.optional(Schema.String),
})
export type TagInputProps = typeof TagInputProps.Type

export const TagInputEvents = UiSchema.TaggedEnum({
	/** The tags asked for, all of them: store them and pass them back as `tags`. */
	RequestedChange: { tags: Schema.Array(Schema.String) },
})

export const TagInputMessage = UiSchema.TaggedEnum({
	RequestedOpenList: {},
	RequestedCloseList: {},
	RequestedText: { text: Schema.String },
	HighlightedSuggestion: { value: Schema.NullOr(Schema.String) },
	PickedTags: { tags: Schema.Array(Schema.String) },
	PressedEnter: {},
	PressedComma: {},
	PastedText: { text: Schema.String },
})

const CREATE = "\u0000create:"

/** The rows the list shows for `text`: what you typed first, so Enter adds it; an exact suggestion takes its place. */
const shownOf = (props: TagInputProps, text: string) => {
	const typed = text.trim()
	const suggestions = (props.suggestions ?? []).filter((s) => !props.tags.some((t) => t.toLowerCase() === s.toLowerCase()))
	const matches = typed === "" ? suggestions : suggestions.filter((s) => s.toLowerCase().includes(typed.toLowerCase()))
	const exact = matches.find((s) => s.toLowerCase() === typed.toLowerCase())
	const canCreate = typed !== "" && exact === undefined && props.suggestionsOnly !== true && !props.tags.some((t) => t.toLowerCase() === typed.toLowerCase())
	const createItem = canCreate ? [{ value: CREATE + typed, label: typed }] : []
	return [...createItem, ...(exact === undefined ? matches : [exact, ...matches.filter((s) => s !== exact)]).map((s) => ({ value: s, label: s }))]
}

/** The tags `candidates` add to `tags`, and why any were refused. */
const admit = (props: TagInputProps, tags: ReadonlyArray<string>, candidates: ReadonlyArray<string>) => {
	const next = [...tags]
	const refused: Array<string> = []
	let full = false
	for (const candidate of candidates) {
		const tag = candidate.trim()
		if (tag === "") continue
		if (next.some((t) => t.toLowerCase() === tag.toLowerCase())) {
			refused.push(`“${tag}” is already added.`)
			continue
		}
		if (props.kind === "email" && !EMAIL.test(tag)) {
			refused.push(`“${tag}” isn't an email address.`)
			continue
		}
		if (props.suggestionsOnly === true && !(props.suggestions ?? []).includes(tag)) {
			refused.push(`“${tag}” isn't one of the choices.`)
			continue
		}
		if (props.max !== undefined && next.length >= props.max) {
			full = true
			continue
		}
		next.push(tag)
	}
	const error = full ? `Up to ${formatCount(props.max ?? 0, "tag")}.` : refused.length === 1 ? refused[0]! : refused.length > 1 ? `${refused.length} weren't added: ${refused[0]!}` : null
	return { tags: next, error }
}

export const TagInput = Html.component({
	name: "TagInput",
	props: TagInputProps,
	model: Schema.Struct({ open: Schema.Boolean, text: Schema.String, highlighted: Schema.NullOr(Schema.String), error: Schema.NullOr(Schema.String), added: Schema.NullOr(Schema.String) }),
	message: TagInputMessage,
	events: TagInputEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ open: false, text: "", highlighted: null, error: null, added: null }),
	update: {
		RequestedOpenList: ($) => ($.props.disabled === true ? $.model : $.evolve({ open: true })),
		RequestedCloseList: ($) => $.evolve({ open: false }),
		// typing clears the last refusal; a comma typed or pasted mid-text adds what came before it
		// the kit also asks for empty text after each pick, which mustn't wipe the reason a tag was refused
		// Keys typed right after a tag was added can reach here before the field has been cleared on
		// screen, as "docsB" then "docsBU" after "docs,": drop the text that was just added until the
		// field shows the cleared text, and keep what came after it
		RequestedText: ($, { text: raw }) => {
			const added = $.model.added !== null && $.model.added !== "" && raw.startsWith($.model.added) ? $.model.added : null
			const text = added === null ? raw : raw.slice(added.length)
			if (text === $.model.text && added === $.model.added) return $.model
			return $.evolve({ text, added, error: text === "" ? $.model.error : null })
		},
		HighlightedSuggestion: ($, { value }) => $.evolve({ highlighted: value }),
		PickedTags: ($, { tags }) => {
			const created = tags.filter((t) => t.startsWith(CREATE)).map((t) => t.slice(CREATE.length))
			const kept = tags.filter((t) => !t.startsWith(CREATE))
			// Enter on a row of a list drawn before the last keys (the list can lag fast typing, as "Add
			// “BU”" for "BUG"): the person meant the text as it is now
			const rows = shownOf($.props, $.model.text).map((r) => r.value)
			const added = [...created.map((t) => CREATE + t), ...kept.filter((t) => !$.props.tags.includes(t))]
			if (added.some((t) => !rows.includes(t))) {
				if ($.model.text.trim() === "") return $.model
				const { tags: next, error } = admit($.props, $.props.tags, [$.model.text])
				return next.length === $.props.tags.length ? $.evolve({ error }) : $.evolve({ text: "", added: $.model.text, error }).emit(TagInputEvents.RequestedChange({ tags: next }))
			}
			// the kit removed a chip, or added a suggestion; a "create" row adds the typed text
			if (created.length === 0) {
				const { tags: next, error } = kept.length > $.props.tags.length ? admit($.props, $.props.tags, kept.slice($.props.tags.length)) : { tags: kept, error: null }
				return $.evolve({ text: "", added: $.model.text, error }).emit(TagInputEvents.RequestedChange({ tags: next }))
			}
			const { tags: next, error } = admit($.props, kept, created)
			return error === null ? $.evolve({ text: "", added: $.model.text, error: null }).emit(TagInputEvents.RequestedChange({ tags: next })) : $.evolve({ error })
		},
		// Enter with no row highlighted: add the typed text, or say why it can't be
		PressedEnter: ($) => {
			// decided here, on the text as it is now: the view that heard the key can lag fast typing
			if ($.model.text.trim() === "" || ($.model.open && shownOf($.props, $.model.text).length > 0 && $.model.highlighted !== null)) return $.model
			const { tags, error } = admit($.props, $.props.tags, [$.model.text])
			return tags.length === $.props.tags.length ? $.evolve({ error }) : $.evolve({ text: "", added: $.model.text, error }).emit(TagInputEvents.RequestedChange({ tags }))
		},
		PressedComma: ($) => {
			if ($.model.text.trim() === "") return $.model
			const { tags, error } = admit($.props, $.props.tags, [$.model.text])
			return tags.length === $.props.tags.length ? $.evolve({ error }) : $.evolve({ text: "", added: $.model.text, error }).emit(TagInputEvents.RequestedChange({ tags }))
		},
		PastedText: ($, { text }) => {
			const { tags, error } = admit($.props, $.props.tags, splitTags($.model.text + text))
			return $.evolve({ text: "", added: $.model.text, error }).emit(TagInputEvents.RequestedChange({ tags }))
		},
	},
	view: (h, model) => {
		const props = h.props
		const typed = model.text.trim()
		const shown = shownOf(props, model.text)
		const items = [...shown, ...props.tags.map((t) => ({ value: t, label: t }))]
		const labelId = h.id("label")
		const messageId = h.id("message")
		const message = model.error ?? props.description
		const full = props.max !== undefined && props.tags.length >= props.max
		return h.div.attrs(sx(styles.root)).children(
			h.span.attrs({ id: labelId, ...sx(styles.label) }).children(props.label),
			Combobox(h, {
				props: {
					open: model.open && shown.length > 0,
					inputValue: model.text,
					items,
					filteredItems: shown,
					value: props.tags,
					multiple: true,
					autoHighlight: typed !== "",
					openOnInputClick: true,
					disabled: props.disabled === true,
					...(props.name === undefined ? {} : { name: props.name }),
					removedLabel: "removed",
					side: "bottom",
					align: "start",
					sideOffset: 4,
				},
				onEmit: only({
					RequestedOpen: () => TagInputMessage.RequestedOpenList(),
					RequestedClose: () => TagInputMessage.RequestedCloseList(),
					Picked: ({ value }) => TagInputMessage.PickedTags({ tags: Array.isArray(value) ? value : [] }),
					RequestedInputValue: ({ inputValue }) => TagInputMessage.RequestedText({ text: inputValue }),
					Highlighted: ({ value }) => TagInputMessage.HighlightedSuggestion({ value }),
				}),
				view: (combobox) =>
					h.div.children(
					// the whole box is the anchor, so the list opens under it at its width
					combobox.inputGroup(combobox.chips(h.div)).attrs({ "data-invalid": model.error === null ? undefined : "", "data-disabled": props.disabled === true ? "" : undefined, ...sx(styles.chips) }).children(
						props.tags.map((tag) =>
							combobox.chip({ element: h.div.attrs(sx(styles.chip)), value: tag }).children(
								h.span.attrs({ title: tag, ...sx(styles.chipText) }).children(tag),
								props.disabled === true
									? null
									: combobox.chipRemove({ element: h.button.attrs({ type: "button", "aria-label": t(h, "tagInput.removeTag", { tag }), ...sx(styles.remove) }), value: tag }).children(
											h.svg.attrs({ width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true" }).children(
												h.path.attrs({ d: "M3 3l6 6M9 3l-6 6", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", ...sx(iconStroke.w150) }),
											),
										),
							)),
						combobox.input(
							h.input
								.attrs({
									"aria-labelledby": labelId,
									"aria-describedby": message === undefined ? undefined : messageId,
									"aria-invalid": model.error === null ? undefined : "true",
									placeholder: props.tags.length === 0 ? props.placeholder : undefined,
									type: props.kind === "email" ? "email" : "text",
									inputmode: props.kind === "email" ? "email" : undefined,
									autocomplete: "off",
									enterkeyhint: "enter",
									readonly: full ? "" : undefined,
									...sx(styles.input),
								})
								// Enter on typed text, even before this view has caught up with it: the caret says there is some
								.on("keydown", ({ key, composing, selectionStart }) => (composing ? undefined : key === "," ? TagInputMessage.PressedComma() : key === "Enter" && (typed !== "" || (selectionStart ?? 0) > 0) ? TagInputMessage.PressedEnter() : undefined), { preventDefault: true })
								.on("paste", ({ text }) => (splitTags(text).length > 1 ? TagInputMessage.PastedText({ text }) : undefined), { preventDefault: true }),
						),
					),
					combobox.positioner(h.div.attrs(sx(styles.positioner))).children(
						combobox.popup(h.div.attrs(sx(styles.popup, motionStyles.popup))).children(
							combobox.list(h.div).children(
								combobox.items.map(({ value, label }) =>
									combobox.item({ element: h.div.attrs(sx(styles.item)), value }).children(
										value.startsWith(CREATE)
											? h.span.attrs(sx(styles.create)).children(...tParts(h, "tagInput.addLabel", { label: h.span.attrs(sx(styles.createValue)).children(`“${label}”`) }))
											: label,
									)),
							),
						),
					),
					),
			}),
			message === undefined
				? null
				: h.p.attrs({ id: messageId, role: model.error === null ? undefined : "alert", ...sx(model.error === null ? styles.hint : styles.error) }).children(message),
		)
	},
})
