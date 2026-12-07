import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { FrameLink, FrameSection } from "../../AppFrame.ts"
import { formatNumber } from "../../domain/Format.ts"
import { Menu } from "../../Menu.ts"
import { RouteNav } from "../../RouteNav.ts"
import { sx } from "../../Sx.ts"
import { color, density, space, stroke } from "../../tokens.stylex.ts"
import { labels } from "../../Locale.ts"
import { hostFrameLabels } from "../../locale/en/hostFrame.ts"

const { t } = labels(hostFrameLabels)

// A template inside a host's own frame (`frame: "host"`): the host draws the sidebar, so the template
// draws no AppFrame. Its sidebar's links become a row of tabs over the page, and the groups that
// don't belong in the row (saved views, teams, pages) go in a ⋯ menu at its end. The links keep
// their hrefs, so the template's link-following moves its router as the sidebar's links did. A page
// that the menu holds shows as one more tab while it is open.

const narrow = "@container (max-width: 639px)"

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0, containerType: "inline-size" },
	bar: {
		display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: density.header, minWidth: 0,
		paddingBlock: space.xs, paddingInline: { default: space.xl, [narrow]: space.lg },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
	},
	tabs: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
	actions: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0 },
	body: { display: "flex", flexGrow: 1, minHeight: 0, minWidth: 0, position: "relative" },
	main: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0 },
	panel: {
		display: "flex", flexDirection: "column", flexShrink: 0, width: "min(380px, 100%)", minHeight: 0,
		borderInlineStartWidth: stroke.hairline, borderInlineStartStyle: "solid", borderInlineStartColor: color.line,
		backgroundColor: color.panel,
		// on a phone the panel covers the page instead of squeezing it
		position: { default: "relative", [narrow]: "absolute" }, insetBlock: { default: null, [narrow]: 0 }, insetInlineEnd: { default: null, [narrow]: 0 },
	},
})

const tabLabel = (item: FrameLink) => (item.count === undefined ? item.label : `${item.label} ${formatNumber(item.count)}`)

export interface HostFrameOptions<M, Main, Actions, Panel> {
	/** the row's accessible name: the app's name */
	readonly label: string
	/** the links the row shows, in order */
	readonly tabs: ReadonlyArray<FrameLink>
	/** the groups the ⋯ menu lists */
	readonly more: ReadonlyArray<FrameSection>
	/** the id of the link for the current route */
	readonly current: string | undefined
	/** a menu pick: the picked link's href */
	readonly open: (href: string) => M
	/** controls at the row's end: a "New issue" button */
	readonly actions?: Actions
	readonly main: Main
	/** the main region's accessible name */
	readonly mainLabel?: string | undefined
	/** a panel beside the page: an assistant */
	readonly panel?: { readonly open: boolean; readonly label: string; readonly content: Panel } | undefined
}

/** The template's page under a row of its links, for a host that draws the sidebar. */
export const HostFrame = <
	M,
	const Main extends View.Input<M, unknown>,
	const Actions extends View.Input<M, unknown> = never,
	const Panel extends View.Input<M, unknown> = never,
>(h: Html.H<M>, options: HostFrameOptions<M, Main, Actions, Panel>) => {
	const groups = options.more.filter((group) => group.items.length > 0)
	const shownHere = options.tabs.some((item) => item.id === options.current)
	const opened = shownHere ? undefined : groups.flatMap((group) => group.items).find((item) => item.id === options.current)
	const tabs = opened === undefined ? options.tabs : [...options.tabs, opened]
	return h.div.attrs(sx(styles.root)).children(
		h.div.attrs(sx(styles.bar)).children(
			RouteNav(h, {
				label: options.label,
				current: options.current,
				style: styles.tabs,
				items: tabs.map((item) => ({ id: item.id, label: tabLabel(item), href: item.href })),
			}),
			groups.length > 0 && Menu(h, {
				key: "more",
				props: {
					label: t(h, "hostFrame.moreIn", { label: options.label }), iconOnly: true, emphasis: "ghost", size: "sm", align: "end",
					entries: groups.flatMap((group, index) => [
						...(index > 0 ? [{ _tag: "Separator" } as const] : []),
						...(group.label === undefined ? [] : [{ _tag: "Label", label: group.label } as const]),
						// keyed by place, not href: a favorite links where its page in the tree does
						...group.items.map((item, at) => ({ _tag: "Item", value: `${index}:${at}`, label: tabLabel(item) } as const)),
					]),
				},
				onEmit: {
					RequestedPick: ({ value }) => {
						const [group, at] = value.split(":").map(Number)
						const picked = group === undefined || at === undefined ? undefined : groups[group]?.items[at]
						return picked === undefined ? undefined : options.open(picked.href)
					},
					RequestedToggle: () => undefined,
					RequestedPickRadio: () => undefined,
				},
			}),
			options.actions !== undefined && h.div.attrs(sx(styles.actions)).children(options.actions),
		),
		h.div.attrs(sx(styles.body)).children(
			h.div.attrs({ role: "region", "aria-label": options.mainLabel ?? options.label, ...sx(styles.main) }).children(options.main),
			options.panel?.open === true && h.aside.attrs({ "aria-label": options.panel.label, ...sx(styles.panel) }).children(options.panel.content),
		),
	)
}
