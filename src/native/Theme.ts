import * as AccessibilityInfo from "@effect/ui-native/kit/AccessibilityInfo"
import * as Appearance from "@effect/ui-native/kit/Appearance"
import * as Native from "@effect/ui-native/Native"
import type { View } from "effect/ui"
import { Subscription, UiSchema } from "effect/ui"
import { Schema, Stream } from "effect"
import { ThemeKey, themeSource, ThemeValue } from "../theme/key.ts"
import { type LanguageName, languages, type NativeLanguage, reducedMotion, type Shadow, type TypeRoleName } from "./tokens.ts"

export { ThemeKey, themeSource, ThemeValue }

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
	readonly fontFamily?: string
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
	/** a monospace family the platform has, or the app's own `fonts.mono` */
	readonly monospace: string
	readonly color: Of<keyof NativeLanguage["color"], string>
	readonly status: Of<keyof NativeLanguage["status"], string>
	readonly priority: Of<keyof NativeLanguage["priority"], string>
	readonly choice: Of<keyof NativeLanguage["choice"], string>
	readonly signal: Of<keyof NativeLanguage["signal"], string>
	readonly font: NativeLanguage["font"]
	readonly space: NativeLanguage["space"]
	readonly type: Of<TypeRoleName, TypeStyle>
	readonly weight: NativeLanguage["weight"]
	readonly stroke: NativeLanguage["stroke"]
	readonly corner: NativeLanguage["corner"]
	readonly shadow: Of<Exclude<keyof NativeLanguage["elevation"], "opacity">, ShadowStyle>
	readonly density: NativeLanguage["density"]
	readonly icon: NativeLanguage["icon"]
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

const resolve = (value: ThemeValue): Theme => {
	const name: LanguageName = value.name in languages ? (value.name as LanguageName) : "default"
	const l = languages[name]
	const dark = value.scheme === "dark"
	const { opacity: _opacity, ...lifts } = l.elevation
	const monospace = value.fonts.mono ?? (value.os === "android" ? "monospace" : "Menlo")
	return {
		name,
		scheme: value.scheme,
		os: value.os === "android" ? "android" : "ios",
		monospace,
		color: pick(l.color, dark),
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
		stroke: l.stroke,
		corner: l.corner,
		shadow: Object.fromEntries(Object.entries(lifts).map(([k, pair]) => [k, shadowOf(pair[dark ? 1 : 0])])) as Theme["shadow"],
		density: l.density,
		icon: l.icon,
		motion: value.reduceMotion ? { ...l.motion, ...reducedMotion } : l.motion,
	}
}

/** The default language in light, with the system's fonts: what a piece draws in without a provider. */
export const defaultTheme: ThemeValue = { name: "default", scheme: "light", reduceMotion: false, fonts: {} }

const resolved = new Map<string, Theme>()

/** A theme value's resolved values, made once per value. */
export const themeFor = (value: ThemeValue): Theme => {
	const key = JSON.stringify([value.name, value.scheme, value.reduceMotion, value.os === "android", value.fonts.sans, value.fonts.mono, value.fonts.serif])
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
			styles = make(t)
			cache.set(t, styles)
		}
		return styles
	}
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

/** A color at an opacity, for a scrim or a pressed tint: `alpha(t.color.fg, 0.08)`. */
export const alpha = (hex: string, amount: number): string => {
	const [r, g, b] = channels(hex)
	return `rgba(${r}, ${g}, ${b}, ${amount})`
}

// ---- The provider --------------------------------------------------------------------------------

export const ThemeProviderProps = Schema.Struct({
	/** the design language: "default" or a theme such as "midnight"; "default" when left out */
	name: Schema.optional(Schema.String),
	/** light, dark, or the system's ("system", the default), which it follows as it changes */
	scheme: Schema.optional(Schema.Literals(["system", "light", "dark"])),
	/** fonts the app has loaded, by family: `{ sans: "Inter" }`; the system's own where left out */
	fonts: Schema.optional(ThemeValue.fields.fonts),
})
export type ThemeProviderProps = typeof ThemeProviderProps.Type

const ThemeMessage = UiSchema.TaggedEnum({
	ChangedSystemScheme: { scheme: Schema.Literals(["light", "dark"]) },
	ChangedReduceMotion: { enabled: Schema.Boolean },
	FoundOs: { os: Schema.String },
})

const ThemeModel = Schema.Struct({ system: Schema.Literals(["light", "dark"]), reduceMotion: Schema.Boolean, os: Schema.String })

const valueOf = (props: ThemeProviderProps, model: typeof ThemeModel.Type): ThemeValue => ({
	name: props.name ?? "default",
	scheme: props.scheme === "light" || props.scheme === "dark" ? props.scheme : model.system,
	reduceMotion: model.reduceMotion,
	os: model.os,
	fonts: props.fonts ?? {},
})

// the device's platform, read once as the provider starts
const platform = Subscription.make("platform", Stream.fromEffect(Native.Device.useSync((d) => ThemeMessage.FoundOs({ os: d.os }))))

const ThemeOwner = Native.component({
	name: "Theme",
	props: ThemeProviderProps,
	model: ThemeModel,
	message: ThemeMessage,
	shares: { key: ThemeKey, value: ({ props, model }) => valueOf(props, model), schema: ThemeValue },
}).make({
	init: () => ({ system: "light", reduceMotion: false, os: "unknown" }),
	update: {
		ChangedSystemScheme: ($, { scheme }) => $.evolve({ system: scheme }),
		ChangedReduceMotion: ($, { enabled }) => $.evolve({ reduceMotion: enabled }),
		FoundOs: ($, { os }) => $.evolve({ os }),
	},
	subscriptions: ({ props }) => [
		props.scheme === "light" || props.scheme === "dark"
			? null
			: Appearance.onChange((scheme) => ThemeMessage.ChangedSystemScheme({ scheme })),
		AccessibilityInfo.onChange("reduceMotion", (enabled) => ThemeMessage.ChangedReduceMotion({ enabled })),
		platform,
	],
	parts: (p, model) => themeFor(valueOf(p.props, model)),
})

/**
 * Gives the pieces inside it a design language and a scheme, following the system's light or dark
 * and its reduce-motion setting. It draws nothing: paint the screen from the theme `view` is given.
 *
 *   ThemeProvider(h, { props: { name: "midnight" }, view: (t) => h.view.style({ flex: 1, backgroundColor: t.color.app }).children(...) })
 */
export const ThemeProvider = <M, R = never>(h: Native.H<M>, options: {
	readonly key?: string
	readonly props?: ThemeProviderProps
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
