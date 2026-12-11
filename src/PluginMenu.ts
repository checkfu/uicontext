import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Menu } from "./Menu.ts"
import { type MenuConnector, type Plugin, type PluginCommand, pluginMenuEntries, pluginMenuPicked, pluginMenuToggled } from "./PluginMenu.core.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, elevation, font, leading, motion, space, stroke, weight, family } from "./tokens.stylex.ts"
import { iconStroke } from "./IconStroke.ts"
import { only } from "./Emit.ts"
import { labels, localeSource } from "./Locale.ts"
import { pluginMenuLabels } from "./locale/en/pluginMenu.ts"

const { t } = labels(pluginMenuLabels)

export { type MenuConnector, type Plugin, type PluginCommand, pluginMenuEntries } from "./PluginMenu.core.ts"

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

/** The composer's + menu: connectors to include, plugins' commands, Manage plugins. */
export const PluginMenu = <M>(h: Html.H<M>, options: PluginMenuOptions<M>) =>
	Menu(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: {
			label: t(h, "pluginMenu.addToTask"), iconOnly: true, icon: "+", emphasis: "ghost", size: "sm",
			entries: pluginMenuEntries(options, h), ...(options.disabled === true ? { disabled: true } : {}),
		},
		onEmit: only({
			RequestedPick: ({ value }) => pluginMenuPicked(options, value),
			RequestedToggle: ({ value, checked }) => pluginMenuToggled(options, value, checked),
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
		transitionProperty: "background-color, box-shadow, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	icon: { display: "grid", placeItems: "center", flexShrink: 0, width: 32, height: 32, borderRadius: corner.control, backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, color: color.muted },
	text: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0 },
	name: { fontSize: font.sm, fontWeight: weight.medium, fontFamily: family.mono, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	description: { color: color.muted, fontSize: font.sm, lineHeight: leading.label },
	plugin: { color: color.faint, fontSize: font.xs },
})

/** A command per card, for an empty screen: one click starts it. */
export const CommandCards = <M>(h: Html.H<M>, options: {
	readonly commands: ReadonlyArray<PluginCommand & { readonly plugin: string; readonly pluginName?: string }>
	readonly onSelect: (plugin: string, command: string) => M
	readonly label?: string | undefined
	readonly style?: Style | undefined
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
