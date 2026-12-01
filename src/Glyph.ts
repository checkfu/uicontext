import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "./Sx.ts"
import { color, font, radius } from "./tokens.stylex.ts"

const styles = stylex.create({
	icon: { flexShrink: 0 },
	avatar: {
		display: "inline-flex",
		flexShrink: 0,
		alignItems: "center",
		justifyContent: "center",
		fontWeight: 600,
		letterSpacing: "0.01em",
		boxShadow: `inset 0 0 0 1px light-dark(rgb(24 24 27 / 0.08), rgb(255 255 255 / 0.08))`,
		userSelect: "none",
	},
	swatch: { flexShrink: 0, width: 8, height: 8, margin: 3, borderRadius: radius.full },
	text: { flexShrink: 0, width: 14, textAlign: "center", fontSize: font.sm, color: color.faint },
	mark: {
		display: "inline-flex",
		flexShrink: 0,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: radius.md,
		backgroundColor: color.accent,
		color: color.accentFg,
		fontWeight: 700,
	},
})

/**
 * Small 14px marks that say a lot: how far along something is, how much it matters, who owns it.
 * They're data, so a list of options can carry its marks through a component's props, and an app
 * maps its own values onto them (an issue's status onto a ring, its priority onto bars).
 */
export const Glyph = Schema.Union([
	/** progress around a ring: 0 is an empty ring, 1 is full; `mark` stamps a full one */
	Schema.TaggedStruct("Ring", {
		color: Schema.String,
		progress: Schema.Number,
		dashed: Schema.optional(Schema.Boolean),
		mark: Schema.optional(Schema.Literals(["check", "cross", "arrow"])),
		label: Schema.String,
	}),
	/** a level from 0 to 3, as signal bars; `alert` replaces them with a filled warning square */
	Schema.TaggedStruct("Bars", { level: Schema.Int, alert: Schema.optional(Schema.Boolean), label: Schema.String }),
	/** a person or an agent */
	Schema.TaggedStruct("Person", { id: Schema.String, name: Schema.String, agent: Schema.Boolean }),
	/** a colored dot, as a label's */
	Schema.TaggedStruct("Swatch", { color: Schema.String }),
	/** one character, as an icon */
	Schema.TaggedStruct("Text", { text: Schema.String }),
])
export type Glyph = typeof Glyph.Type

const svg = <M>(h: Html.H<M>, label: string) =>
	h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 14 14", role: "img", "aria-label": label, ...sx(styles.icon) })

const MARKS = {
	check: "M4.4 7.2l1.8 1.8 3.4-3.6",
	cross: "M5 5l4 4M9 5l-4 4",
	arrow: "M4.5 7h5M7.5 5l2 2-2 2",
} as const

export const Ring = <M>(h: Html.H<M>, ring: Extract<Glyph, { _tag: "Ring" }>) => {
	const { color: tone, progress, dashed, mark, label } = ring
	if (progress >= 1) {
		return svg(h, label).children(
			h.circle.attrs({ cx: "7", cy: "7", r: "6.75", fill: tone }),
			mark !== undefined &&
				h.path.attrs({
					d: MARKS[mark],
					stroke: color.panel,
					"stroke-width": "1.5",
					fill: "none",
					"stroke-linecap": "round",
					"stroke-linejoin": "round",
				}),
		)
	}
	const length = 2 * Math.PI * 3.5
	return svg(h, label).children(
		h.circle.attrs({
			cx: "7",
			cy: "7",
			r: "6",
			fill: "none",
			stroke: tone,
			"stroke-width": "1.5",
			"stroke-dasharray": dashed === true ? "1.4 1.6" : undefined,
		}),
		progress > 0 &&
			h.circle.attrs({
				cx: "7",
				cy: "7",
				r: "3.5",
				fill: "none",
				stroke: tone,
				"stroke-width": "3",
				"stroke-dasharray": `${length * progress} ${length}`,
				transform: "rotate(-90 7 7)",
			}),
		mark !== undefined &&
			h.path.attrs({
				d: MARKS[mark],
				stroke: tone,
				"stroke-width": "1.3",
				fill: "none",
				"stroke-linecap": "round",
				"stroke-linejoin": "round",
			}),
	)
}

export const Bars = <M>(h: Html.H<M>, bars: Extract<Glyph, { _tag: "Bars" }>) => {
	if (bars.alert === true) {
		return svg(h, bars.label).children(
			h.rect.attrs({ x: "1", y: "1", width: "12", height: "12", rx: "3", fill: color.warning }),
			h.path.attrs({
				d: "M7 3.8v4.1M7 10.1v.1",
				stroke: color.panel,
				"stroke-width": "1.6",
				"stroke-linecap": "round",
			}),
		)
	}
	if (bars.level <= 0) {
		return svg(h, bars.label).children(
			...[2.5, 6, 9.5].map((x) =>
				h.rect.attrs({ x: String(x), y: "6.4", width: "2", height: "1.2", rx: "0.6", fill: color.faint }),
			),
		)
	}
	return svg(h, bars.label).children(
		...[0, 1, 2].map((i) =>
			h.rect.attrs({
				x: String(2 + i * 3.6),
				y: String(9 - i * 3),
				width: "2.4",
				height: String(3 + i * 3),
				rx: "0.8",
				fill: i < bars.level ? color.fg : color.lineStrong,
			}),
		),
	)
}

const HUES = [215, 255, 330, 15, 38, 150, 185, 280]

/** Initials on a hue fixed by the id. An agent is a rounded square with a spark instead. */
export const Avatar = <M>(
	h: Html.H<M>,
	who: { readonly id: string; readonly name: string; readonly agent?: boolean },
	size = 18,
) => {
	let hash = 0
	for (let i = 0; i < who.id.length; i++) hash = (hash * 31 + who.id.charCodeAt(i)) >>> 0
	const agent = who.agent === true
	const initials = who.name
		.split(/\s+/u)
		.map((w) => w[0] ?? "")
		.join("")
		.slice(0, 2)
		.toUpperCase()
	return h.span
		.attrs({
			title: who.name,
			class: sx(styles.avatar).class,
			style: [
				`width:${size}px`,
				`height:${size}px`,
				`font-size:${Math.max(8, size * 0.42)}px`,
				`border-radius:${agent ? size * 0.28 : size}px`,
				// a pale tint with ink of the same hue: people stay distinguishable without loud discs
				agent
					? `background:color-mix(in srgb, ${color.agent} 12%, ${color.panel});color:${color.agent}`
					: `background:light-dark(hsl(${HUES[hash % HUES.length]} 70% 93%), hsl(${HUES[hash % HUES.length]} 30% 22%));color:light-dark(hsl(${HUES[hash % HUES.length]} 45% 30%), hsl(${HUES[hash % HUES.length]} 70% 82%))`,
			].join(";"),
		})
		.children(agent ? "✦" : initials)
}

/** Any glyph. */
export const GlyphView = <M>(h: Html.H<M>, glyph: Glyph, size = 16) =>
	glyph._tag === "Ring"
		? Ring(h, glyph)
		: glyph._tag === "Bars"
			? Bars(h, glyph)
			: glyph._tag === "Person"
				? Avatar(h, glyph, size)
				: glyph._tag === "Swatch"
					? h.span.attrs({ class: sx(styles.swatch).class, style: `background:${glyph.color}` })
					: h.span.attrs(sx(styles.text)).children(glyph.text)

/** An app's mark: one letter on the accent. */
export const Mark = <M>(h: Html.H<M>, letter: string, size = 18) =>
	h.span
		.attrs({ class: sx(styles.mark).class, style: `width:${size}px;height:${size}px;font-size:${size * 0.62}px` })
		.children(letter)
