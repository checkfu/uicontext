import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { ToastProvider, showToast } from "../../../../native/Toast.ts"
import { type AddressField, addressLines, addressProblems, countryName, countryOf, emptyAddress, normalizePostal } from "../../domain/Shop.ts"
import { Address, type SavedAddress } from "../../domain/Store.ts"
import { ListAddresses } from "../../queries/ListAddresses.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { DeleteAddress, SaveAddress } from "../../writes.ts"

// The shopper's saved addresses on a phone, the default first. A row opens it in a sheet to edit,
// make it the default or delete; Add address opens the same sheet empty. Save checks every field
// first and says what's missing beside it.

const Editing = Schema.Struct({
	/** null for a new address */
	id: Schema.NullOr(Schema.String),
	label: Schema.String,
	address: Address,
	isDefault: Schema.Boolean,
	/** shown once Save is pressed, then kept current as the fields change */
	checked: Schema.Boolean,
	busy: Schema.Boolean,
	problem: Schema.NullOr(Schema.String),
})
type Editing = typeof Editing.Type

const AddressesMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedAdd: {},
	PressedAddress: { id: Schema.String },
	ChangedLabel: { value: Schema.String },
	ChangedField: { field: Schema.String, value: Schema.String },
	ToggledDefault: { on: Schema.Boolean },
	PressedSave: {},
	Saved: { label: Schema.String, added: Schema.Boolean },
	Failed: { reason: Schema.String },
	PressedDelete: {},
	Deleted: { label: Schema.String },
	Closed: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.md, paddingBottom: t.space.xxl * 2 },
	card: { gap: t.space.xs, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	cardPressed: { backgroundColor: t.color.hover },
	top: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	label: { ...t.type.body, flex: 1, color: t.color.fg, fontWeight: t.weight.semibold },
	lines: { ...t.type.body, color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
	actions: { flexDirection: "row", gap: t.space.md, justifyContent: "flex-end" },
} as const))

/** The address's fields, named as its country names them: State and ZIP code in the US. */
const fieldsFor = (country: string): ReadonlyArray<{ readonly key: AddressField | "line2"; readonly label: string; readonly optional?: boolean }> => {
	const rules = countryOf(country)
	return [
		{ key: "name", label: "Full name" },
		{ key: "line1", label: "Address" },
		{ key: "line2", label: "Apartment, suite", optional: true },
		{ key: "city", label: "City" },
		...(rules.region === null ? [] : [{ key: "region" as const, label: rules.region.label }]),
		...(rules.postal === null ? [] : [{ key: "postal" as const, label: rules.postal.label }]),
		{ key: "phone", label: "Phone", optional: true },
	]
}

const editingOf = (saved: SavedAddress | null, first: boolean): Editing => ({
	id: saved?.id ?? null,
	label: saved?.label ?? "",
	address: saved?.address ?? emptyAddress(),
	isDefault: saved?.isDefault ?? first,
	checked: false,
	busy: false,
	problem: null,
})

export const AddressesScreen = Native.component({
	name: "AddressesScreen",
	props: Schema.Struct({}),
	model: Schema.Struct({ editing: Schema.NullOr(Editing) }),
	message: AddressesMessage,
	reads: { theme: themeSource },
	queries: { addresses: { query: ListAddresses, args: () => ({}) } },
}).make({
	init: () => ({ editing: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadStore.make()),
		PressedAdd: ($) => $.evolve({ editing: editingOf(null, AsyncResult.getOrElse($.queries.addresses, () => []).length === 0) }),
		PressedAddress: ($, { id }) => {
			const saved = AsyncResult.getOrElse($.queries.addresses, () => []).find((a) => a.id === id)
			return saved === undefined ? $.model : $.evolve({ editing: editingOf(saved, false) })
		},
		ChangedLabel: ($, { value }) => $.evolve({ editing: (e) => (e === null ? e : { ...e, label: value }) }),
		ChangedField: ($, { field, value }) => $.evolve({ editing: (e) => (e === null ? e : { ...e, address: { ...e.address, [field]: value } }) }),
		ToggledDefault: ($, { on }) => $.evolve({ editing: (e) => (e === null ? e : { ...e, isDefault: on }) }),
		PressedSave: ($) => {
			const e = $.model.editing
			if (e === null || e.busy) return $.model
			if (Object.keys(addressProblems(e.address)).length > 0) return $.evolve({ editing: { ...e, checked: true } })
			const address = { ...e.address, postal: normalizePostal(e.address.country, e.address.postal) }
			return $.evolve({ editing: { ...e, checked: true, busy: true, problem: null } }).run(
				SaveAddress.make({ id: e.id, label: e.label, address, isDefault: e.isDefault }).pipe(Command.match({
					onSuccess: (saved) => AddressesMessage.Saved({ label: saved.label, added: e.id === null }),
					onFailure: (error) => AddressesMessage.Failed({ reason: error.reason }),
				})),
			)
		},
		Saved: ($, { label, added }) =>
			$.evolve({ editing: null }).send(ToastProvider, showToast({ id: `address:${label}`, title: added ? `Added ${label}` : `Saved ${label}`, variant: "success" })),
		Failed: ($, { reason }) => $.evolve({ editing: (e) => (e === null ? e : { ...e, busy: false, problem: reason }) }),
		PressedDelete: ($) => {
			const e = $.model.editing
			if (e === null || e.id === null || e.busy) return $.model
			return $.evolve({ editing: { ...e, busy: true } }).run(DeleteAddress.make({ id: e.id }).pipe(Command.map(() => AddressesMessage.Deleted({ label: e.label || "Address" }))))
		},
		Deleted: ($, { label }) => $.evolve({ editing: null }).send(ToastProvider, showToast({ id: `address-deleted:${label}`, title: `Deleted ${label}`, variant: "success" })),
		Closed: ($) => $.evolve({ editing: null }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		if (!AsyncResult.isSuccess(h.queries.addresses)) return h.view.style(s.screen).children(QueryView(h, h.queries.addresses, { label: "Loading addresses", fill: true, retry: AddressesMessage.PressedRetry(), ready: () => null }))
		const addresses = [...AsyncResult.getOrElse(h.queries.addresses, () => [])].sort((a, b) => Number(b.isDefault) - Number(a.isDefault))

		const card = (a: SavedAddress) => {
			const lines = addressLines(a.address)
			return Pressable(h, { onPress: AddressesMessage.PressedAddress({ id: a.id }), props: { ...pressFeedback(s.cardPressed) } })
				.key(a.id)
				.style(s.card)
				.prop("role", "button")
				.prop("accessibilityLabel", [a.label, a.isDefault ? "Default" : undefined, ...lines].filter((x) => x !== undefined).join(". "))
				.prop("testID", `address-${a.id}`)
				.children(
					h.view.style(s.top).children(
						h.text.style(s.label).prop("numberOfLines", 1).children(a.label),
						a.isDefault && Badge(h, { label: "Default", tone: "info", size: "sm" }),
					),
					h.text.style(s.lines).children(lines.join("\n")),
				)
		}

		const sheet = (e: Editing) => {
			const problems = e.checked ? addressProblems(e.address) : {}
			return Sheet(h, {
				key: `edit:${e.id ?? "new"}`,
				open: true,
				title: e.id === null ? "Add address" : "Edit address",
				onOpenChange: (open) => (open ? undefined : AddressesMessage.Closed()),
				children: [
					TextField(h, { key: "label", label: "Name it", value: e.label, placeholder: "Home, Work", optional: true, onChange: (value) => AddressesMessage.ChangedLabel({ value }), testID: "address-label" }),
					h.text.key("country").style(s.meta).children(`In ${countryName(e.address.country)}`),
					...fieldsFor(e.address.country).map((f) =>
						TextField(h, {
							key: f.key,
							label: f.label,
							value: e.address[f.key],
							onChange: (value) => AddressesMessage.ChangedField({ field: f.key, value }),
							returnKey: "next",
							testID: `address-${f.key}`,
							...(f.optional === true ? { optional: true } : {}),
							...(f.key !== "line2" && problems[f.key] !== undefined ? { error: problems[f.key]! } : {}),
						})),
					Switch(h, { key: "default", checked: e.isDefault, label: "Use as my default", onToggle: (on) => AddressesMessage.ToggledDefault({ on }), testID: "address-default" }),
					e.problem !== null && h.text.key("problem").style(s.error).prop("role", "alert").children(e.problem),
					h.view.key("actions").style(s.actions).children(
						e.id !== null && Button(h, { label: "Delete", tone: "danger", emphasis: "ghost", disabled: e.busy, onPress: AddressesMessage.PressedDelete(), testID: "address-delete" }),
						Button(h, { label: "Save", tone: "accent", busy: e.busy, busyLabel: "Saving…", onPress: AddressesMessage.PressedSave(), testID: "address-save" }),
					),
				],
			})
		}

		return h.view.style(s.screen).children(
			addresses.length === 0
				? EmptyState(h, { title: "No saved addresses", hint: "Save one to check out faster.", actions: Button(h, { label: "Add address", tone: "accent", onPress: AddressesMessage.PressedAdd(), testID: "address-add" }) })
				: h.scroll.style(s.screen).contentContainerStyle(s.content).children(
					...addresses.map(card),
					h.view.key("add").children(Button(h, { label: "Add address", onPress: AddressesMessage.PressedAdd(), testID: "address-add" })),
				),
			model.editing !== null && h.view.children(sheet(model.editing)),
		)
	},
})
