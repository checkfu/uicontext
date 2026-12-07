import { Component, UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Button, buttonStyle } from "../../src/Button.ts"
import { Toggle } from "../../src/Toggle.ts"
import { Dialog } from "../../src/Dialog.ts"
import { sx } from "../../src/Sx.ts"
import { insetFreeClass } from "./PreviewAttrs.ts"
import { TrackIndicator } from "./Motion.ts"
import { hasPhone, PhoneStage } from "./Phone.ts"
import { isSectionSlug, preloadSection, renderPreview } from "./sections/index.ts"
import { Directed, DirectionToggle, PreviewDirection, PreviewTheme, previewThemes, ThemeDots } from "./Themes.ts"

const Message = UiSchema.TaggedEnum({
	PickedTheme: { theme: PreviewTheme },
	PickedDirection: { direction: PreviewDirection },
	PickedPhone: { phone: Schema.Boolean },
	Toggled: {},
	DialogChanged: { open: Schema.Boolean },
})

const ControlPreview = Component.lazy("ControlPreview", () =>
	import("./ControlPreview.ts").then(({ ControlPreview }) => ControlPreview),
)
const ProsePreview = Component.lazy("ProsePreview", async () => {
	const { Prose } = await import("../../src/Prose.ts")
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
		case "toggle":
		case "dialog": return Promise.resolve()
		case "markdown": return ProsePreview.preload()
		default: return ControlPreview.preload()
	}
}

export const Preview = Html.component({
	name: "ComponentPreview",
	props: Schema.Struct({ slug: Schema.String, item: Schema.String }),
	model: Schema.Struct({ theme: PreviewTheme, direction: PreviewDirection, phone: Schema.Boolean, toggled: Schema.Boolean, dialog: Schema.Boolean }),
	message: Message,
	restore: false,
}).make({
	init: () => ({ theme: "default", direction: "ltr", phone: false, toggled: false, dialog: false }),
	update: {
		PickedTheme: ($, { theme }) => $.evolve({ theme }),
		PickedDirection: ($, { direction }) => $.evolve({ direction }),
		PickedPhone: ($, { phone }) => $.evolve({ phone }),
		Toggled: ($) => $.evolve({ toggled: !$.model.toggled }),
		DialogChanged: ($, { open }) => $.evolve({ dialog: open }),
	},
	view: (h, { theme, direction, phone, toggled, dialog }): View.Content<typeof Message.Type> => {
		const { slug, item } = h.props
		const row = (children: View.Children<typeof Message.Type, never>) =>
			h.div.attr("class", "preview-row").children(children)
		const fallback = (result: { readonly _tag: string }) => h.p.attrs({ role: "status", class: "preview-wait" }).children(
			result._tag === "Failure" ? "Couldn’t load this preview. Reload to retry." : "Loading preview…",
		)
		const example = (): View.Content<typeof Message.Type> => {
			if (isSectionSlug(slug)) return renderPreview(h, slug, item)
			switch (slug) {
				case "toggle":
					return row([
						Toggle(h, { pressed: !toggled }).on("click", Message.Toggled()).children("Pin"),
						Toggle(h, { pressed: toggled, iconOnly: true }).attr("aria-label", "Bold").on("click", Message.Toggled()).children("B"),
					])
				case "button":
					return h.div.attr("class", "preview-stack").children(
						row([
							Button(h, { tone: "primary" }).children("Save changes"),
							Button(h).children("Cancel"),
							Button(h, { emphasis: "ghost" }).children("Details"),
						]),
						row([
							Button(h, { tone: "success", emphasis: "soft" }).children("Approve"),
							Button(h, { tone: "warning", emphasis: "soft" }).children("Snooze"),
							Button(h, { tone: "info", emphasis: "outline" }).children("Learn more"),
							Button(h, { tone: "danger" }).children("Delete"),
						]),
						row([
							Button(h, { size: "sm" }).children("Small"),
							Button(h, { size: "md" }).children("Medium"),
							Button(h, { size: "lg" }).children("Large"),
						]),
					)
				case "dialog":
					return row([
						Dialog(h, {
							open: dialog,
							onOpenChange: (open) => Message.DialogChanged({ open }),
							title: "Archive this project?",
							description: "Its workflow history will remain available.",
							size: "sm",
							trigger: (d) => d.trigger(h.button).attrs({ type: "button", ...sx(...buttonStyle()) }).children("Open dialog"),
							children: [],
							footer: [
								Button(h, { emphasis: "outline" }).on("click", Message.DialogChanged({ open: false })).children("Cancel"),
								Button(h, { tone: "danger" }).on("click", Message.DialogChanged({ open: false })).children("Archive"),
							],
						}),
					])
				case "markdown":
					return ProsePreview(h, { fallback })
				default:
					return ControlPreview(h, { key: slug, props: { slug }, fallback })
			}
		}
		// The preview follows the page's color-scheme, which `<html data-appearance>` sets.
		const themed = sx(...previewThemes[theme])
		const section = isSectionSlug(slug)
		const phoned = hasPhone(slug)
		const onPhone = phoned && phone
		const stageClass = `example-stage${section ? " example-stage--section" : ""} ${themed.class ?? ""}`
		const tab = (option: boolean, label: string) =>
			h.button.key(label).attrs({ type: "button", "aria-pressed": `${option === onPhone}` }).on("click", Message.PickedPhone({ phone: option })).children(label)
		return h.div.attr("class", "example").children(
			h.div.attr("class", "example-bar").children(
				phoned
					? h.div.attrs({ class: "line-tabs", role: "group", "aria-label": "Show on", "data-copy-skip": "" }).onMount(TrackIndicator({})).children(tab(false, "Preview"), tab(true, "Phone"))
					: h.div.attrs({ class: "line-tabs", "data-indicator": "ready", "data-copy-skip": "" }).children(
						h.span.attrs({ class: "line-tab", "aria-current": "true" }).children("Preview"),
					),
				h.div.attr("class", "example-tools").children(
					DirectionToggle(h, direction, (direction) => Message.PickedDirection({ direction })),
					ThemeDots(h, theme, (option) => Message.PickedTheme({ theme: option })),
				),
			),
			h.div.attr("class", "example-panel").children(
				onPhone
					? PhoneStage(h, slug, theme, direction)
					: h.div
						.attrs({
							...themed,
							id: "active-preview",
							"data-preview": slug,
							"data-preview-item": item,
							"data-copy-skip": "",
							// an app frame drawn in the page, away from the screen's edges, leaves no room for a notch
							class: slug === "app-shell" ? insetFreeClass(stageClass) : stageClass,
							dir: direction,
						})
						.children(Directed(h, direction, () => h.div.attr("class", "example-stage-inner").children(example()))),
			),
		)
	},
})
