import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Badge } from "../../Badge.ts"
import { Button } from "../../Button.ts"
import { Dialog } from "../../Dialog.ts"
import { formatCount } from "../../domain/Format.ts"
import { Outcome } from "../../domain/Outcome.ts"
import { SettingsBody, SettingsSection, sectionLevel } from "../../Settings.ts"
import { sx } from "../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../tokens.stylex.ts"
import { FormAlert } from "./AuthFrame.ts"
import { isPending } from "./form.ts"
import { PathIcon, globeIcon, laptopIcon, lockIcon, passkeyIcon, phoneIcon, plusIcon, shieldIcon } from "./Icons.ts"
import { localeSource } from "../../Locale.ts"

// Account security: the password, two-step verification, passkeys, and every device signed in.
// Signing out one session, or all but this one, and removing a passkey each ask first, inline or in
// a dialog, since they can lock someone out of a device they're using. Long session lists show five
// and the rest on request. The app does every change and passes back its answer.

export const Session = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	device: Schema.Literals(["laptop", "phone", "globe"]),
	/** the browser or app and its system: "Safari on macOS" */
	name: Schema.String,
	/** "Lisbon, Portugal · 85.240.12.4" */
	where: Schema.String,
	/** formatted by the app: "Active now", "2 hours ago" */
	lastActive: Schema.String,
	current: Schema.optional(Schema.Boolean),
})
export type Session = typeof Session.Type

export const Passkey = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** formatted by the app: "Added Mar 3, 2026 · last used yesterday" */
	detail: Schema.String,
})
export type Passkey = typeof Passkey.Type

export const SecuritySettingsProps = /* @__PURE__ */ Schema.Struct({
	/** 2 when the block is part of a page with its own `h1`, such as one Settings page holding several */
	headingLevel: Schema.optional(Schema.Literals([1, 2])),
	/** formatted by the app: "Changed 4 months ago" */
	passwordChanged: Schema.NullOr(Schema.String),
	twoFactor: Schema.Struct({ on: Schema.Boolean, method: Schema.optional(Schema.String), codesLeft: Schema.optional(Schema.Number) }),
	passkeys: Schema.Array(Passkey),
	sessions: Schema.Array(Session),
	/** the app's answer: `sign-out:<id>`, `sign-out-others`, `remove-passkey:<id>`, `add-passkey`, `two-factor-off` */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
})
export type SecuritySettingsProps = typeof SecuritySettingsProps.Type

export const SecuritySettingsModel = /* @__PURE__ */ Schema.Struct({
	/** the row asking "Sign out?" or "Remove?" inline */
	confirming: Schema.NullOr(Schema.String),
	dialog: Schema.Literals(["none", "sign-out-others", "two-factor-off"]),
	showAll: Schema.Boolean,
})

export const SecuritySettingsMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedChangePassword: {},
	ClickedSetUpTwoFactor: {},
	ClickedTurnOffTwoFactor: {},
	ClickedRecoveryCodes: {},
	ClickedAddPasskey: {},
	ClickedRemovePasskey: { id: Schema.String },
	ClickedSignOut: { id: Schema.String },
	ClickedKeep: {},
	ConfirmedRow: { id: Schema.String },
	ClickedSignOutOthers: {},
	ClosedDialog: {},
	ConfirmedDialog: {},
	ClickedShowAll: {},
})

export const SecuritySettingsEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedChangePassword: {},
	RequestedSetUpTwoFactor: {},
	RequestedTurnOffTwoFactor: {},
	RequestedRecoveryCodes: {},
	RequestedAddPasskey: {},
	RequestedRemovePasskey: { id: Schema.String },
	RequestedSignOut: { id: Schema.String },
	RequestedSignOutOthers: {},
})

/** Sessions shown before "Show all". */
export const SESSIONS_SHOWN = 5

const deviceIcons = { laptop: laptopIcon, phone: phoneIcon, globe: globeIcon } as const

const styles = stylex.create({
	row: { display: "flex", alignItems: "center", gap: space.lg, paddingBlock: space.lg, flexWrap: "wrap" },
	rowBorder: { borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	icon: { display: "grid", placeItems: "center", width: 36, height: 36, flexShrink: 0, borderRadius: corner.control, backgroundColor: color.raised, color: color.muted },
	text: { display: "grid", gap: space.xxs, flexGrow: 1, flexBasis: 200, minWidth: 0 },
	main: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", fontWeight: weight.medium, overflowWrap: "anywhere" },
	sub: { fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	actions: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", marginInlineStart: "auto" },
	ask: { fontSize: font.sm, color: color.fg },
	list: { margin: 0, padding: 0, listStyle: "none" },
	more: { paddingBlock: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	empty: { margin: 0, paddingBlock: space.xl, fontSize: font.sm, color: color.muted },
})

export const SecuritySettings = /* @__PURE__ */ Html.component({
	name: "SecuritySettings",
	props: SecuritySettingsProps,
	model: SecuritySettingsModel,
	message: SecuritySettingsMessage,
	events: SecuritySettingsEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, confirming: null, dialog: "none" as const }),
}).make({
	init: () => ({ confirming: null, dialog: "none", showAll: false }),
	update: {
		ClickedChangePassword: ($) => $.emit(SecuritySettingsEvents.RequestedChangePassword()),
		ClickedSetUpTwoFactor: ($) => $.emit(SecuritySettingsEvents.RequestedSetUpTwoFactor()),
		ClickedTurnOffTwoFactor: ($) => $.evolve({ dialog: "two-factor-off" }),
		ClickedRecoveryCodes: ($) => $.emit(SecuritySettingsEvents.RequestedRecoveryCodes()),
		ClickedAddPasskey: ($) => (isPending($.props.outcome, "add-passkey") ? $.model : $.emit(SecuritySettingsEvents.RequestedAddPasskey())),
		ClickedRemovePasskey: ($, { id }) => $.evolve({ confirming: `passkey:${id}` }),
		ClickedSignOut: ($, { id }) => $.evolve({ confirming: `session:${id}` }),
		ClickedKeep: ($) => $.evolve({ confirming: null }),
		ConfirmedRow: ($, { id }) => {
			const step = $.evolve({ confirming: null })
			return id.startsWith("passkey:")
				? step.emit(SecuritySettingsEvents.RequestedRemovePasskey({ id: id.slice(8) }))
				: step.emit(SecuritySettingsEvents.RequestedSignOut({ id: id.slice(8) }))
		},
		ClickedSignOutOthers: ($) => $.evolve({ dialog: "sign-out-others" }),
		ClosedDialog: ($) => $.evolve({ dialog: "none" }),
		ConfirmedDialog: ($) =>
			$.model.dialog === "sign-out-others"
				? $.evolve({ dialog: "none" }).emit(SecuritySettingsEvents.RequestedSignOutOthers())
				: $.model.dialog === "two-factor-off"
					? $.evolve({ dialog: "none" }).emit(SecuritySettingsEvents.RequestedTurnOffTwoFactor())
					: $.model,
		ClickedShowAll: ($) => $.evolve({ showAll: true }),
	},
	view: (h, model) => {
		const props = h.props
		const others = props.sessions.filter((s) => s.current !== true)
		const sessions = [...props.sessions].sort((a, b) => Number(b.current === true) - Number(a.current === true))
		const shown = model.showAll ? sessions : sessions.slice(0, SESSIONS_SHOWN)
		const refusal = props.outcome?._tag === "Refused" ? props.outcome.reason : null
		const confirmRow = (key: string, question: string, confirm: string) =>
			h.div.attrs(sx(styles.actions)).children(
				h.span.attrs({ role: "status", ...sx(styles.ask) }).children(question),
				Button(h, { size: "sm", emphasis: "ghost" }).on("click", SecuritySettingsMessage.ClickedKeep()).children("Keep"),
				Button(h, { size: "sm", tone: "danger" }).on("click", SecuritySettingsMessage.ConfirmedRow({ id: key })).children(confirm),
			)
		return h.div.children(
			SettingsBody(h, {
				headingLevel: props.headingLevel ?? 1,
				title: "Security",
				lead: "How you sign in, and where you’re signed in.",
				children: [
					refusal !== null && FormAlert(h, { tone: "danger", text: refusal }),
					SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
						title: "Sign-in",
						children: [
							h.div.attrs(sx(styles.row)).children(
								h.span.attrs(sx(styles.icon)).children(PathIcon(h, lockIcon, 18)),
								h.div.attrs(sx(styles.text)).children(
									h.span.attrs(sx(styles.main)).children("Password"),
									h.span.attrs(sx(styles.sub)).children(props.passwordChanged ?? "Not set. You sign in with a passkey or a link."),
								),
								h.div.attrs(sx(styles.actions)).children(
									Button(h, { size: "sm" }).on("click", SecuritySettingsMessage.ClickedChangePassword()).children(props.passwordChanged === null ? "Set password" : "Change password"),
								),
							),
							h.div.attrs(sx(styles.row, styles.rowBorder)).children(
								h.span.attrs(sx(styles.icon)).children(PathIcon(h, shieldIcon, 18)),
								h.div.attrs(sx(styles.text)).children(
									h.span.attrs(sx(styles.main)).children(
										"Two-step verification",
										props.twoFactor.on ? Badge(h, { tone: "success", dot: true }).children("On") : Badge(h, { tone: "warning", dot: true }).children("Off"),
									),
									h.span.attrs(sx(styles.sub)).children(
										props.twoFactor.on
											? `${props.twoFactor.method ?? "Authenticator app"}${props.twoFactor.codesLeft === undefined ? "" : ` · ${formatCount(props.twoFactor.codesLeft, "recovery code")} left`}`
											: "Ask for a code from your phone at sign-in, so a password alone isn’t enough.",
									),
								),
								h.div.attrs(sx(styles.actions)).children(
									props.twoFactor.on
										? [
												Button(h, { size: "sm" }).on("click", SecuritySettingsMessage.ClickedRecoveryCodes()).children("Recovery codes"),
												Button(h, { size: "sm", emphasis: "ghost", tone: "danger" })
													.attr("aria-disabled", isPending(props.outcome, "two-factor-off") ? "true" : undefined)
													.on("click", SecuritySettingsMessage.ClickedTurnOffTwoFactor())
													.children(isPending(props.outcome, "two-factor-off") ? "Turning off…" : "Turn off"),
											]
										: Button(h, { size: "sm", tone: "primary" }).on("click", SecuritySettingsMessage.ClickedSetUpTwoFactor()).children("Set up"),
								),
							),
						],
					}),
					SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
						title: "Passkeys",
						description: "Sign in with your fingerprint, face or screen lock instead of a password.",
						aside: [Button(h, { size: "sm" })
							.attr("aria-disabled", isPending(props.outcome, "add-passkey") ? "true" : undefined)
							.on("click", SecuritySettingsMessage.ClickedAddPasskey())
							.children(PathIcon(h, plusIcon, 14), isPending(props.outcome, "add-passkey") ? "Waiting for your device…" : "Add passkey")],
						children:
							[props.passkeys.length === 0
								? h.p.attrs(sx(styles.empty)).children("No passkeys yet. Add one on each device you use.")
								: h.ul.attrs(sx(styles.list)).children(
										props.passkeys.map((passkey, i) => {
											const key = `passkey:${passkey.id}`
											const removing = isPending(props.outcome, `remove-passkey:${passkey.id}`)
											return h.li.key(passkey.id).attrs(sx(styles.row, i > 0 && styles.rowBorder)).children(
												h.span.attrs(sx(styles.icon)).children(PathIcon(h, passkeyIcon, 18)),
												h.div.attrs(sx(styles.text)).children(h.span.attrs(sx(styles.main)).children(passkey.name), h.span.attrs(sx(styles.sub)).children(passkey.detail)),
												model.confirming === key
													? confirmRow(key, "Remove this passkey?", "Remove")
													: h.div.attrs(sx(styles.actions)).children(
															Button(h, { size: "sm", emphasis: "ghost" })
																.attr("aria-label", `Remove ${passkey.name}`)
																.attr("aria-disabled", removing ? "true" : undefined)
																.on("click", SecuritySettingsMessage.ClickedRemovePasskey({ id: passkey.id }))
																.children(removing ? "Removing…" : "Remove"),
														),
											)
										}),
									)],
					}),
					SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
						title: "Sessions",
						description: "Devices signed in to your account. Sign out any you don’t recognize, then change your password.",
						aside: [others.length > 0 && Button(h, { size: "sm" })
							.attr("aria-disabled", isPending(props.outcome, "sign-out-others") ? "true" : undefined)
							.on("click", SecuritySettingsMessage.ClickedSignOutOthers())
							.children(isPending(props.outcome, "sign-out-others") ? "Signing out…" : "Sign out other sessions")],
						children: [
							h.ul.attrs({ "aria-label": formatCount(props.sessions.length, "session"), ...sx(styles.list) }).children(
								shown.map((session, i) => {
									const key = `session:${session.id}`
									const leaving = isPending(props.outcome, `sign-out:${session.id}`)
									return h.li.key(session.id).attrs(sx(styles.row, i > 0 && styles.rowBorder)).children(
										h.span.attrs(sx(styles.icon)).children(PathIcon(h, deviceIcons[session.device], 18)),
										h.div.attrs(sx(styles.text)).children(
											h.span.attrs(sx(styles.main)).children(session.name, session.current === true && Badge(h, { tone: "success" }).children("This device")),
											h.span.attrs(sx(styles.sub)).children(`${session.where} · ${session.lastActive}`),
										),
										session.current === true
											? null
											: model.confirming === key
												? confirmRow(key, "Sign out this device?", "Sign out")
												: h.div.attrs(sx(styles.actions)).children(
														Button(h, { size: "sm", emphasis: "ghost" })
															.attr("aria-label", `Sign out ${session.name}, ${session.where}`)
															.attr("aria-disabled", leaving ? "true" : undefined)
															.on("click", SecuritySettingsMessage.ClickedSignOut({ id: session.id }))
															.children(leaving ? "Signing out…" : "Sign out"),
													),
									)
								}),
							),
							!model.showAll && sessions.length > SESSIONS_SHOWN && h.div.attrs(sx(styles.more)).children(
								Button(h, { size: "sm", emphasis: "ghost" }).on("click", SecuritySettingsMessage.ClickedShowAll()).children(`Show ${formatCount(sessions.length - SESSIONS_SHOWN, "more session")}`),
							),
						],
					}),
				],
			}),
			Dialog(h, {
				key: "security-confirm",
				open: model.dialog !== "none",
				alert: true,
				onOpenChange: () => SecuritySettingsMessage.ClosedDialog(),
				size: "sm",
				...(model.dialog === "two-factor-off"
					? { title: "Turn off two-step verification?", description: "Anyone with your password could sign in. Your recovery codes stop working." }
					: { title: `Sign out ${formatCount(others.length, "other session")}?`, description: "Every device except this one signs out at once. Unsaved work there may be lost." }),
				children: [],
				footer: [
					Button(h).on("click", SecuritySettingsMessage.ClosedDialog()).children("Cancel"),
					Button(h, { tone: "danger" }).on("click", SecuritySettingsMessage.ConfirmedDialog()).children(model.dialog === "two-factor-off" ? "Turn off" : "Sign out others"),
				],
			}),
		)
	},
})

