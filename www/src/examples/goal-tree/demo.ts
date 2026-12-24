import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { type Goal, goalHealth, goalProgress, GoalTree, goalTree, Health } from "../../../../src/GoalTree.ts"
import { Select } from "../../../../src/FormControls.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

// a city library's goals for the year, and the programs that get there
const goals: ReadonlyArray<Goal> = [
	{ id: "reach", name: "Reach every neighborhood", parent: null, records: [] },
	{ id: "van", name: "Run the book van weekly", parent: "reach", records: ["route", "van"] },
	{ id: "hours", name: "Open evenings at two branches", parent: "reach", records: ["staff", "lights"] },
	{ id: "read", name: "Double kids' summer reading", parent: null, records: ["schools", "prizes"] },
]

const programs: Readonly<Record<string, { readonly health?: Health; readonly done: number; readonly total: number }>> = {
	route: { health: "onTrack", done: 6, total: 8 },
	staff: { health: "atRisk", done: 2, total: 6 },
	lights: { health: "onTrack", done: 3, total: 3 },
	schools: { health: "onTrack", done: 4, total: 10 },
	prizes: { done: 0, total: 4 },
}

const owners: Readonly<Record<string, string>> = { reach: "Ines Duarte", van: "Kofi Mensah", hours: "Ines Duarte", read: "Lena Park" }
const targets: Readonly<Record<string, string>> = { reach: "Dec 2027", van: "Apr 2027", hours: "Sep 2027", read: "Aug 2027" }

const Message = UiSchema.TaggedEnum({ PickedVan: { health: Schema.String } })

const styles = stylex.create({
	stack: { display: "grid", gap: space.lg, inlineSize: "100%" },
	pick: { display: "flex", alignItems: "center", gap: space.sm, color: color.muted, fontSize: font.sm },
	select: { inlineSize: "auto" },
})

export const GoalTreeDemo = Html.component({
	name: "GoalTreeDemo",
	model: Schema.Struct({ van: Health }),
	message: Message,
}).make({
	init: () => ({ van: "onTrack" as const }),
	update: {
		PickedVan: ($, { health }) => (Schema.is(Health)(health) ? $.evolve({ van: health }) : $.model),
	},
	view: (h, model) => {
		const program = (id: string) => (id === "van" ? { health: model.van, done: 1, total: 4 } : programs[id])
		return h.div.attrs(sx(styles.stack)).children(
			h.label.attrs(sx(styles.pick)).children(
				"The van's repairs",
				Select(h, { style: styles.select }).value(model.van).on("change", ({ value }) => Message.PickedVan({ health: value })).children(
					h.option.attrs({ value: "onTrack" }).children("On track"),
					h.option.attrs({ value: "atRisk" }).children("At risk"),
					h.option.attrs({ value: "offTrack" }).children("Off track"),
				),
			),
			GoalTree(h, {
				label: "This year's goals",
				goals: goalTree(goals).map(({ goal, depth }) => ({
					id: goal.id, name: goal.name, depth, owner: owners[goal.id], target: targets[goal.id],
					rollUp: goalHealth(goal, (id) => program(id)?.health, goals),
					progress: goalProgress(goal, program, goals),
				})),
			}),
		)
	},
})

export const example = { title: "A library's goals for the year", description: "`goalTree` orders the goals under their parents; `goalHealth` rolls each one's programs up, so the van's repairs going off track shows on Reach every neighborhood too." }
