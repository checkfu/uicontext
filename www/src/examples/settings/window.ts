import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { FormField, Select } from "../../../../src/FormControls.ts"
import { SettingsBody, SettingsSection } from "../../../../src/Settings.ts"
import { type SettingsGroup, SettingsDialog } from "../../../../src/SettingsDialog.ts"

// Preferences in a window over the app: the work behind stays put. The search narrows the pages,
// and Enter opens the first one found.

const groups: ReadonlyArray<SettingsGroup> = [
	{
		label: "Account",
		pages: [
			{ value: "preferences", label: "Preferences", keywords: "theme dark light font size first day of week" },
			{ value: "notifications", label: "Notifications", keywords: "email push digest" },
			{ value: "security", label: "Security & access", keywords: "password sessions passkey" },
		],
	},
	{
		label: "Workspace",
		pages: [
			{ value: "general", label: "General", keywords: "name url logo" },
			{ value: "members", label: "Members", keywords: "invite roles people" },
			{ value: "billing", label: "Billing", keywords: "plan invoice card" },
		],
	},
]

// each page's choices; a real app would save them
const choices: Readonly<Record<string, ReadonlyArray<{ readonly id: string; readonly label: string; readonly options: ReadonlyArray<string> }>>> = {
	preferences: [
		{ id: "theme", label: "Interface theme", options: ["System", "Light", "Dark"] },
		{ id: "size", label: "Font size", options: ["Small", "Default", "Large"] },
		{ id: "week", label: "First day of the week", options: ["Sunday", "Monday"] },
	],
	notifications: [
		{ id: "email", label: "Email me", options: ["When mentioned or assigned", "Every change", "Never"] },
		{ id: "digest", label: "Daily digest", options: ["On", "Off"] },
	],
}

const Message = UiSchema.TaggedEnum({
	Toggled: { open: Schema.Boolean },
	Opened: { page: Schema.String },
	Typed: { query: Schema.String },
	Picked: { id: Schema.String, value: Schema.String },
})

export const SettingsWindow = Html.component({
	name: "SettingsWindow",
	model: Schema.Struct({ open: Schema.Boolean, page: Schema.String, query: Schema.String, values: Schema.Record(Schema.String, Schema.String) }),
	message: Message,
}).make({
	init: () => ({ open: false, page: "preferences", query: "", values: { theme: "System", size: "Default", week: "Monday", email: "When mentioned or assigned", digest: "On" } }),
	update: {
		Toggled: ($, { open }) => $.evolve({ open: () => open, query: () => "" }),
		Opened: ($, { page }) => $.evolve({ page: () => page }),
		Typed: ($, { query }) => $.evolve({ query: () => query }),
		Picked: ($, { id, value }) => $.evolve({ values: (all) => ({ ...all, [id]: value }) }),
	},
	view: (h, model) => {
		const page = groups.flatMap((g) => g.pages).find((p) => p.value === model.page)!
		const fields = choices[model.page] ?? []
		return h.div.children(
			Button(h).on("click", Message.Toggled({ open: true })).children("Open settings"),
			SettingsDialog(h, {
				open: model.open,
				onOpenChange: (open) => Message.Toggled({ open }),
				title: "Settings",
				groups,
				value: model.page,
				onChange: (value) => Message.Opened({ page: value }),
				query: model.query,
				onQuery: (query) => Message.Typed({ query }),
				children: SettingsBody(h, {
					title: page.label,
					headingLevel: 2,
					children: [
						fields.length === 0
							? h.p.children("Nothing to set here yet.")
							: SettingsSection(h, {
									title: page.value === "preferences" ? "Display" : "Channels",
									headingLevel: 3,
									card: "padded",
									children: fields.map((field) =>
										FormField(h, { id: `setting-${field.id}`, label: field.label }, (attrs) =>
											Select(h)
												.attrs(attrs)
												.on("change", ({ value }) => Message.Picked({ id: field.id, value }))
												.children(...field.options.map((option) => h.option.key(option).attrs({ value: option }).selected(model.values[field.id] === option).children(option))),
										),
									),
								}),
					],
				}),
			}),
		)
	},
})

export const example = {
	title: "In a window over the app",
	description: "Settings open over the work. Search narrows the pages; Enter opens the first one found.",
	order: 1,
	uses: "input",
}
