import { OpenTui, OpenTuiSubscription } from "@effect/ui-opentui"
import {
	activeIn,
	CommandMenuLogic,
	CommandMenuMessage,
	hasChildren,
	type ShownCommand,
	shownCommands,
} from "../CommandMenu.core.ts"
import { hints, tone, windowAround } from "./tone.ts"

// The command menu in a terminal: the same commands, search and pages as the browser's, in a box.
// Ctrl+K opens it, typing filters, ↑↓ (or Ctrl+N and Ctrl+P) move, Enter runs or opens a page,
// Backspace in an empty field and Esc go back a level, and Esc closes. A click runs a row.

/** Lines of results shown at once; the list keeps the highlighted one in view. */
const LINES = 12

type Line =
	| { readonly _tag: "Group"; readonly group: string }
	| { readonly _tag: "Command"; readonly shown: ShownCommand }

const linesOf = (shown: ReadonlyArray<ShownCommand>): ReadonlyArray<Line> => {
	const groups = [...new Set(shown.map((s) => s.group))]
	return groups.flatMap((group) => [
		...(group === null ? [] : [{ _tag: "Group", group } as const]),
		...shown.filter((s) => s.group === group).map((s) => ({ _tag: "Command", shown: s }) as const),
	])
}

/** A label with the characters the query matched in bold. */
const Highlighted = <M>(h: OpenTui.H<M>, label: string, ranges: ReadonlyArray<readonly [number, number]>) => {
	const segments: Array<{ readonly text: string; readonly hit: boolean }> = []
	let at = 0
	for (const [start, end] of ranges) {
		if (start < at) continue
		if (start > at) segments.push({ text: label.slice(at, start), hit: false })
		segments.push({ text: label.slice(start, end), hit: true })
		at = end
	}
	if (at < label.length) segments.push({ text: label.slice(at), hit: false })
	return segments.map(({ text, hit }) => (hit ? h.b(text) : h.span(text)))
}

const key = (name: string, message: CommandMenuMessage, extra: { readonly ctrl?: boolean } = {}) => ({
	key: name,
	message,
	whileTyping: true,
	...extra,
})

export const CommandMenu = OpenTui.component(CommandMenuLogic).make({
	subscriptions: ({ model, props }) => [
		OpenTuiSubscription.shortcuts([
			...(props.shortcut === false ? [] : [key("k", CommandMenuMessage.PressedOpenShortcut(), { ctrl: true })]),
			...(model.open
				? [
						key("down", CommandMenuMessage.PressedKey({ key: "ArrowDown" })),
						key("n", CommandMenuMessage.PressedKey({ key: "ArrowDown" }), { ctrl: true }),
						key("up", CommandMenuMessage.PressedKey({ key: "ArrowUp" })),
						key("p", CommandMenuMessage.PressedKey({ key: "ArrowUp" }), { ctrl: true }),
						key("pagedown", CommandMenuMessage.PressedKey({ key: "PageDown" })),
						key("pageup", CommandMenuMessage.PressedKey({ key: "PageUp" })),
						key("return", CommandMenuMessage.PressedKey({ key: "Enter" })),
						key("escape", CommandMenuMessage.CancelledDialog()),
						// Backspace edits the query; only in an empty one does it leave the page
						...(model.query === "" && model.page.length > 0
							? [key("backspace", CommandMenuMessage.PressedKey({ key: "Backspace" }))]
							: []),
					]
				: []),
		]),
	],
	view: (h, model) => {
		const props = h.props
		// a keyed child, so the open menu and what shows while closed are never one reused node
		if (!model.open) {
			return h.box.children(
				props.trigger !== undefined &&
					h.text.key("trigger").style({ fg: tone.muted }).children(props.trigger, props.shortcut === false ? "" : "  ctrl+k"),
			)
		}
		const shown = shownCommands(props.commands, model.page, model.query, props.recent, props.focusGroup)
		const activeId = activeIn(shown, model.active)
		const lines = linesOf(shown)
		const focus = Math.max(0, lines.findIndex((l) => l._tag === "Command" && l.shown.command.id === activeId))
		const { start, end } = windowAround(lines.length, focus, LINES)
		const pages = model.page.map((id) => (props.commands.find((c) => c.id === id)?.label ?? id).replace(/…$/u, ""))
		const placeholder = pages.length > 0 ? `${pages.at(-1)}…` : (props.placeholder ?? "Type a command or search…")
		const crumbs = [props.context ?? null, pages.length > 0 ? `← ${pages.join(" › ")}` : null].filter((c) => c !== null)
		const loading = props.loading === true
		const menu = h.box
			.key("menu")
			.style({ flexDirection: "column", border: true, borderStyle: "rounded", borderColor: tone.line, paddingX: 1 })
			.title(props.label ?? "Commands")
			.children(
				crumbs.length > 0 && h.text.key("crumbs").style({ fg: tone.muted }).children(crumbs.join("   ")),
				h.input
					.key("query")
					.style({ width: "100%" })
					.placeholder(placeholder)
					.value(model.query)
					.focused(true)
					.on("input", ({ value }) => CommandMenuMessage.UpdatedQuery({ query: value })),
				h.box.key("list").style({ flexDirection: "column", marginTop: 1, height: Math.min(LINES, Math.max(1, lines.length)) }).children(
					lines.length === 0 &&
						h.text
							.key("status")
							.style({ fg: tone.muted })
							.children(
								loading
									? "Searching…"
									: model.query.trim() === ""
										? "Nothing here yet."
										: `No commands match “${model.query.trim()}”. Try fewer letters.`,
							),
					...lines.slice(start, end).map((line) => {
						if (line._tag === "Group") {
							return h.text.key(`g:${line.group}`).style({ fg: tone.muted }).children(line.group)
						}
						const { command, label, ranges } = line.shown
						const active = command.id === activeId
						const disabled = command.disabled !== undefined
						const fg = disabled ? tone.muted : command.consequential === true ? tone.danger : active ? tone.selectedFg : tone.fg
						const quiet = active ? tone.selectedFg : tone.muted
						return h.box
							.key(command.id)
							.style({ flexDirection: "row", gap: 2, paddingX: 1, ...(active ? { backgroundColor: tone.selected } : {}) })
							.on("mouseover", CommandMenuMessage.HoveredCommand({ id: command.id }))
							.on("mousedown", CommandMenuMessage.ClickedCommand({ id: command.id }))
							.children(
								h.text.style({ fg, flexGrow: 1, flexShrink: 1, wrapMode: "none" }).children(...Highlighted(h, label, ranges ?? [])),
								disabled && h.text.style({ fg: quiet, flexShrink: 0 }).children(command.disabled ?? ""),
								command.hint !== undefined && h.text.style({ fg: quiet, flexShrink: 0 }).children(command.hint),
								command.shortcut !== undefined &&
									h.text.style({ fg: quiet, flexShrink: 0 }).children(command.shortcut.join(" ")),
								hasChildren(props.commands, command.id) && h.text.style({ fg: quiet, flexShrink: 0 }).children("›"),
							)
					}),
				),
				h.text
					.style({ fg: tone.muted, marginTop: 1 })
					.children(
						[
							lines.length > end ? `${lines.length - end} more` : null,
							shown.length > 0 && loading ? "Searching for more…" : null,
							hints([
								["↑↓", "move"],
								["↵", "run"],
								["esc", pages.length > 0 ? "back" : "close"],
							]),
						]
							.filter((part) => part !== null)
							.join("   "),
					),
			)
		return h.box.children(menu)
	},
})
