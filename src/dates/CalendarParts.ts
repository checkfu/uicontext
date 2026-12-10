import { Command } from "effect/ui"
import * as stylex from "@stylexjs/stylex"
import { DateTime, Effect, Schema } from "effect"
import { color, corner, density, elevation, font, motion, space, stroke, weight, state } from "../tokens.stylex.ts"
import type { Style } from "../Sx.ts"
import type { IsoDate } from "./DateMath.ts"
import { safeArea } from "../safeArea.stylex.ts"
import { followAnchor, withAttr } from "../Anchor.ts"

// What the date pickers share: the popover that holds a calendar (a dropdown on a wide screen, a
// sheet from the bottom on a phone), its anchoring to the field, focus on open, and the month
// grid's look. The grids themselves are the kit's headless Calendar and RangeCalendar.

/** The kit's calendars speak DateTime at midnight UTC; the inputs speak ISO days. */
export const toCalendarDay = (iso: IsoDate) => DateTime.makeUnsafe(`${iso}T00:00:00Z`)
export const fromCalendarDay = (day: DateTime.DateTime): IsoDate => DateTime.formatIsoDateUtc(day)

const phone = "@media (max-width: 639px)"

// the corner it really grows from once placed, flipped or not (Anchor.ts marks it)
const placed = {
	":is([data-origin=top-left])": "top left",
	":is([data-origin=top-right])": "top right",
	":is([data-origin=bottom-left])": "bottom left",
	":is([data-origin=bottom-right])": "bottom right",
} as const

export const pickerStyles = stylex.create({
	popover: {
		boxSizing: "border-box",
		margin: 0,
		padding: 0,
		inset: "auto",
		top: { default: "anchor(bottom)", [phone]: "auto" },
		bottom: { default: "auto", [phone]: 0 },
		insetInlineStart: { default: "anchor(start)", [phone]: 0 },
		insetInlineEnd: { default: "auto", [phone]: 0 },
		marginTop: { default: space.xs, [phone]: 0 },
		positionTryFallbacks: "flip-block, flip-inline",
		inlineSize: { default: "max-content", [phone]: "100%" },
		maxInlineSize: { default: "calc(100vw - 16px)", [phone]: "100%" },
		maxBlockSize: { default: "min(80dvh, 640px)", [phone]: "88dvh" },
		overflow: "auto",
		overscrollBehavior: "contain",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: { default: corner.popover, [phone]: `calc(${corner.modal} + 4px) calc(${corner.modal} + 4px) 0 0` },
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		fontSize: font.base,
		// a dropdown grows from the field; a sheet rises from the bottom edge
		transformOrigin: { default: "top left", ":dir(rtl)": "top right", ...placed },
		opacity: { default: 0, ":popover-open": { default: 1, "@starting-style": 0 } },
		transform: {
			default: `scale(${motion.pop})`,
			[phone]: "translateY(100%)",
			":popover-open": {
				default: "none",
				[phone]: "none",
				"@starting-style": { default: `scale(${motion.pop})`, [phone]: "translateY(100%)" },
			},
		},
		transitionProperty: "opacity, transform, display, overlay",
		transitionDuration: { default: motion.exit, ":popover-open": { default: motion.enter, [phone]: motion.drawer } },
		transitionTimingFunction: { default: motion.easeOut, [phone]: motion.easeDrawer },
		transitionBehavior: "allow-discrete",
	},
	sheetHeader: {
		display: { default: "none", [phone]: "flex" },
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.md,
		paddingBlock: space.md,
		paddingInline: space.xl,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		position: "sticky",
		top: 0,
		backgroundColor: color.overlay,
		zIndex: 1,
	},
	sheetTitle: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold },
	body: {
		display: "grid",
		gap: space.md,
		padding: { default: space.md, [phone]: space.xl },
		paddingBottom: { default: space.md, [phone]: `max(${space.xl}, ${safeArea.bottom})` },
	},
	// the calendar
	calendar: { display: "grid", gap: space.sm, outline: "none", justifyItems: { default: "start", [phone]: "stretch" } },
	header: { display: "flex", alignItems: "center", gap: space.xxs, inlineSize: "100%" },
	title: { flexGrow: 1, margin: 0, paddingInline: space.sm, fontSize: font.sm, fontWeight: weight.semibold, textAlign: "center" },
	jump: { display: "flex", alignItems: "center", gap: space.xxs, flexGrow: 1, minInlineSize: 0 },
	jumpSelect: {
		appearance: "none",
		blockSize: density.control,
		paddingInlineStart: space.sm,
		paddingInlineEnd: 22,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		backgroundImage: `linear-gradient(45deg, transparent calc(50% - .75px), ${color.muted} calc(50% - .75px), ${color.muted} calc(50% + .75px), transparent calc(50% + .75px)), linear-gradient(-45deg, transparent calc(50% - .75px), ${color.muted} calc(50% - .75px), ${color.muted} calc(50% + .75px), transparent calc(50% + .75px))`,
		backgroundRepeat: "no-repeat",
		backgroundPosition: { default: "right 12px center, right 8px center", ":dir(rtl)": "left 8px center, left 12px center" },
		backgroundSize: "4px 4px",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.semibold,
		fontVariantNumeric: "tabular-nums",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	nav: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: { default: 32, "@media (pointer: coarse)": density.control },
		blockSize: { default: 32, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover:not(:disabled)": color.hover } },
		color: { default: color.muted, ":disabled": color.faint },
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		opacity: { default: 1, ":disabled": state.disabled },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: null, ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
	// a chevron that points the reading direction's way
	flip: { transform: { default: null, ":dir(rtl)": "scaleX(-1)" } },
	grid: { borderCollapse: "collapse", borderSpacing: 0, inlineSize: { default: "auto", [phone]: "100%" }, tableLayout: "fixed" },
	weekday: {
		blockSize: 28,
		padding: 0,
		color: color.faint,
		fontSize: font.xs,
		fontWeight: weight.medium,
		textAlign: "center",
	},
	cell: { padding: 0, textAlign: "center" },
	day: {
		position: "relative",
		display: "inline-grid",
		placeItems: "center",
		inlineSize: { default: 36, "@media (pointer: coarse)": 44, [phone]: "100%" },
		minInlineSize: { default: 36, "@media (pointer: coarse)": density.control },
		blockSize: { default: 36, "@media (pointer: coarse)": 44 },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: {
			default: "transparent",
			":hover:not(:disabled, [aria-disabled], [data-selected])": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([data-selected])": color.accent,
		},
		color: {
			default: color.fg,
			":is([data-outside-month])": color.faint,
			":is([data-unavailable], :disabled)": color.faint,
			":is([data-selected])": color.accentFg,
		},
		fontFamily: "inherit",
		fontSize: font.sm,
		fontVariantNumeric: "tabular-nums",
		fontWeight: { default: weight.regular, ":is([data-today])": weight.semibold },
		textDecorationLine: { default: "none", ":is([data-unavailable])": "line-through" },
		textDecorationColor: color.faint,
		cursor: { default: "pointer", ":is(:disabled, [aria-disabled])": "not-allowed" },
		opacity: { default: 1, ":disabled": state.disabled },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: { default: 0, ":focus-visible": stroke.focusGap },
		// keyboard moves through days a hundred times a day: no motion, only a press on a pointer
		transform: { default: null, ":active:not(:disabled, [aria-disabled])": `scale(${motion.press})` },
		transitionProperty: "transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
	// a range: a band from the first day to the last, the ends solid
	rangeDay: {
		borderRadius: {
			default: corner.control,
			":is([data-in-range])": 0,
			":is([data-range-start])": `${corner.control} 0 0 ${corner.control}`,
			":is([data-range-end])": `0 ${corner.control} ${corner.control} 0`,
			":is([data-range-start][data-range-end])": corner.control,
		},
		backgroundColor: {
			default: "transparent",
			":hover:not(:disabled, [aria-disabled], [data-range-start], [data-range-end])": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([data-in-range])": color.selected,
			":is([data-range-start], [data-range-end])": color.accent,
		},
		color: {
			default: color.fg,
			":is([data-outside-month])": color.faint,
			":is([data-unavailable], :disabled)": color.faint,
			":is([data-in-range])": color.fg,
			":is([data-range-start], [data-range-end])": color.accentFg,
		},
	},
	rangeDayRtl: {
		borderRadius: {
			default: corner.control,
			":is([data-in-range])": 0,
			":is([data-range-start])": `0 ${corner.control} ${corner.control} 0`,
			":is([data-range-end])": `${corner.control} 0 0 ${corner.control}`,
			":is([data-range-start][data-range-end])": corner.control,
		},
	},
	// a copy of a day another month shows: kept for the grid's shape, out of the way
	copy: { visibility: "hidden" },
	natural: {
		boxSizing: "border-box",
		inlineSize: "100%",
		blockSize: { default: 32, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":focus-visible": color.fg },
		borderRadius: corner.control,
		backgroundColor: color.raised,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": "2px solid transparent" },
		"::placeholder": { color: color.faint },
	},
	naturalHint: { margin: 0, minBlockSize: 16, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	naturalWrong: { color: color.danger },
	footer: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.md,
		paddingTop: space.sm,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		fontSize: font.sm,
		color: color.muted,
	},
	text: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		blockSize: { default: 28, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover:not(:disabled)": color.hover } },
		color: { default: color.fg, ":disabled": color.faint },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: null, ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
	primary: {
		backgroundColor: { default: color.accent, ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": `color-mix(in srgb, ${color.accent} 86%, ${color.app})` } },
		color: color.accentFg,
	},
	trigger: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		blockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: {
			default: "transparent",
			":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([aria-expanded=true])": color.selected,
		},
		color: { default: color.muted, ":disabled": color.faint },
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transform: { default: null, ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
})

// Conditions inside a pseudo-element compile, but StyleX's types don't take them yet, so these two
// sit in their own group, typed as plain styles.
const pseudo = stylex.create({
	backdrop: {
		"::backdrop": {
			backgroundColor: { default: "transparent", [phone]: color.scrim },
		},
	},
	today: {
		// today's mark: a dot under the number
		"::after": {
			content: "''",
			position: "absolute",
			insetInlineStart: "50%",
			bottom: 5,
			inlineSize: 4,
			blockSize: 4,
			marginInlineStart: `calc(-1 * ${space.xxs})`,
			borderRadius: corner.pill,
			backgroundColor: { default: "transparent", ":is([data-today]:not([data-selected]))": color.info, ":is([data-today][data-selected])": color.accentFg },
		},
	},
})
/** The dimmed page behind the phone sheet. */
// StyleX types a namespace of one pseudo-element as no style at all, though stylex.attrs applies it
export const sheetBackdrop = pseudo.backdrop as unknown as Style
/** Today's dot under a day's number. */
export const todayMark = pseudo.today as unknown as Style

/**
 * Where CSS anchor positioning is missing, places a picker's popover below the field with
 * `data-field-control` set to `field`; on a phone the popover is a sheet. The field names itself with
 * `anchorName(field)` and the popover points at it with `anchoredTo(field)`, from Anchor.ts.
 */
export const anchorToField = (field: string) =>
	followAnchor(withAttr("data-field-control", field), { side: "bottom", align: "start", sideOffset: 4, unless: "(max-width: 639px)" })

/** The calendar icon a picker's button shows. */
export const calendarIconPath = "M5 2.5v2M11 2.5v2M2.75 6.5h10.5M3.75 3.5h8.5a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-8.5a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z"
export const chevronPath = { previous: "M10 3.5 5.5 8l4.5 4.5", next: "M6 3.5 10.5 8 6 12.5" }

/** Focuses the element with this id, such as a field inside a child component. */
const FocusById = /* @__PURE__ */ Command.make("DatePicker/FocusById", { args: { id: Schema.String } }, ({ id }) =>
	Effect.sync(() => {
		document.getElementById(id)?.focus()
	}),
)
export const focusById = (id: string) => FocusById.make({ id }).pipe(Command.asNoop)

/**
 * Moves focus into the popover with this id: to `[data-autofocus]`, else the calendar's focusable
 * day. Run from the update that opens it, so it lands on the day that render drew, not one the
 * render is about to replace.
 */
const FocusInto = /* @__PURE__ */ Command.make("DatePicker/FocusInto", { args: { id: Schema.String } }, ({ id }) =>
	Effect.sync(() => {
		const node = document.getElementById(id)
		const target = node?.querySelector<HTMLElement>("[data-autofocus]") ?? node?.querySelector<HTMLElement>('[role="grid"] button[tabindex="0"]')
		target?.focus({ preventScroll: true })
	}),
)
export const focusInto = (id: string) => FocusInto.make({ id }).pipe(Command.asNoop)

/**
 * Opens the popover with this id as its trigger button would, so a keyboard opening takes the same
 * path: the popover's toggle reports it open, and focus moves in once it shows.
 */
const ShowPopover = /* @__PURE__ */ Command.make("DatePicker/ShowPopover", { args: { id: Schema.String } }, ({ id }) =>
	Effect.sync(() => {
		const node = document.getElementById(id)
		if (node !== null && !node.matches(":popover-open")) node.showPopover()
	}),
)
export const showPopover = (id: string) => ShowPopover.make({ id }).pipe(Command.asNoop)
