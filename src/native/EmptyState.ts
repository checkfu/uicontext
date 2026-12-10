import type * as Native from "@effect/ui-native/Native"
import { EMPTY_ART_GRID, emptyArt, type EmptyArtName, type EmptyArtTone } from "../EmptyArt.core.ts"
import { Drawing, Shape, type ShapeOptions } from "./Icon.ts"
import { type Theme, themed, themeOf } from "./Theme.ts"

// Empty State on a phone: what a screen shows when there's nothing here yet: what isn't here, why,
// and the one thing to do about it.
//
//   EmptyState(h, { title: "No connectors yet", hint: "Connected apps show here.", actions: Button(h, { label: "Connect an app", onPress: Msg.Connect() }) })

export interface EmptyStateOptions<C, A = never> {
	/** what isn't here, plainly: "No connectors yet" */
	readonly title: string
	/** why, or what will appear here: "Connected apps show here. Agents use only the ones you connect." */
	readonly hint?: string
	/** one character or symbol, decorative */
	readonly icon?: string
	/** a drawing over the title, decorative: one of the kit's (`tray`, `views`, `statuses`, `drafts`, `docs`), or the app's own */
	readonly art?: EmptyArtName | A
	/** the one thing to do about it: usually a single Button */
	readonly actions?: C
	/** the title's heading level, when the empty state stands for a whole screen or section; plain text by default */
	readonly headingLevel?: 2 | 3
	/** `compact` inside a list or a panel; `comfortable`, for a screen or section, by default */
	readonly density?: "comfortable" | "compact"
	/** @deprecated Use `headingLevel`. */
	readonly heading?: "h2" | "h3" | "p"
	/** @deprecated Use `density`. */
	readonly variant?: "page" | "compact"
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string
}

const styles = themed((t) => ({
	root: { alignItems: "center", justifyContent: "center", gap: t.space.sm, paddingVertical: t.space.xxl, paddingHorizontal: t.space.xl },
	compact: { flexGrow: 1, gap: t.space.xs, paddingHorizontal: t.space.xxl },
	icon: { fontSize: t.font.xl, lineHeight: t.font.xl, color: t.color.faint },
	art: { marginBottom: t.space.xs },
	title: { ...t.type.section, fontSize: t.font.lg, color: t.color.fg, textAlign: "center" },
	compactTitle: { ...t.type.cardTitle, fontSize: t.font.base },
	hint: { ...t.type.body, maxWidth: t.density.prose / 2, color: t.color.muted, textAlign: "center" },
	compactHint: { fontSize: t.font.sm },
	actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: t.space.md, marginTop: t.space.sm },
} as const))

const toneOf = (t: Theme, tone: EmptyArtTone): Omit<ShapeOptions, "d"> => {
	switch (tone) {
		case "outline":
			return { stroke: t.color.muted, strokeWidth: 1.5 }
		case "surface":
			return { fill: t.color.hover }
		case "accent":
			return { fill: t.color.accent }
		case "accentLine":
			return { stroke: t.color.accent, strokeWidth: 1.5 }
		case "onAccent":
			return { stroke: t.color.accentFg, strokeWidth: 1.75 }
	}
}

/** One of the kit's empty-state drawings, in the theme's colors. EmptyState's `art` draws it. */
export const EmptyArt = <M>(h: Native.H<M>, name: EmptyArtName, width = 120) => {
	const t = themeOf(h)
	return Drawing(h, { width, height: (width * EMPTY_ART_GRID.height) / EMPTY_ART_GRID.width, grid: EMPTY_ART_GRID }, emptyArt[name].map((shape, i) => Shape(h, { key: String(i), d: shape.d, ...toneOf(t, shape.tone) })))
}

/** A purposeful empty state: what isn't here, why, and what to do. */
export const EmptyState = <M, C extends Native.NoTextInput<M> = never, A extends Native.NoTextInput<M> = never>(h: Native.H<M>, options: EmptyStateOptions<C, A>) => {
	const s = styles(themeOf(h))
	const heading = options.headingLevel !== undefined || options.heading === "h2" || options.heading === "h3"
	const compact = (options.density ?? (options.variant === "compact" ? "compact" : "comfortable")) === "compact"
	return h.view
		.style({ ...s.root, ...(compact ? s.compact : {}) })
		.prop("testID", options.testID)
		.children(
			options.art !== undefined &&
				h.view
					.style(s.art)
					.prop("importantForAccessibility", "no-hide-descendants")
					.prop("accessibilityElementsHidden", true)
					.children(typeof options.art === "string" ? EmptyArt(h, options.art as EmptyArtName, compact ? 84 : 120) : (options.art as Native.NoTextInput<M>)),
			options.icon !== undefined &&
				h.text.style(s.icon).prop("importantForAccessibility", "no").prop("accessibilityElementsHidden", true).children(options.icon),
			h.text
				.style({ ...s.title, ...(compact ? s.compactTitle : {}) })
				.prop("role", heading ? "heading" : undefined)
				.children(options.title),
			options.hint !== undefined && h.text.style({ ...s.hint, ...(compact ? s.compactHint : {}) }).children(options.hint),
			// widened, so an older TypeScript doesn't chase the generic through children
			options.actions !== undefined &&
				h.view.style(s.actions).children(options.actions as Native.NoTextInput<M>),
		)
}
