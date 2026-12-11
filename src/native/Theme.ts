import * as AccessibilityInfo from "@effect/ui-native/kit/AccessibilityInfo"
import * as Appearance from "@effect/ui-native/kit/Appearance"
import * as Dimensions from "@effect/ui-native/kit/Dimensions"
import * as StatusBar from "@effect/ui-native/kit/StatusBar"
import * as Native from "@effect/ui-native/Native"
import type { View } from "effect/ui"
import { Subscription, UiSchema } from "effect/ui"
import { Effect, Schema, Stream } from "effect"
import { accentRoles, accentSignals, type ColorValue, defineTheme, pairOf, ThemeOptions } from "../theme/custom.ts"
import { ThemeKey, themeSource, ThemeValue } from "../theme/key.ts"
import { type LanguageName, languages, type NativeLanguage, reducedMotion, type Shadow, type TypeRoleName } from "./tokens.ts"

export { defineTheme, ThemeKey, ThemeOptions, themeSource, ThemeValue }

// The theme on a phone. The browser's pieces get theirs from the cascade; native has none, so the app
// wraps its screens in ThemeProvider, which shares the design language and the scheme, and a piece
// asks for the resolved values with `themeOf(h)`:
//
//   const styles = themed((t) => ({ row: { minHeight: t.density.row, borderColor: t.color.line } }))
//   h.view.style(styles(themeOf(h)).row)
//
// The values come from tokens/source.ts, the same source as the StyleX variables, so the two hosts
// can't drift. A component that draws pieces lists `reads: { theme: themeSource }`, as it does for
// the locale; without a provider the default language in light is used.

type Of<K extends string, V> = { readonly [P in K]: V }

/** A type role as the text style React Native takes. */
export interface TypeStyle {
	readonly fontFamily?: string | undefined
	readonly fontSize: number
	readonly fontWeight: NativeLanguage["typography"][TypeRoleName]["weight"]
	readonly lineHeight: number
	readonly letterSpacing: number
}

/** A lift as React Native draws it: the shadow on iOS, elevation on Android. */
export interface ShadowStyle {
	readonly shadowColor: string
	readonly shadowOpacity: number
	readonly shadowRadius: number
	readonly shadowOffset: { readonly width: number; readonly height: number }
	readonly elevation: number
}

/** One language in one scheme: every value a piece styles with. */
export interface Theme {
	readonly name: LanguageName
	readonly scheme: "light" | "dark"
	/** the platform the app runs on, for the few looks that differ: "android", or "ios" otherwise */
	readonly os: "ios" | "android"
	/**
	 * the reader's text size, as a multiple of the default (1). Past `LARGE_TEXT` a row's pieces stack,
	 * as the system's do at the accessibility sizes, rather than squeeze its words
	 */
	readonly textScale: number
	/** a monospace family the platform has, or the app's own `fonts.mono` */
	readonly monospace: string
	/**
	 * the language's colors, with the platform's surface levels: a card, a well or a sheet sits a step
	 * lighter in dark, as the system’s elevated surfaces do. Four more: `grouped`, behind a list of
	 * grouped cards; `separator`, the hairline between rows; `badge`, the red behind an unread count,
	 * and `badgeFg`, the count on it
	 */
	readonly color: Of<keyof NativeLanguage["color"] | "grouped" | "separator" | "badge" | "badgeFg", string>
	readonly status: Of<keyof NativeLanguage["status"], string>
	readonly priority: Of<keyof NativeLanguage["priority"], string>
	readonly choice: Of<keyof NativeLanguage["choice"], string>
	readonly signal: Of<keyof NativeLanguage["signal"], string>
	readonly font: NativeLanguage["font"]
	readonly space: NativeLanguage["space"]
	readonly type: Of<TypeRoleName, TypeStyle>
	readonly weight: NativeLanguage["weight"]
	/** line height as a multiple of the text's size, by role: read it with `lineOf` */
	readonly leading: NativeLanguage["leading"]
	/** letter-spacing as a multiple of the text's size, by role: read it with `trackOf` */
	readonly tracking: NativeLanguage["tracking"]
	readonly stroke: NativeLanguage["stroke"]
	readonly corner: NativeLanguage["corner"]
	readonly shadow: Of<Exclude<keyof NativeLanguage["elevation"], "opacity">, ShadowStyle>
	readonly density: NativeLanguage["density"]
	readonly icon: NativeLanguage["icon"]
	/** how a state looks beyond color: `disabled` is a disabled control's opacity, `pressed` a held icon, link or text button's, `dragged` the place an item leaves while it's dragged */
	readonly state: NativeLanguage["state"]
	readonly motion: NativeLanguage["motion"]
}

const pick = <K extends string>(group: Of<K, readonly [string, string]>, dark: boolean): Of<K, string> =>
	Object.fromEntries(Object.entries<readonly [string, string]>(group).map(([k, [light, night]]) => [k, dark ? night : light])) as Of<K, string>

const shadowOf = (s: Shadow): ShadowStyle => ({
	shadowColor: s.color,
	shadowOpacity: s.opacity,
	shadowRadius: s.radius,
	shadowOffset: { width: 0, height: s.offsetY },
	// Android draws elevation in its own light; about the shadow's radius reads the same
	elevation: Math.round(s.radius),
})

// The platform's surface levels over a language's colors. A phone's lines are one pixel, so they take
// more ink to read as the browser's do; in dark a card, a well or a sheet steps up from the page
// toward the ink, as the system's elevated surfaces do, and the press and selection washes step past
// them. Light keeps the language's surfaces, behind grouped cards a gray a step down from the page.
const surfaces = (color: Of<keyof NativeLanguage["color"], string>, dark: boolean, os: string | undefined) => {
	const toward = (amount: number) => mix(color.fg, dark ? color.app : color.panel, amount)
	return {
		...color,
		...(dark ? { raised: toward(0.08), overlay: toward(0.08), hover: toward(0.15), selected: toward(0.19) } : {}),
		line: toward(dark ? 0.17 : 0.2),
		lineStrong: toward(dark ? 0.24 : 0.3),
		grouped: dark ? color.app : toward(0.05),
		separator: toward(dark ? 0.17 : 0.2),
		// the system's red, and the count's ink on it: white, but for Android's dark scheme, whose
		// badge is a light red under a dark red count
		badge: os === "android" ? (dark ? "#f2b8b5" : "#b3261e") : dark ? "#ff453a" : "#ff3b30",
		badgeFg: os === "android" && dark ? "#601410" : "#ffffff",
	}
}

/** A CSS shadow's softest layer as a phone draws it: `0 4px 12px rgb(0 0 0 / 0.12)`. */
const shadowOfCss = (css: string): Shadow | undefined => {
	let drop: Shadow | undefined
	for (const layer of css.split(/,\s*(?![^()]*\))/u)) {
		const m = /^(-?[\d.]+)(?:px)? (-?[\d.]+)(?:px)? ([\d.]+)(?:px)?(?: -?[\d.]+(?:px)?)? rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+))?\)$/u.exec(layer.trim())
		if (m === null || (drop !== undefined && Number(m[3]) / 2 <= drop.radius)) continue
		const hex = `#${[m[4], m[5], m[6]].map((c) => Number(c).toString(16).padStart(2, "0")).join("")}`
		drop = { color: hex, opacity: m[7] === undefined ? 1 : Number(m[7]), radius: Number(m[3]) / 2, offsetY: Number(m[2]) }
	}
	return drop
}

const HEX = /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/iu
const touchRoles: ReadonlyArray<string> = ["control", "field", "menuRow", "navRow", "row"]
const touchTarget = 44

/** "28px" or "1.5rem" in points; a plain number as it is. */
const points = (value: string): number | undefined => {
	const m = /^(-?[\d.]+)(px|rem|em)?$/u.exec(value.trim())
	return m === null ? undefined : Number(m[1]) * (m[2] === "rem" || m[2] === "em" ? 16 : 1)
}
const millis = (value: string): number | undefined => {
	const m = /^([\d.]+)(ms|s)$/u.exec(value.trim())
	return m === null ? undefined : Number(m[1]) * (m[2] === "s" ? 1000 : 1)
}
const bezier = (value: string) => {
	const n = /^cubic-bezier\(([^)]+)\)$/u.exec(value.trim())?.[1]?.split(",").map(Number)
	return n?.length === 4 && n.every(Number.isFinite) ? (n as unknown as readonly [number, number, number, number]) : undefined
}
const nativeWeight = (weight: string) => {
	const n = Number(weight)
	return Number.isFinite(n) ? (String(Math.min(900, Math.max(100, Math.round(n / 100) * 100))) as TypeStyle["fontWeight"]) : undefined
}

/** The values a parse could read, by name; the rest stay the language's. */
const read = <V>(values: Readonly<Record<string, string>> | undefined, parse: (key: string, value: string) => V | undefined) =>
	Object.fromEntries(Object.entries(values ?? {}).flatMap(([k, v]) => {
		const out = parse(k, v)
		return out === undefined ? [] : [[k, out]]
	}))

const colorsOf = (values: Readonly<Record<string, ColorValue>> | undefined) =>
	Object.fromEntries(Object.entries(values ?? {}).flatMap(([k, v]) => {
		const { light, dark } = pairOf(v)
		return HEX.test(light) && HEX.test(dark) ? [[k, [light, dark] as const]] : []
	}))

/**
 * A language with the app's own theme laid over it: what ThemeProvider's `theme` gives it, the same
 * object the browser's `createAppTheme` takes. A phone is a coarse pointer, so control, field, menu,
 * nav and plain rows keep the 44-point target, as the browser's do.
 */
const withTheme = (l: NativeLanguage, own: ThemeOptions | undefined): NativeLanguage => {
	if (own === undefined) return l
	const length = (_: string, v: string) => points(v)
	const typography = Object.fromEntries(Object.entries(l.typography).map(([role, r]) => {
		const part = (name: string) => own.typography?.[`${role}${name}`]
		const family = part("Family")
		return [role, {
			family: family === "mono" || family === "serif" || family === "sans" ? family : r.family,
			size: points(part("Size") ?? "") ?? r.size,
			weight: nativeWeight(part("Weight") ?? "") ?? r.weight,
			lineHeight: points(part("LineHeight") ?? "") ?? r.lineHeight,
			tracking: points(part("Tracking") ?? "") ?? r.tracking,
		}]
	}))
	const elevation = Object.fromEntries(Object.entries(own.elevation ?? {}).flatMap(([k, v]) => {
		const { light, dark } = pairOf(v)
		const a = shadowOfCss(light)
		const b = shadowOfCss(dark)
		return a === undefined || b === undefined ? [] : [[k, [a, b]]]
	}))
	return {
		...l,
		color: { ...l.color, ...colorsOf({ ...accentRoles(own), ...own.color }) },
		status: { ...l.status, ...colorsOf(own.status) },
		priority: { ...l.priority, ...colorsOf(own.priority) },
		choice: { ...l.choice, ...colorsOf(own.choice) },
		signal: { ...l.signal, ...colorsOf({ ...accentSignals(own), ...own.signal }) },
		font: { ...l.font, ...read(own.font, length) },
		space: { ...l.space, ...read(own.space, length) },
		stroke: { ...l.stroke, ...read(own.stroke, length) },
		corner: { ...l.corner, ...read(own.corner, length) },
		icon: { ...l.icon, ...read(own.icon, length) },
		state: { ...l.state, ...read(own.state, (_, v) => (Number.isFinite(Number(v)) ? Number(v) : undefined)) },
		weight: { ...l.weight, ...read(own.weight, (_, v) => nativeWeight(v)) },
		leading: { ...l.leading, ...read(own.leading, (_, v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : undefined)) },
		tracking: { ...l.tracking, ...read(own.tracking, (_, v) => (Number.isFinite(Number.parseFloat(v)) ? Number.parseFloat(v) : undefined)) },
		density: { ...l.density, ...read(own.density, (k, v) => {
			const n = points(v)
			return n === undefined ? undefined : touchRoles.includes(k) ? Math.max(n, touchTarget) : n
		}) },
		motion: { ...l.motion, ...read(own.motion, (k, v) =>
			k.startsWith("ease") ? bezier(v) : k.startsWith("spring") ? undefined : k === "press" || k === "pop" ? (Number.isFinite(Number(v)) ? Number(v) : undefined) : k === "shift" ? points(v) : millis(v)) },
		typography: typography as unknown as NativeLanguage["typography"],
		elevation: { ...l.elevation, ...elevation } as NativeLanguage["elevation"],
	}
}

const resolve = (value: ThemeValue): Theme => {
	const name: LanguageName = value.name in languages ? (value.name as LanguageName) : "default"
	const l = withTheme(languages[name], value.custom)
	const dark = value.scheme === "dark"
	const { opacity: _opacity, ...lifts } = l.elevation
	const monospace = value.fonts.mono ?? (value.os === "android" ? "monospace" : "Menlo")
	// a hairline is one pixel of the screen, once its density is known
	const hairline = value.scale === undefined || value.scale <= 1 ? l.stroke.hairline : 1 / value.scale
	return {
		name,
		scheme: value.scheme,
		os: value.os === "android" ? "android" : "ios",
		textScale: value.textScale ?? 1,
		monospace,
		color: surfaces(pick(l.color, dark), dark, value.os),
		status: pick(l.status, dark),
		priority: pick(l.priority, dark),
		choice: pick(l.choice, dark),
		signal: pick(l.signal, dark),
		font: l.font,
		space: l.space,
		type: Object.fromEntries(
			Object.entries(l.typography).map(([role, r]) => {
				// a code role is monospaced on every phone, in the app's own family or the platform's
				const family = value.fonts[r.family] ?? (r.family === "mono" ? monospace : undefined)
				return [role, {
					...(family === undefined ? {} : { fontFamily: family }),
					fontSize: r.size,
					fontWeight: r.weight,
					lineHeight: r.lineHeight,
					letterSpacing: r.tracking,
				}]
			}),
		) as Of<TypeRoleName, TypeStyle>,
		weight: l.weight,
		leading: l.leading,
		tracking: l.tracking,
		stroke: { ...l.stroke, hairline },
		corner: l.corner,
		shadow: Object.fromEntries(Object.entries(lifts).map(([k, pair]) => [k, shadowOf(pair[dark ? 1 : 0])])) as Theme["shadow"],
		density: l.density,
		icon: l.icon,
		state: l.state,
		motion: value.reduceMotion ? { ...l.motion, ...reducedMotion } : l.motion,
	}
}

/** A line height in points for text of `size`, at the theme's leading for `role`. */
export const lineOf = (t: Theme, role: keyof Theme["leading"], size: number): number => Math.round(size * t.leading[role])

/**
 * The corner of a piece set `gap` inside another, so the two curves stay concentric: the outer corner
 * less the gap. A segment in a segmented track is `nested(t.corner.control, t.space.xxs)`. The web
 * writes the same as `calc(${corner.control} - ${space.xxs})`.
 */
export const nested = (outer: number, gap: number): number => Math.max(0, outer - gap)

/** Letter-spacing in points for text of `size`, at the theme's tracking for `role`. */
export const trackOf = (t: Theme, role: keyof Theme["tracking"], size: number): number => Math.round(size * t.tracking[role] * 100) / 100

/** The reader's text size past which a row stacks its pieces: the system's accessibility sizes. */
export const LARGE_TEXT = 1.4

/** The default language in light, with the system's fonts: what a piece draws in without a provider. */
export const defaultTheme: ThemeValue = { name: "default", scheme: "light", reduceMotion: false, fonts: {} }

const resolved = new Map<string, Theme>()

/** A theme value's resolved values, made once per value. */
export const themeFor = (value: ThemeValue): Theme => {
	const key = JSON.stringify([value.name, value.scheme, value.reduceMotion, value.os === "android", value.scale, value.textScale ?? 1, value.fonts.sans, value.fonts.mono, value.fonts.serif, value.custom ?? null])
	let theme = resolved.get(key)
	if (theme === undefined) {
		theme = resolve(value)
		resolved.set(key, theme)
	}
	return theme
}

/** The theme a piece's `h` (or `$`) reads: its component lists `theme: themeSource` in `reads`. */
export const themeOf = (from: object): Theme =>
	themeFor((from as { readonly reads?: { readonly theme?: ThemeValue } }).reads?.theme ?? defaultTheme)

/**
 * A piece's styles from the theme, made once per theme rather than on every render:
 * `const styles = themed((t) => ({ root: { padding: t.space.lg } }))`, then `styles(themeOf(h)).root`.
 */
export const themed = <S>(make: (t: Theme) => S): ((t: Theme) => S) => {
	const cache = new WeakMap<Theme, S>()
	return (t) => {
		let styles = cache.get(t)
		if (styles === undefined) {
			styles = t.os === "android" ? keepRounded(make(t)) : make(t)
			cache.set(t, styles)
		}
		return styles
	}
}

const corners = ["borderRadius", "borderTopLeftRadius", "borderTopRightRadius", "borderBottomLeftRadius", "borderBottomRightRadius", "borderTopStartRadius", "borderTopEndRadius", "borderBottomStartRadius", "borderBottomEndRadius"]

/**
 * Android only: every rounded style keeps its own native view. React Native folds a view that draws
 * nothing (rounded corners alone draw nothing) into its parent; when a background arrives later, the
 * view Android makes for it loses its corners and stays square. `collapsable: false` keeps the view,
 * so a dot or a pill that turns on later is round.
 */
export const keepRounded = <S>(styles: S): S => {
	if (typeof styles !== "object" || styles === null) return styles
	const out: Record<string, unknown> = {}
	for (const [name, style] of Object.entries(styles)) {
		out[name] = typeof style === "object" && style !== null && !Array.isArray(style) && corners.some((c) => c in style) ? { ...style, collapsable: false } : style
	}
	return out as S
}

const channels = (hex: string) => {
	const n = Number.parseInt(hex.slice(1, 7), 16)
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const
}

/**
 * `color-mix(in srgb, a amount%, b)` for six-digit hex colors, as the browser's styles mix a tone with
 * its surface: `mix(t.color.danger, t.color.panel, 0.14)`.
 */
export const mix = (a: string, b: string, amount: number): string => {
	const x = channels(a)
	const y = channels(b)
	return `#${x.map((c, i) => Math.round(c * amount + y[i]! * (1 - amount)).toString(16).padStart(2, "0")).join("")}`
}

/** A tone a step toward black, as the theme deepens its accent: a held solid button of another tone. */
export const deepen = (hex: string): string => mix(hex, "#000000", 0.88)

/** A color at an opacity, for a scrim or a pressed tint: `alpha(t.color.fg, 0.08)`. */
export const alpha = (hex: string, amount: number): string => {
	const [r, g, b] = channels(hex)
	return `rgba(${r}, ${g}, ${b}, ${amount})`
}

// ---- The provider --------------------------------------------------------------------------------

export const ThemeProviderProps = Schema.Struct({
	/** the design language: "default" or a theme such as "midnight"; "default" when left out */
	name: Schema.optional(Schema.String),
	/** your own accent and feel over the language, the object the browser's `createAppTheme` takes: `defineTheme({ accent: "#0f766e" })` */
	theme: Schema.optional(ThemeOptions),
	/** light, dark, or the system's ("system", the default), which it follows as it changes */
	scheme: Schema.optional(Schema.Literals(["system", "light", "dark"])),
	/** fonts the app has loaded, by family: `{ sans: "Inter" }`; the system's own where left out */
	fonts: Schema.optional(ThemeValue.fields.fonts),
})
export type ThemeProviderProps = typeof ThemeProviderProps.Type

const ThemeMessage = UiSchema.TaggedEnum({
	ChangedSystemScheme: { scheme: Schema.Literals(["light", "dark"]) },
	ChangedReduceMotion: { enabled: Schema.Boolean },
	FoundDevice: { os: Schema.String, scale: Schema.Number },
	ChangedTextScale: { scale: Schema.Number },
})

const ThemeModel = Schema.Struct({ system: Schema.Literals(["light", "dark"]), reduceMotion: Schema.Boolean, os: Schema.String, scale: Schema.Number, textScale: Schema.Number })

/** The scheme the provider pins, from its own prop or its theme's: none follows the system. */
const schemeOf = (props: ThemeProviderProps) => {
	const scheme = props.scheme ?? props.theme?.scheme
	return scheme === "light" || scheme === "dark" ? scheme : undefined
}

const valueOf = (props: ThemeProviderProps, model: typeof ThemeModel.Type): ThemeValue => ({
	name: props.name ?? "default",
	scheme: schemeOf(props) ?? model.system,
	reduceMotion: model.reduceMotion,
	os: model.os,
	scale: model.scale,
	textScale: model.textScale,
	fonts: props.fonts ?? {},
	...(props.theme === undefined ? {} : { custom: props.theme }),
})

// the device's platform and pixel density, read once as the provider starts
const platform = Subscription.make("platform", Stream.fromEffect(Effect.zipWith(Native.Device.useSync((d) => d.os), Dimensions.get, (os, { window }) => ThemeMessage.FoundDevice({ os, scale: window.scale }))))

const ThemeOwner = Native.component({
	name: "Theme",
	props: ThemeProviderProps,
	model: ThemeModel,
	message: ThemeMessage,
	shares: { key: ThemeKey, value: ({ props, model }) => valueOf(props, model), schema: ThemeValue },
}).make({
	init: () => ({ system: "light", reduceMotion: false, os: "unknown", scale: 1, textScale: 1 }),
	update: {
		ChangedSystemScheme: ($, { scheme }) => $.evolve({ system: scheme }),
		ChangedReduceMotion: ($, { enabled }) => $.evolve({ reduceMotion: enabled }),
		FoundDevice: ($, { os, scale }) => $.evolve({ os, scale }),
		ChangedTextScale: ($, { scale }) => $.evolve({ textScale: scale }),
	},
	subscriptions: ({ props, model }) => [
		// the status bar's text and icons in the scheme's contrast; Android draws the app under them
		StatusBar.configure({ style: valueOf(props, model).scheme === "dark" ? "light-content" : "dark-content" }),
		props.scheme === "light" || props.scheme === "dark"
			? null
			: Appearance.onChange((scheme) => ThemeMessage.ChangedSystemScheme({ scheme })),
		AccessibilityInfo.onChange("reduceMotion", (enabled) => ThemeMessage.ChangedReduceMotion({ enabled })),
		platform,
		// the reader's text size, now and as they change it in Settings
		Dimensions.onChange(({ window }) => ThemeMessage.ChangedTextScale({ scale: window.fontScale })),
	],
	parts: (p, model) => themeFor(valueOf(p.props, model)),
})

/**
 * Gives the pieces inside it a design language and a scheme, following the system's light or dark
 * and its reduce-motion setting. It draws nothing: paint the screen from the theme `view` is given.
 *
 *   ThemeProvider(h, { props: { name: "midnight" }, view: (t) => h.view.style({ flex: 1, backgroundColor: t.color.app }).children(...) })
 *
 * Your own accent, type and shape go in `theme`, the object the browser's `createAppTheme` takes:
 *
 *   ThemeProvider(h, { props: { theme: brand }, view: ... })
 */
export const ThemeProvider = <M, R = never>(h: Native.H<M>, options: {
	readonly key?: string | undefined
	readonly props?: ThemeProviderProps | undefined
	readonly view: (theme: Theme) => View.Content<M, R>
}): View.Content<M, R> =>
	ThemeOwner(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: options.props ?? {},
		view: options.view,
	}) as View.Content<M, R>

// one object, so a render that changes nothing else leaves the ripple alone
const ripple = { color: "rgba(128,128,128,0.24)" }
/**
 * How a pressable piece answers a press: its pressed style, and the ripple Android draws. The kit
 * draws the ripple only on Android, so it goes on every platform:
 * `Pressable(h, { onPress, props: { ...pressFeedback(s.pressed), hitSlop: 8 } })`.
 */
export const pressFeedback = (pressedStyle?: Native.ViewStyle) => ({ pressedStyle, android_ripple: ripple })

/** How long a finger rests before a hold counts: the same for a menu, a drag and a block's handle. */
export const holdDelay = 300
