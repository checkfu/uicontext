import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { sx } from "../../src/Sx.ts"
import { examplesOf, previewOf, tabName } from "./examples/index.ts"
import { CodeBlock } from "./CodeBlock.ts"
import { componentOf, installCommand } from "./components.ts"
import { fileSource } from "./ExampleSource.ts"
import { insetFreeClass } from "./PreviewAttrs.ts"
import { TrackIndicator } from "./Motion.ts"
import { hasPhone, PhoneStage } from "./Phone.ts"
import { DataToggle, Directed, DirectionToggle, PreviewDirection, PreviewTheme, previewThemes, ThemeDots } from "./Themes.ts"

// One example on a component page: Preview and Code tabs, the preview staged on a clean canvas in
// any of the registry's themes, and the example's source with the sample data it imports. The
// preview and the code come from the same file, so what you see is what you copy.

const pieces = new Intl.ListFormat("en", { type: "conjunction" })

const Tab = Schema.Literals(["preview", "code", "phone"])
const tabLabels = { preview: "Preview", code: "Code", phone: "Phone" } as const
const Data = Schema.Literals(["sample", "worst"])
const Message = UiSchema.TaggedEnum({
	ClickedData: { data: Data },
	ClickedTab: { tab: Tab },
	ClickedFile: { file: Schema.String },
	ClickedTheme: { theme: PreviewTheme },
	ClickedDirection: { direction: PreviewDirection },
})

export const ExampleBlock = Html.component({
	name: "ExampleBlock",
	props: Schema.Struct({
		slug: Schema.String,
		/** the example's file name without `.ts`: "demo", "sizes" */
		name: Schema.String,
		/** the theme and direction controls: on the page's top preview only */
		tools: Schema.optional(Schema.Boolean),
	}),
	model: Schema.Struct({ tab: Tab, file: Schema.String, theme: PreviewTheme, direction: PreviewDirection, data: Data }),
	message: Message,
	restore: false,
}).make({
	init: () => ({ tab: "preview", file: "", theme: "default", direction: "ltr", data: "sample" }),
	update: {
		ClickedData: ($, { data }) => $.evolve({ data, file: "" }),
		ClickedTab: ($, { tab }) => $.evolve({ tab }),
		ClickedFile: ($, { file }) => $.evolve({ file }),
		ClickedTheme: ($, { theme }) => $.evolve({ theme }),
		ClickedDirection: ($, { direction }) => $.evolve({ direction }),
	},
	view: (h, { tab, file, theme, direction, data }): View.Content<typeof Message.Type> => {
		const { slug, name, tools = false } = h.props
		const item = examplesOf(slug)
		const listed = [item?.demo, ...(item?.examples ?? [])].find((e) => e?.name === name)
		if (listed === undefined) return h.p.attr("class", "preview-wait").children("This example is missing.")
		// the demo can show its component under the worst realistic data instead
		const worst = listed === item?.demo ? item.worst : undefined
		const example = worst !== undefined && data === "worst" ? worst : listed
		const shownFile = example.files.includes(file) ? file : example.file
		const tabId = (id: string) => h.id("tab", id)
		const panelId = (id: string) => h.id("panel", id)
		const fallback = (result: { readonly _tag: string }) => h.p.attrs({ role: "status", class: "preview-wait" }).children(
			result._tag === "Failure" ? "Couldn’t load this example. Reload to retry." : "Loading example…",
		)
		const codeFallback = (result: { readonly _tag: string }) => h.p.attrs({ role: "status", class: "preview-wait preview-wait--code" }).children(
			result._tag === "Failure" ? "Couldn’t load this file. Reload to retry." : "Loading code…",
		)
		const themed = sx(...previewThemes[theme])
		const Preview = previewOf(example.file)
		const Source = fileSource(shownFile)
		// the items it needs beside this page's: its install line
		const uses = example.uses?.split(" ") ?? []
		return h.div.attrs({ class: "example", "data-example-name": name }).children(
			h.div.attr("class", "example-bar").children(
				h.div.attrs({ class: "line-tabs", role: "tablist", "aria-label": `${example.title} example` }).onMount(TrackIndicator({})).children(
					// the page's top example also shows the piece's native view, when the build drew it
					Tab.literals.filter((option) => option !== "phone" || (tools && hasPhone(slug))).map((option) =>
						h.button.key(option).attrs({
							type: "button",
							role: "tab",
							id: tabId(option),
							"aria-selected": `${option === tab}`,
							"aria-controls": panelId(option),
							tabindex: option === tab ? "0" : "-1",
						}).on("click", Message.ClickedTab({ tab: option })).children(tabLabels[option]),
					),
				),
				h.div.attr("class", "example-tools").children(
					worst === undefined ? null : DataToggle(h, { current: data, options: Data.literals, choose: (data) => Message.ClickedData({ data }), hidden: tab === "phone" }),
					tools && DirectionToggle(h, direction, (direction) => Message.ClickedDirection({ direction }), tab === "code"),
					tools && ThemeDots(h, theme, (option) => Message.ClickedTheme({ theme: option }), tab === "code"),
				),
			),
			h.div.attrs({ id: panelId("preview"), role: "tabpanel", "aria-labelledby": tabId("preview"), class: "example-panel", hidden: tab === "preview" ? undefined : "" }).children(
				h.div.attrs({
					...themed,
					// an app frame drawn in the page, away from the screen's edges, leaves no room for a notch
					class: slug === "app-shell" ? insetFreeClass(`example-stage ${themed.class ?? ""}`) : `example-stage ${themed.class ?? ""}`,
					"data-copy-skip": "",
					"data-example": slug,
					"data-stage": example.stage ?? "center",
					dir: direction,
				}).children(Directed(h, direction, () =>
					h.div.attr("class", "example-stage-inner").children(
						example.still === undefined
							? Preview(h, { key: example.file, fallback })
							// the overlay at rest under its trigger: a picture, inert and hidden from assistive technology
							: h.div.attr("class", "example-with-still").children(
								Preview(h, { key: example.file, fallback }),
								h.div.attrs({ class: "example-still", inert: "", "aria-hidden": "true", "data-still": "" }).children(
									previewOf(example.still)(h, { key: example.still, fallback: () => h.span }),
								),
							),
					),
				)),
			),
			tab !== "phone" ? null : h.div.attrs({ id: panelId("phone"), role: "tabpanel", "aria-labelledby": tabId("phone"), class: "example-panel" }).children(
				PhoneStage(h, slug, theme, direction),
			),
			h.div.attrs({ id: panelId("code"), role: "tabpanel", "aria-labelledby": tabId("code"), class: "example-panel example-code", hidden: tab === "code" ? undefined : "" }).children(
				example.files.length === 1 ? null : h.div.attr("class", "code-head").children(
					h.div.attrs({ class: "file-tabs", role: "group", "aria-label": "Files" }).children(
						example.files.map((path) =>
							h.button.key(path).attrs({ type: "button", "aria-pressed": `${path === shownFile}`, "data-copy-skip": "" })
								.on("click", Message.ClickedFile({ file: path })).children(tabName(path)),
						),
					),
				),
				uses.length === 0 ? null : h.div.attr("class", "example-uses").children(
					h.p.children(`This example also uses ${pieces.format(uses.map((slug) => componentOf(slug)?.title ?? "Domain"))}. Install ${uses.length === 1 ? "it" : "them"} too:`),
					CodeBlock(h, { key: `uses:${example.uses}`, props: { source: installCommand(...uses), label: "the install command for what this example also uses", lang: "sh" } }),
				),
				Source(h, { key: shownFile, fallback: codeFallback }),
			),
		)
	},
})
