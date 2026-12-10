import { Image } from "@effect/ui-native/kit/Image"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeRead } from "../../../../locale/labels.ts"
import { BarButtons } from "../../../../native/BarActions.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { FilePicker } from "../../../../native/FilePicker.ts"
import { PickedFile } from "../../../../FilePicker.core.ts"
import { Icon } from "../../../../native/Icon.ts"
import { NumberInput } from "../../../../native/NumberInput.ts"
import { Combobox } from "../../../../native/Picker.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TagInput } from "../../../../native/TagInput.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import {
	basePrice,
	blankDraft,
	changedFields,
	draftOf,
	kindLabels,
	pricing,
	productStatuses,
	withColors,
	withCost,
	withSizes,
	withText,
	withVariant,
} from "../../domain/Products.ts"
import { count, money, palette, parseMoney } from "../../domain/Shop.ts"
import { Kind, ProductDraft, ProductStatus } from "../../domain/Store.ts"
import { GetAdminProduct } from "../../queries/GetAdminProduct.ts"
import { isMissing, ReloadStore } from "../../queries/ReloadStore.ts"
import { StoreRoute } from "../../routes.ts"
import { SaveProduct } from "../../writes.ts"

// One product for the merchant on a phone, as the browser's editor: title, description, type and
// tags; the price for every variant with the cost and margin; sizes and colors that build the
// variants, each with its price, stock and whether it's for sale; and the search listing. Edits stay
// a draft until Save; Discard goes back to what's saved. Both sit in the bar, live while there's a change. Pictures come from the phone's photos
// through the app's picker; the first is the cover.

const Text = Schema.Literals(["title", "handle", "description", "seoTitle", "seoDescription"])

const ProductMessage = UiSchema.TaggedEnum({
	TypedText: { field: Text, value: Schema.String },
	PickedStatus: { status: Schema.String },
	PickedKind: { kind: Schema.String },
	ChangedTags: { tags: Schema.Array(Schema.String) },
	ChangedSizes: { tags: Schema.Array(Schema.String) },
	ChangedColors: { tags: Schema.Array(Schema.String) },
	TypedBasePrice: { text: Schema.String },
	PressedApplyPrice: {},
	TypedCost: { text: Schema.String },
	TypedVariantPrice: { index: Schema.Number, text: Schema.String },
	PickedVariantStock: { index: Schema.Number, stock: Schema.Number },
	ToggledOffered: { index: Schema.Number, offered: Schema.Boolean },
	PickedPhotos: { files: Schema.Array(PickedFile) },
	PressedRemoveMedia: { id: Schema.String },
	PressedCoverMedia: { id: Schema.String },
	PressedSave: {},
	PressedDiscard: {},
	Saved: { id: Schema.String },
	Refused: { reason: Schema.String },
	PressedRetry: {},
})
type ProductMessage = typeof ProductMessage.Type

const noGlyph = { _tag: "Text", text: "" } as const
const kindOptions = Kind.literals.map((k) => ({ value: k, label: kindLabels[k], glyph: noGlyph }))

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { padding: t.space.lg, gap: t.space.lg, paddingBottom: t.space.xxl, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	cardTitle: { ...t.type.cardTitle, color: t.color.fg },
	hint: { ...t.type.meta, color: t.color.muted },
	field: { gap: t.space.xs },
	fieldLabel: { ...t.type.control, color: t.color.fg },
	control: { minHeight: t.density.control, justifyContent: "center", borderWidth: t.stroke.control, borderColor: t.color.controlLine, borderRadius: t.corner.control, backgroundColor: t.color.panel },
	row: { flexDirection: "row", alignItems: "flex-end", gap: t.space.sm },
	grow: { flex: 1, minWidth: 0 },
	sums: { flexDirection: "row", gap: t.space.xl },
	sum: { ...t.type.body, color: t.color.muted },
	strong: { color: t.color.fg, fontWeight: t.weight.semibold, fontVariant: ["tabular-nums"] },
	variant: { gap: t.space.sm, paddingTop: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	variantHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md },
	variantName: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium, flex: 1 },
	tiles: { flexDirection: "row", flexWrap: "wrap", gap: t.space.md },
	tile: { width: 96, gap: t.space.xs },
	photo: { width: 96, height: 96, borderRadius: t.corner.control, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	cover: { position: "absolute", bottom: t.space.xs, start: t.space.xs, paddingHorizontal: t.space.xs, borderRadius: t.corner.tag, backgroundColor: "rgba(0,0,0,0.6)", overflow: "hidden", fontSize: t.font.xs, fontWeight: t.weight.semibold, color: "#ffffff" },
	// a round mark on the picture's corner, inside a full touch target
	remove: { position: "absolute", top: 0, end: 0, width: t.density.control, height: t.density.control, alignItems: "flex-end", padding: t.space.xs },
	mark: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.55)" },
	markPressed: { opacity: 0.7 },
	snippet: { gap: t.space.xxs, padding: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.app },
	snippetUrl: { ...t.type.meta, color: t.color.success },
	snippetTitle: { ...t.type.body, color: t.color.accent, fontWeight: t.weight.medium },
	error: { ...t.type.meta, color: t.color.danger },
	status: { ...t.type.meta, color: t.color.muted },
} as const))

export const AdminProductScreen = Native.component({
	name: "AdminProductScreen",
	props: Schema.Struct({ id: Schema.NullOr(Schema.String) }),
	model: Schema.Struct({ draft: Schema.NullOr(ProductDraft), basePrice: Schema.String, saving: Schema.Boolean, error: Schema.NullOr(Schema.String), saved: Schema.Boolean }),
	message: ProductMessage,
	reads: { theme: themeSource },
	queries: { product: { query: GetAdminProduct, args: ({ props }) => (props.id === null ? undefined : { id: props.id }) } },
}).make({
	init: ($) => ({ draft: $.props.id === null ? blankDraft : null, basePrice: "", saving: false, error: null, saved: false }),
	update: ($, message) => {
		const isNew = $.props.id === null
		const saved = isNew ? blankDraft : AsyncResult.isSuccess($.queries.product) ? draftOf($.queries.product.value) : undefined
		const current = $.model.draft ?? saved
		if (current === undefined) return $.model
		const edit = (f: (d: ProductDraft) => ProductDraft) => $.evolve({ draft: f(current), error: null, saved: false })
		const base = basePrice(current, $.model.basePrice)
		return ProductMessage.match(message, {
			TypedText: ({ field, value }) => edit((d) => withText(d, field, value, isNew)),
			PickedStatus: ({ status }) => (Schema.is(ProductStatus)(status) ? edit((d) => ({ ...d, status })) : $.model),
			PickedKind: ({ kind }) => (Schema.is(Kind)(kind) ? edit((d) => ({ ...d, kind })) : $.model),
			ChangedTags: ({ tags }) => edit((d) => ({ ...d, tags })),
			ChangedSizes: ({ tags }) => edit((d) => withSizes(d, tags, base)),
			ChangedColors: ({ tags }) => edit((d) => withColors(d, tags, base)),
			TypedBasePrice: ({ text }) => $.evolve({ basePrice: text }),
			PressedApplyPrice: () => {
				const price = parseMoney($.model.basePrice)
				return price === null || price <= 0 ? $.evolve({ error: "Enter a price like 48 or 48.50 to apply it to every variant." })
					: edit((d) => ({ ...d, variants: d.variants.map((v) => ({ ...v, price })) }))
			},
			TypedCost: ({ text }) => edit((d) => withCost(d, text)),
			TypedVariantPrice: ({ index, text }) => edit((d) => withVariant(d, index, "price", text)),
			PickedVariantStock: ({ index, stock }) => edit((d) => withVariant(d, index, "stock", String(stock))),
			ToggledOffered: ({ index, offered }) => edit((d) => ({ ...d, variants: d.variants.map((v, i) => (i === index ? { ...v, offered } : v)) })),
			// the sample keeps the photo where it is; your app uploads it and keeps the address it gets back
			PickedPhotos: ({ files }) => edit((d) => ({
				...d,
				media: [...d.media, ...files.filter((f) => !d.media.some((m) => m.id === `m-${f.id}`)).map((f) => ({ id: `m-${f.id}`, url: f.uri, alt: f.name.replace(/\.[a-z0-9]+$/iu, "").replaceAll(/[-_]+/gu, " ") }))],
			})),
			PressedRemoveMedia: ({ id }) => edit((d) => ({ ...d, media: d.media.filter((m) => m.id !== id) })),
			PressedCoverMedia: ({ id }) => edit((d) => ({ ...d, media: [...d.media.filter((m) => m.id === id), ...d.media.filter((m) => m.id !== id)] })),
			PressedSave: () => {
				if ($.model.saving || $.model.draft === null) return $.model
				if ($.model.draft.title.trim() === "") return $.evolve({ error: "Give the product a title." })
				return $.evolve({ saving: true, error: null }).run(SaveProduct.make({ id: $.props.id, draft: $.model.draft }).pipe(Command.match({
					onSuccess: (p) => ProductMessage.Saved({ id: p.id }),
					onFailure: ({ reason }) => ProductMessage.Refused({ reason }),
				}), Command.afterRefetch("3 seconds")))
			},
			PressedDiscard: () => $.evolve({ draft: isNew ? blankDraft : null, basePrice: "", error: null }),
			Saved: ({ id }) => {
				const step = $.evolve({ saving: false, draft: null, saved: true }).send(ToastProvider, showToast({ id: `saved:${id}`, title: isNew ? "Product added" : "Product saved", variant: "success" }))
				return isNew ? step.run(Router.replace(StoreRoute, StoreRoute.ProductEditor({ params: { id } })).pipe(Command.asNoop)) : step
			},
			Refused: ({ reason }) => $.evolve({ saving: false, error: reason }),
			PressedRetry: () => $.run(ReloadStore.make()),
		})
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = localeRead(h)?.locale ?? "en-US"
		const isNew = h.props.id === null
		const result = h.queries.product
		const saved = isNew ? blankDraft : AsyncResult.isSuccess(result) ? draftOf(result.value) : undefined
		if (saved === undefined) {
			return h.view.style(s.screen).children(isMissing(result)
				? EmptyState(h, { title: "This product doesn’t exist", hint: "It may have been deleted." })
				: QueryView(h, result, { label: "Loading the product", fill: true, retry: ProductMessage.PressedRetry(), ready: () => null }))
		}
		const d = model.draft ?? saved
		const n = changedFields(d, saved)
		const dirty = isNew ? n > 0 : model.draft !== null && n > 0
		const p = pricing(d)
		const card = (key: string, title: string, ...children: ReadonlyArray<Native.NoTextInput<ProductMessage, unknown> | false | null>) =>
			h.view.key(key).style(s.card).children(h.text.style(s.cardTitle).prop("role", "heading").children(title), ...children)
		const text = (field: typeof Text.Type) => (value: string) => ProductMessage.TypedText({ field, value })
		const variantName = (i: number) => [d.variants[i]?.color, d.variants[i]?.size].filter(Boolean).join(" / ") || "Default"
		const status = model.saving ? "Saving…" : dirty ? (n === 1 ? "1 unsaved change" : `${n} unsaved changes`) : model.saved ? "Saved" : "No changes"

		// Discard and Save in the bar: they hang on the draft against what's saved, so the view reports them
		const actions = [
			{ id: "discard", label: "Discard", disabled: !dirty || model.saving },
			{ id: "save", label: model.saving ? "Saving…" : isNew ? "Add" : "Save", tone: "primary" as const, disabled: !dirty || model.saving },
		]
		return BarButtons(h, {
			key: "bar",
			props: { actions },
			onEmit: { Pressed: ({ action }) => (action === "save" ? ProductMessage.PressedSave() : ProductMessage.PressedDiscard()) },
			view: () => h.view.style(s.screen).children(
				h.scroll.style(s.scroll).contentContainerStyle(s.content).prop("testID", "product-editor").children(
					h.text.style(s.status).prop("accessibilityLiveRegion", "polite").prop("testID", "product-status-line").children(status),
					SegmentedControl(h, { label: "Status", fullWidth: true, value: d.status, options: productStatuses.map((x) => ({ value: x.value, label: x.label })), onChange: (status) => ProductMessage.PickedStatus({ status }), testID: "product-status" }),
					card("product", "Product",
						TextField(h, { key: "title", label: "Title", required: true, value: d.title, placeholder: "Everyday Crew Tee", autoCapitalize: "words", onChange: text("title"), testID: "product-title" }),
						TextField(h, { key: "description", label: "Description", value: d.description, multiline: true, onChange: text("description"), testID: "product-description" }),
						h.view.style(s.field).children(
							h.text.style(s.fieldLabel).prop("importantForAccessibility", "no").children("Type"),
							h.view.style(s.control).children(Combobox(h, { key: "kind", props: { name: "Type", options: kindOptions, selected: d.kind, empty: { value: "", label: "Choose a type", glyph: noGlyph } }, onEmit: { RequestedChange: ({ value }) => ProductMessage.PickedKind({ kind: value }) } })),
						),
						TagInput(h, { key: "tags", props: { label: "Tags", tags: d.tags, suggestions: ["bestseller", "gift", "new", "limited"], placeholder: "Add a tag" }, onEmit: { RequestedChange: ({ tags }) => ProductMessage.ChangedTags({ tags }) } }),
					),
					card("media", "Pictures",
						h.text.style(s.hint).children(d.media.length === 0 ? "No pictures: the shop draws the product." : "The first is the cover."),
						d.media.length > 0 && h.view.style(s.tiles).prop("role", "list").prop("accessibilityLabel", "Pictures").children(
							...d.media.map((m, i) => h.view.key(m.id).style(s.tile).children(
								h.view.prop("accessible", true).prop("accessibilityLabel", i === 0 ? `${m.alt}, cover` : m.alt).children(
									Image(h, { source: { uri: m.url }, resizeMode: "cover" }).style(s.photo),
									i === 0 && h.text.style(s.cover).prop("importantForAccessibility", "no").children("Cover"),
								),
								Pressable(h, { onPress: ProductMessage.PressedRemoveMedia({ id: m.id }), props: { ...pressFeedback(s.markPressed) } })
									.style(s.remove)
									.prop("role", "button")
									.prop("accessibilityLabel", `Remove ${m.alt}`)
									.children(h.view.style(s.mark).children(Icon(h, "close", { size: 12, color: "#ffffff" }))),
								i > 0 && Button(h, { label: "Make cover", size: "sm", emphasis: "ghost", onPress: ProductMessage.PressedCoverMedia({ id: m.id }) }),
							)),
						),
						FilePicker(h, {
							key: "photos",
							props: { label: "Add photos", from: "photos", accept: ["image/*"], multiple: true },
							onEmit: { Picked: ({ files }) => ProductMessage.PickedPhotos({ files }) },
						}),
					),
					card("pricing", "Pricing",
						h.view.style(s.row).children(
							h.view.style(s.grow).children(TextField(h, {
								key: "base", label: "Price for every variant, $", value: model.basePrice, placeholder: (p.low / 100).toFixed(2), keyboard: "decimal-pad",
								...(p.offered.length > 1 && p.high !== p.low ? { description: `Now ${money(p.low, locale)} to ${money(p.high, locale)}` } : {}),
								onChange: (t) => ProductMessage.TypedBasePrice({ text: t }), testID: "product-price",
							})),
							Button(h, { label: "Apply", onPress: ProductMessage.PressedApplyPrice(), testID: "product-apply-price" }),
						),
						TextField(h, { key: "cost", label: "Cost per item, $", optional: true, description: "Only your team sees it.", value: d.cost === null ? "" : (d.cost / 100).toFixed(2), keyboard: "decimal-pad", onChange: (t) => ProductMessage.TypedCost({ text: t }), testID: "product-cost" }),
						h.view.style(s.sums).prop("accessible", true).prop("accessibilityLabel", `Margin ${p.margin === null ? "unknown" : `${Math.round(p.margin * 100)}%`}, profit ${p.profit === null ? "unknown" : money(p.profit, locale)}`).children(
							h.text.style(s.sum).children("Margin ", h.text.style(s.strong).children(p.margin === null ? "—" : `${Math.round(p.margin * 100)}%`)),
							h.text.style(s.sum).children("Profit ", h.text.style(s.strong).children(p.profit === null ? "—" : money(p.profit, locale))),
						),
					),
					card("variants", "Variants",
						h.text.style(s.hint).children("Each size and color pair is a variant with its own price and stock."),
						TagInput(h, { key: "sizes", props: { label: "Sizes", tags: d.sizes, suggestions: ["XS", "S", "M", "L", "XL", "XXL", "One size"], placeholder: "Add a size" }, onEmit: { RequestedChange: ({ tags }) => ProductMessage.ChangedSizes({ tags }) } }),
						TagInput(h, { key: "colors", props: { label: "Colors", tags: d.colors, suggestions: Object.keys(palette), placeholder: "Add a color" }, onEmit: { RequestedChange: ({ tags }) => ProductMessage.ChangedColors({ tags }) } }),
						...d.variants.map((v, i) => h.view.key(`${v.color ?? ""}:${v.size ?? ""}`).style(s.variant).children(
							h.view.style(s.variantHead).children(
								h.text.style(s.variantName).children(variantName(i)),
								Switch(h, { checked: v.offered, label: "For sale", onToggle: (offered) => ProductMessage.ToggledOffered({ index: i, offered }), testID: `variant-offered-${i}` }),
							),
							v.offered && h.view.style(s.row).children(
								h.view.style(s.grow).children(TextField(h, { key: `price-${i}`, label: "Price, $", value: (v.price / 100).toFixed(2), keyboard: "decimal-pad", onChange: (t) => ProductMessage.TypedVariantPrice({ index: i, text: t }), testID: `variant-price-${i}` })),
								h.view.style(s.grow).children(NumberInput(h, { key: `stock-${i}`, label: "Stock", value: v.stock, min: 0, buttons: true, onChange: (stock) => ProductMessage.PickedVariantStock({ index: i, stock: stock ?? 0 }), testID: `variant-stock-${i}` })),
							),
						)),
						h.text.style(s.hint).children(`${count(p.offered.length, "variant", "variants", locale)} for sale · ${count(p.stock, "unit", "units", locale)} in stock`),
					),
					card("seo", "Search listing",
						h.view.style(s.snippet).prop("importantForAccessibility", "no-hide-descendants").children(
							h.text.style(s.snippetUrl).prop("numberOfLines", 1).children(`fernwood.example/products/${d.handle || "…"}`),
							h.text.style(s.snippetTitle).prop("numberOfLines", 1).children(d.seo.title || d.title || "Product title"),
							h.text.style(s.hint).prop("numberOfLines", 2).children(d.seo.description || d.description || "A description of the product."),
						),
						TextField(h, { key: "handle", label: "URL handle", description: "Changing it breaks links people saved.", value: d.handle, autoCapitalize: "none", onChange: text("handle"), testID: "product-handle" }),
						TextField(h, { key: "seoTitle", label: "Page title", optional: true, value: d.seo.title, placeholder: d.title, onChange: text("seoTitle") }),
						TextField(h, { key: "seoDescription", label: "Meta description", optional: true, value: d.seo.description, multiline: true, onChange: text("seoDescription") }),
					),
					model.error !== null && h.text.key("error").style(s.error).prop("role", "alert").children(model.error),
				),
			),
		})
	},
})
