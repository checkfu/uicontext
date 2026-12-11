import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { pageHeaderLabels } from "../locale/en/pageHeader.ts"
import { Icon } from "./Icon.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"

const { t } = labels(pageHeaderLabels)

// PageHeader on a phone: a screen's title, with what it's for, its facts and its actions. A pushed
// screen leads with a back button named for the screen under it, where the browser shows a
// breadcrumb.
//
//   PageHeader(h, { title: "Checkout redesign", description: "Owned by Design",
//     back: { label: "Projects", onPress: Msg.PressedBack() }, actions: Button(h, { label: "Share", onPress: Msg.Shared() }) })

export interface PageHeaderOptions<M, R = never> {
	/** The page's name, as its heading. */
	readonly title: string
	/** 1 for a screen's title, 2 or 3 for a section inside one: a smaller title. 1 by default. */
	readonly headingLevel?: 1 | 2 | 3 | undefined
	/** The heading's native id, so a region can name itself by it. */
	readonly titleId?: string | undefined
	/** A sentence under the title on what the page is for. */
	readonly description?: string | undefined
	/** Buttons at the end of the title row, such as New or Share. */
	readonly actions?: Native.NoTextInput<M, R> | undefined
	/** Where the page sits, above the title. On a phone `back` usually says it better. */
	readonly breadcrumb?: Native.NoTextInput<M, R> | undefined
	/** Something right after the title, such as a status badge or a favorite button. */
	readonly accessory?: Native.NoTextInput<M, R> | undefined
	/** A line of facts under the title: an owner, a date, a count. */
	readonly metadata?: Native.NoTextInput<M, R> | undefined
	/** `compact` for dense screens and sheets: a smaller title and tighter gaps; `comfortable` by default. */
	readonly density?: "comfortable" | "compact" | undefined
	/** The screen under this one: a back button named for it, and what a press sends (the Router's Back). */
	readonly back?: { readonly label: string; readonly onPress: M } | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	header: { gap: t.space.lg, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.md },
	compactHeader: { gap: t.space.sm, paddingTop: t.space.md, paddingBottom: t.space.sm },
	row: { flexDirection: "row", alignItems: "flex-start", gap: t.space.lg },
	body: { flex: 1, minWidth: 0, gap: t.space.xs },
	titleRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	title: { ...t.type.pageTitle, color: t.color.fg, flexShrink: 1 },
	section: { ...t.type.section, color: t.color.fg, flexShrink: 1 },
	compactTitle: { ...t.type.section },
	description: { ...t.type.body, color: t.color.muted },
	compactDescription: { fontSize: t.font.sm },
	actions: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	back: {
		flexDirection: "row",
		alignItems: "center",
		alignSelf: "flex-start",
		gap: t.space.xxs,
		minHeight: t.density.control,
		marginStart: -t.space.sm,
		marginVertical: -t.space.md,
		paddingEnd: t.space.md,
		paddingStart: t.space.xs,
		borderRadius: t.corner.control,
	},
	backPressed: { opacity: t.state.pressed },
	backLabel: { ...t.type.control, fontSize: t.font.base, color: t.color.accent, flexShrink: 1 },
} as const))

export const PageHeader = <M, R = never>(h: Native.H<M>, options: PageHeaderOptions<M, R>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const compact = options.density === "compact"
	const level = options.headingLevel ?? 1
	const back = options.back
	return h.view
		.style({ ...s.header, ...(compact ? s.compactHeader : {}) })
		.prop("testID", options.testID)
		.children(
			back !== undefined &&
				Pressable(h, { onPress: back.onPress, props: { ...pressFeedback(s.backPressed), hitSlop: 4 } })
					.style(s.back)
					.prop("role", "button")
					.prop("accessibilityLabel", t(h, "pageHeader.back", { screen: back.label }))
					.children(
						Icon(h, "back", { size: 20, color: theme.color.accent }),
						h.text.style(s.backLabel).prop("numberOfLines", 1).children(back.label),
					),
			options.breadcrumb !== undefined && h.view.prop("accessibilityLabel", t(h, "pageHeader.breadcrumb")).children(options.breadcrumb),
			h.view.style(s.row).children(
				h.view.style(s.body).children(
					h.view.style(s.titleRow).children(
						h.text
							.style({ ...(level === 1 ? s.title : s.section), ...(compact ? s.compactTitle : {}) })
							.prop("role", "heading")
							.prop("nativeID", options.titleId)
							.children(options.title),
						options.accessory,
					),
					options.metadata,
					options.description !== undefined &&
						h.text.style({ ...s.description, ...(compact ? s.compactDescription : {}) }).children(options.description),
				),
				options.actions !== undefined && h.view.style(s.actions).children(options.actions),
			),
		)
}
