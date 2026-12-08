import { type Kind, type Product, type ProductDraft, type ProductStatus, type Variant } from "./Store.ts"
import { parseMoney, sizeOrder } from "./Shop.ts"
import type { StatusTone } from "./Orders.ts"

// The merchant's products with no host: finding them, where each stands, and the draft the editor
// keeps until Save, with the rules that rebuild its variants as sizes and colors change.

export const kindLabels: Record<Kind, string> = { tee: "Tee", sweater: "Sweater", beanie: "Beanie", cap: "Cap", tote: "Tote", backpack: "Backpack", mug: "Mug", bottle: "Bottle", candle: "Candle", vase: "Vase" }

export const productStatuses: ReadonlyArray<{ readonly value: ProductStatus; readonly label: string; readonly tone: StatusTone }> = [
	{ value: "active", label: "Active", tone: "success" },
	{ value: "draft", label: "Draft", tone: "warning" },
	{ value: "archived", label: "Archived", tone: "neutral" },
]
export const statusLabel = (status: ProductStatus) => productStatuses.find((s) => s.value === status) ?? productStatuses[0]!

/** Every word of `q` is in the title, type, a tag or a SKU. */
export const matchesProduct = (p: Product, q: string) => {
	const words = q.toLowerCase().split(/\s+/u).filter(Boolean)
	const text = `${p.title} ${p.kind} ${p.tags.join(" ")} ${p.variants.map((v) => v.sku).join(" ")}`.toLowerCase()
	return words.every((w) => text.includes(w))
}

/** "all", or one status. */
export const inStatus = (p: Product, status: string) => status === "all" || p.status === status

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

/** Known sizes smallest first; others keep their order. */
export const sortSizes = (sizes: ReadonlyArray<string>) =>
	[...sizes].sort((a, b) => (sizeOrder.includes(a) && sizeOrder.includes(b) ? sizeOrder.indexOf(a) - sizeOrder.indexOf(b) : 0))

export const draftOf = (p: Product): ProductDraft => ({
	title: p.title, handle: p.handle, description: p.description, status: p.status, kind: p.kind, sizes: p.sizes, colors: p.colors,
	variants: p.variants, media: p.media, cost: p.cost, tags: p.tags, seo: p.seo,
})

export const blankDraft: ProductDraft = {
	title: "", handle: "", description: "", status: "draft", kind: "tee", sizes: [], colors: [],
	variants: [{ id: "", sku: "", size: null, color: null, price: 0, compareAt: null, stock: 0, offered: true }], media: [], cost: null, tags: [], seo: { title: "", description: "" },
}

export const slugify = (text: string) => text.toLowerCase().replaceAll("&", "and").replaceAll(/[^a-z0-9]+/gu, "-").replaceAll(/^-|-$/gu, "")

/** How many fields differ from what's saved, for "3 unsaved changes". */
export const changedFields = (a: ProductDraft, b: ProductDraft) =>
	(Object.keys(a) as Array<keyof ProductDraft>).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).length

export type TextField = "title" | "handle" | "description" | "seoTitle" | "seoDescription"

/** A typed field on the draft; a new product's handle follows its title until it's typed. */
export const withText = (d: ProductDraft, field: TextField, value: string, isNew: boolean): ProductDraft => {
	switch (field) {
		case "title": {
			const follows = isNew && d.handle === slugify(d.title)
			return { ...d, title: value, ...(follows ? { handle: slugify(value) } : {}) }
		}
		case "handle": return { ...d, handle: value }
		case "description": return { ...d, description: value }
		case "seoTitle": return { ...d, seo: { ...d.seo, title: value } }
		case "seoDescription": return { ...d, seo: { ...d.seo, description: value } }
	}
}

export type VariantField = "price" | "compareAt" | "sku" | "stock"

/** One variant row's field, as typed. */
export const withVariant = (d: ProductDraft, index: number, field: VariantField, value: string): ProductDraft => ({
	...d,
	variants: d.variants.map((v, i) => {
		if (i !== index) return v
		if (field === "sku") return { ...v, sku: value }
		if (field === "stock") return { ...v, stock: Math.max(0, Math.round(Number(value.replaceAll(/\D/gu, "")) || 0)) }
		const cents = parseMoney(value)
		return field === "price" ? { ...v, price: cents ?? v.price } : { ...v, compareAt: value.trim() === "" ? null : cents ?? v.compareAt }
	}),
})

export const withSizes = (d: ProductDraft, tags: ReadonlyArray<string>, base: number): ProductDraft => {
	const sizes = sortSizes(tags)
	return { ...d, sizes, variants: rebuildVariants(d.variants, sizes, d.colors, base) }
}

export const withColors = (d: ProductDraft, tags: ReadonlyArray<string>, base: number): ProductDraft =>
	({ ...d, colors: tags, variants: rebuildVariants(d.variants, d.sizes, tags, base) })

/** The cost as typed: empty clears it, an unreadable amount keeps the last. */
export const withCost = (d: ProductDraft, text: string): ProductDraft => ({ ...d, cost: text.trim() === "" ? null : parseMoney(text) ?? d.cost })

/** The lowest and highest price for sale, the margin and profit on the lowest, and the units in stock. */
export const pricing = (d: ProductDraft) => {
	const offered = d.variants.filter((v) => v.offered)
	const prices = offered.map((v) => v.price)
	const low = prices.length === 0 ? 0 : Math.min(...prices)
	const high = prices.length === 0 ? 0 : Math.max(...prices)
	return {
		offered,
		low,
		high,
		margin: d.cost === null || low === 0 ? null : (low - d.cost) / low,
		profit: d.cost === null || low === 0 ? null : low - d.cost,
		stock: offered.reduce((n, v) => n + v.stock, 0),
	}
}

/** The price a new variant starts at: the typed base price, else the first one for sale. */
export const basePrice = (d: ProductDraft, typed: string) => parseMoney(typed) ?? d.variants.find((v) => v.offered)?.price ?? 0

/** What a status change to several products says: "3 products archived". */
export const statusChanged = (noun: string, status: ProductStatus) =>
	status === "archived" ? `${noun} archived` : status === "draft" ? `${noun} set to draft` : `${noun} set active`

/**
 * A toast id that remembers each product's status before a change, so its Undo can put them back:
 * "statuses:4:p1=active,p2=draft". `round` keeps two changes apart.
 */
export const statusUndoId = (round: number, before: ReadonlyArray<Pick<Product, "id" | "status">>) =>
	`statuses:${round}:${before.map((p) => `${p.id}=${p.status}`).join(",")}`

/** The statuses to put back from a `statusUndoId`, grouped by status; empty for any other id. */
export const statusUndoOf = (toast: string): ReadonlyArray<{ readonly status: ProductStatus; readonly ids: ReadonlyArray<string> }> => {
	if (!toast.startsWith("statuses:")) return []
	const groups = new Map<ProductStatus, Array<string>>()
	for (const pair of toast.split(":").slice(2).join(":").split(",")) {
		const at = pair.lastIndexOf("=")
		const status = pair.slice(at + 1)
		if (at <= 0 || (status !== "active" && status !== "draft" && status !== "archived")) continue
		groups.set(status, [...(groups.get(status) ?? []), pair.slice(0, at)])
	}
	return [...groups].map(([status, ids]) => ({ status, ids }))
}
