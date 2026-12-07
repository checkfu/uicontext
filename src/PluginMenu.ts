import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Menu, type MenuEntry, type MenuSubmenu } from "./Menu.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, elevation, font, motion, space, stroke, weight, family } from "./tokens.stylex.ts"
import { iconStroke } from "./IconStroke.ts"
import { only } from "./Emit.ts"
import { labels, localeSource } from "./Locale.ts"
import { pluginMenuLabels } from "./locale/en/pluginMenu.ts"

const { t } = labels(pluginMenuLabels)

// Plugin Menu: what a task can draw on, from the composer's + button, and the commands to start
// one with.
//
// - `PluginMenu`: the + menu. Connectors › lists the apps a task may reach, each one ticked in or
//   out of this task; Plugins › lists each plugin's commands ("/draft-outreach") with what they do;
//   Manage plugins and Add files sit beside them when the app offers them. Put it in the
//   Composer's `tools` slot.
// - `CommandCards`: the same commands as cards on an empty screen, so the first task is one click.
//
// A plugin is a bundle of commands for one kind of work (Sales, Finance). Picking a command asks
// the app to start it (`onCommand`); the app decides whether that fills the composer or runs.
//
//   PluginMenu(h, { plugins, connectors, onCommand: (command) => Msg.PickedCommand({ command }),
//     onConnector: (id, included) => Msg.ToggledConnector({ id, included }), onManage: Msg.ClickedManagePlugins() })

export interface PluginCommand {
	/** what's typed after the slash: "draft-outreach" */
	readonly name: string
	/** what it does, in a sentence */
	readonly description: string
	/** the words it fills the composer with */
	readonly prompt?: string
}

export interface Plugin {
	readonly id: string
	readonly name: string
	readonly commands: ReadonlyArray<PluginCommand>
}

export interface MenuConnector {
	readonly id: string
	readonly name: string
	/** this task may reach it */
	readonly included: boolean
	/** not connected yet: listed, but it can't be ticked */
	readonly disconnected?: boolean
}

export interface PluginMenuOptions<M> {
	/** names the menu among others in the same view */
	readonly key?: string
	readonly plugins: ReadonlyArray<Plugin>
	readonly connectors: ReadonlyArray<MenuConnector>
	/** a command was picked, by plugin and name */
	readonly onCommand: (plugin: string, command: string) => M
	readonly onConnector: (id: string, included: boolean) => M
	readonly onManage?: M
	readonly onFiles?: M
	readonly disabled?: boolean
}

type SubmenuEntry = (typeof MenuSubmenu.Type)["entries"][number]

const commandValue = (plugin: string, name: string) => `command:${plugin}:${name}`
const connectorValue = (id: string) => `connector:${id}`

/** The + menu's entries: files, connectors, each plugin's commands, and Manage plugins. */
export const pluginMenuEntries = (options: Pick<PluginMenuOptions<unknown>, "plugins" | "connectors" | "onManage" | "onFiles">, from: object = {}): ReadonlyArray<MenuEntry> => [
	...(options.onFiles === undefined ? [] : [{ _tag: "Item" as const, value: "files", label: t(from, "pluginMenu.addFilesOrPhotos") }]),
	{
		_tag: "Submenu", value: "connectors", label: t(from, "pluginMenu.connectors"),
		entries: options.connectors.length === 0
			? [{ _tag: "Label", label: t(from, "pluginMenu.noAppsConnected") }]
			: options.connectors.map((c) => ({ _tag: "Checkbox" as const, value: connectorValue(c.id), label: c.name, checked: c.included, disabled: c.disconnected === true, ...(c.disconnected === true ? { description: "Not connected" } : {}) })),
	},
	{
		_tag: "Submenu", value: "plugins", label: t(from, "pluginMenu.plugins"),
		entries: options.plugins.length === 0
			? [{ _tag: "Label", label: t(from, "pluginMenu.noPluginsYet") }]
			: options.plugins.flatMap((plugin, i): ReadonlyArray<SubmenuEntry> => [
				...(i > 0 ? [{ _tag: "Separator" as const }] : []),
				{ _tag: "Label", label: plugin.name },
				...plugin.commands.map((command) => ({ _tag: "Item" as const, value: commandValue(plugin.id, command.name), label: `/${command.name}`, description: command.description })),
				]),
	},
	...(options.onManage === undefined ? [] : [{ _tag: "Separator" as const }, { _tag: "Item" as const, value: "manage", label: t(from, "pluginMenu.managePlugins") }]),
]

/** The composer's + menu: connectors to include, plugins' commands, Manage plugins. */
export const PluginMenu = <M>(h: Html.H<M>, options: PluginMenuOptions<M>) =>
	Menu(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: {
			label: t(h, "pluginMenu.addToTask"), iconOnly: true, icon: "+", emphasis: "ghost", size: "sm",
			entries: pluginMenuEntries(options, h), ...(options.disabled === true ? { disabled: true } : {}),
		},
		onEmit: only({
			RequestedPick: ({ value }) => {
				if (value === "manage") return options.onManage
				if (value === "files") return options.onFiles
				const [kind, plugin, name] = value.split(":")
				return kind === "command" && plugin !== undefined && name !== undefined ? options.onCommand(plugin, name) : undefined
			},
			RequestedToggle: ({ value, checked }) => (value.startsWith("connector:") ? options.onConnector(value.slice("connector:".length), checked) : undefined),
		}),
	})

const fine = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 13.5rem), 1fr))", gap: space.md, margin: 0, padding: 0, listStyle: "none" },
	card: {
		display: "flex", alignItems: "flex-start", gap: space.md, boxSizing: "border-box", width: "100%", height: "100%", padding: space.lg,
		borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
		backgroundColor: { default: color.panel, [fine]: { default: color.panel, ":hover": color.raised } },
		boxShadow: { default: "none", [fine]: { default: "none", ":hover": elevation.card } },
		color: color.fg, fontFamily: "inherit", textAlign: "start", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 2,
		transitionProperty: "background-color, box-shadow, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	icon: { display: "grid", placeItems: "center", flexShrink: 0, width: 32, height: 32, borderRadius: corner.control, backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, color: color.muted },
	text: { display: "flex", flexDirection: "column", gap: 2, minWidth: 0 },
	name: { fontSize: font.sm, fontWeight: weight.medium, fontFamily: family.mono, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	description: { color: color.muted, fontSize: font.sm, lineHeight: 1.4 },
	plugin: { color: color.faint, fontSize: font.xs },
})

/** A command per card, for an empty screen: one click starts it. */
export const CommandCards = <M>(h: Html.H<M>, options: {
	readonly commands: ReadonlyArray<PluginCommand & { readonly plugin: string; readonly pluginName?: string }>
	readonly onSelect: (plugin: string, command: string) => M
	readonly label?: string
	readonly style?: Style
}) =>
	h.ul.attrs({ "aria-label": options.label ?? t(h, "pluginMenu.commands"), ...sx(styles.grid, options.style) }).children(options.commands.map((command) =>
		h.li.key(`${command.plugin}:${command.name}`).children(
			h.button.attrs({ type: "button", ...sx(styles.card) }).on("click", options.onSelect(command.plugin, command.name)).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(
					h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w180) })
						.children(h.path.attr("d", "M9 20 15 4")),
				),
				h.span.attrs(sx(styles.text)).children(
					h.span.attrs(sx(styles.name)).children(`/${command.name}`),
					h.span.attrs(sx(styles.description)).children(command.description),
					command.pluginName !== undefined && h.span.attrs(sx(styles.plugin)).children(t(h, "pluginMenu.pluginnamePlugin", { pluginName: command.pluginName })),
				),
			),
		)))
