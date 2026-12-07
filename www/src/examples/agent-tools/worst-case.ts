import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import * as Agent from "../../../../src/agent/Agent.ts"
import { Button } from "../../../../src/Button.ts"
import { liveRegion, sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, family } from "../../../../src/tokens.stylex.ts"
import { callTool } from "../_shared/agent.ts"
import { worstActors } from "../_shared/worst-data.ts"

export const example = { title: "Worst case" }

// A customer picker with 1,284 customers, the hard names first: long, one letter, emoji, Chinese,
// Arabic. `page_query` hands them over a page at a time, and the agent follows the cursor.
const customers: ReadonlyArray<{ readonly value: string; readonly label: string }> = [
	...worstActors.map((a) => ({ value: a.id, label: a.name })),
	{ value: "rtl", label: "شركة الأمل للتجارة والمقاولات العامة" },
	{ value: "unbroken", label: "Northwind_Industries_Holdings_International_Subsidiary_GmbH" },
	...Array.from({ length: 1_284 - 11 }, (_, i) => ({ value: `c-${i + 1}`, label: `Acme Customer ${i + 1}` })),
]

const ID = "customers-worst"
const ALLOW = ["WorstCustomers.PickedCustomer"]

const PickerMessage = UiSchema.TaggedEnum({ PickedCustomer: { customer: Schema.String } })
const PickerProps = Schema.Struct({ agentId: Schema.String })
const PickerModel = Schema.Struct({ picked: Schema.NullOr(Schema.String) })

const PickerAgent = Agent.contract({
	component: "WorstCustomers",
	message: PickerMessage,
	id: (props: typeof PickerProps.Type) => props.agentId,
	label: () => "Customer for the invoice",
	snapshot: {
		schema: Schema.Struct({ picked: Schema.NullOr(Schema.String), customers: Schema.Number }),
		from: (model: typeof PickerModel.Type) => ({ picked: model.picked, customers: customers.length }),
	},
	choices: () => customers,
	actions: { PickedCustomer: { description: "Pick the invoice's customer by its value" } },
})

const styles = stylex.create({
	frame: { display: "grid", gap: space.lg, inlineSize: "min(100%, 34rem)" },
	row: { display: "flex", flexWrap: "wrap", gap: space.sm },
	picked: { margin: 0, fontSize: font.sm, color: color.fg, overflowWrap: "anywhere" },
	output: {
		margin: 0, maxBlockSize: "16rem", overflow: "auto", overscrollBehavior: "contain", padding: space.md, borderRadius: corner.control,
		backgroundColor: color.raised, color: color.fg, fontFamily: family.mono, fontSize: font.xs, whiteSpace: "pre-wrap", overflowWrap: "anywhere",
	},
})

const WorstCustomers = Html.component({
	name: "WorstCustomers",
	props: PickerProps,
	model: PickerModel,
	message: PickerMessage,
}).make({
	init: () => ({ picked: null }),
	subscriptions: ($) => [PickerAgent($)],
	update: { PickedCustomer: ($, { customer }) => $.evolve({ picked: customer }) },
	view: (h, model) =>
		h.p.attrs({ dir: "auto", ...sx(styles.picked) }).children(
			`Customer: ${model.picked === null ? "none yet" : customers.find((c) => c.value === model.picked)?.label ?? model.picked}`,
		),
})

const Message = UiSchema.TaggedEnum({
	ClickedQuery: { cursor: Schema.Number },
	ClickedPick: {},
	CompletedTool: { json: Schema.String, next: Schema.NullOr(Schema.Number) },
})

const Query = Command.make("QueryCustomersAsAgent", { args: { cursor: Schema.Number } }, ({ cursor }) =>
	callTool("page_query", { id: ID, cursor }, ALLOW).pipe(
		Effect.map((result) => {
			const next = (result as { readonly next?: number }).next
			return Message.CompletedTool({ json: JSON.stringify(result, null, 2), next: next ?? null })
		}),
	))

const Pick = Command.make("PickArabicCustomerAsAgent", {}, () =>
	callTool("page_act", { steps: [{ id: ID, action: "PickedCustomer", input: { customer: "rtl" } }] }, ALLOW).pipe(
		Effect.map((result) => Message.CompletedTool({ json: JSON.stringify(result, null, 2), next: null })),
	))

export const AgentToolsWorstCase = Html.component({
	name: "AgentToolsWorstCase",
	model: Schema.Struct({ json: Schema.String, next: Schema.NullOr(Schema.Number) }),
	message: Message,
}).make({
	init: () => ({ json: "", next: null }),
	update: {
		ClickedQuery: ($, { cursor }) => $.evolve({}).run(Query.make({ cursor })),
		ClickedPick: ($) => $.evolve({}).run(Pick.make({})),
		CompletedTool: ($, result) => $.evolve(result),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			WorstCustomers(h, { props: { agentId: ID } }),
			h.div.attrs(sx(styles.row)).children(
				Button(h, {}).on("click", Message.ClickedQuery({ cursor: 0 })).children("List 1,284 customers as an agent"),
				model.next !== null && Button(h, {}).on("click", Message.ClickedQuery({ cursor: model.next })).children("Next page"),
				Button(h, {}).on("click", Message.ClickedPick()).children("Pick the Arabic name as an agent"),
			),
			h.pre.attrs({ tabindex: "0", role: "status", ...sx(liveRegion.quiet, styles.output) }).children(model.json === "" ? null : model.json),
		),
})
