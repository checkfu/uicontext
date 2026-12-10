import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Input } from "./FormControls.ts"
import { formatKeys, Kbd, splitKeys, spokenKeys } from "./Kbd.ts"
import { sx, liveRegion, visuallyHidden } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { shortcutEditorLabels } from "./locale/en/shortcutEditor.ts"

const { t } = labels(shortcutEditorLabels)

// ShortcutEditor: the keyboard shortcuts an app has, to change: a settings page's Keyboard
// section, an editor's key bindings. Each command shows its keys; press the keys button and then
// the new keys to set them. Escape leaves it as it was and Backspace takes the shortcut away. Keys
// another command uses ask first, then take them from it; keys the browser keeps, and plain letters
// that typing would set off, say so and aren't taken. A changed shortcut can go back to its
// default, one at a time or all at once. Search finds a command by its name or by its keys.
//
//   ShortcutEditor(h, { props: { label: "Keyboard shortcuts", commands, value: model.keys, mac: isMac() },
//     onEmit: { RequestedChange: ({ value }) => Msg.SavedKeys({ value }) } })
//
// The value holds only what differs from the defaults; null means no shortcut. `shortcutOf` gives a
// command's keys with it applied, and `normalizeShortcut` and `shortcutFromKey` work alone.

export const ShortcutCommand = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** Where it belongs: "Navigation", "Editing". */
	group: Schema.optional(Schema.String),
	/** Its keys out of the box, as Kbd writes them ("mod+shift+p"), or null for none. */
	default: Schema.NullOr(Schema.String),
})
export type ShortcutCommand = typeof ShortcutCommand.Type

/** By command id, keys that differ from its default; null for none. */
export const ShortcutValue = /* @__PURE__ */ Schema.Record(Schema.String, Schema.NullOr(Schema.String))
export type ShortcutValue = typeof ShortcutValue.Type

const order = ["mod", "ctrl", "alt", "shift", "meta"]
const alias: Record<string, string> = { cmd: "mod", command: "mod", control: "ctrl", option: "alt", opt: "alt", "⌘": "mod", "⌃": "ctrl", "⌥": "alt", "⇧": "shift", esc: "escape", return: "enter", up: "arrowup", down: "arrowdown", left: "arrowleft", right: "arrowright" }

/** One way to write a combination, so two can be compared: "Shift+Mod+K" and "⌘⇧K" are both "mod+shift+k". */
export const normalizeShortcut = (keys: string): string => {
	const parts = splitKeys(keys).map((k) => alias[k.toLowerCase()] ?? k.toLowerCase())
	const mods = order.filter((m) => parts.includes(m))
	const rest = parts.filter((p) => !order.includes(p))
	return [...mods, ...rest].join("+")
}

const named: Record<string, string> = {
	Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", Backquote: "`",
	Enter: "enter", NumpadEnter: "enter", Space: "space", Escape: "escape", Backspace: "backspace", Delete: "delete", Tab: "tab",
	ArrowUp: "arrowup", ArrowDown: "arrowdown", ArrowLeft: "arrowleft", ArrowRight: "arrowright", Home: "home", End: "end", PageUp: "pageup", PageDown: "pagedown",
}

/**
 * The combination a key press makes, or null for a modifier alone. Read from the key's place on the
 * keyboard, so Shift and Option don't turn "1" into "!" or "k" into "˚".
 */
export const shortcutFromKey = (key: { readonly code: string; readonly key: string; readonly shift: boolean; readonly ctrl: boolean; readonly alt: boolean; readonly meta: boolean }, mac: boolean): string | null => {
	const code = key.code
	const base = /^Key[A-Z]$/.test(code) ? code.slice(3).toLowerCase()
		: /^Digit\d$/.test(code) ? code.slice(5)
		: /^Numpad\d$/.test(code) ? code.slice(6)
		: /^F\d{1,2}$/.test(code) ? code.toLowerCase()
		: named[code] ?? (key.key.length === 1 ? key.key.toLowerCase() : null)
	if (base === null) return null
	const mods = [
		(mac ? key.meta : key.ctrl) ? "mod" : null,
		mac && key.ctrl ? "ctrl" : null,
		key.alt ? "alt" : null,
		key.shift ? "shift" : null,
		!mac && key.meta ? "meta" : null,
	].filter((m) => m !== null)
	return [...mods, base].join("+")
}

/** A command's keys with the changes applied, normalized, or null for none. */
export const shortcutOf = (command: ShortcutCommand, value: ShortcutValue): string | null => {
	const keys = command.id in value ? value[command.id]! : command.default
	return keys === null ? null : normalizeShortcut(keys)
}

/** By command id, the other commands set to the same keys. */
export const shortcutClashes = (commands: ReadonlyArray<ShortcutCommand>, value: ShortcutValue): ReadonlyMap<string, ReadonlyArray<string>> => {
	const byKeys = new Map<string, Array<string>>()
	for (const c of commands) {
		const keys = shortcutOf(c, value)
		if (keys !== null) byKeys.set(keys, [...(byKeys.get(keys) ?? []), c.id])
	}
	const out = new Map<string, ReadonlyArray<string>>()
	for (const ids of byKeys.values()) if (ids.length > 1) for (const id of ids) out.set(id, ids.filter((x) => x !== id))
	return out
}

// keys set off by typing: a plain key, or Shift with one
const typed = (keys: string) => !splitKeys(keys).some((k) => k === "mod" || k === "ctrl" || k === "alt" || k === "meta") && !/(^|\+)f\d{1,2}$/.test(keys)

export const ShortcutEditorProps = /* @__PURE__ */ Schema.Struct({
	/** What it sets: "Keyboard shortcuts". */
	label: Schema.String,
	commands: Schema.Array(ShortcutCommand),
	value: ShortcutValue,
	/** Keys the app can't have, such as those the browser keeps: "mod+w", "mod+t". */
	reserved: Schema.optional(Schema.Array(Schema.String)),
	/** ⌘ ⌥ ⇧ on a Mac, Ctrl Alt Shift elsewhere: pass `isMac()`. True by default. */
	mac: Schema.optional(Schema.Boolean),
	/** Starts the ids inside it, unique on the page; "keys" by default. */
	id: Schema.optional(Schema.String),
})
export type ShortcutEditorProps = typeof ShortcutEditorProps.Type

export const ShortcutEditorEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** The changes from the defaults, after a shortcut was set, taken away or reset. */
	RequestedChange: { value: ShortcutValue },
})

const Problem = /* @__PURE__ */ Schema.Struct({ id: Schema.String, keys: Schema.String, kind: Schema.Literals(["typed", "reserved", "clash"]), other: Schema.optional(Schema.String) })

const ShortcutEditorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedQuery: { query: Schema.String },
	StartedRecording: { id: Schema.String },
	StoppedRecording: { id: Schema.String },
	HeldKeys: { held: Schema.String },
	PressedKeys: { id: Schema.String, keys: Schema.String },
	PressedRemove: { id: Schema.String },
	PressedCancel: { id: Schema.String },
	ClickedReplace: {},
	ClickedKeep: {},
	ClickedReset: { id: Schema.String },
	ClickedResetAll: {},
})

const Keys = /* @__PURE__ */ Html.ref("ShortcutEditor.keys", "button")
const silent = () => Component.noop

const styles = stylex.create({
	root: { display: "grid", gap: space.md, minInlineSize: 0 },
	head: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	tools: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, flexGrow: 1, justifyContent: "flex-end" },
	search: { inlineSize: "min(100%, 16rem)" },
	frame: { borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, overflow: "hidden" },
	table: { inlineSize: "100%", borderCollapse: "collapse", fontSize: font.sm },
	group: { paddingBlock: space.sm, paddingInline: space.md, backgroundColor: color.app, fontSize: font.xs, fontWeight: weight.semibold, color: color.muted, textAlign: "start" },
	row: { borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	name: { paddingBlock: space.sm, paddingInline: space.md, fontWeight: weight.regular, color: color.fg, textAlign: "start" },
	clashNote: { display: "block", fontSize: font.xs, color: color.warning },
	keysCell: { paddingBlock: space.xs, paddingInline: space.sm, textAlign: "end", whiteSpace: "nowrap", inlineSize: "1%" },
	actionsCell: { paddingBlock: space.xs, paddingInlineEnd: space.sm, inlineSize: "1%", whiteSpace: "nowrap" },
	keys: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "flex-end",
		gap: space.xs,
		minInlineSize: "7rem",
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.line } },
		borderRadius: corner.control,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform, border-color",
		transitionDuration: motion.fast,
	},
	recording: { borderColor: color.accent, backgroundColor: tint.accentWash, color: color.fg },
	none: { color: color.faint },
	prompt: { fontSize: font.xs, color: color.muted },
	small: {
		minBlockSize: { default: `calc(${density.control} - 6px)`, "@media (pointer: coarse)": 44 },
		minInlineSize: { default: null, "@media (pointer: coarse)": 44 },
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
	},
	quiet: { borderColor: "transparent", backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: color.muted },
	primary: { borderColor: "transparent", backgroundColor: { default: color.accent, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.accent } }, color: color.accentFg },
	alertCell: { paddingBlock: 0, paddingInline: space.md, paddingBlockEnd: space.sm },
	alert: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.sm,
		margin: 0,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: corner.control,
		backgroundColor: tint.warningWash,
		fontSize: font.xs,
		color: color.fg,
	},
	alertText: { flexGrow: 1, minInlineSize: "12rem" },
	empty: { margin: 0, paddingBlock: space.xl, paddingInline: space.md, fontSize: font.sm, color: color.muted, textAlign: "center" },
})

// the value as it should be stored: only keys that differ from the default
const tidy = (commands: ReadonlyArray<ShortcutCommand>, value: ShortcutValue): ShortcutValue => {
	const out: Record<string, string | null> = {}
	for (const c of commands) {
		if (!(c.id in value)) continue
		const v = value[c.id]!
		const d = c.default === null ? null : normalizeShortcut(c.default)
		const n = v === null ? null : normalizeShortcut(v)
		if (n !== d) out[c.id] = n
	}
	return out
}

/** Every command's keyboard shortcut, to set by pressing the keys, with clashes asked about, reserved keys refused and defaults to go back to. */
export const ShortcutEditor = /* @__PURE__ */ Html.component({
	name: "ShortcutEditor",
	props: ShortcutEditorProps,
	model: Schema.Struct({
		value: ShortcutValue,
		query: Schema.String,
		// the command whose keys are being pressed, and the modifiers held so far
		recording: Schema.NullOr(Schema.String),
		held: Schema.String,
		problem: Schema.NullOr(Problem),
	}),
	message: ShortcutEditorMessage,
	events: ShortcutEditorEvents,
	reads: { locale: localeSource },
}).make({
	init: ({ props }) => ({ value: tidy(props.commands, props.value), query: "", recording: null, held: "", problem: null }),
	update: {
		UpdatedQuery: ($, { query }) => $.evolve({ query }),
		StartedRecording: ($, { id }) => $.evolve({ recording: $.model.recording === id ? null : id, held: "", problem: null }),
		StoppedRecording: ($, { id }) => ($.model.recording === id ? $.evolve({ recording: null, held: "" }) : $.model),
		PressedCancel: ($, { id }) => $.evolve({ recording: null, held: "", problem: $.model.problem?.id === id ? null : $.model.problem }),
		HeldKeys: ($, { held }) => $.evolve({ held }),
		PressedRemove: ($, { id }) => {
			const value = tidy($.props.commands, { ...$.model.value, [id]: null })
			return $.evolve({ value, recording: null, held: "", problem: null }).emit(ShortcutEditorEvents.RequestedChange({ value }))
		},
		PressedKeys: ($, { id, keys }) => {
			const command = $.props.commands.find((c) => c.id === id)
			if (command === undefined) return $.model
			const stop = { recording: null, held: "" }
			if (shortcutOf(command, $.model.value) === keys) return $.evolve(stop)
			if (typed(keys)) return $.evolve({ ...stop, problem: { id, keys, kind: "typed" } })
			if (($.props.reserved ?? []).some((r) => normalizeShortcut(r) === keys)) return $.evolve({ ...stop, problem: { id, keys, kind: "reserved" } })
			const other = $.props.commands.find((c) => c.id !== id && shortcutOf(c, $.model.value) === keys)
			if (other !== undefined) return $.evolve({ ...stop, problem: { id, keys, kind: "clash", other: other.id } })
			const value = tidy($.props.commands, { ...$.model.value, [id]: keys })
			return $.evolve({ ...stop, value, problem: null }).emit(ShortcutEditorEvents.RequestedChange({ value }))
		},
		ClickedReplace: ($) => {
			const p = $.model.problem
			if (p === null || p.kind !== "clash" || p.other === undefined) return $.model
			const value = tidy($.props.commands, { ...$.model.value, [p.id]: p.keys, [p.other]: null })
			return $.evolve({ value, problem: null }).emit(ShortcutEditorEvents.RequestedChange({ value })).run(HtmlCommand.focus(Keys.at(p.id), silent))
		},
		ClickedKeep: ($) => {
			const p = $.model.problem
			return p === null ? $.model : $.evolve({ problem: null }).run(HtmlCommand.focus(Keys.at(p.id), silent))
		},
		ClickedReset: ($, { id }) => {
			const { [id]: _, ...rest } = $.model.value
			const value = tidy($.props.commands, rest)
			return $.evolve({ value, problem: null }).emit(ShortcutEditorEvents.RequestedChange({ value })).run(HtmlCommand.focus(Keys.at(id), silent))
		},
		ClickedResetAll: ($) => $.evolve({ value: {}, problem: null, recording: null }).emit(ShortcutEditorEvents.RequestedChange({ value: {} })),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "keys"
		const mac = props.mac ?? true
		const clashes = shortcutClashes(props.commands, model.value)
		const nameOf = (id: string) => props.commands.find((c) => c.id === id)?.label ?? id
		const q = model.query.trim().toLocaleLowerCase()
		const matches = (c: ShortcutCommand) => {
			if (q === "") return true
			const keys = shortcutOf(c, model.value)
			const qKeys = normalizeShortcut(q)
			return c.label.toLocaleLowerCase().includes(q) || (keys !== null && (keys === qKeys || formatKeys(keys, { mac }).toLocaleLowerCase().includes(q) || spokenKeys(keys, { mac }).toLocaleLowerCase().includes(q)))
		}
		const shown = props.commands.filter(matches)
		const groups: Array<[string, Array<ShortcutCommand>]> = []
		for (const c of shown) {
			const g = c.group ?? ""
			const at = groups.find(([name]) => name === g)
			if (at === undefined) groups.push([g, [c]])
			else at[1].push(c)
		}
		const changed = Object.keys(model.value).length
		const problemText = (p: typeof Problem.Type) =>
			p.kind === "typed"
				? `${formatKeys(p.keys, { mac })} would go off while typing. Hold ${mac ? "⌘, ⌃ or ⌥" : "Ctrl or Alt"} with a key.`
				: p.kind === "reserved"
				? `The browser keeps ${formatKeys(p.keys, { mac })} for itself. Try other keys.`
				: `${formatKeys(p.keys, { mac })} is already ${nameOf(p.other ?? "")}.`
		const row = (c: ShortcutCommand) => {
			const keys = shortcutOf(c, model.value)
			const recording = model.recording === c.id
			const isChanged = c.id in model.value
			const others = clashes.get(c.id)
			const problem = model.problem?.id === c.id ? model.problem : null
			return [
				h.tr.key(c.id).attrs(sx(styles.row)).children(
					h.th.attrs({ scope: "row", id: `${base}-${c.id}`, ...sx(styles.name) }).children(
						c.label,
						others === undefined ? null : h.span.attrs({ id: `${base}-${c.id}-clash`, ...sx(styles.clashNote) }).children(t(h, "shortcutEditor.sameKeysAsJoin", { join: others.map(nameOf).join(", ") })),
					),
					h.td.attrs(sx(styles.keysCell)).children(
						h.button
							.ref(Keys.at(c.id))
							.attrs({
								type: "button",
								"aria-describedby": [others === undefined ? null : `${base}-${c.id}-clash`, problem === null ? null : `${base}-${c.id}-problem`].filter((x) => x !== null).join(" ") || undefined,
								"aria-pressed": recording ? "true" : "false",
								...sx(styles.keys, recording && styles.recording),
							})
							.on("click", ShortcutEditorMessage.StartedRecording({ id: c.id }))
							.on("blur", ShortcutEditorMessage.StoppedRecording({ id: c.id }))
							.on("keydown", (k) => {
								if (!recording || k.key === "Tab") return undefined
								const plain = !k.shift && !k.ctrl && !k.alt && !k.meta
								if (plain && k.key === "Escape") return ShortcutEditorMessage.PressedCancel({ id: c.id })
								if (plain && (k.key === "Backspace" || k.key === "Delete")) return ShortcutEditorMessage.PressedRemove({ id: c.id })
								const combo = shortcutFromKey(k, mac)
								if (combo === null) {
									const held = [(mac ? k.meta : k.ctrl) ? "mod" : null, mac && k.ctrl ? "ctrl" : null, k.alt ? "alt" : null, k.shift ? "shift" : null].filter((x) => x !== null).join("+")
									return ShortcutEditorMessage.HeldKeys({ held })
								}
								return ShortcutEditorMessage.PressedKeys({ id: c.id, keys: combo })
							}, { preventDefault: true })
							.on("keyup", (k) => (recording && !k.shift && !k.ctrl && !k.alt && !k.meta ? ShortcutEditorMessage.HeldKeys({ held: "" }) : undefined))
							.children(
								h.span.attrs(sx(visuallyHidden)).children(
									`${c.label}, ${(recording ? t(h, "shortcutEditor.recordingPressTheNew") : (keys === null ? t(h, "shortcutEditor.noShortcut2") : spokenKeys(keys, { mac })))}`,
								),
								recording
									? model.held === ""
										? h.span.attrs({ "aria-hidden": "true", ...sx(styles.prompt) }).children(t(h, "shortcutEditor.pressKeys"))
										: h.span.attrs({ "aria-hidden": "true" }).children(Kbd(h, model.held, { mac, size: "sm" }))
									: keys === null
									? h.span.attrs({ "aria-hidden": "true", ...sx(styles.none) }).children("—")
									: h.span.attrs({ "aria-hidden": "true" }).children(Kbd(h, keys, { mac, size: "sm" })),
							),
					),
					h.td.attrs(sx(styles.actionsCell)).children(
						isChanged
							? h.button
								.attrs({ type: "button", title: c.default === null ? t(h, "shortcutEditor.noShortcut") : t(h, "shortcutEditor.backToFormatkeys", { formatKeys: formatKeys(c.default, { mac }) }), "aria-label": t(h, "shortcutEditor.resetLabel", { label: c.label }), ...sx(styles.small, styles.quiet) })
								.on("click", ShortcutEditorMessage.ClickedReset({ id: c.id }))
								.children(t(h, "shortcutEditor.reset"))
							: null,
					),
				),
				problem === null
					? null
					: h.tr.key(`${c.id}-problem`).children(
						h.td.attrs({ colspan: "3", ...sx(styles.alertCell) }).children(
							h.div.attrs({ role: "alert", ...sx(styles.alert) }).children(
								h.span.attrs({ id: `${base}-${c.id}-problem`, ...sx(styles.alertText) }).children(problemText(problem)),
								problem.kind === "clash"
									? [
										h.button.key("keep").attrs({ type: "button", ...sx(styles.small) }).on("click", ShortcutEditorMessage.ClickedKeep()).children(t(h, "shortcutEditor.cancel")),
										h.button.key("replace").attrs({ type: "button", ...sx(styles.small, styles.primary) }).on("click", ShortcutEditorMessage.ClickedReplace()).children(t(h, "shortcutEditor.useForLabel", { label: c.label })),
									]
									: h.button.key("ok").attrs({ type: "button", ...sx(styles.small) }).on("click", ShortcutEditorMessage.ClickedKeep()).children(t(h, "shortcutEditor.ok")),
							),
						),
					),
			]
		}
		return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h3.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(props.label),
				h.div.attrs(sx(styles.tools)).children(
					changed === 0
						? null
						: h.button.attrs({ type: "button", ...sx(styles.small, styles.quiet) }).on("click", ShortcutEditorMessage.ClickedResetAll()).children(t(h, "shortcutEditor.resetAllChanged", { changed })),
					Input(h, { size: "sm", style: styles.search })
						.attrs({ type: "search", placeholder: t(h, "shortcutEditor.searchCommandsOrKeys"), "aria-label": t(h, "shortcutEditor.searchShortcuts"), "aria-controls": `${base}-table` })
						.value(model.query)
						.on("input", ({ value }) => ShortcutEditorMessage.UpdatedQuery({ query: value })),
				),
			),
			h.div.attrs(sx(styles.frame)).children(
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.empty) }).children(shown.length === 0 ? t(h, "shortcutEditor.noCommandOrShortcut", { query: model.query.trim() }) : null),
				!(shown.length === 0) && h.table.attrs({ id: `${base}-table`, "aria-labelledby": `${base}-title`, ...sx(styles.table) }).children(
						h.thead.attrs(sx(visuallyHidden)).children(
							h.tr.children(h.th.attrs({ scope: "col" }).children(t(h, "shortcutEditor.command")), h.th.attrs({ scope: "col" }).children(t(h, "shortcutEditor.shortcut")), h.th.attrs({ scope: "col" }).children(t(h, "shortcutEditor.reset"))),
						),
						groups.map(([g, list]) =>
							h.tbody.key(`g-${g}`).children(
								g === "" ? null : h.tr.children(h.th.attrs({ scope: "colgroup", colspan: "3", ...sx(styles.group) }).children(g)),
								list.flatMap(row),
							)),
					),
			),
		)
	},
})
