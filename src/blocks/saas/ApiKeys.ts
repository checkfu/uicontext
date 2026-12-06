import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Badge } from "../../Badge.ts"
import { Button } from "../../Button.ts"
import { Dialog, DialogBody } from "../../Dialog.ts"
import { Outcome } from "../../domain/Outcome.ts"
import { FormField, Input, Select } from "../../FormControls.ts"
import { SettingsBody, SettingsSection, sectionLevel } from "../../Settings.ts"
import { ShownOnce } from "../../Secret.ts"
import { RadioGroup } from "../../RadioGroup.ts"
import { sx } from "../../Sx.ts"
import { color, corner, font, space, stroke } from "../../tokens.stylex.ts"
import { FormAlert } from "./AuthFrame.ts"
import { errorOf, isPending, outcomeOf, requiredProblem } from "./form.ts"
import { Icon } from "./Icons.ts"
import { localeSource } from "../../Locale.ts"

// API keys: every key by name, with the start of the key to recognize it, what it may do, and when
// it was last used. Creating one asks for a name, access and an expiry, then shows the whole key
// once, with Copy: it's never shown again. Revoking asks first and names the key, since anything
// using it stops at once. The app makes and revokes keys; the page never holds a key it didn't show.

export const ApiAccess = Schema.Literals(["read", "write", "admin"])
export type ApiAccess = typeof ApiAccess.Type

export const ApiKey = Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** the key's first characters: "tw_live_3f9a" */
	prefix: Schema.String,
	access: ApiAccess,
	/** formatted by the app: "Created Mar 3 by Ada" */
	created: Schema.String,
	/** "Used 2 hours ago", or "Never used" */
	lastUsed: Schema.String,
	/** "Expires in 12 days", "Expired Nov 2" */
	expires: Schema.optional(Schema.String),
	expired: Schema.optional(Schema.Boolean),
})
export type ApiKey = typeof ApiKey.Type

export const ApiKeysProps = Schema.Struct({
	/** 2 when the block is part of a page with its own `h1`, such as one Settings page holding several */
	headingLevel: Schema.optional(Schema.Literals([1, 2])),
	keys: Schema.Array(ApiKey),
	/** the key the app just made, shown once */
	created: Schema.optional(Schema.NullOr(Schema.Struct({ name: Schema.String, value: Schema.Redacted(Schema.String) }))),
	/** the app's answer: request `create` or `revoke:<id>` */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
})
export type ApiKeysProps = typeof ApiKeysProps.Type

export const ApiKeysModel = Schema.Struct({
	creating: Schema.Boolean,
	name: Schema.String,
	access: ApiAccess,
	expires: Schema.String,
	tried: Schema.Boolean,
	revoking: Schema.NullOr(Schema.String),
})
export type ApiKeysModel = typeof ApiKeysModel.Type

export const ApiKeysMessage = UiSchema.TaggedEnum({
	ClickedCreate: {},
	ClosedCreate: {},
	UpdatedName: { name: Schema.String },
	PickedAccess: { access: Schema.String },
	PickedExpiry: { expires: Schema.String },
	SubmittedCreate: {},
	ClickedRevoke: { id: Schema.String },
	ClosedRevoke: {},
	ConfirmedRevoke: {},
	ClickedDoneShownOnce: {},
})

export const ApiKeysEvents = UiSchema.TaggedEnum({
	RequestedCreate: { name: Schema.String, access: ApiAccess, expires: Schema.String },
	RequestedRevoke: { id: Schema.String },
	/** the person copied the new key and closed it: forget it */
	RequestedForgetCreated: {},
})

export const accessOptions = [
	{ value: "read", label: "Read only", description: "See projects, tasks and files." },
	{ value: "write", label: "Read and write", description: "Also create and change them." },
	{ value: "admin", label: "Full access", description: "Also manage members and settings." },
] as const
const accessLabel: Record<ApiAccess, string> = { read: "Read only", write: "Read and write", admin: "Full access" }
export const expiryOptions = [
	{ value: "30", label: "30 days" },
	{ value: "90", label: "90 days" },
	{ value: "365", label: "1 year" },
	{ value: "never", label: "Never" },
] as const

const NameInput = Html.ref("ApiKeys.name", "input")
const silent = () => Component.noop

const styles = stylex.create({
	list: { margin: 0, padding: 0, listStyle: "none" },
	// the key, what it is, and Revoke at the end of the line at any width: the words wrap, the button stays
	row: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", alignItems: "start", gap: { default: space.md, "@container (min-width: 560px)": space.lg }, paddingBlock: space.lg },
	rowBorder: { borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	icon: { display: "grid", placeItems: "center", width: 36, height: 36, flexShrink: 0, borderRadius: corner.control, backgroundColor: color.raised, color: color.muted },
	text: { display: "grid", gap: space.xs, minWidth: 0, alignSelf: "center" },
	main: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", fontWeight: 500, overflowWrap: "anywhere" },
	prefix: { fontFamily: font.mono, fontSize: font.xs, color: color.muted, paddingInline: space.xs, borderRadius: corner.tag, backgroundColor: color.raised },
	sub: { fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	expired: { color: color.danger },
	empty: { display: "grid", justifyItems: "center", gap: space.sm, paddingBlock: 40, textAlign: "center" },
	emptyTitle: { margin: 0, fontWeight: 500 },
	emptyHint: { margin: 0, fontSize: font.sm, color: color.muted, maxWidth: "44ch" },
	form: { display: "grid", gap: space.xl },
})

export const ApiKeys = Html.component({
	name: "ApiKeys",
	props: ApiKeysProps,
	model: ApiKeysModel,
	message: ApiKeysMessage,
	events: ApiKeysEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, creating: false, revoking: null }),
}).make({
	init: () => ({ creating: false, name: "", access: "read", expires: "90", tried: false, revoking: null }),
	update: {
		ClickedCreate: ($) => $.evolve({ creating: true, name: "", access: "read", expires: "90", tried: false }).run(HtmlCommand.focus(NameInput, silent)),
		ClosedCreate: ($) => (isPending($.props.outcome, "create") ? $.model : $.evolve({ creating: false })),
		UpdatedName: ($, { name }) => $.evolve({ name }),
		PickedAccess: ($, { access }) => $.evolve({ access: access === "write" || access === "admin" ? access : "read" }),
		PickedExpiry: ($, { expires }) => $.evolve({ expires }),
		SubmittedCreate: ($) => {
			if (isPending($.props.outcome, "create")) return $.model
			if (requiredProblem($.model.name, "") !== undefined) return $.evolve({ tried: true }).run(HtmlCommand.focus(NameInput, silent))
			return $.evolve({ tried: true }).emit(ApiKeysEvents.RequestedCreate({ name: $.model.name.trim(), access: $.model.access, expires: $.model.expires }))
		},
		ClickedRevoke: ($, { id }) => $.evolve({ revoking: id }),
		ClosedRevoke: ($) => $.evolve({ revoking: null }),
		ConfirmedRevoke: ($) => ($.model.revoking === null ? $.model : $.evolve({ revoking: null }).emit(ApiKeysEvents.RequestedRevoke({ id: $.model.revoking }))),
		ClickedDoneShownOnce: ($) => $.evolve({ creating: false }).emit(ApiKeysEvents.RequestedForgetCreated()),
	},
	view: (h, model) => {
		const props = h.props
		const create = outcomeOf(props.outcome, "create")
		const created = props.created ?? null
		const revoking = props.keys.find((k) => k.id === model.revoking)
		const revokeRefused = props.outcome?._tag === "Refused" && props.outcome.request.startsWith("revoke:") ? props.outcome.reason : null
		const nameProblem = model.tried ? requiredProblem(model.name, "Name the key, so you know what uses it.") : undefined
		return h.div.children(
			SettingsBody(h, {
				headingLevel: props.headingLevel ?? 1,
				title: "API keys",
				lead: "Keys let scripts and other services use this workspace as you.",
				children: [
					revokeRefused !== null && FormAlert(h, { tone: "danger", text: revokeRefused }),
					SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
						title: "Keys",
						description: "Send a key in the Authorization header. Keep keys out of code you share.",
						aside: [Button(h, { size: "sm", tone: "primary" }).on("click", ApiKeysMessage.ClickedCreate()).children(Icon(h, "plus", 14), "Create key")],
						children:
							[props.keys.length === 0
								? h.div.attrs(sx(styles.empty)).children(
										h.span.attrs(sx(styles.icon)).children(Icon(h, "key", 18)),
										h.p.attrs(sx(styles.emptyTitle)).children("No API keys"),
										h.p.attrs(sx(styles.emptyHint)).children("Create one for each script or service, so you can revoke one without breaking the others."),
									)
								: h.ul.attrs(sx(styles.list)).children(
										props.keys.map((key, i) => {
											const busy = isPending(props.outcome, `revoke:${key.id}`)
											return h.li.key(key.id).attrs(sx(styles.row, i > 0 && styles.rowBorder)).children(
												h.span.attrs(sx(styles.icon)).children(Icon(h, "key", 18)),
												h.div.attrs(sx(styles.text)).children(
													h.span.attrs(sx(styles.main)).children(
														key.name,
														h.code.attrs({ "aria-label": `Starts with ${key.prefix}`, ...sx(styles.prefix) }).children(`${key.prefix}…`),
														Badge(h, { tone: key.access === "admin" ? "warning" : "neutral" }).children(accessLabel[key.access]),
													),
													h.span.attrs(sx(styles.sub)).children(
														`${key.created} · ${key.lastUsed}`,
														key.expires !== undefined && [" · ", h.span.attrs(sx(key.expired && styles.expired)).children(key.expires)],
													),
												),
												Button(h, { size: "sm", emphasis: "ghost", tone: "danger" })
													.attr("aria-label", `Revoke ${key.name}`)
													.attr("aria-disabled", busy ? "true" : undefined)
													.on("click", ApiKeysMessage.ClickedRevoke({ id: key.id }))
													.children(busy ? "Revoking…" : "Revoke"),
											)
										}),
									)],
					}),
				],
			}),
			Dialog(h, {
				key: "api-key-create",
				open: model.creating,
				onOpenChange: () => created === null ? ApiKeysMessage.ClosedCreate() : ApiKeysMessage.ClickedDoneShownOnce(),
				...(created !== null
					? {
							title: `“${created.name}” is ready`,
							description: "Copy the key now. You won’t see it again; if you lose it, create a new one.",
							children: DialogBody(h, [ShownOnce(h, {
								props: { label: "API key", value: created.value, description: "Store it in your secrets manager or environment.", doneLabel: "I’ve copied it" },
								onEmit: { RequestedDone: () => ApiKeysMessage.ClickedDoneShownOnce() },
							})]),
						}
					: {
							title: "Create an API key",
							onSubmit: ApiKeysMessage.SubmittedCreate(),
							children: DialogBody(h, [h.div.attrs(sx(styles.form)).children(
										create?._tag === "Refused" && FormAlert(h, { tone: "danger", text: create.reason }),
										FormField(h, { id: "api-key-name", label: "Name", description: "What uses it: “Nightly export”, “Billing sync”.", ...errorOf(nameProblem) }, (attrs) =>
											Input(h, { invalid: nameProblem !== undefined }).ref(NameInput).attrs({ ...attrs, name: "name", autocomplete: "off", maxlength: "60" }).value(model.name).on("input", ({ value }) => ApiKeysMessage.UpdatedName({ name: value })),
										),
										FormField(h, { id: "api-key-access", label: "Access", group: true }, (field) =>
											RadioGroup(h, { id: "api-key-access-option", value: model.access, options: accessOptions, onChange: (access) => ApiKeysMessage.PickedAccess({ access }), field }),
										),
										FormField(h, { id: "api-key-expires", label: "Expires after" }, (attrs) =>
											Select(h).attrs({ ...attrs, name: "expires" }).on("change", ({ value }) => ApiKeysMessage.PickedExpiry({ expires: value })).children(
												expiryOptions.map((o) => h.option.key(o.value).attrs({ value: o.value, selected: o.value === model.expires ? "" : undefined }).children(o.label)),
											),
										),
									)]),
							footer: [
								Button(h).on("click", ApiKeysMessage.ClosedCreate()).children("Cancel"),
								Button(h, { tone: "primary", type: "submit" }).attr("aria-disabled", isPending(create) ? "true" : undefined).children(isPending(create) ? "Creating…" : "Create key"),
							],
						}),
			}),
			Dialog(h, {
				key: "api-key-revoke",
				open: revoking !== undefined,
				alert: true,
				size: "sm",
				title: `Revoke “${revoking?.name ?? ""}”?`,
				description: "Anything using this key stops working at once. You can’t undo this.",
				onOpenChange: () => ApiKeysMessage.ClosedRevoke(),
				children: [],
				footer: [
					Button(h).on("click", ApiKeysMessage.ClosedRevoke()).children("Cancel"),
					Button(h, { tone: "danger" }).on("click", ApiKeysMessage.ConfirmedRevoke()).children("Revoke key"),
				],
			}),
		)
	},
})
