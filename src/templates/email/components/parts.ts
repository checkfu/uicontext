import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { buttonStyle } from "../../../Button.ts"
import { type Style, sx } from "../../../Sx.ts"
import { Tip } from "../../../Tip.ts"
import { color, corner, font, leading, motion, space, density, weight, family, stroke } from "../../../tokens.stylex.ts"
import type { Label } from "../domain/Mail.ts"

// The mail client's small parts: its icons, an icon button with a tooltip that names its shortcut,
// and a label chip.

const paths = {
	archive: "M3 4h18v4H3zm2 4v12h14V8M10 12h4",
	trash: "M4 7h16M9.5 7V4.5h5V7M6.5 7l.9 13h9.2l.9-13M10 11v5m4-5v5",
	snooze: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2",
	unread: "M3 5h18v14H3zm0 0 9 7 9-7",
	read: "M3 9l9-6 9 6v11H3zm0 0 9 6 9-6",
	label: "M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8ZM7.5 7.5h.01",
	star: "m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z",
	reply: "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11",
	replyAll: "M7 14 2 9l5-5m5 10L7 9l5-5M7 9h7.5a5.5 5.5 0 0 1 0 11H11",
	forward: "m15 14 5-5-5-5m5 5H9.5a5.5 5.5 0 0 0 0 11H13",
	clip: "m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5",
	print: "M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z",
	back: "M15 18l-6-6 6-6",
	up: "m18 15-6-6-6 6",
	down: "m6 9 6 6 6-6",
	close: "M6 6l12 12M18 6 6 18",
	minimize: "M5 12h14",
	expand: "M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7",
	shrink: "M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7",
	send: "M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z",
	inbox: "M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6l2-8Z",
	spam: "M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
	block: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM4.9 4.9l14.2 14.2",
	calendar: "M4 6h16v14H4zm0 4h16M8 3v4m8-4v4",
	pin: "M12 21s-7-6.1-7-11a7 7 0 1 1 14 0c0 4.9-7 11-7 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
	people: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2m15-18.87a4 4 0 0 1 0 7.75M23 21v-2a4 4 0 0 0-3-3.87M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
	search: "m21 21-4.3-4.3M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z",
	check: "m5 12 4 4L19 6",
	more: "M5 12h.01M12 12h.01M19 12h.01",
	download: "M12 4v12m0 0-5-5m5 5 5-5M4 20h16",
	pencil: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z",
	unsubscribe: "M3 5h18v14H3zm0 0 9 7 9-7M15 15l6 6m0-6-6 6",
	sun: "M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2m-17.1 7.1 1.4-1.4M17.7 6.3l1.4-1.4M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z",
	keyboard: "M2 6h20v12H2zm4 4h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10",
} as const
export type MailIconName = keyof typeof paths

/** A stroked 24px icon, hidden from assistive tech. */
export const MailIcon = <M>(h: Html.H<M>, name: MailIconName, size = 16, filled = false) => h.svg.attrs({
	width: String(size), height: String(size), viewBox: "0 0 24 24", fill: filled ? "currentColor" : "none", stroke: "currentColor", "stroke-width": "1.75",
	"stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(styles.icon),
}).children(h.path.attr("d", paths[name]))

export const styles = stylex.create({
	icon: { flexShrink: 0, display: "block" },
	// 40px on touch screens, where a fingertip needs the room
	iconButton: { flexShrink: 0, color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		minWidth: { default: null, "@media (pointer: coarse)": density.control }, minHeight: { default: null, "@media (pointer: coarse)": density.control } },
	on: { color: color.caution },
	chip: { display: "inline-flex", alignItems: "center", gap: space.xs, flexShrink: 1, minWidth: 0, height: 18, maxWidth: "10rem", paddingInline: space.sm, borderRadius: corner.tag,
		fontSize: font.xs, fontWeight: weight.medium, lineHeight: leading.solid, color: color.fg, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
	},
	chipTint: (label: string) => ({ backgroundColor: `color-mix(in srgb, ${label} 14%, transparent)` }),
	chipText: { overflow: "hidden", textOverflow: "ellipsis" },
	chipDot: { width: 6, height: 6, borderRadius: corner.pill, flexShrink: 0 },
	chipFill: (label: string) => ({ backgroundColor: label }),
	chipRemove: { display: "grid", placeItems: "center", width: 14, height: 14, marginInlineEnd: `calc(-1 * ${space.xs})`, padding: 0, borderWidth: 0, borderRadius: corner.tag,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: color.muted, cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` } },
	kbd: { fontFamily: family.sans, fontSize: font.xs, color: color.faint },
	press: { transitionProperty: "transform, background-color, color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		transform: { default: "none", ":active": `scale(${motion.press})` } },
})

export interface IconButtonOptions<M> {
	readonly key: string
	readonly icon: MailIconName
	readonly label: string
	/** a shortcut, shown in the tooltip: "e" */
	readonly shortcut?: string
	readonly tip: string | null
	readonly onTip: (key: string | null) => M
	readonly onPress: M
	readonly pressed?: boolean
	readonly filled?: boolean
	readonly style?: Style
	readonly disabled?: boolean
}

/** A square icon button whose tooltip names it and its shortcut. */
export const IconButton = <M>(h: Html.H<M>, options: IconButtonOptions<M>): View.Content<M> =>
	Tip(h, {
		key: options.key,
		open: options.tip === options.key,
		text: options.shortcut === undefined ? options.label : `${options.label}  ${options.shortcut}`,
		describesTrigger: options.shortcut !== undefined,
		side: "bottom",
		onOpenChange: (open) => (open ? options.onTip(options.key) : options.onTip(null)),
		trigger: (tooltip) => tooltip.trigger(h.button).attrs({
			type: "button",
			"aria-label": options.label,
			"aria-pressed": options.pressed === undefined ? undefined : `${options.pressed}`,
			"aria-keyshortcuts": options.shortcut,
			disabled: options.disabled === true ? "" : undefined,
			...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true }), styles.iconButton, options.pressed === true && options.filled && styles.on, options.style),
		}).on("click", options.onPress).children(MailIcon(h, options.icon, 16, options.filled === true && options.pressed === true)),
	})

/** A label's chip: its color as a dot and a tint, and a remove button when `onRemove` is given. */
export const LabelChip = <M>(h: Html.H<M>, label: Label, onRemove?: M) =>
	h.span.attrs(sx(styles.chip, styles.chipTint(label.color))).children(
		h.span.attrs({ "aria-hidden": "true", ...sx(styles.chipDot, styles.chipFill(label.color)) }),
		h.span.attrs(sx(styles.chipText)).children(label.name),
		onRemove !== undefined && h.button.attrs({ type: "button", "aria-label": `Remove label ${label.name}`, ...sx(styles.chipRemove) }).on("click", onRemove).children(MailIcon(h, "close", 10)),
	)
