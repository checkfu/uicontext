import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { CommandCards, type Plugin, PluginMenu } from "../../../../src/PluginMenu.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, family } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Commands and connectors",
	description: "The + menu ticks apps in or out of the next task and lists each plugin's commands with what they do; the cards start the same commands in one click.",
	order: 1,
	stage: "fill",
}

const plugins: ReadonlyArray<Plugin> = [
	{ id: "sales", name: "Sales", commands: [
		{ name: "account-plan", description: "Update an account deck from the data room" },
		{ name: "call-prep", description: "Talking points and risks for a customer meeting" },
	] },
	{ id: "finance", name: "Finance", commands: [
		{ name: "reconcile", description: "Match last month's invoices to payments" },
		{ name: "vendor-compare", description: "Compare vendors' pricing in a sheet" },
	] },
]
const apps = [{ id: "files", name: "Files" }, { id: "mail", name: "Mail" }, { id: "chat", name: "Team chat" }]

const Message = UiSchema.TaggedEnum({ PickedCommand: { command: Schema.String }, ToggledConnector: { id: Schema.String, included: Schema.Boolean } })

const styles = stylex.create({
	frame: { display: "flex", flexDirection: "column", gap: space.xl, width: "100%" },
	bar: { display: "flex", alignItems: "center", gap: space.md, minHeight: 48, paddingInline: space.md, borderRadius: corner.card, borderWidth: 1, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	text: { color: color.muted, fontSize: font.sm, fontFamily: family.mono },
})

export const Commands = Html.component({
	name: "PluginMenuExample",
	model: Schema.Struct({ command: Schema.NullOr(Schema.String), without: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ command: null, without: [] }),
	update: {
		PickedCommand: ($, { command }) => $.evolve({ command }),
		ToggledConnector: ($, { id, included }) => $.evolve({ without: (all) => (included ? all.filter((a) => a !== id) : [...all, id]) }),
	},
	view: (h, model) => h.div.attrs(sx(styles.frame)).children(
		h.div.attrs(sx(styles.bar)).children(
			PluginMenu(h, {
				plugins,
				connectors: apps.map((a) => ({ ...a, included: !model.without.includes(a.id) })),
				onCommand: (_plugin, command) => Message.PickedCommand({ command }),
				onConnector: (id, included) => Message.ToggledConnector({ id, included }),
			}),
			h.span.attrs({ role: "status", ...sx(styles.text) }).children(model.command === null ? "Pick a command" : `/${model.command}`),
		),
		CommandCards(h, {
			commands: plugins.flatMap((p) => p.commands.map((c) => ({ ...c, plugin: p.id, pluginName: p.name }))),
			onSelect: (_plugin, command) => Message.PickedCommand({ command }),
		}),
	),
})
