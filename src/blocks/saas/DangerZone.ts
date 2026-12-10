import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../Button.ts"
import { Dialog, DialogBody } from "../../Dialog.ts"
import { Outcome } from "../../domain/Outcome.ts"
import { FormField, Input, Select } from "../../FormControls.ts"
import { SettingsBody, SettingsSection, settingsStyles, sectionLevel } from "../../Settings.ts"
import { sx } from "../../Sx.ts"
import { tint } from "../../tints.stylex.ts"
import { color, corner, font, leading, space, stroke, weight } from "../../tokens.stylex.ts"
import { FormAlert } from "./AuthFrame.ts"
import { errorOf, isPending, outcomeOf } from "./form.ts"
import { localeSource } from "../../Locale.ts"

// The workspace's last-resort actions, set apart in red: export everything, hand ownership to
// someone else, and delete the workspace. Each says what it does before doing it. Transfer asks
// for the new owner and confirms; deleting asks you to type the workspace's name, so it can't
// happen by a stray click, and says what's lost. The app does the work and passes back its answer.

export const DangerZoneProps = /* @__PURE__ */ Schema.Struct({
	/** 2 when the block is part of a page with its own `h1`, such as one Settings page holding several */
	headingLevel: Schema.optional(Schema.Literals([1, 2])),
	workspace: Schema.String,
	/** people who could own the workspace */
	admins: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, email: Schema.String })),
	/** what deleting removes, counted by the app: "214 projects, 6,301 tasks and 38 GB of files" */
	contents: Schema.String,
	/** the app's answer: request `export`, `transfer` or `delete` */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** where the export link goes */
	email: Schema.String,
})
export type DangerZoneProps = typeof DangerZoneProps.Type

export const DangerZoneModel = /* @__PURE__ */ Schema.Struct({
	dialog: Schema.Literals(["none", "transfer", "delete"]),
	owner: Schema.NullOr(Schema.String),
	typed: Schema.String,
	tried: Schema.Boolean,
})

export const DangerZoneMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedExport: {},
	ClickedTransfer: {},
	ClickedDelete: {},
	ClosedDialog: {},
	PickedOwner: { owner: Schema.String },
	UpdatedTyped: { typed: Schema.String },
	ConfirmedTransfer: {},
	ConfirmedDelete: {},
})

export const DangerZoneEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedExport: {},
	RequestedTransfer: { owner: Schema.String },
	RequestedDelete: {},
})

const ConfirmInput = /* @__PURE__ */ Html.ref("DangerZone.confirm", "input")
const silent = () => Component.noop

/** The typed name matches, ignoring case and spaces at the ends. */
export const confirmsName = (typed: string, name: string) => typed.trim().toLowerCase() === name.trim().toLowerCase()

const styles = stylex.create({
	card: { borderColor: tint.dangerEdge },
	row: { display: "flex", alignItems: "center", gap: space.xl, paddingBlock: space.lg, flexWrap: "wrap" },
	rowBorder: { borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	text: { display: "grid", gap: space.xs, flexGrow: 1, flexBasis: 260, minWidth: 0 },
	title: { margin: 0, fontWeight: weight.medium },
	sub: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: leading.body, overflowWrap: "anywhere" },
	form: { display: "grid", gap: space.xl },
	lost: { margin: 0, padding: space.lg, borderRadius: corner.control, backgroundColor: `color-mix(in srgb, ${color.danger} 8%, ${color.panel})`, color: color.fg, fontSize: font.sm, lineHeight: leading.body, overflowWrap: "anywhere" },
})

export const DangerZone = /* @__PURE__ */ Html.component({
	name: "DangerZone",
	props: DangerZoneProps,
	model: DangerZoneModel,
	message: DangerZoneMessage,
	events: DangerZoneEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, dialog: "none" as const, typed: "" }),
}).make({
	init: () => ({ dialog: "none", owner: null, typed: "", tried: false }),
	update: {
		ClickedExport: ($) => (isPending($.props.outcome, "export") ? $.model : $.emit(DangerZoneEvents.RequestedExport())),
		ClickedTransfer: ($) => $.evolve({ dialog: "transfer", owner: null, tried: false }),
		ClickedDelete: ($) => $.evolve({ dialog: "delete", typed: "", tried: false }).run(HtmlCommand.focus(ConfirmInput, silent)),
		ClosedDialog: ($) => $.evolve({ dialog: "none" }),
		PickedOwner: ($, { owner }) => $.evolve({ owner: owner === "" ? null : owner }),
		UpdatedTyped: ($, { typed }) => $.evolve({ typed }),
		ConfirmedTransfer: ($) =>
			$.model.owner === null ? $.evolve({ tried: true }) : $.evolve({ dialog: "none" }).emit(DangerZoneEvents.RequestedTransfer({ owner: $.model.owner })),
		ConfirmedDelete: ($) =>
			!confirmsName($.model.typed, $.props.workspace)
				? $.evolve({ tried: true }).run(HtmlCommand.focus(ConfirmInput, silent))
				: $.evolve({ dialog: "none" }).emit(DangerZoneEvents.RequestedDelete()),
	},
	view: (h, model) => {
		const props = h.props
		const exportAnswer = outcomeOf(props.outcome, "export")
		const transfer = outcomeOf(props.outcome, "transfer")
		const del = outcomeOf(props.outcome, "delete")
		const refused = [exportAnswer, transfer, del].find((o) => o?._tag === "Refused")
		const newOwner = props.admins.find((a) => a.id === model.owner)
		const typedProblem = model.tried && !confirmsName(model.typed, props.workspace) ? `Type ${props.workspace} exactly to confirm.` : undefined
		return h.div.children(
			SettingsBody(h, {
				headingLevel: props.headingLevel ?? 1,
				title: "Advanced",
				lead: "Export, transfer or delete this workspace.",
				children: [
					refused?._tag === "Refused" && FormAlert(h, { tone: "danger", text: refused.reason }),
					exportAnswer?._tag === "Accepted" && FormAlert(h, { tone: "success", text: `Your export is being prepared. We’ll email a download link to ${props.email}.` }),
					transfer?._tag === "Accepted" && FormAlert(h, { tone: "success", text: "Ownership transferred. You’re now an admin." }),
					SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
						title: "Danger zone",
						card: false,
						children: [h.div.attrs(sx(settingsStyles.card, styles.card)).children(
							h.div.attrs(sx(styles.row)).children(
								h.div.attrs(sx(styles.text)).children(
									h.p.attrs(sx(styles.title)).children("Export data"),
									h.p.attrs(sx(styles.sub)).children("A ZIP of every project, task, comment and file, as CSV and JSON. Large workspaces take a few minutes."),
								),
								Button(h).attr("aria-disabled", isPending(exportAnswer) ? "true" : undefined).on("click", DangerZoneMessage.ClickedExport()).children(isPending(exportAnswer) ? "Starting export…" : "Export"),
							),
							h.div.attrs(sx(styles.row, styles.rowBorder)).children(
								h.div.attrs(sx(styles.text)).children(
									h.p.attrs(sx(styles.title)).children("Transfer ownership"),
									h.p.attrs(sx(styles.sub)).children("Make another admin the owner. They control billing and can delete the workspace."),
								),
								Button(h, { tone: "danger", emphasis: "outline" })
									.disabled(props.admins.length === 0)
									.attr("aria-disabled", isPending(transfer) ? "true" : undefined)
									.on("click", DangerZoneMessage.ClickedTransfer())
									.children(isPending(transfer) ? "Transferring…" : "Transfer"),
							),
							h.div.attrs(sx(styles.row, styles.rowBorder)).children(
								h.div.attrs(sx(styles.text)).children(
									h.p.attrs(sx(styles.title)).children("Delete workspace"),
									h.p.attrs(sx(styles.sub)).children("Delete the workspace and everything in it, for everyone. This can’t be undone."),
								),
								Button(h, { tone: "danger" }).attr("aria-disabled", isPending(del) ? "true" : undefined).on("click", DangerZoneMessage.ClickedDelete()).children(isPending(del) ? "Deleting…" : "Delete workspace"),
							),
						)],
					}),
				],
			}),
			Dialog(h, {
				key: "danger-transfer",
				open: model.dialog === "transfer",
				title: "Transfer ownership",
				description: "You’ll stay in the workspace as an admin.",
				onOpenChange: () => DangerZoneMessage.ClosedDialog(),
				children: [
					DialogBody(h, [h.div.attrs(sx(styles.form)).children(
						FormField(h, { id: "danger-owner", label: "New owner", ...errorOf(model.tried && model.owner === null ? "Choose who takes over." : undefined) }, (attrs) =>
							Select(h).attrs({ ...attrs, name: "owner" }).on("change", ({ value }) => DangerZoneMessage.PickedOwner({ owner: value })).children(
								h.option.attrs({ value: "", selected: model.owner === null ? "" : undefined }).children("Choose an admin"),
								props.admins.map((a) => h.option.key(a.id).attrs({ value: a.id, selected: a.id === model.owner ? "" : undefined }).children(`${a.name} (${a.email})`)),
							),
						),
					)]),
				],
				footer: [
					Button(h).on("click", DangerZoneMessage.ClosedDialog()).children("Cancel"),
					Button(h, { tone: "danger" }).on("click", DangerZoneMessage.ConfirmedTransfer()).children(newOwner === undefined ? "Transfer" : `Make ${newOwner.name} owner`),
				],
			}),
			Dialog(h, {
				key: "danger-delete",
				open: model.dialog === "delete",
				alert: true,
				title: `Delete ${props.workspace}?`,
				onOpenChange: () => DangerZoneMessage.ClosedDialog(),
				onSubmit: DangerZoneMessage.ConfirmedDelete(),
				children: DialogBody(h, [h.div.attrs(sx(styles.form)).children(
					h.p.attrs(sx(styles.lost)).children(`This deletes ${props.contents}, for everyone. Billing stops today. It can’t be undone.`),
					FormField(h, { id: "danger-confirm", label: `Type ${props.workspace} to confirm`, ...errorOf(typedProblem) }, (attrs) =>
						Input(h, { invalid: typedProblem !== undefined })
							.ref(ConfirmInput)
							.attrs({ ...attrs, name: "confirm", autocomplete: "off", spellcheck: "false" })
							.value(model.typed)
							.on("input", ({ value }) => DangerZoneMessage.UpdatedTyped({ typed: value })),
					),
				)]),
				footer: [
					Button(h).on("click", DangerZoneMessage.ClosedDialog()).children("Cancel"),
					Button(h, { tone: "danger", type: "submit" }).disabled(!confirmsName(model.typed, props.workspace)).children("Delete forever"),
				],
			}),
		)
	},
})
