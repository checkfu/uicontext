import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { color, corner, font, motion, space, stroke, tracking, weight } from "./tokens.stylex.ts"

// ThumbnailTile: a file, a photo or a design as a small card: its picture, or its type when there's
// no picture, then its name and a quieter line ("2.4 MB · PDF"). A long name keeps its end, so
// "Quarterly-report-final-v3.pdf" doesn't lose ".pdf". As a link or a button the whole tile is the
// target; `selected` marks it chosen, as in a file picker; `action` puts a menu button in the corner.
//
//   ThumbnailTile(h, { name: "Floor plan.pdf", meta: "1.2 MB", href: "/files/42" })
//   ThumbnailTile(h, { name: "Hero.png", image: { src: url, alt: "" }, onPress: Msg.Opened({ id }), selected: true })

const shape = stylex.create({ ratio: (ratio: string) => ({ aspectRatio: ratio }) })

const styles = stylex.create({
	tile: {
		position: "relative",
		display: "grid",
		gridTemplateRows: "auto auto",
		inlineSize: "100%",
		boxSizing: "border-box",
		gap: space.sm,
		minInlineSize: 0,
		margin: 0,
		padding: space.xs,
		paddingBlockEnd: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		textAlign: "start",
		textDecoration: "none",
	},
	target: {
		cursor: "pointer",
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform, border-color",
		transitionDuration: motion.fast,
	},
	selected: { borderColor: color.accent, boxShadow: `0 0 0 1px ${color.accent}`, backgroundColor: `color-mix(in srgb, ${color.accent} 6%, ${color.panel})` },
	frame: {
		position: "relative",
		display: "grid",
		placeItems: "center",
		overflow: "hidden",
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.app,
	},
	image: { position: "absolute", inset: 0, inlineSize: "100%", blockSize: "100%", },
	cover: { objectFit: "cover" },
	contain: { objectFit: "contain" },
	type: {
		paddingBlock: space.xxs,
		paddingInline: space.sm,
		borderRadius: corner.tag,
		backgroundColor: color.panel,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		fontSize: font.xs,
		fontWeight: weight.semibold,
		letterSpacing: tracking.caps,
		color: color.muted,
		textTransform: "uppercase",
	},
	text: { display: "grid", gap: space.xxs, minInlineSize: 0, paddingInline: space.xs },
	name: { display: "flex", minInlineSize: 0, fontSize: font.sm, fontWeight: weight.medium, whiteSpace: "nowrap" },
	head: { overflow: "hidden", textOverflow: "ellipsis", minInlineSize: 0 },
	tail: { flexShrink: 0 },
	meta: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	check: {
		position: "absolute",
		insetBlockStart: space.sm,
		insetInlineStart: space.sm,
		display: "grid",
		placeItems: "center",
		inlineSize: 20,
		blockSize: 20,
		borderRadius: corner.pill,
		backgroundColor: color.accent,
		color: color.accentFg,
		boxShadow: `0 0 0 2px ${color.panel}`,
	},
	wrap: { position: "relative", minInlineSize: 0 },
	corner: { position: "absolute", insetBlockStart: space.sm, insetInlineEnd: space.sm, zIndex: 1 },
})

export interface ThumbnailTileOptions<M> {
	/** The file's or item's name: "Quarterly report.pdf". */
	readonly name: string
	/** A quieter line under the name: "2.4 MB · Edited 2h ago". */
	readonly meta?: string | undefined
	/** Its picture. Leave `alt` empty when the name says it all. */
	readonly image?: { readonly src: string; readonly alt?: string } | undefined
	/** The word shown when there's no picture; the name's extension by default ("PDF"). */
	readonly type?: string | undefined
	/** The picture's shape, as CSS writes it; "4 / 3" by default. */
	readonly ratio?: string | undefined
	/** `cover` (the default) fills the frame; `contain` shows the whole picture, for logos and designs. */
	readonly fit?: "cover" | "contain" | undefined
	/** Makes the tile a link. */
	readonly href?: string | undefined
	/** Makes the tile a button. */
	readonly onPress?: M | undefined
	/** Chosen, as in a picker: a ring and a check. Pressing a tile with `onPress` toggles it. */
	readonly selected?: boolean | undefined
	/** A small control in the top corner, such as a More menu's button. It sits outside the tile's own target. */
	readonly action?: View.Content<M> | undefined
	readonly style?: Style | undefined
}

/** "Quarterly-report-final", ".pdf": a name split so its end stays when the start is cut. */
export const splitName = (name: string): readonly [string, string] => {
	const dot = name.lastIndexOf(".")
	const keep = dot > 0 && name.length - dot <= 6 ? Math.max(0, dot - 3) : Math.max(0, name.length - 4)
	return name.length <= 12 ? [name, ""] : [name.slice(0, keep), name.slice(keep)]
}

const extension = (name: string) => {
	const dot = name.lastIndexOf(".")
	return dot > 0 && name.length - dot <= 6 ? name.slice(dot + 1) : "File"
}

/** A file or picture as a small card: picture or type, name with its end kept, and a quieter line. */
export const ThumbnailTile = <M>(h: Html.H<M>, options: ThumbnailTileOptions<M>): View.Content<M> => {
	const [head, tail] = splitName(options.name)
	const pressable = options.href !== undefined || options.onPress !== undefined
	const inner = [
		h.span.attrs(sx(styles.frame, shape.ratio(options.ratio ?? "4 / 3"))).children(
			options.image === undefined
				? h.span.attrs({ "aria-hidden": "true", ...sx(styles.type) }).children(options.type ?? extension(options.name))
				: h.img.attrs({ src: options.image.src, alt: options.image.alt ?? "", loading: "lazy", decoding: "async", ...sx(styles.image, styles[options.fit ?? "cover"]) }),
			options.selected === true
				? h.span.attrs({ "aria-hidden": "true", ...sx(styles.check) }).children(
					h.svg.attrs({ width: "12", height: "12", viewBox: "0 0 16 16", fill: "none" }).children(
						h.path.attrs({ d: "M3.5 8.5l3 3 6-7", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round", "stroke-linejoin": "round" }),
					),
				)
				: null,
		),
		h.span.attrs(sx(styles.text)).children(
			h.span.attrs({ title: options.name, dir: "auto", ...sx(styles.name) }).children(
				h.span.attrs(sx(styles.head)).children(head),
				tail === "" ? null : h.span.attrs(sx(styles.tail)).children(tail),
			),
			options.meta === undefined ? null : h.span.attrs({ dir: "auto", ...sx(styles.meta) }).children(options.meta),
		),
	]
	const look = sx(styles.tile, pressable && styles.target, options.selected && styles.selected, options.style)
	const tile = options.href !== undefined
		? h.a.attrs({ href: options.href, ...look }).children(...inner)
		: options.onPress !== undefined
		? h.button.attrs({ type: "button", ...(options.selected === undefined ? {} : { "aria-pressed": options.selected ? "true" : "false" }), ...look }).on("click", options.onPress).children(...inner)
		: h.figure.attrs(look).children(...inner)
	return options.action === undefined ? tile : h.div.attrs(sx(styles.wrap)).children(tile, h.div.attrs(sx(styles.corner)).children(options.action))
}
