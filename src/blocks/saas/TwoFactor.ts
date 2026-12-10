import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand, HtmlFiles } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Button } from "../../Button.ts"
import { Checkbox } from "../../Checkbox.ts"
import { CopyButton } from "../../CopyButton.ts"
import { Outcome } from "../../domain/Outcome.ts"
import { FormField, Input } from "../../FormControls.ts"
import { sx, liveRegion } from "../../Sx.ts"
import { color, corner, font, leading, space, stroke, tracking, weight, family } from "../../tokens.stylex.ts"
import { AuthFrame, AuthHeader, authStyles, Brand, FormAlert, TextButton, TextLink } from "./AuthFrame.ts"
import { CodeField, codeDigits, CodeInputRef } from "./CodeField.ts"
import { errorOf, FocusById, isPending, outcomeOf } from "./form.ts"
import { PathIcon, checkIcon, downloadIcon, keyIcon, shieldIcon } from "./Icons.ts"
import { localeSource } from "../../Locale.ts"

// Two-step verification with an authenticator app, both ends:
//
// - `TwoFactorSetup`: scan a QR code (or type the setup key), confirm with a code from the app, then
//   keep the recovery codes: copy them, download them as a text file, and say they're saved before
//   finishing. The app makes the secret, the QR picture and the codes; the screen never invents them.
// - `TwoFactorChallenge`: the code after a password. It checks itself once six digits are in, and
//   falls back to a recovery code for someone without their phone.

const styles = stylex.create({
	steps: { display: "flex", alignItems: "center", gap: space.sm, margin: 0, padding: 0, listStyle: "none", fontSize: font.sm, color: color.muted },
	step: { display: "inline-flex", alignItems: "center", gap: space.sm, whiteSpace: "nowrap" },
	stepNumber: {
		display: "grid",
		placeItems: "center",
		width: 22,
		height: 22,
		borderRadius: corner.pill,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		fontSize: font.xs,
		fontWeight: weight.semibold,
		fontVariantNumeric: "tabular-nums",
	},
	stepCurrent: { color: color.fg, fontWeight: weight.medium },
	stepNumberCurrent: { backgroundColor: color.fg, borderColor: color.fg, color: color.panel },
	stepNumberDone: { backgroundColor: color.raised, color: color.success },
	stepRule: { flexGrow: 1, minWidth: 16, height: 1, backgroundColor: color.line },
	scan: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 440px)": "auto minmax(0, 1fr)" },
		gap: space.xl,
		alignItems: "center",
		justifyItems: { default: "center", "@container (min-width: 440px)": "start" },
	},
	qr: {
		display: "block",
		width: 152,
		height: 152,
		padding: space.md,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		// a code reads best dark on light, in both themes
		// content color: a QR code scans dark on light in any theme
		backgroundColor: "#ffffff",
	},
	scanText: { display: "grid", gap: space.md, fontSize: font.sm, lineHeight: leading.body, color: color.muted, minWidth: 0 },
	ol: { margin: 0, paddingInlineStart: 18, display: "grid", gap: space.xs },
	keyBox: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.md,
		paddingBlock: space.sm,
		paddingInlineStart: space.lg,
		paddingInlineEnd: space.xs,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.raised,
	},
	key: { fontFamily: family.mono, fontSize: font.sm, color: color.fg, letterSpacing: tracking.caps, overflowWrap: "anywhere", minWidth: 0 },
	codes: {
		display: "grid",
		gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
		gap: space.sm,
		margin: 0,
		padding: space.lg,
		listStyle: "none",
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.raised,
		fontFamily: family.mono,
		fontSize: font.base,
		fontVariantNumeric: "tabular-nums",
		textAlign: "center",
		color: color.fg,
		counterReset: "code",
	},
	codeActions: { display: "flex", gap: space.sm, flexWrap: "wrap" },
	field: { display: "grid", gap: space.sm },
	label: { fontWeight: weight.medium, fontSize: font.sm, color: color.fg, textAlign: "center" },
	error: { margin: 0, color: color.danger, fontSize: font.sm, textAlign: "center" },
	saved: { display: "grid", gap: space.sm },
	options: { display: "flex", justifyContent: "center" },
})

/** The setup's two steps, as a short ordered list. */
const Steps = <M>(h: Html.H<M>, current: 1 | 2) =>
	h.ol.attrs({ "aria-label": "Setup steps", ...sx(styles.steps) }).children(
		([[1, "Connect app"], [2, "Save codes"]] as const).flatMap(([n, label], i) => [
			i > 0 && h.li.key(`rule-${n}`).attrs({ "aria-hidden": "true", ...sx(styles.stepRule) }),
			h.li.key(String(n)).attrs({ "aria-current": n === current ? "step" : undefined, ...sx(styles.step, n === current && styles.stepCurrent) }).children(
				h.span.attrs(sx(styles.stepNumber, n === current && styles.stepNumberCurrent, n < current && styles.stepNumberDone)).children(n < current ? PathIcon(h, checkIcon, 12) : String(n)),
				label,
			),
		]),
	)

/** "JBSW Y3DP EHPK 3PXP": a setup key in groups of four, easier to type. */
export const groupKey = (key: string) => key.replaceAll(/\s/gu, "").replaceAll(/(.{4})(?=.)/gu, "$1 ")

// ---------------------------------------------------------------------------
// TwoFactorSetup
// ---------------------------------------------------------------------------

export const TwoFactorSetupProps = /* @__PURE__ */ Schema.Struct({
	brand: Brand,
	/** the QR code's picture, as an image URL the server made */
	qrCode: Schema.String,
	/** the setup key in the QR code, to type into an app by hand */
	secret: Schema.String,
	/** the codes the app made once the first code checked out; their arrival moves to step 2 */
	recoveryCodes: Schema.optional(Schema.Array(Schema.String)),
	/** the app's answer: request `verify` or `finish` */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	links: Schema.Struct({ cancel: Schema.String }),
})
export type TwoFactorSetupProps = typeof TwoFactorSetupProps.Type

export const TwoFactorSetupModel = /* @__PURE__ */ Schema.Struct({ code: Schema.String, tried: Schema.Boolean, saved: Schema.Boolean, savedTried: Schema.Boolean })
export type TwoFactorSetupModel = typeof TwoFactorSetupModel.Type

export const TwoFactorSetupMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ChangedCode: { code: Schema.String },
	FilledCode: { code: Schema.String },
	SubmittedCode: {},
	ClickedDownload: {},
	ToggledSaved: { checked: Schema.Boolean },
	ClickedFinish: {},
})

export const TwoFactorSetupEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** check the first code from the app; accepted, the app passes `recoveryCodes` */
	RequestedVerify: { code: Schema.String },
	/** the person saved their codes: turn two-step verification on */
	RequestedFinish: {},
})

/** Hands the recovery codes to the browser as a text file. */
export const DownloadRecoveryCodes = /* @__PURE__ */ Command.make(
	"saas/DownloadRecoveryCodes",
	{ args: { product: Schema.String, codes: Schema.Array(Schema.String) } },
	({ product, codes }) =>
		HtmlFiles.download(
			new File([`${product} recovery codes\nEach code works once. Keep them somewhere safe.\n\n${codes.join("\n")}\n`], `${product.toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-")}-recovery-codes.txt`, { type: "text/plain" }),
		).pipe(Effect.as(Component.noop)),
)

const silent = () => Component.noop

export const TwoFactorSetup = /* @__PURE__ */ Html.component({
	name: "TwoFactorSetup",
	props: TwoFactorSetupProps,
	model: TwoFactorSetupModel,
	message: TwoFactorSetupMessage,
	events: TwoFactorSetupEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, code: "", tried: false }),
}).make({
	init: () => ({ code: "", tried: false, saved: false, savedTried: false }),
	update: {
		ChangedCode: ($, { code }) => $.evolve({ code, tried: false }),
		FilledCode: ($, { code }) => (isPending($.props.outcome) ? $.model : $.evolve({ code, tried: true }).emit(TwoFactorSetupEvents.RequestedVerify({ code }))),
		SubmittedCode: ($) => {
			if (isPending($.props.outcome)) return $.model
			if ($.model.code.length < 6) return $.evolve({ tried: true }).run(HtmlCommand.focus(CodeInputRef, silent))
			return $.evolve({ tried: true }).emit(TwoFactorSetupEvents.RequestedVerify({ code: $.model.code }))
		},
		ClickedDownload: ($) => $.run(DownloadRecoveryCodes.make({ product: $.props.brand.name, codes: $.props.recoveryCodes ?? [] })),
		ToggledSaved: ($, { checked }) => $.evolve({ saved: checked }),
		ClickedFinish: ($) => {
			if (isPending($.props.outcome)) return $.model
			if (!$.model.saved) return $.evolve({ savedTried: true }).run(FocusById.make({ id: "two-factor-saved" }))
			return $.emit(TwoFactorSetupEvents.RequestedFinish())
		},
	},
	view: (h, model) => {
		const props = h.props
		const codes = props.recoveryCodes ?? []
		if (codes.length > 0) {
			const finish = outcomeOf(props.outcome, "finish")
			const unsaved = model.savedTried && !model.saved
			return AuthFrame(h, {
				brand: props.brand,
				wide: true,
				children: [
					Steps(h, 2),
					AuthHeader(h, { align: "start", title: "Save your recovery codes", lede: "If you lose your phone, each code signs you in once. Keep them in a password manager or print them." }),
					h.ul.attrs({ "aria-label": "Recovery codes", ...sx(styles.codes) }).children(codes.map((code) => h.li.key(code).children(code))),
					h.div.attrs(sx(styles.codeActions)).children(
						CopyButton(h, { props: { value: codes.join("\n"), label: "Copy codes", accessibleName: "Copy recovery codes" } }),
						Button(h, { size: "sm", emphasis: "outline" }).on("click", TwoFactorSetupMessage.ClickedDownload()).children(PathIcon(h, downloadIcon, 14), "Download .txt"),
					),
					finish?._tag === "Refused" && FormAlert(h, { tone: "danger", text: finish.reason }),
					h.div.attrs(sx(styles.saved)).children(
						Checkbox(h, {
							key: "saved",
							checked: model.saved,
							label: "I saved these codes somewhere safe",
							onToggle: (checked) => TwoFactorSetupMessage.ToggledSaved({ checked }),
							field: { id: "two-factor-saved", "aria-describedby": unsaved ? "two-factor-saved-error" : undefined, "aria-invalid": unsaved ? "true" : undefined },
						}),
						h.p.attrs({ id: "two-factor-saved-error", role: "status", ...sx(liveRegion.quiet, styles.error, authStyles.headStart) }).children(unsaved ? "Save the codes first. You won’t see them again." : null),
					),
					Button(h, { tone: "primary", size: "lg", style: authStyles.full })
						.attr("aria-disabled", isPending(finish) ? "true" : undefined)
						.on("click", TwoFactorSetupMessage.ClickedFinish())
						.children(isPending(finish) ? "Turning on…" : "Turn on two-step verification"),
				],
			})
		}
		const verify = outcomeOf(props.outcome, "verify")
		const short = model.tried && model.code.length < 6
		const wrong = verify?._tag === "Refused" && model.tried
		const problem = short ? "Enter all 6 digits." : wrong ? verify.reason : undefined
		return AuthFrame(h, {
			brand: props.brand,
			wide: true,
			footer: h.p.attrs(sx(authStyles.foot)).children(TextLink(h, props.links.cancel, true, true).children("Set up later")),
			children: [
				Steps(h, 1),
				AuthHeader(h, { align: "start", title: "Connect an authenticator app", lede: "Each time you sign in, you’ll also enter a code from the app on your phone." }),
				h.div.attrs(sx(styles.scan)).children(
					h.img.attrs({ src: props.qrCode, alt: `QR code to add ${props.brand.name} to an authenticator app`, width: "152", height: "152", ...sx(styles.qr) }),
					h.div.attrs(sx(styles.scanText)).children(
						h.ol.attrs(sx(styles.ol)).children(
							h.li.children("Open your authenticator app."),
							h.li.children("Scan this code, or enter the key below."),
						),
						h.div.attrs(sx(styles.keyBox)).children(
							h.code.attrs({ "aria-label": "Setup key", ...sx(styles.key) }).children(groupKey(props.secret)),
							CopyButton(h, { props: { value: props.secret.replaceAll(/\s/gu, ""), label: "Copy", accessibleName: "Copy setup key" } }),
						),
					),
				),
				h.form
					.attrs({ novalidate: "", "aria-label": "Confirm the code", ...sx(authStyles.form) })
					.on("submit", TwoFactorSetupMessage.SubmittedCode())
					.children(
						h.div.attrs(sx(styles.field)).children(
							h.label.attrs({ for: "two-factor-setup-code", ...sx(styles.label) }).children("Enter the 6-digit code from the app"),
							CodeField(h, {
								props: { id: "two-factor-setup-code", value: model.code, label: "6-digit code", invalid: problem !== undefined, ...(problem === undefined ? {} : { describedBy: "two-factor-setup-error" }) },
								onEmit: { RequestedChange: ({ value }) => TwoFactorSetupMessage.ChangedCode({ code: value }), RequestedFill: ({ value }) => TwoFactorSetupMessage.FilledCode({ code: value }) },
							}),
							problem !== undefined && h.p.attrs({ id: "two-factor-setup-error", role: "alert", ...sx(styles.error) }).children(problem),
						),
						Button(h, { tone: "primary", size: "lg", type: "submit", style: authStyles.full })
							.attr("aria-disabled", isPending(verify) ? "true" : undefined)
							.children(isPending(verify) ? "Checking…" : "Verify code"),
					),
			],
		})
	},
})

// ---------------------------------------------------------------------------
// TwoFactorChallenge
// ---------------------------------------------------------------------------

export const TwoFactorChallengeProps = /* @__PURE__ */ Schema.Struct({
	brand: Brand,
	/** the app's answer to the `request` a `RequestedVerify` carried */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	links: Schema.Struct({ signIn: Schema.String, help: Schema.optional(Schema.String) }),
})
export type TwoFactorChallengeProps = typeof TwoFactorChallengeProps.Type

export const TwoFactorChallengeModel = /* @__PURE__ */ Schema.Struct({
	code: Schema.String,
	recovery: Schema.String,
	mode: Schema.Literals(["app", "recovery"]),
	trust: Schema.Boolean,
	tried: Schema.Boolean,
	attempt: Schema.Number,
})
export type TwoFactorChallengeModel = typeof TwoFactorChallengeModel.Type

export const TwoFactorChallengeMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ChangedCode: { code: Schema.String },
	FilledCode: { code: Schema.String },
	UpdatedRecovery: { recovery: Schema.String },
	ToggledTrust: { checked: Schema.Boolean },
	ClickedUseRecovery: {},
	ClickedUseApp: {},
	SubmittedForm: {},
})

export const TwoFactorChallengeEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** check a code from the app (`kind: app`) or a recovery code; `trust` skips this on this device for 30 days */
	RequestedVerify: { request: Schema.String, kind: Schema.Literals(["app", "recovery"]), code: Schema.String, trust: Schema.Boolean },
})

const RecoveryInput = /* @__PURE__ */ Html.ref("TwoFactorChallenge.recovery", "input")

export const TwoFactorChallenge = /* @__PURE__ */ Html.component({
	name: "TwoFactorChallenge",
	props: TwoFactorChallengeProps,
	model: TwoFactorChallengeModel,
	message: TwoFactorChallengeMessage,
	events: TwoFactorChallengeEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, code: "", recovery: "", tried: false }),
}).make({
	init: () => ({ code: "", recovery: "", mode: "app", trust: false, tried: false, attempt: 0 }),
	update: {
		ChangedCode: ($, { code }) => $.evolve({ code, tried: false }),
		FilledCode: ($, { code }) => {
			if (isPending($.props.outcome)) return $.model
			const attempt = $.model.attempt + 1
			return $.evolve({ code, tried: true, attempt }).emit(TwoFactorChallengeEvents.RequestedVerify({ request: `verify:${attempt}`, kind: "app", code, trust: $.model.trust }))
		},
		UpdatedRecovery: ($, { recovery }) => $.evolve({ recovery, tried: false }),
		ToggledTrust: ($, { checked }) => $.evolve({ trust: checked }),
		ClickedUseRecovery: ($) => $.evolve({ mode: "recovery", tried: false }).run(HtmlCommand.focus(RecoveryInput, silent)),
		ClickedUseApp: ($) => $.evolve({ mode: "app", tried: false }).run(HtmlCommand.focus(CodeInputRef, silent)),
		SubmittedForm: ($) => {
			if (isPending($.props.outcome)) return $.model
			const app = $.model.mode === "app"
			const code = app ? codeDigits($.model.code) : $.model.recovery.trim()
			if (app ? code.length < 6 : code === "") {
				return $.evolve({ tried: true }).run(app ? HtmlCommand.focus(CodeInputRef, silent) : HtmlCommand.focus(RecoveryInput, silent))
			}
			const attempt = $.model.attempt + 1
			return $.evolve({ tried: true, attempt }).emit(TwoFactorChallengeEvents.RequestedVerify({ request: `verify:${attempt}`, kind: $.model.mode, code, trust: $.model.trust }))
		},
	},
	view: (h, model) => {
		const props = h.props
		const outcome = outcomeOf(props.outcome, `verify:${model.attempt}`)
		const busy = isPending(outcome)
		const app = model.mode === "app"
		const empty = model.tried && (app ? model.code.length < 6 : model.recovery.trim() === "")
		const problem = empty ? (app ? "Enter all 6 digits." : "Enter a recovery code.") : model.tried && outcome?._tag === "Refused" ? outcome.reason : undefined
		return AuthFrame(h, {
			brand: props.brand,
			footer: h.p.attrs(sx(authStyles.foot)).children(
				props.links.help !== undefined && [TextLink(h, props.links.help, true).children("Lost your phone and your codes?"), " · "],
				TextLink(h, props.links.signIn, true).children("Sign in as someone else"),
			),
			children: [
				app
					? AuthHeader(h, { icon: shieldIcon, title: "Two-step verification", lede: "Enter the 6-digit code from your authenticator app." })
					: AuthHeader(h, { icon: keyIcon, title: "Use a recovery code", lede: "Enter one of the codes you saved when you turned on two-step verification. Each works once." }),
				h.form
					.attrs({ novalidate: "", "aria-label": "Two-step verification", ...sx(authStyles.form) })
					.on("submit", TwoFactorChallengeMessage.SubmittedForm())
					.children(
						app
							? h.div.attrs(sx(styles.field)).children(
									CodeField(h, {
										key: "challenge",
										props: { id: "two-factor-code", value: model.code, label: "6-digit code", invalid: problem !== undefined, ...(problem === undefined ? {} : { describedBy: "two-factor-code-error" }) },
										onEmit: { RequestedChange: ({ value }) => TwoFactorChallengeMessage.ChangedCode({ code: value }), RequestedFill: ({ value }) => TwoFactorChallengeMessage.FilledCode({ code: value }) },
									}),
									problem !== undefined && h.p.attrs({ id: "two-factor-code-error", role: "alert", ...sx(styles.error) }).children(problem),
								)
							: FormField(h, { id: "two-factor-recovery", label: "Recovery code", ...errorOf(problem) }, (attrs) =>
									Input(h, { invalid: problem !== undefined })
										.ref(RecoveryInput)
										.attrs({ ...attrs, name: "recovery-code", autocomplete: "one-time-code", placeholder: "xxxx-xxxx", spellcheck: "false", autocapitalize: "off" })
										.value(model.recovery)
										.on("input", ({ value }) => TwoFactorChallengeMessage.UpdatedRecovery({ recovery: value })),
								),
						h.div.attrs(sx(styles.options)).children(
							Checkbox(h, { key: "trust", checked: model.trust, label: "Don’t ask again on this device for 30 days", onToggle: (checked) => TwoFactorChallengeMessage.ToggledTrust({ checked }) }),
						),
						Button(h, { tone: "primary", size: "lg", type: "submit", style: authStyles.full })
							.attr("aria-disabled", busy ? "true" : undefined)
							.children(busy ? "Checking…" : "Verify"),
					),
				h.p.attrs(sx(authStyles.foot)).children(
					app
						? TextButton(h, true).on("click", TwoFactorChallengeMessage.ClickedUseRecovery()).children("Use a recovery code instead")
						: TextButton(h, true).on("click", TwoFactorChallengeMessage.ClickedUseApp()).children("Use your authenticator app instead"),
				),
			],
		})
	},
})
