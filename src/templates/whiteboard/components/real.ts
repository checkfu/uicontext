import { connectorEnds, descendantsOf, indexScene, isConnector, type Shape } from "../../../canvas/Scene.ts"
import { svgDataUrl, wrapText } from "../../../canvas/Export.ts"

// "Make it real": a wireframe sketched in a frame becomes a clean interface, drawn beside it as a
// preview on the board. Each sketched part maps to a control by its shape: big text is a heading, a
// short wide box with a word in it is a button, a long box is a field, a box with no words is a card or
// an image, a circle is an avatar. Notes outside the frame with an arrow into it are instructions:
// "make this green" turns the part it points at green. The mapping is deterministic, so the same
// sketch always makes the same screen.

type Part =
	| { readonly kind: "heading"; readonly text: string; readonly x: number; readonly y: number; readonly w: number; readonly size: number }
	| { readonly kind: "text"; readonly text: string; readonly x: number; readonly y: number; readonly w: number; readonly size: number }
	| { readonly kind: "button"; readonly text: string; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly color: string }
	| { readonly kind: "field"; readonly text: string; readonly x: number; readonly y: number; readonly w: number; readonly h: number }
	| { readonly kind: "box"; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly image: boolean }
	| { readonly kind: "avatar"; readonly x: number; readonly y: number; readonly w: number; readonly h: number }

const colorWords: Record<string, string> = { green: "#2F9E44", red: "#E03131", blue: "#1971C2", purple: "#7048E8", orange: "#F76707", black: "#1E1E1E", pink: "#D6336C" }

const esc = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")

/** Instructions aimed at shapes inside the frame: the text of a note or text with an arrow into a part. */
const instructions = (shapes: ReadonlyArray<Shape>, frame: Shape, inside: ReadonlySet<string>) => {
	const index = indexScene(shapes)
	const out = new Map<string, string>()
	for (const s of shapes) {
		if (!isConnector(s) || s.to?.shape === undefined) continue
		const target = s.to.shape
		const source = s.from?.shape === undefined ? null : index.byId.get(s.from.shape)
		if (!inside.has(target)) continue
		const note = source ?? shapes.find((t) => (t.kind === "text" || t.kind === "sticky") && !inside.has(t.id) && t.id !== frame.id && (() => {
			const [a] = connectorEnds(index, s)
			return a.x >= t.x - 40 && a.x <= t.x + t.w + 40 && a.y >= t.y - 40 && a.y <= t.y + t.h + 40
		})())
		if (note !== undefined && note !== null && (note.text ?? "") !== "") out.set(target, note.text!.toLowerCase())
	}
	return out
}

/** A light, colorless ink: the gray of a placeholder. */
const isGray = (hex: string | undefined) => {
	const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/iu.exec(hex ?? "")
	if (m === null) return false
	const [r, g, b] = [m[1]!, m[2]!, m[3]!].map((v) => Number.parseInt(v, 16)) as [number, number, number]
	return Math.max(r, g, b) - Math.min(r, g, b) < 24 && Math.max(r, g, b) > 0x60
}

/** The parts of a sketched frame, top to bottom, in the frame's own coordinates. */
export const readSketch = (shapes: ReadonlyArray<Shape>, frameId: string): ReadonlyArray<Part> => {
	const index = indexScene(shapes)
	const frame = index.byId.get(frameId)
	if (frame === undefined) return []
	const all = descendantsOf(index, frameId)
	const inside = new Set(all.map((s) => s.id))
	const asked = instructions(shapes, frame, inside)
	const labelOf = (s: Shape) => (index.children.get(s.id) ?? []).find((c) => c.kind === "text")?.text ?? ""
	const labels = new Set(all.filter((s) => s.kind === "text" && s.parent !== frameId && index.byId.get(s.parent ?? "")?.kind !== "group").map((s) => s.id))
	const parts: Array<Part> = []
	for (const s of all) {
		if (labels.has(s.id) || isConnector(s) || s.kind === "draw" || s.kind === "group") continue
		const x = s.x - frame.x, y = s.y - frame.y
		const wish = asked.get(s.id) ?? (labelOf(s) === "" ? "" : asked.get((index.children.get(s.id) ?? [])[0]?.id ?? "") ?? "")
		const tint = Object.entries(colorWords).find(([word]) => wish.includes(word))?.[1]
		if (s.kind === "text") {
			const size = s.font?.size ?? 16
			const said = s.text ?? ""
			const friendly = wish.includes("friendl") && said !== "" ? `Hi there! ${said[0]!.toLowerCase()}${said.slice(1)}` : said
			parts.push(size >= 26 ? { kind: "heading", text: friendly, x, y, w: s.w, size } : { kind: "text", text: friendly, x, y, w: s.w, size })
		} else if (s.kind === "ellipse") {
			parts.push({ kind: "avatar", x, y, w: s.w, h: s.h })
		} else if (s.kind === "rect" || s.kind === "diamond" || s.kind === "sticky" || s.kind === "image") {
			const text = s.kind === "sticky" ? s.text ?? "" : labelOf(s)
			const wide = s.w / Math.max(1, s.h)
			// gray words in a box are a placeholder: that box is a field
			const label = (index.children.get(s.id) ?? []).find((c) => c.kind === "text")
			const placeholder = isGray(label?.fills?.[0]?.color) || isGray(s.strokes?.[0]?.color)
			if (text !== "" && !placeholder && s.h <= 90 && wide >= 1.8 && (s.w <= 260 || /^(sign|log|continue|next|submit|send|save|buy|get|start|verify|done|ok|go)\b/iu.test(text))) {
				parts.push({ kind: "button", text, x, y, w: s.w, h: s.h, color: tint ?? "#1971C2" })
			} else if (s.h <= 90 && wide >= 2.4) {
				parts.push({ kind: "field", text, x, y, w: s.w, h: s.h })
			} else {
				parts.push({ kind: "box", x, y, w: s.w, h: s.h, image: text === "" })
				if (text !== "") parts.push({ kind: "text", text, x: x + 16, y: y + 16, w: s.w - 32, size: 15 })
			}
		}
	}
	return parts.sort((a, b) => a.y - b.y || a.x - b.x)
}

/** The interface a sketch describes, as an SVG screen the size of the frame. */
export const realScreen = (shapes: ReadonlyArray<Shape>, frameId: string): { readonly svg: string; readonly w: number; readonly h: number } | null => {
	const frame = shapes.find((s) => s.id === frameId)
	if (frame === undefined) return null
	const parts = readSketch(shapes, frameId)
	const font = "Inter, ui-sans-serif, system-ui, sans-serif"
	const w = Math.round(frame.w), h = Math.round(frame.h)
	const body = parts.map((p) => {
		switch (p.kind) {
			case "heading":
				return wrapText(p.text, p.w, p.size * 0.85).map((line, i) => `<text x="${p.x}" y="${p.y + p.size + i * p.size * 1.15}" font-size="${Math.round(p.size * 0.85)}" font-weight="700" fill="#111827" font-family="${font}">${esc(line)}</text>`).join("")
			case "text":
				return wrapText(p.text, p.w, 14).map((line, i) => `<text x="${p.x}" y="${p.y + 16 + i * 20}" font-size="14" fill="#4B5563" font-family="${font}">${esc(line)}</text>`).join("")
			case "button":
				return `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${Math.min(p.h, 48)}" rx="10" fill="${p.color}"/><text x="${p.x + p.w / 2}" y="${p.y + Math.min(p.h, 48) / 2 + 5}" font-size="15" font-weight="600" fill="#FFFFFF" text-anchor="middle" font-family="${font}">${esc(p.text)}</text>`
			case "field":
				return `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${Math.min(p.h, 48)}" rx="10" fill="#FFFFFF" stroke="#D1D5DB"/><text x="${p.x + 14}" y="${p.y + Math.min(p.h, 48) / 2 + 5}" font-size="15" fill="#9CA3AF" font-family="${font}">${esc(p.text === "" ? "Type here" : p.text)}</text>`
			case "box":
				return p.image
					? `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="12" fill="#E5E7EB"/><path d="M${p.x + p.w / 2 - 18} ${p.y + p.h / 2 + 12} l12 -14 l9 10 l6 -6 l9 10 z" fill="#9CA3AF"/>`
					: `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="12" fill="#F9FAFB" stroke="#E5E7EB"/>`
			case "avatar":
				return `<ellipse cx="${p.x + p.w / 2}" cy="${p.y + p.h / 2}" rx="${p.w / 2}" ry="${p.h / 2}" fill="#C5D9FF"/><circle cx="${p.x + p.w / 2}" cy="${p.y + p.h * 0.4}" r="${Math.min(p.w, p.h) * 0.16}" fill="#FFFFFF"/>`
		}
	}).join("")
	return {
		svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" rx="16" fill="#FFFFFF"/>${body}</svg>`,
		w,
		h,
	}
}

/** The preview the board places beside a sketched frame: an image shape of the made-real screen. */
export const realShape = (shapes: ReadonlyArray<Shape>, frameId: string, id: string): Shape | null => {
	const frame = shapes.find((s) => s.id === frameId)
	const screen = realScreen(shapes, frameId)
	if (frame === undefined || screen === null) return null
	// beside the frame, past anything already standing in that row
	const roots = shapes.filter((s) => (s.parent ?? null) === null && s.id !== frame.id && !isConnector(s))
	let x = frame.x + frame.w + 80
	for (let moved = true; moved;) {
		moved = false
		for (const s of roots) {
			if (s.x < x + screen.w + 40 && s.x + s.w + 40 > x && s.y < frame.y + screen.h && s.y + s.h > frame.y) {
				x = s.x + s.w + 80
				moved = true
			}
		}
	}
	return {
		id, kind: "image", name: `Preview: ${frame.name}`, x, y: frame.y, w: screen.w, h: screen.h,
		src: svgDataUrl(screen.svg), radius: 16,
		effects: [{ id: `${id}-shadow`, kind: "drop-shadow", x: 0, y: 8, blur: 24, spread: -4, color: "#0000002E" }],
	}
}
