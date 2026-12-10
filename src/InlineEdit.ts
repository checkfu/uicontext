import { UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, tracking, weight } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { inlineEditLabels } from "./locale/en/inlineEdit.ts"

const { t } = labels(inlineEditLabels)

// InlineEdit: text you change where it sits, without a form: a project's name in its header, a
// task's title, a dashboard's name, a column's heading. It reads as plain text until pressed; then
// it's an input with the text selected. Enter or leaving the field saves, Escape puts the old text
// back. Empty text isn't saved unless `allowEmpty`.
//
//   InlineEdit(h, { key: "title", props: { value: model.title, label: "Project name" },
//     onEmit: { Committed: ({ value }) => Msg.Renamed({ value }) } })
//
// The text is a button named "Edit project name", so Tab reaches it and Enter or Space opens it.
// The caller owns the value: it shows what `value` says, and a refused save simply doesn't change it.

export const InlineEditProps = /* @__PURE__ */ Schema.Struct({
	value: Schema.String,
	/** what the text is, for the button and the input: "Project name" */
	label: Schema.String,
	/** shown, quieter, while the value is empty: "Untitled" */
	placeholder: Schema.optional(Schema.String),
	/** saves empty text too */
	allowEmpty: Schema.optional(Schema.Boolean),
	/** the most characters */
	maxLength: Schema.optional(Schema.Number),
	/** how big the text reads: a heading or body text; body by default */
	size: Schema.optional(Schema.Literals(["body", "title"])),
	disabled: Schema.optional(Schema.Boolean),
})
export type InlineEditProps = typeof InlineEditProps.Type

export const InlineEditEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the new text, trimmed, when it changed */
	Committed: { value: Schema.String },
})

const Message = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedText: {},
	UpdatedDraft: { value: Schema.String },
	PressedKey: { key: Schema.String },
	Blurred: {},
	Noop: {},
})

const Field = /* @__PURE__ */ Html.ref("InlineEdit.input", "input")
const Text = /* @__PURE__ */ Html.ref("InlineEdit.text", "button")
const silent = () => Message.Noop()

const styles = stylex.create({
	text: {
		display: "inline-flex",
		alignItems: "center",
		maxInlineSize: "100%",
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		marginInline: `calc(-1 * ${space.sm})`,
		paddingInline: space.sm,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: "transparent",
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		textAlign: "start",
		cursor: { default: "text", ":disabled": "default" },
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	words: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	empty: { color: color.faint },
	body: { fontSize: font.base, fontWeight: weight.regular },
	title: { fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: tracking.title },
	input: {
		boxSizing: "border-box",
		inlineSize: "100%",
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		marginInline: `calc(-1 * ${space.sm})`,
		paddingInline: space.sm,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.focusRing,
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: 0,
	},
	wrap: { display: "block", minInlineSize: 0, paddingInline: space.sm },
})

export const InlineEdit = /* @__PURE__ */ Html.component({
	name: "InlineEdit",
	props: InlineEditProps,
	model: Schema.Struct({ editing: Schema.Boolean, draft: Schema.String }),
	message: Message,
	events: InlineEditEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ editing: false, draft: "" }),
	update: {
		ClickedText: ($) =>
			$.props.disabled === true ? $.model : $.evolve({ editing: true, draft: $.props.value }).run(HtmlCommand.focus(Field, silent)).run(HtmlCommand.select(Field, silent)),
		UpdatedDraft: ($, { value }) => $.evolve({ draft: value }),
		PressedKey: ($, { key }) => {
			if (!$.model.editing) return $.model
			if (key === "Escape") return $.evolve({ editing: false }).run(HtmlCommand.focus(Text, silent))
			if (key !== "Enter") return $.model
			const value = $.model.draft.trim()
			const keep = value === $.props.value || (value === "" && $.props.allowEmpty !== true)
			const next = $.evolve({ editing: false }).run(HtmlCommand.focus(Text, silent))
			return keep ? next : next.emit(InlineEditEvents.Committed({ value }))
		},
		Blurred: ($) => {
			if (!$.model.editing) return $.model
			const value = $.model.draft.trim()
			const keep = value === $.props.value || (value === "" && $.props.allowEmpty !== true)
			const next = $.evolve({ editing: false })
			return keep ? next : next.emit(InlineEditEvents.Committed({ value }))
		},
		Noop: ($) => $.model,
	},
	view: (h, model) => {
		const props = h.props
		const size = props.size === "title" ? styles.title : styles.body
		if (model.editing)
			return h.span.attrs(sx(styles.wrap)).children(
				h.input
					.ref(Field)
					.attrs({
						type: "text",
						dir: "auto",
						"aria-label": props.label,
						maxlength: props.maxLength === undefined ? undefined : String(props.maxLength),
						placeholder: props.placeholder,
						enterkeyhint: "done",
						...sx(styles.input, size),
					})
					.value(model.draft)
					.on("input", ({ value }) => Message.UpdatedDraft({ value }))
					.on("keydown", ({ key }) => (key === "Enter" || key === "Escape" ? Message.PressedKey({ key }) : undefined), { preventDefault: true })
					.on("blur", Message.Blurred()),
			)
		const empty = props.value === ""
		// the name starts with the words on the button, so voice control can say them
		const shown = empty ? (props.placeholder ?? "Empty") : props.value
		return h.span.attrs(sx(styles.wrap)).children(
			h.button
				.ref(Text)
				.attrs({ type: "button", "aria-label": t(h, "inlineEdit.shownEditLabelValue", { shown, label: props.label.toLowerCase(), value: (empty ? t(h, "inlineEdit.empty") : "") }), disabled: props.disabled === true ? "" : undefined, ...sx(styles.text, size) })
				.on("click", Message.ClickedText())
				.children(h.span.attrs({ dir: "auto", ...sx(styles.words, empty && styles.empty) }).children(shown)),
		)
	},
})

