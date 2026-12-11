import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Badge } from "../src/Badge.ts"
import { Checkbox } from "../src/Checkbox.ts"
import { FormField } from "../src/FormControls.ts"
import { formatKeys, keysOf, spokenKeys, splitKeys } from "../src/Kbd.ts"
import { ariaShortcut, eventOf, itemsOf, Menu, type MenuEntry, MenuEvents } from "../src/Menu.ts"
import { RadioGroup } from "../src/RadioGroup.ts"
import { indicatorPlace, SegmentedControl } from "../src/SegmentedControl.ts"
import { Switch } from "../src/Switch.ts"
import { closeToast, showToast, variantOf } from "../src/Toast.ts"
import { ssr } from "./kit-harness.ts"

describe("Kbd", () => {
	it("splits a combination written with plus signs, as symbols, or as a list", () => {
		expect(splitKeys("mod+k")).toEqual(["mod", "k"])
		expect(splitKeys("Shift + Enter")).toEqual(["Shift", "Enter"])
		expect(splitKeys("⌘⇧P")).toEqual(["⌘", "⇧", "P"])
		expect(splitKeys("mod++")).toEqual(["mod", "+"])
		expect(splitKeys("+")).toEqual(["+"])
		expect(splitKeys(["alt", " left "])).toEqual(["alt", "left"])
		expect(splitKeys("Esc")).toEqual(["Esc"])
	})

	it("shows symbols on a Mac and names elsewhere, and always speaks words", () => {
		expect(keysOf("mod+k")).toEqual([{ cap: "⌘", spoken: "Command" }, { cap: "K", spoken: "K" }])
		expect(keysOf("mod+shift+p", { mac: false }).map((key) => key.cap)).toEqual(["Ctrl", "Shift", "P"])
		expect(formatKeys("mod+k")).toBe("⌘K")
		expect(formatKeys("mod+k", { mac: false })).toBe("Ctrl+K")
		expect(spokenKeys("⌘⇧P")).toBe("Command Shift P")
		expect(spokenKeys("mod+enter", { mac: false })).toBe("Control Enter")
		expect(spokenKeys("mod++")).toBe("Command Plus")
	})

	it("names keys for aria-keyshortcuts", () => {
		expect(ariaShortcut("mod+k")).toBe("Control+K")
		expect(ariaShortcut("cmd+shift+c")).toBe("Meta+Shift+C")
		expect(ariaShortcut("r")).toBe("R")
	})
})

describe("Segmented Control", () => {
	const segments = [{ value: "list" }, { value: "board" }, { value: "timeline" }]
	it("places the indicator on the picked segment, and nowhere without one", () => {
		expect(indicatorPlace(segments, "list")).toBe(0)
		expect(indicatorPlace(segments, "timeline")).toBe(2)
		expect(indicatorPlace(segments, null)).toBeUndefined()
		expect(indicatorPlace(segments, "gone")).toBeUndefined()
	})
})

describe("Toast", () => {
	it("builds the provider's messages from a toast's content", () => {
		expect(showToast({ id: "saved", title: "Saved", variant: "success" })).toEqual({
			_tag: "RequestedAdd",
			toast: { id: "saved", title: "Saved", type: "success" },
		})
		expect(showToast({ id: "x", title: "Hi", description: "There", timeout: 0 }).toast).toEqual({
			id: "x",
			title: "Hi",
			type: "neutral",
			description: "There",
			timeout: 0,
		})
		expect(closeToast("x")).toEqual({ _tag: "RequestedClose", id: "x" })
		expect(variantOf({ type: "danger" })).toBe("danger")
		expect(variantOf({ type: "loading" })).toBe("neutral")
	})
})

const entries: ReadonlyArray<MenuEntry> = [
	{ _tag: "Item", value: "rename", label: "Rename", shortcut: "r" },
	{ _tag: "Checkbox", value: "pinned", label: "Pinned", checked: false },
	{ _tag: "Separator" },
	{ _tag: "Radio", group: "sort", value: "updated", options: [{ value: "updated", label: "Updated" }, { value: "created", label: "Created" }] },
	{ _tag: "Radio", group: "density", value: null, options: [{ value: "updated", label: "Same value, other group" }] },
	{ _tag: "Item", value: "archive", label: "Archive", disabled: true },
	{ _tag: "Submenu", value: "move", label: "Move to", entries: [{ _tag: "Item", value: "move:billing", label: "Billing" }] },
]

describe("Menu", () => {
	it("lists the pickable rows in drawing order, keeping radio values apart by group", () => {
		expect(itemsOf(entries).map((item) => item.value)).toEqual([
			"rename",
			"pinned",
			"radio:sort:updated",
			"radio:sort:created",
			"radio:density:updated",
			"archive",
			"move",
		])
		expect(itemsOf(entries).find((item) => item.value === "radio:sort:updated")?.checked).toBe(true)
	})

	it("turns a pick into the event the caller hears", () => {
		expect(eventOf(entries, "rename", undefined)).toEqual(MenuEvents.RequestedPick({ value: "rename" }))
		expect(eventOf(entries, "pinned", true)).toEqual(MenuEvents.RequestedToggle({ value: "pinned", checked: true }))
		expect(eventOf(entries, "pinned", undefined)).toEqual(MenuEvents.RequestedToggle({ value: "pinned", checked: true }))
		expect(eventOf(entries, "radio:sort:created", true)).toEqual(MenuEvents.RequestedPickRadio({ group: "sort", value: "created" }))
		expect(eventOf(entries, "radio:density:updated", true)).toEqual(MenuEvents.RequestedPickRadio({ group: "density", value: "updated" }))
		expect(eventOf(entries, "move:billing", undefined)).toEqual(MenuEvents.RequestedPick({ value: "move:billing" }))
		// the current radio value, a disabled item, a submenu's own row and unknown values ask nothing
		expect(eventOf(entries, "radio:sort:updated", true)).toBeUndefined()
		expect(eventOf(entries, "archive", undefined)).toBeUndefined()
		expect(eventOf(entries, "move", undefined)).toBeUndefined()
		expect(eventOf(entries, "nope", undefined)).toBeUndefined()
	})

	it("closes on an action, stays open on a checkbox, and tells its caller", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(Menu, { label: "Actions", entries })
					s.send({ _tag: "RequestedOpenMenu" })
					expect(s.model).toEqual({ open: true, submenu: null, query: "" })
					s.send({ _tag: "PickedMenuItem", value: "pinned", checked: true }).emitted(
						MenuEvents.RequestedToggle({ value: "pinned", checked: true }),
					)
					expect(s.model.open).toBe(true)
					s.send({ _tag: "RequestedOpenSubmenu", value: "move" })
					expect(s.model.submenu).toBe("move")
					s.send({ _tag: "PickedMenuItem", value: "move:billing" }).emitted(MenuEvents.RequestedPick({ value: "move:billing" }))
					expect(s.model).toEqual({ open: false, submenu: null, query: "" })
				}),
			),
		))

	it("closes on a radio pick with closeOnPick, and a checkbox still leaves it open", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const plain = yield* Story.make(Menu, { label: "View", entries })
					plain.send({ _tag: "RequestedOpenMenu" })
					plain.send({ _tag: "PickedMenuItem", value: "radio:sort:created", checked: true }).emitted(MenuEvents.RequestedPickRadio({ group: "sort", value: "created" }))
					expect(plain.model.open).toBe(true)
					const picker = yield* Story.make(Menu, { label: "View", entries, closeOnPick: true })
					picker.send({ _tag: "RequestedOpenMenu" })
					picker.send({ _tag: "PickedMenuItem", value: "pinned", checked: true }).emitted(MenuEvents.RequestedToggle({ value: "pinned", checked: true }))
					expect(picker.model.open).toBe(true)
					picker.send({ _tag: "PickedMenuItem", value: "radio:sort:created", checked: true }).emitted(
						MenuEvents.RequestedPickRadio({ group: "sort", value: "created" }),
					)
					expect(picker.model).toEqual({ open: false, submenu: null, query: "" })
				}),
			),
		))

	it("won't open while disabled", () =>
		Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const s = yield* Story.make(Menu, { label: "Actions", entries, disabled: true })
					s.send({ _tag: "RequestedOpenMenu" })
					expect(s.model.open).toBe(false)
				}),
			),
		))
})

const Message = UiSchema.TaggedEnum({ Changed: { value: Schema.String } })
const changed = (value: string) => Message.Changed({ value })

const Controls = Html.component({ name: "Controls", model: Schema.Struct({}), message: Message }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		h.form.children(
			Checkbox(h, { key: "mixed", checked: false, indeterminate: true, label: "All", name: "all", onToggle: () => changed("all") }),
			FormField(h, { id: "terms", label: "Accept the terms", description: "Read them first.", error: "Required.", layout: "inline" }, (field) =>
				Checkbox(h, { key: "terms", checked: true, name: "terms", field, onToggle: () => changed("terms") }),
			),
			FormField(h, { id: "digest", label: "Weekly digest", layout: "inline-end" }, (field) =>
				Switch(h, { checked: true, name: "digest", field, onToggle: () => changed("digest") }),
			),
			FormField(h, { id: "plan", label: "Plan", group: true }, (field) =>
				RadioGroup(h, {
					key: "plan",
					id: field.id,
					value: "team",
					name: "plan",
					options: [{ value: "free", label: "Free", description: "For one person" }, { value: "team", label: "Team" }],
					field,
					onChange: changed,
				}),
			),
			SegmentedControl(h, { key: "view", label: "View", value: "board", options: [{ value: "list", label: "List" }, { value: "board", label: "Board" }], onChange: changed }),
			Badge(h, { tone: "success", dot: true }).children("Paid"),
		),
})

describe("Choice controls on the server", () => {
	it("render their roles, states and form fields before any script runs", async () => {
		const html = await ssr(Controls, {})
		expect(html).toMatch(/role="checkbox"[^>]*aria-checked="mixed"/)
		expect(html).toMatch(/<input type="hidden" name="terms" value="on"/)
		expect(html).toMatch(/role="switch"[^>]*aria-checked="true"/)
		expect(html).toMatch(/role="radiogroup"/)
		expect(html).toMatch(/<input type="hidden" name="plan" value="team"/)
		expect(html).toContain("Paid")
	})

	it("wire a field's label, description and error to the control", async () => {
		const html = await ssr(Controls, {})
		// a checkbox and a switch are labelled by <label for>, and described by the hint and the error
		expect(html).toMatch(/<label[^>]*for="terms"/)
		expect(html).toMatch(/id="terms"[^>]*aria-describedby="terms-description terms-error"|aria-describedby="terms-description terms-error"[^>]*id="terms"/)
		expect(html).toMatch(/role="checkbox"[^>]*aria-invalid="true"|aria-invalid="true"[^>]*role="checkbox"/)
		expect(html).toMatch(/<label[^>]*for="digest"/)
		// a group is named by aria-labelledby, since <label for> can't target it
		expect(html).toMatch(/role="radiogroup"[^>]*aria-labelledby="plan-label"|aria-labelledby="plan-label"[^>]*role="radiogroup"/)
		expect(html).not.toMatch(/<label[^>]*for="plan"/)
		// an option's description is read after its label, not inside it
		expect(html).toMatch(/aria-describedby="plan-free-description"/)
	})

	it("place the segmented control's indicator on the picked segment", async () => {
		const html = await ssr(Controls, {})
		expect(html).toMatch(/aria-label="View"/)
		expect(html.match(/role="radio"/g)?.length).toBe(4)
	})
})
