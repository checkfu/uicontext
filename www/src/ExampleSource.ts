import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { CodeBlock } from "./CodeBlock.ts"
import { displaySource, splitUsage } from "./exampleText.ts"
import { examplesOf, loadText, previewOf, tabName } from "./examples/index.ts"
import type { ExampleFile } from "./examples/index.ts"

// The text of example files, each in its own chunk, as code blocks: a whole file for a Code tab, and
// `usage.ts`, imports and snippet together, for the Usage section. Each is a lazy component,
// so the server waits for the text and the browser loads it before it hydrates the page.

const memo = <A>(make: (file: ExampleFile) => A) => {
	const made = new Map<ExampleFile, A>()
	return (file: ExampleFile): A => {
		const found = made.get(file)
		if (found !== undefined) return found
		const value = make(file)
		made.set(file, value)
		return value
	}
}

/** A whole example or data file, numbered, as its Code tab shows it. */
export const fileSource = memo((file) =>
	Component.lazy(`Source:${file}`, () =>
		loadText(file).then((text) => {
			const label = tabName(file)
			const source = displaySource(text)
			return Html.component({ name: `Source:${file}`, model: Schema.Struct({}), message: Schema.Never }).make({
				init: () => ({}),
				update: ($) => $.model,
				view: (h) => CodeBlock(h, { key: file, props: { source, label, numbered: true } }),
			})
		})))

export const usageSource = memo((file) =>
	Component.lazy(`Usage:${file}`, () =>
		loadText(file).then((text) => {
			const { imports, snippet } = splitUsage(text)
			return Html.component({ name: `Usage:${file}`, model: Schema.Struct({}), message: Schema.Never }).make({
				init: () => ({}),
				update: ($) => $.model,
				// one block, so one copy brings the import with the code that uses it
				view: (h) => CodeBlock(h, { key: "usage", props: { source: imports === "" ? snippet : `${imports}\n\n${snippet}`, label: "the usage example", framed: true } }),
			})
		})))

/** Loads everything an item's page renders from its examples folder, so the page hydrates as served. */
export const preloadExamples = (slug: string): Promise<void> => {
	const item = examplesOf(slug)
	if (item === undefined) return Promise.resolve()
	const shown = [...(item.demo === undefined ? [] : [item.demo]), ...item.examples]
	return Promise.all([
		...shown.flatMap((example) => [
			previewOf(example.file).preload(),
			fileSource(example.file).preload(),
			example.still === undefined ? undefined : previewOf(example.still).preload(),
		]),
		item.usage === undefined ? undefined : usageSource(item.usage).preload(),
	]).then(() => undefined)
}
