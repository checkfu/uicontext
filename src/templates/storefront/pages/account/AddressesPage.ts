import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../Button.ts"
import { Checkbox } from "../../../../Checkbox.ts"
import { Dialog } from "../../../../Dialog.ts"
import { FormField, Input } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { Skeleton, SkeletonGroup } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke } from "../../../../tokens.stylex.ts"
import { AccountFrame, Pill } from "../../components/Account.ts"
import { AddressFields } from "../../components/AddressFields.ts"
import { type AddressField, addressLines, addressProblems, emptyAddress, normalizePostal } from "../../domain/Shop.ts"
import { AccountTag, Address, type SavedAddress } from "../../domain/Store.ts"
import { ListAddresses } from "../../queries/ListAddresses.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { Store, StoreLive } from "../../services/Store.ts"
import { RowMenu } from "../../../shared/RowMenu.ts"
import { localeSource } from "../../../../Locale.ts"

// `/account/addresses`: where the shopper ships, with one default that checkout offers first. Add and
// edit in a dialog whose fields follow the country; deleting asks first, and the default passes to
// the next address when it goes.

export const AddressesPageMessage = UiSchema.TaggedEnum({
	ClickedRetry: {},
	ClickedAdd: {},
	ClickedEdit: { id: Schema.String },
	ClickedClose: {},
	UpdatedLabel: { label: Schema.String },
	UpdatedField: { field: Schema.String, value: Schema.String },
	PickedCountry: { country: Schema.String },
	ToggledDefault: { checked: Schema.Boolean },
	SubmittedAddress: {},
	ClickedMakeDefault: { id: Schema.String },
	ClickedDelete: { id: Schema.String },
	ClickedCancelDelete: {},
	ClickedConfirmDelete: {},
	SucceededSave: {},
	FailedSave: { reason: Schema.String },
})

const Draft = Schema.Struct({ id: Schema.NullOr(Schema.String), label: Schema.String, address: Address, isDefault: Schema.Boolean })

export class SaveAddress extends Command.Service<SaveAddress>()("store/SaveAddress", {
	args: { change: Schema.Union([Schema.TaggedStruct("Save", { draft: Draft }), Schema.TaggedStruct("Delete", { id: Schema.String })]) },
	success: AddressesPageMessage,
	mode: "queue",
	invalidates: () => [AccountTag],
}) {
	static readonly layer = this.toLayer(Store.useSync((store) => ({ change }) =>
		(change._tag === "Save" ? Effect.asVoid(store.saveAddress(change.draft)) : store.deleteAddress(change.id)).pipe(Effect.match({
			onSuccess: () => AddressesPageMessage.SucceededSave(),
			onFailure: (error) => AddressesPageMessage.FailedSave({ reason: "reason" in error ? error.reason : "Couldn’t save the address." }),
		}))))
}

const styles = stylex.create({
	top: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: space.md, flexWrap: "wrap" },
	subtitle: { margin: 0, fontSize: font.lg, fontWeight: 600 },
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@container (max-width: 640px)": "minmax(0, 1fr)" }, gap: space.lg },
	card: { display: "grid", gap: space.md, alignContent: "space-between", padding: space.xl, borderRadius: `calc(${corner.card} + 4px)`, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel, minBlockSize: 180 },
	cardHead: { display: "flex", alignItems: "center", gap: space.md, justifyContent: "space-between" },
	label: { margin: 0, fontWeight: 600 },
	lines: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.6, whiteSpace: "pre-line", overflowWrap: "anywhere" },
	actions: { display: "flex", gap: space.xs, flexWrap: "wrap", marginInlineStart: -8 },
	body: { display: "grid", gap: space.xl, paddingInline: space.xxl, paddingBlock: space.xl, maxBlockSize: "60dvh", overflowY: "auto", overscrollBehavior: "contain" },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	loading: { display: "grid", gap: space.lg, gridTemplateColumns: "repeat(2, minmax(0, 1fr))" },
	box: { blockSize: 180, borderRadius: `calc(${corner.card} + 4px)` },
})

const AddressesModel = Schema.Struct({
	draft: Schema.NullOr(Draft),
	tried: Schema.Boolean,
	busy: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
	deleting: Schema.NullOr(Schema.String),
})

export const AddressesPageNoDeps = Html.component({
	name: "AddressesPage",
	props: Schema.Struct({}),
	model: AddressesModel,
	message: AddressesPageMessage,
	reads: { locale: localeSource },
	queries: { addresses: { query: ListAddresses, args: () => ({}) } },
	restore: (model) => ({ ...model, busy: false, deleting: null }),
}).make({
	init: () => ({ draft: null, tried: false, busy: false, error: null, deleting: null }),
	update: {
		ClickedAdd: ($) => $.evolve({ draft: { id: null, label: "", address: emptyAddress("US"), isDefault: false }, tried: false, error: null }),
		ClickedEdit: ($, { id }) => {
			const saved = AsyncResult.getOrElse($.queries.addresses, () => []).find((a) => a.id === id)
			return saved === undefined ? $.model : $.evolve({ draft: { id, label: saved.label, address: saved.address, isDefault: saved.isDefault }, tried: false, error: null })
		},
		ClickedClose: ($) => ($.model.busy ? $.model : $.evolve({ draft: null })),
		UpdatedLabel: ($, { label }) => $.evolve({ draft: (d) => (d === null ? d : { ...d, label }) }),
		UpdatedField: ($, { field, value }) => $.evolve({ draft: (d) => (d === null ? d : { ...d, address: { ...d.address, [field]: value } }) }),
		PickedCountry: ($, { country }) => $.evolve({ draft: (d) => (d === null ? d : { ...d, address: { ...d.address, country, region: "", postal: "" } }) }),
		ToggledDefault: ($, { checked }) => $.evolve({ draft: (d) => (d === null ? d : { ...d, isDefault: checked }) }),
		SubmittedAddress: ($) => {
			const d = $.model.draft
			if (d === null || $.model.busy) return $.model
			if (Object.keys(addressProblems(d.address)).length > 0) return $.evolve({ tried: true })
			const address = { ...d.address, name: d.address.name.trim(), postal: normalizePostal(d.address.country, d.address.postal) }
			return $.evolve({ busy: true, error: null }).run(SaveAddress.make({ change: { _tag: "Save", draft: { ...d, address } } }).pipe(Command.afterRefetch("3 seconds")))
		},
		ClickedMakeDefault: ($, { id }) => {
			const saved = AsyncResult.getOrElse($.queries.addresses, () => []).find((a) => a.id === id)
			return saved === undefined ? $.model : $.run(SaveAddress.make({ change: { _tag: "Save", draft: { ...saved, isDefault: true } } }))
		},
		ClickedDelete: ($, { id }) => $.evolve({ deleting: id }),
		ClickedCancelDelete: ($) => $.evolve({ deleting: null }),
		ClickedConfirmDelete: ($) => ($.model.deleting === null ? $.model : $.evolve({ deleting: null }).run(SaveAddress.make({ change: { _tag: "Delete", id: $.model.deleting } }))),
		SucceededSave: ($) => $.evolve({ busy: false, draft: null }),
		FailedSave: ($, { reason }) => $.evolve({ busy: false, error: reason }),
		ClickedRetry: ($) => $.run(ReloadStore.make()),
	},
	view: (h, model) => {
		const addresses = AsyncResult.getOrElse(h.queries.addresses, () => [] as ReadonlyArray<SavedAddress>)
		const deleting = addresses.find((a) => a.id === model.deleting)
		const draft = model.draft
		const problems = draft === null ? {} : addressProblems(draft.address)
		// errors show after Save, then follow the typing
		const errors: Partial<Record<AddressField, string>> = model.tried ? problems : {}
		return AccountFrame(h, "addresses",
			h.div.key("top").attrs(sx(styles.top)).children(
				h.h2.attrs(sx(styles.subtitle)).children("Addresses"),
				Button(h, {}).attrs({ "data-add-address": "" }).on("click", AddressesPageMessage.ClickedAdd()).children("Add address"),
			),
			QueryView(h, h.queries.addresses, {
				label: "Loading addresses",
				fill: true,
				loading: () => SkeletonGroup(h, { label: "Loading addresses" }).children(h.div.attrs(sx(styles.loading)).children(Skeleton(h, { style: styles.box }), Skeleton(h, { style: styles.box }))),
				isEmpty: (list) => list.length === 0,
				empty: () => EmptyState(h, { heading: "h3", title: "No saved addresses", hint: "Save one to check out faster next time.", actions: [Button(h, { tone: "primary" }).on("click", AddressesPageMessage.ClickedAdd()).children("Add address")] }),
				copy: { Unreachable: "Couldn’t load your addresses." },
				retry: AddressesPageMessage.ClickedRetry(),
				ready: () => h.ul.key("list").attrs({ "aria-label": "Saved addresses", ...sx(styles.list) }).children(addresses.map((a) =>
						h.li.key(a.id).attrs(sx(styles.card)).children(
							h.div.children(
								h.div.attrs(sx(styles.cardHead)).children(h.p.attrs(sx(styles.label)).children(a.label), a.isDefault && Pill(h, "Default", "neutral")),
								h.p.attrs(sx(styles.lines)).children(addressLines(a.address).join("\n")),
							),
							h.div.attrs(sx(styles.actions)).children(
								Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Edit ${a.label}` }).on("click", AddressesPageMessage.ClickedEdit({ id: a.id })).children("Edit"),
								!a.isDefault && Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Make ${a.label} the default` }).on("click", AddressesPageMessage.ClickedMakeDefault({ id: a.id })).children("Make default"),
								RowMenu(h, { key: `menu-${a.id}`, label: `More for ${a.label}`, items: [{ value: "delete", label: "Delete", tone: "danger" }], picked: () => AddressesPageMessage.ClickedDelete({ id: a.id }) }),
							),
						))),
			}),
			Dialog(h, {
				key: "address", open: draft !== null, onOpenChange: () => AddressesPageMessage.ClickedClose(),
				title: draft === null || draft.id === null ? "Add an address" : "Edit address",
				onSubmit: AddressesPageMessage.SubmittedAddress(),
				children: draft === null ? [] : [h.div.attrs(sx(styles.body)).children(
						FormField(h, { id: "address-label", label: "Name this address", optional: true, description: "Home, Studio, Mum’s" }, (attrs) =>
							Input(h).attrs({ ...attrs, autocomplete: "off" }).value(draft.label).on("input", ({ value }) => AddressesPageMessage.UpdatedLabel({ label: value }))),
						AddressFields(h, {
							id: "address", address: draft.address, errors,
							onInput: (field, value) => AddressesPageMessage.UpdatedField({ field, value }),
							onCountry: (country) => AddressesPageMessage.PickedCountry({ country }),
						}),
						Checkbox(h, { key: "default", checked: draft.isDefault, label: "Use as my default address", onToggle: (checked) => AddressesPageMessage.ToggledDefault({ checked }) }),
						model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error),
					)],
					footer: [
						Button(h, {}).on("click", AddressesPageMessage.ClickedClose()).children("Cancel"),
						Button(h, { tone: "primary", type: "submit" }).attrs({ "aria-disabled": model.busy ? "true" : undefined }).children(model.busy ? "Saving…" : "Save address"),
					],
			}),
			Dialog(h, {
				key: "delete", open: deleting !== undefined, alert: true, size: "sm", title: `Delete ${deleting?.label ?? "this address"}?`, onOpenChange: () => AddressesPageMessage.ClickedCancelDelete(),
				children: [],
				footer: [
					Button(h, {}).on("click", AddressesPageMessage.ClickedCancelDelete()).children("Keep it"),
					Button(h, { tone: "danger" }).on("click", AddressesPageMessage.ClickedConfirmDelete()).children("Delete"),
				],
			}),
		)
	},
})

export const AddressesPage = AddressesPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListAddresses.layer, SaveAddress.layer).pipe(Layer.provide(StoreLive))))
