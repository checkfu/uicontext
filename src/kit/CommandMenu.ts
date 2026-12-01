import { Component, Mount, UiSchema } from "@effect/ui"
import { Html, HtmlCommand, HtmlSubscription } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Dialog } from "../Dialog.ts"
import { Glyph, GlyphView } from "../Glyph.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"

// K-CMD: the command menu. Mod+K opens it in a native modal <dialog>; typing filters every command the
// person may run on what they're looking at (`context`), grouped; arrows move, Enter runs, Escape goes
// back a level or closes. A command with children opens them as a page ("Change status…" → the
// statuses), and from the top level a search reaches into those pages too ("done" finds
// "Change status › Done"). The input is an ARIA combobox and the commands its listbox.
//
// The app owns the commands and what they do: running one reports `RequestedCommand`. Commands the
// person can't run either aren't listed, or are listed `disabled` with the reason. Agents run a
// command by id without opening the menu; a `consequential` one names the command and the context.

export const CommandItem = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** the heading it's listed under: "Issue", "Navigation" */
	group: Schema.optional(Schema.String),
	/** the command whose page it's on: "change-status" for each status */
	parent: Schema.optional(Schema.String),
	/** other words that find it: ["assign", "owner"] */
	keywords: Schema.optional(Schema.Array(Schema.String)),
	/** its shortcut, key by key: ["G", "I"] or ["⌘", "⇧", "C"] */
	shortcut: Schema.optional(Schema.Array(Schema.String)),
	glyph: Schema.optional(Glyph),
	/** a quiet detail on the right: the current value, a count */
	hint: Schema.optional(Schema.String),
	/** why it can't run now: listed, dimmed, with the reason */
	disabled: Schema.optional(Schema.String),
	/** destructive: agents name it and the context, and a person confirms */
	consequential: Schema.optional(Schema.Boolean),
})
export type CommandItem = typeof CommandItem.Type

export const CommandMenuProps = Schema.Struct({
	commands: Schema.Array(CommandItem),
	/** the menu's accessible name */
	label: Schema.optional(Schema.String),
	placeholder: Schema.optional(Schema.String),
	/** what the commands act on, shown above the input: "ENG-12 Fix sign-in" */
	context: Schema.optional(Schema.NullOr(Schema.String)),
	/** the app is fetching more results for the query */
	loading: Schema.optional(Schema.Boolean),
	/** Mod+K opens it (true unless set false, as when the app opens it itself) */
	shortcut: Schema.optional(Schema.Boolean),
	/** a button that opens it, with this label ("Search"), for people who don't know Mod+K */
	trigger: Schema.optional(Schema.String),
	agentId: Schema.optional(Schema.String),
})
export type CommandMenuProps = typeof CommandMenuProps.Type

const CommandMenuModel = Schema.Struct({
	open: Schema.Boolean,
	query: Schema.String,
	/** the pages opened, outermost first */
	page: Schema.Array(Schema.String),
	active: Schema.NullOr(Schema.String),
})
type CommandMenuModel = typeof CommandMenuModel.Type

const CommandMenuMessage = UiSchema.TaggedEnum({
	PressedOpenShortcut: {},
	CancelledDialog: {},
	UpdatedQuery: { query: Schema.String },
	PressedKey: { key: Schema.String },
	HoveredCommand: { id: Schema.String },
	/** a click, or an agent */
	ClickedCommand: { id: Schema.String },
	ClickedBack: {},
})

export const CommandMenuEvents = UiSchema.TaggedEnum({
	RequestedCommand: { id: Schema.String },
	/** the query changed: the app may add results for it (people, issues, pages) */
	Searched: { query: Schema.String },
	Opened: {},
	Closed: {},
})

// --- filtering ---------------------------------------------------------------------------------------

const byId = (commands: ReadonlyArray<CommandItem>) => new Map(commands.map((c) => [c.id, c]))

/** "Change status › Done": a command with the pages above it. */
export const commandPath = (commands: ReadonlyArray<CommandItem>, command: CommandItem) => {
	const index = byId(commands)
	const names: Array<string> = [command.label]
	let parent = command.parent
	while (parent !== undefined && names.length < 6) {
		const up = index.get(parent)
		if (up === undefined) break
		names.unshift(up.label.replace(/…$/u, ""))
		parent = up.parent
	}
	return names.join(" › ")
}

/** A command's group, or the group of the page it's on. */
const groupOf = (commands: ReadonlyArray<CommandItem>, command: CommandItem): string | null => {
	const index = byId(commands)
	let current: CommandItem | undefined = command
	for (let depth = 0; current !== undefined && depth < 6; depth++) {
		if (current.group !== undefined) return current.group
		current = current.parent === undefined ? undefined : index.get(current.parent)
	}
	return null
}

const hasChildren = (commands: ReadonlyArray<CommandItem>, id: string) => commands.some((c) => c.parent === id)

/** How well a command matches: 0 starts with the query, 1 a word does, 2 contains it; null misses. */
const score = (haystack: string, label: string, query: string): number | null => {
	const words = query
		.toLowerCase()
		.split(/\s+/u)
		.filter((w) => w !== "")
	if (words.length === 0) return 0
	const text = haystack.toLowerCase()
	if (!words.every((w) => text.includes(w))) return null
	const name = label.toLowerCase()
	if (name.startsWith(query.toLowerCase().trim())) return 0
	return words.every((w) => name.split(/[\s›/-]+/u).some((part) => part.startsWith(w))) ? 1 : 2
}

export interface ShownCommand {
	readonly command: CommandItem
	/** its label with its pages, when found from above them */
	readonly label: string
	readonly group: string | null
}

/** The commands the menu lists now: the page's, or every match from the top level. */
export const shownCommands = (
	commands: ReadonlyArray<CommandItem>,
	page: ReadonlyArray<string>,
	query: string,
): ReadonlyArray<ShownCommand> => {
	const here = page.at(-1)
	const searchAll = here === undefined && query.trim() !== ""
	const candidates = searchAll ? commands : commands.filter((c) => c.parent === here)
	const scored = candidates.flatMap((command, order) => {
		const label = searchAll && command.parent !== undefined ? commandPath(commands, command) : command.label
		const group = searchAll ? groupOf(commands, command) : (command.group ?? null)
		const s = score([label, ...(command.keywords ?? []), group ?? ""].join(" "), label, query)
		return s === null ? [] : [{ command, label, group, s, order }]
	})
	// groups keep the order they first appear in; within one, the best match first
	const groups = [...new Set(scored.map((c) => c.group))]
	return groups.flatMap((group) =>
		scored
			.filter((c) => c.group === group)
			.toSorted((a, b) => a.s - b.s || a.order - b.order)
			.map(({ command, label }) => ({ command, label, group })),
	)
}

const enabledShown = (shown: ReadonlyArray<ShownCommand>) => shown.filter((s) => s.command.disabled === undefined)

/** Apple platforms take ⌘ for Mod: known only in the browser, from the platform it reports. */
export const isApplePlatform = () => {
	const platform =
		(navigator as Navigator & { readonly userAgentData?: { readonly platform?: string } }).userAgentData?.platform ??
		navigator.platform
	return /mac|iphone|ipad|ipod|ios/iu.test(platform)
}

/** Marks the trigger on Apple platforms, so it shows ⌘K; the server and other platforms show Ctrl K. */
const MarkPlatform = Mount.make("CommandMenu.MarkPlatform", {}, (node: HTMLElement) =>
	Effect.sync(() => {
		if (isApplePlatform()) node.dataset["apple"] = ""
	}).pipe(Effect.as(Component.noop)),
)

const Input = Html.ref("CommandMenu.input", "input")
const Option = Html.ref("CommandMenu.option", "div")
const silent = () => Component.noop

// --- agents ------------------------------------------------------------------------------------------

const SNAPSHOT_COMMANDS = 15

/** One command as agents read it. */
interface SnapshotCommand {
	readonly id: string
	readonly label: string
	disabled?: string
}

const CommandMenuAgent = Agent.contract({
	component: "CommandMenu",
	message: CommandMenuMessage,
	id: (props: CommandMenuProps) => props.agentId ?? "command-menu",
	label: (_model: CommandMenuModel, props) => props.label ?? "Command menu",
	snapshot: {
		schema: Schema.Struct({
			open: Schema.Boolean,
			context: Schema.NullOr(Schema.String),
			query: Schema.String,
			commands: Schema.Array(
				Schema.Struct({ id: Schema.String, label: Schema.String, disabled: Schema.optional(Schema.String) }),
			),
			more: Schema.Number,
		}),
		from: (model, props) => {
			const shown = model.open
				? shownCommands(props.commands, model.page, model.query)
				: shownCommands(props.commands, [], "")
			return {
				open: model.open,
				context: props.context ?? null,
				query: model.query,
				commands: shown.slice(0, SNAPSHOT_COMMANDS).map(({ command, label }) => {
					const entry: SnapshotCommand = { id: command.id, label }
					if (command.disabled !== undefined) entry.disabled = command.disabled
					return entry
				}),
				more: Math.max(0, shown.length - SNAPSHOT_COMMANDS),
			}
		},
	},
	choices: (_model, props) =>
		props.commands
			.filter((c) => c.disabled === undefined && !hasChildren(props.commands, c.id))
			.map((c) => ({ value: c.id, label: commandPath(props.commands, c) })),
	actions: {
		ClickedCommand: {
			description: "Run a command by its id (see page_query), on the context page_snapshot shows",
			check: (_model, props, m: { readonly id: string }) => {
				const command = props.commands.find((c) => c.id === m.id)
				if (command === undefined) return `No command ${m.id}.`
				if (hasChildren(props.commands, m.id)) return `${command.label} only opens more commands; run one of those.`
				return command.disabled
			},
			consequential: (_model, props, m: { readonly id: string }) =>
				props.commands.find((c) => c.id === m.id)?.consequential === true,
			targetOf: (_model, props, m: { readonly id: string }) => {
				const command = props.commands.find((c) => c.id === m.id)
				return {
					command: command === undefined ? null : commandPath(props.commands, command),
					context: props.context ?? null,
				}
			},
		},
	},
})

// --- styles ------------------------------------------------------------------------------------------

const styles = stylex.create({
	dialog: {
		width: "min(92vw, 640px)",
		marginTop: "12vh",
		marginBottom: "auto",
		maxHeight: "min(70vh, 560px)",
		overflow: "hidden",
	},
	frame: { display: "flex", flexDirection: "column", maxHeight: "min(70vh, 560px)" },
	top: {
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		paddingInline: space.lg,
		paddingTop: space.lg,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	crumbs: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xs },
	chip: {
		display: "inline-flex",
		alignItems: "center",
		maxWidth: "100%",
		height: 20,
		paddingInline: space.md,
		borderRadius: radius.full,
		backgroundColor: color.selected,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: 500,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	back: {
		height: 20,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: radius.full,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		color: { default: color.muted, ":hover": color.fg },
		fontWeight: 500,
		fontFamily: "inherit",
		fontSize: font.xs,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	input: {
		boxSizing: "border-box",
		width: "100%",
		height: 48,
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		outline: { default: "none", ":focus": "2px solid transparent" },
		"::placeholder": { color: color.faint },
	},
	list: { flexGrow: 1, minHeight: 0, overflowY: "auto", padding: space.xs, scrollPaddingBlock: space.md },
	groupLabel: {
		paddingInline: space.md,
		paddingTop: space.md,
		paddingBottom: space.xs,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: 500,
	},
	option: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: 36,
		paddingInline: space.md,
		borderRadius: radius.sm,
		color: color.fg,
		fontSize: font.base,
		cursor: "pointer",
		userSelect: "none",
	},
	active: { backgroundColor: color.hover },
	disabled: { color: color.faint, cursor: "not-allowed" },
	danger: { color: color.danger },
	optionLabel: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	hint: { flexShrink: 0, color: color.faint, fontSize: font.sm },
	reason: { flexShrink: 0, color: color.faint, fontSize: font.xs },
	kbds: { display: "inline-flex", gap: space.xxs, flexShrink: 0 },
	kbd: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		minWidth: 18,
		height: 18,
		paddingInline: space.xxs,
		borderRadius: radius.sm,
		borderWidth: 0,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: 500,
	},
	more: { color: color.faint },
	status: {
		paddingInline: space.md,
		paddingBlock: space.lg,
		color: color.faint,
		fontSize: font.sm,
		textAlign: "center",
	},
	footer: {
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		paddingInline: space.lg,
		paddingBlock: space.sm,
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		color: color.faint,
		fontSize: font.xs,
	},
	// the trigger shows the platform's own shortcut: Ctrl K, or ⌘K once MarkPlatform finds an Apple one
	keyOther: { display: { default: "inline-flex", [stylex.when.ancestor("[data-apple]")]: "none" } },
	keyApple: { display: { default: "none", [stylex.when.ancestor("[data-apple]")]: "inline-flex" } },
	trigger: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		width: "100%",
		height: 32,
		paddingInline: space.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: radius.md,
		backgroundColor: { default: color.panel, ":hover": color.hover },
		boxShadow: shadow.sm,
		color: { default: color.muted, ":hover": color.fg },
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	sr: {
		position: "absolute",
		width: 1,
		height: 1,
		margin: -1,
		padding: 0,
		overflow: "hidden",
		clipPath: "inset(50%)",
		whiteSpace: "nowrap",
		borderWidth: 0,
	},
})

// --- the component -----------------------------------------------------------------------------------

const closed = { open: false, query: "", page: [], active: null }

/** What running a command does: a command with children opens their page; any other is run. */
type Plan =
	| { readonly _tag: "Skip" }
	| { readonly _tag: "Page"; readonly page: ReadonlyArray<string>; readonly active: string | null }
	| { readonly _tag: "Run" }

const planRun = (commands: ReadonlyArray<CommandItem>, page: ReadonlyArray<string>, id: string): Plan => {
	const command = commands.find((c) => c.id === id)
	if (command === undefined || command.disabled !== undefined) return { _tag: "Skip" }
	if (!hasChildren(commands, id)) return { _tag: "Run" }
	const next = [...page, id]
	return { _tag: "Page", page: next, active: enabledShown(shownCommands(commands, next, ""))[0]?.command.id ?? null }
}

export const CommandMenu = Html.component({
	name: "CommandMenu",
	props: CommandMenuProps,
	model: CommandMenuModel,
	message: CommandMenuMessage,
	events: CommandMenuEvents,
}).make({
	init: () => closed,
	subscriptions: ($) => [
		CommandMenuAgent($),
		$.props.shortcut !== false &&
			HtmlSubscription.onDocument(
				"keydown",
				({ key, ctrl, meta, alt, shift, composing }) =>
					!composing && key.toLowerCase() === "k" && (ctrl || meta) && !alt && !shift
						? CommandMenuMessage.PressedOpenShortcut()
						: undefined,
				{ preventDefault: true },
			),
	],
	update: {
		PressedOpenShortcut: ($) => {
			if ($.model.open) return $.evolve(closed).emit(CommandMenuEvents.Closed())
			const first = enabledShown(shownCommands($.props.commands, [], ""))[0]
			return $.evolve({ ...closed, open: true, active: first?.command.id ?? null })
				.emit(CommandMenuEvents.Opened())
				.run(HtmlCommand.focus(Input, silent))
		},
		CancelledDialog: ($) => {
			if ($.model.page.length > 0) {
				const page = $.model.page.slice(0, -1)
				const first = enabledShown(shownCommands($.props.commands, page, ""))[0]
				return $.evolve({ page, query: "", active: first?.command.id ?? null })
			}
			return $.evolve(closed).emit(CommandMenuEvents.Closed())
		},
		ClickedBack: ($) => {
			const page = $.model.page.slice(0, -1)
			const first = enabledShown(shownCommands($.props.commands, page, ""))[0]
			return $.evolve({ page, query: "", active: first?.command.id ?? null }).run(HtmlCommand.focus(Input, silent))
		},
		UpdatedQuery: ($, { query }) => {
			const first = enabledShown(shownCommands($.props.commands, $.model.page, query))[0]
			return $.evolve({ query, active: first?.command.id ?? null }).emit(CommandMenuEvents.Searched({ query }))
		},
		HoveredCommand: ($, { id }) => ($.model.active === id ? $.model : $.evolve({ active: id })),
		PressedKey: ($, { key }) => {
			const shown = enabledShown(shownCommands($.props.commands, $.model.page, $.model.query))
			const index = shown.findIndex((s) => s.command.id === $.model.active)
			const move = (to: ShownCommand | undefined) =>
				to === undefined
					? $.model
					: $.evolve({ active: to.command.id }).run(
							HtmlCommand.scrollIntoView(Option.at(to.command.id), silent, { block: "nearest" }),
						)
			switch (key) {
				case "ArrowDown":
					return move(shown[(index + 1) % shown.length])
				case "ArrowUp":
					return move(shown[(index - 1 + shown.length) % shown.length])
				case "Enter": {
					if ($.model.active === null) return $.model
					const plan = planRun($.props.commands, $.model.page, $.model.active)
					if (plan._tag === "Skip") return $.model
					return plan._tag === "Page"
						? $.evolve({ page: plan.page, query: "", active: plan.active })
						: $.evolve(closed)
								.emit(CommandMenuEvents.RequestedCommand({ id: $.model.active }))
								.emit(CommandMenuEvents.Closed())
				}
				case "Backspace":
					return $.model.query === "" && $.model.page.length > 0
						? $.evolve({
								page: $.model.page.slice(0, -1),
								active:
									enabledShown(shownCommands($.props.commands, $.model.page.slice(0, -1), ""))[0]?.command.id ?? null,
							})
						: $.model
				default:
					return $.model
			}
		},
		ClickedCommand: ($, { id }) => {
			const plan = planRun($.props.commands, $.model.page, id)
			if (plan._tag === "Skip") return $.model
			if (plan._tag === "Page") {
				return $.evolve({ page: plan.page, query: "", active: plan.active }).run(HtmlCommand.focus(Input, silent))
			}
			// an agent runs a command with the menu closed: nothing to close
			const ran = $.evolve(closed).emit(CommandMenuEvents.RequestedCommand({ id }))
			return $.model.open ? ran.emit(CommandMenuEvents.Closed()) : ran
		},
	},
	view: (h, model) => {
		const props = h.props
		const shown = shownCommands(props.commands, model.page, model.query)
		const listId = h.id("list")
		const optionId = (id: string) => h.id("option", id)
		const pages = model.page.map((id) => props.commands.find((c) => c.id === id)?.label ?? id)
		const groups = [...new Set(shown.map((s) => s.group))]
		const placeholder = pages.length > 0 ? `${pages.at(-1)}…` : (props.placeholder ?? "Type a command or search…")
		const dialog = Dialog(h, {
			open: model.open,
			onClose: CommandMenuMessage.CancelledDialog(),
			label: props.label ?? "Command menu",
			style: styles.dialog,
			children: model.open
				? [
						h.div.attrs(sx(styles.frame)).children(
							h.div.attrs(sx(styles.top)).children(
								(props.context !== undefined && props.context !== null) || pages.length > 0
									? h.div.attrs(sx(styles.crumbs)).children(
											props.context !== undefined &&
												props.context !== null &&
												h.span.attrs({ title: props.context, ...sx(styles.chip) }).children(props.context),
											pages.length > 0 &&
												h.button
													.attrs({ type: "button", "aria-label": "Back", ...sx(styles.back) })
													.on("click", CommandMenuMessage.ClickedBack())
													.children(`← ${pages.join(" › ")}`),
										)
									: undefined,
								h.input
									.ref(Input)
									.attrs({
										type: "text",
										role: "combobox",
										autofocus: "",
										autocomplete: "off",
										spellcheck: "false",
										"aria-label": placeholder,
										placeholder,
										"aria-expanded": "true",
										"aria-controls": listId,
										"aria-autocomplete": "list",
										"aria-activedescendant": model.active === null ? undefined : optionId(model.active),
										...sx(styles.input),
									})
									.value(model.query)
									.on("input", ({ value }) => CommandMenuMessage.UpdatedQuery({ query: value }))
									.on(
										"keydown",
										({ key, composing }) =>
											!composing && (
												key === "ArrowDown" || key === "ArrowUp" || key === "Enter" ||
												(key === "Backspace" && model.query === "" && model.page.length > 0)
											)
												? CommandMenuMessage.PressedKey({ key })
												: undefined,
										// Only Backspace used to leave a page cancels native deletion.
										{ preventDefault: true },
									),
							),
							h.div
								.attrs({ id: listId, role: "listbox", "aria-label": props.label ?? "Commands", ...sx(styles.list) })
								.children(
									...groups.map((group) => {
										const groupId = h.id("group", group ?? "none")
										const rows = shown.filter((s) => s.group === group)
										return h.div
											.key(group ?? "none")
											.attrs({
												role: "group",
												"aria-labelledby": group === null ? undefined : groupId,
											})
											.children(
												group !== null &&
													h.div.attrs({ id: groupId, role: "presentation", ...sx(styles.groupLabel) }).children(group),
												...rows.map(({ command, label }) => {
													const active = model.active === command.id
													const opens = hasChildren(props.commands, command.id)
													return h.div
														.key(command.id)
														.ref(Option.at(command.id))
														.attrs({
															id: optionId(command.id),
															role: "option",
															"aria-selected": String(active),
															"aria-disabled": command.disabled === undefined ? undefined : "true",
															"aria-haspopup": opens ? "listbox" : undefined,
															...sx(
																styles.option,
																active && styles.active,
																command.consequential === true && styles.danger,
																command.disabled !== undefined && styles.disabled,
															),
														})
														.on("pointermove", CommandMenuMessage.HoveredCommand({ id: command.id }))
														.on("click", CommandMenuMessage.ClickedCommand({ id: command.id }))
														.children(
															command.glyph !== undefined && GlyphView(h, command.glyph),
															h.span.attrs(sx(styles.optionLabel)).children(label),
															command.disabled !== undefined &&
																h.span.attrs(sx(styles.reason)).children(command.disabled),
															command.hint !== undefined && h.span.attrs(sx(styles.hint)).children(command.hint),
															command.shortcut !== undefined &&
																h.span
																	.attrs({ "aria-label": `Shortcut ${command.shortcut.join(" ")}`, ...sx(styles.kbds) })
																	.children(...command.shortcut.map((k) => h.kbd.attrs(sx(styles.kbd)).children(k))),
															opens && h.span.attrs({ "aria-hidden": "true", ...sx(styles.more) }).children("›"),
														)
												}),
											)
									}),
									shown.length === 0 &&
										h.div
											.attrs(sx(styles.status))
											.children(props.loading === true ? "Searching…" : `No commands match “${model.query}”`),
								),
							h.div
								.attrs({ role: "status", ...sx(styles.sr) })
								.children(shown.length === 1 ? "1 command" : `${shown.length} commands`),
							h.div
								.attrs({ "aria-hidden": "true", ...sx(styles.footer) })
								.children(
									h.span.children("↑↓ to move"),
									h.span.children("↵ to run"),
									h.span.children(pages.length > 0 ? "esc to go back" : "esc to close"),
								),
						),
					]
				: [],
		})
		if (props.trigger === undefined) return dialog
		return h.span.children(
			h.button
				.attrs({
					type: "button",
					"aria-haspopup": "dialog",
					"aria-keyshortcuts": "Control+K Meta+K",
					...sx(styles.trigger, stylex.defaultMarker()),
				})
				.on("click", CommandMenuMessage.PressedOpenShortcut())
				.onMount(MarkPlatform({}))
				.children(
					h.span.attrs(sx(styles.optionLabel)).children(props.trigger),
					h.span
						.attrs({ "aria-hidden": "true", ...sx(styles.kbds) })
						.children(
							h.kbd.attrs(sx(styles.kbd, styles.keyOther)).children("Ctrl K"),
							h.kbd.attrs(sx(styles.kbd, styles.keyApple)).children("⌘K"),
						),
				),
			dialog,
		)
	},
})
