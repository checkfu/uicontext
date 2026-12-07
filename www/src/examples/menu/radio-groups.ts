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

const sorts = { updated: "Last updated", created: "Created", priority: "Priority" } as const
const densities = { compact: "Compact", comfortable: "Comfortable" } as const

const Message = UiSchema.TaggedEnum({ PickedRadio: { group: Schema.String, value: Schema.String } })

export const ViewOptions = Html.component({
	name: "ViewOptions",
	model: Schema.Struct({ sort: Schema.String, density: Schema.String }),
	message: Message,
}).make({
	init: () => ({ sort: "updated", density: "comfortable" }),
	update: {
		PickedRadio: ($, { group, value }) => (group === "sort" ? $.evolve({ sort: value }) : $.evolve({ density: value })),
	},
	view: (h, { sort, density }) =>
		h.div.attrs(sx(styles.stack)).children(
			Menu(h, {
				props: {
					label: "View",
					emphasis: "ghost",
					entries: [
						{ _tag: "Radio", group: "sort", label: "Sort by", value: sort, options: Object.entries(sorts).map(([value, label]) => ({ value, label })) },
						{ _tag: "Separator" },
						{ _tag: "Radio", group: "density", label: "Density", value: density, options: Object.entries(densities).map(([value, label]) => ({ value, label })) },
					],
				},
				onEmit: only({
					RequestedPickRadio: ({ group, value }) => Message.PickedRadio({ group, value }),
				}),
			}),
			h.p.attrs({ role: "status", ...sx(styles.status) }).children(`Sorted by ${(sorts[sort as keyof typeof sorts] ?? sort).toLowerCase()}, ${density} rows.`),
		),
})

export const example = {
	title: "Radio groups",
	description: "Each group asks for one value. Checkbox and radio items keep the menu open, so you can change several.",
	order: 1,
}
