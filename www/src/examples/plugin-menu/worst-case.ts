import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { CommandCards, type Plugin, PluginMenu } from "../../../../src/PluginMenu.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, family } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle } from "../_shared/worst-data.ts"

export const example = {
	title: "Worst case",
	description: "A command name with nowhere to break, long descriptions, Japanese and Arabic, a one-letter command, 12 plugins and 40 apps; then a menu with nothing in it yet.",
	stage: "fill",
}

const plugins: ReadonlyArray<Plugin> = [
	{ id: "finance", name: "Finance and accounting for Northwind Industries Holdings", commands: [
		{ name: "reconcile-invoices-with-parenthetical-registration-numbers", description: longTitle },
		{ name: "x", description: "Run it" },
	] },
	{ id: "ja", name: "営業", commands: [{ name: "商談準備", description: "顧客との打ち合わせの論点とリスクをまとめます" }] },
	{ id: "ar", name: "المبيعات", commands: [{ name: "تحضير-الاجتماع", description: "نقاط الحديث والمخاطر لاجتماع العميل" }] },
	{ id: "de", name: germanLabel, commands: [{ name: "benachrichtigungen", description: "Benachrichtigungseinstellungen für alle Arbeitsbereiche prüfen" }] },
	...Array.from({ length: 8 }, (_, i): Plugin => ({ id: `p${i}`, name: `Plugin ${i + 1}`, commands: [{ name: `command-${i + 1}`, description: "Does one thing" }] })),
]

const apps = [
	{ id: "long", name: "Northwind Industries Holdings customer escalations" },
	{ id: "ja", name: "カレンダー" },
	{ id: "ar", name: "البريد" },
	{ id: "off", name: "Customer relationship management (sandbox)", disconnected: true },
	...Array.from({ length: 36 }, (_, i) => ({ id: `app-${i}`, name: `App ${i + 1}` })),
]

const Message = UiSchema.TaggedEnum({ PickedCommand: { command: Schema.String }, ToggledConnector: { id: Schema.String, included: Schema.Boolean } })

const styles = stylex.create({
	frame: { display: "flex", flexDirection: "column", gap: space.xl, width: "100%" },
	bar: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, minHeight: 48, paddingInline: space.md, borderRadius: corner.card, borderWidth: 1, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	text: { minWidth: 0, overflowWrap: "anywhere", color: color.muted, fontSize: font.sm, fontFamily: family.mono },
})

export const PluginMenuWorstCase = Html.component({
	name: "PluginMenuWorstCase",
	model: Schema.Struct({ command: Schema.NullOr(Schema.String), without: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ command: null, without: ["ja"] }),
	update: {
		PickedCommand: ($, { command }) => $.evolve({ command }),
		ToggledConnector: ($, { id, included }) => $.evolve({ without: (all) => (included ? all.filter((a) => a !== id) : [...all, id]) }),
	},
	view: (h, model) => h.div.attrs(sx(styles.frame)).children(
		h.div.attrs(sx(styles.bar)).children(
			PluginMenu(h, {
				key: "full",
				plugins,
				connectors: apps.map((a) => ({ ...a, included: !model.without.includes(a.id) })),
				onCommand: (_plugin, command) => Message.PickedCommand({ command }),
				onConnector: (id, included) => Message.ToggledConnector({ id, included }),
				onManage: Message.PickedCommand({ command: "manage" }),
				onFiles: Message.PickedCommand({ command: "files" }),
			}),
			h.span.attrs({ role: "status", ...sx(styles.text) }).children(model.command === null ? "Pick a command" : `/${model.command}`),
		),
		h.div.attrs(sx(styles.bar)).children(
			PluginMenu(h, {
				key: "empty",
				plugins: [],
				connectors: [],
				onCommand: (_plugin, command) => Message.PickedCommand({ command }),
				onConnector: (id, included) => Message.ToggledConnector({ id, included }),
			}),
		),
		CommandCards(h, {
			commands: plugins.slice(0, 4).flatMap((p) => p.commands.map((c) => ({ ...c, plugin: p.id, pluginName: p.name }))),
			onSelect: (_plugin, command) => Message.PickedCommand({ command }),
		}),
	),
})
