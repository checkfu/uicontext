import type * as Native from "@effect/ui-native/Native"
import { initials } from "../domain/Format.ts"
import { Glyph } from "../domain/Glyph.ts"
import { iconPaths, PathIcon } from "./Icon.ts"
import { themed, themeOf } from "./Theme.ts"

export { Glyph }

// Glyphs on a phone: the browser's small marks for status, priority, color and people, drawn from
// the same data. A ring and bars are named for a screen reader; a swatch and a character are
// decoration beside their label.
//
//   GlyphView(h, { _tag: "Ring", color: t.status.progress, progress: 0.5, label: "In progress" })

const MARKS = {
	check: "M4.4 7.2l1.8 1.8 3.4-3.6",
	cross: "M5 5l4 4M9 5l-4 4",
	arrow: "M4.5 7h5M7.5 5l2 2-2 2",
	slash: "M4.6 5.9h4.8M4.6 8.1h4.8",
	swap: "M4.3 7h5.4M5.7 5.5 4.2 7l1.5 1.5M8.3 5.5 9.8 7 8.3 8.5",
} as const

/** The figure inside no one's dashed circle, on a 14-unit grid. */
const NO_ONE = "M7 3.8a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4zM4.2 10.3c.6-1.4 1.6-2.1 2.8-2.1s2.2.7 2.8 2.1"

const TEXT_ICONS = {
	lock: "M5 7V5a3 3 0 0 1 6 0v2M4 7h8v6H4z",
	mail: "M2.5 4h11v8h-11zm0 0L8 8.5 13.5 4",
	chat: "M3 3.5h10v7H7.5L4.5 13v-2.5H3z",
	form: "M4 2.5h8v11H4zM6 5.5h4M6 8h4M6 10.5h2",
	phone: "M4.5 2.5h2l1 3-1.5 1a7 7 0 0 0 3.5 3.5l1-1.5 3 1v2a1.5 1.5 0 0 1-1.5 1.5A10 10 0 0 1 3 4a1.5 1.5 0 0 1 1.5-1.5Z",
} as const

const HUES = [215, 255, 330, 15, 38, 150, 185, 280]

const styles = themed((t) => ({
	box: { width: 14, height: 14, flexShrink: 0, alignItems: "center", justifyContent: "center" },
	ring: { position: "absolute", width: 13.5, height: 13.5, borderRadius: t.corner.pill, borderWidth: 1.5 },
	fill: { position: "absolute", width: 13.5, height: 13.5, borderRadius: t.corner.pill },
	layer: { position: "absolute", top: 0, start: 0 },
	bars: { width: 14, height: 14, flexShrink: 0, flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 1.2, paddingBottom: t.space.xxs },
	bar: { width: 2.4, borderRadius: t.corner.pill },
	dash: { width: 2, height: 1.2, borderRadius: t.corner.pill, marginBottom: 4.4, backgroundColor: t.color.faint },
	// fixed shape: an icon
	alert: { width: 12, height: 12, borderRadius: 3, alignItems: "center", justifyContent: "center", backgroundColor: t.color.warning },
	swatch: { width: 8, height: 8, margin: 3, borderRadius: t.corner.pill, flexShrink: 0 },
	text: { width: 14, flexShrink: 0, textAlign: "center", fontSize: t.font.sm, color: t.color.faint },
	face: { flexShrink: 0, alignItems: "center", justifyContent: "center", overflow: "hidden" },
	agent: { backgroundColor: t.color.raised, borderWidth: t.stroke.hairline, borderColor: t.color.lineStrong },
	initials: { fontWeight: t.weight.semibold },
	presence: { position: "absolute", end: -2, bottom: -2, width: 8, height: 8, borderRadius: t.corner.pill, borderWidth: 2, borderColor: t.color.overlay },
} as const))

// the arc of a ring's progress, from twelve o'clock, on the 14-unit grid
const arc = (progress: number) => {
	const a = Math.min(progress, 0.999) * 2 * Math.PI
	const x = (7 + 3.5 * Math.sin(a)).toFixed(2)
	const y = (7 - 3.5 * Math.cos(a)).toFixed(2)
	return `M7 3.5A3.5 3.5 0 ${a > Math.PI ? 1 : 0} 1 ${x} ${y}`
}

const named = <M>(h: Native.H<M>, style: Native.ViewStyle | undefined, label: string) =>
	h.view.style(style ?? {}).prop("role", "img").prop("accessibilityLabel", label)

/** Any glyph, at `size` points for a person; the others are 14. */
export const GlyphView = <M>(h: Native.H<M>, glyph: Glyph, size = 16) => {
	const t = themeOf(h)
	const s = styles(t)
	switch (glyph._tag) {
		case "Ring": {
			const full = glyph.progress >= 1
			return named(h, s.box, glyph.label).children(
				full
					? h.view.style({ ...s.fill, backgroundColor: glyph.color })
					: h.view.style({ ...s.ring, borderColor: glyph.color, ...(glyph.dashed === true ? { borderStyle: "dashed" } : {}) }),
				!full && glyph.progress > 0 && h.view.style(s.layer).children(PathIcon(h, arc(glyph.progress), { viewBox: 14, size: 14, strokeWidth: 3, color: glyph.color })),
				glyph.mark !== undefined &&
					h.view.style(s.layer).children(PathIcon(h, MARKS[glyph.mark], { viewBox: 14, size: 14, strokeWidth: 1.4, color: full ? t.color.panel : glyph.color })),
			)
		}
		case "Bars":
			if (glyph.alert === true) {
				return named(h, s.box, glyph.label).children(
					h.view.style(s.alert).children(PathIcon(h, "M7 3.8v4.1M7 10.1v.1", { viewBox: 14, size: 14, strokeWidth: 1.6, color: t.color.panel })),
				)
			}
			return named(h, s.bars, glyph.label).children(
				[0, 1, 2].map((i) =>
					glyph.level <= 0
						? h.view.key(String(i)).style(s.dash)
						: h.view.key(String(i)).style({ ...s.bar, height: 3 + i * 3, backgroundColor: i < glyph.level ? t.color.fg : t.color.lineStrong }),
				),
			)
		case "Person": {
			let hash = 0
			for (let i = 0; i < glyph.id.length; i++) hash = (hash * 31 + glyph.id.charCodeAt(i)) >>> 0
			const hue = HUES[hash % HUES.length]
			const dark = t.scheme === "dark"
			const square = glyph.agent || glyph.app === true
			const face = h.view
				.style({
					...s.face,
					width: size,
					height: size,
					borderRadius: square ? Math.round(size * 0.3) : size,
					...(glyph.agent ? s.agent : { backgroundColor: dark ? `hsl(${hue}, 30%, 22%)` : `hsl(${hue}, 70%, 93%)` }),
				})
				.children(
					glyph.agent
						? PathIcon(h, iconPaths.spark, { size: size * 0.7, color: t.color.fg })
						: h.text
								.style({ ...s.initials, fontSize: Math.max(8, size * 0.42), color: dark ? `hsl(${hue}, 70%, 82%)` : `hsl(${hue}, 45%, 30%)` })
								.prop("importantForAccessibility", "no")
								// sized to the face: a larger reader text size would spill it past the circle
								.prop("allowFontScaling", false)
								.children(initials(glyph.name)),
				)
			const presence = glyph.presence
			return named(h, undefined, presence === undefined ? glyph.name : `${glyph.name}, ${presence}`).children(
				face,
				presence !== undefined &&
					h.view.style({
						...s.presence,
						backgroundColor: presence === "active" ? t.color.success : presence === "dnd" ? t.color.danger : t.color.overlay,
						...(presence === "away" ? { borderColor: t.color.faint } : presence === "offline" ? { borderColor: t.color.lineStrong } : {}),
					}),
			)
		}
		case "NoOne":
			return NoOne(h, glyph.label, size)
		case "Swatch":
			return h.view.style({ ...s.swatch, backgroundColor: glyph.color }).prop("importantForAccessibility", "no")
		case "Text":
			return glyph.icon !== undefined
				? PathIcon(h, TEXT_ICONS[glyph.icon], { viewBox: 16, size: 14, color: t.color.faint })
				: h.text.style(s.text).prop("importantForAccessibility", "no").children(glyph.text)
	}
}

/** No one: a dashed circle with a figure in it, where a person's avatar would be (no assignee, no lead). */
export const NoOne = <M>(h: Native.H<M>, label: string, size = 14) => {
	const t = themeOf(h)
	const s = styles(t)
	return named(h, { ...s.box, width: size, height: size }, label).children(
		h.view.style({ ...s.ring, width: size - 1, height: size - 1, borderWidth: 1, borderStyle: "dashed", borderColor: t.color.faint }),
		h.view.style(s.layer).children(PathIcon(h, NO_ONE, { viewBox: 14, size, fill: t.color.faint })),
	)
}
