import { Schema } from "effect"
import { parseHex, rgbToHsl, toHex6 } from "../../../canvas/Color.ts"
import { CanvasChange, indexScene, isHidden, type Paint, patch, type Shape, type ShapePatch } from "../../../canvas/Scene.ts"
import { contrastRatio, readableShade } from "../../../contrast.ts"
import { ComponentSuggestion, suggestComponents } from "./ComponentSuggestion.ts"
import type { FileTokens } from "./Design.ts"

// A critique of a page: what a reviewer would point out, each with the fix it suggests. Findings name
// a layer and carry their fix as canvas changes, so Fix is one undo step; a finding with no fix is
// there to read and dismiss. Token suggestions are colors the page repeats by hand, offered as new
// tokens that the layers then use. `critiquePage` is the sample reviewer; a model's findings take
// the same shape. A `Review` holds one page's findings and what the person did with each, so the web
// panel and the Native sheet show and settle them alike.

export const Finding = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the layer it's about; null when it's about several */
	layer: Schema.NullOr(Schema.String),
	/** every layer it's about */
	layers: Schema.Array(Schema.String),
	/** what's wrong, in a line: "Body text is hard to read" */
	title: Schema.String,
	/** why, and what the fix does */
	detail: Schema.String,
	/** what Fix does; empty when there's nothing to apply */
	fix: Schema.Array(CanvasChange),
	fixLabel: Schema.optional(Schema.String),
})
export type Finding = typeof Finding.Type

/** A color the page repeats by hand, offered as a token; accepting it adds the token and points those layers at it. */
export const TokenSuggestion = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	value: Schema.String,
	/** the layers that use the color */
	layers: Schema.Array(Schema.String),
	reason: Schema.String,
})
export type TokenSuggestion = typeof TokenSuggestion.Type

/** Where a finding or suggestion stands: waiting, fixed (or accepted), or dismissed. */
export const ReviewStatus = /* @__PURE__ */ Schema.Literals(["pending", "applied", "dismissed"])
export type ReviewStatus = typeof ReviewStatus.Type

/** One page's critique, and what's been done with each finding and suggestion, by id. */
export const Review = /* @__PURE__ */ Schema.Struct({
	page: Schema.String,
	findings: Schema.Array(Finding),
	suggestions: Schema.Array(TokenSuggestion),
	/** frames drawn the same way by hand, offered as a component */
	components: Schema.Array(ComponentSuggestion),
	status: Schema.Record(Schema.String, ReviewStatus),
})
export type Review = typeof Review.Type

/** Reviews a page; ids start with `prefix`, so a second review's don't repeat the first's. */
export const reviewPage = (page: string, shapes: ReadonlyArray<Shape>, tokens: FileTokens, prefix: string): Review => ({ page, ...critiquePage(shapes, tokens, prefix), components: suggestComponents(shapes, prefix), status: {} })

/** The findings and suggestions still waiting on the person. */
export const pendingOf = (review: Review) => ({
	findings: review.findings.filter((f) => (review.status[f.id] ?? "pending") === "pending"),
	suggestions: review.suggestions.filter((s) => (review.status[s.id] ?? "pending") === "pending"),
	components: review.components.filter((s) => (review.status[s.id] ?? "pending") === "pending"),
})

/** What a card shows: everything but what was dismissed, a fixed finding or an added token as accepted, so the person sees what changed. */
export const shownOf = (review: Review) => {
	const status = (id: string) => (review.status[id] === "applied" ? ("accepted" as const) : ("pending" as const))
	const kept = (id: string) => review.status[id] !== "dismissed"
	return {
		findings: review.findings.filter((f) => kept(f.id)).map((finding) => ({ finding, status: status(finding.id) })),
		suggestions: review.suggestions.filter((s) => kept(s.id)).map((suggestion) => ({ suggestion, status: status(suggestion.id) })),
		components: review.components.filter((s) => kept(s.id)).map((suggestion) => ({ suggestion, status: status(suggestion.id) })),
	}
}

export const settle = (review: Review, id: string, status: ReviewStatus): Review => ({ ...review, status: { ...review.status, [id]: status } })

/** What the review says when nothing's left to decide. */
export const reviewDone = (review: Review) =>
	review.findings.length + review.suggestions.length + review.components.length === 0 ? "Nothing to point out on this page." : "All findings settled."

const hex6 = (color: string) => { const c = parseHex(color); return c === null ? null : toHex6(c).toUpperCase() }
const top = (paints: Shape["fills"]) => (paints ?? []).filter((p) => p.visible !== false && p.gradient === undefined).at(-1)
const fmt = (n: number) => `${Math.round(n * 10) / 10}:1`

/** The color behind a layer: the nearest container with a solid fill, white when none. */
const behind = (index: ReturnType<typeof indexScene>, s: Shape): string => {
	for (let p = s.parent ?? null; p !== null;) {
		const parent = index.byId.get(p)
		if (parent === undefined) break
		const fill = top(parent.fills)
		if (fill !== undefined && (fill.opacity ?? 1) >= 0.99) return fill.color
		p = parent.parent ?? null
	}
	return "#FFFFFF"
}

const lightness = (hex: string) => rgbToHsl(parseHex(hex)!).l
/** Two colors of one family: both gray, or both colorful and within 45° of hue. */
const kin = (a: string, b: string) => {
	const x = rgbToHsl(parseHex(a)!), y = rgbToHsl(parseHex(b)!)
	const chroma = (c: typeof x) => c.s * (1 - Math.abs(2 * c.l - 1))
	const hue = Math.min(Math.abs(x.h - y.h), 360 - Math.abs(x.h - y.h))
	return chroma(x) < 0.15 ? chroma(y) < 0.15 : chroma(y) >= 0.15 && hue <= 45
}

/** The color token of `fg`'s family nearest it in lightness that reads on `bg`, among the tokens text uses when it uses any; undefined when none does. */
const readableToken = (tokens: FileTokens, textTokens: ReadonlySet<string>, fg: string, bg: string, need: number) =>
	tokens.colors
		.filter((t) => (textTokens.size === 0 || textTokens.has(t.name)) && hex6(t.light) !== null && kin(fg, hex6(t.light)!) && contrastRatio(hex6(t.light)!, bg) >= need)
		.toSorted((a, b) => Math.abs(lightness(fg) - lightness(hex6(a.light)!)) - Math.abs(lightness(fg) - lightness(hex6(b.light)!)))[0]

const slug = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "") || "color"

/**
 * Reviews a page as drawn in light mode: text too small or too faint on what's behind it, colors
 * typed by hand that a token already holds, and corners off the radius scale. Colors repeated by
 * hand on three or more layers come back as token suggestions. Hidden layers are left out.
 */
export const critiquePage = (shapes: ReadonlyArray<Shape>, tokens: FileTokens, prefix: string): { readonly findings: ReadonlyArray<Finding>; readonly suggestions: ReadonlyArray<TokenSuggestion> } => {
	const index = indexScene(shapes)
	const shown = shapes.filter((s) => !isHidden(index, s) && s.kind !== "component" && !(s.parent !== null && s.parent !== undefined && index.byId.get(s.parent)?.kind === "component"))
	// one finding per kind of problem: the same one on several layers (an instance's copies, a row of
	// swatches) is one finding that fixes them all
	const raw: Array<{ readonly key: string; readonly layer: Shape; readonly one: string; readonly many: (n: number) => string; readonly detail: string; readonly fix: ShapePatch | null; readonly fixLabel?: string }> = []

	// the tokens text is set in: a fix offers one of them, not a background's
	const textTokens = new Set(shown.flatMap((s) => (s.kind === "text" ? (s.fills ?? []).flatMap((p) => (p.token === undefined ? [] : [p.token])) : [])))
	for (const s of shown) {
		if (s.kind !== "text" || s.font === undefined) continue
		if (s.font.size < 12) {
			raw.push({ key: `small:${s.name}:${s.font.size}`, layer: s, one: `${s.name} is too small to read`, many: (n) => `${s.name} is too small to read, in ${n} places`, detail: `${s.font.size}px text is hard to read on a phone. 12px is the smallest that holds up.`, fix: { font: { ...s.font, size: 12 } }, fixLabel: "Make it 12px" })
		}
		const fill = top(s.fills)
		const fg = fill === undefined ? null : hex6(fill.color)
		const bg = hex6(behind(index, s))
		if (fg === null || bg === null || (fill?.opacity ?? 1) < 0.99) continue
		const ratio = contrastRatio(fg, bg)
		const need = s.font.size >= 24 || (s.font.size >= 18.5 && s.font.weight >= 700) ? 3 : 4.5
		if (ratio >= need) continue
		const token = readableToken(tokens, textTokens, fg, bg, need)
		const shade = token === undefined ? readableShade(fg, bg, need) : null
		const color = token === undefined ? shade : hex6(token.light)!
		const { token: _token, ...untokened } = fill!
		raw.push({
			key: `contrast:${s.name}:${fg}:${bg}`, layer: s, one: `${s.name} is hard to read`, many: (n) => `${s.name} is hard to read, in ${n} places`,
			detail: `Its contrast is ${fmt(ratio)} on what's behind it; text this size needs ${need}:1.${color === null ? "" : ` ${token?.name ?? color} reads at ${fmt(contrastRatio(color, bg))}.`}`,
			fix: color === null ? null : { fills: (s.fills ?? []).map((p) => (p !== fill ? p : token === undefined ? { ...untokened, color } : { ...p, color: token.light, token: token.name })) },
			...(color !== null && { fixLabel: token !== undefined ? `Use ${token.name}` : `${lightness(color) < lightness(fg) ? "Darken" : "Lighten"} to ${color}` }),
		})
	}

	// colors a token already holds, typed by hand: one finding per token
	const byToken = new Map<string, Array<Shape>>()
	const byHand = new Map<string, Array<Shape>>()
	for (const s of shown) {
		for (const p of [...(s.fills ?? []), ...(s.strokes ?? [])]) {
			if (p.token !== undefined || p.gradient !== undefined || (p.opacity ?? 1) < 0.99) continue
			const color = hex6(p.color)
			if (color === null) continue
			// a color two tokens share (white for a page and for text on an accent) could be either
			const matches = tokens.colors.filter((t) => hex6(t.light) === color)
			const token = matches.length === 1 ? matches[0] : undefined
			if (matches.length > 1) continue
			const into = token === undefined ? byHand : byToken
			const key = token?.name ?? color
			const list = into.get(key) ?? []
			if (!list.includes(s)) list.push(s)
			into.set(key, list)
		}
	}
	for (const [name, layers] of byToken) {
		const token = tokens.colors.find((t) => t.name === name)!
		for (const s of layers) {
			raw.push({
				key: `token:${name}`, layer: s, one: `${s.name} uses ${name}'s color by hand`, many: (n) => `${n} layers use ${name}'s color by hand`,
				detail: `${token.light.toUpperCase()} is typed in, so dark mode and later changes to ${name} pass it by.`,
				fix: paintsWith(s, hex6(token.light)!, name), fixLabel: `Use ${name}`,
			})
		}
	}

	const radii = tokens.numbers.filter((t) => t.name.startsWith("radius/"))
	if (radii.length > 0) {
		for (const s of shown) {
			const r = s.radius ?? 0
			if (r <= 0 || s.bindings?.["radius"] !== undefined || radii.some((t) => t.value === r)) continue
			const near = [...radii].sort((a, b) => Math.abs(a.value - r) - Math.abs(b.value - r))[0]!
			raw.push({
				key: `radius:${r}`, layer: s, one: `${s.name}'s corners are off the scale`, many: (n) => `${n} layers have corners off the scale`,
				detail: `A ${r}px radius isn't one of the file's radius tokens; ${near.name} is ${near.value}px.`,
				fix: { radius: near.value, bindings: { ...s.bindings, radius: near.name } }, fixLabel: `Use ${near.name}`,
			})
		}
	}

	const groups = new Map<string, Array<(typeof raw)[number]>>()
	for (const r of raw) groups.set(r.key, [...(groups.get(r.key) ?? []), r])
	const findings = [...groups.values()].map((group, i): Finding => {
		const first = group[0]!
		const fixes = group.flatMap((r) => (r.fix === null ? [] : [{ id: r.layer.id, patch: r.fix }]))
		return {
			id: `${prefix}-f${i}`, layer: group.length === 1 ? first.layer.id : null, layers: group.map((r) => r.layer.id),
			title: group.length === 1 ? first.one : first.many(group.length), detail: first.detail,
			fix: fixes.length === 0 ? [] : [patch(fixes)], ...(fixes.length > 0 && first.fixLabel !== undefined && { fixLabel: first.fixLabel }),
		}
	})

	const taken = new Set(tokens.colors.map((t) => t.name))
	const suggestions = [...byHand].filter(([, layers]) => layers.length >= 3).map(([color, layers], i): TokenSuggestion => {
		const names = layers.map((s) => s.name)
		const common = names.find((n) => names.filter((x) => x === n).length * 2 > names.length)
		let name = `color/${common === undefined ? color.slice(1).toLowerCase() : slug(common)}`
		for (let k = 2; taken.has(name); k++) name = `${name.replace(/-\d+$/u, "")}-${k}`
		taken.add(name)
		return { id: `${prefix}-s${i}`, name, value: color, layers: layers.map((s) => s.id), reason: `${layers.length} layers use ${color} by hand. As a token it changes in one place and gets a dark value.` }
	})
	return { findings, suggestions }
}

/** A layer's paints of `color` typed by hand, pointed at `token`. */
const paintsWith = (s: Shape, color: string, token: string): ShapePatch => {
	const fix = (paints: ReadonlyArray<Paint> | undefined) => paints?.map((p) => (p.token === undefined && p.gradient === undefined && hex6(p.color) === color ? { ...p, token } : p))
	return { ...(s.fills && { fills: fix(s.fills)! }), ...(s.strokes && { strokes: fix(s.strokes)! }) }
}

/**
 * Accepting a suggestion: the file gains the color token (the same value in dark mode until someone
 * sets one), and its layers' paints of that color point at it.
 */
export const adoptSuggestion = (tokens: FileTokens, shapes: ReadonlyArray<Shape>, suggestion: TokenSuggestion): { readonly tokens: FileTokens; readonly changes: ReadonlyArray<CanvasChange> } => {
	const layers = shapes.filter((s) => suggestion.layers.includes(s.id))
	const name = suggestion.name
	return {
		tokens: tokens.colors.some((t) => t.name === name) ? tokens : { ...tokens, colors: [...tokens.colors, { name, light: suggestion.value, dark: suggestion.value }] },
		changes: layers.length === 0 ? [] : [patch(layers.map((s) => ({ id: s.id, patch: paintsWith(s, suggestion.value, name) })))],
	}
}
