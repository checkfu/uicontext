import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { AiMark } from "./Attribution.ts"
import { Button } from "./Button.ts"
import { FormField, Select, Textarea } from "./FormControls.ts"
import { labels } from "./Locale.ts"
import { aiDraftLabels } from "./locale/en/aiDraft.ts"
import { Stream } from "./Stream.ts"
import { liveRegion, sx } from "./Sx.ts"
import { color, corner, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { iconPaths } from "./icons/paths.ts"
import { AiDraftLogic, AiDraftMessage, type AiDraftRating, choiceOf, destinationOf, draftText, rates, writing } from "./AiDraft.core.ts"

export { AiDraftEvents, AiDraftOption, AiDraftProps, AiDraftRating, AiDraftStatus } from "./AiDraft.core.ts"

const { t } = labels(aiDraftLabels)

// AI Draft in the browser (logic in ./AiDraft.core.ts): what was asked and what it was written from,
// the text as it streams with Stop, then the draft in a box to edit, where it goes, and a confirm
// named for that place beside Discard. Mod+Enter in the box confirms. Put it on the page it was
// written from, under the header, so the person sees what it was written from while editing.

const styles = stylex.create({
	root: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		minWidth: 0,
	},
	head: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg, minWidth: 0, overflowWrap: "anywhere" },
	source: { margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	box: { minBlockSize: 160, fontFamily: "inherit", lineHeight: leading.body },
	row: { display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: space.md },
	actions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	problem: { margin: 0, fontSize: font.sm, color: color.danger },
	note: { margin: 0, fontSize: font.sm, color: color.fg },
	thumbs: { display: "inline-flex", alignItems: "center", gap: space.xxs, marginInlineStart: "auto", flexShrink: 0 },
	thumb: {
		display: "inline-grid",
		placeItems: "center",
		inlineSize: { default: 28, "@media (pointer: coarse)": 44 },
		blockSize: { default: 28, "@media (pointer: coarse)": 44 },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: { default: color.faint, "@media (hover: hover) and (pointer: fine)": { default: color.faint, ":hover": color.fg } },
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform, background-color, color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	thumbOn: { color: color.fg, backgroundColor: color.selected },
})

export const AiDraft = /* @__PURE__ */ Html.component(AiDraftLogic).make({
	view: (h, model) => {
		const props = h.props
		const busy = writing(props.status)
		const editing = props.status === "draft" || props.status === "settling"
		const settling = props.status === "settling"
		const destination = destinationOf(props, model)
		const choice = choiceOf(props, model)
		const problem = model.empty ? t(h, "aiDraft.empty") : (props.problem ?? (props.status === "failed" ? t(h, "aiDraft.failed") : null))
		const id = (part: string) => `ai-draft-${props.id.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}-${part}`
		const thumb = (kind: AiDraftRating) => {
			const on = props.rating === kind
			const label = kind === "up" ? t(h, "aiDraft.helpful") : t(h, "aiDraft.notHelpful")
			return h.button.key(kind).attrs({ type: "button", "aria-pressed": on ? "true" : "false", "aria-label": label, title: label, ...sx(styles.thumb, on && styles.thumbOn) })
				.on("click", AiDraftMessage.PressedRate({ rating: kind }))
				.children(
					h.svg.attrs({ width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.65", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })
						.children(h.path.attr("d", iconPaths[kind === "up" ? "thumbUp" : "thumbDown"])),
				)
		}
		return h.section.attrs({ "aria-label": `${t(h, "aiDraft.region")}: ${props.title}`, "aria-busy": busy || settling ? "true" : "false", ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.head)).children(
				AiMark(h),
				h.h3.attrs(sx(styles.title)).children(props.title),
				rates(props) && h.span.attrs({ role: "group", "aria-label": t(h, "aiDraft.rate"), ...sx(styles.thumbs) }).children(
					thumb("up"),
					thumb("down"),
				),
			),
			props.source !== undefined && h.p.attrs(sx(styles.source)).children(editing ? `${props.source}. ${t(h, "aiDraft.hint")}` : props.source),
			busy && Stream(h, {
				status: props.text === "" ? "waiting" : "streaming",
				text: props.text,
				waitingLabel: props.status === "stopping" ? t(h, "aiDraft.stopping") : (props.writingLabel ?? t(h, "aiDraft.writing")),
				...(props.status === "writing" ? { onStop: AiDraftMessage.PressedStop() } : {}),
			}),
			editing && FormField(h, { id: id("text"), label: t(h, "aiDraft.text") }, (attrs) =>
				Textarea(h, { style: styles.box })
					.attrs({ ...attrs, rows: "8", ...(props.max === undefined ? {} : { maxlength: String(props.max) }), ...(settling ? { readonly: "" } : {}) })
					.value(draftText(props, model))
					.on("input", ({ value }) => AiDraftMessage.EditedText({ value }))
					.on("keydown", ({ key, ctrl, meta, composing }) => (!composing && key === "Enter" && (ctrl || meta) ? AiDraftMessage.PressedConfirm() : undefined), { preventDefault: true })),
			// the place it goes, and what goes with it there; one place needs no pick
			editing && (props.destinations.length > 1 || choice !== null) && h.div.attrs(sx(styles.row)).children(
				props.destinations.length > 1 && FormField(h, { id: id("place"), label: t(h, "aiDraft.putIt") }, (attrs) =>
					Select(h).attrs({ ...attrs, ...(settling ? { disabled: "" } : {}) })
						.on("change", ({ value }) => AiDraftMessage.PickedDestination({ value }))
						.children(...props.destinations.map((d) => h.option.key(d.id).attrs({ value: d.id, ...(d.id === destination?.id ? { selected: "" } : {}) }).children(d.label)))),
				choice !== null && FormField(h, { id: id("choice"), label: choice.label }, (attrs) =>
					Select(h).attrs({ ...attrs, ...(settling ? { disabled: "" } : {}) })
						.on("change", ({ value }) => AiDraftMessage.PickedChoice({ value }))
						.children(...choice.options.map((o) => h.option.key(o.id).attrs({ value: o.id, ...(o.id === choice.value ? { selected: "" } : {}) }).children(o.label)))),
			),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.problem) }).children(problem),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.note) }).children(props.status === "applied" ? (props.note ?? null) : null),
			editing && h.div.attrs(sx(styles.actions)).children(
				Button(h, { tone: "primary", size: "sm" }).attrs(settling ? { "aria-disabled": "true" } : {})
					.on("click", AiDraftMessage.PressedConfirm())
					.children(settling ? t(h, "aiDraft.working") : (destination?.label ?? "")),
				Button(h, { emphasis: "ghost", size: "sm" }).attrs(settling ? { "aria-disabled": "true" } : {})
					.on("click", AiDraftMessage.PressedDiscard())
					.children(t(h, "aiDraft.discard")),
			),
			(props.status === "applied" || props.status === "failed") && h.div.attrs(sx(styles.actions)).children(
				Button(h, { emphasis: "ghost", size: "sm" }).on("click", AiDraftMessage.PressedClose()).children(t(h, "aiDraft.close")),
			),
		)
	},
})
