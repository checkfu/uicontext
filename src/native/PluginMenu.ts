import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { only } from "../Emit.ts"
import { labels } from "../locale/labels.ts"
import { pluginMenuLabels } from "../locale/en/pluginMenu.ts"
import { type MenuConnector, type Plugin, type PluginCommand, pluginMenuEntries, pluginMenuPicked, pluginMenuToggled } from "../PluginMenu.core.ts"
import { PathIcon } from "./Icon.ts"
import { Menu } from "./Menu.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"

export type { MenuConnector, Plugin, PluginCommand } from "../PluginMenu.core.ts"

const { t } = labels(pluginMenuLabels)

// Plugin Menu on a phone: the composer's + button opens a sheet with Connectors › (apps ticked in or
// out of this task) and Plugins › (each plugin's commands). `CommandCards` lists the same commands
// as cards on an empty screen, so the first task is one tap. Same entries and picks as the browser's
// (../PluginMenu.core.ts).
//
//   PluginMenu(h, { plugins, connectors, onCommand: (plugin, command) => Msg.PickedCommand({ plugin, command }),
//     onConnector: (id, included) => Msg.ToggledConnector({ id, included }) })

export interface PluginMenuOptions<M> {
	/** names the menu among others in the same view */
	readonly key?: string | undefined
	readonly plugins: ReadonlyArray<Plugin>
	readonly connectors: ReadonlyArray<MenuConnector>
	/** a command was picked, by plugin and name */
	readonly onCommand: (plugin: string, command: string) => M
	readonly onConnector: (id: string, included: boolean) => M
	readonly onManage?: M | undefined
	readonly onFiles?: M | undefined
	readonly disabled?: boolean | undefined
}

/** The composer's + menu: connectors to include, plugins' commands, Manage plugins. */
export const PluginMenu = <M>(h: Native.H<M>, options: PluginMenuOptions<M>) =>
	Menu(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: {
			label: t(h, "pluginMenu.addToTask"), iconOnly: true, icon: "plus", emphasis: "ghost", size: "sm",
			entries: pluginMenuEntries(options, h), ...(options.disabled === true ? { disabled: true } : {}),
		},
		onEmit: only({
			RequestedPick: ({ value }) => pluginMenuPicked(options, value),
			RequestedToggle: ({ value, checked }) => pluginMenuToggled(options, value, checked),
		}),
	})

const styles = themed((t) => ({
	list: { gap: t.space.sm },
	// a row under a composer: cards side by side, the next one peeking in at the edge
	row: { flexDirection: "row", gap: t.space.sm, paddingHorizontal: t.space.xl },
	rowCard: { width: 248 },
	card: {
		flexDirection: "row",
		alignItems: "flex-start",
		gap: t.space.md,
		padding: t.space.lg,
		borderRadius: t.corner.card,
		borderCurve: "continuous",
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		backgroundColor: t.color.panel,
	},
	pressed: { backgroundColor: t.color.raised, transform: [{ scale: t.motion.press }] },
	icon: {
		width: 32,
		height: 32,
		borderRadius: t.corner.control,
		borderCurve: "continuous",
		alignItems: "center",
		justifyContent: "center",
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		backgroundColor: t.color.raised,
	},
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	name: { ...t.type.control, fontWeight: t.weight.medium, color: t.color.fg },
	description: { ...t.type.body, color: t.color.muted },
	plugin: { ...t.type.meta, color: t.color.faint },
} as const))

export interface CommandCardsOptions<M> {
	readonly commands: ReadonlyArray<PluginCommand & { readonly plugin: string; readonly pluginName?: string }>
	readonly onSelect: (plugin: string, command: string) => M
	readonly label?: string | undefined
	/** a row that scrolls sideways, for under a composer; a list down the screen by default */
	readonly row?: boolean | undefined
}

/** A command per card, for an empty screen: one tap starts it. */
export const CommandCards = <M>(h: Native.H<M>, options: CommandCardsOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const label = options.label ?? t(h, "pluginMenu.commands")
	const cards = options.commands.map((command) =>
		Pressable(h, { onPress: options.onSelect(command.plugin, command.name), props: { ...pressFeedback(s.pressed) } })
			.key(`${command.plugin}:${command.name}`)
			.style(options.row === true ? { ...s.card, ...s.rowCard } : s.card)
			.prop("role", "button")
			.prop("accessibilityLabel", [`/${command.name}`, command.description, command.pluginName === undefined ? undefined : t(h, "pluginMenu.pluginnamePlugin", { pluginName: command.pluginName })].filter((w) => w !== undefined).join(", "))
			.prop("testID", `command-${command.name}`)
			.children(
				h.view.style(s.icon).prop("importantForAccessibility", "no-hide-descendants").children(PathIcon(h, "M9 20 15 4", { size: 16, color: theme.color.muted })),
				h.view.style(s.text).children(
					h.text.style(s.name).prop("numberOfLines", 1).children(`/${command.name}`),
					h.text.style(s.description).children(command.description),
					command.pluginName !== undefined && h.text.style(s.plugin).children(t(h, "pluginMenu.pluginnamePlugin", { pluginName: command.pluginName })),
				),
			))
	return options.row === true
		? h.scroll.horizontal().prop("showsHorizontalScrollIndicator", false).contentContainerStyle(s.row).prop("role", "list").prop("accessibilityLabel", label).children(...cards)
		: h.view.style(s.list).prop("role", "list").prop("accessibilityLabel", label).children(...cards)
}
