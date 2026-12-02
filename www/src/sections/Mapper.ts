import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { StepConfigurator } from "../../../src/kit/Mapper.ts"
import { sx } from "../../../src/Sx.ts"
import { gallery, Section } from "../Section.ts"

// K-MAPPER: one action step's setup. The section plays the app: it keeps the chosen app, event,
// account and field values, and answers a test with output.

const Message = UiSchema.TaggedEnum({
	App: { app: Schema.String },
	Event: { event: Schema.String },
	Account: { account: Schema.String },
	Connect: {},
	Field: { field: Schema.String, value: Schema.String },
	Test: {},
})

const data = [
	{
		step: "1",
		label: "1. New form response",
		fields: [
			{ path: "name", label: "Name", sample: "Grace Hopper" },
			{ path: "email", label: "Email", sample: "grace@example.com" },
			{ path: "company", label: "Company", sample: "Navy Labs" },
		],
	},
	{
		step: "3",
		label: "3. Look up the company",
		fields: [
			{ path: "size", label: "Company size", sample: "1,200" },
			{ path: "summary", label: "Summary", sample: "Research lab working on compilers." },
		],
	},
]

export const MapperSection = Html.component({
	name: "MapperSection",
	model: Schema.Struct({
		app: Schema.NullOr(Schema.String),
		event: Schema.NullOr(Schema.String),
		account: Schema.NullOr(Schema.String),
		values: Schema.Record(Schema.String, Schema.String),
		tested: Schema.Boolean,
		accounts: Schema.Number,
	}),
	message: Message,
}).make({
	init: () => ({
		app: "crm",
		event: "contact",
		account: "sales",
		values: { email: "{{1.email}}", name: "{{1.name}}", notes: "", lifecycle: "lead", sync: "true" },
		tested: false,
		accounts: 2,
	}),
	update: {
		App: ($, { app }) => $.evolve({ app, event: null, account: null, tested: false }),
		Event: ($, { event }) => $.evolve({ event, tested: false }),
		Account: ($, { account }) => $.evolve({ account, tested: false }),
		Connect: ($) => $.evolve({ accounts: $.model.accounts + 1 }),
		Field: ($, { field, value }) => $.evolve({ values: { ...$.model.values, [field]: value }, tested: false }),
		Test: ($) => $.evolve({ tested: true }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Step setup and field mapper",
			children: [
				h.div.attrs(sx(gallery.column)).children(
					StepConfigurator(h, {
						props: {
							id: "s4",
							agentId: "gallery-mapper",
							title: "4. Create contact",
							app: {
								value: model.app,
								options: [
									{ value: "crm", label: "CRM" },
									{ value: "sheets", label: "Sheets" },
									{ value: "chat", label: "Chat", disabled: "Not allowed by your workspace's app policy" },
								],
							},
							event:
								model.app === null
									? undefined
									: {
											value: model.event,
											options: [
												{
													value: "contact",
													label: "Create contact",
													description: "Adds a new contact. Duplicates are merged by email.",
												},
												{ value: "deal", label: "Create deal" },
												{ value: "find", label: "Find contact", note: "Search" },
											],
										},
							account:
								model.event === null
									? undefined
									: {
											value: model.account,
											options: [
												{ value: "sales", label: "Sales team (ada@example.com)" },
												{ value: "old", label: "Old account", disabled: "Expired: reconnect it" },
												...Array.from({ length: model.accounts - 2 }, (_, i) => ({
													value: `new-${i}`,
													label: `New account ${i + 1}`,
												})),
											],
										},
							fields: [
								{ id: "email", label: "Email", kind: "text", required: true, value: model.values.email ?? "" },
								{ id: "name", label: "Full name", kind: "text", value: model.values.name ?? "" },
								{
									id: "notes",
									label: "Notes",
									kind: "long",
									value: model.values.notes ?? "",
									hint: "Map the company summary here so the owner sees it.",
								},
								{
									id: "lifecycle",
									label: "Lifecycle stage",
									kind: "select",
									value: model.values.lifecycle ?? "",
									options: [
										{ value: "lead", label: "Lead" },
										{ value: "customer", label: "Customer" },
									],
								},
								{
									id: "sync",
									label: "Update an existing contact with the same email",
									kind: "boolean",
									value: model.values.sync ?? "false",
								},
							],
							data,
							test: model.tested
								? {
										status: "succeeded",
										output: JSON.stringify(
											{ id: "c_8812", email: "grace@example.com", name: "Grace Hopper", stage: model.values.lifecycle },
											null,
											2,
										),
									}
								: { note: "Testing creates a real contact in CRM and uses 1 task." },
							can: ["test", "connect"],
						},
						onEmit: {
							RequestedApp: ({ app }) => Message.App({ app }),
							RequestedEvent: ({ event }) => Message.Event({ event }),
							RequestedAccount: ({ account }) => Message.Account({ account }),
							RequestedConnect: () => Message.Connect(),
							RequestedAppEvent: () => undefined,
							RequestedOptions: () => undefined,
							RequestedSample: () => undefined,
							RequestedRename: () => undefined,
							RequestedField: ({ field, value }) => Message.Field({ field, value }),
							RequestedTest: () => Message.Test(),
						},
					}),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
