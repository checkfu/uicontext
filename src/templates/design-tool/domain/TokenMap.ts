import { type CanvasChange, descendantsOf, indexScene, patch, type Paint, type Shape } from "../../../canvas/Scene.ts"
import { parseHex } from "../../../canvas/Color.ts"
import { bindChanges, colorIn, type FileTokens, numberTokensFor, type TokenMode } from "./Design.ts"

// What an import's raw values come to in this file's tokens: each color, corner, gap, padding and
// text size the imported layers carry, matched to the token of the same value in the theme on show
// (a color a shade off counts), so one press binds them all and the layers follow the tokens from
// then on. Values no token covers are counted, for the person to make tokens of.

export type MapField = "color" | "radius" | "gap" | "padding" | "text"

/** One raw value the import uses, the token it maps to, and the layers that carry it. */
export interface TokenMatch {
	readonly field: MapField
	/** as it reads: "#3D5AFE", "12", "16 / 600" */
	readonly value: string
	readonly token: string
	readonly layers: ReadonlyArray<string>
}

export interface TokenMap {
	readonly matches: ReadonlyArray<TokenMatch>
	/** distinct values no token covers */
	readonly loose: number
}

const near = (a: string, b: string) => {
	const x = parseHex(a), y = parseHex(b)
	return x !== null && y !== null && Math.abs(x.r - y.r) + Math.abs(x.g - y.g) + Math.abs(x.b - y.b) <= 12
}

/** The imported layers (`ids` and everything in them) matched to the file's tokens. */
export const tokenMap = (shapes: ReadonlyArray<Shape>, ids: ReadonlyArray<string>, tokens: FileTokens, mode: TokenMode): TokenMap => {
	const index = indexScene(shapes)
	const layers = [...new Set(ids.flatMap((id) => { const s = index.byId.get(id); return s === undefined ? [] : [s, ...descendantsOf(index, id)] }))]
	const found = new Map<string, { field: MapField; value: string; token: string | null; layers: Array<string> }>()
	const note = (field: MapField, value: string, token: string | null, layer: string) => {
		const key = `${field}:${value}`
		const at = found.get(key) ?? { field, value, token, layers: [] }
		if (!at.layers.includes(layer)) at.layers.push(layer)
		found.set(key, at)
	}
	const colorToken = (color: string) =>
		(tokens.colors.find((t) => colorIn(t, mode).toUpperCase() === color.toUpperCase()) ?? tokens.colors.find((t) => near(colorIn(t, mode), color)))?.name ?? null
	const numberToken = (field: "radius" | "gap" | "padding", value: number) => numberTokensFor(field, tokens.numbers).find((t) => t.value === value)?.name ?? null
	for (const s of layers) {
		for (const p of [...(s.fills ?? []), ...(s.strokes ?? [])]) if (p.token === undefined && p.gradient === undefined) note("color", p.color.toUpperCase(), colorToken(p.color), s.id)
		if (s.radius !== undefined && s.radius > 0 && s.bindings?.["radius"] === undefined) note("radius", String(s.radius), numberToken("radius", s.radius), s.id)
		if (s.layout !== undefined) {
			if (s.layout.gap > 0 && s.bindings?.["gap"] === undefined) note("gap", String(s.layout.gap), numberToken("gap", s.layout.gap), s.id)
			const [t, r, b, l] = s.layout.padding
			if (t > 0 && t === r && r === b && b === l && s.bindings?.["padding"] === undefined) note("padding", String(t), numberToken("padding", t), s.id)
		}
		if (s.kind === "text" && s.font !== undefined && s.bindings?.["text"] === undefined) {
			const f = s.font
			note("text", `${f.size} / ${f.weight}`, tokens.text.find((t) => t.size === f.size && t.weight === f.weight)?.name ?? null, s.id)
		}
	}
	const all = [...found.values()]
	return {
		matches: all.flatMap((m) => (m.token === null ? [] : [{ field: m.field, value: m.value, token: m.token, layers: m.layers }])),
		loose: all.filter((m) => m.token === null).length,
	}
}

/** The changes that bind every match: paints take their color token, fields their number or text style. */
export const mapToTokens = (shapes: ReadonlyArray<Shape>, matches: ReadonlyArray<TokenMatch>, tokens: FileTokens, mode: TokenMode): ReadonlyArray<CanvasChange> => {
	const colors = matches.filter((m) => m.field === "color")
	const painted = new Set(colors.flatMap((m) => m.layers))
	const tint = (paints: ReadonlyArray<Paint> | undefined) => paints?.map((p) => {
		const m = p.token === undefined && p.gradient === undefined ? colors.find((c) => c.value === p.color.toUpperCase()) : undefined
		const token = m === undefined ? undefined : tokens.colors.find((t) => t.name === m.token)
		return token === undefined ? p : { ...p, color: colorIn(token, mode), token: token.name }
	})
	const paintChange = patch(shapes.filter((s) => painted.has(s.id)).map((s) => ({ id: s.id, patch: { ...(s.fills && { fills: tint(s.fills)! }), ...(s.strokes && { strokes: tint(s.strokes)! }) } })))
	const fields = matches.filter((m): m is TokenMatch & { readonly field: Exclude<MapField, "color"> } => m.field !== "color")
		.map((m) => bindChanges(shapes, m.layers, m.field, m.token, tokens))
	return [...(painted.size > 0 ? [paintChange] : []), ...fields]
}

const fieldWords: Readonly<Record<MapField, string>> = { color: "Color", radius: "Corner radius", gap: "Gap", padding: "Padding", text: "Text style" }

/** A match as the import card lists it. */
export const matchLabel = (m: TokenMatch) => `${fieldWords[m.field]} ${m.value} → ${m.token}`
