import { Image } from "@effect/ui-native/kit/Image"
import * as Native from "@effect/ui-native/Native"
import { Button } from "../../../native/Button.ts"
import { Chip } from "../../../native/Chip.ts"
import { SegmentedControl } from "../../../native/SegmentedControl.ts"
import { TextField } from "../../../native/TextField.ts"
import { pressFeedback, themed, themeOf } from "../../../native/Theme.ts"
import { a11yState } from "../../../native/AccessibilityState.ts"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { areaCells, areaName, cellNames, imageOps, needsImage, needsLayer, opLabels, promptLabels, takesCount, takesPrompt } from "../domain/Imagery.ts"
import { ImageStudioLogic, ImageStudioMessage as Message, studioBlocked } from "../components/ImageStudio.core.ts"

// The image studio in the agent sheet, on a phone. The logic is in components/ImageStudio.core.ts.

const styles = themed((t) => ({
	box: { gap: t.space.md, paddingTop: t.space.lg, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	heading: { ...t.type.cardTitle, color: t.color.fg },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	note: { ...t.type.meta, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
	grid: { flexDirection: "row", flexWrap: "wrap", gap: t.space.md },
	card: { width: "47%", gap: t.space.xs, padding: t.space.xs, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	thumb: { width: "100%", aspectRatio: 4 / 3, borderRadius: t.corner.control, backgroundColor: t.color.sidebar },
	name: { ...t.type.meta, color: t.color.muted },
	// the part an edit changes: a 3 × 3 grid over the image; what stays is dimmed once a part is picked
	area: { width: "100%", borderRadius: t.corner.control, overflow: "hidden", backgroundColor: t.color.sidebar },
	areaImage: { position: "absolute", top: 0, start: 0, end: 0, bottom: 0 },
	cells: { position: "absolute", top: 0, start: 0, end: 0, bottom: 0, flexDirection: "row", flexWrap: "wrap" },
	cell: { width: "33.333%", height: "33.333%", borderWidth: t.stroke.hairline, borderStyle: "dashed", borderColor: t.color.onMediaMuted },
	cellKept: { backgroundColor: t.color.scrim },
	cellOn: { borderStyle: "solid", borderWidth: 2, borderColor: t.color.onMedia },
	cellPressed: { opacity: t.state.pressed },
	areaRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	areaNote: { ...t.type.meta, color: t.color.muted, flex: 1 },
} as const))

export const ImageStudio = /* @__PURE__ */ Native.component(ImageStudioLogic).make({
	view: (h, m) => {
		const s = styles(themeOf(h))
		const source = h.props.source
		const layer = h.props.layer
		const target = source ?? layer
		const blocked = studioBlocked(h.props, m.op)
		return h.view.style(s.box).prop("testID", "image-studio").children(
			h.text.style(s.heading).prop("role", "heading").children("Image studio"),
			h.view.style(s.chips).prop("accessibilityLabel", "What to make").children(
				...imageOps.map((op) => h.view.key(op).children(Chip(h, { label: opLabels[op], selected: m.op === op, onPress: Message.PickedOp({ op }) }))),
			),
			takesPrompt(m.op) && TextField(h, {
				key: `prompt-${m.op}`, label: promptLabels[m.op][0], value: m.prompt, placeholder: promptLabels[m.op][1],
				onChange: (prompt) => Message.TypedPrompt({ prompt }), onSubmit: Message.PressedMake(), testID: "studio-prompt",
			}),
			takesCount(m.op) && SegmentedControl(h, { key: "count", label: "How many", fullWidth: true, value: String(m.count), options: ["1", "2", "4"].map((n) => ({ value: n, label: n })), onChange: (n) => Message.PickedCount({ count: Number(n) }) }),
			m.op === "upscale" && SegmentedControl(h, { key: "scale", label: "How much bigger", fullWidth: true, value: String(m.scale), options: [{ value: "2", label: "2×" }, { value: "4", label: "4×" }], onChange: (n) => Message.PickedScale({ scale: Number(n) }) }),
			m.op === "edit" && source !== null && h.view.style({ ...s.area, aspectRatio: source.w / Math.max(1, source.h) }).prop("testID", "studio-area").children(
				Image(h, { source: { uri: source.src }, resizeMode: "cover" }).style(s.areaImage),
				h.view.style(s.cells).prop("accessibilityLabel", "Part to change").children(...areaCells.map((cell) => {
					const on = m.area.includes(cell)
					return Pressable(h, { onPress: Message.ToggledCell({ cell }), props: { ...pressFeedback(s.cellPressed) } })
						.key(String(cell))
						.style({ ...s.cell, ...(m.area.length > 0 && !on ? s.cellKept : {}), ...(on ? s.cellOn : {}) })
						.prop("role", "button")
						.prop("accessibilityLabel", cellNames[cell]!)
						.prop("accessibilityState", a11yState({ selected: on }))
						.prop("testID", `area-cell-${cell}`)
				})),
			),
			m.op === "edit" && source !== null && h.view.style(s.areaRow).children(
				h.text.style(s.areaNote).prop("role", "status").children(m.area.length === 0 ? "Changes the whole image. Tap squares to change only part." : `Changes ${areaName(m.area)}.`),
				m.area.length > 0 && Button(h, { label: "Whole image", size: "sm", emphasis: "ghost", onPress: Message.ClearedArea() }),
			),
			needsImage(m.op) && source !== null && h.text.style(s.note).children(`Working on ${source.name}.`),
			needsLayer(m.op) && layer !== null && h.text.style(s.note).children(`Filling ${layer.name}.`),
			blocked !== null && h.text.style(s.note).children(blocked),
			Button(h, { label: m.making ? "Drawing…" : opLabels[m.op], disabled: blocked !== null || m.making, onPress: Message.PressedMake(), testID: "make-images" }),
			m.note !== null && h.text.style(s.note).prop("role", "status").children(m.note),
			m.error !== null && h.text.style(s.error).prop("role", "alert").children(m.error),
			h.props.made.length > 0 && h.view.style(s.grid).prop("accessibilityLabel", "New images").children(
				...h.props.made.map((image) => h.view.key(image.id).style(s.card).children(
					Image(h, { source: { uri: image.src }, resizeMode: "contain" }).style(s.thumb).prop("accessibilityLabel", image.name).prop("accessible", true).prop("role", "img"),
					h.text.style(s.name).prop("numberOfLines", 1).children(`${image.name} · ${image.w} × ${image.h}`),
					Button(h, { label: "Add to page", size: "sm", emphasis: "ghost", disabled: !h.props.canEdit, onPress: Message.PressedAdd({ image }), testID: `add-${image.id}` }),
					target !== null && Button(h, { label: source === null ? "Use as fill" : "Use on layer", size: "sm", emphasis: "ghost", disabled: !h.props.canEdit, onPress: Message.PressedUse({ image }), testID: `use-${image.id}` }),
				)),
			),
		)
	},
})
