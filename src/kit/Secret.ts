import { Command, UiSchema } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Redacted, Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Button } from "../Button.ts"
import { field } from "../Controls.ts"
import { sx } from "../Sx.ts"
import { color, font, radius, shadow, space } from "../tokens.stylex.ts"
import { Empty } from "./States.ts"

// K-SECRET: write-only entry for a credential. A saved value is never shown again: the field says
// when it was saved and by whom, and offers Replace and Remove.
//
// - `SecretField`: one credential (an API key, a password, a variable), empty or saved. Its form is
//   uncontrolled: what the person types stays in the DOM until submit, and leaves as
//   `Redacted` values in `RequestedSave`. Nothing typed is ever kept in the Model.
// - `Vault`: a list of saved secrets (names, kind, saved date, what uses them), with Replace inline,
//   Remove after an inline confirm, and Add.
// - `ShownOnce`: a newly made token, shown once in a read-only field with Copy.
//
// Agents never see or type a secret value. They can start a replacement, which opens the field for
// the person, and remove a secret, which is consequential and confirmed by a person.

/** One input in a secret form. Plain-text inputs (a username, a variable name) go with the secret. */
export const SecretInput = Schema.Struct({
	/** the form field's name, and its key in `RequestedSave.values` */
	name: Schema.String,
	label: Schema.String,
	/** false for a plain-text companion such as a username; true by default */
	secret: Schema.optional(Schema.Boolean),
	/** a textarea, for keys and JSON credentials */
	multiline: Schema.optional(Schema.Boolean),
	/** "new-password" by default for secrets; "current-password" or "username" for a sign-in */
	autocomplete: Schema.optional(Schema.String),
	placeholder: Schema.optional(Schema.String),
	hint: Schema.optional(Schema.String),
	/** a regular expression the value must match, checked natively */
	pattern: Schema.optional(Schema.String),
	/** true by default */
	required: Schema.optional(Schema.Boolean),
	/** a prefilled value, for plain-text inputs only */
	value: Schema.optional(Schema.String),
	/** shown but not editable, for plain-text inputs only: the username a sign-in is for */
	readonly: Schema.optional(Schema.Boolean),
})
export type SecretInput = typeof SecretInput.Type

/** What the field knows about the saved value: never the value. */
export const SavedSecret = Schema.Struct({
	/** ISO timestamp */
	at: Schema.String,
	by: Schema.optional(Schema.String),
	/** a hint the server keeps, such as "ends in 4f2a"; shown to people, never to agents */
	hint: Schema.optional(Schema.String),
})
export type SavedSecret = typeof SavedSecret.Type

const SecretValues = Schema.Record(Schema.String, Schema.Redacted(Schema.String))

const DEFAULT_NOTE = "Saved straight to the vault. Nobody can view it after you save it."

/** "Nov 3, 2026", in the given time zone. */
export const savedDate = (iso: string, timeZone?: string, locale?: string) => {
	const options: Intl.DateTimeFormatOptions = { dateStyle: "medium" }
	if (timeZone !== undefined) {
		options.timeZone = timeZone
	}
	return new Intl.DateTimeFormat(locale, options).format(new Date(iso))
}

/** "Saved Nov 3, 2026 by Ana · ends in 4f2a" */
export const savedText = (saved: SavedSecret, timeZone?: string, locale?: string) =>
	[
		`Saved ${savedDate(saved.at, timeZone, locale)}${saved.by === undefined ? "" : ` by ${saved.by}`}`,
		saved.hint,
	]
		.filter((part) => part !== undefined)
		.join(" · ")

/** The secret inputs that were left empty, by label; plain inputs are left to native validation. */
const missing = (inputs: ReadonlyArray<SecretInput>, values: Readonly<Record<string, Redacted.Redacted<string>>>) =>
	inputs.filter((input) => {
		if (input.required === false) {
			return false
		}
		const value = values[input.name]
		return value === undefined || Redacted.value(value).trim() === ""
	})

const requiredText = (empty: ReadonlyArray<SecretInput>) =>
	`${empty.map((input) => input.label).join(" and ")} ${empty.length === 1 ? "is" : "are"} required.`

const redact = (fields: Readonly<Record<string, string>>) =>
	Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, Redacted.make(value)]))

const styles = stylex.create({
	card: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		minWidth: 0,
		padding: space.xl,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
		color: color.fg,
		fontSize: font.base,
	},
	head: { display: "flex", alignItems: "flex-start", gap: space.lg },
	titles: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	title: { margin: 0, fontWeight: 600, color: color.fg, letterSpacing: "-0.01em" },
	description: { margin: 0, color: color.muted, lineHeight: 1.5 },
	meta: { margin: 0, color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	usedBy: { margin: 0, color: color.faint, fontSize: font.sm },
	actions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, flexShrink: 0 },
	// under the title, past the lock badge (28px) and the gap
	indent: { paddingInlineStart: `calc(28px + ${space.lg})` },
	lock: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 28,
		height: 28,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		color: color.muted,
		fontSize: font.sm,
	},
	lockSaved: { color: color.success },
	form: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0 },
	inputRow: { display: "flex", alignItems: "stretch", gap: space.sm, minWidth: 0 },
	input: { flexGrow: 1, minWidth: 0, fontFamily: font.mono, fontSize: font.sm },
	textarea: {
		height: "auto",
		minHeight: 96,
		paddingBlock: space.md,
		resize: "vertical",
		lineHeight: 1.45,
	},
	plain: { flexGrow: 1, minWidth: 0, fontFamily: "inherit", fontSize: font.base },
	reveal: { height: "auto", fontFamily: "inherit" },
	readonly: { backgroundColor: color.hover, color: color.muted },
	note: {
		display: "flex",
		alignItems: "flex-start",
		gap: space.sm,
		margin: 0,
		fontSize: font.sm,
		lineHeight: 1.45,
		color: color.faint,
	},
	confirm: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.lg,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
	},
	confirmText: { margin: 0, lineHeight: 1.5 },
	confirmWarning: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
	status: { margin: 0, color: color.muted, fontSize: font.sm },
	error: {
		margin: 0,
		color: color.danger,
		fontSize: font.sm,
		lineHeight: 1.45,
	},
	closed: { margin: 0, color: color.muted, lineHeight: 1.5 },
	expires: { color: color.warning, fontSize: font.sm, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	// Vault
	vault: { display: "flex", flexDirection: "column", minWidth: 0, color: color.fg, fontSize: font.base },
	vaultHead: {
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		paddingBottom: space.md,
	},
	vaultTitle: { margin: 0, flexGrow: 1, fontSize: font.base, fontWeight: 600, letterSpacing: "-0.01em" },
	list: {
		margin: 0,
		padding: 0,
		listStyle: "none",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
	},
	item: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		paddingBlock: space.lg,
		paddingInline: space.lg,
		borderTopWidth: { default: 1, ":first-child": 0 },
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	itemRow: { display: "flex", alignItems: "center", gap: space.lg, minWidth: 0 },
	itemText: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	itemName: {
		margin: 0,
		display: "flex",
		alignItems: "baseline",
		gap: space.sm,
		flexWrap: "wrap",
		fontWeight: 500,
	},
	mono: { fontFamily: font.mono, fontSize: font.sm },
	kind: {
		paddingInline: space.sm,
		borderRadius: radius.full,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: 500,
		lineHeight: "18px",
	},
	itemMeta: { margin: 0, color: color.muted, fontSize: font.sm, overflowWrap: "anywhere" },
	agentNote: {
		margin: 0,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		color: color.muted,
		fontSize: font.sm,
		lineHeight: 1.45,
	},
	agentName: { color: color.agent, fontWeight: 500 },
	locked: { color: color.faint, fontSize: font.sm, whiteSpace: "nowrap" },
	// ShownOnce
	once: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.xl,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: shadow.md,
		color: color.fg,
		fontSize: font.base,
	},
	onceFoot: { justifyContent: "space-between", flexShrink: 1 },
	onceWarning: { margin: 0, color: color.fg, fontWeight: 500, lineHeight: 1.5 },
	copied: { color: color.success, fontSize: font.sm },
	copyFailed: { color: color.danger, fontSize: font.sm },
})

/** A padlock, drawn so it doesn't depend on a font having the glyph. Decorative. */
const LockIcon = <M>(h: Html.H<M>, size = 14) =>
	h.svg
		.attrs({
			width: String(size),
			height: String(size),
			viewBox: "0 0 16 16",
			fill: "none",
			stroke: "currentColor",
			"stroke-width": "1.5",
			"aria-hidden": "true",
		})
		.children(
			h.rect.attrs({ x: "3", y: "7", width: "10", height: "7", rx: "1.5" }),
			h.path.attrs({ d: "M5.5 7V5a2.5 2.5 0 0 1 5 0v2" }),
		)

const FirstInput = Html.ref("Secret.first", "input")
const FirstArea = Html.ref("Secret.firstArea", "textarea")
const KeepButton = Html.ref("Secret.keep", "button")
const ReplaceButton = Html.ref("Secret.replace", "button")

// ---------------------------------------------------------------------------
// The entry form, shared by SecretField and Vault
// ---------------------------------------------------------------------------

interface EntryOptions<M> {
	/** unique on the page, for element ids */
	readonly id: string
	readonly inputs: ReadonlyArray<SecretInput>
	readonly reveal: boolean
	readonly pending: boolean
	readonly problem: string | null
	readonly saveLabel: string
	readonly note: string
	readonly expires?: string | undefined
	/** changes on every submit, so the inputs are made fresh and nothing typed lingers */
	readonly attempt: number
	readonly onSubmit: (fields: Readonly<Record<string, string>>) => M
	readonly onReveal: M
	readonly onCancel?: { readonly label: string; readonly message: M } | undefined
}

const entryForm = <M>(h: Html.H<M>, options: EntryOptions<M>) => {
	const problemId = `${options.id}-problem`
	const noteId = `${options.id}-note`
	const firstSecret = options.inputs.findIndex((input) => input.secret !== false)
	return h.form
		.key(`entry-${options.attempt}`)
		.attrs({ "aria-busy": options.pending ? "true" : undefined, ...sx(styles.form) })
		.on("submit", ({ fields }) => options.onSubmit(fields))
		.children(
			...options.inputs.map((input, index) => {
				const secret = input.secret !== false
				const inputId = `${options.id}-${input.name}`
				const hintId = `${inputId}-hint`
				const describedBy =
					[input.hint !== undefined && hintId, options.problem !== null && problemId, secret && noteId]
						.filter((part) => part !== false)
						.join(" ") || undefined
				const common = {
					id: inputId,
					name: input.name,
					required: input.required === false ? undefined : "",
					placeholder: input.placeholder,
					spellcheck: "false",
					autocapitalize: "off",
					"aria-describedby": describedBy,
					"aria-invalid": options.problem !== null && secret ? "true" : undefined,
				}
				const control =
					secret && input.multiline === true
						? h.textarea
								.attrs({
									...common,
									autocomplete: input.autocomplete ?? "off",
									rows: "4",
									...sx(field.input, styles.input, styles.textarea),
								})
								.ref(index === firstSecret ? FirstArea : FirstArea.at(`${index}`))
						: secret
							? h.input
									.attrs({
										...common,
										type: options.reveal ? "text" : "password",
										autocomplete: input.autocomplete ?? "new-password",
										pattern: input.pattern,
										...sx(field.input, styles.input),
									})
									.ref(index === firstSecret ? FirstInput : FirstInput.at(`${index}`))
							: h.input.attrs({
									...common,
									type: "text",
									autocomplete: input.autocomplete ?? "off",
									pattern: input.pattern,
									value: input.value,
									readonly: input.readonly === true ? "" : undefined,
									...sx(field.input, styles.plain, input.readonly === true && styles.readonly),
								})
				return h.div
					.key(input.name)
					.attrs(sx(field.label))
					.children(
						h.label.attrs({ for: inputId }).children(input.label),
						h.div
							.attrs(sx(styles.inputRow))
							.children(
								control,
								index === firstSecret &&
									input.multiline !== true &&
									Button(h, { emphasis: "outline", style: styles.reveal })
										.attrs({
											"aria-pressed": options.reveal ? "true" : "false",
											"aria-label": options.reveal ? "Hide what you typed" : "Show what you typed",
										})
										.on("click", options.onReveal)
										.children(options.reveal ? "Hide" : "Show"),
							),
						input.hint !== undefined && h.span.attrs({ id: hintId, ...sx(field.hint) }).children(input.hint),
					)
			}),
			options.problem !== null &&
				h.p.attrs({ id: problemId, role: "alert", ...sx(styles.error) }).children(options.problem),
			h.p
				.attrs({ id: noteId, ...sx(styles.note) })
				.children(LockIcon(h, 12), options.note),
			h.div
				.attrs(sx(styles.actions))
				.children(
					Button(h, { tone: "primary", type: "submit" })
						.disabled(options.pending)
						.children(options.pending ? "Saving…" : options.saveLabel),
					options.onCancel !== undefined &&
						Button(h, { emphasis: "ghost" }).on("click", options.onCancel.message).children(options.onCancel.label),
					options.expires !== undefined &&
						h.span.attrs({ role: "timer", ...sx(styles.expires) }).children(options.expires),
				),
		)
}

const confirmRemove = <M>(
	h: Html.H<M>,
	options: {
		readonly name: string
		readonly warning?: string | undefined
		readonly removeLabel: string
		readonly onKeep: M
		readonly onConfirm: M
	},
) =>
	h.div
		.attrs({ role: "group", "aria-label": `Remove ${options.name}?`, ...sx(styles.confirm) })
		.children(
			h.p.attrs(sx(styles.confirmText)).children(`Remove ${options.name}? This can't be undone.`),
			options.warning !== undefined && h.p.attrs(sx(styles.confirmWarning)).children(options.warning),
			h.div
				.attrs(sx(styles.actions))
				.children(
					Button(h, { size: "sm" }).ref(KeepButton).on("click", options.onKeep).children("Keep it"),
					Button(h, { size: "sm", tone: "danger" }).on("click", options.onConfirm).children(options.removeLabel),
				),
		)

// ---------------------------------------------------------------------------
// SecretField
// ---------------------------------------------------------------------------

export const SecretFieldProps = Schema.Struct({
	/** The field's unique ID for agents, such as "secret-service-key". */
	agentId: Schema.optional(Schema.String),
	/** The secret's display name, such as "Service API key". */
	label: Schema.String,
	/** what it's for, or where it goes: "Used by sessions during setup only." */
	description: Schema.optional(Schema.String),
	/** null while nothing is saved */
	saved: Schema.NullOr(SavedSecret),
	/** what uses it: "Used by 2 preflight scripts" */
	usedBy: Schema.optional(Schema.String),
	/** the inputs; one masked input named "value" by default */
	inputs: Schema.optional(Schema.Array(SecretInput)),
	/** may this person enter a value; true by default */
	canEdit: Schema.optional(Schema.Boolean),
	/** may this person remove the saved value */
	canRemove: Schema.optional(Schema.Boolean),
	/** why it can't be changed, when it can't: "Set by your admin" */
	lockedReason: Schema.optional(Schema.String),
	/** said in the remove confirm: "Sessions that use it fail until it's replaced." */
	removeWarning: Schema.optional(Schema.String),
	saveLabel: Schema.optional(Schema.String),
	removeLabel: Schema.optional(Schema.String),
	/** said under the input; "Saved straight to the vault. Nobody can view it after you save it." by default */
	note: Schema.optional(Schema.String),
	/** the value was sent and hasn't been sealed yet */
	pending: Schema.optional(Schema.Boolean),
	/** the last save or remove failed: "The secret was not saved. Try again." */
	error: Schema.optional(Schema.String),
	/** a countdown, formatted by the app: "Expires in 4:12" */
	expires: Schema.optional(Schema.String),
	/** the entry is over (expired, cancelled, used); this sentence replaces the form */
	closed: Schema.optional(Schema.String),
	/** a Cancel that the app hears (stop a sign-in), in place of the local one */
	cancel: Schema.optional(Schema.Struct({ label: Schema.String })),
	/** for the saved date */
	timeZone: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type SecretFieldProps = typeof SecretFieldProps.Type

export const SecretFieldModel = Schema.Struct({
	mode: Schema.Literals(["view", "replacing", "removing"]),
	reveal: Schema.Boolean,
	problem: Schema.NullOr(Schema.String),
	attempt: Schema.Number,
})
export type SecretFieldModel = typeof SecretFieldModel.Type

export const SecretFieldMessage = UiSchema.TaggedEnum({
	ClickedReplace: {},
	ClickedCancel: {},
	ToggledReveal: {},
	SubmittedSecret: { values: SecretValues },
	ClickedRemove: {},
	ClickedKeep: {},
	ConfirmedRemove: {},
	CompletedFocus: {},
})

export const SecretFieldEvents = UiSchema.TaggedEnum({
	/** the values typed, by input name; the app sends them to its vault and drops them */
	RequestedSave: { values: SecretValues },
	RequestedRemove: {},
	RequestedCancel: {},
})

const DEFAULT_INPUT = (label: string): SecretInput => ({ name: "value", label })

const inputsOf = (props: SecretFieldProps) => props.inputs ?? [DEFAULT_INPUT(props.saved === null ? "Value" : "New value")]
const canEdit = (props: SecretFieldProps) => props.canEdit !== false && props.lockedReason === undefined
const canRemove = (props: SecretFieldProps) =>
	props.canRemove === true && props.lockedReason === undefined && props.saved !== null

/** What a person sees, in one word. Agents get the same. */
export const secretState = (model: SecretFieldModel, props: SecretFieldProps) => {
	if (props.closed !== undefined) {
		return "closed"
	}
	if (props.pending === true) {
		return "saving"
	}
	if (model.mode === "removing" && props.saved !== null) {
		return "confirming-remove"
	}
	if (props.saved === null) {
		return canEdit(props) ? "entering" : "empty"
	}
	return model.mode === "replacing" && canEdit(props) ? "entering" : "saved"
}

/**
 * Agents read whether a secret is saved, when and by whom, never its value or hint. They can open
 * the field for the person to type a replacement, and remove the saved value (consequential).
 */
const SecretFieldAgent = Agent.contract({
	component: "SecretField",
	message: SecretFieldMessage,
	id: (props: SecretFieldProps) => props.agentId ?? `secret:${props.label}`,
	label: (_model: SecretFieldModel, props) => `${props.label} (secret)`,
	snapshot: {
		schema: Schema.Struct({
			label: Schema.String,
			state: Schema.String,
			savedAt: Schema.NullOr(Schema.String),
			savedBy: Schema.NullOr(Schema.String),
			usedBy: Schema.NullOr(Schema.String),
			locked: Schema.NullOr(Schema.String),
			error: Schema.NullOr(Schema.String),
			closed: Schema.NullOr(Schema.String),
		}),
		from: (model, props) => ({
			label: props.label,
			state: secretState(model, props),
			savedAt: props.saved?.at ?? null,
			savedBy: props.saved?.by ?? null,
			usedBy: props.usedBy ?? null,
			locked: props.lockedReason ?? null,
			error: props.error ?? null,
			closed: props.closed ?? null,
		}),
	},
	actions: {
		ClickedReplace: {
			description:
				"Open the field so the person can type a new value. You never see or type the value: tell the person it's ready for them.",
			enabled: (model, props) =>
				props.saved !== null &&
				canEdit(props) &&
				model.mode === "view" &&
				props.pending !== true &&
				props.closed === undefined,
		},
		ConfirmedRemove: {
			description: "Remove the saved value. Name its label and savedAt as the target.",
			consequential: true,
			target: (_model, props) => ({ label: props.label, savedAt: props.saved?.at ?? null }),
			enabled: (_model, props) => canRemove(props) && props.pending !== true,
			settled: (_model, props) => props.saved === null || props.error !== undefined,
		},
	},
})

/** One write-only credential: an entry form while empty or replacing, and its saved date once saved. */
export const SecretField = Html.component({
	name: "SecretField",
	props: SecretFieldProps,
	model: SecretFieldModel,
	message: SecretFieldMessage,
	events: SecretFieldEvents,
}).make({
	init: () => ({ mode: "view", reveal: false, problem: null, attempt: 0 }),
	subscriptions: ($) => [SecretFieldAgent($)],
	update: {
		ClickedReplace: ($) => {
			if ($.props.saved === null || !canEdit($.props) || $.props.closed !== undefined) {
				return $.model
			}
			const first = inputsOf($.props).find((input) => input.secret !== false)
			return $.evolve({ mode: "replacing", problem: null, reveal: false }).run(
				first?.multiline === true
					? HtmlCommand.focus(FirstArea, () => SecretFieldMessage.CompletedFocus())
					: HtmlCommand.focus(FirstInput, () => SecretFieldMessage.CompletedFocus()),
			)
		},
		ClickedCancel: ($) => {
			if ($.props.cancel !== undefined) {
				return $.evolve({ mode: "view", problem: null, reveal: false, attempt: $.model.attempt + 1 }).emit(
					SecretFieldEvents.RequestedCancel(),
				)
			}
			return $.evolve({ mode: "view", problem: null, reveal: false, attempt: $.model.attempt + 1 }).run(
				HtmlCommand.focus(ReplaceButton, () => SecretFieldMessage.CompletedFocus()),
			)
		},
		ToggledReveal: ($) => $.evolve({ reveal: !$.model.reveal }),
		SubmittedSecret: ($, { values }) => {
			if (!canEdit($.props) || $.props.pending === true || $.props.closed !== undefined) {
				return $.model
			}
			const empty = missing(inputsOf($.props), values)
			if (empty.length > 0) {
				return $.evolve({ problem: requiredText(empty) })
			}
			return $.evolve({ mode: "view", problem: null, reveal: false, attempt: $.model.attempt + 1 }).emit(
				SecretFieldEvents.RequestedSave({ values }),
			)
		},
		ClickedRemove: ($) =>
			canRemove($.props)
				? $.evolve({ mode: "removing" }).run(HtmlCommand.focus(KeepButton, () => SecretFieldMessage.CompletedFocus()))
				: $.model,
		ClickedKeep: ($) =>
			$.evolve({ mode: "view" }).run(HtmlCommand.focus(ReplaceButton, () => SecretFieldMessage.CompletedFocus())),
		ConfirmedRemove: ($) =>
			canRemove($.props) && $.props.pending !== true
				? $.evolve({ mode: "view" }).emit(SecretFieldEvents.RequestedRemove())
				: $.model,
		CompletedFocus: ($) => $.model,
	},
	view: (h, model) => {
		const props = h.props
		const id = (props.agentId ?? props.label).replaceAll(/[^A-Za-z0-9_-]+/g, "-").toLowerCase()
		const state = secretState(model, props)
		const saved = props.saved
		const headingId = `${id}-title`
		return h.section.attrs({ "aria-labelledby": headingId, ...sx(styles.card) }).children(
			h.div
				.attrs(sx(styles.head))
				.children(
					h.span
						.attrs({ "aria-hidden": "true", ...sx(styles.lock, saved !== null && styles.lockSaved) })
						.children(LockIcon(h)),
					h.div
						.attrs(sx(styles.titles))
						.children(
							h.p.attrs({ id: headingId, ...sx(styles.title) }).children(props.label),
							props.description !== undefined && h.p.attrs(sx(styles.description)).children(props.description),
							saved !== null &&
								h.p.attrs(sx(styles.meta)).children(savedText(saved, props.timeZone, props.locale)),
							state === "empty" && h.p.attrs(sx(styles.meta)).children("Not set"),
							props.usedBy !== undefined && h.p.attrs(sx(styles.usedBy)).children(props.usedBy),
							props.lockedReason !== undefined && h.p.attrs(sx(styles.locked)).children(props.lockedReason),
						),
				),
			state === "saved" &&
				(canEdit(props) || canRemove(props)) &&
				h.div
					.attrs(sx(styles.actions, styles.indent))
					.children(
						canEdit(props) &&
							Button(h, { size: "sm" })
								.ref(ReplaceButton)
								.attrs({ "aria-label": `Replace ${props.label}` })
								.on("click", SecretFieldMessage.ClickedReplace())
								.children("Replace"),
						canRemove(props) &&
							Button(h, { size: "sm", emphasis: "ghost", tone: "danger" })
								.attrs({ "aria-label": `Remove ${props.label}` })
								.on("click", SecretFieldMessage.ClickedRemove())
								.children(props.removeLabel ?? "Remove"),
					),
			props.error !== undefined && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(props.error),
			props.closed !== undefined && h.p.attrs({ role: "status", ...sx(styles.closed) }).children(props.closed),
			props.closed === undefined &&
				state === "saving" &&
				h.p.attrs({ role: "status", ...sx(styles.status) }).children("Saving securely…"),
			props.closed === undefined &&
				state === "entering" &&
				entryForm(h, {
					id,
					inputs: inputsOf(props),
					reveal: model.reveal,
					pending: false,
					problem: model.problem,
					saveLabel: props.saveLabel ?? "Save securely",
					note: props.note ?? DEFAULT_NOTE,
					expires: props.expires,
					attempt: model.attempt,
					onSubmit: (fields) => SecretFieldMessage.SubmittedSecret({ values: redact(fields) }),
					onReveal: SecretFieldMessage.ToggledReveal(),
					onCancel:
						props.cancel !== undefined
							? { label: props.cancel.label, message: SecretFieldMessage.ClickedCancel() }
							: saved !== null
								? { label: "Cancel", message: SecretFieldMessage.ClickedCancel() }
								: undefined,
				}),
			state === "confirming-remove" &&
				confirmRemove(h, {
					name: props.label,
					warning: props.removeWarning,
					removeLabel: props.removeLabel ?? "Remove",
					onKeep: SecretFieldMessage.ClickedKeep(),
					onConfirm: SecretFieldMessage.ConfirmedRemove(),
				}),
		)
	},
})

// ---------------------------------------------------------------------------
// Vault
// ---------------------------------------------------------------------------

export const VaultItem = Schema.Struct({
	id: Schema.String,
	/** "GITHUB_TOKEN", "Work email login" */
	name: Schema.String,
	/** "API key", "Login", "Card" */
	kind: Schema.optional(Schema.String),
	/** what the name doesn't say: "github.com · ana@example.com", "Visa ending 4242" */
	detail: Schema.optional(Schema.String),
	saved: SavedSecret,
	/** "Used by 2 preflight scripts" */
	usedBy: Schema.optional(Schema.String),
	/** a note an agent left, shown as the agent's */
	agentNote: Schema.optional(Schema.Struct({ by: Schema.String, text: Schema.String })),
	/** the inputs a replacement asks for; one masked "value" by default */
	inputs: Schema.optional(Schema.Array(SecretInput)),
	canReplace: Schema.optional(Schema.Boolean),
	canRemove: Schema.optional(Schema.Boolean),
	/** why it can't be changed: "Shared by Ana" */
	lockedReason: Schema.optional(Schema.String),
	removeWarning: Schema.optional(Schema.String),
	/** a replacement or removal was sent and hasn't come back */
	pending: Schema.optional(Schema.Boolean),
	/** the last change to this item failed */
	error: Schema.optional(Schema.String),
})
export type VaultItem = typeof VaultItem.Type

export const VaultProps = Schema.Struct({
	agentId: Schema.optional(Schema.String),
	/** "Secrets", "Vault", "Environment variables" */
	label: Schema.String,
	items: Schema.Array(VaultItem),
	/** "Add secret"; leave out when this person can't add */
	addLabel: Schema.optional(Schema.String),
	emptyTitle: Schema.optional(Schema.String),
	emptyHint: Schema.optional(Schema.String),
	note: Schema.optional(Schema.String),
	timeZone: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type VaultProps = typeof VaultProps.Type

export const VaultModel = Schema.Struct({
	replacing: Schema.NullOr(Schema.String),
	removing: Schema.NullOr(Schema.String),
	reveal: Schema.Boolean,
	problem: Schema.NullOr(Schema.String),
	attempt: Schema.Number,
})
export type VaultModel = typeof VaultModel.Type

export const VaultMessage = UiSchema.TaggedEnum({
	ClickedAdd: {},
	ClickedReplace: { id: Schema.String },
	ClickedCancel: {},
	ToggledReveal: {},
	SubmittedReplace: { id: Schema.String, values: SecretValues },
	ClickedRemove: { id: Schema.String },
	ClickedKeep: {},
	ConfirmedRemove: { id: Schema.String },
	CompletedFocus: {},
})

export const VaultEvents = UiSchema.TaggedEnum({
	RequestedAdd: {},
	RequestedReplace: { id: Schema.String, values: SecretValues },
	RequestedRemove: { id: Schema.String },
})

const itemOf = (props: VaultProps, id: string) => props.items.find((item) => item.id === id)
const mayReplace = (item: VaultItem | undefined) =>
	item !== undefined && item.canReplace !== false && item.lockedReason === undefined && item.pending !== true
const mayRemove = (item: VaultItem | undefined) =>
	item !== undefined && item.canRemove !== false && item.lockedReason === undefined && item.pending !== true

/** Agents list the names and dates (never values), start a replacement for the person, and remove (consequential). */
const VaultAgent = Agent.contract({
	component: "Vault",
	message: VaultMessage,
	id: (props: VaultProps) => props.agentId ?? `vault:${props.label}`,
	label: (_model: VaultModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			items: Schema.Array(
				Schema.Struct({
					id: Schema.String,
					name: Schema.String,
					kind: Schema.NullOr(Schema.String),
					savedAt: Schema.String,
					usedBy: Schema.NullOr(Schema.String),
					locked: Schema.NullOr(Schema.String),
					error: Schema.NullOr(Schema.String),
				}),
			),
			replacing: Schema.NullOr(Schema.String),
			confirmingRemove: Schema.NullOr(Schema.String),
		}),
		from: (model, props) => ({
			items: props.items.map((item) => ({
				id: item.id,
				name: item.name,
				kind: item.kind ?? null,
				savedAt: item.saved.at,
				usedBy: item.usedBy ?? null,
				locked: item.lockedReason ?? null,
				error: item.error ?? null,
			})),
			replacing: model.replacing,
			confirmingRemove: model.removing,
		}),
	},
	choices: (_model, props) => props.items.map((item) => ({ value: item.id, label: item.name })),
	actions: {
		ClickedReplace: {
			description:
				"Open an item's replace field for the person to type into. You never see or type the value: tell the person it's ready.",
			enabled: (model, props) => model.replacing === null && props.items.some((item) => mayReplace(item)),
			check: (_model, props, message: { readonly id: string }) =>
				mayReplace(itemOf(props, message.id)) ? undefined : `${message.id} can't be replaced here.`,
		},
		ConfirmedRemove: {
			description: "Remove an item by id. Name that item's { id, name, savedAt }, as in the snapshot, as the target.",
			consequential: true,
			targetOf: (_model, props, message: { readonly id: string }) => {
				const item = itemOf(props, message.id)
				return item === undefined ? null : { id: item.id, name: item.name, savedAt: item.saved.at }
			},
			enabled: (_model, props) => props.items.some((item) => mayRemove(item)),
			check: (_model, props, message: { readonly id: string }) =>
				mayRemove(itemOf(props, message.id)) ? undefined : `${message.id} can't be removed here.`,
			settled: (_model, props, message: { readonly id: string }) => {
				const item = itemOf(props, message.id)
				return item === undefined || item.error !== undefined
			},
		},
	},
})

/** Saved secrets by name, with what uses them. Values are write-only: Replace opens an entry, never the old value. */
export const Vault = Html.component({
	name: "Vault",
	props: VaultProps,
	model: VaultModel,
	message: VaultMessage,
	events: VaultEvents,
}).make({
	init: () => ({ replacing: null, removing: null, reveal: false, problem: null, attempt: 0 }),
	subscriptions: ($) => [VaultAgent($)],
	update: {
		ClickedAdd: ($) => ($.props.addLabel === undefined ? $.model : $.emit(VaultEvents.RequestedAdd())),
		ClickedReplace: ($, { id }) => {
			const item = itemOf($.props, id)
			if (!mayReplace(item)) {
				return $.model
			}
			const first = (item?.inputs ?? [DEFAULT_INPUT("")]).find((input) => input.secret !== false)
			return $.evolve({ replacing: id, removing: null, problem: null, reveal: false }).run(
				first?.multiline === true
					? HtmlCommand.focus(FirstArea, () => VaultMessage.CompletedFocus())
					: HtmlCommand.focus(FirstInput, () => VaultMessage.CompletedFocus()),
			)
		},
		ClickedCancel: ($) =>
			$.evolve({ replacing: null, problem: null, reveal: false, attempt: $.model.attempt + 1 }).run(
				HtmlCommand.focus(ReplaceButton.at($.model.replacing ?? ""), () => VaultMessage.CompletedFocus()),
			),
		ToggledReveal: ($) => $.evolve({ reveal: !$.model.reveal }),
		SubmittedReplace: ($, { id, values }) => {
			const item = itemOf($.props, id)
			if (!mayReplace(item) || $.model.replacing !== id) {
				return $.model
			}
			const empty = missing(item?.inputs ?? [DEFAULT_INPUT("a new value")], values)
			if (empty.length > 0) {
				return $.evolve({ problem: requiredText(empty) })
			}
			return $.evolve({ replacing: null, problem: null, reveal: false, attempt: $.model.attempt + 1 }).emit(
				VaultEvents.RequestedReplace({ id, values }),
			)
		},
		ClickedRemove: ($, { id }) =>
			mayRemove(itemOf($.props, id))
				? $.evolve({ removing: id, replacing: null }).run(
						HtmlCommand.focus(KeepButton, () => VaultMessage.CompletedFocus()),
					)
				: $.model,
		ClickedKeep: ($) =>
			$.evolve({ removing: null }).run(
				HtmlCommand.focus(ReplaceButton.at($.model.removing ?? ""), () => VaultMessage.CompletedFocus()),
			),
		ConfirmedRemove: ($, { id }) =>
			mayRemove(itemOf($.props, id))
				? $.evolve({ removing: null }).emit(VaultEvents.RequestedRemove({ id }))
				: $.model,
		CompletedFocus: ($) => $.model,
	},
	view: (h, model) => {
		const props = h.props
		const base = (props.agentId ?? props.label).replaceAll(/[^A-Za-z0-9_-]+/g, "-").toLowerCase()
		const titleId = `${base}-title`
		return h.section.attrs({ "aria-labelledby": titleId, ...sx(styles.vault) }).children(
			h.div
				.attrs(sx(styles.vaultHead))
				.children(
					h.h3.attrs({ id: titleId, ...sx(styles.vaultTitle) }).children(props.label),
					props.addLabel !== undefined &&
						Button(h, { size: "sm", tone: "primary", emphasis: "soft" })
							.on("click", VaultMessage.ClickedAdd())
							.children(props.addLabel),
				),
			props.items.length === 0
				? h.div.attrs(sx(styles.list)).children(
						Empty(h, {
							title: props.emptyTitle ?? "Nothing saved yet",
							hint: props.emptyHint ?? "Saved secrets show here by name. Their values can't be viewed.",
						}),
					)
				: h.ul.attrs(sx(styles.list)).children(
						...props.items.map((item) => {
							const replacing = model.replacing === item.id
							const removing = model.removing === item.id
							const rowId = `${base}-${item.id}`.replaceAll(/[^A-Za-z0-9_-]+/g, "-")
							return h.li
								.key(item.id)
								.attrs({ "aria-labelledby": `${rowId}-name`, "aria-busy": item.pending === true ? "true" : undefined, ...sx(styles.item) })
								.children(
									h.div
										.attrs(sx(styles.itemRow))
										.children(
											h.span
												.attrs({ "aria-hidden": "true", ...sx(styles.lock, styles.lockSaved) })
												.children(LockIcon(h)),
											h.div
												.attrs(sx(styles.itemText))
												.children(
													h.p
														.attrs({ id: `${rowId}-name`, ...sx(styles.itemName) })
														.children(
															h.span.attrs(sx(/^[A-Z0-9_]+$/.test(item.name) && styles.mono)).children(item.name),
															item.kind !== undefined && h.span.attrs(sx(styles.kind)).children(item.kind),
														),
													item.detail !== undefined && h.p.attrs(sx(styles.itemMeta)).children(item.detail),
													h.p
														.attrs(sx(styles.itemMeta))
														.children(
															[savedText(item.saved, props.timeZone, props.locale), item.usedBy]
																.filter((part) => part !== undefined)
																.join(" · "),
														),
												),
											item.pending === true
												? h.span.attrs({ role: "status", ...sx(styles.status) }).children("Saving…")
												: item.lockedReason !== undefined
													? h.span.attrs(sx(styles.locked)).children(item.lockedReason)
													: !replacing &&
														!removing &&
														h.div
															.attrs(sx(styles.actions))
															.children(
																item.canReplace !== false &&
																	Button(h, { size: "sm" })
																		.ref(ReplaceButton.at(item.id))
																		.attrs({ "aria-label": `Replace ${item.name}` })
																		.on("click", VaultMessage.ClickedReplace({ id: item.id }))
																		.children("Replace"),
																item.canRemove !== false &&
																	Button(h, { size: "sm", emphasis: "ghost", tone: "danger" })
																		.attrs({ "aria-label": `Remove ${item.name}` })
																		.on("click", VaultMessage.ClickedRemove({ id: item.id }))
																		.children("Remove"),
															),
										),
									item.agentNote !== undefined &&
										h.p
											.attrs(sx(styles.agentNote))
											.children(h.span.attrs(sx(styles.agentName)).children(`${item.agentNote.by}: `), item.agentNote.text),
									item.error !== undefined && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(item.error),
									replacing &&
										entryForm(h, {
											id: rowId,
											inputs: item.inputs ?? [DEFAULT_INPUT("New value")],
											reveal: model.reveal,
											pending: false,
											problem: model.problem,
											saveLabel: "Save securely",
											note: props.note ?? "The old value is replaced and can't be recovered.",
											attempt: model.attempt,
											onSubmit: (fields) => VaultMessage.SubmittedReplace({ id: item.id, values: redact(fields) }),
											onReveal: VaultMessage.ToggledReveal(),
											onCancel: { label: "Cancel", message: VaultMessage.ClickedCancel() },
										}),
									removing &&
										confirmRemove(h, {
											name: item.name,
											warning: item.removeWarning,
											removeLabel: "Remove",
											onKeep: VaultMessage.ClickedKeep(),
											onConfirm: VaultMessage.ConfirmedRemove({ id: item.id }),
										}),
								)
						}),
					),
		)
	},
})

// ---------------------------------------------------------------------------
// ShownOnce
// ---------------------------------------------------------------------------

export const ShownOnceProps = Schema.Struct({
	agentId: Schema.optional(Schema.String),
	/** "Personal access token", "Connection token" */
	label: Schema.String,
	/** the new token, shown this once */
	value: Schema.Redacted(Schema.String),
	/** what to do with it: "Paste it into your client's settings." */
	description: Schema.optional(Schema.String),
	/** "Done"; leave out when the app closes it some other way */
	doneLabel: Schema.optional(Schema.String),
})
export type ShownOnceProps = typeof ShownOnceProps.Type

export const ShownOnceModel = Schema.Struct({ copied: Schema.NullOr(Schema.Boolean) })

export const ShownOnceMessage = UiSchema.TaggedEnum({
	ClickedCopy: {},
	CompletedCopy: { ok: Schema.Boolean },
	FocusedValue: {},
	ClickedDone: {},
	CompletedSelect: {},
})

export const ShownOnceEvents = UiSchema.TaggedEnum({ RequestedDone: {} })

/** Writes the token to the clipboard. The value travels redacted, so logs show "<redacted>". */
export const CopySecret = Command.make("Secret.copy", { args: { text: Schema.Redacted(Schema.String) } }, ({ text }) =>
	Effect.tryPromise({
		try: () => navigator.clipboard.writeText(Redacted.value(text)),
		catch: () => "clipboard-unavailable" as const,
	}).pipe(
		Effect.as(ShownOnceMessage.CompletedCopy({ ok: true })),
		Effect.orElseSucceed(() => ShownOnceMessage.CompletedCopy({ ok: false })),
	),
)

const OnceValue = Html.ref("Secret.once", "input")

/** Agents learn that a token is on screen for the person, never the token. They can't dismiss it. */
const ShownOnceAgent = Agent.contract({
	component: "ShownOnce",
	message: ShownOnceMessage,
	id: (props: ShownOnceProps) => props.agentId ?? `shown-once:${props.label}`,
	label: (_model: typeof ShownOnceModel.Type, props) => `${props.label} (shown once)`,
	snapshot: {
		schema: Schema.Struct({ label: Schema.String, note: Schema.String, copied: Schema.Boolean }),
		from: (model, props) => ({
			label: props.label,
			note: "A new secret is on screen for the person to copy. You can't read it.",
			copied: model.copied === true,
		}),
	},
	actions: {},
})

/** A token made just now, shown once, with Copy. It isn't shown again after Done. */
export const ShownOnce = Html.component({
	name: "ShownOnce",
	props: ShownOnceProps,
	model: ShownOnceModel,
	message: ShownOnceMessage,
	events: ShownOnceEvents,
}).make({
	init: () => ({ copied: null }),
	subscriptions: ($) => [ShownOnceAgent($)],
	update: {
		ClickedCopy: ($) => $.run(CopySecret.make({ text: $.props.value })),
		CompletedCopy: ($, { ok }) => $.evolve({ copied: ok }),
		FocusedValue: ($) => $.run(HtmlCommand.select(OnceValue, () => ShownOnceMessage.CompletedSelect())),
		CompletedSelect: ($) => $.model,
		ClickedDone: ($) => ($.props.doneLabel === undefined ? $.model : $.emit(ShownOnceEvents.RequestedDone())),
	},
	view: (h, model) => {
		const props = h.props
		const id = `${(props.agentId ?? props.label).replaceAll(/[^A-Za-z0-9_-]+/g, "-").toLowerCase()}-once`
		return h.section.attrs({ "aria-labelledby": `${id}-title`, ...sx(styles.once) }).children(
			h.p.attrs({ id: `${id}-title`, ...sx(styles.title) }).children(props.label),
			h.p
				.attrs({ id: `${id}-warning`, ...sx(styles.onceWarning) })
				.children("Copy it now. You won't be able to see it again."),
			props.description !== undefined && h.p.attrs(sx(styles.description)).children(props.description),
			h.div
				.attrs(sx(styles.inputRow))
				.children(
					h.input
						.ref(OnceValue)
						.attrs({
							id: `${id}-value`,
							type: "text",
							readonly: "",
							autocomplete: "off",
							spellcheck: "false",
							"aria-label": props.label,
							"aria-describedby": `${id}-warning`,
							value: Redacted.value(props.value),
							...sx(field.input, styles.input),
						})
						.on("focus", ShownOnceMessage.FocusedValue()),
					Button(h, { tone: "primary" }).on("click", ShownOnceMessage.ClickedCopy()).children("Copy"),
				),
			h.div
				.attrs(sx(styles.actions, styles.onceFoot))
				.children(
					model.copied === null && h.span.attrs(sx(styles.usedBy)).children("Not copied yet"),
					model.copied === true && h.span.attrs({ role: "status", ...sx(styles.copied) }).children("Copied"),
					model.copied === false &&
						h.span
							.attrs({ role: "status", ...sx(styles.copyFailed) })
							.children("Couldn't copy. Select the text and copy it yourself."),
					props.doneLabel !== undefined &&
						Button(h, {}).on("click", ShownOnceMessage.ClickedDone()).children(props.doneLabel),
				),
		)
	},
})
