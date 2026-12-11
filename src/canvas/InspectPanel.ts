import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { CopyButton } from "../CopyButton.ts"
import { SegmentedControl } from "../SegmentedControl.ts"
import { sx } from "../Sx.ts"
import { color, corner, font, leading, space, stroke, weight, family } from "../tokens.stylex.ts"
import { parseHex, toCss, toHex6 } from "./Color.ts"
import type { Paint, Shape } from "./Scene.ts"
import { labels, localeSource } from "../Locale.ts"
import { inspectPanelLabels } from "../locale/en/inspectPanel.ts"

const { t } = labels(inspectPanelLabels)

// InspectPanel: what a developer reads off a layer. Its specs (position in its frame, size, radius,
// opacity, fills and strokes with their token names, effects, type), and its code as CSS or as a
// component, with a copy button. Read-only: inspect mode never changes the file.

export type CodeFormat = "css" | "jsx"

const px = (n: number) => `${Math.round(n * 100) / 100}px`
const hex = (p: Paint) => toHex6(parseHex(p.color) ?? { r: 0, g: 0, b: 0, a: 1 })
/** "#000000 10%": how a shadow's color reads in a spec. */
const shadowColor = (c: string) => {
	const rgb = parseHex(c) ?? { r: 0, g: 0, b: 0, a: 1 }
	return rgb.a < 1 ? `${toHex6(rgb)} ${Math.round(rgb.a * 100)}%` : toHex6(rgb)
}

export { cssOf } from "./CodeExport.ts"
import { cssOf } from "./CodeExport.ts"

const pascal = (name: string) => name.replace(/[^a-z0-9]+/giu, " ").trim().split(" ").map((w) => (w[0] ?? "").toUpperCase() + w.slice(1)).join("") || "Layer"

/** The layer as code: a CSS rule, or a component call for an instance with its variant props. */
export const codeOf = (shape: Shape, format: CodeFormat, main?: Shape): string => {
	if (format === "jsx") {
		if (shape.kind === "instance" && main !== undefined) {
			const props = Object.entries(main.variant ?? {}).map(([k, v]) => ` ${k}="${v}"`).join("")
			const set = main.name.split("/")[0]!.split("=")[0]!.trim()
			return `<${pascal(set)}${props}>${shape.text ?? ""}</${pascal(set)}>`
		}
		if (shape.kind === "text") return `<p className="${pascal(shape.name).toLowerCase()}">${shape.text ?? ""}</p>`
		return `<div className="${pascal(shape.name).toLowerCase()}" />`
	}
	return `.${pascal(shape.name).replace(/^./u, (c) => c.toLowerCase())} {\n${cssOf(shape).map(([k, v]) => `  ${k}: ${v};`).join("\n")}\n}`
}

const styles = stylex.create({
	root: { display: "grid", gap: space.lg, padding: space.lg, minWidth: 0, fontSize: font.xs, color: color.fg },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	specs: { display: "grid", gridTemplateColumns: "88px minmax(0, 1fr)", columnGap: space.md, rowGap: space.sm, margin: 0 },
	term: { margin: 0, color: color.faint },
	value: { margin: 0, display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere" },
	chip: { flexShrink: 0, width: 12, height: 12, borderRadius: `calc(${corner.tag} - 3px)`, boxShadow: "inset 0 0 0 1px rgb(0 0 0 / 0.12)" },
	token: { color: color.muted },
	code: {
		margin: 0,
		padding: space.md,
		maxHeight: 260,
		overflow: "auto",
		overscrollBehavior: "contain",
		borderRadius: corner.control,
		backgroundColor: color.raised,
		fontFamily: family.mono,
		fontSize: font.xs,
		lineHeight: leading.prose,
		whiteSpace: "pre",
		tabSize: 2,
	},
	codeHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm },
	empty: { margin: 0, color: color.faint, padding: space.lg, fontSize: font.xs, lineHeight: leading.body },
})

const dyn = stylex.create({ fill: (backgroundColor: string) => ({ backgroundColor }) })

export const InspectPanel = <M>(h: Html.H<M>, options: {
	readonly shape: Shape | null
	/** the frame the shape sits in, for its position */
	readonly parent?: Shape | null | undefined
	/** an instance's main component, for its code */
	readonly main?: Shape | undefined
	readonly format: CodeFormat
	readonly onFormat: (format: CodeFormat) => M
}) => {
	const s = options.shape
	if (s === null) return h.div.attrs(sx(styles.empty)).children(t(h, "inspectPanel.selectALayerTo"))
	const parent = options.parent ?? null
	const x = parent === null ? s.x : s.x - parent.x
	const y = parent === null ? s.y : s.y - parent.y
	const paintRow = (label: string, paints: ReadonlyArray<Paint>) => paints.filter((p) => p.visible !== false).flatMap((p, i) => [
		h.dt.key(`${label}-${i}-t`).attrs(sx(styles.term)).children(i === 0 ? label : ""),
		h.dd.key(`${label}-${i}-d`).attrs(sx(styles.value)).children(
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.chip, dyn.fill(toCss(p.color, p.opacity ?? 1))) }),
			p.token !== undefined ? [h.span.children(p.token), h.span.attrs(sx(styles.token)).children(hex(p))] : hex(p),
			(p.opacity ?? 1) < 1 && h.span.attrs(sx(styles.token)).children(`${Math.round((p.opacity ?? 1) * 100)}%`),
		),
	])
	const spec = (label: string, value: string) => [h.dt.key(`${label}-t`).attrs(sx(styles.term)).children(label), h.dd.key(`${label}-d`).attrs(sx(styles.value)).children(value)]
	const code = codeOf(s, options.format, options.main)
	return h.div.attrs({ role: "region", "aria-label": t(h, "inspectPanel.inspect"), ...sx(styles.root) }).children(
		h.h3.attrs(sx(styles.title)).children(s.name),
		h.dl.attrs(sx(styles.specs)).children(
			spec("Position", `${px(x)}, ${px(y)}`),
			spec("Size", `${px(s.w)} × ${px(s.h)}`),
			(s.radius ?? 0) > 0 && spec("Radius", px(s.radius!)),
			(s.opacity ?? 1) < 1 && spec("Opacity", `${Math.round((s.opacity ?? 1) * 100)}%`),
			(s.rotation ?? 0) !== 0 && spec("Rotation", `${s.rotation}°`),
			s.layout !== undefined && spec("Layout", `${s.layout.direction === "row" ? "Row" : "Column"}, gap ${px(s.layout.gap)}, padding ${s.layout.padding.map(px).join(" ")}`),
			s.kind !== "text" && paintRow("Fill", s.fills ?? []),
			s.kind === "text" && paintRow("Color", s.fills ?? []),
			paintRow("Stroke", s.strokes ?? []),
			s.font !== undefined && spec("Type", `${s.font.family} ${s.font.weight}, ${px(s.font.size)}/${s.font.lineHeight}`),
			(s.effects ?? []).filter((e) => e.visible !== false).flatMap((e) => spec(e.kind === "blur" ? "Blur" : "Shadow", e.kind === "blur" ? px(e.blur) : `${px(e.x)} ${px(e.y)} ${px(e.blur)} ${px(e.spread)} · ${shadowColor(e.color)}`)),
		),
		h.div.attrs(sx(styles.codeHead)).children(
			SegmentedControl(h, { key: "code", label: t(h, "inspectPanel.code"), size: "sm", value: options.format, options: [{ value: "css", label: t(h, "inspectPanel.css") }, { value: "jsx", label: t(h, "inspectPanel.component") }], onChange: (v) => options.onFormat(v as CodeFormat) }),
			CopyButton(h, { key: `copy-${options.format}`, props: { value: code, label: t(h, "inspectPanel.copy"), accessibleName: `Copy ${options.format === "css" ? "CSS" : "component code"}` } }),
		),
		h.pre.attrs({ dir: "ltr", role: "region", "aria-label": options.format === "css" ? t(h, "inspectPanel.css") : t(h, "inspectPanel.componentCode"), tabindex: "0", ...sx(styles.code) }).children(h.code.children(code)),
	)
}
