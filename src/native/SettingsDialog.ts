import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { settingsLabels } from "../locale/en/settings.ts"
import { matchingPages, type SettingsGroup } from "../SettingsDialog.core.ts"
import { a11yState } from "./AccessibilityState.ts"
import { GlyphView } from "./Glyph.ts"
import { Sheet } from "./Sheet.ts"
import { pressFeedback, themed, themeOf } from "./Theme.ts"

export { matchingPages, type SettingsGroup, type SettingsPage } from "../SettingsDialog.core.ts"

const { t } = labels(settingsLabels)

// SettingsDialog on a phone: settings in a sheet over the app, its pages a row of tabs above the open
// one, with a search that narrows them. It takes the browser's options; the page is the caller's.

const styles = themed((t) => ({
	search: {
		...t.type.body,
		fontSize: t.font.lg,
		lineHeight: undefined,
		color: t.color.fg,
		minHeight: t.density.control,
		paddingHorizontal: t.space.lg,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
		backgroundColor: t.color.panel,
	},
	tabs: { flexGrow: 0 },
	tabsBody: { gap: t.space.xs, paddingVertical: t.space.sm },
	tab: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.control, paddingHorizontal: t.space.md, borderRadius: t.corner.pill },
	tabOn: { backgroundColor: t.color.selected },
	pressed: { backgroundColor: t.color.hover },
	tabText: { ...t.type.control, color: t.color.muted },
	tabTextOn: { color: t.color.fg, fontWeight: t.weight.medium },
	empty: { ...t.type.meta, color: t.color.muted, paddingVertical: t.space.sm },
} as const))

export interface SettingsDialogOptions<M, R = never> {
	readonly key?: string | undefined
	readonly open: boolean
	readonly onOpenChange: (open: boolean) => M | undefined
	readonly title: string
	readonly groups: ReadonlyArray<SettingsGroup>
	readonly value: string
	readonly onChange: (value: string) => M
	readonly query?: string | undefined
	readonly onQuery?: ((query: string) => M) | undefined
	readonly children: Exclude<Native.NoTextInput<M, R>, ReadonlyArray<unknown>>
}

export const SettingsDialog = <M, R = never>(h: Native.H<M>, options: SettingsDialogOptions<M, R>) => {
	const s = styles(themeOf(h))
	const theme = themeOf(h)
	const query = options.query ?? ""
	const shown = options.onQuery === undefined ? options.groups : matchingPages(options.groups, query)
	const pages = shown.flatMap((group) => group.pages)
	return Sheet(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		open: options.open,
		onOpenChange: options.onOpenChange,
		title: options.title,
		size: "lg",
		children: [
			options.onQuery !== undefined &&
				h.input
					.style(s.search)
					.value(query)
					.placeholder(t(h, "settings.search"))
					.prop("placeholderTextColor", theme.color.faint)
					.prop("autoCorrect", false)
					.prop("autoCapitalize", "none")
					.prop("returnKeyType", "search")
					.prop("accessibilityLabel", t(h, "settings.search"))
					.on("input", ({ value }) => options.onQuery!(value))
					.on("submit", () => (pages[0] === undefined ? undefined : options.onChange(pages[0].value))),
			h.scroll
				.style(s.tabs)
				.prop("horizontal", true)
				.prop("showsHorizontalScrollIndicator", false)
				.contentContainerStyle(s.tabsBody)
				.prop("accessibilityLabel", t(h, "settings.sections"))
				.children(
					...pages.map((page) => {
						const on = page.value === options.value
						return Pressable(h, { onPress: options.onChange(page.value), props: { ...pressFeedback(s.pressed) } })
							.key(page.value)
							.style({ ...s.tab, ...(on ? s.tabOn : {}) })
							.prop("role", "tab")
							.prop("accessibilityLabel", page.label)
							.prop("accessibilityState", a11yState({ selected: on }))
							.children(page.glyph !== undefined && GlyphView(h, page.glyph), h.text.style({ ...s.tabText, ...(on ? s.tabTextOn : {}) }).children(page.label))
					}),
				),
			pages.length === 0 && h.text.style(s.empty).prop("accessibilityLiveRegion", "polite").children(t(h, "settings.noMatch", { query: query.trim() })),
			options.children,
		],
	})
}
