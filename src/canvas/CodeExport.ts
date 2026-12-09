import { parseHex, toCss, toHex6 } from "./Color.ts"
import { sceneToSvg } from "./Export.ts"
import { indexScene, isHidden, type Paint, type SceneIndex, type Shape } from "./Scene.ts"

// A frame or a page as code a developer starts from: a standalone HTML page with its CSS, a React
// component with inline styles, a web component (a custom element with its styles in a shadow root), or
// an Effect UI view with StyleX styles, installable beside uicontext's own pieces. Each layer keeps its name as a class, sits where it sits (auto layout
// as flex, the rest placed in its frame), and reads color tokens as CSS custom properties, declared
// at the top. Vectors, lines and drawings come in as inline SVG. Pure, so a phone shares the same code.

export type CodeTarget = "effect" | "html" | "react" | "webcomponent"
export const codeTargets: ReadonlyArray<CodeTarget> = ["effect", "html", "react", "webcomponent"]

/** A custom element's tag: the name in kebab case, with a dash, as the platform requires. */
export const elementTag = (name: string) => {
	const k = name.trim().toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-+|-+$/gu, "")
	const tag = /^[a-z]/u.test(k) ? k : `x-${k}`
	return tag.includes("-") ? tag : `${tag}-element`
}

const px = (n: number) => `${Math.round(n * 100) / 100}px`
const hex = (p: Paint) => toHex6(parseHex(p.color) ?? { r: 0, g: 0, b: 0, a: 1 })
const colorValue = (p: Paint) => (p.opacity ?? 1) < 1 || (parseHex(p.color)?.a ?? 1) < 1 ? toCss(p.color, p.opacity ?? 1) : hex(p)
const tokenVar = (token: string) => `var(--${token.replaceAll("/", "-")})`
const paintValue = (p: Paint) => (p.image !== undefined ? `url("${p.image.replaceAll("\"", "%22")}") center / cover no-repeat` : p.token !== undefined ? tokenVar(p.token) : p.gradient !== undefined ? `linear-gradient(${p.gradient.angle}deg, ${p.gradient.stops.map((s) => `${s.color} ${Math.round(s.at * 100)}%`).join(", ")})` : colorValue(p))

/** The layer's own styles as CSS declarations, tokens as custom properties. Where it sits is the caller's. */
export const cssOf = (shape: Shape): ReadonlyArray<readonly [string, string]> => {
	const out: Array<readonly [string, string]> = []
	out.push(["width", px(shape.w)], ["height", px(shape.h)])
	if (shape.layout !== undefined) {
		const [t, r, b, l] = shape.layout.padding
		const align = { start: "flex-start", center: "center", end: "flex-end" } as const
		out.push(["display", "flex"], ["flex-direction", shape.layout.direction], ["gap", px(shape.layout.gap)], ["padding", [t, r, b, l].map(px).join(" ")])
		out.push(["align-items", align[shape.layout.direction === "row" ? shape.layout.alignY : shape.layout.alignX]], ["justify-content", align[shape.layout.direction === "row" ? shape.layout.alignX : shape.layout.alignY]])
	}
	if (shape.kind === "ellipse") out.push(["border-radius", "50%"])
	else if ((shape.radius ?? 0) > 0) out.push(["border-radius", px(shape.radius!)])
	const fills = (shape.fills ?? []).filter((f) => f.visible !== false)
	if (shape.kind === "text") {
		const f = fills[0]
		if (f !== undefined) out.push(["color", f.token !== undefined ? tokenVar(f.token) : colorValue(f)])
		if (shape.font !== undefined) {
			out.push(["font-family", `"${shape.font.family}", system-ui, sans-serif`], ["font-size", px(shape.font.size)], ["font-weight", String(shape.font.weight)], ["line-height", String(shape.font.lineHeight)])
			if (shape.font.letterSpacing !== 0) out.push(["letter-spacing", px(shape.font.letterSpacing)])
			if (shape.font.align !== "left") out.push(["text-align", shape.font.align])
			if (shape.font.italic === true) out.push(["font-style", "italic"])
		}
	} else if (fills.length === 1) {
		out.push(["background", paintValue(fills[0]!)])
	} else if (fills.length > 1) {
		out.push(["background", [...fills].reverse().map((f) => (f.image !== undefined ? `url("${f.image.replaceAll("\"", "%22")}")` : f.gradient !== undefined ? paintValue(f) : `linear-gradient(${colorValue(f)}, ${colorValue(f)})`)).join(", ")])
	}
	const stroke = (shape.strokes ?? []).find((s) => s.visible !== false)
	if (stroke !== undefined) out.push(["border", `${px(shape.strokeWidth ?? 1)} ${shape.dash ?? "solid"} ${stroke.token !== undefined ? tokenVar(stroke.token) : colorValue(stroke)}`])
	const shadows = (shape.effects ?? []).filter((e) => e.visible !== false && e.kind !== "blur")
	if (shadows.length > 0) out.push(["box-shadow", shadows.map((e) => `${e.kind === "inner-shadow" ? "inset " : ""}${px(e.x)} ${px(e.y)} ${px(e.blur)} ${px(e.spread)} ${toCss(e.color)}`).join(", ")])
	const blur = (shape.effects ?? []).find((e) => e.visible !== false && e.kind === "blur")
	if (blur !== undefined) out.push(["filter", `blur(${px(blur.blur)})`])
	if ((shape.opacity ?? 1) < 1) out.push(["opacity", String(shape.opacity)])
	if ((shape.rotation ?? 0) !== 0) out.push(["rotate", `${shape.rotation}deg`])
	return out
}

const words = (name: string) => name.normalize("NFKD").replace(/[̀-ͯ]/gu, "").replace(/[^a-z0-9]+/giu, " ").trim().split(" ").filter((w) => w !== "")
/** "Home — light" as a component name: "HomeLight". */
export const pascal = (name: string) => words(name).map((w) => w[0]!.toUpperCase() + w.slice(1)).join("").replace(/^(\d)/u, "Layer$1") || "Layer"
const kebab = (name: string) => words(name).join("-").toLowerCase().replace(/^(\d)/u, "l$1") || "layer"
const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
const drawn = new Set(["path", "line", "arrow", "draw", "diamond", "sticky"])
const boxes = new Set(["frame", "group", "component", "instance"])

type Node = { readonly shape: Shape; readonly cls: string; readonly css: ReadonlyArray<readonly [string, string]>; readonly children: ReadonlyArray<Node>; readonly svg?: string }

/** The tree to write: each shown layer with a class unique in the export, where it sits, and its own styles. */
const treeOf = (index: SceneIndex, root: Shape, shapes: ReadonlyArray<Shape>): Node => {
	const taken = new Map<string, number>()
	const classOf = (s: Shape) => {
		const base = kebab(s.name)
		const n = taken.get(base) ?? 0
		taken.set(base, n + 1)
		return n === 0 ? base : `${base}-${n + 1}`
	}
	const walk = (s: Shape, parent: Shape | null): Node => {
		const placed: Array<readonly [string, string]> = parent === null
			? [["position", "relative"]]
			: parent.layout !== undefined
				? [["flex-shrink", "0"]]
				: [["position", "absolute"], ["left", px(s.x - parent.x)], ["top", px(s.y - parent.y)]]
		const kids = boxes.has(s.kind) ? (index.children.get(s.id) ?? []).filter((k) => !isHidden(index, k)) : []
		const svg = drawn.has(s.kind) ? sceneToSvg(shapes, { sketch: false, look: "design", background: null, padding: 0 }, [s.id])?.svg.replace(/^<\?xml[^>]*>\s*/u, "") : undefined
		const own = svg !== undefined ? [["width", px(s.w)], ["height", px(s.h)]] as const : cssOf(s)
		const clip = s.clip === true && kids.length > 0 ? [["overflow", "hidden"] as const] : []
		const text = s.kind === "text" ? [["margin", "0"] as const, ["white-space", "pre-wrap"] as const] : []
		// a box whose layers are placed in it is what they're placed against
		const positioned = kids.length > 0 && !placed.some(([k]) => k === "position") ? [...placed, ["position", "relative"] as const] : placed
		return { shape: s, cls: classOf(s), css: [...positioned, ...own, ...clip, ...text], children: kids.map((k) => walk(k, s)), ...(svg !== undefined && { svg }) }
	}
	return walk(root, null)
}

/** The color tokens the layers read, as custom properties: `--color-ink: #16181D`. */
const usedTokens = (shapes: ReadonlyArray<Shape>, tokens: ReadonlyArray<{ readonly name: string; readonly value: string }>) => {
	const used = new Set(shapes.flatMap((s) => [...(s.fills ?? []), ...(s.strokes ?? [])].flatMap((p) => (p.token === undefined ? [] : [p.token]))))
	return tokens.filter((t) => used.has(t.name)).map((t) => [`--${t.name.replaceAll("/", "-")}`, t.value] as const)
}

/** What an export holds: the layer it starts from (the selection's top layer, or a page of them under one frame) and its layers. */
const rootOf = (shapes: ReadonlyArray<Shape>, id: string | undefined): { readonly root: Shape; readonly shapes: ReadonlyArray<Shape> } | null => {
	const index = indexScene(shapes)
	if (id !== undefined) {
		const root = index.byId.get(id)
		return root === undefined || isHidden(index, root) ? null : { root, shapes }
	}
	// a page: every top layer, inside one frame around them
	const top = (index.children.get(null) ?? []).filter((s) => !isHidden(index, s))
	if (top.length === 0) return null
	const x = Math.min(...top.map((s) => s.x)), y = Math.min(...top.map((s) => s.y))
	const page: Shape = { id: "@page", kind: "frame", name: "Page", x, y, w: Math.max(...top.map((s) => s.x + s.w)) - x, h: Math.max(...top.map((s) => s.y + s.h)) - y }
	return { root: page, shapes: [page, ...shapes.map((s) => ((s.parent ?? null) === null ? { ...s, parent: "@page" } : s))] }
}

/**
 * A layer (or, with no id, the whole page) as code: an HTML page with its stylesheet, or a React
 * component. `tokens` are the file's color tokens in the mode shown. Null when there's nothing to export.
 */
export const exportCode = (
	all: ReadonlyArray<Shape>, id: string | undefined, target: CodeTarget, tokens: ReadonlyArray<{ readonly name: string; readonly value: string }> = [],
): { readonly name: string; readonly file: string; readonly text: string } | null => {
	const found = rootOf(all, id)
	if (found === null) return null
	const index = indexScene(found.shapes)
	const tree = treeOf(index, found.root, found.shapes)
	const vars = usedTokens(found.shapes, tokens)
	const name = pascal(found.root.name)
	if (target === "html" || target === "webcomponent") {
		const rules: Array<string> = []
		const rule = (n: Node) => { rules.push(`.${n.cls} {\n${n.css.map(([k, v]) => `  ${k}: ${v};`).join("\n")}\n}`); n.children.forEach(rule) }
		rule(tree)
		const markup = (n: Node, depth: number): string => {
			const pad = "  ".repeat(depth)
			if (n.svg !== undefined) return `${pad}<div class="${n.cls}">${n.svg}</div>`
			if (n.shape.kind === "text") return `${pad}<p class="${n.cls}">${escape(n.shape.text ?? "")}</p>`
			if (n.shape.kind === "image") return `${pad}<img class="${n.cls}" src="${escape(n.shape.src ?? "")}" alt="${escape(n.shape.name)}">`
			if (n.children.length === 0) return `${pad}<div class="${n.cls}"></div>`
			return `${pad}<div class="${n.cls}">\n${n.children.map((c) => markup(c, depth + 1)).join("\n")}\n${pad}</div>`
		}
		if (target === "webcomponent") {
			const tag = elementTag(found.root.name)
			const host = `:host {\n  display: block;\n${vars.map(([k, v]) => `  ${k}: ${v};`).join("\n")}${vars.length === 0 ? "" : "\n"}}\n* { box-sizing: border-box; }`
			const css = `${host}\n\n${rules.join("\n\n")}`.replaceAll("\\", "\\\\").replaceAll("`", "\\`").replaceAll("${", "\\${")
			const html = markup(tree, 2).replaceAll("\\", "\\\\").replaceAll("`", "\\`").replaceAll("${", "\\${")
			const text = `// <${tag}></${tag}>: ${found.root.name.replaceAll("\n", " ")}, with its styles in a shadow root.\nclass ${name} extends HTMLElement {\n  connectedCallback() {\n    if (this.shadowRoot) return\n    this.attachShadow({ mode: "open" }).innerHTML = \`\n<style>\n${css}\n</style>\n${html}\n\`\n  }\n}\n\nif (!customElements.get("${tag}")) customElements.define("${tag}", ${name})\n`
			return { name: found.root.name, file: `${tag}.js`, text }
		}
		const root = vars.length === 0 ? "" : `:root {\n${vars.map(([k, v]) => `  ${k}: ${v};`).join("\n")}\n}\n\n`
		const text = `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escape(found.root.name)}</title>\n<style>\n${root}* { box-sizing: border-box; }\nbody { margin: 0; }\n\n${rules.join("\n\n")}\n</style>\n</head>\n<body>\n${markup(tree, 0)}\n</body>\n</html>\n`
		return { name: found.root.name, file: `${kebab(found.root.name)}.html`, text }
	}
	if (target === "effect") return { name: found.root.name, file: `${name}.ts`, text: effectView(tree, name, found.root.name, vars) }
	const camel = (k: string) => (k.startsWith("--") ? `"${k}"` : k.replace(/-([a-z])/gu, (_, c: string) => c.toUpperCase()))
	const style = (css: ReadonlyArray<readonly [string, string]>) => `{{ ${css.map(([k, v]) => `${camel(k)}: ${JSON.stringify(v)}`).join(", ")} }}`
	const jsx = (n: Node, depth: number): string => {
		const pad = "  ".repeat(depth)
		if (n.svg !== undefined) return `${pad}<div style=${style(n.css)} dangerouslySetInnerHTML={{ __html: ${JSON.stringify(n.svg)} }} />`
		if (n.shape.kind === "text") return `${pad}<p style=${style(n.css)}>{${JSON.stringify(n.shape.text ?? "")}}</p>`
		if (n.shape.kind === "image") return `${pad}<img style=${style(n.css)} src=${JSON.stringify(n.shape.src ?? "")} alt=${JSON.stringify(n.shape.name)} />`
		if (n.children.length === 0) return `${pad}<div style=${style(n.css)} />`
		return `${pad}<div style=${style(n.css)}>\n${n.children.map((c) => jsx(c, depth + 1)).join("\n")}\n${pad}</div>`
	}
	const root = vars.length === 0 ? tree : { ...tree, css: [...tree.css, ...vars] }
	const text = `export function ${name}() {\n  return (\n${jsx(root, 2)}\n  )\n}\n`
	return { name: found.root.name, file: `${name}.tsx`, text }
}

// --- Effect UI with StyleX -------------------------------------------------------------------------

const camelKey = (k: string) => k.replace(/-([a-z])/gu, (_, c: string) => c.toUpperCase())
/** StyleX keeps longhands: a border is its width, style and color; padding is its four sides. Token colors fall back to the file's value. */
const stylexDeclarations = (css: ReadonlyArray<readonly [string, string]>, vars: ReadonlyMap<string, string>) =>
	css.flatMap(([k, v]): ReadonlyArray<readonly [string, string]> => {
		const value = v.replace(/var\((--[a-z0-9-]+)\)/giu, (all, name: string) => (vars.has(name) ? `var(${name}, ${vars.get(name)})` : all))
		if (k === "border") {
			const [width = "1px", style = "solid", ...color] = value.split(" ")
			return [["borderWidth", width], ["borderStyle", style], ["borderColor", color.join(" ")]]
		}
		if (k === "padding") {
			const [t = "0", r = t, b = t, l = r] = value.split(" ")
			return [["paddingTop", t], ["paddingInlineEnd", r], ["paddingBottom", b], ["paddingInlineStart", l]]
		}
		if (k === "background" && value.startsWith("url(") && !value.includes(", ")) return [["backgroundImage", value.split(" center")[0]!], ["backgroundSize", "cover"], ["backgroundPosition", "center"]]
		if (k === "background") return [[value.startsWith("linear-gradient") || value.includes("url(") ? "backgroundImage" : "backgroundColor", value]]
		return [[camelKey(k), value]]
	})
/** A value as StyleX writes it: pixels as numbers, the rest as strings. */
const stylexValue = (v: string) => (/^-?\d+(\.\d+)?(px)?$/u.test(v) ? String(Number.parseFloat(v)) : JSON.stringify(v))

// the package the written file imports, kept out of this file's own import lines: a phone bundles this file
const stylexPackage = "@stylexjs/stylex"

const effectView = (tree: Node, name: string, title: string, tokens: ReadonlyArray<readonly [string, string]>) => {
	const vars = new Map(tokens)
	const keys: Array<string> = []
	const entries: Array<string> = []
	const keyOf = new Map<Node, string>()
	const collect = (n: Node) => {
		const key = n.cls.replace(/-([a-z0-9])/gu, (_, c: string) => c.toUpperCase()).replace(/^(\d)/u, "l$1")
		keyOf.set(n, key)
		keys.push(key)
		entries.push(`\t${key}: {\n${stylexDeclarations(n.css, vars).map(([k, v]) => `\t\t${k}: ${stylexValue(v)},`).join("\n")}\n\t},`)
		n.children.forEach(collect)
	}
	collect(tree)
	const view = (n: Node, depth: number): string => {
		const pad = "\t".repeat(depth)
		const attrs = `sx(styles.${keyOf.get(n)})`
		if (n.svg !== undefined) return `${pad}h.img.attrs({ src: ${JSON.stringify(`data:image/svg+xml,${encodeURIComponent(n.svg)}`)}, alt: ${JSON.stringify(n.shape.name)}, ...${attrs} }),`
		if (n.shape.kind === "text") return `${pad}h.p.attrs(${attrs}).children(${JSON.stringify(n.shape.text ?? "")}),`
		if (n.shape.kind === "image") return `${pad}h.img.attrs({ src: ${JSON.stringify(n.shape.src ?? "")}, alt: ${JSON.stringify(n.shape.name)}, ...${attrs} }),`
		if (n.children.length === 0) return `${pad}h.div.attrs(${attrs}),`
		return `${pad}h.div.attrs(${attrs}).children(\n${n.children.map((c) => view(c, depth + 1)).join("\n")}\n${pad}),`
	}
	const body = view(tree, 1).replace(/,$/u, "")
	return `import type { Html } from "effect/ui/html"
import * as stylex from ${JSON.stringify(stylexPackage)}
import { sx } from "./ui/uicontext/components/Sx.ts"

// ${title.replaceAll("\n", " ")}. Each layer keeps its name as a style; token colors read the file's
// custom properties, falling back to their values.

const styles = stylex.create({
${entries.join("\n")}
})

export const ${name} = <M>(h: Html.H<M>) =>
${body.replace(/^\t/u, "\t")}
`
}

