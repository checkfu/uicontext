import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "../../../Button.ts"
import { Chip } from "../../../Chip.ts"
import { Textarea } from "../../../FormControls.ts"
import { SegmentedControl } from "../../../SegmentedControl.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, font, space, weight } from "../../../tokens.stylex.ts"
import { imageOps, needsImage, opLabels, takesCount, takesPrompt } from "../domain/Imagery.ts"
import { ImageStudioLogic, ImageStudioMessage as Message, studioBlocked } from "./ImageStudio.core.ts"

// The image studio in the Agent tab. The logic is in ImageStudio.core.ts.

export { ImageStudioEvents } from "./ImageStudio.core.ts"

const styles = stylex.create({
	box: { display: "grid", gap: space.sm, paddingBlockStart: space.md, borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: color.line },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	row: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
	label: { fontSize: font.xs, color: color.muted },
	note: { margin: 0, fontSize: font.xs, color: color.muted },
	error: { margin: 0, fontSize: font.xs, color: color.danger },
	grid: { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: space.sm, margin: 0, padding: 0, listStyleType: "none" },
	card: { display: "grid", gap: space.xs, padding: space.xs, borderRadius: corner.control, borderWidth: 1, borderStyle: "solid", borderColor: color.line, backgroundColor: color.raised, minWidth: 0 },
	thumb: {
		width: "100%", aspectRatio: "4 / 3", objectFit: "contain", borderRadius: corner.tag,
		// a checkerboard, so a cut out reads as see-through
		backgroundColor: color.panel, backgroundImage: `repeating-conic-gradient(${color.hover} 0 25%, transparent 0 50%)`, backgroundSize: "12px 12px",
	},
	name: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	actions: { display: "flex", gap: space.xs, flexWrap: "wrap" },
})

export const ImageStudio = /* @__PURE__ */ Html.component(ImageStudioLogic).make({
	view: (h, m) => {
		const source = h.props.source
		const blocked = studioBlocked(h.props, m.op)
		return h.section.attrs({ "aria-label": "Image studio", ...sx(styles.box) }).children(
			h.h3.attrs(sx(styles.heading)).children("Image studio"),
			// four wrap better as chips than as segments in a narrow panel
			h.div.attrs({ role: "group", "aria-label": "What to make", ...sx(styles.row) }).children(
				imageOps.map((op) => Chip(h, { label: opLabels[op], selected: m.op === op, onPress: Message.PickedOp({ op }) })),
			),
			takesPrompt(m.op) && Textarea(h).attrs({ "aria-label": m.op === "generate" ? "What image to make" : "Which way to take it", placeholder: m.op === "generate" ? "A calm abstract hero in teal and sand" : "Optional: warmer, more contrast", rows: "2" })
				.value(m.prompt).on("input", ({ value }) => Message.TypedPrompt({ prompt: value })),
			takesCount(m.op) && h.div.attrs(sx(styles.row)).children(
				h.span.attrs(sx(styles.label)).children("How many"),
				SegmentedControl(h, { key: "count", label: "How many", size: "sm", value: String(m.count), options: ["1", "2", "4"].map((n) => ({ value: n, label: n })), onChange: (n) => Message.PickedCount({ count: Number(n) }) }),
			),
			m.op === "upscale" && h.div.attrs(sx(styles.row)).children(
				h.span.attrs(sx(styles.label)).children("How much bigger"),
				SegmentedControl(h, { key: "scale", label: "How much bigger", size: "sm", value: String(m.scale), options: [{ value: "2", label: "2×" }, { value: "4", label: "4×" }], onChange: (n) => Message.PickedScale({ scale: Number(n) }) }),
			),
			needsImage(m.op) && source !== null && h.p.attrs(sx(styles.note)).children(`Working on ${source.name}.`),
			blocked !== null && h.p.attrs(sx(styles.note)).children(blocked),
			h.div.attrs(sx(styles.row)).children(
				Button(h, { size: "sm", tone: "primary" }).attrs({ "data-make-images": "" }).disabled(blocked !== null || m.making).on("click", Message.PressedMake()).children(m.making ? "Drawing…" : opLabels[m.op]),
			),
			h.p.attrs({ role: "status", ...sx(m.note === null ? null : styles.note) }).children(m.note ?? ""),
			m.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(m.error),
			h.props.made.length > 0 && h.ul.attrs({ "aria-label": "New images", ...sx(styles.grid) }).children(
				h.props.made.map((image) => h.li.key(image.id).attrs(sx(styles.card)).children(
					h.img.attrs({ src: image.src, alt: image.name, ...sx(styles.thumb) }),
					h.span.attrs({ title: `${image.name}, ${image.w} × ${image.h}`, ...sx(styles.name) }).children(`${image.name} · ${image.w} × ${image.h}`),
					h.div.attrs(sx(styles.actions)).children(
						Button(h, { size: "sm" }).attrs({ "aria-label": `Add ${image.name} to the page` }).disabled(!h.props.canEdit).on("click", Message.PressedAdd({ image })).children("Add to page"),
						source !== null && Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Use ${image.name} on ${source.name}` }).disabled(!h.props.canEdit).on("click", Message.PressedUse({ image })).children("Use on layer"),
					),
				)),
			),
		)
	},
})
