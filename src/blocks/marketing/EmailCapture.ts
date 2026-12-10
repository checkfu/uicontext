import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../Button.ts"
import { Outcome } from "../../domain/Outcome.ts"
import { Input } from "../../FormControls.ts"
import { sx, visuallyHidden } from "../../Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke } from "../../tokens.stylex.ts"
import { emailProblem, isPending, outcomeOf } from "../saas/form.ts"
import { PathIcon, alertIcon, checkIcon } from "../saas/Icons.ts"
import { localeSource } from "../../Locale.ts"

// One email and a button: a hero's sign-up, a newsletter, a waitlist. The field checks the address
// once a send was tried, and the app answers the `RequestedSubscribe` it emits with an Outcome: while
// it's pending the button says so and a second press does nothing; accepted, the form gives way to
// a line that says what happens next; refused, the reason shows under the field and the address
// stays to fix. On a phone the button goes under the field, at full width.

export const EmailCaptureProps = /* @__PURE__ */ Schema.Struct({
	/** names the field for a screen reader: "Work email" */
	label: Schema.String,
	/** the button's words: "Start free", "Subscribe" */
	button: Schema.String,
	placeholder: Schema.optional(Schema.String),
	/** a line under the form: "Free for 14 days. No card needed." */
	note: Schema.optional(Schema.String),
	/** what shows once the app accepted the address; `{email}` stands for it */
	done: Schema.String,
	/** centers the form and its lines, for a centered section */
	center: Schema.optional(Schema.Boolean),
	/** the app's answer to the last `RequestedSubscribe` */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** the field's id, for more than one form on a page */
	id: Schema.optional(Schema.String),
})
export type EmailCaptureProps = typeof EmailCaptureProps.Type

export const EmailCaptureMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedEmail: { email: Schema.String },
	SubmittedForm: {},
	ClickedChangeEmail: {},
})

export const EmailCaptureEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** subscribe or sign up this address; answer with an Outcome for `request` */
	RequestedSubscribe: { request: Schema.String, email: Schema.String },
})

const styles = stylex.create({
	root: { containerType: "inline-size", inlineSize: "100%", maxInlineSize: "30rem" },
	center: { marginInline: "auto", textAlign: "center" },
	form: { display: "grid", gap: space.sm },
	row: {
		display: "grid",
		gap: space.md,
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 360px)": "minmax(0, 1fr) auto" },
	},
	// the field and button share the marketing buttons' height
	input: { blockSize: `calc(${density.control} + 12px)`, fontSize: { default: 16, "@media (pointer: fine)": font.prose }, paddingInline: space.lg, borderRadius: `calc(${corner.control} + 4px)` },
	button: { blockSize: `calc(${density.control} + 12px)`, paddingInline: 20, fontSize: font.prose },
	error: { margin: 0, display: "flex", alignItems: "center", gap: space.xs, fontSize: font.sm, color: color.danger, textAlign: "start" },
	errorCenter: { justifyContent: "center" },
	note: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: leading.body },
	done: {
		display: "flex",
		alignItems: "flex-start",
		gap: space.md,
		margin: 0,
		paddingBlock: space.lg,
		paddingInline: space.xl,
		borderRadius: corner.card,
		backgroundColor: `color-mix(in srgb, ${color.success} 10%, ${color.panel})`,
		color: color.fg,
		fontSize: font.base,
		lineHeight: leading.body,
		textAlign: "start",
		overflowWrap: "anywhere",
		opacity: { default: 1, "@starting-style": 0 },
		transitionProperty: "opacity",
		transitionDuration: motion.enter,
		transitionTimingFunction: motion.easeOut,
	},
	doneIcon: { color: color.success, marginBlockStart: space.xxs },
	change: {
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: "inherit",
		textDecoration: "underline",
		textUnderlineOffset: 3,
		cursor: "pointer",
		borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
})

const Field = /* @__PURE__ */ Html.ref("EmailCapture.email", "input")
const silent = () => Component.noop

export const EmailCapture = /* @__PURE__ */ Html.component({
	name: "EmailCapture",
	props: EmailCaptureProps,
	model: Schema.Struct({ email: Schema.String, tried: Schema.Boolean, attempt: Schema.Number }),
	message: EmailCaptureMessage,
	events: EmailCaptureEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, tried: false }),
}).make({
	init: () => ({ email: "", tried: false, attempt: 0 }),
	update: {
		UpdatedEmail: ($, { email }) => $.evolve({ email }),
		SubmittedForm: ($) => {
			if (isPending(outcomeOf($.props.outcome, `subscribe:${$.model.attempt}`))) return $.model
			if (emailProblem($.model.email) !== undefined) return $.evolve({ tried: true }).run(HtmlCommand.focus(Field, silent))
			const attempt = $.model.attempt + 1
			return $.evolve({ tried: true, attempt }).emit(EmailCaptureEvents.RequestedSubscribe({ request: `subscribe:${attempt}`, email: $.model.email.trim() }))
		},
		ClickedChangeEmail: ($) => $.evolve({ tried: false, attempt: (n) => n + 1 }).run(HtmlCommand.focus(Field, silent)),
	},
	view: (h, model) => {
		const props = h.props
		const id = props.id ?? "email-capture"
		const center = props.center === true
		const outcome = outcomeOf(props.outcome, `subscribe:${model.attempt}`)
		if (outcome?._tag === "Accepted") {
			const [before, after = ""] = props.done.split("{email}")
			return h.div.attrs(sx(styles.root, center && styles.center)).children(
				h.p.attrs({ role: "status", ...sx(styles.done) }).children(
					h.span.attrs(sx(styles.doneIcon)).children(PathIcon(h, checkIcon, 18)),
					h.span.children(
						before,
						props.done.includes("{email}") && h.strong.children(model.email.trim()),
						after,
						" ",
						h.button.attrs({ type: "button", ...sx(styles.change) }).on("click", EmailCaptureMessage.ClickedChangeEmail()).children("Use another email"),
					),
				),
			)
		}
		const problem = model.tried ? emailProblem(model.email) : undefined
		const error = problem ?? (outcome?._tag === "Refused" ? outcome.reason : undefined)
		const pending = outcome?._tag === "Pending"
		return h.div.attrs(sx(styles.root, center && styles.center)).children(
			h.form.attrs({ novalidate: "", ...sx(styles.form) }).on("submit", EmailCaptureMessage.SubmittedForm()).children(
				h.div.attrs(sx(styles.row)).children(
					h.label.attrs({ for: id, ...sx(visuallyHidden) }).children(props.label),
					Input(h, { invalid: error !== undefined, style: styles.input })
						.ref(Field)
						.attrs({
							id,
							type: "email",
							name: "email",
							autocomplete: "email",
							spellcheck: "false",
							autocapitalize: "off",
							placeholder: props.placeholder ?? "name@company.com",
							"aria-invalid": error === undefined ? undefined : "true",
							"aria-describedby": `${id}-error${props.note === undefined ? "" : ` ${id}-note`}`,
						})
						.value(model.email)
						.on("input", ({ value }) => EmailCaptureMessage.UpdatedEmail({ email: value })),
					Button(h, { tone: "primary", size: "lg", type: "submit", style: styles.button })
						.attr("aria-disabled", pending ? "true" : undefined)
						.children(pending ? "Sending…" : props.button),
				),
				h.p.attrs({ id: `${id}-error`, role: "status", ...sx(error === undefined ? visuallyHidden : styles.error, center && styles.errorCenter) }).children(
					error !== undefined && [PathIcon(h, alertIcon, 14), error],
				),
				props.note !== undefined && h.p.attrs({ id: `${id}-note`, ...sx(styles.note) }).children(props.note),
			),
		)
	},
})
