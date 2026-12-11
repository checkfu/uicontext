import type * as Native from "@effect/ui-native/Native"
import { alpha, themeOf } from "./Theme.ts"

// The small mark that ties a thing to its color: a project, a label, a calendar, a line in a legend.
// A hairline ring keeps a pale color visible on a pale surface. It's hidden from a screen reader
// unless it has a `label`; the name beside it usually says what it is.
//
//   ColorDot(h, { color: calendar.color, shape: "square", label: "Work calendar" })

export interface ColorDotOptions {
	/** Any color the platform takes: "#7c3aed", "rgb(124 58 237)". */
	readonly color: string
	/** `dot` (the default), `square` for labels and calendars, `ring` for one that's off or hidden. */
	readonly shape?: "dot" | "square" | "ring" | undefined
	/** 8pt (`sm`) by default. */
	readonly size?: "xs" | "sm" | "md" | "lg" | undefined
	/** What the color means, when nothing beside it says: "Work calendar". */
	readonly label?: string | undefined
}

const SIZES = { xs: 6, sm: 8, md: 10, lg: 12 } as const

/** A small mark in any color, for what a color stands for. */
export const ColorDot = <M>(h: Native.H<M>, options: ColorDotOptions) => {
	const theme = themeOf(h)
	const size = SIZES[options.size ?? "sm"]
	const ring = options.shape === "ring"
	const dot = h.view.style({
		width: size,
		height: size,
		flexShrink: 0,
		borderRadius: options.shape === "square" ? Math.max(1, theme.corner.tag / 2) : size / 2,
		backgroundColor: ring ? "transparent" : options.color,
		borderWidth: ring ? 2 : theme.stroke.hairline,
		borderColor: ring ? options.color : alpha(theme.color.fg, 0.12),
	})
	return options.label === undefined
		? dot.prop("importantForAccessibility", "no").prop("accessibilityElementsHidden", true)
		: dot.prop("role", "img").prop("accessible", true).prop("accessibilityLabel", options.label)
}
