import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { ButtonGroup } from "../../../../src/ButtonGroup.ts"

const Message = UiSchema.TaggedEnum({ Zoomed: { to: Schema.Number } })

export const Zoom = Html.component({ name: "Zoom", model: Schema.Struct({ percent: Schema.Number }), message: Message }).make({
	init: () => ({ percent: 100 }),
	update: { Zoomed: ($, { to }) => $.evolve({ percent: to }) },
	view: (h, { percent }) =>
		ButtonGroup(h, {
			label: "Zoom",
			buttons: [
				(look) => Button(h, { ...look, iconOnly: true }).attr("aria-label", "Zoom out").disabled(percent <= 50).on("click", Message.Zoomed({ to: percent - 25 })).children("−"),
				(look) => Button(h, look).attr("aria-label", `${percent}%, reset zoom`).on("click", Message.Zoomed({ to: 100 })).children(`${percent}%`),
				(look) => Button(h, { ...look, iconOnly: true }).attr("aria-label", "Zoom in").disabled(percent >= 200).on("click", Message.Zoomed({ to: percent + 25 })).children("+"),
			],
		}),
})

export const example = { title: "Joined buttons", description: "The group hands each button its look, so they match and square off where they meet.", order: 1, uses: "button" }
