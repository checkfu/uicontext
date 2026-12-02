import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../src/Button.ts"
import { showToast, Toaster, ToastPreview, ToastProvider } from "../../../src/Toast.ts"
import { sx } from "../../../src/Sx.ts"
import { color, font } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

const styles = stylex.create({
	status: { margin: 0, fontSize: font.sm, color: color.muted },
})

const DemoMessage = UiSchema.TaggedEnum({
	ClickedArchive: {},
	ClickedSave: {},
	ClickedFail: {},
	ClickedLong: {},
})

// Inside the Toaster, so its update can send to the provider.
const ToastDemo = Html.component({
	name: "ToastDemo",
	props: Schema.Struct({ restored: Schema.Number }),
	model: Schema.Struct({ count: Schema.Number }),
	message: DemoMessage,
}).make({
	init: () => ({ count: 0 }),
	update: {
		ClickedArchive: ($) =>
			$.evolve({ count: (n) => n + 1 }).send(
				ToastProvider,
				showToast({ id: `archived:${$.model.count}`, title: "Issue archived", description: "ENG-142 moved to the archive." }),
			),
		ClickedSave: ($) =>
			$.send(ToastProvider, showToast({ id: "saved", title: "Changes saved", variant: "success" })),
		ClickedFail: ($) =>
			$.send(
				ToastProvider,
				showToast({ id: "failed", title: "Couldn't sync your calendar", description: "Reconnect it from Settings → Connections.", variant: "danger" }),
			),
		ClickedLong: ($) =>
			$.send(
				ToastProvider,
				showToast({ id: "export", title: "Export ready", description: "Your workspace export stays here until you close it.", timeout: 0 }),
			),
	},
	view: (h) =>
		h.div.attrs(sx(gallery.column)).children(
			h.div.attrs(sx(gallery.row)).children(
				Button(h).on("click", DemoMessage.ClickedArchive()).children("Archive issue"),
				Button(h).on("click", DemoMessage.ClickedSave()).children("Save changes"),
				Button(h).on("click", DemoMessage.ClickedFail()).children("Sync calendar"),
				Button(h, { emphasis: "ghost" }).on("click", DemoMessage.ClickedLong()).children("Export workspace"),
			),
			h.p.attrs({ role: "status", ...sx(styles.status) }).children(
				h.props.restored === 0 ? "Undo restores an archived issue." : `Restored ${h.props.restored} ${h.props.restored === 1 ? "issue" : "issues"}.`,
			),
			// a stack as it looks on screen; the buttons above post real toasts at the bottom right
			ToastPreview(h, {
				toasts: [
					{ id: "saved", title: "Changes saved", variant: "success" },
					{ id: "archived", title: "Issue archived", description: "ENG-142 moved to the archive.", action: "Undo" },
					{ id: "failed", title: "Couldn't sync your calendar", description: "Reconnect it from Settings → Connections.", variant: "danger" },
				],
			}),
		),
})

const Message = UiSchema.TaggedEnum({ ClickedUndo: { id: Schema.String } })

export const ToastSection = Html.component({
	name: "ToastSection",
	model: Schema.Struct({ restored: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ restored: 0 }),
	update: { ClickedUndo: ($) => $.evolve({ restored: (n) => n + 1 }) },
	view: (h, model) =>
		Section(h, {
			title: "Toast",
			children: [
				Toaster(h, {
					action: (toast) =>
						toast.id.startsWith("archived:") ? { label: "Undo", message: Message.ClickedUndo({ id: toast.id }) } : undefined,
					children: [ToastDemo(h, { props: { restored: model.restored } })],
				}),
			],
		}),
})
