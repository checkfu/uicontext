import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { FormField } from "../../../src/FormControls.ts"
import { RadioGroup } from "../../../src/RadioGroup.ts"
import { sx } from "../../../src/Sx.ts"
import { space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

const styles = stylex.create({
	grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))", gap: space.xxl, alignItems: "start" },
})

const plans = [
	{ value: "free", label: "Free", description: "Up to 3 members and 250 issues." },
	{ value: "team", label: "Team", description: "Unlimited issues, cycles and guests." },
	{ value: "enterprise", label: "Enterprise", description: "Single sign-on and audit logs.", disabled: true },
]
const densities = [
	{ value: "compact", label: "Compact" },
	{ value: "comfortable", label: "Comfortable" },
	{ value: "spacious", label: "Spacious" },
]

const Message = UiSchema.TaggedEnum({ PickedPlan: { value: Schema.String }, PickedDensity: { value: Schema.String }, PickedVisibility: { value: Schema.String } })

export const RadioGroupSection = Html.component({
	name: "RadioGroupSection",
	model: Schema.Struct({ plan: Schema.String, density: Schema.String, visibility: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ plan: "team", density: "comfortable", visibility: null }),
	update: {
		PickedPlan: ($, { value }) => $.evolve({ plan: value }),
		PickedDensity: ($, { value }) => $.evolve({ density: value }),
		PickedVisibility: ($, { value }) => $.evolve({ visibility: value }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Radio Group",
			children: [
				h.div.attrs(sx(styles.grid)).children(
					RadioGroup(h, {
						key: "plan",
						id: h.id("plan"),
						label: "Plan",
						value: model.plan,
						options: plans,
						name: "plan",
						onPick: (value) => Message.PickedPlan({ value }),
					}),
					FormField(
						h,
						{
							id: h.id("visibility"),
							label: "Who can see this project?",
							group: true,
							...(model.visibility === null ? { error: "Choose who can see it." } : { description: "You can change this later." }),
						},
						(field) =>
							RadioGroup(h, {
								key: "visibility",
								id: field.id,
								value: model.visibility,
								options: [
									{ value: "team", label: "Everyone on the team" },
									{ value: "private", label: "Only invited members" },
								],
								required: true,
								field,
								onPick: (value) => Message.PickedVisibility({ value }),
							}),
					),
				),
				h.div.attrs(sx(gallery.column)).children(
					RadioGroup(h, {
						key: "density",
						id: h.id("density"),
						label: "Row density",
						orientation: "horizontal",
						value: model.density,
						options: densities,
						onPick: (value) => Message.PickedDensity({ value }),
					}),
					RadioGroup(h, {
						key: "disabled",
						id: h.id("disabled"),
						label: "Disabled",
						orientation: "horizontal",
						disabled: true,
						value: "comfortable",
						options: densities,
						onPick: (value) => Message.PickedDensity({ value }),
					}),
				),
			],
		}),
})
