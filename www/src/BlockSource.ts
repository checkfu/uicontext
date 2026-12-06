import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { CopyButton } from "../../src/CopyButton.ts"
import { liveRegion, sx } from "../../src/Sx.ts"
import { sourceHref } from "./components.ts"

const sources = import.meta.glob<string>(["../../src/blocks/**/*.ts", "../../src/templates/**/*.ts"], { query: "?raw", import: "default" })

/** The files a template installs, relative to its folder: "App.ts", "pages/IssuesPage.ts". */
export const templateFiles = (dir: string): Array<string> => {
	const prefix = `../../src/templates/${dir}/`
	return Object.keys(sources).filter((path) => path.startsWith(prefix) && path !== `${prefix}template.ts`).map((path) => path.slice(prefix.length))
}
const previewSources = import.meta.glob<string>("./block-previews/**/*.ts", { query: "?raw", import: "default" })
const previewMap = import.meta.glob<string>("./Blocks.ts", { query: "?raw", import: "default" })

/**
 * The component that runs a block's preview, cut from its file: the block wired to sample data, the
 * way an app uses it. Found through the previews map in Blocks.ts; undefined for a block without one.
 */
export const blockUsage = async (slug: string): Promise<string | undefined> => {
	const map = await previewMap["./Blocks.ts"]!()
	const entry = new RegExp(`^\\t"?${slug}"?: Component\\.lazy\\("\\w+", \\(\\) => import\\("(\\./block-previews/[^"]+)"\\)\\.then\\(\\(m\\) => m\\.(\\w+)\\)`, "mu").exec(map)
	if (entry === null) return undefined
	const [, file, name] = entry
	const text = await previewSources[file!]?.()
	if (text === undefined) return undefined
	const start = text.indexOf(`export const ${name} = `)
	if (start === -1) return undefined
	// to the next top-level declaration or section rule
	const rest = text.slice(start + 1)
	const end = rest.search(/\n(?:export |const |\/\/ -{8})/u)
	return text.slice(start, end === -1 ? undefined : start + 1 + end).trimEnd()
}

/** A block's or template's file, as written: "src/blocks/Dashboard.ts". */
export const sourceText = (path: string): Promise<string> =>
	sources[`../../${path}`]?.() ?? Promise.reject(new Error(`No source at ${path}.`))

const Message = UiSchema.TaggedEnum({ Loaded: { source: Schema.String }, Failed: {} })
const LoadSource = Command.make("uicontext/LoadBlockSource", { args: { path: Schema.String } }, ({ path }) => {
	const load = sources[`../../${path}`]
	return load === undefined ? Effect.succeed(Message.Failed()) : Effect.tryPromise(load).pipe(
		Effect.match({ onSuccess: (source) => Message.Loaded({ source }), onFailure: () => Message.Failed() }),
	)
})

export const BlockSource = Html.component({
	name: "BlockSource",
	props: Schema.Struct({ path: Schema.String }),
	model: Schema.Struct({ source: Schema.NullOr(Schema.String), failed: Schema.Boolean }),
	message: Message,
	restore: false,
}).make({
	init: ($) => $.set({ source: null, failed: false }).run(LoadSource.make({ path: $.props.path })),
	update: {
		Loaded: ($, { source }) => $.evolve({ source }),
		Failed: ($) => $.evolve({ failed: true }),
	},
	view: (h, { source, failed }) => h.div.attr("class", "block-source").children(
		// the status stays once the source is in, empty and out of the way
		h.p.attrs({ role: "status", class: source === null ? "preview-wait" : sx(liveRegion.quiet).class }).children(source !== null ? null : failed
			? ["Couldn’t load this file. ", h.a.attr("href", sourceHref(h.props.path)).children("View source on GitHub")] : "Loading source…"),
		source !== null && h.div.children(
				h.div.attr("class", "block-source-copy").children(CopyButton(h, {
					props: { value: source, label: "Copy code", accessibleName: "Copy code" },
				})),
				h.pre.attrs({ class: "block-code", tabindex: "0", "aria-label": h.props.path }).children(h.code.children(source)),
			),
	),
})
