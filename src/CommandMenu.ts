import { Command, Component, Mount } from "effect/ui"
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Dialog } from "./Dialog.ts"
import { GlyphView } from "./Glyph.ts"
import { KeyHint } from "./Kbd.ts"
import { type Style, sx, visuallyHidden } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import {
	activeIn,
	commandPath,
	CommandMenuLogic,
	CommandMenuMessage,
	type CommandMenuModel,
	type CommandMenuProps,
	hasChildren,
	MOVE_KEYS,
	shownCommands,
} from "./CommandMenu.core.ts"

export {
	type CommandItem,
	commandPath,
	CommandMenuEvents,
	CommandMenuProps,
	type FuzzyMatch,
	fuzzyMatch,
	RECENT_GROUP,
	type ShownCommand,
	shownCommands,
} from "./CommandMenu.core.ts"
import { labels, localeSource } from "./Locale.ts"
import { commandMenuLabels } from "./locale/en/commandMenu.ts"

const { t } = labels(commandMenuLabels)

// K-CMD: the command menu. Mod+K opens it in a native modal <dialog>; typing filters every command the
// person may run on what they're looking at (`context`), grouped; arrows move, Enter runs, Escape goes
// back a level or closes. A command with children opens them as a page ("Change status…" → the
// statuses), and from the top level a search reaches into those pages too ("done" finds
// "Change status › Done"). The input is an ARIA combobox and the commands its listbox.
//
// The app owns the commands and what they do: running one reports `RequestedCommand`. Commands the
// person can't run either aren't listed, or are listed `disabled` with the reason. Agents run a
// command by id without opening the menu; a `consequential` one names the command and the context.
//
// What it lists and what each key does is ./CommandMenu.core.ts, shared with the terminal; this file
// draws it in the browser and adds focus, scrolling and Mod+K.

/** Apple platforms take ⌘ for Mod: known only in the browser, from the platform it reports. */
export const isApplePlatform = () => {
	const platform =
		(navigator as Navigator & { readonly userAgentData?: { readonly platform?: string } }).userAgentData?.platform ??
		navigator.platform
	return /mac|iphone|ipad|ipod|ios/iu.test(platform)
}

/** Marks the trigger on Apple platforms, so it shows ⌘K; the server and other platforms show Ctrl K. */
const MarkPlatform = /* @__PURE__ */ Mount.make("CommandMenu.MarkPlatform", {}, (node: HTMLElement) =>
	Effect.sync(() => {
		if (isApplePlatform()) node.dataset["apple"] = ""
	}).pipe(Effect.as(Component.noop)),
)

/** A label with the characters the query matched in bold. */
const Highlighted = <M>(h: Html.H<M>, label: string, ranges: ReadonlyArray<readonly [number, number]>) => {
	const segments: Array<{ readonly text: string; readonly hit: boolean }> = []
	let at = 0
	for (const [start, end] of ranges) {
		if (start < at) continue
		if (start > at) segments.push({ text: label.slice(at, start), hit: false })
		segments.push({ text: label.slice(start, end), hit: true })
		at = end
	}
	if (at < label.length) segments.push({ text: label.slice(at), hit: false })
	return segments.map(({ text, hit }) => (hit ? h.mark.attrs(sx(styles.mark)) : h.span).children(text))
}

const Input = /* @__PURE__ */ Html.ref("CommandMenu.input", "input")
const Option = /* @__PURE__ */ Html.ref("CommandMenu.option", "div")
const silent = () => Component.noop

/**
 * After a command runs and the menu closes, focus that fell to the page itself goes to the main
 * heading, so the keyboard starts on the page the command opened. Focus the app moved stays.
 */
const FocusPageHeading = /* @__PURE__ */ Command.make("CommandMenu.FocusPageHeading", {}, () =>
	Effect.sync(() => {
		if (typeof requestAnimationFrame === "undefined") return
		let frames = 0
		const attempt = () => {
			const active = document.activeElement
			if (active !== null && active !== document.body) return
			// the innermost main: an app's own, inside a page that is a main itself
			const heading = [...document.querySelectorAll("main, [role=main]")].reverse().map((main) => main.querySelector<HTMLElement>("h1")).find((h1) => h1 !== null) ?? null
			if (heading === null) return void (++frames < 10 && requestAnimationFrame(attempt))
			if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1")
			heading.focus({ preventScroll: true })
		}
		// two frames: the dialog hands focus back, then the new page draws
		requestAnimationFrame(() => requestAnimationFrame(attempt))
	}).pipe(Effect.as(Component.noop)))

// --- agents ------------------------------------------------------------------------------------------

const SNAPSHOT_COMMANDS = 15

/** One command as agents read it. */
interface SnapshotCommand {
	readonly id: string
	readonly label: string
	disabled?: string | undefined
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
				? shownCommands(props.commands, model.page, model.query, props.recent, props.focusGroup)
				: shownCommands(props.commands, [], "", props.recent, props.focusGroup)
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

// a band 40% of the bar wide, from just off its start to just past its end
const sweep = stylex.keyframes({ from: { transform: "translateX(-100%)" }, to: { transform: "translateX(250%)" } })

const pseudo = stylex.create({
	// the band that runs along the progress line
	progress: {
		"::after": {
			content: "''",
			display: "block",
			width: "40%",
			height: "100%",
			backgroundImage: `linear-gradient(90deg, transparent, ${color.focusRing}, transparent)`,
			transform: "translateX(-100%)",
			animationName: { default: sweep, "@media (prefers-reduced-motion: reduce)": "none" },
			animationDuration: motion.sweep,
			animationIterationCount: "infinite",
			animationTimingFunction: motion.easeInOut,
		},
	},
})
// StyleX types a style with a condition inside a pseudo-element as no style at all, though stylex.attrs applies it
const progressBand = pseudo.progress as unknown as Style

// The trigger's container is narrower than its words and shortcut: show the glass alone.
const TINY = "@container (max-width: 7rem)"
// the kit's search glass (icons/paths.ts), kept here so the menu doesn't ship the whole set
const searchPath = "m21 21-4.3-4.3M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z"

const styles = stylex.create({
	dialog: {
		// near the top on a phone, so its keyboard doesn't cover the results
		marginTop: { default: "12svh", "@media (max-width: 639px)": 8 },
		// a phone shows other dialogs as a sheet from the bottom; this one stays a card at the top
		marginInline: { default: null, "@media (max-width: 639px)": space.md },
		width: { default: "min(92vw, 640px)", "@media (max-width: 639px)": "auto" },
		borderRadius: corner.popover,
		boxShadow: elevation.menu,
		marginBottom: "auto",
		maxHeight: "min(70dvh, 560px)",
		overflow: "hidden",
	},
	frame: { display: "flex", flexDirection: "column", maxHeight: "min(70dvh, 560px)" },
	top: {
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		paddingInline: space.lg,
		paddingTop: space.lg,
		borderBottomWidth: stroke.hairline,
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
		borderRadius: corner.pill,
		backgroundColor: color.selected,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: weight.medium,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	back: {
		height: 20,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontWeight: weight.medium,
		fontFamily: "inherit",
		fontSize: font.xs,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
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
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus": "2px solid transparent" },
		"::placeholder": { color: color.faint },
	},
	list: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: space.xs, scrollPaddingBlock: space.md },
	groupLabel: {
		paddingInline: space.md,
		paddingTop: space.md,
		paddingBottom: space.xs,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: weight.medium,
	},
	option: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderRadius: `calc(${corner.control} - 2px)`,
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
		borderRadius: corner.tag,
		borderWidth: 0,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
	},
	more: { color: color.faint },
	// the letters the query matched, in the label's own color but heavier
	mark: { backgroundColor: "transparent", color: "inherit", fontWeight: weight.semibold },
	progress: {
		height: 2,
		marginInline: `calc(-1 * ${space.lg})`,
		marginBlockEnd: -1,
		overflow: "hidden",
	},
	statusMore: { paddingBlock: space.md, fontSize: font.xs },
	status: {
		paddingInline: space.md,
		paddingBlock: space.lg,
		color: color.faint,
		fontSize: font.sm,
		textAlign: "center",
	},
	footer: {
		// key hints mean nothing to a finger
		display: { default: "flex", "@media (pointer: coarse)": "none" },
		alignItems: "center",
		gap: space.lg,
		paddingInline: space.lg,
		paddingBlock: space.sm,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		color: color.faint,
		fontSize: font.xs,
	},
	// the trigger shows the platform's own shortcut: Ctrl K, or ⌘K once MarkPlatform finds an Apple one
	triggerIcon: { flexShrink: 0, color: color.faint },
	roomy: { display: { default: null, [TINY]: "none" } },
	triggerWords: { position: { default: null, [TINY]: "absolute" }, width: { default: null, [TINY]: 1 }, height: { default: null, [TINY]: 1 }, overflow: { default: null, [TINY]: "hidden" }, clipPath: { default: null, [TINY]: "inset(50%)" }, whiteSpace: { default: null, [TINY]: "nowrap" } },
	keyOther: { display: { default: "inline-flex", [stylex.when.ancestor("[data-apple]")]: "none" } },
	keyApple: { display: { default: "none", [stylex.when.ancestor("[data-apple]")]: "inline-flex" } },
	// the trigger reads as a search field; with too little room for its words it's an icon button
	trigger: {
		display: "flex",
		alignItems: "center",
		justifyContent: { default: null, [TINY]: "center" },
		gap: space.md,
		width: "100%",
		height: density.control,
		paddingInline: { default: space.md, [TINY]: 0 },
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.line, [TINY]: "transparent" },
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, [TINY]: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		boxShadow: { default: elevation.control, [TINY]: "none" },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		// no fade: the highlight keeps up with the arrow keys
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
})

// --- the component -----------------------------------------------------------------------------------

// The core decides what changes; these run after it, on the Model it returned, and add the browser's
// part: focus back in the field, and the highlighted row scrolled into view.
export const CommandMenu = /* @__PURE__ */ Html.component(CommandMenuLogic).make({
	subscriptions: ($) => [
		CommandMenuAgent($),
		$.props.shortcut !== false &&
			HtmlSubscription.onDocument(
				"keydown",
				({ key, ctrl, meta, alt, shift, composing, defaultPrevented }) =>
					// a focused control that claimed Mod+K (an editor linking text) keeps it
					!composing && !defaultPrevented && key.toLowerCase() === "k" && (ctrl || meta) && !alt && !shift
						? CommandMenuMessage.PressedOpenShortcut()
						: undefined,
				{ preventDefault: true },
			),
	],
	update: {
		PressedOpenShortcut: ($) => ($.model.open ? $.run(HtmlCommand.focus(Input, silent)) : $.model),
		ClickedBack: ($) => $.run(HtmlCommand.focus(Input, silent)),
		PressedKey: ($, { key }) => {
			const active = $.model.active
			const listed = shownCommands($.props.commands, $.model.page, $.model.query, $.props.recent, $.props.focusGroup)
			if (key === "Enter" && !$.model.open) return $.run(FocusPageHeading.make())
			return MOVE_KEYS.has(key) && active !== null && listed.some((s) => s.command.id === active && s.command.disabled === undefined)
				? $.run(HtmlCommand.scrollIntoView(Option.at(active), silent, { block: "nearest" }))
				: $.model
		},
		// a command with children opened its page: the field keeps focus for the next query
		ClickedCommand: ($, { id }) =>
			$.model.page.at(-1) === id ? $.run(HtmlCommand.focus(Input, silent)) : !$.model.open ? $.run(FocusPageHeading.make()) : $.model,
	},
	view: (h, model) => {
		const props = h.props
		const shown = shownCommands(props.commands, model.page, model.query, props.recent, props.focusGroup)
		const activeId = activeIn(shown, model.active)
		const loading = props.loading === true
		const listId = h.id("list")
		const optionId = (id: string) => h.id("option", id)
		const pages = model.page.map((id) => props.commands.find((c) => c.id === id)?.label ?? id)
		const groups = [...new Set(shown.map((s) => s.group))]
		const placeholder = pages.length > 0 ? `${pages.at(-1)}…` : (props.placeholder ?? "Type a command or search…")
		const dialog = Dialog(h, {
			open: model.open,
			onOpenChange: () => CommandMenuMessage.CancelledDialog(),
			title: props.label ?? t(h, "commandMenu.commandMenu"),
			hideTitle: true,
			style: styles.dialog,
			// opened from the keyboard many times a day: it appears and goes at once
			instant: true,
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
													.attrs({ type: "button", "aria-label": t(h, "commandMenu.back"), ...sx(styles.back) })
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
										"aria-activedescendant": activeId === null ? undefined : optionId(activeId),
										...sx(styles.input),
									})
									.value(model.query)
									.on("input", ({ value }) => CommandMenuMessage.UpdatedQuery({ query: value }))
									.on(
										"keydown",
										({ key, composing }) =>
											!composing && (
												key === "ArrowDown" || key === "ArrowUp" || key === "PageDown" || key === "PageUp" || key === "Enter" ||
												(key === "Backspace" && model.query === "" && model.page.length > 0)
											)
												? CommandMenuMessage.PressedKey({ key })
												: undefined,
										// Only Backspace used to leave a page cancels native deletion.
										{ preventDefault: true },
									),
								// a thin bar under the input while the app looks for more results
								loading && h.div.attrs({ "aria-hidden": "true", ...sx(styles.progress, progressBand) }),
							),
							h.div
								.attrs({
									id: listId,
									role: "listbox",
									"aria-label": props.label ?? t(h, "commandMenu.commands"),
									"aria-busy": loading ? "true" : undefined,
									...sx(styles.list),
								})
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
												...rows.map(({ command, label, ranges }) => {
													const active = activeId === command.id
													const opens = hasChildren(props.commands, command.id)
													return h.div
														.key(command.id)
														.ref(Option.at(command.id))
														.attrs({
															id: optionId(command.id),
															role: "option",
															"aria-selected": `${active}`,
															"aria-disabled": command.disabled === undefined ? undefined : "true",
															"aria-haspopup": opens ? "listbox" : undefined,
															...sx(
																styles.option,
																active && styles.active,
																command.consequential && styles.danger,
																command.disabled !== undefined && styles.disabled,
															),
														})
														.on("pointermove", CommandMenuMessage.HoveredCommand({ id: command.id }))
														.on("click", CommandMenuMessage.ClickedCommand({ id: command.id }))
														.children(
															command.glyph !== undefined && GlyphView(h, command.glyph),
															h.span.attrs(sx(styles.optionLabel)).children(...Highlighted(h, label, ranges ?? [])),
															command.disabled !== undefined &&
																h.span.attrs(sx(styles.reason)).children(command.disabled),
															command.hint !== undefined && h.span.attrs(sx(styles.hint)).children(command.hint),
															command.shortcut !== undefined &&
																h.span
																	.attrs({ "aria-label": t(h, "commandMenu.shortcutShortcut", { shortcut: command.shortcut.join(" ") }), ...sx(styles.kbds) })
																	.children(...command.shortcut.map((k) => h.kbd.attrs({ dir: "ltr", ...sx(styles.kbd) }).children(k))),
															opens && h.span.attrs({ "aria-hidden": "true", ...sx(styles.more) }).children("›"),
														)
												}),
											)
									}),
									shown.length === 0 &&
										h.div
											.attrs(sx(styles.status))
											.children(
												loading ? t(h, "commandMenu.searching") : (model.query.trim() === "" ? t(h, "commandMenu.nothingHereYet") : t(h, "commandMenu.nothingMatchesQueryTry", { query: model.query.trim() })),
											),
									shown.length > 0 && loading && h.div.attrs(sx(styles.status, styles.statusMore)).children(t(h, "commandMenu.searchingForMore")),
								),
							h.div
								.attrs({ role: "status", ...sx(visuallyHidden) })
								.children(
									loading && shown.length === 0 ? t(h, "commandMenu.searching") : (shown.length === 1 ? t(h, "commandMenu.command") : t(h, "commandMenu.lengthCommands", { length: shown.length })),
								),
							h.div
								.attrs({ "aria-hidden": "true", ...sx(styles.footer) })
								.children(
									h.span.children(t(h, "commandMenu.toMove")),
									h.span.children(t(h, "commandMenu.toRun")),
									h.span.children(pages.length > 0 ? t(h, "commandMenu.escToGoBack") : t(h, "commandMenu.escToClose")),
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
					// only promise the shortcut when it opens this menu
					"aria-keyshortcuts": props.shortcut === false ? undefined : "Control+K Meta+K",
					...sx(styles.trigger, stylex.defaultMarker()),
				})
				.on("click", CommandMenuMessage.PressedOpenShortcut())
				.onMount(MarkPlatform({}))
				.children(
					h.svg.attrs({ viewBox: "0 0 24 24", width: "15", height: "15", fill: "none", stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round", "aria-hidden": "true", ...sx(styles.triggerIcon) })
						.children(h.path.attrs({ d: searchPath })),
					// its words name it, and stay for a screen reader when only the glass shows
					h.span.attrs(sx(styles.optionLabel, styles.triggerWords)).children(props.trigger),
					props.shortcut !== false &&
						KeyHint(h).children(h.span
							.attrs({ "aria-hidden": "true", ...sx(styles.kbds, styles.roomy) })
							.children(
								h.kbd.attrs({ dir: "ltr", ...sx(styles.kbd, styles.keyOther) }).children("Ctrl K"),
								h.kbd.attrs({ dir: "ltr", ...sx(styles.kbd, styles.keyApple) }).children("⌘K"),
							)),
				),
			dialog,
		)
	},
})
