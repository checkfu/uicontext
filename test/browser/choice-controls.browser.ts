import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Checkbox } from "../../src/Checkbox.ts"
import { FormField } from "../../src/FormControls.ts"
import { RadioGroup } from "../../src/RadioGroup.ts"
import { SegmentedControl } from "../../src/SegmentedControl.ts"
import { Switch } from "../../src/Switch.ts"
import { find, mount, until } from "./harness.ts"

// The choice controls in a real browser: the keys that toggle and pick them, where focus goes, and
// the labels that name them.

const Message = UiSchema.TaggedEnum({
	ToggledTerms: { checked: Schema.Boolean },
	ToggledArchive: { checked: Schema.Boolean },
	ToggledDigest: { checked: Schema.Boolean },
	PickedPlan: { value: Schema.String },
	PickedView: { value: Schema.String },
})

const Host = Html.component({
	name: "Host",
	model: Schema.Struct({
		terms: Schema.Boolean,
		archive: Schema.Boolean,
		digest: Schema.Boolean,
		plan: Schema.String,
		view: Schema.String,
	}),
	message: Message,
}).make({
	init: () => ({ terms: false, archive: false, digest: false, plan: "free", view: "list" }),
	update: {
		ToggledTerms: ($, { checked }) => $.evolve({ terms: checked }),
		ToggledArchive: ($, { checked }) => $.evolve({ archive: checked }),
		ToggledDigest: ($, { checked }) => $.evolve({ digest: checked }),
		PickedPlan: ($, { value }) => $.evolve({ plan: value }),
		PickedView: ($, { value }) => $.evolve({ view: value }),
	},
	view: (h, model) =>
		h.div.children(
			Checkbox(h, {
				key: "terms",
				checked: model.terms,
				label: "I accept the terms",
				onToggle: (checked) => Message.ToggledTerms({ checked }),
			}),
			FormField(h, { id: "archive", label: "Archive finished issues", layout: "inline" }, (field) =>
				Checkbox(h, { key: "archive", checked: model.archive, field, onToggle: (checked) => Message.ToggledArchive({ checked }) }),
			),
			Switch(h, { checked: model.digest, label: "Weekly digest", onToggle: (checked) => Message.ToggledDigest({ checked }) }),
			h.button.attr("id", "before").children("Before"),
			RadioGroup(h, {
				key: "plan",
				id: "plan",
				label: "Plan",
				value: model.plan,
				options: [
					{ value: "free", label: "Free" },
					{ value: "team", label: "Team" },
					{ value: "enterprise", label: "Enterprise", disabled: true },
					{ value: "custom", label: "Custom" },
				],
				onChange: (value) => Message.PickedPlan({ value }),
			}),
			h.button.attr("id", "after").children("After"),
			SegmentedControl(h, {
				key: "view",
				label: "View",
				value: model.view,
				options: [
					{ value: "list", label: "List" },
					{ value: "board", label: "Board" },
					{ value: "timeline", label: "Timeline" },
				],
				onChange: (value) => Message.PickedView({ value }),
			}),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

describe("choice controls in the browser", () => {
	it("Checkbox: Space toggles, Enter doesn't, and its label and a field's label toggle it", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const boxes = () => [...mounted.root.querySelectorAll<HTMLButtonElement>('[role="checkbox"]')]
		await until(() => boxes().length === 2, "two checkboxes")
		const [terms, archive] = boxes() as [HTMLButtonElement, HTMLButtonElement]
		terms.focus()
		await userEvent.keyboard(" ")
		await until(() => terms.getAttribute("aria-checked") === "true", "Space ticks it")
		await userEvent.keyboard("{Enter}")
		// Enter leaves it ticked: had it unticked the box, the label's click would tick it again
		await userEvent.click(mounted.root.querySelector("label span")!)
		await until(() => terms.getAttribute("aria-checked") === "false", "its label unticks it")
		// the field's <label for> names the box and toggles it
		const fieldLabel = mounted.root.querySelector<HTMLLabelElement>('label[for="archive"]')!
		expect(archive.id).toBe("archive")
		await userEvent.click(fieldLabel)
		await until(() => archive.getAttribute("aria-checked") === "true", "the field's label ticks it")
	})

	it("Switch: Space and Enter flip it", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const toggle = await find<HTMLButtonElement>(mounted.root, '[role="switch"]')
		toggle.focus()
		await userEvent.keyboard(" ")
		await until(() => toggle.getAttribute("aria-checked") === "true", "Space turns it on")
		await userEvent.keyboard("{Enter}")
		await until(() => toggle.getAttribute("aria-checked") === "false", "Enter turns it off")
	})

	it("RadioGroup: one Tab stop, and the arrow keys move and pick, skipping a disabled option", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const group = await find(mounted.root, '[role="radiogroup"][id="plan"]')
		const radios = () => [...group.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
		await until(() => radios().length === 4, "four radios")
		const tabbable = radios().filter((r) => r.tabIndex === 0)
		expect(tabbable.length).toBe(1)
		mounted.root.querySelector<HTMLButtonElement>("#before")!.focus()
		await userEvent.keyboard("{Tab}")
		await until(() => document.activeElement === radios()[0], "Tab enters on the picked radio")
		await userEvent.keyboard("{ArrowDown}")
		await until(() => radios()[1]!.getAttribute("aria-checked") === "true", "ArrowDown picks Team")
		expect(document.activeElement).toBe(radios()[1])
		await userEvent.keyboard("{ArrowDown}")
		await until(() => radios()[3]!.getAttribute("aria-checked") === "true", "ArrowDown skips the disabled option")
		expect(document.activeElement).toBe(radios()[3])
		await userEvent.keyboard("{ArrowUp}")
		await until(() => radios()[1]!.getAttribute("aria-checked") === "true", "ArrowUp goes back over it")
		await userEvent.keyboard("{Tab}")
		await until(() => document.activeElement?.id === "after", "Tab leaves the group")
	})

	it("SegmentedControl: the arrow keys move and pick, and the indicator slides", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const group = await find(mounted.root, '[role="radiogroup"][aria-label="View"]')
		const segments = () => [...group.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
		const indicator = () => group.querySelector<HTMLElement>('span[aria-hidden="true"]')!
		await until(() => segments().length === 3, "three segments")
		const start = indicator().getBoundingClientRect().left
		segments()[0]!.focus()
		await userEvent.keyboard("{ArrowRight}")
		await until(() => segments()[1]!.getAttribute("aria-checked") === "true", "ArrowRight picks Board")
		expect(document.activeElement).toBe(segments()[1])
		expect(getComputedStyle(indicator()).translate).not.toBe("0px")
		// once its transition ends it sits over the picked segment
		await until(
			() => Math.abs(indicator().getBoundingClientRect().left - segments()[1]!.getBoundingClientRect().left) < 2,
			"the indicator sits under Board",
		)
		expect(indicator().getBoundingClientRect().left).toBeGreaterThan(start)
	})
})
