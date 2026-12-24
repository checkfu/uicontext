import { Component, Mount, type Renderer } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import { breakLine, indent, outdent, type TextEdit } from "./CodeInput.core.ts"
import { type CodeTokenKind, lineTokens, sourceLines, type SourceLine } from "./domain/Syntax.ts"
import { formatNumber } from "./domain/Format.ts"
import type { FieldControlAttrs } from "./FormControls.ts"
import { labels, localeOf } from "./Locale.ts"
import { codeInputLabels } from "./locale/en/codeInput.ts"
import { ShowText } from "./ShowText.ts"
import { type Style, sx } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { choice, color, corner, density, font, motion, space, stroke, typography, weight } from "./tokens.stylex.ts"

const { t } = labels(codeInputLabels)

// CodeInput: a form field for short code: a JSON config, a webhook's payload, a query, a script. It
// colors what CodeBlock does, numbers the lines, and marks the ones the app finds wrong. The caller
// keeps the text.
//
//   FormField(h, { id: "config", label: "Config" }, (field) =>
//     CodeInput(h, { field, language: "json", value: model.config, problems: model.problems,
//       onInput: (value) => Msg.EditedConfig({ value }) }))
//
// It's a real textarea, so typing, undo, input methods, selection and screen readers are the
// browser's. The textarea's own text is transparent; the colored copy over it shows it. One box
// scrolls both, and both take their font, wrapping and tabs from it, so they can't come apart.
//
// Tab and Shift+Tab indent. Escape, then Tab, leaves the field: the line under the code says so.

const styles = stylex.create({
	root: {
		position: "relative",
		boxSizing: "border-box",
		inlineSize: "100%",
		minInlineSize: 0,
		overflow: "hidden",
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":has(:focus-visible)": color.focusRing },
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		transitionProperty: "border-color, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":has(:focus-visible)": `${stroke.focus} solid ${color.focusRing}` },
		// over the frame's hairline: one ring
		outlineOffset: `calc(-1 * ${stroke.control})`,
	},
	invalid: { borderColor: color.danger, outlineColor: color.danger },
	// recessed, so it doesn't read as a field to type in
	still: { borderColor: { default: color.lineStrong, ":has(:focus-visible)": color.focusRing }, backgroundColor: color.raised },
	// what decides where a letter goes is set here once, and both layers inherit it
	scroller: {
		display: "grid",
		gridTemplateColumns: "minmax(max-content, 1fr)",
		overflow: "auto",
		overscrollBehaviorX: "contain",
		fontFamily: typography.codeFamily,
		// 16px, or a phone zooms in on focus
		fontSize: { default: typography.codeSize, "@media (pointer: coarse)": "1rem" },
		lineHeight: { default: typography.codeLineHeight, "@media (pointer: coarse)": 1.5 },
		fontVariantLigatures: "none",
		letterSpacing: "normal",
		tabSize: 2,
		whiteSpace: "pre",
	},
	wrapped: { gridTemplateColumns: "minmax(0, 1fr)", whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	area: {
		boxSizing: "border-box",
		gridRowStart: "1",
		gridColumnStart: "1",
		// as big as the copy, which never leaves it anything to scroll
		contain: "size",
		inlineSize: "100%",
		blockSize: "100%",
		margin: 0,
		paddingBlock: space.md,
		paddingInlineEnd: space.lg,
		borderWidth: 0,
		borderRadius: 0,
		overflow: "hidden",
		resize: "none",
		backgroundColor: "transparent",
		color: "transparent",
		caretColor: color.fg,
		fontFamily: "inherit",
		fontSize: "inherit",
		fontWeight: "inherit",
		lineHeight: "inherit",
		letterSpacing: "inherit",
		fontVariantLigatures: "inherit",
		tabSize: "inherit",
		whiteSpace: "inherit",
		overflowWrap: "inherit",
		textAlign: "start",
		outline: "none",
		cursor: { default: null, ":disabled": "not-allowed" },
		"::placeholder": { color: color.faint },
		"::selection": { backgroundColor: tint.focusRingEdge },
	},
	copy: { gridRowStart: "1", gridColumnStart: "1", minInlineSize: 0, paddingBlock: space.md, pointerEvents: "none", userSelect: "none" },
	dimmed: { color: color.muted },
	line: { display: "grid" },
	error: { backgroundColor: tint.dangerWash, boxShadow: `inset 2px 0 0 ${color.danger}` },
	warning: { backgroundColor: tint.warningWash, boxShadow: `inset 2px 0 0 ${color.warning}` },
	number: { paddingInlineEnd: space.md, textAlign: "end", color: color.faint, fontVariantNumeric: "tabular-nums" },
	errorNumber: { color: color.danger, fontWeight: weight.semibold },
	warningNumber: { color: color.warning, fontWeight: weight.semibold },
	text: { minBlockSize: "1lh", paddingInlineEnd: space.lg },
	foot: {
		display: "flex",
		flexWrap: "wrap",
		justifyContent: "space-between",
		columnGap: space.lg,
		rowGap: space.xs,
		paddingBlock: space.xs,
		paddingInline: space.md,
		borderBlockStartWidth: stroke.hairline,
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
		fontSize: font.xs,
		color: color.muted,
	},
	problems: { flexGrow: 1, display: "grid", rowGap: space.xxs, minInlineSize: 0, minBlockSize: "1lh", margin: 0, padding: 0, listStyle: "none", overflowWrap: "anywhere" },
	errorText: { color: color.danger },
	warningText: { color: color.warning },
	// after Escape its line says what Tab does now instead
	keys: { display: { default: null, [stylex.when.ancestor("[data-leaving]")]: "none" } },
	// a finger has no Tab key; a keyboard joined to the tablet still hears it
	keyboardOnly: {
		position: { default: null, "@media (pointer: coarse)": "absolute" },
		clipPath: { default: null, "@media (pointer: coarse)": "inset(50%)" },
	},
	// no italics, as CodeBlock has: a slanted font may be a different width
	comment: { color: color.faint },
	string: { color: choice.green },
	number_: { color: choice.orange },
	keyword: { color: choice.purple },
	type: { color: choice.blue },
	function: { color: choice.indigo },
	property: { color: choice.blue },
})

const sized = stylex.create({
	// one line is still as tall as an Input, which a finger can hit
	rows: (min: number, max: number) => ({ minBlockSize: `max(${density.field}, ${min} * 1lh + 2 * ${space.md})`, maxBlockSize: `max(${density.field}, ${max} * 1lh + 2 * ${space.md})` }),
	area: (gutter: string) => ({ paddingInlineStart: gutter }),
	line: (gutter: string) => ({ gridTemplateColumns: `${gutter} minmax(0, 1fr)` }),
})

const tokenStyle: Readonly<Record<Exclude<CodeTokenKind, "plain">, Style>> = {
	comment: styles.comment,
	string: styles.string,
	number: styles.number_,
	keyword: styles.keyword,
	type: styles.type,
	function: styles.function,
	property: styles.property,
}

/** Replaces text as typing would, so the browser's Undo takes it back and the field hears one `input`. */
const type = (area: HTMLTextAreaElement, { from, to, text, start, end }: TextEdit) => {
	area.setSelectionRange(from, to)
	// deprecated, with nothing in its place: no other call keeps the undo history
	const typed = text === "" ? document.execCommand("delete") : document.execCommand("insertText", false, text)
	if (!typed) {
		area.setRangeText(text, from, to)
		area.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }))
	}
	area.setSelectionRange(start, end)
}

/** Tab, Shift+Tab and Enter in the field, and Escape, after which Tab leaves it. */
const EditKeys = /* @__PURE__ */ Mount.make("CodeInput.EditKeys", { args: { unit: Schema.String, leaving: Schema.String } }, (root: HTMLElement, args, changes) =>
	Effect.gen(function* () {
		let now = args
		const leave = (leaving: boolean) => {
			if (leaving === ("leaving" in root.dataset)) return
			root.toggleAttribute("data-leaving", leaving)
			const status = root.querySelector("[role=status]")
			if (status !== null) status.textContent = leaving ? now.leaving : ""
		}
		const press = (event: KeyboardEvent) => {
			const area = event.target
			// a key that picks a word in an input method belongs to it
			if (!(area instanceof HTMLTextAreaElement) || area.readOnly || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.key === "Shift") return
			const leaving = "leaving" in root.dataset
			if (event.key === "Escape") {
				// the first one is the field's; the next closes what the field is in
				if (leaving) return
				event.preventDefault()
				event.stopPropagation()
				return leave(true)
			}
			if (event.key === "Tab" && leaving) return
			leave(false)
			const { value, selectionStart, selectionEnd, parentElement } = area
			const edit = event.key === "Tab" ? (event.shiftKey ? outdent : indent)(value, selectionStart, selectionEnd, now.unit) : event.key === "Enter" && !event.shiftKey ? breakLine(value, selectionStart, selectionEnd) : null
			if (edit === null && event.key !== "Tab") return
			event.preventDefault()
			if (edit === null) return
			const top = parentElement?.scrollTop ?? 0
			type(area, edit)
			// lines indented together stay where they are, rather than showing the end of the last
			if (selectionStart !== selectionEnd && event.key === "Tab") parentElement?.scrollTo({ top })
		}
		const stay = () => leave(false)
		yield* Effect.acquireRelease(
			Effect.sync(() => {
				root.addEventListener("keydown", press)
				root.addEventListener("pointerdown", stay)
				root.addEventListener("focusout", stay)
			}),
			() => Effect.sync(() => {
				root.removeEventListener("keydown", press)
				root.removeEventListener("pointerdown", stay)
				root.removeEventListener("focusout", stay)
			}),
		)
		yield* Stream.runForEach(changes, (next) => Effect.sync(() => { now = next }))
		return Component.noop
	}))

/** One line of the colored copy: drawn again only when something here changes, so typing in a long text stays quick. */
const Line = <M>(h: Html.H<M>, text: string, before: SourceLine["before"], after: SourceLine["after"], language: string, number: number, gutter: string, tone: CodeProblem["tone"] | null) =>
	h.div.attrs(sx(styles.line, sized.line(gutter), tone === "error" && styles.error, tone === "warning" && styles.warning)).children(
		h.span.attrs(sx(styles.number, tone === "error" && styles.errorNumber, tone === "warning" && styles.warningNumber)).children(String(number)),
		h.span.attrs(sx(styles.text)).children(
			lineTokens({ text, before, after }, language).map((token) => (token.kind === "plain" ? token.text : h.span.attrs(sx(tokenStyle[token.kind])).children(token.text))),
		),
	)

export interface CodeProblem {
	/** The line it's on, from 1. */
	readonly line: number
	/** What's wrong: "Expected a comma". */
	readonly message: string
	/** An error also marks the field invalid. */
	readonly tone: "error" | "warning"
}

export interface CodeInputOptions<M> {
	/** Names the field among others in the same view; needed for more than one without a `field`. */
	readonly key?: string | undefined
	/** A FormField's attributes: its label names the field, and its error marks it invalid. */
	readonly field?: FieldControlAttrs | undefined
	/** The field's name where there's no FormField around it. */
	readonly label?: string | undefined
	/** The text. The caller keeps it. */
	readonly value: string
	/** The text after each edit, to store as `value`. */
	readonly onInput: (value: string) => M
	/** `ts`, `js`, `json`, `sql`, `sh`, or `text` for no colors; `text` by default. */
	readonly language?: string | undefined
	/**
	 * What's wrong, by line. The lines are marked, and the first three problems show under the code and are
	 * read out with the field. Pass a list from the start, empty when all is well, to hold room for them.
	 */
	readonly problems?: ReadonlyArray<CodeProblem> | undefined
	/** What Tab types: two spaces by default, or `"\t"`. */
	readonly indent?: string | undefined
	/** Wraps long lines instead of scrolling sideways. */
	readonly wrap?: boolean | undefined
	/** How many lines tall it is when it's empty; 4 by default. */
	readonly minRows?: number | undefined
	/** How many lines tall it grows before it scrolls; 20 by default. */
	readonly maxRows?: number | undefined
	readonly placeholder?: string | undefined
	/** Marks the text as wrong without a problem on a line. */
	readonly invalid?: boolean | undefined
	readonly readOnly?: boolean | undefined
	readonly disabled?: boolean | undefined
	/** The form field's name. */
	readonly name?: string | undefined
	/** A ref to the textarea, to move focus here when a submit finds it wrong. */
	readonly ref?: Renderer.Ref<HTMLTextAreaElement> | undefined
	/** StyleX styles applied after the frame's own. */
	readonly style?: Style | undefined
}

/** How many problems are written out under the code. */
const SHOWN = 3

/** A textarea for code: colored, numbered, with its problems marked by line. */
export const CodeInput = <M>(h: Html.H<M>, options: CodeInputOptions<M>) => {
	const { field, language = "text", problems, minRows = 4, maxRows = 20, wrap = false, disabled = false, readOnly = false } = options
	const id = field?.id ?? h.id("code", options.key ?? "")
	const editable = !disabled && !readOnly
	// a textarea holds line feeds alone, and would never match a value with others
	const value = options.value.replace(/\r\n?/gu, "\n")
	const found = problems ?? []
	const tones = new Map<number, CodeProblem["tone"]>()
	for (const { line, tone } of found) if (tones.get(line) !== "error") tones.set(line, tone)
	const invalid = options.invalid === true || field?.["aria-invalid"] === "true" || found.some(({ tone }) => tone === "error")
	const lines = sourceLines(value, language)
	const gutter = `calc(${Math.max(2, String(lines.length).length)}ch + 2 * ${space.md})`
	const describedBy = [field?.["aria-describedby"], found.length > 0 && `${id}-problems`, editable && `${id}-keys`].filter(Boolean).join(" ")
	const area = h.textarea
		.attrs({
			...field,
			id,
			"aria-label": options.label,
			"aria-invalid": invalid ? "true" : undefined,
			"aria-describedby": describedBy || undefined,
			name: options.name,
			placeholder: options.placeholder,
			readonly: readOnly ? "" : undefined,
			rows: "1",
			spellcheck: "false",
			autocomplete: "off",
			autocapitalize: "off",
			autocorrect: "off",
			...sx(styles.area, sized.area(gutter)),
		})
		.disabled(disabled)
		.value(value)
		.onMount(ShowText({ value }))
		.on("input", (event) => options.onInput(event.value))
	return h.div
		.attrs({ dir: "ltr", translate: "no", ...sx(styles.root, !editable && styles.still, invalid && styles.invalid, stylex.defaultMarker(), options.style) })
		.onMount(EditKeys({ unit: options.indent ?? "  ", leaving: t(h, "codeInput.leaving") }))
		.children(
			h.div.attrs(sx(styles.scroller, wrap && styles.wrapped, sized.rows(minRows, Math.max(minRows, maxRows)))).children(
				options.ref === undefined ? area : area.ref(options.ref),
				h.div.attrs({ "aria-hidden": "true", ...sx(styles.copy, disabled && styles.dimmed) }).children(
					lines.map(({ text, before, after }, i) => h.lazy(Line, text, before, after, language, i + 1, gutter, tones.get(i + 1) ?? null)),
				),
			),
			(editable || problems !== undefined) &&
				h.div.attrs(sx(styles.foot, problems === undefined && styles.keyboardOnly)).children(
					h.ul.attrs({ id: `${id}-problems`, role: "list", ...sx(styles.problems) }).children(
						found.slice(0, SHOWN).map(({ line, message, tone }) =>
							h.li.attrs({ dir: "auto", ...sx(tone === "error" ? styles.errorText : styles.warningText) }).children(t(h, tone === "error" ? "codeInput.error" : "codeInput.warning", { line, message }))),
						found.length > SHOWN && h.li.attrs({ dir: "auto" }).children(t(h, "codeInput.more", { count: formatNumber(found.length - SHOWN, localeOf(h, undefined)) })),
					),
					editable && h.div.attrs({ dir: "auto", ...sx(styles.keyboardOnly) }).children(
						h.span.attrs({ id: `${id}-keys`, ...sx(styles.keys) }).children(t(h, "codeInput.keys")),
						h.span.attrs({ role: "status" }),
					),
				),
		)
}
