import { Component, Mount, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"
import { countLabel, labels, localeOf, localeSource } from "./Locale.ts"
import { imageAnnotatorLabels } from "./locale/en/imageAnnotator.ts"

const { t } = labels(imageAnnotatorLabels)

// ImageAnnotator: notes pinned to places on a picture: feedback on a design, a bug on a screenshot,
// a fix marked on a floor plan. Click the picture where the note goes, write it, and a numbered
// pin stays there; the notes are listed beside the picture in the same numbers. Choosing a pin
// picks its note and the other way round, and Resolve puts a note away (Show resolved brings them
// back). Without a mouse, "Add a note" drops a pin in the middle to move with the arrow keys.
//
//   ImageAnnotator(h, { props: { label: "Checkout screen", src, alt, notes: model.notes },
//     onEmit: { RequestedAdd: ({ x, y, text }) => Msg.Added({ x, y, text }),
//       RequestedResolve: ({ id, resolved }) => Msg.Resolved({ id, resolved }) } })
//
// Places are fractions of the picture's width and height (0 to 1), so they hold at any size.

export const ImageNote = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** across, 0 at the picture's left edge to 1 at its right */
	x: Schema.Number,
	/** down, 0 at the top to 1 at the bottom */
	y: Schema.Number,
	text: Schema.String,
	author: Schema.optional(Schema.String),
	/** when, already written for reading: "2h ago" */
	when: Schema.optional(Schema.String),
	resolved: Schema.optional(Schema.Boolean),
})
export type ImageNote = typeof ImageNote.Type

export const ImageAnnotatorProps = /* @__PURE__ */ Schema.Struct({
	/** What the picture is: "Checkout screen, v3". */
	label: Schema.String,
	src: Schema.String,
	alt: Schema.String,
	notes: Schema.Array(ImageNote),
	/** Notes can't be added or resolved: a review that's closed. */
	readOnly: Schema.optional(Schema.Boolean),
	/** For the counts; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type ImageAnnotatorProps = typeof ImageAnnotatorProps.Type

export const ImageAnnotatorEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** A note was written: where it goes and what it says. */
	RequestedAdd: { x: Schema.Number, y: Schema.Number, text: Schema.String },
	/** Resolve or Reopen was pressed on a note. */
	RequestedResolve: { id: Schema.String, resolved: Schema.Boolean },
})

const Draft = /* @__PURE__ */ Schema.Struct({ x: Schema.Number, y: Schema.Number, text: Schema.String, placing: Schema.Boolean })

const ImageAnnotatorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedPicture: { x: Schema.Number, y: Schema.Number },
	ClickedAddNote: {},
	MovedDraft: { key: Schema.String },
	PlacedDraft: {},
	UpdatedDraft: { text: Schema.String },
	ClickedSave: {},
	ClickedCancel: {},
	PickedNote: { id: Schema.String },
	ClickedResolve: { id: Schema.String, resolved: Schema.Boolean },
	ToggledResolved: {},
})

/** A click on the picture, as fractions of its size. */
const HearPictureClicks = /* @__PURE__ */ Mount.makeStream("ImageAnnotator.HearPictureClicks", {}, (node: HTMLElement) =>
	Stream.callback<{ readonly x: number; readonly y: number }>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const click = (event: MouseEvent) => {
					// a pin or the note form is its own target
					if (event.target instanceof Element && event.target.closest("button, form") !== null) return
					const box = node.getBoundingClientRect()
					if (box.width === 0 || box.height === 0) return
					Queue.offerUnsafe(queue, { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height })
				}
				node.addEventListener("click", click)
				return () => node.removeEventListener("click", click)
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	).pipe(Stream.map(({ x, y }) => ImageAnnotatorMessage.ClickedPicture({ x, y }))))

const clamp = (n: number) => Math.min(0.98, Math.max(0.02, n))
const pct = (n: number) => `${(n * 100).toFixed(2)}%`

const DraftText = /* @__PURE__ */ Html.ref("ImageAnnotator.draftText", "textarea")
const DraftPin = /* @__PURE__ */ Html.ref("ImageAnnotator.draftPin", "button")
const silent = () => Component.noop

const pinIn = stylex.keyframes({ from: { transform: `translate(-50%, -100%) rotate(-45deg) scale(${motion.pop})`, opacity: 0 } })
const formIn = stylex.keyframes({ from: { opacity: 0, transform: `translateY(${motion.shift}) scale(${motion.pop})` } })

// a note's place on the picture, which doesn't turn around in right-to-left text
/* eslint-disable no-restricted-syntax -- a point on a picture is physical */
const values = stylex.create({
	at: (left: string, top: string) => ({ left, top }),
	left: (left: string) => ({ left }),
	right: (right: string) => ({ right }),
	top: (top: string) => ({ top }),
	bottom: (bottom: string) => ({ bottom }),
})
/* eslint-enable no-restricted-syntax -- the physical positions end here */

const styles = stylex.create({
	root: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr) minmax(14rem, 18rem)", "@container (max-width: 680px)": "minmax(0, 1fr)" },
		gap: space.lg,
		alignItems: "start",
		minInlineSize: 0,
	},
	wrap: { containerType: "inline-size", inlineSize: "100%", minInlineSize: 0 },
	stage: { display: "grid", gap: space.sm, minInlineSize: 0 },
	toolbar: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.sm, fontSize: font.sm, color: color.muted },
	picture: {
		position: "relative",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		overflow: "hidden",
		backgroundColor: color.app,
		cursor: { default: "crosshair", ":is([data-readonly])": "default" },
		userSelect: "none",
	},
	img: { display: "block", inlineSize: "100%", blockSize: "auto", pointerEvents: "none" },
	// physical left and top: a place on a picture doesn't flip with the reading direction
	pin: {
		position: "absolute",
		display: "grid",
		placeItems: "center",
		inlineSize: 28,
		blockSize: 28,
		padding: 0,
		borderWidth: 2,
		borderStyle: "solid",
		borderColor: color.panel,
		borderRadius: `${corner.pill} ${corner.pill} ${corner.pill} 0`,
		backgroundColor: color.accent,
		color: color.accentFg,
		boxShadow: elevation.raised,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.bold,
		fontVariantNumeric: "tabular-nums",
		cursor: "pointer",
		transform: "translate(-50%, -100%) rotate(-45deg)",
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		animationName: { default: pinIn, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: motion.base,
		animationTimingFunction: motion.easeOut,
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	pinLabel: { transform: "rotate(45deg)" },
	pinChosen: { backgroundColor: color.fg, color: color.panel, transform: "translate(-50%, -100%) rotate(-45deg) scale(1.15)", zIndex: 2 },
	pinResolved: { backgroundColor: color.muted, opacity: 0.75 },
	pinDraft: { backgroundColor: color.warning, color: color.fg, zIndex: 3 },
	form: {
		position: "absolute",
		zIndex: 4,
		display: "grid",
		gap: space.sm,
		inlineSize: "min(18rem, 80%)",
		padding: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
		cursor: "default",
		animationName: { default: formIn, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: motion.base,
		animationTimingFunction: motion.easeOut,
	},
	textarea: {
		boxSizing: "border-box",
		inlineSize: "100%",
		minBlockSize: 64,
		resize: "vertical",
		padding: space.sm,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus-visible": color.fg },
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": "2px solid transparent" },
	},
	formActions: { display: "flex", justifyContent: "flex-end", gap: space.sm },
	button: {
		position: "relative",
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
	},
	primary: { borderColor: "transparent", backgroundColor: { default: color.accent, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.accent } }, color: color.accentFg },
	hint: { margin: 0, fontSize: font.xs, color: color.muted },
	side: { display: "grid", gap: space.sm, minInlineSize: 0 },
	sideHead: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.sm },
	sideTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	link: {
		position: "relative",
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.accent,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		cursor: "pointer",
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	list: { display: "grid", gap: space.xs, margin: 0, padding: 0, listStyle: "none", maxBlockSize: 480, overflowY: "auto", overscrollBehavior: "contain" },
	note: {
		display: "grid",
		gridTemplateColumns: "auto minmax(0, 1fr)",
		gap: space.sm,
		padding: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: "transparent", ":is([data-chosen])": color.lineStrong },
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":is([data-chosen])": color.raised },
	},
	noteResolved: { opacity: 0.65 },
	number: {
		position: "relative",
		display: "grid",
		placeItems: "center",
		inlineSize: 22,
		blockSize: 22,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: color.accent,
		color: color.accentFg,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.bold,
		fontVariantNumeric: "tabular-nums",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	numberResolved: { backgroundColor: color.muted },
	noteBody: { display: "grid", gap: space.xxs, minInlineSize: 0 },
	noteMeta: { display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: space.xs, fontSize: font.xs, color: color.muted },
	noteAuthor: { color: color.fg, fontWeight: weight.semibold },
	noteText: { margin: 0, fontSize: font.sm, color: color.fg, overflowWrap: "anywhere", whiteSpace: "pre-wrap" },
	noteActions: { display: "flex", gap: space.md, marginBlockStart: space.xxs },
	empty: { margin: 0, padding: space.md, fontSize: font.sm, color: color.muted, borderWidth: stroke.hairline, borderStyle: "dashed", borderColor: color.line, borderRadius: corner.control },
})

/** A picture with numbered notes pinned to it, listed beside it. */
export const ImageAnnotator = /* @__PURE__ */ Html.component({
	name: "ImageAnnotator",
	props: ImageAnnotatorProps,
	model: Schema.Struct({ draft: Schema.NullOr(Draft), chosen: Schema.NullOr(Schema.String), showResolved: Schema.Boolean }),
	message: ImageAnnotatorMessage,
	events: ImageAnnotatorEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ draft: null, chosen: null, showResolved: false }),
	update: {
		ClickedPicture: ($, { x, y }) =>
			$.props.readOnly === true
				? $.model
				: $.evolve({ draft: { x: clamp(x), y: clamp(y), text: $.model.draft?.text ?? "", placing: false }, chosen: null }).run(HtmlCommand.focus(DraftText, silent)),
		ClickedAddNote: ($) => $.evolve({ draft: { x: 0.5, y: 0.5, text: "", placing: true }, chosen: null }).run(HtmlCommand.focus(DraftPin, silent)),
		MovedDraft: ($, { key }) => {
			const draft = $.model.draft
			if (draft === null) return $.model
			// physical arrows: the pin moves over the picture, whose left and right don't flip
			const step = 0.02
			const dx = key === "ArrowLeft" ? -step : key === "ArrowRight" ? step : 0
			const dy = key === "ArrowUp" ? -step : key === "ArrowDown" ? step : 0
			return $.evolve({ draft: { ...draft, x: clamp(draft.x + dx), y: clamp(draft.y + dy) } })
		},
		PlacedDraft: ($) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, placing: false } }).run(HtmlCommand.focus(DraftText, silent))),
		UpdatedDraft: ($, { text }) => ($.model.draft === null ? $.model : $.evolve({ draft: { ...$.model.draft, text } })),
		ClickedSave: ($) => {
			const draft = $.model.draft
			if (draft === null || draft.text.trim() === "") return $.model
			return $.evolve({ draft: null }).emit(ImageAnnotatorEvents.RequestedAdd({ x: draft.x, y: draft.y, text: draft.text.trim() }))
		},
		ClickedCancel: ($) => $.evolve({ draft: null }),
		PickedNote: ($, { id }) => $.evolve({ chosen: $.model.chosen === id ? null : id }),
		ClickedResolve: ($, { id, resolved }) => $.emit(ImageAnnotatorEvents.RequestedResolve({ id, resolved })),
		ToggledResolved: ($) => $.evolve({ showResolved: (on) => !on }),
	},
	view: (h, model) => {
		const props = h.props
		const readOnly = props.readOnly === true
		const numbered = props.notes.map((note, i) => ({ note, n: i + 1 }))
		const resolvedCount = props.notes.filter((n) => n.resolved === true).length
		const shown = numbered.filter(({ note }) => model.showResolved || note.resolved !== true)
		const open = props.notes.length - resolvedCount
		const draft = model.draft
		const draftNumber = props.notes.length + 1
		return h.div.attrs(sx(styles.wrap)).children(h.div.attrs(sx(styles.root)).children(
			h.div.attrs(sx(styles.stage)).children(
				h.div.attrs(sx(styles.toolbar)).children(
					h.span.children(readOnly ? t(h, "imageAnnotator.readOnly") : t(h, "imageAnnotator.clickThePictureTo")),
					readOnly ? null : h.button.attrs({ type: "button", ...sx(styles.button) }).on("click", ImageAnnotatorMessage.ClickedAddNote()).children(t(h, "imageAnnotator.addANote")),
				),
				h.div
					.attrs({ role: "group", "aria-label": props.label, ...(readOnly ? { "data-readonly": "" } : {}), ...sx(styles.picture) })
					.onMount(HearPictureClicks({}))
					.children(
						h.img.attrs({ src: props.src, alt: props.alt, draggable: "false", ...sx(styles.img) }),
						...shown.map(({ note, n }) =>
							h.button
								.key(note.id)
								.attrs({
									type: "button",
									"aria-label": t(h, "imageAnnotator.noteNValueText", { n, value: (note.author === undefined ? "" : t(h, "imageAnnotator.fromAuthor", { author: note.author })), text: note.text, value2: (note.resolved === true ? t(h, "imageAnnotator.resolved") : "") }),
									"aria-pressed": model.chosen === note.id ? "true" : "false",
									...sx(styles.pin, note.resolved && styles.pinResolved, model.chosen === note.id && styles.pinChosen, values.at(pct(note.x), pct(note.y))),
								})
								.on("click", ImageAnnotatorMessage.PickedNote({ id: note.id }))
								.children(h.span.attrs(sx(styles.pinLabel)).children(String(n)))),
						draft === null
							? null
							: h.button
								.key("draft")
								.ref(DraftPin)
								.attrs({ type: "button", "aria-label": draft.placing ? t(h, "imageAnnotator.newNoteDraftnumberMove", { draftNumber }) : t(h, "imageAnnotator.newNoteDraftnumber", { draftNumber }), ...sx(styles.pin, styles.pinDraft, values.at(pct(draft.x), pct(draft.y))) })
								.on("keydown", ({ key }) => (key.startsWith("Arrow") ? ImageAnnotatorMessage.MovedDraft({ key }) : key === "Enter" ? ImageAnnotatorMessage.PlacedDraft() : key === "Escape" ? ImageAnnotatorMessage.ClickedCancel() : undefined), { preventDefault: true })
								.on("click", ImageAnnotatorMessage.PlacedDraft())
								.children(h.span.attrs(sx(styles.pinLabel)).children(String(draftNumber))),
						draft === null || draft.placing
							? null
							: h.form
								.key("form")
								.attrs({
									"aria-label": t(h, "imageAnnotator.noteDraftnumber", { draftNumber }),
									// the form opens beside the pin, on whichever side has room
									...sx(
										styles.form,
										draft.x > 0.55 ? values.right(pct(1 - draft.x + 0.02)) : values.left(pct(draft.x + 0.02)),
										draft.y > 0.6 ? values.bottom(pct(1 - draft.y + 0.04)) : values.top(pct(draft.y)),
									),
								})
								.on("submit", ImageAnnotatorMessage.ClickedSave())
								.children(
									h.textarea
										.ref(DraftText)
										.attrs({ "aria-label": t(h, "imageAnnotator.noteDraftnumber", { draftNumber }), placeholder: t(h, "imageAnnotator.whatShouldChangeHere"), rows: "3", ...sx(styles.textarea) })
										.value(draft.text)
										.on("input", ({ value }) => ImageAnnotatorMessage.UpdatedDraft({ text: value }))
										.on("keydown", ({ key, meta, ctrl }) => (key === "Escape" ? ImageAnnotatorMessage.ClickedCancel() : key === "Enter" && (meta || ctrl) ? ImageAnnotatorMessage.ClickedSave() : undefined)),
									h.div.attrs(sx(styles.formActions)).children(
										h.button.attrs({ type: "button", ...sx(styles.button) }).on("click", ImageAnnotatorMessage.ClickedCancel()).children(t(h, "imageAnnotator.cancel")),
										h.button.attrs({ type: "submit", ...sx(styles.button, styles.primary) }).children(t(h, "imageAnnotator.addNote")),
									),
								),
					),
			),
			h.section.attrs({ "aria-label": t(h, "imageAnnotator.notesOnLabel", { label: props.label }), ...sx(styles.side) }).children(
				h.div.attrs(sx(styles.sideHead)).children(
					h.h3.attrs({ role: "status", ...sx(styles.sideTitle) }).children(countLabel(h, open, "openNote", localeOf(h, props.locale))),
					resolvedCount === 0
						? null
						: h.button.attrs({ type: "button", "aria-pressed": model.showResolved ? "true" : "false", ...sx(styles.link) }).on("click", ImageAnnotatorMessage.ToggledResolved()).children(model.showResolved ? t(h, "imageAnnotator.hideResolved") : t(h, "imageAnnotator.showResolvedResolvedcount", { resolvedCount })),
				),
				shown.length === 0
					? h.p.attrs(sx(styles.empty)).children(readOnly ? t(h, "imageAnnotator.noNotes") : t(h, "imageAnnotator.noNotesYetClick"))
					: h.ol.attrs(sx(styles.list)).children(
						shown.map(({ note, n }) =>
							h.li.key(note.id).attrs({ ...(model.chosen === note.id ? { "data-chosen": "" } : {}), ...sx(styles.note, note.resolved && styles.noteResolved) }).children(
								h.button
									.attrs({ type: "button", "aria-label": t(h, "imageAnnotator.showNoteNOn", { n }), "aria-pressed": model.chosen === note.id ? "true" : "false", ...sx(styles.number, note.resolved && styles.numberResolved) })
									.on("click", ImageAnnotatorMessage.PickedNote({ id: note.id }))
									.children(String(n)),
								h.div.attrs(sx(styles.noteBody)).children(
									note.author === undefined && note.when === undefined
										? null
										: h.div.attrs(sx(styles.noteMeta)).children(
											note.author === undefined ? null : h.span.attrs(sx(styles.noteAuthor)).children(note.author),
											note.when === undefined ? null : h.span.children(note.when),
										),
									h.p.attrs(sx(styles.noteText)).children(note.text),
									readOnly
										? null
										: h.div.attrs(sx(styles.noteActions)).children(
											h.button
												.attrs({ type: "button", "aria-label": t(h, "imageAnnotator.valueNoteN", { value: (note.resolved === true ? t(h, "imageAnnotator.reopen") : t(h, "imageAnnotator.resolve")), n }), ...sx(styles.link) })
												.on("click", ImageAnnotatorMessage.ClickedResolve({ id: note.id, resolved: note.resolved !== true }))
												.children(note.resolved === true ? t(h, "imageAnnotator.reopen") : t(h, "imageAnnotator.resolve")),
										),
								),
							)),
					),
				readOnly || draft !== null ? null : h.p.attrs(sx(styles.hint)).children(t(h, "imageAnnotator.pressAddANote")),
			),
		))
	},
})
