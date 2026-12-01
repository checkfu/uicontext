import { Component, UiSchema } from "@effect/ui"
import type { View } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { Button as RegistryButton } from "../../registry/button.ts"
import { Button, Toggle } from "../../src/Button.ts"
import { Dialog, DialogFooter, DialogHeader } from "../../src/Dialog.ts"
import { sx } from "../../src/Sx.ts"
import { builderColor, trackerColor, workspaceColor, workspaceFont } from "../../src/themes.stylex.ts"
import { isSectionSlug, preloadSection, renderPreview } from "./sections/index.ts"

const Theme = Schema.Literals(["default", "workspace", "tracker", "builder"])
const themes = {
	default: [],
	workspace: [workspaceColor, workspaceFont],
	tracker: [trackerColor],
	builder: [builderColor],
} as const
const Message = UiSchema.TaggedEnum({ ChoseTheme: { theme: Theme }, Toggled: {}, DialogChanged: { open: Schema.Boolean } })
const ControlPreview = Component.lazy("ControlPreview", () =>
	import("./ControlPreview.ts").then(({ ControlPreview }) => ControlPreview),
)
const ProsePreview = Component.lazy("ProsePreview", async () => {
	const { Prose } = await import("../../src/kit/Prose.ts")
	return Html.component({ name: "ProsePreview", model: Schema.Struct({}), message: Schema.Never }).make({
		init: () => ({}),
		update: ($) => $.model,
		view: (h) => h.div.attr("class", "preview-wide").children(
			Prose(
				h,
				"## Release notes\n\nThe dashboard now keeps your **saved filters** and remembers the last view.\n\n- Pick a different workspace.\n- Press `Enter` to open an item.\n\n> Changes apply to your account.",
			),
		),
	})
})

/** Loads the code-split module the preview of `slug` renders, if it has one. */
export const preloadPreview = (slug: string): Promise<void> => {
	if (isSectionSlug(slug)) return preloadSection(slug)
	switch (slug) {
		case "button":
		case "button-family":
		case "dialog": return Promise.resolve()
		case "prose": return ProsePreview.preload()
		default: return ControlPreview.preload()
	}
}

export const Preview = Html.component({
	name: "ComponentPreview",
	props: Schema.Struct({ slug: Schema.String, item: Schema.String }),
	model: Schema.Struct({ theme: Theme, toggled: Schema.Boolean, dialog: Schema.Boolean }),
	message: Message,
	restore: false,
}).make({
	init: () => ({ theme: "default", toggled: false, dialog: false }),
	update: {
		ChoseTheme: ($, { theme }) => $.evolve({ theme }),
		Toggled: ($) => $.evolve({ toggled: !$.model.toggled }),
		DialogChanged: ($, { open }) => $.evolve({ dialog: open }),
	},
	view: (h, { theme, toggled, dialog }): View.Content<typeof Message.Type> => {
		const { slug, item } = h.props
		const row = (children: View.Children<typeof Message.Type, never>) =>
			h.div.attr("class", "preview-row").children(children)
		const fallback = (result: { readonly _tag: string }) => h.p.attrs({ role: "status", class: "preview-wait" }).children(
			result._tag === "Failure" ? "Couldn’t load this preview. Reload to retry." : "Loading preview…",
		)
		const example = (): View.Content<typeof Message.Type> => {
			if (isSectionSlug(slug)) return renderPreview(h, slug, item)
			switch (slug) {
				case "button":
					return row([
						RegistryButton(h).children("Save changes"),
						RegistryButton(h, { variant: "outline" }).children("Cancel"),
						RegistryButton(h).disabled(true).children("Unavailable"),
					])
				case "button-family":
					return row([
						Button(h, { tone: "primary" }).children("Save changes"),
						Button(h).children("Cancel"),
						Button(h, { emphasis: "ghost" }).children("Details"),
						Toggle(h, { pressed: toggled }).on("click", Message.Toggled()).children("Pin"),
					])
				case "dialog":
					return row([
						Button(h).on("click", Message.DialogChanged({ open: true })).children("Open dialog"),
						Dialog(h, {
							open: dialog,
							onClose: Message.DialogChanged({ open: false }),
							labelledBy: "preview-dialog-title",
							describedBy: "preview-dialog-description",
							size: "sm",
							children: [
								h.div.attr("class", "preview-dialog").children(
									DialogHeader(h, {
										title: "Archive this project?",
										titleId: "preview-dialog-title",
										description: "Its workflow history will remain available.",
										descriptionId: "preview-dialog-description",
									}),
									DialogFooter(h, [
										Button(h, { emphasis: "outline" })
											.on("click", Message.DialogChanged({ open: false })).children("Cancel"),
										Button(h, { tone: "danger" })
											.on("click", Message.DialogChanged({ open: false })).children("Archive"),
									]),
								),
							],
						}),
					])
				case "prose":
					return ProsePreview(h, { fallback })
				default:
					return ControlPreview(h, { key: slug, props: { slug }, fallback })
			}
		}
		// The preview follows the page's color-scheme, which `<html data-appearance>` sets.
		const themed = sx(...themes[theme])
		const section = isSectionSlug(slug)
		return h.div.attr("class", "component-preview").children(
			h.div.attr("class", "preview-bar").children(
				h.span.attr("class", "preview-label").children("Preview"),
				h.select
					.attrs({ class: "preview-theme", "aria-label": "Preview theme" })
					.value(theme)
					.on("change", ({ value }) => (Schema.is(Theme)(value) ? Message.ChoseTheme({ theme: value }) : undefined))
					.children(
						Theme.literals.map((option) =>
							h.option
								.key(option)
								.attr("value", option)
								.children(option[0]!.toUpperCase() + option.slice(1)),
						),
					),
			),
			h.div
				.attrs({
					...themed,
					id: "active-preview",
					"data-preview": slug,
					"data-preview-item": item,
					class: `preview-content${section ? " preview-content--section" : ""} ${themed.class ?? ""}`,
				})
				.children(example()),
		)
	},
})
