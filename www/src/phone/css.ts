// A native view's style props as CSS: React Native's flexbox defaults (a column, no shrinking,
// stretched), its start and end sides as logical properties (so `dir="rtl"` flips it as the phone
// would), and its shadow, transform and line clamp. The build's drawings (scripts/phones/render.ts)
// and the live phone (./fabric.ts) both use it, so the two match.

export type Props = Readonly<Record<string, unknown>>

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

export const px = (v: unknown) => (typeof v === "number" ? `${Math.round(v * 100) / 100}px` : String(v))

const rgba = (color: string, opacity: number) => {
	if (!color.startsWith("#")) return color
	const hex = color.length === 4 ? [...color.slice(1)].map((c) => c + c).join("") : color.slice(1, 7)
	const n = Number.parseInt(hex, 16)
	return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${opacity})`
}

/** A color as native reads it, 0xAARRGGBB, back to CSS; a string passes through. */
export const argb = (c: unknown) => {
	if (typeof c !== "number") return typeof c === "string" ? c : "transparent"
	const n = c >>> 0
	return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.round((((n >>> 24) & 255) / 255) * 1000) / 1000})`
}

/** A linear gradient as native reads it (Css.backgroundImage's output) back to CSS. */
const gradient = (g: { readonly direction?: { readonly type: string; readonly value: number | string }; readonly colorStops?: ReadonlyArray<{ readonly color: unknown; readonly position: unknown }> }) => {
	const d = g.direction === undefined ? "" : g.direction.type === "angle" ? `${g.direction.value}deg, ` : `${g.direction.value}, `
	const stops = (g.colorStops ?? []).map((s) => `${argb(s.color)}${s.position === null || s.position === undefined ? "" : ` ${typeof s.position === "number" ? `${s.position}px` : s.position}`}`)
	return `linear-gradient(${d}${stops.join(", ")})`
}

/** The system font of the platform the frame shows (Phone.ts sets `--native-sans`), else Apple's. */
export const sans = "var(--native-sans,-apple-system,BlinkMacSystemFont,system-ui,sans-serif)"

/** What a view is before its style: React Native's flexbox defaults. */
export const flexDefaults = "display:flex;flex-direction:column;position:relative;box-sizing:border-box;min-width:0;min-height:0;flex-shrink:0;align-items:stretch"

/**
 * React Native's style keys as CSS declarations, with its flexbox defaults first when `flex`.
 * A drawing leaves out `scale`, the moment a press shrinks a button; the live phone keeps it.
 */
export const css = (p: Props, flex: boolean, scale = false): string => {
	const out: Array<string> = flex ? [flexDefaults] : []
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
		} else if ((k === "backgroundImage" || k === "experimental_backgroundImage") && Array.isArray(v) && v.length > 0) {
			out.push(`background-image:${v.map(gradient).join(",")}`)
		} else if (k === "transform" && Array.isArray(v)) {
			const parts = v.flatMap((t: Record<string, unknown>) =>
				Object.entries(t).flatMap(([fn, value]) =>
					fn === "scale" && !scale ? [] : [`${fn}(${typeof value === "number" && fn.startsWith("translate") ? `${value}px` : value})`]))
			if (parts.length > 0) out.push(`transform:${parts.join(" ")}`)
		}
	}
	return out.join(";")
}

/** A text's line clamp, from `numberOfLines`. */
export const lines = (p: Props) =>
	p["numberOfLines"] === 1
		? ";white-space:nowrap;overflow:hidden;text-overflow:ellipsis"
		: typeof p["numberOfLines"] === "number" && p["numberOfLines"] > 0
		? `;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${p["numberOfLines"]};overflow:hidden`
		: ""

/** How a text block sits in a flex row or column before its own style. */
export const textBlock = `flex-shrink:0;min-width:0;white-space:pre-wrap;overflow-wrap:anywhere;font-family:${sans}`

/** The tint a picture shows while it loads, or where the preview has no picture to fetch. */
export const pictureTint = "linear-gradient(135deg,rgba(127,127,127,.28),rgba(127,127,127,.12))"
