import { Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { ShowText } from "./ShowText.ts"
import { Input } from "./FormControls.ts"
import { sx, liveRegion } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { countLabel, labels, localeOf, localeSource } from "./Locale.ts"
import { promptTemplateLabels } from "./locale/en/promptTemplate.ts"

const { t } = labels(promptTemplateLabels)

// PromptTemplate: the instructions an agent or an AI feature runs with, with {{variables}} the app
// fills in each time: a customer's name, the ticket's text, today's date. The variables stand out
// as you write; each one the app offers is listed under the editor with what it holds, a button
// that puts it where the cursor is, and a sample value. A variable the app doesn't offer is flagged
// before it ships as an empty gap, and the preview shows the prompt as it will read, with the
// samples in place.
//
//   PromptTemplate(h, { props: { label: "Reply instructions", value: agent.prompt, variables: [
//     { name: "customer.name", description: "The customer's first name", sample: "Ada" } ] },
//     onEmit: { RequestedChange: ({ value, unknown }) => Msg.EditedPrompt({ text: value, unknown }) } })
//
// A variable is a name in double braces, with or without spaces inside: {{customer.name}}.
// `renderTemplate` fills one in on the server the same way.

const NAME = /\{\{\s*([A-Za-z_][\w.]*)\s*\}\}/g

export interface TemplatePart {
	readonly text: string
	/** the variable's name, when this part is one */
	readonly variable?: string
}

/** The template in runs of plain text and variables, in order. */
export const templateParts = (text: string): ReadonlyArray<TemplatePart> => {
	const parts: Array<TemplatePart> = []
	let at = 0
	for (const match of text.matchAll(NAME)) {
		const index = match.index ?? at
		if (index > at) parts.push({ text: text.slice(at, index) })
		parts.push({ text: match[0], variable: match[1]! })
		at = index + match[0].length
	}
	if (at < text.length) parts.push({ text: text.slice(at) })
	return parts
}

/** Each variable the template uses, once, in the order it first appears. */
export const templateVariables = (text: string): ReadonlyArray<string> => [...new Set([...text.matchAll(NAME)].map((m) => m[1]!))]

/** The template with each variable replaced by its value; a variable with no value is left as written. */
export const renderTemplate = (text: string, values: Readonly<Record<string, string>>): string =>
	text.replace(NAME, (whole, name: string) => values[name] ?? whole)

export const TemplateVariable = Schema.Struct({
	/** "customer.name" */
	name: Schema.String,
	/** What it holds: "The customer's first name". */
	description: Schema.optional(Schema.String),
	/** A value to preview with: "Ada". */
	sample: Schema.optional(Schema.String),
})
export type TemplateVariable = typeof TemplateVariable.Type

export const PromptTemplateProps = Schema.Struct({
	/** The editor's name: "Instructions". */
	label: Schema.String,
	/** The template; the app keeps it and hears each change. */
	value: Schema.String,
	/** The variables the app fills in. Without it, any name goes and nothing is flagged. */
	variables: Schema.optional(Schema.Array(TemplateVariable)),
	/** The editor's height in lines before it grows; 6 by default. */
	rows: Schema.optional(Schema.Number),
	/** Starts the ids inside it, unique on the page; "prompt" by default. */
	id: Schema.optional(Schema.String),
	placeholder: Schema.optional(Schema.String),
	/** For the counts; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type PromptTemplateProps = typeof PromptTemplateProps.Type

export const PromptTemplateEvents = UiSchema.TaggedEnum({
	/** The text changed: the template, and the variables in it the app doesn't offer. */
	RequestedChange: { value: Schema.String, unknown: Schema.Array(Schema.String) },
})

const PromptTemplateMessage = UiSchema.TaggedEnum({
	UpdatedText: { text: Schema.String },
	ChangedSample: { name: Schema.String, value: Schema.String },
})

/** A press on an Insert button puts `{{name}}` at the cursor (or over the selection) and reports the new text. */
const InsertAtCursor = Mount.makeStream("PromptTemplate.InsertAtCursor", {}, (node: HTMLElement) =>
	Stream.callback<string>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const click = (event: MouseEvent) => {
					const button = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-insert]") : null
					const area = node.querySelector("textarea")
					if (button === null || area === null) return
					const token = `{{${button.dataset.insert ?? ""}}}`
					const start = area.selectionStart
					const end = area.selectionEnd
					area.focus()
					area.setRangeText(token, start, end, "end")
					Queue.offerUnsafe(queue, area.value)
				}
				node.addEventListener("click", click)
				return () => node.removeEventListener("click", click)
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	).pipe(Stream.map((text) => PromptTemplateMessage.UpdatedText({ text }))))

const values = stylex.create({ minHeight: (height: string) => ({ minBlockSize: height }) })

const styles = stylex.create({
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.lg, minInlineSize: 0 },
	head: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
	label: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	count: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	field: { display: "grid", gap: space.sm },
	// the highlighted copy and the textarea sit in one cell: the copy sets the height, so the field grows
	editor: {
		display: "grid",
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus-within": color.fg },
		borderRadius: corner.control,
		backgroundColor: color.panel,
		boxShadow: { default: "none", ":focus-within": `0 0 0 3px color-mix(in srgb, ${color.focusRing} 24%, transparent)` },
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-within": "2px solid transparent" },
	},
	editorWarn: { borderColor: color.warning },
	mirror: {
		boxSizing: "border-box",
		gridRowStart: "1",
		gridColumnStart: "1",
		margin: 0,
		borderWidth: 0,
		padding: `calc(${space.md} + ${stroke.control})`,
		fontFamily: font.mono,
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		lineHeight: 1.6,
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
		tabSize: 2,
		color: color.fg,
		pointerEvents: "none",
	},
	area: {
		boxSizing: "border-box",
		gridRowStart: "1",
		gridColumnStart: "1",
		margin: 0,
		borderWidth: 0,
		padding: `calc(${space.md} + ${stroke.control})`,
		fontFamily: font.mono,
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		lineHeight: 1.6,
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
		tabSize: 2,
		blockSize: "100%",
		overflow: "hidden",
		resize: "none",
		backgroundColor: "transparent",
		// the text shows through from the copy beneath; only the caret and selection are the textarea's own
		color: "transparent",
		caretColor: color.fg,
		outline: "none",
		"::placeholder": { color: color.faint },
		"::selection": { backgroundColor: `color-mix(in srgb, ${color.focusRing} 30%, transparent)` },
	},
	token: { borderRadius: `calc(${corner.tag} / 2)`, backgroundColor: `color-mix(in srgb, ${color.accent} 14%, transparent)`, color: color.accent, boxShadow: `0 0 0 1px color-mix(in srgb, ${color.accent} 22%, transparent)` },
	tokenUnknown: { backgroundColor: `color-mix(in srgb, ${color.warning} 18%, transparent)`, color: color.fg, boxShadow: `0 0 0 1px ${color.warning}`, textDecorationLine: "underline", textDecorationStyle: "wavy", textDecorationColor: color.warning },
	warn: { margin: 0, fontSize: font.sm, color: color.fg },
	warnMark: { color: color.warning, fontWeight: weight.semibold },
	sectionTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	vars: { display: "grid", margin: 0, padding: 0, listStyle: "none", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control },
	varRow: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr) minmax(8rem, 14rem)", "@container (max-width: 520px)": "minmax(0, 1fr)" },
		alignItems: "center",
		columnGap: space.lg,
		rowGap: space.sm,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderBlockStartWidth: { default: stroke.hairline, ":first-child": 0 },
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
	},
	varInfo: { display: "grid", gap: 2, minInlineSize: 0 },
	varTop: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	insert: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		minBlockSize: { default: 26, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.tag,
		backgroundColor: { default: color.raised, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: font.mono,
		fontSize: font.xs,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
	},
	plus: { color: color.muted },
	uses: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	unused: { fontStyle: "italic" },
	unknownTag: { fontSize: font.xs, fontWeight: weight.medium, color: color.fg, paddingInline: space.xs, borderRadius: corner.tag, backgroundColor: `color-mix(in srgb, ${color.warning} 22%, transparent)` },
	description: { margin: 0, fontSize: font.xs, color: color.muted },
	sample: { minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control }, fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" } },
	preview: {
		margin: 0,
		padding: space.md,
		borderRadius: corner.control,
		backgroundColor: color.app,
		fontFamily: font.mono,
		fontSize: font.sm,
		lineHeight: 1.6,
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
		color: color.fg,
		maxBlockSize: 320,
		overflowY: "auto",
		overscrollBehavior: "contain",
	},
	filled: { backgroundColor: `color-mix(in srgb, ${color.accent} 10%, transparent)`, borderRadius: `calc(${corner.tag} / 2)` },
	empty: { color: color.muted },
	wrap: { containerType: "inline-size", display: "grid", gap: space.sm },
})

/** Write a prompt with {{variables}}: they stand out, unknown ones are flagged, and a preview fills them in. */
export const PromptTemplate = Html.component({
	name: "PromptTemplate",
	props: PromptTemplateProps,
	model: Schema.Struct({ samples: Schema.Record(Schema.String, Schema.String) }),
	message: PromptTemplateMessage,
	events: PromptTemplateEvents,
	reads: { locale: localeSource },
}).make({
	// the text is the app's: drawn from `value`, changed only by asking; the samples are the preview's own
	init: ({ props }) => ({ samples: Object.fromEntries((props.variables ?? []).flatMap((v) => (v.sample === undefined ? [] : [[v.name, v.sample] as const]))) }),
	update: {
		UpdatedText: ($, { text }) => {
			const known = $.props.variables
			const unknown = known === undefined ? [] : templateVariables(text).filter((name) => !known.some((v) => v.name === name))
			return $.emit(PromptTemplateEvents.RequestedChange({ value: text, unknown }))
		},
		ChangedSample: ($, { name, value }) => $.evolve({ samples: (samples) => ({ ...samples, [name]: value }) }),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "prompt"
		const known = props.variables
		const text = props.value
		const used = templateVariables(text)
		const isKnown = (name: string) => known === undefined || known.some((v) => v.name === name)
		const unknown = used.filter((name) => !isKnown(name))
		const counts = new Map<string, number>()
		for (const part of templateParts(text)) if (part.variable !== undefined) counts.set(part.variable, (counts.get(part.variable) ?? 0) + 1)
		const listed: ReadonlyArray<TemplateVariable & { readonly unknown: boolean }> = [
			...(known ?? used.map((name) => ({ name }))).map((v) => ({ ...v, unknown: false })),
			...(known === undefined ? [] : unknown.map((name) => ({ name, unknown: true }))),
		]
		const lines = Math.max(1, props.rows ?? 6)
		const mirrorText = text.endsWith("\n") || text === "" ? `${text} ` : text
		const warnId = `${base}-unknown`
		return h.div.attrs(sx(styles.root)).onMount(InsertAtCursor({})).children(
			h.div.attrs(sx(styles.field)).children(
				h.div.attrs(sx(styles.head)).children(
					h.label.attrs({ for: `${base}-text`, ...sx(styles.label) }).children(props.label),
					h.span.attrs(sx(styles.count)).children(countLabel(h, text.length, "character", localeOf(h, props.locale))),
				),
				h.div.attrs(sx(styles.editor, unknown.length > 0 && styles.editorWarn, values.minHeight(`calc(${lines} * 1.6em + 2 * ${space.md})`))).children(
					h.div.attrs({ "aria-hidden": "true", ...sx(styles.mirror) }).children(
						...templateParts(mirrorText).map((part) =>
							part.variable === undefined ? part.text : h.mark.attrs(sx(styles.token, !isKnown(part.variable) && styles.tokenUnknown)).children(part.text)),
					),
					h.textarea
						.attrs({
							id: `${base}-text`,
							spellcheck: "true",
							placeholder: props.placeholder,
							"aria-describedby": unknown.length > 0 ? warnId : undefined,
							...sx(styles.area),
						})
						.value(text)
						.onMount(ShowText({ value: text }))
						.on("input", ({ value }) => PromptTemplateMessage.UpdatedText({ text: value })),
				),
				h.p.attrs({ id: warnId, role: "status", ...sx(liveRegion.quiet, styles.warn) }).children(
						!(unknown.length === 0) ? [h.span.attrs(sx(styles.warnMark)).children(t(h, "promptTemplate.unknown")),
						t(h, unknown.length === 1 ? "promptTemplate.unknownOne" : "promptTemplate.unknownMany", { names: unknown.map((name) => `{{${name}}}`).join(", ") })] : null,
					),
			),
			listed.length === 0
				? null
				: h.section.attrs({ "aria-labelledby": `${base}-vars`, ...sx(styles.wrap) }).children(
					h.h3.attrs({ id: `${base}-vars`, ...sx(styles.sectionTitle) }).children(t(h, "promptTemplate.variables")),
					h.ul.attrs(sx(styles.vars)).children(
						listed.map((v) => {
							const n = counts.get(v.name) ?? 0
							const sampleId = `${base}-sample-${v.name}`
							return h.li.key(v.name).attrs(sx(styles.varRow)).children(
								h.div.attrs(sx(styles.varInfo)).children(
									h.div.attrs(sx(styles.varTop)).children(
										h.button
											.attrs({ type: "button", "data-insert": v.name, "aria-label": t(h, "promptTemplate.insertName", { token: `{{${v.name}}}` }), ...sx(styles.insert) })
											.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.plus) }).children("+"), `{{${v.name}}}`),
										v.unknown ? h.span.attrs(sx(styles.unknownTag)).children(t(h, "promptTemplate.unknown2")) : null,
										h.span.attrs(sx(styles.uses, n === 0 && styles.unused)).children(n === 0 ? t(h, "promptTemplate.notUsed") : t(h, "promptTemplate.usedFormatcount", { formatCount: countLabel(h, n, "time", localeOf(h, props.locale)) })),
									),
									v.description === undefined ? null : h.p.attrs(sx(styles.description)).children(v.description),
								),
								Input(h, { size: "sm", style: styles.sample })
									.attrs({ id: sampleId, "aria-label": t(h, "promptTemplate.sampleForName", { name: v.name }), placeholder: t(h, "promptTemplate.sampleValue"), autocomplete: "off" })
									.value(model.samples[v.name] ?? "")
									.on("input", ({ value }) => PromptTemplateMessage.ChangedSample({ name: v.name, value })),
							)
						}),
					),
				),
			h.section.attrs({ "aria-labelledby": `${base}-preview`, ...sx(styles.wrap) }).children(
				h.h3.attrs({ id: `${base}-preview`, ...sx(styles.sectionTitle) }).children(t(h, "promptTemplate.preview")),
				h.div.attrs({ tabindex: "0", role: "region", "aria-labelledby": `${base}-preview`, ...sx(styles.preview) }).children(
					text.trim() === ""
						? h.span.attrs(sx(styles.empty)).children(t(h, "promptTemplate.thePromptShowsHere"))
						: templateParts(text).map((part) => {
							if (part.variable === undefined) return part.text
							const value = model.samples[part.variable] ?? ""
							return value === "" ? h.mark.attrs(sx(styles.token, !isKnown(part.variable) && styles.tokenUnknown)).children(part.text) : h.span.attrs(sx(styles.filled)).children(value)
						}),
				),
			),
		)
	},
})
