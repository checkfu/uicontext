import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { buttonStyle } from "./Button.ts"
import { Dialog } from "./Dialog.ts"
import { GlyphView } from "./Glyph.ts"
import { labels } from "./Locale.ts"
import { settingsLabels } from "./locale/en/settings.ts"
import { matchingPages, type SettingsGroup } from "./SettingsDialog.core.ts"
import { liveRegion, sx } from "./Sx.ts"
import { color, corner, density, font, space, stroke, weight } from "./tokens.stylex.ts"

export { matchingPages, type SettingsGroup, type SettingsPage } from "./SettingsDialog.core.ts"

const { t } = labels(settingsLabels)

// SettingsDialog: settings in a window over the app, so the work behind stays where it was. A
// column of pages in groups, with a search that narrows them (Enter opens the first found), beside
// the page that's open. On a phone it fills the screen and the pages are a row of tabs above the
// page. The Model owns which page is open, what's typed and whether it's open; the page itself is
// the caller's, usually a SettingsBody with `headingLevel: 2`, which the window pads.
//
//   SettingsDialog(h, {
//     open: model.settings,
//     onOpenChange: (open) => Msg.ToggledSettings({ open }),
//     title: "Settings",
//     groups: [{ pages: [{ value: "appearance", label: "Appearance", keywords: "theme dark" }] }],
//     value: model.page,
//     onChange: (page) => Msg.OpenedPage({ page }),
//     query: model.query,
//     onQuery: (query) => Msg.TypedQuery({ query }),
//     children: page(h, model.page),
//   })

const PHONE = "@media (max-width: 639px)"

const styles = stylex.create({
	window: {
		width: { default: "min(100%, 960px)", [PHONE]: "100%" },
		blockSize: { default: "min(85%, 600px)", [PHONE]: "92%" },
		maxBlockSize: { default: "min(85%, 600px)", [PHONE]: "92%" },
		overflow: "hidden",
	},
	layout: {
		display: "grid",
		gridTemplateColumns: { default: "232px minmax(0, 1fr)", [PHONE]: "minmax(0, 1fr)" },
		gridTemplateRows: { default: "minmax(0, 1fr)", [PHONE]: "auto minmax(0, 1fr)" },
		blockSize: "100%",
		position: "relative",
	},
	close: { position: "absolute", insetBlockStart: space.sm, insetInlineEnd: space.sm, zIndex: 1 },
	nav: {
		display: "flex",
		flexDirection: { default: "column", [PHONE]: "row" },
		gap: { default: space.xxs, [PHONE]: space.xs },
		minBlockSize: 0,
		overflowY: { default: "auto", [PHONE]: "hidden" },
		overflowX: { default: "hidden", [PHONE]: "auto" },
		overscrollBehavior: "contain",
		scrollbarWidth: { default: null, [PHONE]: "none" },
		// on a phone the row of pages stops short of the close button
		padding: { default: space.md, [PHONE]: `${space.md} calc(${density.control} + ${space.md}) ${space.sm} ${space.lg}` },
		borderInlineEndWidth: { default: stroke.hairline, [PHONE]: 0 },
		borderBlockEndWidth: { default: 0, [PHONE]: stroke.hairline },
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: { default: color.sidebar, [PHONE]: "transparent" },
	},
	title: { margin: 0, paddingInline: space.sm, paddingBlock: space.xs, fontSize: font.base, fontWeight: weight.semibold, color: color.fg, display: { default: "block", [PHONE]: "none" } },
	search: {
		boxSizing: "border-box",
		inlineSize: "100%",
		minBlockSize: density.control,
		marginBlockEnd: space.sm,
		paddingInline: space.sm,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		display: { default: "block", [PHONE]: "none" },
	},
	group: { display: "flex", flexDirection: { default: "column", [PHONE]: "row" }, gap: { default: space.xxs, [PHONE]: space.xs }, flexShrink: 0 },
	groupLabel: {
		margin: 0,
		paddingInline: space.sm,
		paddingBlockStart: space.md,
		paddingBlockEnd: space.xxs,
		fontSize: font.xs,
		fontWeight: weight.medium,
		color: color.muted,
		display: { default: "block", [PHONE]: "none" },
	},
	page: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		flexShrink: 0,
		minBlockSize: { default: density.navRow, [PHONE]: density.control },
		paddingInline: { default: space.sm, [PHONE]: space.md },
		borderWidth: 0,
		borderRadius: { default: corner.control, [PHONE]: corner.pill },
		backgroundColor: {
			default: "transparent",
			":hover:not([aria-current=page])": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([aria-current=page])": color.selected,
		},
		color: { default: color.muted, ":is([aria-current=page])": color.fg },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: { default: weight.regular, ":is([aria-current=page])": weight.medium },
		textAlign: "start",
		whiteSpace: "nowrap",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focus})`,
	},
	empty: { margin: 0, paddingInline: space.sm, paddingBlock: space.md, fontSize: font.sm, color: color.muted },
	// the open page scrolls on its own
	content: {
		display: "flex",
		flexDirection: "column",
		minBlockSize: 0,
		minInlineSize: 0,
		overflowY: "auto",
		overscrollBehavior: "contain",
		paddingBlock: { default: space.xl, [PHONE]: space.lg },
		paddingInline: { default: space.xxl, [PHONE]: space.lg },
	},
})

export interface SettingsDialogOptions<M, C extends View.Input<M, unknown>> {
	readonly key?: string | undefined
	readonly open: boolean
	/** a request to open or close: Escape, a press beside the window */
	readonly onOpenChange: (open: boolean) => M | undefined
	/** the window's name: "Settings" */
	readonly title: string
	readonly groups: ReadonlyArray<SettingsGroup>
	/** the open page's value */
	readonly value: string
	readonly onChange: (value: string) => M
	/** what's typed in the search; leave out `onQuery` for no search */
	readonly query?: string | undefined
	readonly onQuery?: ((query: string) => M) | undefined
	/** the open page */
	readonly children: C
}

export const SettingsDialog = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, options: SettingsDialogOptions<M, C>) => {
	const query = options.query ?? ""
	const shown = options.onQuery === undefined ? options.groups : matchingPages(options.groups, query)
	const first = shown[0]?.pages[0]
	return Dialog(h, {
		key: options.key,
		open: options.open,
		onOpenChange: options.onOpenChange,
		title: options.title,
		hideTitle: true,
		style: styles.window,
		children: h.div.attrs(sx(styles.layout)).children(
			h.nav.attrs({ "aria-label": t(h, "settings.sections"), ...sx(styles.nav) }).children(
				h.p.attrs({ "aria-hidden": "true", ...sx(styles.title) }).children(options.title),
				options.onQuery !== undefined &&
					h.input
						.attrs({ type: "text", role: "searchbox", placeholder: t(h, "settings.search"), "aria-label": t(h, "settings.search"), autocomplete: "off", spellcheck: "false", ...sx(styles.search) })
						.value(query)
						.on("input", ({ value }) => options.onQuery!(value))
						.on("keydown", ({ key, composing }) => (key === "Enter" && !composing && first !== undefined ? options.onChange(first.value) : undefined), { preventDefault: true }),
				...shown.map((group, index) =>
					h.div.key(group.label ?? `group-${index}`).attrs({ role: "group", "aria-label": group.label, ...sx(styles.group) }).children(
						group.label !== undefined && h.p.attrs({ "aria-hidden": "true", ...sx(styles.groupLabel) }).children(group.label),
						...group.pages.map((page) =>
							h.button
								.key(page.value)
								.attrs({ type: "button", "aria-current": page.value === options.value ? "page" : undefined, ...sx(styles.page) })
								.on("click", options.onChange(page.value))
								.children(page.glyph !== undefined && GlyphView(h, page.glyph), page.label),
						),
					),
				),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, shown.length === 0 && styles.empty) }).children(shown.length === 0 ? t(h, "settings.noMatch", { query: query.trim() }) : null),
			),
			h.div.attrs(sx(styles.content)).children(options.children),
			h.button
				.attrs({ type: "button", "aria-label": t(h, "settings.close"), title: t(h, "settings.close"), "aria-keyshortcuts": "Escape", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true, style: styles.close })) })
				.on("click", () => options.onOpenChange(false))
				.children("✕"),
		),
	})
}
