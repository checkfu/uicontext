import type { Locator } from "effect/ui/testing"

// Draws a native view's TestHost tree as static HTML: React Native's flexbox defaults as CSS, its
// start and end sides as logical properties (so `dir="rtl"` flips it as the phone would), and the
// few platform views a piece uses (switch, text input, modal, icon) drawn by hand. An approximation:
// the platform's own controls, fonts and pictures differ.

type Props = Readonly<Record<string, unknown>>

const lengths: Readonly<Record<string, string>> = {
	width: "width", height: "height", minWidth: "min-width", minHeight: "min-height", maxWidth: "max-width", maxHeight: "max-height",
	gap: "gap", rowGap: "row-gap", columnGap: "column-gap",
	inset: "inset", top: "top", bottom: "bottom", left: "left", right: "right", start: "inset-inline-start", end: "inset-inline-end",
	padding: "padding", paddingTop: "padding-top", paddingBottom: "padding-bottom", paddingLeft: "padding-left", paddingRight: "padding-right",
	paddingStart: "padding-inline-start", paddingEnd: "padding-inline-end", paddingHorizontal: "padding-inline", paddingVertical: "padding-block",
	margin: "margin", marginTop: "margin-top", marginBottom: "margin-bottom", marginLeft: "margin-left", marginRight: "margin-right",
	marginStart: "margin-inline-start", marginEnd: "margin-inline-end", marginHorizontal: "margin-inline", marginVertical: "margin-block",
	borderRadius: "border-radius", borderTopLeftRadius: "border-top-left-radius", borderTopRightRadius: "border-top-right-radius",
	borderBottomLeftRadius: "border-bottom-left-radius", borderBottomRightRadius: "border-bottom-right-radius",
	borderTopStartRadius: "border-start-start-radius", borderTopEndRadius: "border-start-end-radius",
	borderBottomStartRadius: "border-end-start-radius", borderBottomEndRadius: "border-end-end-radius",
	fontSize: "font-size", lineHeight: "line-height", letterSpacing: "letter-spacing", flexBasis: "flex-basis",
}
const borders: Readonly<Record<string, string>> = {
	borderWidth: "border", borderTopWidth: "border-top", borderBottomWidth: "border-bottom", borderLeftWidth: "border-left",
	borderRightWidth: "border-right", borderStartWidth: "border-inline-start", borderEndWidth: "border-inline-end",
}
const sideColors: Readonly<Record<string, string>> = {
	borderTopColor: "border-top-color", borderBottomColor: "border-bottom-color", borderStartColor: "border-inline-start-color", borderEndColor: "border-inline-end-color",
}
const plain: Readonly<Record<string, string>> = {
	flexDirection: "flex-direction", alignItems: "align-items", alignSelf: "align-self", alignContent: "align-content", justifyContent: "justify-content",
	flexWrap: "flex-wrap", flexGrow: "flex-grow", flexShrink: "flex-shrink", position: "position", overflow: "overflow", opacity: "opacity",
	backgroundColor: "background-color", borderColor: "border-color", color: "color", fontWeight: "font-weight", fontStyle: "font-style",
	textAlign: "text-align", textTransform: "text-transform", zIndex: "z-index", aspectRatio: "aspect-ratio", display: "display",
	textDecorationLine: "text-decoration-line", textDecorationColor: "text-decoration-color",
}

const px = (v: unknown) => (typeof v === "number" ? `${Math.round(v * 100) / 100}px` : String(v))
const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;")

const rgba = (color: string, opacity: number) => {
	if (!color.startsWith("#")) return color
	const hex = color.length === 4 ? [...color.slice(1)].map((c) => c + c).join("") : color.slice(1, 7)
	const n = Number.parseInt(hex, 16)
	return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${opacity})`
}

const sans = "-apple-system,BlinkMacSystemFont,system-ui,sans-serif"

/** React Native's style keys as CSS declarations. */
const css = (p: Props, flex: boolean): string => {
	const out: Array<string> = flex
		? ["display:flex", "flex-direction:column", "position:relative", "box-sizing:border-box", "min-width:0", "min-height:0", "flex-shrink:0", "align-items:stretch"]
		: []
	for (const [k, v] of Object.entries(p)) {
		if (v === undefined || v === null) continue
		if (k in lengths) out.push(`${lengths[k]}:${px(v)}`)
		else if (k in borders) out.push(`${borders[k]}-width:${px(v)}`, `${borders[k]}-style:${p["borderStyle"] ?? "solid"}`)
		else if (k in sideColors) out.push(`${sideColors[k]}:${v}`)
		else if (k in plain) out.push(`${plain[k]}:${v}`)
		else if (k === "flex" && typeof v === "number" && v > 0) out.push(`flex:${v} 1 0%`)
		else if (k === "fontFamily") out.push(`font-family:${v},${sans}`)
		else if (k === "fontVariant" && Array.isArray(v) && v.includes("tabular-nums")) out.push("font-variant-numeric:tabular-nums")
		else if (k === "shadowColor" && typeof v === "string") {
			const opacity = typeof p["shadowOpacity"] === "number" ? p["shadowOpacity"] : 0
			const radius = typeof p["shadowRadius"] === "number" ? p["shadowRadius"] : 0
			const y = (p["shadowOffset"] as { readonly height?: number } | undefined)?.height ?? 0
			if (opacity > 0) out.push(`box-shadow:0 ${y}px ${radius * 2}px ${rgba(v, opacity)}`)
		} else if (k === "transform" && Array.isArray(v)) {
			const parts = v.flatMap((t: Record<string, unknown>) =>
				Object.entries(t).flatMap(([fn, value]) => (fn === "scale" ? [] : [`${fn}(${typeof value === "number" && fn.startsWith("translate") ? `${value}px` : value})`])))
			if (parts.length > 0) out.push(`transform:${parts.join(" ")}`)
		}
	}
	return out.join(";")
}

const lines = (p: Props) =>
	p["numberOfLines"] === 1
		? ";white-space:nowrap;overflow:hidden;text-overflow:ellipsis"
		: typeof p["numberOfLines"] === "number"
		? `;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${p["numberOfLines"]};overflow:hidden`
		: ""

const hidden = (p: Props) => p["display"] === "none" || p["visible"] === false

/** One node and what's under it. `inText` is true inside a text, where React Native nests spans. */
const draw = (node: Locator.Node, inText: boolean, layers: Array<string>): string => {
	if (node.tag === undefined) {
		if (node.text !== undefined) return esc(node.text)
		return (node.children ?? []).map((c) => draw(c, inText, layers)).join("")
	}
	const p = (node.props ?? {}) as Props
	if (hidden(p)) return ""
	const kids = (text = inText) => (node.children ?? []).map((c) => draw(c, text, layers)).join("")
	switch (node.tag) {
		case "text":
			return inText
				? `<span style="${css(p, false)}">${kids(true)}</span>`
				: `<div style="flex-shrink:0;min-width:0;white-space:pre-wrap;overflow-wrap:anywhere;font-family:${sans};${css(p, false)}${lines(p)}">${kids(true)}</div>`
		case "input": {
			const value = String(p["value"] ?? "")
			const shown = value === "" ? String(p["placeholder"] ?? "") : p["secureTextEntry"] === true ? "•".repeat(value.length) : value
			const color = value === "" ? p["placeholderTextColor"] : p["color"]
			return `<div style="${css(p, true)};justify-content:${p["multiline"] === true ? "flex-start" : "center"};font-family:${sans};color:${color ?? "inherit"};white-space:pre-wrap;overflow:hidden">${esc(shown)}</div>`
		}
		case "switch": {
			const on = p["value"] === true
			const track = p["trackColor"] as { readonly true?: string; readonly false?: string } | undefined
			const off = p["disabled"] === true ? ";opacity:.5" : ""
			return `<div style="width:51px;height:31px;border-radius:16px;flex-shrink:0;position:relative;background:${on ? track?.true : track?.false}${off}"><div style="position:absolute;top:2px;${on ? "inset-inline-end" : "inset-inline-start"}:2px;width:27px;height:27px;border-radius:14px;background:${p["thumbColor"] ?? "#fff"};box-shadow:0 2px 6px rgba(0,0,0,.2)"></div></div>`
		}
		// a modal covers the whole screen, over everything, wherever it's drawn from
		case "modal":
			layers.push(`<div style="position:absolute;inset:0;display:flex;flex-direction:column;z-index:10">${kids()}</div>`)
			return ""
		case "safeArea":
			// the screen's insets are the frame's; the safe area adds the home bar's at the bottom
			return `<div style="${css(p, true)};padding-bottom:20px">${kids()}</div>`
		case "scroll": {
			const row = p["horizontal"] === true ? ";flex-direction:row" : ""
			const content = (p["contentContainerStyle"] ?? {}) as Props
			return `<div style="${css(p, true)};overflow:hidden"><div style="${css(content, true)}${row}">${kids()}</div></div>`
		}
		case "svgIcon": {
			const w = Number(p["vbWidth"] ?? 24)
			const h = Number(p["vbHeight"] ?? w)
			return `<svg viewBox="${Number(p["minX"] ?? 0)} ${Number(p["minY"] ?? 0)} ${w} ${h}" style="${css(p, false)};flex-shrink:0;display:block" stroke-linecap="round" stroke-linejoin="round">${kids()}</svg>`
		}
		case "svgPath":
			return `<path d="${esc(String(p["d"] ?? ""))}" fill="${p["fill"] ?? "none"}" stroke="${p["stroke"] ?? "none"}" stroke-width="${p["strokeWidth"] ?? 1}"${p["fillOpacity"] === undefined ? "" : ` fill-opacity="${p["fillOpacity"]}"`}${Array.isArray(p["strokeDasharray"]) ? ` stroke-dasharray="${p["strokeDasharray"].join(" ")}"` : ""}/>`
		// a picture isn't fetched: the avatar keeps its initials, and other pictures are a tinted block
		case "avatarImage":
			return ""
		case "image":
			return `<div style="${css(p, true)};background:linear-gradient(135deg,rgba(127,127,127,.28),rgba(127,127,127,.12))"></div>`
		default:
			return `<div style="${css(p, true)}">${kids()}</div>`
	}
}

/**
 * The screen's HTML: what `root` draws, under the status bar's inset, on the app's canvas. A phone
 * on its side hides the status bar: pass `top: 0`.
 */
export const screen = (root: Locator.Node, canvas: string, ink: string, top = 47) => {
	const layers: Array<string> = []
	// the app fills the screen, as its root view does on a phone
	const body = draw({ ...root, props: { ...root.props, flex: 1 } }, false, layers)
	return `<div style="position:absolute;inset:0;display:flex;flex-direction:column;padding-top:${top}px;background:${canvas};color:${ink};font:14px/1.4 ${sans};text-align:start;overflow:hidden">${body}${layers.join("")}</div>`
}
