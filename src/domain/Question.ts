import { Schema } from "effect"

// A question an agent asks a person and waits on: the choices it offers, and what a typed answer
// must be. The card that asks it is Ask (../Ask.core.ts); a conversation keeps these as data.

export const AskOption = /* @__PURE__ */ Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	/** a second line: what picking it means */
	description: Schema.optional(Schema.String),
})
export type AskOption = typeof AskOption.Type

/** What a typed answer must be. The card checks it before sending and says what's wrong. */
export const AskInput = /* @__PURE__ */ Schema.Struct({
	/** "long" is a multi-line text box; ⌘↵ (Ctrl+↵) sends it */
	kind: Schema.optional(Schema.Literals(["text", "long", "number", "email", "url", "date"])),
	placeholder: Schema.optional(Schema.String),
	/** shown after a number: "USD", "minutes" */
	unit: Schema.optional(Schema.String),
	minLength: Schema.optional(Schema.Number),
	maxLength: Schema.optional(Schema.Number),
	/** for numbers, and for dates as YYYY-MM-DD */
	min: Schema.optional(Schema.Union([Schema.Number, Schema.String])),
	max: Schema.optional(Schema.Union([Schema.Number, Schema.String])),
	/** a regular expression the whole answer must match, with `message` saying what's expected */
	pattern: Schema.optional(Schema.String),
	message: Schema.optional(Schema.String),
})
export type AskInput = typeof AskInput.Type

