import * as Native from "@effect/ui-native/Native"
import * as View from "effect/ui/View"
import { iconPaths, type IconName } from "../icons/paths.ts"
import { themeOf } from "./Theme.ts"

// The browser's line icons on a phone, drawn by the native SVG views the app's react-native-svg
// registers (`npx expo install react-native-svg`), from the same path data as AppFrame's FrameIcon.
// Hidden from screen readers unless given a label.
//
//   Icon(h, "check")
//   Icon(h, "trash", { size: 20, color: t.color.danger, label: "Delete" })
//   PathIcon(h, "M4.4 7.2l1.8 1.8 3.4-3.6", { viewBox: 14 })

export type { IconName }
export { iconPaths }

export interface IconOptions {
	/** width and height in points; 15 by default, as in the browser */
	readonly size?: number | undefined
	/** the line's color; the theme's ink by default */
	readonly color?: string | undefined
	/** a name for screen readers; without one the icon is decoration and stays hidden */
	readonly label?: string | undefined
	/** the line's width on the path's own grid; the theme's icon stroke by default */
	readonly strokeWidth?: number | undefined
	/** a color to fill the shape with, for a solid mark, which then draws no line; none by default */
	readonly fill?: string | undefined
	/** the side of the square grid the path is drawn on; 24 by default */
	readonly viewBox?: number | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

type Brush = { readonly type: 0; readonly payload: unknown } | { readonly type: 2 } | null

// react-native-svg's brush: none, the SVG view's `color`, or a solid color
const brush = (value: unknown, host: Native.ViewHost): Brush =>
	value === undefined || value === null || value === "none" ? null : value === "currentColor" ? { type: 2 } : { type: 0, payload: host.color(value) }

const svg = Native.defineView(() => new Native.ViewElement<any, never, Native.ViewEvents, "svgIcon">("svgIcon"), {
	// react-native-svg registers its root under another name on Android
	viewName: (_, host) => (host.os === "android" ? "RNSVGSvgViewAndroid" : "RNSVGSvgView"),
	defaults: { align: "xMidYMid", meetOrSlice: 0, minX: 0, minY: 0 },
})

// round caps and joins (1 in react-native-svg's enums); `propList` marks the props set here, not inherited
const path = Native.defineView(() => new Native.Element<any, never, {}, "svgPath">("svgPath"), {
	viewName: "RNSVGPath",
	defaults: { strokeLinecap: 1, strokeLinejoin: 1, fillOpacity: 1, strokeOpacity: 1, propList: ["fill", "stroke", "strokeWidth", "strokeLinecap", "strokeLinejoin"] },
	props: {
		fill: (n, value, host) => host.set(n, "fill", brush(value, host)),
		stroke: (n, value, host) => host.set(n, "stroke", brush(value, host)),
	},
})

export type IconElement<M> = Native.ViewElement<M, never, Native.ViewEvents, string>

const optionsOf = (options: number | IconOptions | undefined): IconOptions => (typeof options === "number" ? { size: options } : (options ?? {}))

/** Any line drawing as an icon: path data on a square grid, stroked like the kit's icons. */
export const PathIcon = <M>(h: Native.H<M>, d: string, options?: number | IconOptions): IconElement<M> => {
	const t = themeOf(h)
	const o = optionsOf(options)
	const size = o.size ?? 15
	const grid = o.viewBox ?? 24
	// the browser draws 1.65 on the 24 grid for the default theme's 1.5; a theme's stroke moves it
	const strokeWidth = o.strokeWidth ?? (1.65 * t.icon.stroke) / 1.5
	const line = View.withFields(path as Native.Element<M, never, {}, "svgPath">, {
		elementProps: { d, fill: o.fill ?? "none", stroke: o.fill === undefined ? (o.color ?? t.color.fg) : "none", strokeWidth },
	})
	const root = (svg as Native.ViewElement<M, never, Native.ViewEvents, "svgIcon">)
		.style({ width: size, height: size, flexShrink: 0 })
		.props({ bbWidth: size, bbHeight: size, vbWidth: grid, vbHeight: grid })
		.prop("testID", o.testID)
	const named =
		o.label === undefined
			? root.prop("accessible", false).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true)
			: root.prop("accessible", true).prop("role", "img").prop("accessibilityLabel", o.label)
	return named.children(line) as IconElement<M>
}

/**
 * One of the kit's icons by name, as the browser's `FrameIcon(h, name, size)` draws it. The third
 * argument is the size, or options.
 */
export const Icon = <M>(h: Native.H<M>, name: IconName, options?: number | IconOptions): IconElement<M> => PathIcon(h, iconPaths[name], options)

// ---- Drawings ----------------------------------------------------------------------------------------
// The same SVG views draw a chart: a box of `width` by `height` points holding shapes on the same grid.

export interface ShapeOptions {
	/** path data in the drawing's points */
	readonly d: string
	/** none by default */
	readonly fill?: string | undefined
	readonly fillOpacity?: number | undefined
	/** `evenodd` cuts holes where outlines overlap; nonzero by default */
	readonly fillRule?: "nonzero" | "evenodd" | undefined
	/** none by default */
	readonly stroke?: string | undefined
	readonly strokeOpacity?: number | undefined
	readonly strokeWidth?: number | undefined
	/** dashes and gaps along the line, in points: [4, 3] */
	readonly dash?: ReadonlyArray<number> | undefined
	/** keeps a shape apart from its siblings when the list changes */
	readonly key?: string | undefined
}

/** One filled or stroked path in a Drawing. */
export const Shape = <M>(_h: Native.H<M>, o: ShapeOptions): Native.Element<M, never, {}, "svgPath"> => {
	const propList = ["fill", "stroke", "strokeWidth", "strokeLinecap", "strokeLinejoin", ...(o.fillOpacity === undefined ? [] : ["fillOpacity"]), ...(o.fillRule === undefined ? [] : ["fillRule"]), ...(o.strokeOpacity === undefined ? [] : ["strokeOpacity"]), ...(o.dash === undefined ? [] : ["strokeDasharray"])]
	return View.withFields(path as Native.Element<M, never, {}, "svgPath">, {
		...(o.key === undefined ? {} : { elementKey: o.key }),
		elementProps: {
			d: o.d,
			fill: o.fill ?? "none",
			stroke: o.stroke ?? "none",
			strokeWidth: o.strokeWidth ?? 0,
			propList,
			...(o.fillOpacity === undefined ? {} : { fillOpacity: o.fillOpacity }),
			// react-native-svg's enum: 0 even-odd, 1 nonzero
			...(o.fillRule === undefined ? {} : { fillRule: o.fillRule === "evenodd" ? 0 : 1 }),
			...(o.strokeOpacity === undefined ? {} : { strokeOpacity: o.strokeOpacity }),
			...(o.dash === undefined ? {} : { strokeDasharray: o.dash }),
		},
	})
}

export interface DrawingOptions {
	/** in points, or "fill" for the width it's given, at the grid's shape */
	readonly width: number | "fill"
	/** in points; a filling drawing takes the grid's shape instead */
	readonly height: number
	/** the grid point at the box's top left; (0, 0) by default, so shapes drawn about an origin fit */
	readonly origin?: { readonly x: number; readonly y: number } | undefined
	/** the grid the shapes are drawn on, scaled to the box: a square's side, or a width and height; the box's own points by default */
	readonly grid?: number | { readonly width: number; readonly height: number } | undefined
	/** a grid of another shape than the box covers it, cropped, rather than fitting inside it */
	readonly cover?: boolean | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

/** A box of shapes on a grid of its own size in points, hidden from screen readers: the words around it say what it shows. */
export const Drawing = <M>(_h: Native.H<M>, o: DrawingOptions, shapes: ReadonlyArray<Native.Element<M, never, {}, "svgPath"> | null>): IconElement<M> => {
	const fill = o.width === "fill"
	const gridWidth = typeof o.grid === "object" ? o.grid.width : (o.grid ?? (fill ? o.height : (o.width as number)))
	const gridHeight = typeof o.grid === "object" ? o.grid.height : (o.grid ?? o.height)
	return (svg as Native.ViewElement<M, never, Native.ViewEvents, "svgIcon">)
		.style(fill ? { width: "100%", aspectRatio: gridWidth / gridHeight } : { width: o.width as number, height: o.height })
		.props({ bbWidth: fill ? "100%" : o.width, bbHeight: fill ? "100%" : o.height, vbWidth: gridWidth, vbHeight: gridHeight, minX: o.origin?.x ?? 0, minY: o.origin?.y ?? 0, ...(o.cover === true ? { meetOrSlice: 1 } : {}) })
		.prop("testID", o.testID)
		.prop("accessible", false)
		.prop("importantForAccessibility", "no-hide-descendants")
		.prop("accessibilityElementsHidden", true)
		.children(...shapes.filter((s) => s !== null)) as IconElement<M>
}
