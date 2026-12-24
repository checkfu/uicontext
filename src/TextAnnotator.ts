import { Mount, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { direction, inlineKey } from "./Direction.ts"
import { formatNumber } from "./domain/Format.ts"
import { sx, visuallyHidden } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { choice, color, corner, density, font, motion, space, stroke, weight, family, state } from "./tokens.stylex.ts"
import { countLabel, labels, localeOf, localeSource } from "./Locale.ts"
import { textAnnotatorLabels } from "./locale/en/textAnnotator.ts"

const { t } = labels(textAnnotatorLabels)

// TextAnnotator: labels on stretches of text: names, companies and amounts in a support email for
// training a model, clauses in a contract, symptoms in a clinical note. Select words with the
// mouse or a finger and press a label; or, with the keyboard, move word by word with the arrows,
// hold Shift to take in more, and press a label's number. A label snaps to whole words and
// replaces any it overlaps; pressing a labeled stretch picks it, to change its label or remove it.
// The list beside the text counts each label, so a reviewer sees what's been found.
//
//   TextAnnotator(h, { props: { label: "Ticket 4821", text: ticket.body, labels, value: ticket.spans },
//     onEmit: { RequestedChange: ({ value }) => Msg.Labeled({ spans: value }) } })
//
// `words` and `addSpan` do the same snapping and replacing on the server.

export const AnnotationLabel = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** Its color, from the label palette; picked in order when left out. */
	hue: Schema.optional(Schema.Literals(["blue", "purple", "green", "orange", "red", "yellow", "indigo", "gray"])),
})
export type AnnotationLabel = typeof AnnotationLabel.Type

export const AnnotationSpan = /* @__PURE__ */ Schema.Struct({
	/** character offsets into the text, end exclusive */
	start: Schema.Number,
	end: Schema.Number,
	label: Schema.String,
})
export type AnnotationSpan = typeof AnnotationSpan.Type

export interface Word {
	readonly start: number
	readonly end: number
	readonly text: string
}

/** The text's words with their offsets; spaces and line breaks between them aren't words. */
export const words = (text: string): ReadonlyArray<Word> => {
	const out: Array<Word> = []
	for (const m of text.matchAll(/\S+/g)) out.push({ start: m.index, end: m.index + m[0].length, text: m[0] })
	return out
}

/** Spans with `span` added: any it overlaps is taken out, and the result is in text order. */
export const addSpan = (spans: ReadonlyArray<AnnotationSpan>, span: AnnotationSpan): ReadonlyArray<AnnotationSpan> =>
	[...spans.filter((s) => s.end <= span.start || s.start >= span.end), span].sort((a, b) => a.start - b.start)

/** Trims punctuation people don't mean to label off a word's edges: "Okafor," labels "Okafor". */
const trimmed = (word: Word): Word => {
	const lead = /^[("'“‘[]+/.exec(word.text)?.[0].length ?? 0
	const tail = /[)"'”’\].,;:!?]+$/.exec(word.text.slice(lead))?.[0].length ?? 0
	return lead + tail >= word.text.length ? word : { start: word.start + lead, end: word.end - tail, text: word.text.slice(lead, word.text.length - tail) }
}

export const TextAnnotatorProps = /* @__PURE__ */ Schema.Struct({
	/** What the text is: "Ticket 4821". */
	label: Schema.String,
	text: Schema.String,
	/** Up to nine, numbered 1 to 9 in order for the keyboard. */
	labels: Schema.Array(AnnotationLabel),
	/** The spans; the app keeps them and hears each change. */
	value: Schema.Array(AnnotationSpan),
	/** Labels can be read but not changed: a review that's closed. */
	readOnly: Schema.optional(Schema.Boolean),
	/** Starts the ids inside it, unique on the page; "annotate" by default. */
	id: Schema.optional(Schema.String),
	/** For the counts; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type TextAnnotatorProps = typeof TextAnnotatorProps.Type

export const TextAnnotatorEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** A label was added, changed or removed: every span, in text order. */
	RequestedChange: { value: Schema.Array(AnnotationSpan) },
})

const TextAnnotatorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PressedKey: { key: Schema.String, shift: Schema.Boolean },
	SelectedWords: { from: Schema.Number, to: Schema.Number },
	ClickedLabel: { label: Schema.String },
	ClickedSpan: { start: Schema.Number },
	ClickedRemove: {},
	ClickedClear: {},
})

/** A selection made with the mouse or a finger, as the words it touches. */
const HearSelections = /* @__PURE__ */ Mount.makeStream("TextAnnotator.HearSelections", {}, (node: HTMLElement) =>
	Stream.callback<{ readonly from: number; readonly to: number }>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const wordOf = (n: Node | null) => {
					const el = n instanceof Element ? n : n?.parentElement
					const w = el?.closest<HTMLElement>("[data-w]")
					return w === null || w === undefined || !node.contains(w) ? null : Number(w.dataset.w)
				}
				const done = () => {
					const sel = node.ownerDocument.getSelection()
					// a tap on a word picks that word, a drag the words it crosses
					if (sel === null) return
					// a tap on a label is the label's own click: it picks the label, not a word
					if (sel.isCollapsed && (sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement)?.closest("[data-span]") != null) return
					const a = wordOf(sel.anchorNode)
					const b = wordOf(sel.focusNode)
					if (a === null || b === null) return
					Queue.offerUnsafe(queue, { from: Math.min(a, b), to: Math.max(a, b) })
				}
				node.addEventListener("pointerup", done)
				return () => {
					node.removeEventListener("pointerup", done)
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	).pipe(Stream.map(({ from, to }) => TextAnnotatorMessage.SelectedWords({ from, to }))))

const hueOrder = ["blue", "purple", "green", "orange", "red", "indigo", "yellow", "gray"] as const

const markIn = stylex.keyframes({ from: { backgroundColor: "transparent" } })

// each label's hue is the app's
const values = stylex.create({
	mark: (fill: string, outline: string) => ({ backgroundColor: fill, outlineColor: outline }),
	fill: (fill: string) => ({ backgroundColor: fill }),
})

const styles = stylex.create({
	root: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr) minmax(12rem, 15rem)", "@container (max-width: 639px)": "minmax(0, 1fr)" },
		gap: space.lg,
		alignItems: "start",
	},
	wrap: { containerType: "inline-size", inlineSize: "100%", minInlineSize: 0 },
	main: { display: "grid", gap: space.sm, minInlineSize: 0 },
	toolbar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xs, minBlockSize: density.control },
	toolbarLabel: { fontSize: font.xs, color: color.muted, marginInlineEnd: space.xs },
	labelButton: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: { default: "pointer", ":disabled": "default" },
		opacity: { default: 1, ":disabled": state.disabled },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
	},
	labelCurrent: { borderColor: color.fg },
	swatch: { inlineSize: 10, blockSize: 10, borderRadius: corner.pill, flexShrink: 0 },
	key: { fontSize: font.xs, color: color.muted, fontFamily: family.mono },
	link: {
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.sm,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	text: {
		margin: 0,
		padding: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		fontSize: font.base,
		// eslint-disable-next-line leading/role -- two lines' room per line, so a mark's underline and label clear the next line
		lineHeight: 2,
		color: color.fg,
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
		maxBlockSize: 420,
		overflowY: "auto",
		overscrollBehavior: "contain",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		cursor: "text",
	},
	word: { borderRadius: `calc(${corner.tag} / 2)` },
	cursor: { boxShadow: { default: "none", ":is(:focus-visible *)": `inset 0 -2px 0 ${color.fg}` } },
	picked: { backgroundColor: tint.focusRingStrong },
	mark: {
		paddingBlock: space.xxs,
		paddingInline: space.xxs,
		borderRadius: corner.tag,
		color: "inherit",
		cursor: "pointer",
		boxDecorationBreak: "clone",
		animationName: { default: markIn, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: motion.base,
	},
	markChosen: { outlineWidth: 2, outlineStyle: "solid", outlineOffset: stroke.focusGap },
	tag: { marginInlineStart: space.xs, paddingInline: space.xs, borderRadius: corner.tag, fontSize: font.xs, fontWeight: weight.semibold, verticalAlign: "1px", color: color.fg, backgroundColor: color.panel, userSelect: "none" },
	status: { margin: 0, fontSize: font.xs, color: color.muted, minBlockSize: "1.2em" },
	side: { display: "grid", gap: space.sm, minInlineSize: 0 },
	sideTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	group: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	groupHead: { display: "flex", alignItems: "center", gap: space.xs, fontSize: font.xs, fontWeight: weight.semibold, color: color.fg, marginBlockStart: space.xs },
	count: { color: color.muted, fontWeight: weight.regular, fontVariantNumeric: "tabular-nums" },
	found: {
		position: "relative",
		inlineSize: "100%",
		minBlockSize: { default: 28, "@media (pointer: coarse)": 44 },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	empty: { margin: 0, fontSize: font.sm, color: color.muted },
})

/** Labels on stretches of text, snapped to words: chosen by mouse, finger or keyboard, counted beside it. */
export const TextAnnotator = /* @__PURE__ */ Html.component({
	name: "TextAnnotator",
	props: TextAnnotatorProps,
	model: Schema.Struct({
		cursor: Schema.Number,
		anchor: Schema.NullOr(Schema.Number),
		chosen: Schema.NullOr(Schema.Number),
	}),
	message: TextAnnotatorMessage,
	events: TextAnnotatorEvents,
	reads: { locale: localeSource, direction },
}).make({
	// the spans are the app's: drawn from `value`, changed only by asking
	init: () => ({ cursor: 0, anchor: null, chosen: null }),
	update: {
		PressedKey: ($, { key, shift }) => {
			const all = words($.props.text)
			const last = all.length - 1
			const k = inlineKey(key, $.reads.direction)
			const move = (to: number) => {
				const cursor = Math.max(0, Math.min(last, to))
				// Shift keeps where the selection started; a plain move starts over
				return $.evolve({ cursor, anchor: shift ? ($.model.anchor ?? $.model.cursor) : null, chosen: null })
			}
			if (k === "ArrowRight" || k === "ArrowDown") return move($.model.cursor + 1)
			if (k === "ArrowLeft" || k === "ArrowUp") return move($.model.cursor - 1)
			if (k === "Home") return move(0)
			if (k === "End") return move(last)
			if (k === "Escape") return $.evolve({ anchor: null, chosen: null })
			if ($.props.readOnly === true) return $.model
			if (/^[1-9]$/.test(key)) {
				const label = $.props.labels[Number(key) - 1]
				const next = label === undefined ? null : labeled($.model, inOrder($.props.value), $.props.text, label.id)
				return next === null ? $.model : $.evolve({ anchor: next.anchor, cursor: next.cursor }).emit(TextAnnotatorEvents.RequestedChange({ value: next.spans }))
			}
			if (k === "Delete" || k === "Backspace") {
				const w = all[$.model.cursor]
				const now = inOrder($.props.value)
				const hit = $.model.chosen ?? now.find((s) => w !== undefined && s.start < w.end && s.end > w.start)?.start
				if (hit === undefined) return $.model
				const spans = now.filter((s) => s.start !== hit)
				return $.evolve({ chosen: null }).emit(TextAnnotatorEvents.RequestedChange({ value: spans }))
			}
			return $.model
		},
		SelectedWords: ($, { from, to }) => $.evolve({ anchor: from, cursor: to, chosen: null }),
		ClickedLabel: ($, { label }) => {
			const next = $.props.readOnly === true ? null : labeled($.model, inOrder($.props.value), $.props.text, label)
			return next === null ? $.model : $.evolve({ anchor: next.anchor, cursor: next.cursor }).emit(TextAnnotatorEvents.RequestedChange({ value: next.spans }))
		},
		ClickedSpan: ($, { start }) => {
			const all = words($.props.text)
			const at = all.findIndex((w) => w.end > start)
			return $.evolve({ chosen: $.model.chosen === start ? null : start, cursor: at === -1 ? $.model.cursor : at, anchor: null })
		},
		ClickedRemove: ($) => {
			if ($.model.chosen === null) return $.model
			const spans = inOrder($.props.value).filter((s) => s.start !== $.model.chosen)
			return $.evolve({ chosen: null }).emit(TextAnnotatorEvents.RequestedChange({ value: spans }))
		},
		ClickedClear: ($) => $.evolve({ anchor: null, chosen: null }),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "annotate"
		const readOnly = props.readOnly === true
		const all = words(props.text)
		const labels = props.labels.slice(0, 9)
		const spans = inOrder(props.value)
		const hueOf = new Map(labels.map((l, i) => [l.id, choice[l.hue ?? hueOrder[i % hueOrder.length]!]]))
		const nameOf = new Map(labels.map((l) => [l.id, l.name]))
		const lo = model.anchor === null ? null : Math.min(model.anchor, model.cursor)
		const hi = model.anchor === null ? null : Math.max(model.anchor, model.cursor)
		const chosen = model.chosen === null ? undefined : spans.find((s) => s.start === model.chosen)
		const picking = lo !== null || chosen !== undefined
		const pickedText = chosen !== undefined ? props.text.slice(chosen.start, chosen.end) : lo !== null && hi !== null ? props.text.slice(trimmed(all[lo]!).start, trimmed(all[hi]!).end) : ""

		// the text cut at every word's and span's edge; each piece knows its word and its span
		const edges = [...new Set([0, props.text.length, ...all.flatMap((w) => [w.start, w.end]), ...spans.flatMap((sp) => [sp.start, sp.end])])].sort((a, b) => a - b)
		const runs: Array<View.Content<typeof TextAnnotatorMessage.Type> | string> = []
		let open: { span: AnnotationSpan; parts: Array<View.Content<typeof TextAnnotatorMessage.Type> | string> } | null = null
		const close = () => {
			if (open === null) return
			const span = open.span
			const hue = hueOf.get(span.label) ?? choice.gray
			const name = nameOf.get(span.label) ?? span.label
			runs.push(
				h.mark
					.key(`m${span.start}`)
					.attrs({ "data-span": String(span.start), ...sx(styles.mark, model.chosen === span.start && styles.markChosen, values.mark(`color-mix(in srgb, ${hue} 22%, transparent)`, hue)) })
					.on("click", TextAnnotatorMessage.ClickedSpan({ start: span.start }))
					.children(...open.parts, h.span.attrs(sx(styles.tag)).children(h.span.attrs(sx(visuallyHidden)).children(", "), name)),
			)
			open = null
		}
		// words and spans are in order and don't overlap: walk them alongside the edges, once
		let w = 0
		let sp = 0
		for (let e = 0; e < edges.length - 1; e++) {
			const from = edges[e]!
			const to = edges[e + 1]!
			while (w < all.length && all[w]!.end < to) w++
			while (sp < spans.length && spans[sp]!.end < to) sp++
			const wi = w < all.length && all[w]!.start <= from ? w : -1
			const span = sp < spans.length && spans[sp]!.start <= from ? spans[sp] : undefined
			const piece = props.text.slice(from, to)
			const node = wi === -1
				? piece
				: h.span
					.key(`w${from}`)
					.attrs({ "data-w": String(wi), ...sx(styles.word, wi === model.cursor && styles.cursor, span === undefined && lo !== null && hi !== null && wi >= lo && wi <= hi && styles.picked) })
					.children(piece)
			if (open !== null && open.span !== span) close()
			if (span === undefined) runs.push(node)
			else {
				if (open === null) open = { span, parts: [] }
				open.parts.push(node)
			}
		}
		close()

		const grouped = labels.map((l) => ({ label: l, spans: spans.filter((s) => s.label === l.id) }))
		return h.div.attrs(sx(styles.wrap)).children(h.div.attrs(sx(styles.root)).children(
			h.div.attrs(sx(styles.main)).children(
				readOnly
					? null
					: h.div.attrs({ role: "toolbar", "aria-label": t(h, "textAnnotator.labels"), "aria-controls": `${base}-text`, ...sx(styles.toolbar) }).children(
						h.span.attrs(sx(styles.toolbarLabel)).children(chosen !== undefined ? t(h, "textAnnotator.changeTo") : t(h, "textAnnotator.labelAs")),
						...labels.map((l, i) =>
							h.button
								.key(l.id)
								.attrs({ type: "button", "aria-keyshortcuts": String(i + 1), ...sx(styles.labelButton, chosen?.label === l.id && styles.labelCurrent) })
								.disabled(!picking)
								.on("click", TextAnnotatorMessage.ClickedLabel({ label: l.id }))
								.children(
									h.span.attrs({ "aria-hidden": "true", ...sx(styles.swatch, values.fill(hueOf.get(l.id)!)) }),
									l.name,
									h.span.attrs({ "aria-hidden": "true", ...sx(styles.key) }).children(String(i + 1)),
								)),
						chosen === undefined ? null : h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", TextAnnotatorMessage.ClickedRemove()).children(t(h, "textAnnotator.removeLabel")),
						picking ? h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", TextAnnotatorMessage.ClickedClear()).children(t(h, "textAnnotator.cancel")) : null,
					),
				h.div
					.attrs({
						id: `${base}-text`,
						tabindex: "0",
						role: "group",
						"aria-roledescription": t(h, "textAnnotator.textToLabel"),
						"aria-label": props.label,
						"aria-describedby": `${base}-status`,
						...sx(styles.text),
					})
					.onMount(HearSelections({}))
					.on("keydown", ({ key, shift, ctrl, meta, alt }) => {
						if (ctrl || meta || alt || key === "Tab") return undefined
						return key.startsWith("Arrow") || key === "Home" || key === "End" || key === "Escape" || key === "Delete" || key === "Backspace" || /^[1-9]$/.test(key)
							? TextAnnotatorMessage.PressedKey({ key, shift })
							: undefined
					}, { preventDefault: true })
					.children(...runs),
				h.p.attrs({ id: `${base}-status`, role: "status", ...sx(styles.status) }).children(
					chosen !== undefined ? t(h, "textAnnotator.pickedtextIsValueValue", { pickedText, value: (nameOf.get(chosen.label) ?? chosen.label), value2: (readOnly ? "" : t(h, "textAnnotator.pickAnotherLabelOr")) }) : (pickedText !== "" ? t(h, "textAnnotator.selectedPickedtextValue", { pickedText, value: (readOnly ? "" : t(h, "textAnnotator.pressToLengthTo", { length: labels.length })) }) : (readOnly ? t(h, "textAnnotator.arrowsMoveWordBy") : t(h, "textAnnotator.selectWordsThenPick"))),
				),
			),
			h.section.attrs({ "aria-labelledby": `${base}-found`, ...sx(styles.side) }).children(
				h.h3.attrs({ id: `${base}-found`, ...sx(styles.sideTitle) }).children(countLabel(h, spans.length, "label", localeOf(h, props.locale))),
				spans.length === 0
					? h.p.attrs(sx(styles.empty)).children(t(h, "textAnnotator.nothingLabeledYet"))
					: h.div.children(
						grouped.filter((g) => g.spans.length > 0).map((g) =>
							h.div.key(g.label.id).children(
								h.div.attrs(sx(styles.groupHead)).children(
									h.span.attrs({ "aria-hidden": "true", ...sx(styles.swatch, values.fill(hueOf.get(g.label.id)!)) }),
									g.label.name,
									h.span.attrs(sx(styles.count)).children(formatNumber(g.spans.length, localeOf(h, props.locale))),
								),
								h.ul.attrs({ "aria-label": g.label.name, ...sx(styles.group) }).children(
									g.spans.map((s) =>
										h.li.key(String(s.start)).children(
											h.button
												.attrs({ type: "button", "aria-pressed": model.chosen === s.start ? "true" : "false", ...sx(styles.found) })
												.on("click", TextAnnotatorMessage.ClickedSpan({ start: s.start }))
												.children(props.text.slice(s.start, s.end)),
										)),
								),
							)),
					),
			),
		))
	},
})

const inOrder = (spans: ReadonlyArray<AnnotationSpan>) => [...spans].sort((a, b) => a.start - b.start)

/** Labels the chosen span, or the selection, or the word under the cursor: the new spans and selection. */
const labeled = (
	model: { readonly cursor: number; readonly anchor: number | null; readonly chosen: number | null },
	spans: ReadonlyArray<AnnotationSpan>,
	text: string,
	label: string,
): { readonly spans: ReadonlyArray<AnnotationSpan>; readonly anchor: number | null; readonly cursor: number } | null => {
	if (model.chosen !== null) return { spans: spans.map((sp) => (sp.start === model.chosen ? { ...sp, label } : sp)), anchor: null, cursor: model.cursor }
	const all = words(text)
	const lo = Math.min(model.anchor ?? model.cursor, model.cursor)
	const hi = Math.max(model.anchor ?? model.cursor, model.cursor)
	const first = all[lo]
	const last = all[hi]
	if (first === undefined || last === undefined) return null
	return { spans: addSpan(spans, { start: trimmed(first).start, end: trimmed(last).end, label }), anchor: null, cursor: hi }
}
