import { toCss } from "../../../canvas/Color.ts"
import { type Box, union } from "../../../canvas/Geometry.ts"
import { boundsOf, connectorEnds, connectorVia, indexScene, isConnector, isHidden, type SceneIndex, type Shape } from "../../../canvas/Scene.ts"
import { headPath, inkOutline, inkSize, labelBox, routePath, shapePaths, sketchFonts, sketchRoute, stickyHeight } from "../../../canvas/Sketch.ts"

// A board as an SVG file: the same hand-drawn or clean paths the canvas draws, written out as text, so
// an export looks like the board. It's pure: the export dialog previews it, the Library draws its
// thumbnails with it, and downloads write it to a file or paint it onto a PNG. It has no host, so
// the phone's board reads its colors and text wrapping too.

export interface SvgOptions {
	readonly sketch: boolean
	/** the page color behind the shapes; null leaves it transparent */
	readonly background: string | null
	/** a dark export: colors inverted, as the board looks in dark mode */
	readonly dark?: boolean
	/** space around the shapes, in board units */
	readonly padding?: number
}

const esc = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;")
const n = (v: number) => String(Math.round(v * 100) / 100)

const paint = (paints: Shape["fills"]) => {
	const p = (paints ?? []).filter((x) => x.visible !== false).at(-1)
	return p === undefined ? null : toCss(p.color, p.opacity ?? 1)
}

export const isLightHex = (hex: string) => {
	const m = /^#?([0-9a-f]{6})/iu.exec(hex)
	if (m === null) return true
	const v = Number.parseInt(m[1]!, 16)
	const r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255
	return 0.299 * r + 0.587 * g + 0.114 * b > 150
}

/** Wraps text into lines that fit `width` at `size`, by an average glyph width: what the canvas shows. */
export const wrapText = (text: string, width: number, size: number) => {
	const per = Math.max(1, Math.floor(width / (size * 0.52)))
	return text.split("\n").flatMap((para) => {
		const words = para.split(/\s+/u)
		const lines: Array<string> = []
		let line = ""
		for (const word of words) {
			const next = line === "" ? word : `${line} ${word}`
			if (next.length > per && line !== "") {
				lines.push(line)
				line = word
			} else line = next
		}
		lines.push(line)
		return lines
	})
}

const textBlock = (lines: ReadonlyArray<string>, x: number, y: number, size: number, lh: number, anchor: "start" | "middle" | "end", fill: string, family: string, weight: number) =>
	`<text x="${n(x)}" y="${n(y)}" font-size="${n(size)}" font-family="${esc(family)}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" dominant-baseline="hanging">${
		lines.map((line, i) => `<tspan x="${n(x)}" dy="${i === 0 ? 0 : n(lh)}">${esc(line)}</tspan>`).join("")}</text>`

const familyOf = (shape: Shape, sketch: boolean) => shape.font?.family ?? (sketch ? sketchFonts.hand : sketchFonts.sans)

interface Context { clips: number }

const shapeSvg = (index: SceneIndex, s: Shape, o: SvgOptions, ctx: Context): string => {
	if (isHidden(index, s)) return ""
	const kids = (index.children.get(s.id) ?? []).map((k) => shapeSvg(index, k, o, ctx)).join("")
	const opacity = s.opacity !== undefined && s.opacity < 1 ? ` opacity="${n(s.opacity)}"` : ""
	const turn = (s.rotation ?? 0) !== 0 ? ` rotate(${n(s.rotation!)} ${n(s.w / 2)} ${n(s.h / 2)})` : ""
	const at = `transform="translate(${n(s.x)} ${n(s.y)})${turn}"`
	const ink = paint(s.strokes)
	const fill = paint(s.fills)
	const width = s.strokeWidth ?? 2
	const dash = s.dash === "dashed" ? ` stroke-dasharray="${n(width * 3)} ${n(width * 2.5)}"` : s.dash === "dotted" ? ` stroke-dasharray="0 ${n(width * 2.2)}"` : ""
	if (isConnector(s)) {
		const [a, b] = connectorEnds(index, s)
		const via = connectorVia(s)
		const path = routePath(a, b, s.route, via)
		const color = ink ?? "#1E1E1E"
		const heads = [headPath(s.startHead ?? "none", path.after, a, width), headPath(s.endHead ?? (s.kind === "arrow" ? "arrow" : "none"), path.before, b, width)]
			.filter((h) => h.d !== "")
			.map((h) => `<path d="${h.d}" fill="${h.filled ? color : "none"}" stroke="${color}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round"/>`).join("")
		const text = s.text ?? ""
		const size = s.font?.size ?? 16
		const label = text === "" ? "" : (() => {
			const box = labelBox(text, size)
			const ground = o.background ?? "#FFFFFF"
			return `<rect x="${n(path.mid.x - box.w / 2)}" y="${n(path.mid.y - box.h / 2)}" width="${n(box.w)}" height="${n(box.h)}" rx="4" fill="${ground}"/>${
				textBlock(box.lines, path.mid.x, path.mid.y - box.h / 2 + 3, size, size * 1.25, "middle", color, familyOf(s, o.sketch), 400)}`
		})()
		return `<g${opacity}><path d="${o.sketch ? sketchRoute(s.id, a, b, s.route, 1, via) : path.d}" fill="none" stroke="${color}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round"${dash}/>${heads}${label}</g>`
	}
	switch (s.kind) {
		case "group":
			return `<g${opacity}>${kids}</g>`
		case "frame": {
			const label = textBlock([s.name], 0, -20, 13, 16, "start", "#6B6B73", sketchFonts.sans, 500)
			return `<g ${at}${opacity}>${label}<rect width="${n(s.w)}" height="${n(s.h)}" rx="${n(s.radius ?? 0)}" fill="${fill ?? "none"}" stroke="#E4E4E7"/></g>${kids}`
		}
		case "rect":
		case "ellipse":
		case "diamond": {
			const paths = shapePaths(s, o.sketch)
			const hatch = paths.hatch !== "" && fill !== null
			const clip = `wb-clip-${ctx.clips++}`
			return `<g ${at}${opacity}>${
				hatch ? `<clipPath id="${clip}"><path d="${paths.area}"/></clipPath><path d="${paths.hatch}" fill="none" stroke="${fill}" stroke-width="${n(Math.max(1, Math.min(2, width / 2 + 0.5)))}" stroke-linecap="round" clip-path="url(#${clip})"/>`
					: fill !== null ? `<path d="${paths.area}" fill="${fill}"/>` : ""}${
				ink !== null && width > 0 ? `<path d="${paths.stroke}" fill="none" stroke="${ink}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round"${dash}/>` : ""}</g>${kids}`
		}
		case "text": {
			const size = s.font?.size ?? 16
			const lh = size * (s.font?.lineHeight ?? 1.3)
			const align = s.font?.align ?? "left"
			const x = align === "center" ? s.w / 2 : align === "right" ? s.w : 0
			const lines = wrapText(s.text ?? "", s.w, size)
			return `<g ${at}${opacity}>${textBlock(lines, x, (lh - size) / 2, size, lh, align === "center" ? "middle" : align === "right" ? "end" : "start", fill ?? "#1E1E1E", familyOf(s, o.sketch), s.font?.weight ?? 400)}</g>${kids}`
		}
		case "sticky": {
			const size = s.font?.size ?? 18
			const lh = size * (s.font?.lineHeight ?? 1.35)
			const color = fill ?? "#FFE58F"
			const lines = wrapText(s.text ?? "", s.w - 32, size)
			const h = Math.max(s.h, stickyHeight(s, s.text ?? ""))
			const top = Math.max(16, (h - lines.length * lh) / 2)
			return `<g ${at}${opacity}><rect y="3" width="${n(s.w)}" height="${n(h)}" fill="#000" opacity="0.08" rx="2"/><rect width="${n(s.w)}" height="${n(h)}" fill="${color}" rx="2"/>${
				textBlock(lines, s.w / 2, top + (lh - size) / 2, size, lh, "middle", isLightHex(color) ? "#18181B" : "#FFFFFF", familyOf(s, o.sketch), s.font?.weight ?? 400)}</g>${kids}`
		}
		case "draw": {
			const color = ink ?? "#1E1E1E"
			if (s.highlight === true) {
				const d = (s.points ?? []).map(([x, y], i) => `${i === 0 ? "M" : "L"}${n(x)} ${n(y)}`).join(" ")
				return `<g ${at}${opacity}><path d="${d}" fill="none" stroke="${color}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round"/></g>`
			}
			return `<g ${at}${opacity}><path d="${inkOutline(s.points ?? [], inkSize(width))}" fill="${color}"/></g>`
		}
		case "image":
			return s.src === undefined ? "" : `<g ${at}${opacity}><image href="${esc(s.src)}" width="${n(s.w)}" height="${n(s.h)}" preserveAspectRatio="xMidYMid slice"/></g>`
		default:
			return kids
	}
}

/** The box an export covers: everything, or what's listed. */
export const exportBounds = (shapes: ReadonlyArray<Shape>, ids?: ReadonlyArray<string>): Box | null => {
	const index = indexScene(shapes)
	const roots = ids === undefined || ids.length === 0 ? (index.children.get(null) ?? []) : ids.flatMap((id) => { const s = index.byId.get(id); return s === undefined ? [] : [s] })
	return union(roots.filter((s) => !isHidden(index, s)).map((s) => {
		const b = boundsOf(index, s)
		// a frame's name sits above it
		return s.kind === "frame" ? { ...b, y: b.y - 24, h: b.h + 24 } : b
	}))
}

/**
 * The shapes as an SVG document. `ids` exports just those shapes (and what's inside them); left out,
 * the whole board. Returns null for nothing to export.
 */
export const sceneToSvg = (shapes: ReadonlyArray<Shape>, options: SvgOptions, ids?: ReadonlyArray<string>): { readonly svg: string; readonly w: number; readonly h: number } | null => {
	const all = indexScene(shapes)
	const keep = ids === undefined || ids.length === 0 ? null : new Set(ids)
	const roots = keep === null ? (all.children.get(null) ?? []) : shapes.filter((s) => keep.has(s.id))
	const bounds = exportBounds(shapes, ids)
	if (bounds === null) return null
	const pad = options.padding ?? 32
	const view = { x: bounds.x - pad, y: bounds.y - pad, w: bounds.w + pad * 2, h: bounds.h + pad * 2 }
	const ctx: Context = { clips: 0 }
	const body = roots.map((s) => shapeSvg(all, s, options, ctx)).join("")
	const bg = options.background === null ? "" : `<rect x="${n(view.x)}" y="${n(view.y)}" width="${n(view.w)}" height="${n(view.h)}" fill="${options.dark === true ? "#121212" : options.background}"/>`
	const content = options.dark === true ? `<g style="filter: invert(93%) hue-rotate(180deg)">${body}</g>` : body
	const w = Math.ceil(view.w), h = Math.ceil(view.h)
	return {
		svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${n(view.x)} ${n(view.y)} ${n(view.w)} ${n(view.h)}">${bg}${content}</svg>`,
		w,
		h,
	}
}

/** An SVG document as an address an <img> can show. */
export const svgDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
