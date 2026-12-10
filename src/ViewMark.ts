import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { layoutIcon, type OptionTone, type SavedView, type ViewIcon, type ViewMark, OptionTone as Tones, ViewIcon as Icons } from "./domain/Record.ts"
import { layoutNames } from "./ViewToolbar.core.ts"
import { viewIconPaths } from "./icons/paths.ts"
import { ColorDot } from "./ColorDot.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels } from "./locale/labels.ts"
import { viewMarkLabels } from "./locale/en/viewMark.ts"
import { sx } from "./Sx.ts"
import { SwatchPicker } from "./SwatchPicker.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"

// View Mark: a saved view's icon and color, so its tab, a sidebar row and a list of views tell it
// apart at a glance. `ViewMarkGlyph` draws one: the icon in the view's color, or a dot when it has
// only a color. `ViewMarkPicker` changes one: the icons as a radio group, then the colors.
//
// `ViewList` lists saved views, each a link with its mark, who sees it and its layout: a page of
// every view.
//
//   ViewMarkGlyph(h, view)
//   ViewMarkPicker(h, { name: "mark", mark: markOf(view), onChange: (mark) => Msg.PickedMark({ view: view.id, mark }) })
//   ViewList(h, { label: "Issue views", views, hrefOf: (id) => viewHref(id) })

/** Each color as the theme draws it, so a mark follows the scheme and the theme. */
export const toneColor: Record<OptionTone, string> = {
	gray: color.neutral,
	red: color.danger,
	orange: color.warning,
	yellow: color.caution,
	green: color.success,
	blue: color.info,
	indigo: color.done,
	purple: color.agent,
}

const { t } = labels(viewMarkLabels)

const paint = stylex.create({ ink: (ink: string) => ({ color: ink }) })

const styles = stylex.create({
	glyph: { flexShrink: 0 },
	// a dot sits where an icon would, so names beside it line up
	dot: { marginInline: space.xxs },
	picker: { display: "grid", gap: space.md, padding: space.sm, minInlineSize: 0 },
	group: { margin: 0, padding: 0, borderWidth: 0, minInlineSize: 0 },
	legend: { padding: 0, marginBlockEnd: space.sm, fontSize: font.sm, fontWeight: weight.medium, color: color.muted },
	icons: { display: "grid", gridTemplateColumns: `repeat(6, ${density.control})`, gap: space.xxs },
	icon: {
		position: "relative",
		display: "inline-grid",
		placeItems: "center",
		inlineSize: density.control,
		blockSize: density.control,
		borderRadius: corner.control,
		color: color.muted,
		cursor: "pointer",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		// the highlight shows at once and fades out
		transitionProperty: "background-color",
		transitionDuration: { default: motion.hover, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "0s" } },
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":has(input:focus-visible)": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	chosen: { color: color.fg, backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	input: { position: "absolute", inset: 0, margin: 0, opacity: 0, cursor: "pointer" },
	none: { fontSize: font.sm, color: color.faint },
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)" },
	row: {
		// no lines between rows: an inset band that arrives at once and lingers as it leaves
		display: "flex", alignItems: "center", gap: space.md, minHeight: density.listRow, paddingInline: space.md, borderRadius: corner.control,
		color: color.fg, textDecoration: "none",
		backgroundColor: { default: "transparent", ":active": color.pressed, "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover, ":active": color.pressed } },
		transitionProperty: "background-color",
		transitionDuration: { default: motion.hover, "@media (hover: hover) and (pointer: fine)": { default: motion.hover, ":hover": "0s" } },
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focus})`,
	},
	lead: { display: "grid", placeItems: "center", inlineSize: space.xl, flexShrink: 0, color: color.muted },
	name: { flexGrow: 1, minWidth: 0, fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	meta: { flexShrink: 0, fontSize: font.meta, color: color.faint, whiteSpace: "nowrap" },
})


const iconSvg = <M>(h: Html.H<M>, name: ViewIcon, size: number) =>
	h.svg
		.attrs({ width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.65", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(styles.glyph) })
		.children(h.path.attrs({ d: viewIconPaths[name], ...sx(iconStroke.w165) }))

/** A view's mark: its icon in its color, a dot for a color alone, or nothing for a view with neither. */
export const ViewMarkGlyph = <M>(h: Html.H<M>, mark: { readonly icon?: ViewIcon | null | undefined; readonly tone?: OptionTone | null | undefined }, size = 14): View.Content<M> | null =>
	mark.icon != null
		? h.span.attrs({ "aria-hidden": "true", ...sx(styles.glyph, mark.tone != null && paint.ink(toneColor[mark.tone])) }).children(iconSvg(h, mark.icon, size))
		: mark.tone != null
			? ColorDot(h, { color: toneColor[mark.tone], style: styles.dot })
			: null

export interface ViewMarkPickerOptions<M> {
	/** the radios' shared name, unique on the page */
	readonly name: string
	readonly mark: ViewMark
	/** the whole next mark: an icon or a color picked, or taken off (null) */
	readonly onChange: (mark: ViewMark) => M
}

/** The icons, then the colors: one pick changes the view at once. */
export const ViewMarkPicker = <M>(h: Html.H<M>, options: ViewMarkPickerOptions<M>): View.Content<M> => {
	const { mark } = options
	const iconRadio = (value: ViewIcon | null) => {
		const chosen = mark.icon === value
		const name = value === null ? t(h, "viewMark.noIcon") : t(h, `viewMark.icon.${value}`)
		return h.label
			.key(value ?? "none")
			.attrs({ title: name, ...sx(styles.icon, chosen && styles.chosen, chosen && mark.tone != null && paint.ink(toneColor[mark.tone])) })
			.children(
				h.input
					.attrs({ type: "radio", name: `${options.name}-icon`, value: value ?? "", "aria-label": name, ...sx(styles.input) })
					.checked(chosen)
					.on("change", options.onChange({ ...mark, icon: value })),
				value === null ? h.span.attrs({ "aria-hidden": "true", ...sx(styles.none) }).children("–") : iconSvg(h, value, 16),
			)
	}
	const byColor = new Map(Tones.literals.map((tone) => [toneColor[tone], tone] as const))
	return h.div.attrs(sx(styles.picker)).children(
		h.fieldset.attrs(sx(styles.group)).children(
			h.legend.attrs(sx(styles.legend)).children(t(h, "viewMark.icon")),
			h.div.attrs(sx(styles.icons)).children(iconRadio(null), ...Icons.literals.map(iconRadio)),
		),
		SwatchPicker(h, {
			name: `${options.name}-tone`,
			label: t(h, "viewMark.color"),
			size: "sm",
			none: t(h, "viewMark.noColor"),
			value: mark.tone === null ? null : toneColor[mark.tone],
			swatches: Tones.literals.map((tone) => ({ value: toneColor[tone], name: t(h, `viewMark.tone.${tone}`), ink: "scheme" as const })),
			onChange: (value) => options.onChange({ ...mark, tone: value === null ? null : byColor.get(value) ?? null }),
			style: styles.group,
		}),
	)
}

export interface ViewListOptions {
	/** what the views are, for the list's accessible name: "Issue views" */
	readonly label: string
	readonly views: ReadonlyArray<SavedView>
	/** each view's address */
	readonly hrefOf: (id: string) => string
}

/** Saved views as links: each with its mark (its layout's icon when it has none), name, and who sees it and how. */
export const ViewList = <M>(h: Html.H<M>, options: ViewListOptions): View.Content<M> =>
	h.ul.attrs({ "aria-label": options.label, ...sx(styles.list) }).children(
		...options.views.map((v) =>
			h.li.key(v.id).children(
				h.a.attrs({ href: options.hrefOf(v.id), ...sx(styles.row) }).children(
					h.span.attrs(sx(styles.lead)).children(ViewMarkGlyph(h, { icon: v.icon ?? layoutIcon[v.view.layout], tone: v.tone ?? null }, 16)),
					h.span.attrs(sx(styles.name)).children(v.label),
					h.span.attrs(sx(styles.meta)).children(`${t(h, v.shared === true ? "viewMark.shared" : "viewMark.yours")} · ${layoutNames[v.view.layout]}`),
				),
			),
		),
	)
