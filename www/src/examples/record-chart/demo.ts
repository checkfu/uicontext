import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { RecordChartConfig } from "../../../../src/domain/RecordChartConfig.ts"
import type { Item, Property } from "../../../../src/domain/Record.ts"
import { RecordChart } from "../../../../src/RecordChart.ts"
import { only } from "../../../../src/Emit.ts"

// A sales pipeline as a chart. Change the settings: group by owner, stack by stage, add up the
// amount, or show the total as one number. The app keeps the settings; the chart works out the rest.

const properties: ReadonlyArray<Property> = [
	{
		key: "stage",
		label: "Stage",
		kind: "select",
		options: [
			{ value: "lead", label: "Lead", tone: "gray" },
			{ value: "qualified", label: "Qualified", tone: "blue" },
			{ value: "proposal", label: "Proposal", tone: "purple" },
			{ value: "won", label: "Won", tone: "green" },
		],
	},
	{ key: "owner", label: "Owner", kind: "person", options: [{ value: "ana", label: "Ana Ruiz" }, { value: "kofi", label: "Kofi Mensah" }, { value: "mei", label: "Mei Tanaka" }] },
	{ key: "amount", label: "Amount", kind: "number", format: { style: "currency", currency: "USD", decimals: 0 } },
	{ key: "close", label: "Close date", kind: "date" },
]

const deal = (id: string, title: string, stage: string, owner: string | null, amount: number, close: string): Item => ({ id, title, values: { stage, owner, amount, close } })

const deals: ReadonlyArray<Item> = [
	deal("d1", "Northwind renewal", "won", "ana", 48_000, "2026-09-12"),
	deal("d2", "Harbor Health pilot", "proposal", "kofi", 22_500, "2026-10-03"),
	deal("d3", "Lumen Labs seats", "qualified", "mei", 9_600, "2026-10-21"),
	deal("d4", "Atlas Freight", "lead", null, 15_000, "2026-11-08"),
	deal("d5", "Copperline expansion", "won", "kofi", 31_200, "2026-11-14"),
	deal("d6", "Bright Tutors", "proposal", "ana", 7_800, "2026-12-01"),
	deal("d7", "Fieldstone Co-op", "qualified", "ana", 12_400, "2026-12-19"),
]

const Message = UiSchema.TaggedEnum({ ChangedChart: { config: RecordChartConfig } })

export const Pipeline = Html.component({
	name: "PipelineChart",
	model: Schema.Struct({ config: RecordChartConfig }),
	message: Message,
}).make({
	init: () => ({ config: { kind: "bar", groupBy: "stage", stackBy: "owner", aggregate: "sum", field: "amount" } }),
	update: { ChangedChart: ($, { config }) => $.evolve({ config }) },
	view: (h, model) =>
		RecordChart(h, {
			props: { label: "Pipeline by stage", properties, items: deals, config: model.config },
			onEmit: only({ RequestedConfig: ({ config }) => Message.ChangedChart({ config }) }),
		}),
})

export const example = { title: "Pipeline", stage: "fill" }
