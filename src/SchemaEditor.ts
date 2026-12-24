import { Component, UiSchema, type View } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Checkbox } from "./Checkbox.ts"
import { CodeBlock } from "./CodeBlock.ts"
import { Input, Select } from "./FormControls.ts"
import { sx } from "./Sx.ts"
import { TagInput } from "./TagInput.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { schemaEditorLabels } from "./locale/en/schemaEditor.ts"

const { t } = labels(schemaEditorLabels)

// SchemaEditor: the shape of some data, field by field: a tool's parameters for an agent, the
// structured output a model must return, a webhook's payload, a form's fields. Each field has a
// name, a type, whether it's required and what it's for; a choice lists its values, an object holds
// fields of its own, and a list says what it holds. Enter in a name adds the next field, Alt with
// Up or Down moves one. Names that clash or that code can't use are marked. JSON shows the JSON
// Schema it makes, to copy.
//
//   SchemaEditor(h, { props: { label: "Parameters", value: model.fields },
//     onEmit: { RequestedChange: ({ value, valid }) => Msg.ChangedParams({ value, valid }) } })
//
// `toJsonSchema` and `fromJsonSchema` convert, and `fieldProblems` checks, without the editor.

export const FieldType = /* @__PURE__ */ Schema.Literals(["string", "number", "integer", "boolean", "enum", "object", "array"])
export type FieldType = typeof FieldType.Type

export const SchemaField = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** The object or list it sits in; null at the top. */
	parent: Schema.NullOr(Schema.String),
	name: Schema.String,
	type: FieldType,
	description: Schema.String,
	required: Schema.Boolean,
	/** A choice's values. */
	values: Schema.optional(Schema.Array(Schema.String)),
	/** What a list holds; a list of objects holds the fields under it. */
	items: Schema.optional(Schema.Literals(["string", "number", "integer", "boolean", "object"])),
})
export type SchemaField = typeof SchemaField.Type

const typeNames: Record<FieldType, string> = { string: "Text", number: "Number", integer: "Whole number", boolean: "Yes or no", enum: "Choice", object: "Object", array: "List" }
const itemNames = { string: "text", number: "numbers", integer: "whole numbers", boolean: "yes or no", object: "objects" } as const

const holdsFields = (f: SchemaField) => f.type === "object" || (f.type === "array" && f.items === "object")

type Json = { readonly [k: string]: unknown }

/** The fields as a JSON Schema object. */
export const toJsonSchema = (fields: ReadonlyArray<SchemaField>, parent: string | null = null): Json => {
	const here = fields.filter((f) => f.parent === parent)
	const one = (f: SchemaField): Json => {
		const description = f.description.trim() === "" ? {} : { description: f.description.trim() }
		if (f.type === "enum") return { type: "string", enum: f.values ?? [], ...description }
		if (f.type === "object") return { ...toJsonSchema(fields, f.id), ...description }
		if (f.type === "array") return { type: "array", items: f.items === "object" ? toJsonSchema(fields, f.id) : { type: f.items ?? "string" }, ...description }
		return { type: f.type, ...description }
	}
	const required = here.filter((f) => f.required && f.name.trim() !== "").map((f) => f.name.trim())
	return {
		type: "object",
		properties: Object.fromEntries(here.filter((f) => f.name.trim() !== "").map((f) => [f.name.trim(), one(f)])),
		...(required.length === 0 ? {} : { required }),
		additionalProperties: false,
	}
}

/** Fields from a JSON Schema object, as far as the editor's types go; anything else reads as text. */
export const fromJsonSchema = (schema: Json): ReadonlyArray<SchemaField> => {
	const out: Array<SchemaField> = []
	let next = 0
	const walk = (s: Json, parent: string | null) => {
		const props = (s.properties ?? {}) as Record<string, Json>
		const required = new Set(Array.isArray(s.required) ? (s.required as ReadonlyArray<string>) : [])
		for (const [name, p] of Object.entries(props)) {
			const id = `f${++next}`
			const description = typeof p.description === "string" ? p.description : ""
			const base = { id, parent, name, description, required: required.has(name) }
			if (Array.isArray(p.enum)) out.push({ ...base, type: "enum", values: p.enum.map(String) })
			else if (p.type === "object") {
				out.push({ ...base, type: "object" })
				walk(p, id)
			} else if (p.type === "array") {
				const items = (p.items ?? {}) as Json
				const kind = items.type === "object" ? "object" : items.type === "number" || items.type === "integer" || items.type === "boolean" ? items.type : "string"
				out.push({ ...base, type: "array", items: kind })
				if (kind === "object") walk(items, id)
			} else out.push({ ...base, type: p.type === "number" || p.type === "integer" || p.type === "boolean" ? p.type : "string" })
		}
	}
	walk(schema, null)
	return out
}

/** By field id, what's wrong with it: an empty or unusable name, a name used twice beside it, a choice with no values. */
export const fieldProblems = (fields: ReadonlyArray<SchemaField>): ReadonlyMap<string, string> => {
	const out = new Map<string, string>()
	for (const f of fields) {
		const name = f.name.trim()
		if (name === "") out.set(f.id, "Give it a name.")
		else if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) out.set(f.id, "Use letters, digits and _, starting with a letter.")
		else if (fields.some((g) => g.id !== f.id && g.parent === f.parent && g.name.trim() === name)) out.set(f.id, `Another field here is called ${name}.`)
		else if (f.type === "enum" && (f.values ?? []).length === 0) out.set(f.id, "Add the values to choose from.")
	}
	return out
}

export const SchemaEditorProps = /* @__PURE__ */ Schema.Struct({
	/** What the fields describe: "Parameters". */
	label: Schema.String,
	value: Schema.Array(SchemaField),
	/** Starts the ids inside it, unique on the page; "schema" by default. */
	id: Schema.optional(Schema.String),
})
export type SchemaEditorProps = typeof SchemaEditorProps.Type

export const SchemaEditorEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** The fields changed; `valid` when none has a problem. */
	RequestedChange: { value: Schema.Array(SchemaField), valid: Schema.Boolean },
})

const SchemaEditorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedField: { id: Schema.String, patch: Schema.Struct({ name: Schema.optional(Schema.String), description: Schema.optional(Schema.String), required: Schema.optional(Schema.Boolean), values: Schema.optional(Schema.Array(Schema.String)) }) },
	PickedType: { id: Schema.String, type: Schema.String },
	AddedField: { parent: Schema.NullOr(Schema.String), after: Schema.NullOr(Schema.String) },
	RemovedField: { id: Schema.String },
	MovedField: { id: Schema.String, by: Schema.Number },
	ToggledJson: {},
})

const NameRef = /* @__PURE__ */ Html.ref("SchemaEditor.name", "input")
const silent = () => Component.noop

const styles = stylex.create({
	root: { display: "grid", gap: space.md, minInlineSize: 0, containerType: "inline-size", inlineSize: "100%" },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	list: { display: "grid", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	nested: { paddingInlineStart: space.xl, borderInlineStartWidth: stroke.hairline, borderInlineStartStyle: "solid", borderInlineStartColor: color.line, marginInlineStart: space.md },
	field: { display: "grid", gap: space.sm, padding: space.md, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	bad: { borderColor: color.danger },
	row: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(8rem, 1fr) 10rem auto auto", "@container (max-width: 520px)": "minmax(0, 1fr) minmax(0, 1fr)" },
		gap: space.sm,
		alignItems: "center",
	},
	name: { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" },
	required: { display: "inline-flex", alignItems: "center", gap: space.xs, fontSize: font.sm, color: color.fg, whiteSpace: "nowrap" },
	actions: { display: "inline-flex", alignItems: "center", gap: space.xxs, justifySelf: "end" },
	icon: {
		display: "inline-grid",
		placeItems: "center",
		inlineSize: { default: density.control, "@media (pointer: coarse)": 44 },
		blockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":disabled": color.faint },
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
	},
	problem: { margin: 0, fontSize: font.xs, color: color.danger },
	button: {
		justifySelf: "start",
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
	},
	toggle: { borderStyle: "solid" },
	summary: { margin: 0, fontSize: font.xs, color: color.muted },
})

const icon = <M>(h: Html.H<M>, d: string) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "14", height: "14", fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round" }),
	)

const changed = (value: ReadonlyArray<SchemaField>) => SchemaEditorEvents.RequestedChange({ value, valid: fieldProblems(value).size === 0 })

// a field and everything under it
const branchOf = (fields: ReadonlyArray<SchemaField>, id: string): ReadonlyArray<string> => [id, ...fields.filter((f) => f.parent === id).flatMap((f) => branchOf(fields, f.id))]

/** Fields with a name, a type, required and a description each, objects and lists of them nested, checked, and their JSON Schema. */
export const SchemaEditor = /* @__PURE__ */ Html.component({
	name: "SchemaEditor",
	props: SchemaEditorProps,
	model: Schema.Struct({ value: Schema.Array(SchemaField), json: Schema.Boolean, made: Schema.Number }),
	message: SchemaEditorMessage,
	events: SchemaEditorEvents,
	reads: { locale: localeSource },
}).make({
	init: ({ props }) => ({ value: props.value, json: false, made: props.value.length }),
	update: {
		UpdatedField: ($, { id, patch }) => {
			const value = $.model.value.map((f): SchemaField => {
				if (f.id !== id) return f
				return {
					...f,
					...(patch.name === undefined ? {} : { name: patch.name }),
					...(patch.description === undefined ? {} : { description: patch.description }),
					...(patch.required === undefined ? {} : { required: patch.required }),
					...(patch.values === undefined ? {} : { values: patch.values }),
				}
			})
			return $.evolve({ value }).emit(changed(value))
		},
		PickedType: ($, { id, type }) => {
			const [kind, items] = type.split(":") as [FieldType, SchemaField["items"]]
			const keepsFields = kind === "object" || (kind === "array" && items === "object")
			// a field that no longer holds fields lets go of them
			const drop = new Set(keepsFields ? [] : branchOf($.model.value, id).slice(1))
			const value = $.model.value
				.filter((f) => !drop.has(f.id))
				.map((f) => {
					if (f.id !== id) return f
					const { items: _items, values: _values, ...rest } = f
					return { ...rest, type: kind, ...(kind === "array" && items !== undefined ? { items } : {}), ...(kind === "enum" ? { values: f.values ?? [] } : {}) }
				})
			return $.evolve({ value }).emit(changed(value))
		},
		AddedField: ($, { parent, after }) => {
			const made = $.model.made + 1
			const id = `field-${made}`
			const field: SchemaField = { id, parent, name: "", type: "string", description: "", required: false }
			// siblings keep the list's order, so a new field goes just after the one it follows, or last
			const at = after === null ? $.model.value.length : $.model.value.findIndex((f) => f.id === after) + 1
			const value = [...$.model.value.slice(0, at), field, ...$.model.value.slice(at)]
			return $.evolve({ value, made }).emit(changed(value)).run(HtmlCommand.focus(NameRef.at(id), silent))
		},
		RemovedField: ($, { id }) => {
			const drop = new Set(branchOf($.model.value, id))
			const removed = $.model.value.find((f) => f.id === id)
			const siblings = $.model.value.filter((f) => f.parent === removed?.parent)
			const i = siblings.findIndex((f) => f.id === id)
			const neighbour = siblings[i + 1] ?? siblings[i - 1]
			const value = $.model.value.filter((f) => !drop.has(f.id))
			const next = $.evolve({ value }).emit(changed(value))
			return neighbour === undefined ? next : next.run(HtmlCommand.focus(NameRef.at(neighbour.id), silent))
		},
		MovedField: ($, { id, by }) => {
			const field = $.model.value.find((f) => f.id === id)
			if (field === undefined) return $.model
			const siblings = $.model.value.filter((f) => f.parent === field.parent)
			const other = siblings[siblings.findIndex((f) => f.id === id) + by]
			if (other === undefined) return $.model
			// trading places with the sibling beside it
			const value = $.model.value.map((f) => (f.id === id ? other : f.id === other.id ? field : f))
			return $.evolve({ value }).emit(changed(value)).run(HtmlCommand.focus(NameRef.at(id), silent))
		},
		ToggledJson: ($) => $.evolve({ json: !$.model.json }),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "schema"
		const fields = model.value
		const problems = fieldProblems(fields)
		const level = (f: SchemaField) => {
			let n = 1
			for (let p = f.parent; p !== null && n <= fields.length; p = fields.find((g) => g.id === p)?.parent ?? null) n++
			return n
		}
		const list = (parent: string | null): View.Content<typeof SchemaEditorMessage.Type> => {
			const here = fields.filter((f) => f.parent === parent)
			return h.ul.attrs(sx(styles.list, parent !== null && styles.nested)).children(
				...here.map((f, i) => {
					const problem = problems.get(f.id)
					const label = f.name.trim() === "" ? `field ${i + 1}` : f.name.trim()
					const typeValue = f.type === "array" ? `array:${f.items ?? "string"}` : f.type
					return h.li.key(f.id).attrs({ "aria-labelledby": `${base}-${f.id}-name`, ...sx(styles.field, problem !== undefined && styles.bad) }).children(
						h.div.attrs(sx(styles.row)).children(
							Input(h, { size: "sm", invalid: problem !== undefined && f.name.trim() !== "", style: styles.name })
								.ref(NameRef.at(f.id))
								.attrs({
									id: `${base}-${f.id}-name`,
									type: "text",
									placeholder: t(h, "schemaEditor.name"),
									spellcheck: "false",
									autocapitalize: "off",
									"aria-label": t(h, "schemaEditor.nameLevelLevel", { level: level(f) }),
									"aria-describedby": problem === undefined ? undefined : `${base}-${f.id}-problem`,
								})
								.value(f.name)
								.on("input", ({ value }) => SchemaEditorMessage.UpdatedField({ id: f.id, patch: { name: value } }))
								.on("keydown", ({ key, alt }) =>
									key === "Enter" ? SchemaEditorMessage.AddedField({ parent: f.parent, after: f.id })
									: alt && key === "ArrowUp" ? SchemaEditorMessage.MovedField({ id: f.id, by: -1 })
									: alt && key === "ArrowDown" ? SchemaEditorMessage.MovedField({ id: f.id, by: 1 })
									: undefined, { preventDefault: true }),
							Select(h, { size: "sm" })
								.attrs({ "aria-label": t(h, "schemaEditor.typeOfLabel", { label }) })
								.value(typeValue)
								.on("change", ({ value }) => SchemaEditorMessage.PickedType({ id: f.id, type: value }))
								.children(
									(["string", "number", "integer", "boolean", "enum", "object"] as const).map((t) => h.option.key(t).attrs({ value: t }).children(typeNames[t])),
									(["string", "number", "integer", "boolean", "object"] as const).map((kind) => h.option.key(`a-${kind}`).attrs({ value: `array:${kind}` }).children(t(h, "schemaEditor.listOfValue", { value: itemNames[kind] }))),
								),
							h.span.attrs(sx(styles.required)).children(
								Checkbox(h, { key: `req-${f.id}`, checked: f.required, label: t(h, "schemaEditor.required"), onToggle: (on) => SchemaEditorMessage.UpdatedField({ id: f.id, patch: { required: on } }) }),
							),
							h.span.attrs(sx(styles.actions)).children(
								h.button.attrs({ type: "button", "aria-label": t(h, "schemaEditor.moveLabelUp", { label }), title: t(h, "schemaEditor.moveUpAlt"), ...sx(styles.icon) }).disabled(i === 0).on("click", SchemaEditorMessage.MovedField({ id: f.id, by: -1 })).children(icon(h, "M8 12V4M4.5 7.5L8 4l3.5 3.5")),
								h.button.attrs({ type: "button", "aria-label": t(h, "schemaEditor.moveLabelDown", { label }), title: t(h, "schemaEditor.moveDownAlt"), ...sx(styles.icon) }).disabled(i === here.length - 1).on("click", SchemaEditorMessage.MovedField({ id: f.id, by: 1 })).children(icon(h, "M8 4v8M4.5 8.5L8 12l3.5-3.5")),
								h.button.attrs({ type: "button", "aria-label": t(h, "schemaEditor.removeLabel", { label }), title: t(h, "schemaEditor.remove"), ...sx(styles.icon) }).on("click", SchemaEditorMessage.RemovedField({ id: f.id })).children(icon(h, "M4 4l8 8M12 4l-8 8")),
							),
						),
						Input(h, { size: "sm" })
							.attrs({ type: "text", placeholder: t(h, "schemaEditor.whatItSFor"), "aria-label": t(h, "schemaEditor.descriptionOfLabel", { label }) })
							.value(f.description)
							.on("input", ({ value }) => SchemaEditorMessage.UpdatedField({ id: f.id, patch: { description: value } })),
						f.type === "enum"
							? TagInput(h, {
								key: `values-${f.id}`,
								props: { label: t(h, "schemaEditor.valuesOfLabel", { label }), tags: f.values ?? [], placeholder: t(h, "schemaEditor.typeAValueThen") },
								onEmit: { RequestedChange: ({ tags }) => SchemaEditorMessage.UpdatedField({ id: f.id, patch: { values: tags } }) },
							})
							: null,
						problem === undefined ? null : h.p.attrs({ id: `${base}-${f.id}-problem`, ...sx(styles.problem) }).children(problem),
						holdsFields(f) ? [list(f.id), h.button.key("add").attrs({ type: "button", ...sx(styles.button) }).on("click", SchemaEditorMessage.AddedField({ parent: f.id, after: null })).children(t(h, "schemaEditor.addAFieldTo", { label }))] : null,
					)
				}),
			)
		}
		const top = fields.filter((f) => f.parent === null).length
		return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h3.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(props.label),
				h.button
					.attrs({ type: "button", "aria-pressed": model.json ? "true" : "false", ...sx(styles.button, styles.toggle) })
					.on("click", SchemaEditorMessage.ToggledJson())
					.children(t(h, "schemaEditor.jsonSchema")),
			),
			model.json
				? CodeBlock(h, { key: "json", props: { code: JSON.stringify(toJsonSchema(fields), null, 2), language: "json", filename: "schema.json" } })
				: [
					top === 0 ? h.p.key("none").attrs(sx(styles.summary)).children(t(h, "schemaEditor.noFieldsYet")) : list(null),
					h.button.key("add").attrs({ type: "button", ...sx(styles.button) }).on("click", SchemaEditorMessage.AddedField({ parent: null, after: null })).children(t(h, "schemaEditor.addAField")),
					h.p.key("sum").attrs({ "aria-live": "polite", ...sx(styles.summary) }).children(
						problems.size === 0 ? t(h, "schemaEditor.valueReadyToUse", { value: (fields.length === 1 ? t(h, "schemaEditor.field") : t(h, "schemaEditor.lengthFields", { length: fields.length })) }) : (problems.size === 1 ? t(h, "schemaEditor.fieldNeedsAFix") : t(h, "schemaEditor.sizeFieldsNeedA", { size: problems.size })),
					),
				],
		)
	},
})
