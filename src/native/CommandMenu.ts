import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { activeIn, CommandMenuLogic, CommandMenuMessage, hasChildren, shownCommands } from "../CommandMenu.core.ts"
import { labels } from "../locale/labels.ts"
import { commandMenuLabels } from "../locale/en/commandMenu.ts"
import { GlyphView } from "./Glyph.ts"
import { Icon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

export { CommandItem, CommandMenuEvents, CommandMenuProps } from "../CommandMenu.core.ts"

const { t } = labels(commandMenuLabels)

// The command menu on a phone: a sheet from the bottom with a search field on top and the commands
// under it, in their groups. A tap runs a command, or opens its page; Back leaves the page. With a
// `trigger` it draws the button that opens it; otherwise the app sends `PressedOpenShortcut`. It takes
// the browser's props and emits the same events:
//
//   CommandMenu(h, { props: { commands, trigger: "Search" }, onEmit: { RequestedCommand: ({ id }) => ... } })

const styles = themed((t) => ({
	trigger: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.md,
		minHeight: t.density.control,
		paddingHorizontal: t.space.lg,
		borderRadius: t.corner.control,
		borderCurve: "continuous",
		borderWidth: t.stroke.control,
		borderColor: t.color.line,
		backgroundColor: t.color.panel,
	},
	triggerText: { ...t.type.control, fontSize: t.font.base, color: t.color.muted, flex: 1 },
	pressed: { backgroundColor: t.color.hover },
	crumbs: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: t.space.sm },
	chip: { ...t.type.meta, color: t.color.muted, backgroundColor: t.color.raised, paddingHorizontal: t.space.md, paddingVertical: t.space.xxs, borderRadius: t.corner.tag, overflow: "hidden", maxWidth: "100%" },
	back: { flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: t.density.control, paddingEnd: t.space.md, borderRadius: t.corner.control },
	backText: { ...t.type.control, fontSize: t.font.base, color: t.color.fg },
	input: {
		...t.type.body,
		fontSize: t.font.lg,
		lineHeight: undefined,
		color: t.color.fg,
		backgroundColor: t.color.panel,
		minHeight: t.density.control,
		paddingHorizontal: t.space.lg,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
	},
	list: { marginHorizontal: -t.space.md, gap: t.space.md },
	groupLabel: { ...t.type.meta, color: t.color.faint, paddingHorizontal: t.space.md, paddingTop: t.space.sm, paddingBottom: t.space.xs },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md, borderRadius: t.corner.control, borderCurve: "continuous" },
	rowActive: { backgroundColor: t.color.selected },
	rowDisabled: { opacity: t.state.disabled },
	labels: { flex: 1, minWidth: 0 },
	label: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg },
	labelDanger: { color: t.color.danger },
	hit: { fontWeight: t.weight.bold },
	reason: { ...t.type.meta, color: t.color.muted },
	hint: { ...t.type.meta, color: t.color.muted, flexShrink: 0, maxWidth: "40%" },
	// read out as the list changes, not seen
	spoken: { position: "absolute", width: 1, height: 1, opacity: 0 },
	status: { ...t.type.body, color: t.color.faint, paddingVertical: t.space.lg, textAlign: "center" },
} as const))

/** A label's characters as runs of text, the ones the query matched in bold. */
const runs = (label: string, ranges: ReadonlyArray<readonly [number, number]>) => {
	const out: Array<{ readonly text: string; readonly hit: boolean }> = []
	let at = 0
	for (const [start, end] of ranges) {
		if (start < at) continue
		if (start > at) out.push({ text: label.slice(at, start), hit: false })
		out.push({ text: label.slice(start, end), hit: true })
		at = end
	}
	if (at < label.length) out.push({ text: label.slice(at), hit: false })
	return out
}

export const CommandMenu = Native.component(CommandMenuLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const shown = shownCommands(props.commands, model.page, model.query, props.recent, props.focusGroup)
		const activeId = activeIn(shown, model.active)
		const loading = props.loading === true
		const pages = model.page.map((id) => props.commands.find((c) => c.id === id)?.label ?? id)
		const groups = [...new Set(shown.map((c) => c.group))]
		const placeholder = pages.length > 0 ? `${pages.at(-1)}…` : (props.placeholder ?? "Type a command or search…")
		const name = props.label ?? t(h, "commandMenu.commandMenu")
		const context = props.context ?? undefined
		const count = loading && shown.length === 0
			? t(h, "commandMenu.searching")
			: shown.length === 1 ? t(h, "commandMenu.command") : t(h, "commandMenu.lengthCommands", { length: shown.length })

		const row = (command: (typeof shown)[number]) => {
			const { command: c, label, ranges } = command
			const disabled = c.disabled !== undefined
			const opens = hasChildren(props.commands, c.id)
			const spoken = [label, c.hint, c.disabled].filter((part) => part !== undefined).join(". ")
			return Pressable(h, { ...(disabled ? {} : { onPress: CommandMenuMessage.ClickedCommand({ id: c.id }) }), props: { disabled, ...pressFeedback(s.pressed) } })
				.key(c.id)
				.style({ ...s.row, ...(activeId === c.id ? s.rowActive : {}), ...(disabled ? s.rowDisabled : {}) })
				.prop("role", opens ? "menuitem" : "button")
				.prop("accessibilityLabel", spoken)
				.prop("accessibilityState", a11yState({ disabled, selected: activeId === c.id }))
				.prop("testID", `command-${c.id}`)
				.children(
					c.glyph !== undefined && h.view.prop("importantForAccessibility", "no-hide-descendants").children(GlyphView(h, c.glyph)),
					h.view.style(s.labels).children(
						h.text
							.style({ ...s.label, ...(c.consequential === true ? s.labelDanger : {}) })
							.prop("numberOfLines", 1)
							.children(...runs(label, ranges ?? []).map((r) => (r.hit ? h.text.style(s.hit).children(r.text) : r.text))),
						disabled && h.text.style(s.reason).prop("numberOfLines", 2).children(c.disabled),
					),
					c.hint !== undefined && h.text.style(s.hint).prop("numberOfLines", 1).children(c.hint),
					opens && Icon(h, "forward", { size: 16, color: theme.color.faint }),
				)
		}

		const sheet = Sheet(h, {
			key: "command-menu",
			open: model.open,
			title: name,
			onOpenChange: (open) => (open ? undefined : CommandMenuMessage.CancelledDialog()),
			children: [
				(context !== undefined || pages.length > 0) &&
					h.view.style(s.crumbs).children(
						pages.length > 0 &&
							Pressable(h, { onPress: CommandMenuMessage.ClickedBack(), props: { ...pressFeedback(s.pressed), hitSlop: 4 } })
								.style(s.back)
								.prop("role", "button")
								.prop("accessibilityLabel", t(h, "commandMenu.back"))
								.children(
									Icon(h, "back", { size: 16, color: theme.color.muted }),
									h.text.style(s.backText).prop("numberOfLines", 1).prop("importantForAccessibility", "no").children(pages.join(" › ")),
								),
						context !== undefined && h.text.style(s.chip).prop("numberOfLines", 1).children(context),
					),
				h.input
					.style(s.input)
					.value(model.query)
					.placeholder(placeholder)
					.prop("placeholderTextColor", theme.color.faint)
					.prop("selectionColor", theme.color.accent)
					.prop("autoFocus", true)
					.prop("autoCapitalize", "none")
					.prop("autoCorrect", false)
					.prop("returnKeyType", "go")
					.prop("accessibilityLabel", placeholder)
					.prop("testID", "command-query")
					.on("input", ({ value }) => CommandMenuMessage.UpdatedQuery({ query: value }))
					.on("submit", () => CommandMenuMessage.PressedKey({ key: "Enter" })),
				h.text.style(s.spoken).prop("accessibilityLiveRegion", "polite").children(count),
				shown.length === 0
					? h.text
							.style(s.status)
							.children(
								loading
									? t(h, "commandMenu.searching")
									: model.query.trim() === ""
										? t(h, "commandMenu.nothingHereYet")
										: t(h, "commandMenu.nothingMatchesQueryTry", { query: model.query.trim() }),
							)
					: h.view.style(s.list).prop("accessibilityLabel", props.label ?? t(h, "commandMenu.commands")).children(
							...groups.map((group) =>
								h.view
									.key(group ?? "none")
									.prop("role", "group")
									.children(
										group !== null && h.text.style(s.groupLabel).prop("role", "heading").children(group),
										...shown.filter((c) => c.group === group).map(row),
									),
							),
							loading && h.text.style(s.status).children(t(h, "commandMenu.searchingForMore")),
						),
			],
		})
		if (props.trigger === undefined) return h.view.children(sheet)
		return h.view.children(
			Pressable(h, { onPress: CommandMenuMessage.PressedOpenShortcut(), props: { ...pressFeedback(s.pressed) } })
				.style(s.trigger)
				.prop("role", "button")
				.prop("accessibilityLabel", props.trigger)
				.children(
					Icon(h, "search", { size: 16, color: theme.color.muted }),
					h.text.style(s.triggerText).prop("numberOfLines", 1).prop("importantForAccessibility", "no").children(props.trigger),
				),
			sheet,
		)
	},
})
