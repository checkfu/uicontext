import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html, HtmlFiles } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../../agent/Agent.ts"
import { Button } from "../../../../../Button.ts"
import { FormField, Input, InputGroup, Select, Textarea } from "../../../../../FormControls.ts"
import { FieldGrid, FormBody, FormSection, fullRow, SaveBar } from "../../../../../forms/FormLayout.ts"
import { QueryView } from "../../../../../QueryView.ts"
import { EmptyState } from "../../../../../States.ts"
import { SkeletonList } from "../../../../../Skeleton.ts"
import { sx } from "../../../../../Sx.ts"
import { TagInput } from "../../../../../TagInput.ts"
import { showToast, ToastProvider } from "../../../../../Toast.ts"
import { color, corner, font, space, stroke, weight } from "../../../../../tokens.stylex.ts"
import { Dropzone } from "../../../../../upload/Dropzone.ts"
import { frame, PageBar } from "../../../../../AppFrame.ts"
import { admin } from "../../../components/admin.ts"
import { ProductImage } from "../../../components/ProductArt.ts"
import { count, money, palette, parseMoney, sizeOrder } from "../../../domain/Shop.ts"
import { CatalogTag, Kind, Media, type Product, ProductDraft, type Variant } from "../../../domain/Store.ts"
import { VariantEditor, VariantSet } from "../../../../../VariantEditor.ts"
import { GetAdminProduct } from "../../../queries/GetAdminProduct.ts"
import { isMissing, ReloadStore } from "../../../queries/ReloadStore.ts"
import { href, productHref, SIDEBAR, StoreRoute } from "../../../routes.ts"
import { Store, StoreLive } from "../../../services/Store.ts"
import { only } from "../../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../../Locale.ts"

// `/admin/products/:id` and `/admin/products/new`: one product. Title and description, pictures you
// drop in, the price with what it cost and the margin, sizes and colors that build the variant grid
// (each with its price, SKU and stock), and how it reads in search results. The edits stay a draft
// until Save; Discard goes back to what's saved.

/** The variants for these sizes and colors: rows kept by their size and color, new ones at the price given. */
export const rebuildVariants = (variants: ReadonlyArray<Variant>, sizes: ReadonlyArray<string>, colors: ReadonlyArray<string>, price: number): ReadonlyArray<Variant> => {
	const rows: Array<Variant> = []
	for (const c of colors.length === 0 ? [null] : colors) {
		for (const s of sizes.length === 0 ? [null] : sizes) {
			const kept = variants.find((v) => v.size === s && v.color === c)
			rows.push(kept ?? { id: "", sku: "", size: s, color: c, price, compareAt: null, stock: 0, offered: true })
		}
	}
	return rows
}

/** The draft's sizes, colors and variants as the variant editor shows them: colors first, prices in dollars. */
const variantSetOf = (d: ProductDraft): VariantSet => ({
	options: [{ name: "Color", values: d.colors }, { name: "Size", values: d.sizes }],
	variants: d.variants.map((v) => ({
		values: [v.color, v.size].filter((x) => x !== null),
		price: v.price / 100, compareAt: v.compareAt === null ? null : v.compareAt / 100, sku: v.sku, stock: v.stock, offered: v.offered,
	})),
})

/** The editor's set back on the draft: sizes sorted, each row keeping its id, prices in cents. */
const withVariantSet = (d: ProductDraft, set: VariantSet, base: number): ProductDraft => {
	const colors = set.options[0]?.values ?? []
	const unsorted = set.options[1]?.values ?? []
	const sizes = [...unsorted].sort((a, b) => (sizeOrder.includes(a) && sizeOrder.includes(b) ? sizeOrder.indexOf(a) - sizeOrder.indexOf(b) : 0))
	const rows = set.variants.map((row): Variant => {
		const color = colors.length > 0 ? row.values[0] ?? null : null
		const size = unsorted.length > 0 ? row.values[colors.length > 0 ? 1 : 0] ?? null : null
		const id = d.variants.find((v) => v.size === size && v.color === color)?.id ?? ""
		const cents = (n: number | null | undefined) => (n === null || n === undefined ? null : Math.round(n * 100))
		return { id, sku: row.sku, size, color, price: cents(row.price) ?? 0, compareAt: cents(row.compareAt), stock: row.stock ?? 0, offered: row.offered }
	})
	return { ...d, sizes, colors, variants: rebuildVariants(rows, sizes, colors, base) }
}

export const draftOf = (p: Product): ProductDraft => ({
	title: p.title, handle: p.handle, description: p.description, status: p.status, kind: p.kind, sizes: p.sizes, colors: p.colors,
	variants: p.variants, media: p.media, cost: p.cost, tags: p.tags, seo: p.seo,
})

const blank: ProductDraft = {
	title: "", handle: "", description: "", status: "draft", kind: "tee", sizes: [], colors: [],
	variants: [{ id: "", sku: "", size: null, color: null, price: 0, compareAt: null, stock: 0, offered: true }], media: [], cost: null, tags: [], seo: { title: "", description: "" },
}

const slugify = (text: string) => text.toLowerCase().replaceAll("&", "and").replaceAll(/[^a-z0-9]+/gu, "-").replaceAll(/^-|-$/gu, "")

/** How many fields differ from what's saved, for "3 unsaved changes". */
const changes = (a: ProductDraft, b: ProductDraft) =>
	(Object.keys(a) as Array<keyof ProductDraft>).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).length

export const ProductEditorPageMessage = UiSchema.TaggedEnum({
	ClickedRetry: {},
	UpdatedField: { field: Schema.Literals(["title", "handle", "description", "seoTitle", "seoDescription"]), value: Schema.String },
	PickedStatus: { status: Schema.String },
	PickedKind: { kind: Schema.String },
	UpdatedBasePrice: { text: Schema.String },
	UpdatedCost: { text: Schema.String },
	ClickedApplyPrice: {},
	UpdatedSizes: { tags: Schema.Array(Schema.String) },
	UpdatedColors: { tags: Schema.Array(Schema.String) },
	UpdatedTags: { tags: Schema.Array(Schema.String) },
	UpdatedVariant: { index: Schema.Number, field: Schema.Literals(["price", "compareAt", "sku", "stock"]), value: Schema.String },
	ChangedVariants: { value: VariantSet },
	PickedFiles: { files: Schema.Array(Schema.instanceOf(File)) },
	SucceededReadFile: { media: Media },
	FailedReadFile: { name: Schema.String },
	ClickedRemoveMedia: { id: Schema.String },
	ClickedCoverMedia: { id: Schema.String },
	SubmittedProduct: {},
	ClickedDiscard: {},
	SucceededSaveProduct: { id: Schema.String },
	FailedSaveProduct: { reason: Schema.String },
})

export class SaveProduct extends Command.Service<SaveProduct>()("store/SaveProduct", {
	args: { id: Schema.NullOr(Schema.String), draft: ProductDraft },
	success: ProductEditorPageMessage,
	invalidates: () => [CatalogTag],
}) {
	static readonly layer = this.toLayer(Store.useSync((store) => ({ id, draft }) =>
		store.saveProduct(id, draft).pipe(Effect.match({ onSuccess: (p) => ProductEditorPageMessage.SucceededSaveProduct({ id: p.id }), onFailure: ({ reason }) => ProductEditorPageMessage.FailedSaveProduct({ reason }) }))))
}

/** Reads a picked image as a data URL; your backend would upload it and hand back its address. */
const ReadImage = Command.make("store/ReadImage", { args: { file: Schema.instanceOf(File), id: Schema.String } }, ({ file, id }) =>
	HtmlFiles.readAsDataUrl(file).pipe(Effect.match({
		onSuccess: (url) => ProductEditorPageMessage.SucceededReadFile({ media: { id, url, alt: file.name.replace(/\.[a-z0-9]+$/iu, "").replaceAll(/[-_]+/gu, " ") } }),
		onFailure: () => ProductEditorPageMessage.FailedReadFile({ name: file.name }),
	})))

const EditorModel = Schema.Struct({
	/** null: no edits yet, so the form shows what's saved */
	draft: Schema.NullOr(ProductDraft),
	basePrice: Schema.String,
	saving: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
	uploads: Schema.Number,
	saved: Schema.Boolean,
	/** counts Discards, so the variant grid starts over from what's saved */
	discards: Schema.Number,
})
type EditorModel = typeof EditorModel.Type

const EditorProps = Schema.Struct({ id: Schema.NullOr(Schema.String), now: Schema.String })

const EditorAgent = Agent.contract({
	component: "ProductEditorPage",
	message: ProductEditorPageMessage,
	id: (props: typeof EditorProps.Type) => `storefront-product-editor:${props.id ?? "new"}`,
	label: (_model: EditorModel, props) => (props.id === null ? "New product" : `Product ${props.id}`),
	snapshot: { schema: Schema.Struct({ dirty: Schema.Boolean }), from: (model) => ({ dirty: model.draft !== null }) },
	actions: {
		UpdatedField: { description: "Change the title, handle, description, seoTitle or seoDescription" },
		UpdatedSizes: { description: "Set the sizes, smallest first" },
		UpdatedColors: { description: "Set the colors" },
		UpdatedVariant: { description: "Change a variant row's price, compareAt, sku or stock (as typed text)" },
		SubmittedProduct: { description: "Save the product" },
	},
})

const styles = stylex.create({
	layout: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) 280px", "@container (max-width: 980px)": "minmax(0, 1fr)" }, gap: space.xl, alignItems: "start" },
	side: { display: "grid", gap: space.lg, position: { default: "sticky", "@container (max-width: 980px)": "static" }, insetBlockStart: space.lg },
	preview: { aspectRatio: "4 / 5", borderRadius: corner.card, overflow: "hidden", backgroundColor: color.raised },
	media: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(104px, 1fr))", gap: space.md },
	mediaItem: { position: "relative", display: "grid", gap: space.xs },
	mediaBox: { aspectRatio: "4 / 5", borderRadius: `calc(${corner.card} - 4px)`, overflow: "hidden", backgroundColor: color.raised, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line },
	cover: { position: "absolute", insetBlockStart: space.xs, insetInlineStart: space.xs, paddingInline: space.sm, borderRadius: corner.pill, backgroundColor: color.fg, color: color.panel, fontSize: font.xs, fontWeight: weight.semibold },
	mediaActions: { display: "flex", gap: space.xxs, flexWrap: "wrap" },
	margin: { display: "flex", gap: space.xl, flexWrap: "wrap", fontSize: font.sm, color: color.muted },
	marginValue: { color: color.fg, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums" },
	totals: { margin: 0, fontSize: font.sm, color: color.muted },
	snippet: { display: "grid", gap: 2, padding: space.lg, borderRadius: corner.control, backgroundColor: color.raised, fontSize: font.sm, overflowWrap: "anywhere" },
	snippetUrl: { color: color.muted, fontSize: font.xs },
	snippetTitle: { color: color.info, fontSize: font.lg, lineHeight: 1.3 },
	snippetText: { color: color.muted, lineHeight: 1.45 },
	applyRow: { alignSelf: "end" },
	loading: { display: "grid", gap: space.sm },
})

export const ProductEditorPageNoDeps = Html.component({
	name: "ProductEditorPage",
	props: EditorProps,
	model: EditorModel,
	message: ProductEditorPageMessage,
	reads: { locale: localeSource },
	queries: { product: { query: GetAdminProduct, args: ({ props }) => (props.id === null ? undefined : { id: props.id }) } },
	restore: (model) => ({ ...model, saving: false, uploads: 0 }),
}).make({
	init: ($) => ({ draft: $.props.id === null ? blank : null, basePrice: "", saving: false, error: null, uploads: 0, saved: false, discards: 0 }),
	subscriptions: ($) => [EditorAgent($)],
	update: ($, message) => {
		const saved = $.props.id === null ? blank : AsyncResult.isSuccess($.queries.product) ? draftOf($.queries.product.value) : undefined
		const current = $.model.draft ?? saved
		if (current === undefined) return $.model
		const edit = (f: (d: ProductDraft) => ProductDraft) => $.evolve({ draft: f(current), error: null, saved: false })
		const base = parseMoney($.model.basePrice) ?? current.variants.find((v) => v.offered)?.price ?? 0
		return ProductEditorPageMessage.match(message, {
			UpdatedField: ({ field, value }) => edit((d) => {
				switch (field) {
					case "title": {
						// a new product's handle follows its title until it's typed
						const follows = $.props.id === null && d.handle === slugify(d.title)
						return { ...d, title: value, ...(follows ? { handle: slugify(value) } : {}) }
					}
					case "handle": return { ...d, handle: value }
					case "description": return { ...d, description: value }
					case "seoTitle": return { ...d, seo: { ...d.seo, title: value } }
					case "seoDescription": return { ...d, seo: { ...d.seo, description: value } }
				}
			}),
			PickedStatus: ({ status }) => (status === "active" || status === "draft" || status === "archived" ? edit((d) => ({ ...d, status })) : $.model),
			PickedKind: ({ kind }) => (Schema.is(Kind)(kind) ? edit((d) => ({ ...d, kind })) : $.model),
			UpdatedBasePrice: ({ text }) => $.evolve({ basePrice: text }),
			UpdatedCost: ({ text }) => edit((d) => ({ ...d, cost: text.trim() === "" ? null : parseMoney(text) ?? d.cost })),
			ClickedApplyPrice: () => {
				const price = parseMoney($.model.basePrice)
				return price === null || price <= 0 ? $.evolve({ error: "Enter a price like 48 or 48.50 to apply it to every variant." }) : edit((d) => ({ ...d, variants: d.variants.map((v) => ({ ...v, price })) }))
			},
			UpdatedSizes: ({ tags }) => edit((d) => {
				const sizes = [...tags].sort((a, b) => (sizeOrder.includes(a) && sizeOrder.includes(b) ? sizeOrder.indexOf(a) - sizeOrder.indexOf(b) : 0))
				return { ...d, sizes, variants: rebuildVariants(d.variants, sizes, d.colors, base) }
			}),
			UpdatedColors: ({ tags }) => edit((d) => ({ ...d, colors: tags, variants: rebuildVariants(d.variants, d.sizes, tags, base) })),
			UpdatedTags: ({ tags }) => edit((d) => ({ ...d, tags })),
			UpdatedVariant: ({ index, field, value }) => edit((d) => ({
				...d,
				variants: d.variants.map((v, i) => {
					if (i !== index) return v
					if (field === "sku") return { ...v, sku: value }
					if (field === "stock") return { ...v, stock: Math.max(0, Math.round(Number(value.replaceAll(/\D/gu, "")) || 0)) }
					const cents = parseMoney(value)
					return field === "price" ? { ...v, price: cents ?? v.price } : { ...v, compareAt: value.trim() === "" ? null : cents ?? v.compareAt }
				}),
			})),
			ChangedVariants: ({ value }) => edit((d) => withVariantSet(d, value, base)),
			PickedFiles: ({ files }) => files.reduce((step, file, i) => step.run(ReadImage.make({ file, id: `m-${$.model.uploads + i}-${file.name}` })), $.evolve({ uploads: (n) => n + files.length })),
			SucceededReadFile: ({ media }) => edit((d) => ({ ...d, media: [...d.media, media] })),
			FailedReadFile: ({ name }) => $.evolve({ error: `${name} couldn’t be read. Try another file.` }),
			ClickedRemoveMedia: ({ id }) => edit((d) => ({ ...d, media: d.media.filter((m) => m.id !== id) })),
			ClickedCoverMedia: ({ id }) => edit((d) => ({ ...d, media: [...d.media.filter((m) => m.id === id), ...d.media.filter((m) => m.id !== id)] })),
			SubmittedProduct: () => ($.model.saving || $.model.draft === null ? $.model : $.evolve({ saving: true, error: null }).run(SaveProduct.make({ id: $.props.id, draft: $.model.draft }).pipe(Command.afterRefetch("3 seconds")))),
			ClickedDiscard: () => $.evolve({ draft: $.props.id === null ? blank : null, basePrice: "", error: null, discards: (n) => n + 1 }),
			SucceededSaveProduct: ({ id }) => {
				const step = $.evolve({ saving: false, draft: null, saved: true }).send(ToastProvider, showToast({ id: `saved:${id}`, title: $.props.id === null ? "Product added" : "Product saved", variant: "success" }))
				return $.props.id === null ? step.run(Router.replace(StoreRoute, StoreRoute.ProductEditor({ params: { id } })).pipe(Command.asNoop)) : step
			},
			FailedSaveProduct: ({ reason }) => $.evolve({ saving: false, error: reason }),
			ClickedRetry: () => $.run(ReloadStore.make()),
		})
	},
	view: (h, model) => {
		const isNew = h.props.id === null
		const result = h.queries.product
		const saved = isNew ? blank : AsyncResult.isSuccess(result) ? draftOf(result.value) : undefined
		const name = isNew ? "New product" : AsyncResult.isSuccess(result) ? result.value.title : "Product"
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR,
				trail: [{ label: "Products", href: href(StoreRoute.Products()) }, { label: name }],
				...(!isNew && AsyncResult.isSuccess(result) && result.value.status === "active" ? { actions: h.a.attrs({ href: productHref(result.value.handle), target: "_blank", rel: "noopener", ...sx(admin.muted) }).children("View in shop ↗") } : {}),
			}),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(admin.body)).children(
				saved !== undefined
					? Editor(h, model.draft ?? saved, saved, model, isNew)
					: isMissing(result)
						? EmptyState(h, { headingLevel: 2, title: "This product doesn’t exist", hint: "It may have been deleted.", actions: [h.a.attrs({ href: href(StoreRoute.Products()) }).children("All products")] })
						: QueryView(h, result, {
							label: "Loading the product",
							fill: true,
							loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading the product", shape: "text", count: 10 })),
							copy: { Unreachable: "Couldn’t load this product." },
							retry: ProductEditorPageMessage.ClickedRetry(),
							// a loaded product is drawn by the editor above
							ready: () => null,
						}),
			)),
		)
	},
})

type H = Html.H<typeof ProductEditorPageMessage.Type>

const Editor = (h: H, d: ProductDraft, saved: ProductDraft, model: EditorModel, isNew: boolean) => {
	const offered = d.variants.filter((v) => v.offered)
	const prices = offered.map((v) => v.price)
	const low = prices.length === 0 ? 0 : Math.min(...prices)
	const margin = d.cost === null || low === 0 ? null : (low - d.cost) / low
	const stock = offered.reduce((n, v) => n + v.stock, 0)
	const n = changes(d, saved)
	const dirty = isNew ? n > 0 || model.draft !== null : model.draft !== null && n > 0
	const state = model.saving ? "saving" as const : model.error !== null && model.draft !== null ? "failed" as const : dirty ? "dirty" as const : model.saved ? "saved" as const : "clean" as const
	const seoTitle = d.seo.title || d.title
	const seoText = d.seo.description || d.description
	const field = (id: "title" | "handle" | "description" | "seoTitle" | "seoDescription") => (value: string) => ProductEditorPageMessage.UpdatedField({ field: id, value })
	return h.form.attrs({ novalidate: "", "aria-label": isNew ? "New product" : `Edit ${saved.title}` }).on("submit", ProductEditorPageMessage.SubmittedProduct(), { preventDefault: true }).children(
		h.div.attrs(sx(styles.layout)).children(
			FormBody(h, [
				FormSection(h, { title: "Product", children: [FieldGrid(h, [
					FormField(h, { id: "product-title", label: "Title", required: true, style: fullRow }, (attrs) =>
						Input(h).attrs({ ...attrs, autocomplete: "off", placeholder: "Everyday Crew Tee" }).value(d.title).on("input", ({ value }) => field("title")(value))),
					FormField(h, { id: "product-description", label: "Description", style: fullRow }, (attrs) =>
						Textarea(h).attrs({ ...attrs, rows: "4" }).value(d.description).on("input", ({ value }) => field("description")(value))),
					FormField(h, { id: "product-kind", label: "Type" }, (attrs) => Select(h).attrs(attrs).value(d.kind).on("change", ({ value }) => ProductEditorPageMessage.PickedKind({ kind: value }))
						.children(Kind.literals.map((k) => h.option.key(k).attrs({ value: k }).children(k[0]!.toUpperCase() + k.slice(1))))),
					h.div.attrs(sx(fullRow)).children(TagInput(h, { key: "tags", props: { label: "Tags", tags: d.tags, suggestions: ["bestseller", "gift", "new", "limited"], placeholder: "Add a tag" }, onEmit: { RequestedChange: ({ tags }) => ProductEditorPageMessage.UpdatedTags({ tags }) } })),
				])] }),
				FormSection(h, { title: "Pictures", description: "The first is the cover. Without any, the shop draws the product.", children: [
					Dropzone(h, {
						key: "media",
						props: { label: "Add pictures", prompt: "Drop pictures here or choose them", accept: { types: ["image/*"], typeLabel: "images", typeNoun: "a picture", maxSize: 8 * 1024 * 1024 }, size: d.media.length > 0 ? "sm" : "md" },
						onEmit: only({ RequestedPick: ({ files }) => ProductEditorPageMessage.PickedFiles({ files }) }),
					}),
					d.media.length > 0 && h.ul.attrs({ "aria-label": "Pictures", ...sx(styles.media) }).children(d.media.map((m, i) => h.li.key(m.id).attrs(sx(styles.mediaItem)).children(
						h.div.attrs(sx(styles.mediaBox)).children(ProductImage(h, { kind: d.kind, color: null, media: [m], label: m.alt })),
						i === 0 && h.span.attrs(sx(styles.cover)).children("Cover"),
						h.div.attrs(sx(styles.mediaActions)).children(
							i > 0 && Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Make ${m.alt} the cover` }).on("click", ProductEditorPageMessage.ClickedCoverMedia({ id: m.id })).children("Cover"),
							Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Remove ${m.alt}` }).on("click", ProductEditorPageMessage.ClickedRemoveMedia({ id: m.id })).children("Remove"),
						),
					))),
				] }),
				FormSection(h, { title: "Pricing", children: [
					FieldGrid(h, [
						FormField(h, { id: "product-price", label: "Price for every variant", ...(offered.length > 1 && Math.max(...prices) !== low ? { description: `Now ${money(low, localeOf(h, undefined) ?? "en-US")} to ${money(Math.max(...prices), localeOf(h, undefined) ?? "en-US")}` } : {}) }, (attrs) =>
							InputGroup(h, { start: "$" }, Input(h).attrs({ ...attrs, inputmode: "decimal", placeholder: (low / 100).toFixed(2) }).value(model.basePrice).on("input", ({ value }) => ProductEditorPageMessage.UpdatedBasePrice({ text: value })))),
						h.div.attrs(sx(styles.applyRow)).children(Button(h, {}).on("click", ProductEditorPageMessage.ClickedApplyPrice()).children("Apply to all variants")),
						FormField(h, { id: "product-cost", label: "Cost per item", optional: true, description: "Only your team sees it." }, (attrs) =>
							InputGroup(h, { start: "$" }, Input(h).attrs({ ...attrs, inputmode: "decimal" }).value(d.cost === null ? "" : (d.cost / 100).toFixed(2)).on("change", ({ value }) => ProductEditorPageMessage.UpdatedCost({ text: value })))),
					]),
					h.div.attrs(sx(styles.margin)).children(
						h.span.children("Margin ", h.span.attrs(sx(styles.marginValue)).children(margin === null ? "—" : `${Math.round(margin * 100)}%`)),
						h.span.children("Profit ", h.span.attrs(sx(styles.marginValue)).children(d.cost === null || low === 0 ? "—" : money(low - d.cost, localeOf(h, undefined) ?? "en-US"))),
					),
				] }),
				FormSection(h, { title: "Variants", description: "Each size and color pair is a variant with its own price, SKU and stock. Untick a pair that isn’t made.", children: [
					VariantEditor(h, {
						key: `variants:${model.discards}`,
						props: {
							label: "Variant grid", value: variantSetOf(d), price: low / 100, currency: "USD", locale: localeOf(h, undefined) ?? "en-US", compareAt: true, fixedOptions: true,
							suggestions: { Size: ["XS", "S", "M", "L", "XL", "XXL", "One size"], Color: Object.keys(palette) }, skuPrefix: d.handle.split("-").map((w) => w[0] ?? "").join("").toUpperCase(),
						},
						onEmit: only({ RequestedChange: ({ value }) => ProductEditorPageMessage.ChangedVariants({ value }) }),
					}),
					h.p.attrs(sx(styles.totals)).children(`${count(offered.length, "variant", "variants", localeOf(h, undefined) ?? "en-US")} for sale · ${count(stock, "unit", "units", localeOf(h, undefined) ?? "en-US")} in stock`),
				] }),
				FormSection(h, { title: "Search listing", description: "How the product shows in search engines and when its link is shared.", children: [FieldGrid(h, [
					h.div.attrs({ "aria-hidden": "true", ...sx(styles.snippet, fullRow) }).children(
						h.span.attrs(sx(styles.snippetUrl)).children(`fernwood.example/products/${d.handle || "…"}`),
						h.span.attrs(sx(styles.snippetTitle)).children(seoTitle.length > 70 ? `${seoTitle.slice(0, 69)}…` : seoTitle || "Product title"),
						h.span.attrs(sx(styles.snippetText)).children(seoText.length > 160 ? `${seoText.slice(0, 159)}…` : seoText || "A description of the product."),
					),
					FormField(h, { id: "product-handle", label: "URL handle", style: fullRow, description: "Changing it breaks links people saved." }, (attrs) =>
						InputGroup(h, { start: "/products/" }, Input(h).attrs({ ...attrs, autocomplete: "off", spellcheck: "false" }).value(d.handle).on("input", ({ value }) => field("handle")(value)))),
					FormField(h, { id: "product-seo-title", label: "Page title", style: fullRow, hint: `${(d.seo.title || d.title).length}/70`, hintOver: (d.seo.title || d.title).length > 70 }, (attrs) =>
						Input(h).attrs({ ...attrs, placeholder: d.title }).value(d.seo.title).on("input", ({ value }) => field("seoTitle")(value))),
					FormField(h, { id: "product-seo-description", label: "Meta description", style: fullRow, hint: `${(d.seo.description || d.description).length}/160`, hintOver: (d.seo.description || d.description).length > 160 }, (attrs) =>
						Textarea(h).attrs({ ...attrs, rows: "3", placeholder: d.description }).value(d.seo.description).on("input", ({ value }) => field("seoDescription")(value))),
				])] }),
			]),
			h.aside.attrs(sx(styles.side)).children(
				h.section.attrs({ "aria-labelledby": "status-title", ...sx(admin.card) }).children(
					h.h2.attrs({ id: "status-title", ...sx(admin.cardTitle) }).children("Status"),
					Select(h).attrs({ "aria-labelledby": "status-title" }).value(d.status).on("change", ({ value }) => ProductEditorPageMessage.PickedStatus({ status: value }))
						.children(h.option.attrs({ value: "active" }).children("Active"), h.option.attrs({ value: "draft" }).children("Draft"), h.option.attrs({ value: "archived" }).children("Archived")),
					h.p.attrs(sx(admin.muted)).children(d.status === "active" ? "For sale in the shop." : d.status === "draft" ? "Hidden from the shop until it’s active." : "Hidden, and kept for past orders."),
				),
				h.section.attrs({ "aria-label": "Preview", ...sx(admin.card) }).children(
					h.div.attrs(sx(styles.preview)).children(ProductImage(h, { kind: d.kind, color: d.colors[0] ?? null, media: d.media, label: d.title || "Preview" })),
					h.p.attrs(sx(admin.muted)).children(`${d.title || "Untitled"} · ${offered.length === 0 ? "No variants" : money(low, localeOf(h, undefined) ?? "en-US")}`),
				),
			),
		),
		SaveBar(h, { state, changes: n, ...(model.error === null ? {} : { error: model.error }), onDiscard: ProductEditorPageMessage.ClickedDiscard(), saveLabel: isNew ? "Add product" : "Save" }),
	)
}

export const ProductEditorPage = ProductEditorPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetAdminProduct.layer, SaveProduct.layer).pipe(Layer.provide(StoreLive))))
