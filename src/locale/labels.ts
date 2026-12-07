import type { LocaleValue } from "./key.ts"

// A piece's labels in the reader's language, on any host: the browser's pieces and the native ones
// read the same English tables (./en) and the same translations.

// Whether a provider has rendered in development, so a piece that ignores it can be told.
let provided = false

/** Called by a locale provider as it renders; `development` turns on the warning. */
export const markProvided = (development: boolean) => {
	provided = development
}

type Vars<S extends string> = S extends `${string}{${infer V}}${infer Rest}` ? (V extends "" ? never : V) | Vars<Rest> : never
type IsUnion<T, U = T> = T extends unknown ? ([U] extends [T] ? false : true) : never
type Value = string | number | null | undefined
type English = Readonly<Record<string, string>>
// a literal key names its placeholders; a key picked from a table (a union) can't, so its vars are optional
type VarsArg<D extends English, K extends keyof D> = true extends IsUnion<K> ? [vars?: Readonly<Record<string, Value>>]
	: [Vars<D[K] & string>] extends [never] ? [] : [vars: { readonly [V in Vars<D[K] & string>]: Value }]

const warned = new Set<string>()

// The component behind an `h`, `$` or parts helper, for a warning: its path's last name, else its own.
const componentOf = (from: object): string => {
	const { at, "~self": self } = from as { readonly at?: unknown; readonly "~self"?: { readonly definition?: { readonly name?: string } } }
	const path = typeof at === "string" ? at : (at as { readonly path?: unknown } | undefined)?.path
	const last = typeof path === "string" ? path.split("/").at(-1)?.split(/[[:(]/u)[0] : undefined
	return last || self?.definition?.name || "A component"
}

/** The locale a piece's `h` or `$` reads, if its component lists `localeSource` in `reads`. */
export const localeRead = (from: object): LocaleValue | undefined => {
	const reads = (from as { readonly reads?: { readonly locale?: LocaleValue } }).reads
	if (provided && (reads === undefined || !("locale" in reads))) {
		const name = componentOf(from)
		if (!warned.has(name)) {
			warned.add(name)
			console.warn(`${name} ignores the LocaleProvider above it, so its labels and formats stay English. Add \`reads: { locale: localeSource }\` to ${name}.`)
		}
	}
	return reads?.locale
}

/**
 * A piece's labels, from its own English table so it ships no other piece's words:
 * `const { t, tParts } = labels(tableLabels)`, from `locale/en/table.ts`. Combine tables with a spread.
 */
export const labels = <D extends English>(english: D) => ({
	/**
	 * A label in the reader's language: `t(h, "table.selectRow", { title })`. `h` (or `$`) is the
	 * component's; its `reads` must list `locale: localeSource`, or the label stays English.
	 */
	t: <K extends keyof D & string>(from: object, key: K, ...vars: VarsArg<D, K>): string => {
		const text = localeRead(from)?.labels[key] ?? english[key] ?? key
		const values = vars[0] as Readonly<Record<string, Value>> | undefined
		return values === undefined ? text : text.replaceAll(/\{(\w+)\}/gu, (whole, name: string) => (name in values ? String(values[name]) : whole))
	},
	/**
	 * A sentence with elements in it, in the translation's order: `tParts(h, "agentEditor.typeToConfirm",
	 * { name: h.strong.children(name) })` gives `["Type ", <strong>, " to confirm"]`. Pass the pieces to
	 * `children`, so a language can put the element where its grammar wants it.
	 */
	tParts: <V>(from: object, key: keyof D & string, parts: Readonly<Record<string, V | string | number>>): ReadonlyArray<V | string> => {
		const text = localeRead(from)?.labels[key] ?? english[key] ?? key
		const out: Array<V | string> = []
		let last = 0
		for (const match of text.matchAll(/\{(\w+)\}/gu)) {
			if (match.index > last) out.push(text.slice(last, match.index))
			const part = parts[match[1]!]
			out.push(part === undefined ? match[0] : typeof part === "number" ? String(part) : part)
			last = match.index + match[0].length
		}
		if (last < text.length) out.push(text.slice(last))
		return out
	},
})

