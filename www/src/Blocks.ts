import { Component, UiSchema, type View } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { blocks } from "../../scripts/blocks.ts"
import { BlockSlug, blockHref } from "./BlockCatalog.ts"
import { BlockSource } from "./BlockSource.ts"
import { BlockBack, BlockDetailHeader, BlockMode, BlockTabs, FullBlockPreview } from "./BlockTabs.ts"
import { componentHref, componentOf } from "./components.ts"
import { prerenderedPreviewAttrs } from "./PreviewAttrs.ts"

const previews = {
	"issue-workspace": Component.lazy("IssueWorkspacePreview", () => import("./block-previews/IssueWorkspace.ts").then((m) => m.IssueWorkspacePreview)),
	"automation-runs": Component.lazy("AutomationRunsPreview", () => import("./block-previews/AutomationRuns.ts").then((m) => m.AutomationRunsPreview)),
	"agent-workspace": Component.lazy("AgentWorkspacePreview", () => import("./block-previews/AgentWorkspace.ts").then((m) => m.AgentWorkspacePreview)),
} as const

export const preloadBlockDemo = (slug: BlockSlug): Promise<void> => previews[slug].preload()

const BlockDemo = <M>(h: Html.H<M>, slug: BlockSlug): View.Content<M> => {
	const Preview = previews[slug]
	return Preview(h, {
		key: slug,
		fallback: (result) => h.p.attrs({ role: "status", class: "preview-wait" }).children(
			result._tag === "Failure" ? "Couldn’t load this preview. Reload to retry." : "Loading preview…",
		),
	})
}

const File = Schema.Literals(["block", "layout"])
const Message = UiSchema.TaggedEnum({ ChangedMode: { mode: BlockMode }, ChoseFile: { file: File } })
const slugFile = (source: string) => source.slice(source.lastIndexOf("/") + 1)

export const Blocks = Html.component({
	name: "Blocks",
	props: Schema.Struct({ slug: BlockSlug }),
	model: Schema.Struct({ mode: BlockMode, file: File }),
	message: Message,
	restore: false,
}).make({
	init: () => ({ mode: "Preview", file: "block" }),
	update: {
		ChangedMode: ($, { mode }) => $.evolve({ mode }),
		ChoseFile: ($, { file }) => $.evolve({ file }),
	},
	view: (h, { mode, file }) => {
		const { slug } = h.props
		const { title, description, source, uses } = blocks[slug]
		const files = { block: source, layout: "src/blocks/WorkspaceFrame.ts" }
		return h.div.attr("class", "blocks-shell block-detail").children(
			BlockDetailHeader(h, { slug, title, description }),
			BlockTabs(h, {
				mode,
				select: (mode) => Message.ChangedMode({ mode }),
				actions: FullBlockPreview(h, slug),
				preview: h.div.attr("class", "block-demo").children(BlockDemo(h, slug)),
				source: () => h.div.attr("class", "block-code-pane").children(
					h.div.attrs({ role: "group", "aria-label": "Source files", class: "block-buttons block-files" }).children(
						File.literals.map((option) => h.button.key(option)
							.attrs({ type: "button", "aria-pressed": String(file === option) })
							.on("click", Message.ChoseFile({ file: option })).children(slugFile(files[option]))),
					),
					BlockSource(h, { key: files[file], props: { path: files[file] } }),
				),
			}),
			h.div.attr("class", "block-components").children(
				h.span.children("Components used"),
				uses.map((component) => h.a.key(component).attr("href", componentHref(component)).children(componentOf(component)?.title ?? component)),
			),
		)
	},
})

export const StandaloneBlock = Html.component({
	name: "StandaloneBlock",
	props: Schema.Struct({ slug: BlockSlug }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ({ model }) => model,
	view: (h) => {
		const { slug } = h.props
		const { title } = blocks[slug]
		return h.div.attr("class", "blocks-shell block-standalone").children(
			BlockBack(h, blockHref(slug), `Back to ${title}`),
			h.div.attrs({ class: "block-example block-demo", "aria-label": `${title} preview`, ...prerenderedPreviewAttrs }).children(BlockDemo(h, slug)),
		)
	},
})
