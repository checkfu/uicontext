import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AgentOption, AgentPicture } from "./domain/AgentOption.ts"
import { Notice } from "./domain/Notice.ts"
import { Outcome, pendingOf, refusalOf } from "./domain/Outcome.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

export { AgentOption, AgentPicture } from "./domain/AgentOption.ts"

// Agent settings on either host: one agent's name, description and instructions (drafts the person
// saves), the model, tools, knowledge, and any choice the product offers (who can use it, when it
// runs). The app owns every value. Discrete controls ask at once; the text fields ask on Save. The
// browser draws it as a form (./AgentEditor.ts), a phone as grouped rows (./native/AgentEditor.ts).

/** A choice the product offers as radios: who can use it, what it does when it can't answer, a mode. */
export const AgentChoice = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	hint: Schema.optional(Schema.String),
	value: Schema.String,
	options: Schema.Array(AgentOption),
})
export type AgentChoice = typeof AgentChoice.Type

export const AgentTool = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	description: Schema.optional(Schema.String),
	on: Schema.Boolean,
	/** why it can't be changed: "Your admin turned web access off" */
	disabled: Schema.optional(Schema.String),
})
export type AgentTool = typeof AgentTool.Type

export const AgentSource = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** "Page · 12 subpages", "Drive folder" */
	detail: Schema.optional(Schema.String),
	href: Schema.optional(Schema.String),
})
export type AgentSource = typeof AgentSource.Type

export const AgentVersion = /* @__PURE__ */ Schema.Struct({
	/** draft: never published. changed: published, with unpublished changes. locked: the live version, read-only until Edit */
	state: Schema.Literals(["draft", "published", "changed", "locked"]),
	/** "v3" */
	label: Schema.optional(Schema.String),
	/** "Running work keeps the version it started with." */
	note: Schema.optional(Schema.String),
})
export type AgentVersion = typeof AgentVersion.Type

export const AgentEditorAction = /* @__PURE__ */ Schema.Literals(["edit", "publish", "delete"])
export type AgentEditorAction = typeof AgentEditorAction.Type

/** The requests AgentEditor makes: the request ids its `outcome` names. */
export const AgentEditorPending = /* @__PURE__ */ Schema.Literals([
	"save",
	"publish",
	"edit",
	"delete",
	"model",
	"tool",
	"choice",
	"knowledge",
])

export const AgentEditorProps = /* @__PURE__ */ Schema.Struct({
	/** identifies the agent in the events the editor sends */
	id: Schema.String,
	/** the agent's name, as the first field */
	name: Schema.String,
	/** leave out to hide the field */
	description: Schema.optional(Schema.String),
	/** an image or an emoji; a colored initial when left out */
	picture: Schema.optional(AgentPicture),
	/** what the agent is told to do: the text, its label and hint, and tokens to insert */
	instructions: Schema.Struct({
		value: Schema.String,
		/** "Instructions", "Directive" */
		label: Schema.optional(Schema.String),
		hint: Schema.optional(Schema.String),
		placeholder: Schema.optional(Schema.String),
		maxLength: Schema.optional(Schema.Number),
		/** what "Insert" offers at the caret: { insert: "{Company}", label: "Company" } */
		tokens: Schema.optional(Schema.Array(Schema.Struct({ insert: Schema.String, label: Schema.String }))),
	}),
	/** the model it runs on, picked from `options`; leave out to hide the field */
	model: Schema.optional(
		Schema.Struct({
			value: Schema.String,
			label: Schema.optional(Schema.String),
			hint: Schema.optional(Schema.String),
			options: Schema.Array(AgentOption),
		}),
	),
	/** more settings, each one of a few options: "Reply in" with Thread or Channel */
	choices: Schema.optional(Schema.Array(AgentChoice)),
	/** the tools it may use, each switched on or off */
	tools: Schema.optional(
		Schema.Struct({
			label: Schema.optional(Schema.String),
			hint: Schema.optional(Schema.String),
			items: Schema.Array(AgentTool),
		}),
	),
	/** the pages, files and sources it reads from */
	knowledge: Schema.optional(
		Schema.Struct({
			label: Schema.optional(Schema.String),
			hint: Schema.optional(Schema.String),
			items: Schema.Array(AgentSource),
			/** "Add page", "Add source"; leave out to hide adding */
			addLabel: Schema.optional(Schema.String),
		}),
	),
	/** draft, published, changed or locked, with a label and a note */
	version: Schema.optional(AgentVersion),
	/** what this person may do; anything absent is hidden or read-only */
	can: Schema.Array(AgentEditorAction),
	/** why the form is read-only: "You need Can edit to change this agent", with a link to ask */
	readOnly: Schema.optional(Notice),
	/** the app's answer to the request in flight; its request is the action's id */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** what deleting removes, and whether the person types the name to confirm */
	deletion: Schema.optional(
		Schema.Struct({
			consequences: Schema.String,
			confirmName: Schema.optional(Schema.Boolean),
			label: Schema.optional(Schema.String),
		}),
	),
	/** this editor's id for agents; defaults to agent-editor:<id> */
	agentId: Schema.optional(Schema.String),
})
export type AgentEditorProps = typeof AgentEditorProps.Type

export const Texts = /* @__PURE__ */ Schema.Struct({
	name: Schema.NullOr(Schema.String),
	description: Schema.NullOr(Schema.String),
	instructions: Schema.NullOr(Schema.String),
})
export type Texts = typeof Texts.Type
export type TextField = keyof Texts
const textFields: ReadonlyArray<TextField> = ["name", "description", "instructions"]
const noTexts: Texts = { name: null, description: null, instructions: null }

export const AgentEditorModel = /* @__PURE__ */ Schema.Struct({
	/** what the person typed, per field; null is untouched */
	drafts: Texts,
	/** each field's value when the person started editing it, to tell when it changed elsewhere */
	base: Texts,
	/** the drafts went out with Save */
	sent: Schema.Boolean,
	/** the instructions' caret, for inserting tokens */
	caret: Schema.Number,
	confirming: Schema.Boolean,
	typedName: Schema.String,
})
export type AgentEditorModel = typeof AgentEditorModel.Type

export const AgentEditorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedName: { text: Schema.String },
	UpdatedDescription: { text: Schema.String },
	UpdatedInstructions: { text: Schema.String, caret: Schema.optional(Schema.NullOr(Schema.Number)) },
	MovedCaret: { caret: Schema.NullOr(Schema.Number) },
	PickedToken: { insert: Schema.String },
	SubmittedSave: {},
	ClickedDiscard: {},
	PickedModel: { value: Schema.String },
	ToggledTool: { tool: Schema.String, on: Schema.Boolean },
	PickedOption: { choice: Schema.String, value: Schema.String },
	ClickedAddKnowledge: {},
	ClickedRemoveKnowledge: { source: Schema.String },
	ClickedPublish: {},
	ClickedEdit: {},
	ClickedDelete: {},
	UpdatedConfirmName: { text: Schema.String },
	ClickedCancelDelete: {},
	ConfirmedDelete: {},
	CompletedFocus: {},
})

export const AgentEditorEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** Save: the text fields as the person left them; a field left out didn't change */
	RequestedSave: {
		id: Schema.String,
		name: Schema.optional(Schema.String),
		description: Schema.optional(Schema.String),
		instructions: Schema.optional(Schema.String),
	},
	/** the person picked another model */
	RequestedModel: { id: Schema.String, model: Schema.String },
	/** the person switched a tool on or off */
	RequestedTool: { id: Schema.String, tool: Schema.String, on: Schema.Boolean },
	/** the person picked an option for one of `choices` */
	RequestedChoice: { id: Schema.String, choice: Schema.String, value: Schema.String },
	/** open the app's own picker for a page, file or source */
	RequestedAddKnowledge: { id: Schema.String },
	/** the person removed a source from knowledge */
	RequestedRemoveKnowledge: { id: Schema.String, source: Schema.String },
	/** the person published the draft */
	RequestedPublish: { id: Schema.String },
	/** the live version is locked: open a draft of it */
	RequestedEdit: { id: Schema.String },
	/** the person confirmed deleting the agent */
	RequestedDelete: { id: Schema.String },
})


export const idle = (p: AgentEditorProps) => pendingOf(p.outcome) === null
export const locked = (p: AgentEditorProps) => p.version?.state === "locked"
/** the person may change the settings now */
export const editable = (p: AgentEditorProps) => p.can.includes("edit") && p.readOnly === undefined && !locked(p)

export const propText = (p: AgentEditorProps, f: TextField): string | undefined =>
	f === "name" ? p.name : f === "description" ? p.description : p.instructions.value

/** A draft counts while it differs from the value, until it's sent; once sent, only while the save is in flight or refused. */
export const live = (m: AgentEditorModel, p: AgentEditorProps, f: TextField) => {
	const draft = m.drafts[f]
	return (
		draft !== null &&
		draft !== propText(p, f) &&
		(!m.sent || pendingOf(p.outcome) === "save" || refusalOf(p.outcome) !== null)
	)
}
export const shown = (m: AgentEditorModel, p: AgentEditorProps, f: TextField) =>
	live(m, p, f) ? (m.drafts[f] ?? "") : (propText(p, f) ?? "")
export const dirtyFields = (m: AgentEditorModel, p: AgentEditorProps) => textFields.filter((f) => live(m, p, f))
/** a field the person is editing changed elsewhere since they started */
export const changedElsewhere = (m: AgentEditorModel, p: AgentEditorProps) =>
	!m.sent && dirtyFields(m, p).some((f) => m.base[f] !== null && m.base[f] !== propText(p, f))

export const canSave = (m: AgentEditorModel, p: AgentEditorProps) =>
	editable(p) && idle(p) && dirtyFields(m, p).length > 0 && shown(m, p, "name").trim() !== ""
export const canPublish = (m: AgentEditorModel, p: AgentEditorProps) =>
	p.can.includes("publish") &&
	p.readOnly === undefined &&
	idle(p) &&
	dirtyFields(m, p).length === 0 &&
	(p.version?.state === "draft" || p.version?.state === "changed")
export const canOpenDraft = (p: AgentEditorProps) =>
	locked(p) && p.can.includes("edit") && p.readOnly === undefined && idle(p)
export const canDelete = (p: AgentEditorProps) => p.can.includes("delete") && p.readOnly === undefined && idle(p)
export const nameTyped = (m: AgentEditorModel, p: AgentEditorProps) =>
	p.deletion?.confirmName !== true || m.typedName.trim() === p.name.trim()

export const modelOption = (p: AgentEditorProps, value: string) => p.model?.options.find((o) => o.value === value)
export const toolOf = (p: AgentEditorProps, id: string) => p.tools?.items.find((t) => t.id === id)
export const optionOf = (p: AgentEditorProps, choice: string, value: string) =>
	p.choices?.find((c) => c.id === choice)?.options.find((o) => o.value === value)

export const edit = (m: AgentEditorModel, p: AgentEditorProps, f: TextField, text: string): Partial<AgentEditorModel> => ({
	drafts: { ...(m.sent ? noTexts : m.drafts), [f]: text },
	base: { ...(m.sent ? noTexts : m.base), [f]: m.base[f] !== null && !m.sent ? m.base[f] : (propText(p, f) ?? "") },
	sent: false,
})


const AgentEditorDefinition = /* @__PURE__ */ Component.define({
	name: "AgentEditor",
	props: AgentEditorProps,
	model: AgentEditorModel,
	message: AgentEditorMessage,
	events: AgentEditorEvents,
	// the browser's styles come from the cascade; native reads the theme its provider shares
	reads: { locale: localeSource, theme: themeSource },
	restore: (model) => ({ ...model, confirming: false, typedName: "" }),
})

/** Where a token goes: at the caret, with a space on a side that touches a word. */
export const insertToken = (text: string, caret: number, insert: string) => {
	const at = caret < 0 || caret > text.length ? text.length : caret
	// a field typed right after a word or before one gets a space, so "{Plan}" never glues to text
	const before = at > 0 && !/\s/u.test(text[at - 1]!) && !/^\s/u.test(insert) ? " " : ""
	const after = at < text.length && !/\s/u.test(text[at]!) && !/\s$/u.test(insert) ? " " : ""
	const piece = `${before}${insert}${after}`
	return { text: text.slice(0, at) + piece + text.slice(at), caret: at + piece.length }
}

/** Agent settings with no view: `Html.component(AgentEditorLogic)` and `Native.component(AgentEditorLogic)` draw them. */
export const AgentEditorLogic = /* @__PURE__ */ AgentEditorDefinition.logic({
	init: () => ({ drafts: noTexts, base: noTexts, sent: false, caret: -1, confirming: false, typedName: "" }),
	update: ($, message) =>
		AgentEditorMessage.match(message, {
			UpdatedName: ({ text }) => (editable($.props) ? $.evolve(edit($.model, $.props, "name", text)) : $.model),
			UpdatedDescription: ({ text }) => (editable($.props) ? $.evolve(edit($.model, $.props, "description", text)) : $.model),
			UpdatedInstructions: ({ text, caret }) =>
				editable($.props) ? $.evolve({ ...edit($.model, $.props, "instructions", text), caret: caret ?? text.length }) : $.model,
			MovedCaret: ({ caret }) => (caret === null ? $.model : $.evolve({ caret })),
			PickedToken: ({ insert }) => {
				if (!editable($.props) || insert === "") return $.model
				const next = insertToken(shown($.model, $.props, "instructions"), $.model.caret, insert)
				return $.evolve({ ...edit($.model, $.props, "instructions", next.text), caret: next.caret })
			},
			SubmittedSave: () => {
				if (!canSave($.model, $.props)) return $.model
				const dirty = dirtyFields($.model, $.props)
				const text = (f: TextField) => (dirty.includes(f) ? shown($.model, $.props, f) : undefined)
				return $.evolve({ sent: true }).emit(
					AgentEditorEvents.RequestedSave({
						id: $.props.id,
						name: text("name")?.trim(),
						description: text("description"),
						instructions: text("instructions"),
					}),
				)
			},
			ClickedDiscard: () => $.evolve({ drafts: noTexts, base: noTexts, sent: false }),
			PickedModel: ({ value }) => {
				const option = modelOption($.props, value)
				return editable($.props) && idle($.props) && option !== undefined && option.disabled === undefined
					? $.emit(AgentEditorEvents.RequestedModel({ id: $.props.id, model: value }))
					: $.model
			},
			ToggledTool: ({ tool, on }) => {
				const found = toolOf($.props, tool)
				return editable($.props) && idle($.props) && found !== undefined && found.disabled === undefined
					? $.emit(AgentEditorEvents.RequestedTool({ id: $.props.id, tool, on }))
					: $.model
			},
			PickedOption: ({ choice, value }) => {
				const option = optionOf($.props, choice, value)
				return editable($.props) && idle($.props) && option !== undefined && option.disabled === undefined
					? $.emit(AgentEditorEvents.RequestedChoice({ id: $.props.id, choice, value }))
					: $.model
			},
			ClickedAddKnowledge: () =>
				editable($.props) && idle($.props) ? $.emit(AgentEditorEvents.RequestedAddKnowledge({ id: $.props.id })) : $.model,
			ClickedRemoveKnowledge: ({ source }) =>
				editable($.props) && idle($.props) ? $.emit(AgentEditorEvents.RequestedRemoveKnowledge({ id: $.props.id, source })) : $.model,
			ClickedPublish: () => (canPublish($.model, $.props) ? $.emit(AgentEditorEvents.RequestedPublish({ id: $.props.id })) : $.model),
			ClickedEdit: () => (canOpenDraft($.props) ? $.emit(AgentEditorEvents.RequestedEdit({ id: $.props.id })) : $.model),
			ClickedDelete: () => (canDelete($.props) ? $.evolve({ confirming: true, typedName: "" }) : $.model),
			UpdatedConfirmName: ({ text }) => $.evolve({ typedName: text }),
			ClickedCancelDelete: () => $.evolve({ confirming: false, typedName: "" }),
			ConfirmedDelete: () =>
				$.model.confirming && canDelete($.props) && nameTyped($.model, $.props)
					? $.evolve({ confirming: false, typedName: "" }).emit(AgentEditorEvents.RequestedDelete({ id: $.props.id }))
					: $.model,
			CompletedFocus: () => $.model,
		}),
})
