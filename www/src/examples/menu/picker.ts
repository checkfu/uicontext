import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Menu } from "../../../../src/Menu.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { only } from "../../../../src/Emit.ts"

const styles = stylex.create({
	stack: { display: "grid", justifyItems: "center", gap: space.lg },
	status: { margin: 0, fontSize: font.sm, color: color.muted },
})

const models = { fast: "Fast", balanced: "Balanced", deep: "Deep" } as const

const Message = UiSchema.TaggedEnum({ PickedModel: { value: Schema.String } })

export const ModelPicker = Html.component({
	name: "ModelPicker",
	model: Schema.Struct({ model: Schema.String }),
	message: Message,
}).make({
	init: () => ({ model: "balanced" }),
	update: { PickedModel: ($, { value }) => $.evolve({ model: value }) },
	view: (h, { model }) =>
		h.div.attrs(sx(styles.stack)).children(
			Menu(h, {
				props: {
					label: models[model as keyof typeof models] ?? model,
					emphasis: "ghost",
					closeOnPick: true,
					entries: [{ _tag: "Radio", group: "model", label: "Model", value: model, options: Object.entries(models).map(([value, label]) => ({ value, label })) }],
				},
				onEmit: only({ RequestedPickRadio: ({ value }) => Message.PickedModel({ value }) }),
			}),
			h.p.attrs({ role: "status", ...sx(styles.status) }).children(`Runs on ${(models[model as keyof typeof models] ?? model).toLowerCase()}.`),
		),
})

export const example = {
	title: "Picker",
	description: "With closeOnPick, choosing a value closes the menu, as a picker's does, the one it already shows included. The button shows the choice.",
	order: 3,
}
