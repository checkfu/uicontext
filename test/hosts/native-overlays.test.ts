import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import type { ConfirmDialog as WebConfirmDialog, DialogOptions as WebDialogOptions } from "../../src/Dialog.ts"
import { Button } from "../../src/native/Button.ts"
import { ConfirmDialog, type ConfirmDialogOptions, Dialog, type DialogOptions } from "../../src/native/Dialog.ts"
import { themeFor, themeSource } from "../../src/native/Theme.ts"
import { role, styleOf } from "./native.ts"

// The native overlays, drawn on the test host: they open over the screen in a native modal, say what
// they are to a screen reader, and Back, the dimmed screen and their buttons ask the caller to close.

type Covers<Native, Web> = { readonly [K in keyof Web]-?: K extends keyof Native ? (Web[K] extends Native[K] ? true : K) : K }[keyof Web]
const parity = <T extends true>(_: T) => _

// a phone opens a dialog from its own press, has no form to submit and no StyleX; the body and footer take native views
parity<Covers<DialogOptions<never>, Omit<WebDialogOptions<never, [], []>, "trigger" | "onSubmit" | "style" | "children" | "footer">>>(true)
// the body takes native views
parity<Covers<ConfirmDialogOptions<never>, Omit<Parameters<typeof WebConfirmDialog<never>>[1], "body">>>(true)

const press = { x: 0, y: 0 }
const dark = { name: "default", scheme: "dark", reduceMotion: false, fonts: {} } as const

const Message = UiSchema.TaggedEnum({
	ChangedDialog: { open: Schema.Boolean },
	AskedDelete: {},
	Cancelled: {},
	Deleted: {},
})

const DialogScreen = Native.component({
	name: "DialogScreen",
	props: Schema.Struct({ alert: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({ dialog: Schema.Boolean, confirm: Schema.Boolean, deleted: Schema.Number }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ dialog: false, confirm: false, deleted: 0 }),
	update: {
		ChangedDialog: ($, { open }) => $.evolve({ dialog: open }),
		AskedDelete: ($) => $.evolve({ confirm: true }),
		Cancelled: ($) => $.evolve({ confirm: false }),
		Deleted: ($) => $.evolve({ confirm: false, deleted: (n) => n + 1 }),
	},
	view: (h, model) =>
		h.view.children(
			h.text.children(`Deleted ${model.deleted}`),
			Button(h, { label: "Rename", onPress: Message.ChangedDialog({ open: true }) }),
			Button(h, { label: "Delete", tone: "danger", onPress: Message.AskedDelete() }),
			Dialog(h, {
				key: "rename",
				open: model.dialog,
				title: "Rename project",
				description: "Everyone sees the new name.",
				...(h.props.alert === true ? { alert: true } : {}),
				onOpenChange: (open) => Message.ChangedDialog({ open }),
				children: [h.text.children("Name field")],
				footer: [Button(h, { label: "Save", tone: "accent", onPress: Message.ChangedDialog({ open: false }) })],
			}),
			ConfirmDialog(h, {
				open: model.confirm,
				title: "Delete Website?",
				description: "This can't be undone.",
				confirmLabel: "Delete project",
				onCancel: Message.Cancelled(),
				onConfirm: Message.Deleted(),
			}),
		),
})

describe("native overlays", () => {
	it("Dialog: opens over the screen, named by its title; Back and the dimmed screen ask to close", () => {
		const s = Scene.start(DialogScreen, {})
		s.expect(Locator.tag("modal")).toBeAbsent()
		s.fire(role("button", { name: "Rename" }), "press", press)
		s.expect(Locator.tag("modal")).toExist().expect(Locator.text("Everyone sees the new name.")).toExist()
		s.expect(role("heading", { name: "Rename project" })).toExist()
		s.fire(Locator.tag("modal"), "requestClose", {})
		s.expect(Locator.tag("modal")).toBeAbsent()
		s.fire(role("button", { name: "Rename" }), "press", press)
		s.fire(role("button", { name: "Save" }), "press", press)
		s.expect(Locator.tag("modal")).toBeAbsent()
	})

	it("Dialog: an alert reads as one and keeps the dimmed screen from closing it", () => {
		const s = Scene.start(DialogScreen, { alert: true })
		s.fire(role("button", { name: "Rename" }), "press", press)
		s.expect(role("alert", { name: "Rename project" })).toExist()
		s.expect(Locator.tag("modal")).toExist()
	})

	it("ConfirmDialog: Cancel and Back cancel, the danger button confirms", () => {
		const s = Scene.start(DialogScreen, {})
		s.fire(role("button", { name: "Delete" }), "press", press)
		s.fire(role("button", { name: "Cancel" }), "press", press)
		s.expect(Locator.tag("modal")).toBeAbsent()
		s.fire(role("button", { name: "Delete" }), "press", press)
		s.fire(Locator.tag("modal"), "requestClose", {})
		s.expect(Locator.tag("modal")).toBeAbsent().expect(Locator.text("Deleted 0")).toExist()
		s.fire(role("button", { name: "Delete" }), "press", press)
		const confirm = role("button", { name: "Delete project" })
		expect(styleOf(s.get(confirm)).backgroundColor).toBe(themeFor({ ...dark, scheme: "light" }).color.danger)
		s.fire(confirm, "press", press)
		s.expect(Locator.text("Deleted 1")).toExist().expect(Locator.tag("modal")).toBeAbsent()
	})

	it("Dialog: draws in the scheme the theme provider shares", () => {
		const s = Scene.start(DialogScreen, {})
		s.shared(themeSource.owner, dark)
		s.fire(role("button", { name: "Rename" }), "press", press)
		const panel = Locator.make("panel", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityViewIsModal === true))
		expect(styleOf(s.get(panel)).backgroundColor).toBe(themeFor(dark).color.overlay)
	})
})
