import type { MenuEntry, MenuSubmenu } from "./Menu.core.ts"
import { labels } from "./locale/labels.ts"
import { pluginMenuLabels } from "./locale/en/pluginMenu.ts"

const { t } = labels(pluginMenuLabels)

// The + menu's entries and what a pick means, with no view: the browser draws them in
// src/PluginMenu.ts and a phone in src/native/PluginMenu.ts.

export interface PluginCommand {
	/** what's typed after the slash: "draft-outreach" */
	readonly name: string
	/** what it does, in a sentence */
	readonly description: string
	/** the words it fills the composer with */
	readonly prompt?: string | undefined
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
	readonly disconnected?: boolean | undefined
}

/** What the menu lists, and the messages its picks send: both hosts' options share these. */
export interface PluginMenuChoices<M> {
	readonly plugins: ReadonlyArray<Plugin>
	readonly connectors: ReadonlyArray<MenuConnector>
	readonly onCommand: (plugin: string, command: string) => M
	readonly onConnector: (id: string, included: boolean) => M
	readonly onManage?: M | undefined
	readonly onFiles?: M | undefined
}

type SubmenuEntry = (typeof MenuSubmenu.Type)["entries"][number]

const commandValue = (plugin: string, name: string) => `command:${plugin}:${name}`
const connectorValue = (id: string) => `connector:${id}`

/** The + menu's entries: files, connectors, each plugin's commands, and Manage plugins. */
export const pluginMenuEntries = (options: Pick<PluginMenuChoices<unknown>, "plugins" | "connectors" | "onManage" | "onFiles">, from: object = {}): ReadonlyArray<MenuEntry> => [
	...(options.onFiles === undefined ? [] : [{ _tag: "Item" as const, value: "files", label: t(from, "pluginMenu.addFilesOrPhotos") }]),
	{
		_tag: "Submenu", value: "connectors", label: t(from, "pluginMenu.connectors"),
		entries: options.connectors.length === 0
			? [{ _tag: "Label", label: t(from, "pluginMenu.noAppsConnected") }]
			: options.connectors.map((c) => ({ _tag: "Checkbox" as const, value: connectorValue(c.id), label: c.name, checked: c.included, disabled: c.disconnected === true, ...(c.disconnected === true ? { description: t(from, "pluginMenu.notConnected") } : {}) })),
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

/** The message for a picked entry, from the menu's options. */
export const pluginMenuPicked = <M>(options: PluginMenuChoices<M>, value: string): M | undefined => {
	if (value === "manage") return options.onManage
	if (value === "files") return options.onFiles
	const [kind, plugin, name] = value.split(":")
	return kind === "command" && plugin !== undefined && name !== undefined ? options.onCommand(plugin, name) : undefined
}

/** The message for a ticked or unticked connector. */
export const pluginMenuToggled = <M>(options: PluginMenuChoices<M>, value: string, checked: boolean): M | undefined =>
	value.startsWith("connector:") ? options.onConnector(value.slice("connector:".length), checked) : undefined
