import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { examplesOf, previewOf, tabName } from "./examples/index.ts"
import { CodeBlock } from "./CodeBlock.ts"
import { componentOf, installCommand } from "./components.ts"
import { fileSource } from "./ExampleSource.ts"
import { insetFreeClass } from "./PreviewAttrs.ts"
import { TrackIndicator } from "./Motion.ts"
import { hasPhone, PhoneStage } from "./Phone.ts"
import { DataToggle, Directed, DirectionToggle, PreviewDirection } from "./Themes.ts"
import { sx } from "../../src/Sx.ts"
import { codeTab, example as frame, stage, waitAttrs } from "./stage.ts"
import { stageMarker } from "./site.stylex.ts"
import { lineTabs } from "./controls.ts"

// One example on a component page: Preview and Code tabs, the preview staged on a clean canvas in
// any of the registry's themes, and the example's source with the sample data it imports. The
// preview and the code come from the same file, so what you see is what you copy.

const pieces = new Intl.ListFormat("en", { type: "conjunction" })

const Tab = Schema.Literals(["preview", "code", "phone"])
const tabLabels = { preview: "Preview", code: "Code", phone: "Native" } as const
const Data = Schema.Literals(["sample", "worst"])
const Message = UiSchema.TaggedEnum({
	ClickedData: { data: Data },
	ClickedTab: { tab: Tab },
	ClickedFile: { file: Schema.String },
	ClickedDirection: { direction: PreviewDirection },
})

export const ExampleBlock = Html.component({
	name: "ExampleBlock",
	props: Schema.Struct({
		slug: Schema.String,
		/** the example's file name without `.ts`: "demo", "sizes" */
		name: Schema.String,
		/** the direction control: on the page's top preview only */
		tools: Schema.optional(Schema.Boolean),
	}),
	model: Schema.Struct({ tab: Tab, file: Schema.String, direction: PreviewDirection, data: Data }),
	message: Message,
	restore: false,
}).make({
	init: () => ({ tab: "preview", file: "", direction: "ltr", data: "sample" }),
	update: {
		ClickedData: ($, { data }) => $.evolve({ data, file: "" }),
		ClickedTab: ($, { tab }) => $.evolve({ tab }),
		ClickedFile: ($, { file }) => $.evolve({ file }),
		ClickedDirection: ($, { direction }) => $.evolve({ direction }),
	},
	view: (h, { tab, file, direction, data }): View.Content<typeof Message.Type> => {
		const { slug, name, tools = false } = h.props
		const item = examplesOf(slug)
		const listed = [item?.demo, ...(item?.examples ?? [])].find((e) => e?.name === name)
		if (listed === undefined) return h.p.attrs(waitAttrs()).children("This example is missing.")
		// the demo can show its component under the worst realistic data instead
		const worst = listed === item?.demo ? item.worst : undefined
		const example = worst !== undefined && data === "worst" ? worst : listed
		const shownFile = example.files.includes(file) ? file : example.file
		const tabId = (id: string) => h.id("tab", id)
		const panelId = (id: string) => h.id("panel", id)
		const fallback = (result: { readonly _tag: string }) => h.p.attrs(waitAttrs()).children(
			result._tag === "Failure" ? "Couldn’t load this example. Reload to retry." : "Loading example…",
		)
		const codeFallback = (result: { readonly _tag: string }) => h.p.attrs(waitAttrs(true)).children(
			result._tag === "Failure" ? "Couldn’t load this file. Reload to retry." : "Loading code…",
		)
		const Preview = previewOf(example.file)
		const Source = fileSource(shownFile)
		// the items it needs beside this page's: its install line
		const uses = example.uses?.split(" ") ?? []
		const stageAttrs = sx(stage.root, tools && stage.top, example.stage === "fill" && stage.fill, stageMarker)
		return h.div.attrs({ "data-example-name": name, ...sx(frame.root) }).children(
			// the page's top example sits under the page title; the others under their own
			h.div.attrs(sx(frame.bar, !tools && frame.barBelowTitle)).children(
				h.div.attrs({ role: "tablist", "aria-label": `${example.title} example`, ...sx(lineTabs.row) }).onMount(TrackIndicator({})).children(
					// the page's top example also shows the piece's native view, when the build drew it
					Tab.literals.filter((option) => option !== "phone" || (tools && hasPhone(slug))).map((option) =>
						h.button.key(option).attrs({
							type: "button",
							role: "tab",
							id: tabId(option),
							"aria-selected": `${option === tab}`,
							"aria-controls": panelId(option),
							tabindex: option === tab ? "0" : "-1",
							...sx(lineTabs.tab),
						}).on("click", Message.ClickedTab({ tab: option })).children(tabLabels[option]),
					),
				),
				h.div.attrs(sx(frame.tools)).children(
					worst === undefined ? null : DataToggle(h, { current: data, options: Data.literals, choose: (data) => Message.ClickedData({ data }), hidden: tab === "phone" }),
					tools && DirectionToggle(h, direction, (direction) => Message.ClickedDirection({ direction }), tab === "code"),
				),
			),
			h.div.attrs({ id: panelId("preview"), role: "tabpanel", "aria-labelledby": tabId("preview"), "data-example-panel": "", hidden: tab === "preview" ? undefined : "", ...sx(frame.panel) }).children(
				h.div.attrs({
					// an app frame drawn in the page, away from the screen's edges, leaves no room for a notch
					class: slug === "app-shell" ? insetFreeClass(stageAttrs.class ?? "") : stageAttrs.class,
					style: stageAttrs.style,
					"data-copy-skip": "",
					"data-example": slug,
					"data-stage": example.stage ?? "center",
					dir: direction,
				}).children(Directed(h, direction, () =>
					h.div.attrs(sx(stage.inner, example.stage === "fill" && stage.innerFill)).children(
						example.still === undefined
							? Preview(h, { key: example.file, fallback })
							// the overlay at rest under its trigger: a picture, inert and hidden from assistive technology
							: h.div.attrs(sx(stage.withStill)).children(
								Preview(h, { key: example.file, fallback }),
								h.div.attrs({ inert: "", "aria-hidden": "true", "data-still": "", ...sx(stage.still) }).children(
									previewOf(example.still)(h, { key: example.still, fallback: () => h.span }),
								),
							),
					),
				)),
			),
			tab !== "phone" ? null : h.div.attrs({ id: panelId("phone"), role: "tabpanel", "aria-labelledby": tabId("phone"), "data-example-panel": "", ...sx(frame.panel) }).children(
				PhoneStage(h, slug, direction),
			),
			h.div.attrs({ id: panelId("code"), role: "tabpanel", "aria-labelledby": tabId("code"), "data-example-panel": "", hidden: tab === "code" ? undefined : "", ...sx(frame.panel, frame.codePanel) }).children(
				example.files.length === 1 ? null : h.div.attrs(sx(codeTab.head)).children(
					h.div.attrs({ role: "group", "aria-label": "Files", ...sx(codeTab.files) }).children(
						example.files.map((path) =>
							h.button.key(path).attrs({ type: "button", "aria-pressed": `${path === shownFile}`, "data-copy-skip": "", ...sx(codeTab.file) })
								.on("click", Message.ClickedFile({ file: path })).children(tabName(path)),
						),
					),
				),
				uses.length === 0 ? null : h.div.attrs(sx(codeTab.uses)).children(
					h.p.attrs(sx(codeTab.usesText)).children(`This example also uses ${pieces.format(uses.map((slug) => componentOf(slug)?.title ?? "Domain"))}. Install ${uses.length === 1 ? "it" : "them"} too:`),
					CodeBlock(h, { key: `uses:${example.uses}`, props: { source: installCommand(...uses), label: "the install command for what this example also uses", lang: "sh" } }),
				),
				Source(h, { key: shownFile, fallback: codeFallback }),
			),
		)
	},
})
