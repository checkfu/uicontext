import { Component } from "@effect/ui"
import type { View } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import type { ExampleFileMeta, ExampleInfo } from "../../examples.plugin.ts"

// Every component page's examples, found by folder: `examples/<slug>/` holds the item's `usage.ts`,
// one file per named example (each with `export const example = { title, … }`), and any sample data
// they import; `examples/_shared/` holds data several items use. Nothing here lists them: a new
// folder or file shows up on its page by itself.
//
// Three globs read the folder. The metadata (titles, order, imports) is a few bytes per file and
// ships with the page; each example's code and each file's text load on their own, only for the
// page that shows them.

const metas = import.meta.glob<ExampleFileMeta>(["./*/*.ts", "!./*/*.still.ts"], { query: "?example-meta", import: "default", eager: true })
const modules = import.meta.glob<Readonly<Record<string, unknown>>>(["./*/*.ts", "!./*/usage.ts", "!./_shared/*.ts", "!./*/*.still.ts"])
const texts = import.meta.glob<string>(["./*/*.ts", "!./*/*.still.ts"], { query: "?raw", import: "default" })
// `<example>.still.ts`: what an overlay example opens, drawn at rest under it, for the preview and
// the components index's thumbnail. It isn't part of the example's code.
const stillModules = import.meta.glob<Readonly<Record<string, unknown>>>("./*/*.still.ts")

/** A file of the examples folder: "button/sizes.ts", "_shared/issues.ts". */
export type ExampleFile = string

export interface Example extends ExampleInfo {
	readonly slug: string
	/** the file's name without `.ts`, which is also its anchor: `#example-sizes` */
	readonly name: string
	readonly file: ExampleFile
	/** the example's file, then the sample data it imports, as its Code tabs */
	readonly files: ReadonlyArray<ExampleFile>
	/** its `.still.ts`, drawn at rest under the live example: "dialog/demo.still.ts" */
	readonly still: ExampleFile | undefined
}

export interface ItemExamples {
	/** the example at the top of the page: `demo.ts`, or else the first by order */
	readonly demo: Example | undefined
	/** the rest, in order, each under its own heading */
	readonly examples: ReadonlyArray<Example>
	readonly usage: ExampleFile | undefined
}

const fileOf = (key: string): ExampleFile => key.slice(2)

/** "button/sizes.ts" importing "../_shared/issues.ts" → "_shared/issues.ts". */
const resolve = (from: ExampleFile, specifier: string): ExampleFile => {
	const parts = from.split("/").slice(0, -1)
	for (const part of specifier.split("/")) {
		if (part === "..") parts.pop()
		else if (part !== ".") parts.push(part)
	}
	return parts.join("/")
}

/** A file and the sample data it imports, directly or through other data files. */
const filesOf = (file: ExampleFile): ReadonlyArray<ExampleFile> => {
	const seen = [file]
	for (let i = 0; i < seen.length; i++) {
		for (const specifier of metas[`./${seen[i]}`]?.imports ?? []) {
			const target = resolve(seen[i]!, specifier)
			if (!seen.includes(target) && metas[`./${target}`] !== undefined && metas[`./${target}`]?.example === null) seen.push(target)
		}
	}
	return seen
}

const bySlug = new Map<string, ItemExamples>()
{
	const found = new Map<string, Array<Example>>()
	const usages = new Map<string, ExampleFile>()
	for (const [key, meta] of Object.entries(metas)) {
		const file = fileOf(key)
		const [slug = "", base = ""] = file.split("/")
		if (slug.startsWith("_")) continue
		const name = base.replace(/\.ts$/u, "")
		if (name === "usage") usages.set(slug, file)
		if (meta.example === null) continue
		const list = found.get(slug) ?? []
		const still = `${slug}/${name}.still.ts`
		list.push({ ...meta.example, slug, name, file, files: filesOf(file), still: stillModules[`./${still}`] === undefined ? undefined : still })
		found.set(slug, list)
	}
	const rank = (example: Example) => (example.name === "demo" ? -Infinity : example.order ?? Infinity)
	for (const slug of new Set([...found.keys(), ...usages.keys()])) {
		const sorted = (found.get(slug) ?? []).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
		bySlug.set(slug, { demo: sorted[0], examples: sorted.slice(1), usage: usages.get(slug) })
	}
}

/** An item's examples and usage, or undefined when it has no folder yet. */
export const examplesOf = (slug: string): ItemExamples | undefined => bySlug.get(slug)

/** The items with an example to show at the top of their page. */
export const exampleSlugs = (): ReadonlyArray<string> => [...bySlug].filter(([, item]) => item.demo !== undefined).map(([slug]) => slug)

/** Wraps a stateless example view in a component, so every example renders the same way. */
const fromView = (name: string, view: <M>(h: Html.H<M>) => View.Content<M>) =>
	Html.component({ name, model: Schema.Struct({}), message: Schema.Never }).make({
		init: () => ({}),
		update: ($) => $.model,
		view: (h) => view(h),
	})

/** Every example renders as a component without props. */
type ExampleComponent = ReturnType<typeof fromView>

/** The component an example file exports, or its view function wrapped in one. */
const renderable = (file: ExampleFile, module: Readonly<Record<string, unknown>>): ExampleComponent => {
	const exported = Object.entries(module).filter(([key]) => key !== "example")
	const component = exported.find(([, value]) => Component.isComponent(value))
	if (component !== undefined) return component[1] as ExampleComponent
	const view = exported.find(([key, value]) => typeof value === "function" && /^[A-Z]/u.test(key))
	if (view !== undefined) return fromView(view[0], view[1] as <M>(h: Html.H<M>) => View.Content<M>)
	throw new Error(`examples/${file} exports no component or view function.`)
}

const lazyPreview = (file: ExampleFile) =>
	Component.lazy(`Example:${file}`, (): Promise<ExampleComponent> => {
		const load = modules[`./${file}`] ?? stillModules[`./${file}`]
		if (load === undefined) return Promise.reject(new Error(`No example at examples/${file}.`))
		return load().then((module) => renderable(file, module))
	})
type Lazy = ReturnType<typeof lazyPreview>
const previews = new Map<ExampleFile, Lazy>()

/** An example's preview, or its still, loaded with its own chunk. */
export const previewOf = (file: ExampleFile): Lazy => {
	let preview = previews.get(file)
	if (preview === undefined) {
		preview = lazyPreview(file)
		previews.set(file, preview)
	}
	return preview
}

/** A file's text, as it was written. */
export const loadText = (file: ExampleFile): Promise<string> =>
	texts[`./${file}`]?.() ?? Promise.reject(new Error(`No file at examples/${file}.`))

/** An example's text as you'd write it in your app: imports point where the registry installs the source. */
export const displaySource = (source: string) =>
	source
		.replaceAll('"../../../../src/', '"./ui/uicontext/components/')
		// the base stylesheet installs beside the app's entry
		.replaceAll('"../../../../registry/app-setup/base.css"', '"./base.css"')
		.replaceAll('"../../../../registry/', '"./ui/uicontext/')
		.replaceAll('"../_shared/', '"./')
		// the docs' own metadata (title, order) isn't part of the example people copy
		.replace(/\n*^export const example = \{[^}]*\}\n?/mu, "\n")
		.replace(/\n+$/u, "")

/** The name a file's Code tab shows: "sizes.ts", "issues.ts". */
export const tabName = (file: ExampleFile) => file.slice(file.lastIndexOf("/") + 1)
