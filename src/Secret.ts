import { Command, Component, UiSchema } from "effect/ui"
import { browserClipboardLayer } from "./BrowserClipboard.ts"
import { writeClipboard } from "./Clipboard.ts"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Redacted, Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Actor } from "./domain/Actor.ts"
import { Outcome, pendingOf, refusalOf } from "./domain/Outcome.ts"
import { allows, Can } from "./domain/Permission.ts"
import { Button, ButtonLabel } from "./Button.ts"
import { field } from "./FormControls.ts"
import { sx, liveRegion } from "./Sx.ts"
import { color, corner, elevation, font, leading, space, stroke, tracking, weight, family } from "./tokens.stylex.ts"
import { EmptyState } from "./EmptyState.ts"
import { labels, localeOf, localeSource, timeZoneOf } from "./Locale.ts"
import { secretLabels } from "./locale/en/secret.ts"

const { t } = labels(secretLabels)

// Secrets: write-only entry for a credential. A saved value is never shown again: the field says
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
export const SecretInput = /* @__PURE__ */ Schema.Struct({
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
export const SavedSecret = /* @__PURE__ */ Schema.Struct({
	/** ISO timestamp */
	at: Schema.String,
	/** who saved it */
	actor: Schema.optional(Actor),
	/** a hint the server keeps, such as "ends in 4f2a"; shown to people, never to agents */
	hint: Schema.optional(Schema.String),
})
export type SavedSecret = typeof SavedSecret.Type

export const SecretValues = /* @__PURE__ */ Schema.Record(Schema.String, Schema.Redacted(Schema.String))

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
		`Saved ${savedDate(saved.at, timeZone, locale)}${saved.actor === undefined ? "" : ` by ${saved.actor.name}`}`,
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

const requiredText = (from: object, empty: ReadonlyArray<SecretInput>) =>
	t(from, empty.length === 1 ? "secret.isRequired" : "secret.areRequired", {
		names: new Intl.ListFormat(localeOf(from, undefined), { type: "conjunction" }).format(empty.map((input) => input.label)),
	})

const redact = (fields: Readonly<Record<string, string>>) =>
	Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, Redacted.make(value)]))

const styles = stylex.create({
	card: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		minWidth: 0,
		padding: space.xl,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		color: color.fg,
		fontSize: font.base,
	},
	head: { display: "flex", alignItems: "flex-start", gap: space.lg },
	titles: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	title: { margin: 0, fontWeight: weight.semibold, color: color.fg, letterSpacing: tracking.title },
	description: { margin: 0, color: color.muted, lineHeight: leading.body },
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
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.muted,
		fontSize: font.sm,
	},
	lockSaved: { color: color.success },
	form: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0 },
	inputRow: { display: "flex", alignItems: "stretch", gap: space.sm, minWidth: 0 },
	input: { flexGrow: 1, minWidth: 0, fontFamily: family.mono, fontVariantLigatures: "none", fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" } },
	textarea: {
		height: "auto",
		minHeight: 96,
		paddingBlock: space.md,
		resize: "vertical",
		lineHeight: leading.body,
	},
	plain: { flexGrow: 1, minWidth: 0, fontFamily: "inherit", fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" } },
	reveal: { height: "auto", fontFamily: "inherit" },
	readonly: { backgroundColor: color.hover, color: color.muted },
	note: {
		display: "flex",
		alignItems: "flex-start",
		gap: space.sm,
		margin: 0,
		fontSize: font.sm,
		lineHeight: leading.body,
		color: color.faint,
	},
	confirm: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.lg,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	confirmText: { margin: 0, lineHeight: leading.body },
	confirmWarning: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	status: { margin: 0, color: color.muted, fontSize: font.sm },
	error: {
		margin: 0,
		color: color.danger,
		fontSize: font.sm,
		lineHeight: leading.body,
	},
	closed: { margin: 0, color: color.muted, lineHeight: leading.body },
	expires: { color: color.warning, fontSize: font.sm, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	// Vault
	vault: { display: "flex", flexDirection: "column", minWidth: 0, color: color.fg, fontSize: font.base },
	vaultHead: {
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		paddingBottom: space.md,
	},
	vaultTitle: { margin: 0, flexGrow: 1, fontSize: font.base, fontWeight: weight.semibold, letterSpacing: tracking.title },
	list: {
		margin: 0,
		padding: 0,
		listStyle: "none",
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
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
	itemRow: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.lg, rowGap: space.sm, minWidth: 0 },
	// room for the name and when it was saved before the actions wrap under them
	itemText: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, flexBasis: 0, minWidth: 180 },
	itemName: {
		margin: 0,
		display: "flex",
		alignItems: "baseline",
		gap: space.sm,
		flexWrap: "wrap",
		fontWeight: weight.medium,
	},
	mono: { fontFamily: family.mono, fontVariantLigatures: "none", fontSize: font.sm },
	facts: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	expired: { color: color.danger },
	kind: {
		paddingInline: space.sm,
		borderRadius: corner.pill,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: weight.medium,
		lineHeight: leading.prose,
	},
	itemMeta: { margin: 0, color: color.muted, fontSize: font.sm, overflowWrap: "anywhere" },
	agentNote: {
		margin: 0,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.muted,
		fontSize: font.sm,
		lineHeight: leading.body,
	},
	agentName: { color: color.agent, fontWeight: weight.medium },
	locked: { color: color.faint, fontSize: font.sm, whiteSpace: "nowrap" },
	// ShownOnce
	once: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.xl,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: elevation.raised,
		color: color.fg,
		fontSize: font.base,
	},
	onceFoot: { justifyContent: "space-between", flexShrink: 1 },
	onceWarning: { margin: 0, color: color.fg, fontWeight: weight.medium, lineHeight: leading.body },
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

const FirstInput = /* @__PURE__ */ Html.ref("Secret.first", "input")
const FirstArea = /* @__PURE__ */ Html.ref("Secret.firstArea", "textarea")
const KeepButton = /* @__PURE__ */ Html.ref("Secret.keep", "button")
const ReplaceButton = /* @__PURE__ */ Html.ref("Secret.replace", "button")

// ---------------------------------------------------------------------------
// The entry form, shared by SecretField and Vault
// ---------------------------------------------------------------------------

interface EntryFormArgs<M> {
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

const entryForm = <M>(h: Html.H<M>, options: EntryFormArgs<M>) => {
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
				} satisfies Html.Attributes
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
									...sx(field.input, styles.plain, input.readonly && styles.readonly),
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
											"aria-label": options.reveal ? t(h, "secret.hideWhatYouTyped") : t(h, "secret.showWhatYouTyped"),
										})
										.on("click", options.onReveal)
										.children(options.reveal ? t(h, "secret.hide") : t(h, "secret.show")),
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
						.children(ButtonLabel(h, options.pending, options.saveLabel, t(h, "secret.saving"))),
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
		/** the question, when it isn't "Remove <name>?" */
		readonly question?: string | undefined
	},
) =>
	h.div
		.attrs({ role: "group", "aria-label": options.question ?? t(h, "secret.removeName", { name: options.name }), ...sx(styles.confirm) })
		// Escape keeps it, as the Keep button does
		.on("keydown", ({ key }) => (key === "Escape" ? options.onKeep : undefined), { preventDefault: true })
		.children(
			h.p.attrs(sx(styles.confirmText)).children(options.question ?? t(h, "secret.removeNameThisCan", { name: options.name })),
			options.warning !== undefined && h.p.attrs(sx(styles.confirmWarning)).children(options.warning),
			h.div
				.attrs(sx(styles.actions))
				.children(
					Button(h, { size: "sm" }).ref(KeepButton).on("click", options.onKeep).children(t(h, "secret.keepIt")),
					Button(h, { size: "sm", tone: "danger" }).on("click", options.onConfirm).children(options.removeLabel),
				),
		)

// ---------------------------------------------------------------------------
// SecretField
// ---------------------------------------------------------------------------

export const SecretFieldProps = /* @__PURE__ */ Schema.Struct({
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
	/**
	 * what this person may do: "edit" enters or replaces the value, "remove" removes the saved one.
	 * Left out, they may edit and not remove.
	 */
	can: Schema.optional(Can(["edit", "remove"])),
	/** why it can't be changed, when it can't: "Set by your admin" */
	lockedReason: Schema.optional(Schema.String),
	/** said in the remove confirm: "Sessions that use it fail until it's replaced." */
	removeWarning: Schema.optional(Schema.String),
	/** the save button's words; `Save securely` by default */
	saveLabel: Schema.optional(Schema.String),
	/** the remove button's words; `Remove` by default */
	removeLabel: Schema.optional(Schema.String),
	/** said under the input; "Saved straight to the vault. Nobody can view it after you save it." by default */
	note: Schema.optional(Schema.String),
	/**
	 * the app's answer to the last request: "save" for `RequestedSave`, "remove" for
	 * `RequestedRemove`. Pending shows "Saving securely…"; a refusal shows its reason ("The secret
	 * was not saved. Try again.").
	 */
	outcome: Schema.optional(Outcome),
	/** a countdown, formatted by the app: "Expires in 4:12" */
	expires: Schema.optional(Schema.String),
	/** the entry is over (expired, cancelled, used); this sentence replaces the form */
	closed: Schema.optional(Schema.String),
	/** a Cancel that the app hears (stop a sign-in), in place of the local one */
	cancel: Schema.optional(Schema.Struct({ label: Schema.String })),
	/** the time zone (IANA) the saved date is shown in */
	timeZone: Schema.optional(Schema.String),
	/** the locale the saved date is formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
})
export type SecretFieldProps = typeof SecretFieldProps.Type

export const SecretFieldModel = /* @__PURE__ */ Schema.Struct({
	mode: Schema.Literals(["view", "replacing", "removing"]),
	reveal: Schema.Boolean,
	problem: Schema.NullOr(Schema.String),
	attempt: Schema.Number,
})
export type SecretFieldModel = typeof SecretFieldModel.Type

export const SecretFieldMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedReplace: {},
	ClickedCancel: {},
	ToggledReveal: {},
	SubmittedSecret: { values: SecretValues },
	ClickedRemove: {},
	ClickedKeep: {},
	ConfirmedRemove: {},
	CompletedFocus: {},
})

export const SecretFieldEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the values typed, by input name; the app sends them to its vault and drops them */
	RequestedSave: { values: SecretValues },
	/** remove the saved value, after the person confirmed */
	RequestedRemove: {},
	/** the app's Cancel (the `cancel` prop) was pressed */
	RequestedCancel: {},
})

const DEFAULT_INPUT = (label: string): SecretInput => ({ name: "value", label })

const inputsOf = (props: SecretFieldProps) => props.inputs ?? [DEFAULT_INPUT(props.saved === null ? "Value" : "New value")]
const canEdit = (props: SecretFieldProps) =>
	(props.can === undefined || allows(props.can, "edit")) && props.lockedReason === undefined
const canRemove = (props: SecretFieldProps) =>
	allows(props.can, "remove") && props.lockedReason === undefined && props.saved !== null
const fieldPending = (props: SecretFieldProps) => pendingOf(props.outcome) !== null

/** What a person sees, in one word. Agents get the same. */
export const secretState = (model: SecretFieldModel, props: SecretFieldProps) => {
	if (props.closed !== undefined) {
		return "closed"
	}
	if (fieldPending(props)) {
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
			refusal: Schema.NullOr(Schema.String),
			closed: Schema.NullOr(Schema.String),
		}),
		from: (model, props) => ({
			label: props.label,
			state: secretState(model, props),
			savedAt: props.saved?.at ?? null,
			savedBy: props.saved?.actor?.name ?? null,
			usedBy: props.usedBy ?? null,
			locked: props.lockedReason ?? null,
			refusal: refusalOf(props.outcome),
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
				!fieldPending(props) &&
				props.closed === undefined,
		},
		ConfirmedRemove: {
			description: "Remove the saved value. Name its label and savedAt as the target.",
			consequential: true,
			target: (_model, props) => ({ label: props.label, savedAt: props.saved?.at ?? null }),
			enabled: (_model, props) => canRemove(props) && !fieldPending(props),
			settled: (_model, props) => props.saved === null || refusalOf(props.outcome) !== null,
		},
	},
})

/** One write-only credential: an entry form while empty or replacing, and its saved date once saved. */
export const SecretField = /* @__PURE__ */ Html.component({
	name: "SecretField",
	props: SecretFieldProps,
	model: SecretFieldModel,
	message: SecretFieldMessage,
	events: SecretFieldEvents,
	reads: { locale: localeSource },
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
			if (!canEdit($.props) || fieldPending($.props) || $.props.closed !== undefined) {
				return $.model
			}
			const empty = missing(inputsOf($.props), values)
			if (empty.length > 0) {
				return $.evolve({ problem: requiredText($, empty) })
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
			canRemove($.props) && !fieldPending($.props)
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
								h.p.attrs(sx(styles.meta)).children(savedText(saved, timeZoneOf(h, props.timeZone), localeOf(h, props.locale))),
							state === "empty" && h.p.attrs(sx(styles.meta)).children(t(h, "secret.notSet")),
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
								.attrs({ "aria-label": t(h, "secret.replaceLabel", { label: props.label }) })
								.on("click", SecretFieldMessage.ClickedReplace())
								.children(t(h, "secret.replace")),
						canRemove(props) &&
							Button(h, { size: "sm", emphasis: "ghost", tone: "danger" })
								.attrs({ "aria-label": t(h, "secret.removeLabel", { label: props.label }) })
								.on("click", SecretFieldMessage.ClickedRemove())
								.children(props.removeLabel ?? t(h, "secret.remove")),
					),
			refusalOf(props.outcome) !== null &&
				h.p.attrs({ role: "alert", ...sx(styles.error) }).children(refusalOf(props.outcome)),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.closed) }).children(props.closed !== undefined ? props.closed : null),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.status) }).children((props.closed === undefined &&
				state === "saving") ? t(h, "secret.savingSecurely") : null),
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
								? { label: t(h, "secret.cancel"), message: SecretFieldMessage.ClickedCancel() }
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

export const VaultItem = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** "GITHUB_TOKEN", "Work email login" */
	name: Schema.String,
	/** "API key", "Login", "Card" */
	kind: Schema.optional(Schema.String),
	/** what the name doesn't say: "code.example · ana@example.com", "Card ending 4242" */
	detail: Schema.optional(Schema.String),
	saved: SavedSecret,
	/** "Used by 2 preflight scripts" */
	usedBy: Schema.optional(Schema.String),
	/** where it applies: ["Production", "Preview"] */
	scopes: Schema.optional(Schema.Array(Schema.String)),
	/** when it stops working: "Expires Dec 14"; `expired` marks it as already stopped */
	expires: Schema.optional(Schema.String),
	expired: Schema.optional(Schema.Boolean),
	/** a note an agent left, shown as the agent's */
	agentNote: Schema.optional(Schema.Struct({ actor: Actor, body: Schema.String })),
	/** the inputs a replacement asks for; one masked "value" by default */
	inputs: Schema.optional(Schema.Array(SecretInput)),
	/** what this person may do to it: "replace", "remove", "rotate" (the app makes a new value). Left out, replace and remove. */
	can: Schema.optional(Can(["replace", "remove", "rotate"])),
	/** said before a rotation: "Clients using the old key stop working in 24 hours." */
	rotateWarning: Schema.optional(Schema.String),
	/** why it can't be changed: "Shared by Ana" */
	lockedReason: Schema.optional(Schema.String),
	removeWarning: Schema.optional(Schema.String),
	/**
	 * the app's answer to this item's last request (`RequestedReplace` or `RequestedRemove`; its
	 * request id is the item's id). Pending shows "Saving…"; a refusal shows its reason.
	 */
	outcome: Schema.optional(Outcome),
})
export type VaultItem = typeof VaultItem.Type

export const VaultProps = /* @__PURE__ */ Schema.Struct({
	/** the id agents know this vault by; `vault:<label>` by default */
	agentId: Schema.optional(Schema.String),
	/** "Secrets", "Vault", "Environment variables" */
	label: Schema.String,
	/** the saved secrets, by name, with who saved them and when; never their values */
	items: Schema.Array(VaultItem),
	/** "Add secret"; leave out when this person can't add */
	addLabel: Schema.optional(Schema.String),
	/** what an empty vault says; `Nothing saved yet` by default */
	emptyTitle: Schema.optional(Schema.String),
	/** a hint under the empty title */
	emptyHint: Schema.optional(Schema.String),
	/** said under the input when replacing a value */
	note: Schema.optional(Schema.String),
	/** the time zone (IANA) saved dates are shown in */
	timeZone: Schema.optional(Schema.String),
	/** the locale saved dates are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
})
export type VaultProps = typeof VaultProps.Type

export const VaultModel = /* @__PURE__ */ Schema.Struct({
	replacing: Schema.NullOr(Schema.String),
	removing: Schema.NullOr(Schema.String),
	rotating: Schema.NullOr(Schema.String),
	reveal: Schema.Boolean,
	problem: Schema.NullOr(Schema.String),
	attempt: Schema.Number,
})
export type VaultModel = typeof VaultModel.Type

export const VaultMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedAdd: {},
	ClickedReplace: { id: Schema.String },
	ClickedCancel: {},
	ToggledReveal: {},
	SubmittedReplace: { id: Schema.String, values: SecretValues },
	ClickedRemove: { id: Schema.String },
	ClickedKeep: {},
	ConfirmedRemove: { id: Schema.String },
	ClickedRotate: { id: Schema.String },
	ConfirmedRotate: { id: Schema.String },
	CompletedFocus: {},
})

export const VaultEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the add button was pressed: open the app's form for a new secret */
	RequestedAdd: {},
	/** a secret's new value, typed by input name; the app sends it to its vault and drops it */
	RequestedReplace: { id: Schema.String, values: SecretValues },
	/** remove a secret, after the person confirmed */
	RequestedRemove: { id: Schema.String },
	/** make a new value for a secret, after the person confirmed; show it with `ShownOnce` */
	RequestedRotate: { id: Schema.String },
})

const itemOf = (props: VaultProps, id: string) => props.items.find((item) => item.id === id)
const itemAllows = (item: VaultItem, action: "replace" | "remove" | "rotate") =>
	item.can === undefined ? action !== "rotate" : allows(item.can, action)
const itemPending = (item: VaultItem) => pendingOf(item.outcome) !== null
const mayReplace = (item: VaultItem | undefined) =>
	item !== undefined && itemAllows(item, "replace") && item.lockedReason === undefined && !itemPending(item)
const mayRemove = (item: VaultItem | undefined) =>
	item !== undefined && itemAllows(item, "remove") && item.lockedReason === undefined && !itemPending(item)
const mayRotate = (item: VaultItem | undefined) =>
	item !== undefined && itemAllows(item, "rotate") && item.lockedReason === undefined && !itemPending(item)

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
					refusal: Schema.NullOr(Schema.String),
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
				refusal: refusalOf(item.outcome),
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
				return item === undefined || refusalOf(item.outcome) !== null
			},
		},
	},
})

/** Saved secrets by name, with what uses them. Values are write-only: Replace opens an entry, never the old value. */
const RotateButton = /* @__PURE__ */ Html.ref("Vault.rotate", "button")
const RemoveItemButton = /* @__PURE__ */ Html.ref("Vault.remove", "button")

export const Vault = /* @__PURE__ */ Html.component({
	name: "Vault",
	props: VaultProps,
	model: VaultModel,
	message: VaultMessage,
	events: VaultEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ replacing: null, removing: null, rotating: null, reveal: false, problem: null, attempt: 0 }),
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
				return $.evolve({ problem: requiredText($, empty) })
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
		ClickedKeep: ($) => {
			// focus goes back to the button that asked
			const ref = $.model.rotating !== null ? RotateButton.at($.model.rotating) : RemoveItemButton.at($.model.removing ?? "")
			return $.evolve({ removing: null, rotating: null }).run(HtmlCommand.focus(ref, () => VaultMessage.CompletedFocus()))
		},
		ClickedRotate: ($, { id }) =>
			mayRotate(itemOf($.props, id))
				? $.evolve({ rotating: id, removing: null, replacing: null }).run(HtmlCommand.focus(KeepButton, () => VaultMessage.CompletedFocus()))
				: $.model,
		ConfirmedRotate: ($, { id }) =>
			mayRotate(itemOf($.props, id)) ? $.evolve({ rotating: null }).emit(VaultEvents.RequestedRotate({ id })) : $.evolve({ rotating: null }),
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
						EmptyState(h, {
							title: props.emptyTitle ?? t(h, "secret.nothingSavedYet"),
							hint: props.emptyHint ?? t(h, "secret.savedSecretsShowHere"),
						}),
					)
				: h.ul.attrs(sx(styles.list)).children(
						...props.items.map((item) => {
							const replacing = model.replacing === item.id
							const removing = model.removing === item.id
							const rotating = model.rotating === item.id
							const rowId = `${base}-${item.id}`.replaceAll(/[^A-Za-z0-9_-]+/g, "-")
							return h.li
								.key(item.id)
								.attrs({ "aria-labelledby": `${rowId}-name`, "aria-busy": itemPending(item) ? "true" : undefined, ...sx(styles.item) })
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
													((item.scopes ?? []).length > 0 || item.expires !== undefined) &&
														h.p.attrs(sx(styles.itemMeta, styles.facts)).children(
															...(item.scopes ?? []).map((scope) => h.span.key(scope).attrs(sx(styles.kind)).children(scope)),
															item.expires !== undefined && h.span.attrs(sx(item.expired === true ? styles.expired : null)).children(item.expires),
														),
													h.p
														.attrs(sx(styles.itemMeta))
														.children(
															[savedText(item.saved, timeZoneOf(h, props.timeZone), localeOf(h, props.locale)), item.usedBy]
																.filter((part) => part !== undefined)
																.join(" · "),
														),
												),
											h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.status) }).children(itemPending(item) ? t(h, "secret.saving") : null),
											!(itemPending(item)) && (item.lockedReason !== undefined
													? h.span.attrs(sx(styles.locked)).children(item.lockedReason)
													: !replacing &&
														!removing &&
														!rotating &&
														h.div
															.attrs(sx(styles.actions))
															.children(
																itemAllows(item, "replace") &&
																	Button(h, { size: "sm" })
																		.ref(ReplaceButton.at(item.id))
																		.attrs({ "aria-label": t(h, "secret.replaceName", { name: item.name }) })
																		.on("click", VaultMessage.ClickedReplace({ id: item.id }))
																		.children(t(h, "secret.replace")),
																itemAllows(item, "rotate") &&
																	Button(h, { size: "sm" })
																		.ref(RotateButton.at(item.id))
																		.attrs({ "aria-label": t(h, "secret.rotateName", { name: item.name }) })
																		.on("click", VaultMessage.ClickedRotate({ id: item.id }))
																		.children(t(h, "secret.rotate")),
																itemAllows(item, "remove") &&
																	Button(h, { size: "sm", emphasis: "ghost", tone: "danger" })
																		.ref(RemoveItemButton.at(item.id))
																		.attrs({ "aria-label": t(h, "secret.removeName2", { name: item.name }) })
																		.on("click", VaultMessage.ClickedRemove({ id: item.id }))
																		.children(t(h, "secret.remove")),
															)),
										),
									item.agentNote !== undefined &&
										h.p
											.attrs(sx(styles.agentNote))
											.children(h.span.attrs(sx(styles.agentName)).children(`${item.agentNote.actor.name}: `), item.agentNote.body),
									refusalOf(item.outcome) !== null &&
										h.p.attrs({ role: "alert", ...sx(styles.error) }).children(refusalOf(item.outcome)),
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
											onCancel: { label: t(h, "secret.cancel"), message: VaultMessage.ClickedCancel() },
										}),
									rotating &&
										confirmRemove(h, {
											name: item.name,
											question: `Rotate ${item.name}? A new value is made and shown once.`,
											warning: item.rotateWarning ?? "Anything still using the old value stops working.",
											removeLabel: "Rotate",
											onKeep: VaultMessage.ClickedKeep(),
											onConfirm: VaultMessage.ConfirmedRotate({ id: item.id }),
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

export const ShownOnceProps = /* @__PURE__ */ Schema.Struct({
	/** the id agents know this by; `shown-once:<label>` by default */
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

export const ShownOnceModel = /* @__PURE__ */ Schema.Struct({ copied: Schema.NullOr(Schema.Boolean) })

export const ShownOnceMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedCopy: {},
	CompletedCopy: { ok: Schema.Boolean },
	FocusedValue: {},
	ClickedDone: {},
	CompletedSelect: {},
})

export const ShownOnceEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person pressed Done: close it, and the value is gone */
	RequestedDone: {},
})

/** Writes the token to the clipboard. The value travels redacted, so logs show "<redacted>". */
export const CopySecret = /* @__PURE__ */ Command.make("Secret.copy", { args: { text: Schema.Redacted(Schema.String) } }, ({ text }) =>
	writeClipboard(Redacted.value(text)).pipe(
		Effect.as(ShownOnceMessage.CompletedCopy({ ok: true })),
		Effect.orElseSucceed(() => ShownOnceMessage.CompletedCopy({ ok: false })),
	),
)

const OnceValue = /* @__PURE__ */ Html.ref("Secret.once", "input")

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
export const ShownOnce = /* @__PURE__ */ Html.component({
	name: "ShownOnce",
	props: ShownOnceProps,
	model: ShownOnceModel,
	message: ShownOnceMessage,
	events: ShownOnceEvents,
	reads: { locale: localeSource },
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
				.children(t(h, "secret.copyItNowYou")),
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
					Button(h, { tone: "primary" }).on("click", ShownOnceMessage.ClickedCopy()).children(t(h, "secret.copy")),
				),
			h.div
				.attrs(sx(styles.actions, styles.onceFoot))
				.children(
					model.copied === null && h.span.attrs(sx(styles.usedBy)).children(t(h, "secret.notCopiedYet")),
					h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.copied) }).children(model.copied === true ? t(h, "secret.copied") : null),
					h.span
							.attrs({ role: "status", ...sx(liveRegion.quiet, styles.copyFailed) })
							.children(model.copied === false ? t(h, "secret.couldnTCopySelect") : null),
					props.doneLabel !== undefined &&
						Button(h, {}).on("click", ShownOnceMessage.ClickedDone()).children(props.doneLabel),
				),
		)
	},
}).pipe(Component.provide(browserClipboardLayer))
