import { catalog, itemUrl } from "../../scripts/catalog.ts"
import { nativeOnly } from "../../scripts/hosts.ts"
import { itemGuides } from "./pages.ts"

export const componentIndex = "/docs/components"
/** items whose docs are a guide or another page: the sidebar and search list that page, not the item */
export { itemGuides }
export const componentHref = (slug: string) => itemGuides[slug] ?? `${componentIndex}/${slug}`
export const sourceHref = (path: string) => `https://github.com/checkfu/uicontext/blob/main/${path}`
export const installCommand = (...slugs: ReadonlyArray<string>) => `npx shadcn@latest add ${slugs.map(itemUrl).join(" ")}`
export interface CatalogItem {
	readonly slug: string
	readonly title: string
	readonly description: string
	readonly sources: ReadonlyArray<string>
	/** a piece only Effect UI Native has: why the browser has none, said on its page; it installs as `<slug>-native` */
	readonly nativeOnly?: string
}

export const categories: ReadonlyArray<{ readonly title: string; readonly id: string; readonly items: ReadonlyArray<CatalogItem> }> = [
	...Object.entries(catalog).map(([title, entries]) => ({
		title,
		id: title.toLowerCase().replaceAll(" & ", "-").replaceAll(" ", "-"),
		items: Object.entries(entries).map(([slug, [title, description, ...sources]]): CatalogItem => ({ slug, title, description, sources })),
	})),
	{
		title: "Native only",
		id: "native-only",
		items: Object.entries(nativeOnly).flatMap(([slug, piece]): ReadonlyArray<CatalogItem> =>
			piece.page === undefined ? [] : [{ slug, title: piece.title, description: piece.description, sources: piece.views, nativeOnly: piece.page }]),
	},
]
export const components = categories.flatMap(({ items }) => items)
export const componentOf = (slug: string) => components.find((item) => item.slug === slug)

/** Links to the old gallery's sections that no item is named after. */
const oldSections: Readonly<Record<string, string>> = { agent: "agent-tools", provenance: "citations", records: "calendar", "native-controls": "input" }

export function pathForGalleryHash(hash: string) {
	if (componentOf(hash) !== undefined) return componentHref(hash)
	if (hash === "catalog" || hash === "previews") return componentIndex
	const old = Object.hasOwn(oldSections, hash) ? oldSections[hash] : undefined
	return old === undefined ? undefined : componentHref(old)
}
