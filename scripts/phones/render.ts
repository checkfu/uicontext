import type { Locator } from "effect/ui/testing"
import { css, lines, pictureTint, type Props, resting, sans, textBlock } from "../../www/src/phone/css.ts"

// Draws a native view's TestHost tree as static HTML: its styles as the live phone draws them
// (www/src/phone/css.ts), and the few platform views a piece uses (switch, text input, modal, icon)
// drawn by hand. It is the first paint, until the page runs the same screen live; the frame's
// platform sets its insets and font (www/src/Phone.ts).

const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;")

const hidden = (p: Props) => p["display"] === "none" || p["visible"] === false

/** One node and what's under it. `inText` is true inside a text, where React Native nests spans. */
const draw = (node: Locator.Node, inText: boolean, layers: Array<string>): string => {
	if (node.tag === undefined) {
		if (node.text !== undefined) return esc(node.text)
		return (node.children ?? []).map((c) => draw(c, inText, layers)).join("")
	}
	const p = resting((node.props ?? {}) as Props)
	if (hidden(p)) return ""
	const kids = (text = inText) => (node.children ?? []).map((c) => draw(c, text, layers)).join("")
	switch (node.tag) {
		case "text":
			return inText
				? `<span style="${css(p, false)}">${kids(true)}</span>`
				: `<div style="${textBlock};${css(p, false)}${lines(p)}">${kids(true)}</div>`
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
			return `<div style="${css(p, true)};padding-bottom:var(--native-bottom,34px)">${kids()}</div>`
		case "scroll": {
			const row = p["horizontal"] === true ? ";flex-direction:row" : ""
			const content = (p["contentContainerStyle"] ?? {}) as Props
			return `<div style="${css(p, true)};overflow:hidden"><div style="${css(content, true)}${row}">${kids()}</div></div>`
		}
		case "svgIcon": {
			const w = Number(p["vbWidth"] ?? 24)
			const h = Number(p["vbHeight"] ?? w)
			return `<svg viewBox="${Number(p["minX"] ?? 0)} ${Number(p["minY"] ?? 0)} ${w} ${h}"${p["meetOrSlice"] === 1 ? ` preserveAspectRatio="xMidYMid slice"` : ""} style="${css(p, false)};flex-shrink:0;display:block" stroke-linecap="round" stroke-linejoin="round">${kids()}</svg>`
		}
		case "svgPath":
			return `<path d="${esc(String(p["d"] ?? ""))}" fill="${p["fill"] ?? "none"}" stroke="${p["stroke"] ?? "none"}" stroke-width="${p["strokeWidth"] ?? 1}"${p["fillOpacity"] === undefined ? "" : ` fill-opacity="${p["fillOpacity"]}"`}${p["strokeOpacity"] === undefined ? "" : ` stroke-opacity="${p["strokeOpacity"]}"`}${Array.isArray(p["strokeDasharray"]) ? ` stroke-dasharray="${p["strokeDasharray"].join(" ")}"` : ""}/>`
		// a picture isn't fetched: the avatar keeps its initials, and other pictures are a tinted block
		case "avatarImage":
			return ""
		case "image":
			return `<div style="${css(p, true)};background:${pictureTint}"></div>`
		// a view said to be disabled says so here too, as the live phone does: it's faded on purpose
		default:
			return `<div${(p["accessibilityState"] as Props | undefined)?.["disabled"] === true ? ` aria-disabled="true"` : ""} style="${css(p, true)}">${kids()}</div>`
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
	return `<div style="position:absolute;inset:0;display:flex;flex-direction:column;padding-top:${top === 0 ? "0" : `var(--native-top,${top}px)`};background:${canvas};color:${ink};font:14px/1.4 ${sans};text-align:start;overflow:hidden">${body}${layers.join("")}</div>`
}
