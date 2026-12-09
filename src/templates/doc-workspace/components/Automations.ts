import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Automation, automationText, fieldTargets, settable } from "../../../domain/Automation.ts"
import { Property } from "../../../domain/Record.ts"
import { Button } from "../../../Button.ts"
import { Input, Select } from "../../../FormControls.ts"
import { Switch } from "../../../Switch.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { EditCollection } from "../writes.ts"
import { nameOf, people } from "../domain/Doc.ts"

// A database's automations, on its page of its own: each in plain words with a switch, and a line
// to make one ("When Status is set to Done, set Start to today and notify Ana: “{title} shipped”").
// Saved on the database for everyone.

const targetsOf = (field: Property | undefined) => fieldTargets(field, "The person who changed it")

const AutomationsMessage = UiSchema.TaggedEnum({
	Toggled: { id: Schema.String, on: Schema.Boolean },
	Removed: { id: Schema.String },
	ClickedNew: {},
	PickedWhen: { value: Schema.String },
	PickedTo: { value: Schema.String },
	PickedField: { value: Schema.String },
	PickedValue: { value: Schema.String },
	PickedNotify: { value: Schema.String },
	EditedMessage: { text: Schema.String },
	ClickedSave: {},
	ClickedCancel: {},
})

/** `field` "" sets nothing; `notify` "" tells no one */
const Draft = Schema.Struct({ when: Schema.String, to: Schema.String, field: Schema.String, value: Schema.String, notify: Schema.String, message: Schema.String })
type Draft = typeof Draft.Type

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.sm, marginTop: space.xl },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none", borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	row: { display: "flex", alignItems: "center", gap: space.md, paddingBlock: space.sm, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	text: { flexGrow: 1, minWidth: 0, fontSize: font.sm },
	off: { color: color.muted },
	empty: { margin: 0, color: color.muted, fontSize: font.sm },
	builder: {
		display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, padding: space.md, fontSize: font.sm,
		borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel,
	},
	select: { width: "auto", maxWidth: 220 },
	message: { width: "auto", flexGrow: 1, minWidth: 200 },
	actions: { display: "flex", gap: space.sm, marginInlineStart: "auto" },
})

const save = (p: { readonly collection: string }, automations: ReadonlyArray<Automation>) => EditCollection.make({ collection: p.collection, automations })

export const Automations = Html.component({
	name: "DocAutomations",
	props: Schema.Struct({ collection: Schema.String, automations: Schema.Array(Automation), fields: Schema.Array(Property), noun: Schema.String }),
	model: Schema.Struct({ draft: Schema.NullOr(Draft), made: Schema.Number }),
	message: AutomationsMessage,
}).make({
	init: () => ({ draft: null, made: 0 }),
	update: {
		Toggled: ($, { id, on }) => $.run(save($.props, $.props.automations.map((a) => (a.id === id ? { ...a, on } : a)))),
		Removed: ($, { id }) => $.run(save($.props, $.props.automations.filter((a) => a.id !== id))),
		ClickedNew: ($) => {
			const choice = $.props.fields.find((f) => f.kind === "select")
			const field = $.props.fields.find(settable)
			return $.evolve({ draft: { when: choice?.key ?? "added", to: choice?.options?.[0]?.value ?? "", field: field?.key ?? "", value: targetsOf(field)[0]?.value ?? "", notify: "", message: "" } })
		},
		PickedWhen: ($, { value }) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, when: value, to: $.props.fields.find((f) => f.key === value)?.options?.[0]?.value ?? "" } })),
		PickedTo: ($, { value }) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, to: value } })),
		PickedField: ($, { value }) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, field: value, value: targetsOf($.props.fields.find((f) => f.key === value))[0]?.value ?? "" } })),
		PickedValue: ($, { value }) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, value } })),
		PickedNotify: ($, { value }) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, notify: value } })),
		EditedMessage: ($, { text }) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, message: text } })),
		ClickedCancel: ($) => $.evolve({ draft: null }),
		ClickedSave: ($) => {
			const draft = $.model.draft
			if (draft === null) return $.model
			const target = targetsOf($.props.fields.find((f) => f.key === draft.field)).find((t) => t.value === draft.value)
			// it has to do something
			if ((draft.field !== "" && target === undefined) || (draft.field === "" && draft.notify === "")) return $.model
			const made: Automation = {
				id: `auto-${$.props.automations.length + $.model.made + 1}-${draft.field || "notify"}`,
				on: true,
				when: draft.when === "added" ? { kind: "added" } : { kind: "set", key: draft.when, to: draft.to },
				then: target === undefined ? [] : [{ key: draft.field, to: target.to }],
				...(draft.notify === "" ? {} : { notify: { person: draft.notify, message: draft.message.trim() } }),
			}
			return $.evolve({ draft: null, made: (n) => n + 1 }).run(save($.props, [...$.props.automations, made]))
		},
	},
	view: (h, model) => {
		const p = h.props
		const draft = model.draft
		const choices = p.fields.filter((f) => f.kind === "select")
		const whenField = draft === null ? undefined : p.fields.find((f) => f.key === draft.when)
		const select = (label: string, value: string, options: ReadonlyArray<{ readonly value: string; readonly label: string }>, picked: (value: string) => typeof AutomationsMessage.Type) =>
			Select(h, { size: "sm", style: styles.select })
				.attrs({ "aria-label": label })
				.value(value)
				.on("change", ({ value }) => picked(value))
				.children(options.map((o) => h.option.key(o.value).attrs({ value: o.value }).children(o.label)))
		return h.section.attrs({ "aria-label": "Automations", ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h2.attrs(sx(styles.title)).children("Automations"),
				draft === null && Button(h, { size: "sm", emphasis: "ghost" }).on("click", AutomationsMessage.ClickedNew()).children("New automation"),
			),
			p.automations.length === 0 && draft === null
				? h.p.attrs(sx(styles.empty)).children(`None yet. An automation fills in fields when a ${p.noun} is added or changed.`)
				: h.ul.attrs(sx(styles.list)).children(p.automations.map((a) => {
						const words = automationText(a, p.fields, p.noun, nameOf)
						return h.li.key(a.id).attrs({ "data-testid": `automation-${a.id}`, ...sx(styles.row) }).children(
							h.span.attrs(sx(styles.text, !a.on && styles.off)).children(words),
							Switch(h, { key: `on-${a.id}`, checked: a.on, size: "sm", ariaLabel: words, onToggle: (on) => AutomationsMessage.Toggled({ id: a.id, on }) }),
							Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Delete: ${words}` }).on("click", AutomationsMessage.Removed({ id: a.id })).children("Delete"),
						)
					})),
			draft !== null && h.div.attrs({ role: "group", "aria-label": "New automation", ...sx(styles.builder) }).children(
				"When",
				select("When", draft.when, [{ value: "added", label: `a ${p.noun} is added` }, ...choices.map((f) => ({ value: f.key, label: f.label }))], (value) => AutomationsMessage.PickedWhen({ value })),
				whenField !== undefined && "is set to",
				whenField !== undefined && select("Is set to", draft.to, whenField.options ?? [], (value) => AutomationsMessage.PickedTo({ value })),
				", set",
				select("Field to set", draft.field, [...p.fields.filter(settable).map((f) => ({ value: f.key, label: f.label })), { value: "", label: "nothing" }], (value) => AutomationsMessage.PickedField({ value })),
				draft.field !== "" && "to",
				draft.field !== "" && select("Set it to", draft.value, targetsOf(p.fields.find((f) => f.key === draft.field)), (value) => AutomationsMessage.PickedValue({ value })),
				", notify",
				select("Notify", draft.notify, [{ value: "", label: "no one" }, ...people.map((person) => ({ value: person.id, label: person.name }))], (value) => AutomationsMessage.PickedNotify({ value })),
				draft.notify !== "" && Input(h, { size: "sm", style: styles.message })
					.attrs({ "aria-label": "What it says", placeholder: "{title} is ready for review" })
					.value(draft.message)
					.on("input", ({ value }) => AutomationsMessage.EditedMessage({ text: value })),
				h.span.attrs(sx(styles.actions)).children(
					Button(h, { size: "sm", emphasis: "ghost" }).on("click", AutomationsMessage.ClickedCancel()).children("Cancel"),
					Button(h, { size: "sm" }).on("click", AutomationsMessage.ClickedSave()).children("Save"),
				),
			),
		)
	},
})
