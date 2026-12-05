import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { TreeSelect, type TreeNode } from "../../../../src/TreeSelect.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({ wrap: { display: "grid", gap: space.lg, inlineSize: "min(100%, 24rem)" } })

// a workspace's folders, to move a file into
export const folders: ReadonlyArray<TreeNode> = [
	{ id: "design", label: "Design", parent: null },
	{ id: "brand", label: "Brand", parent: "design" },
	{ id: "logos", label: "Logos", parent: "brand", detail: "14" },
	{ id: "type", label: "Typography", parent: "brand", detail: "6" },
	{ id: "product", label: "Product", parent: "design" },
	{ id: "checkout", label: "Checkout", parent: "product", detail: "22" },
	{ id: "onboarding", label: "Onboarding", parent: "product", detail: "9" },
	{ id: "eng", label: "Engineering", parent: null },
	{ id: "rfcs", label: "RFCs", parent: "eng", detail: "31" },
	{ id: "runbooks", label: "Runbooks", parent: "eng" },
	{ id: "payments", label: "Payments", parent: "runbooks", detail: "7" },
	{ id: "search-rb", label: "Search", parent: "runbooks", detail: "4" },
	{ id: "ops", label: "Operations", parent: null },
	{ id: "hiring", label: "Hiring", parent: "ops", detail: "12" },
	{ id: "finance", label: "Finance", parent: "ops", detail: "3" },
]

// the teams a rule can apply to
export const teams: ReadonlyArray<TreeNode> = [
	{ id: "t-eng", label: "Engineering", parent: null },
	{ id: "t-platform", label: "Platform", parent: "t-eng" },
	{ id: "t-infra", label: "Infrastructure", parent: "t-platform" },
	{ id: "t-data", label: "Data", parent: "t-platform" },
	{ id: "t-product-eng", label: "Product engineering", parent: "t-eng" },
	{ id: "t-web", label: "Web", parent: "t-product-eng" },
	{ id: "t-mobile", label: "Mobile", parent: "t-product-eng" },
	{ id: "t-design", label: "Design", parent: null },
	{ id: "t-brand", label: "Brand", parent: "t-design" },
	{ id: "t-ux", label: "Product design", parent: "t-design" },
	{ id: "t-sales", label: "Sales", parent: null },
	{ id: "t-emea", label: "EMEA", parent: "t-sales" },
	{ id: "t-amer", label: "Americas", parent: "t-sales" },
]

const Message = UiSchema.TaggedEnum({ ChoseFolder: { value: Schema.Array(Schema.String) }, ChoseTeams: { value: Schema.Array(Schema.String) } })

export const MoveAndShare = Html.component({
	name: "MoveAndShare",
	model: Schema.Struct({ folder: Schema.Array(Schema.String), teams: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ folder: ["checkout"], teams: ["t-platform", "t-infra", "t-data", "t-web"] }),
	update: {
		ChoseFolder: ($, { value }) => $.evolve({ folder: value }),
		ChoseTeams: ($, { value }) => $.evolve({ teams: value }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			TreeSelect(h, {
				key: "folder",
				props: { id: "folder", label: "Move to", nodes: folders, value: model.folder, placeholder: "Choose a folder" },
				onEmit: { RequestedChange: ({ value }) => Message.ChoseFolder({ value }) },
			}),
			TreeSelect(h, {
				key: "teams",
				props: { id: "teams", label: "Applies to", nodes: teams, value: model.teams, multiple: true, placeholder: "Every team" },
				onEmit: { RequestedChange: ({ value }) => Message.ChoseTeams({ value }) },
			}),
		),
})

export const example = { title: "A folder, and teams", description: "Move to picks one folder and shows its path. Applies to ticks teams: a team's box ticks everything under it, and the field names the fewest that cover the choice. Type to search." }
