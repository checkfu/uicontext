import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { buttonStyle } from "./Button.ts"
import { iconPaths } from "./icons/paths.ts"
import { Menu } from "./Menu.ts"
import { type MenuEntry, MenuEvents } from "./Menu.core.ts"
import { liveRegion, sx } from "./Sx.ts"
import { labels } from "./Locale.ts"
import { selectionBarLabels } from "./locale/en/selectionBar.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"

const { t } = labels(selectionBarLabels)

// SelectionBar: the pill that floats at the foot of a list or board while records are selected. By
// default it's calm: "2 selected · Actions · ✕", where Actions is one menu of everything the bar
// offers (the fields' pickers, the app's actions, every other bulk change). `variant: "full"` lays them
// out as buttons instead: a button per field the keys open (Status, Priority), the app's own actions,
// and "…". It floats over the rows, so choosing one never pushes the rest down. RecordList and Board
// draw it; a custom list can too:
//
//   SelectionBar(h, {
//     label: "Issues: selected rows", count: "2 selected", clear: { label: "Clear selection", onClear: Msg.Cleared() },
//     fields: [{ key: "status", label: "Status", shortcut: "s", onPress: Msg.OpenedField({ field: "status" }) }],
//     more: { label: "More actions", entries, onSelect: (event) => Msg.PickedBulk({ event }) },
//   })

export interface SelectionBarOptions<M> {
	/** the toolbar's accessible name: "Issues: selected rows" */
	readonly label: string
	/** what's selected, in words: "2 selected" */
	readonly count: string
	/** the ✕ that clears the selection, and its name */
	readonly clear: { readonly label: string; readonly onClear: M }
	/** a button per field: its picker opens for the selection */
	readonly fields?: ReadonlyArray<{ readonly key: string; readonly label: string; readonly shortcut?: string | undefined; readonly onPress: M }>
	/** the app's own buttons, after the fields */
	readonly actions?: ReadonlyArray<{ readonly key: string; readonly label: string; readonly tone?: "neutral" | "accent" | "danger" | undefined; readonly shortcut?: string | undefined; readonly onPress: M }>
	/** "…": a menu of every other change, as Menu takes its entries */
	readonly more?: { readonly label: string; readonly entries: ReadonlyArray<MenuEntry>; readonly onSelect: (event: typeof MenuEvents.Type) => M | undefined }
	/** a sentence about the last bulk change, read out as it changes */
	readonly notice?: string | null | undefined
	/** "compact" (the default): the count, one Actions menu and ✕. "full": a button per field and action, then "…" */
	readonly variant?: "compact" | "full" | undefined
}

const styles = stylex.create({
	bar: {
		position: "absolute",
		insetInline: 0,
		bottom: space.lg,
		zIndex: 4,
		boxSizing: "border-box",
		width: "max-content",
		maxWidth: `calc(100% - ${space.xl} - ${space.xl})`,
		marginInline: "auto",
		display: "flex",
		alignItems: "center",
		// one line at any width: on a narrow screen the buttons scroll under the count
		flexWrap: "nowrap",
		overflowX: "auto",
		overscrollBehaviorX: "contain",
		scrollbarWidth: "none",
		gap: space.xs,
		minHeight: density.control,
		padding: space.xs,
		paddingInlineStart: space.md,
		borderRadius: corner.pill,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
		fontSize: font.sm,
		color: color.muted,
		opacity: { default: 1, "@starting-style": 0 },
		translate: { default: "0 0", "@starting-style": { default: "0 8px", "@media (prefers-reduced-motion: reduce)": "0 0" } },
		transitionProperty: "opacity, translate",
		transitionDuration: motion.enter,
		transitionTimingFunction: motion.easeOut,
	},
	count: { flexShrink: 0, fontWeight: weight.medium, color: color.fg, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	// the count and its ✕ read as one: what's chosen, and the way out of it
	clear: { marginInlineEnd: space.xs, color: color.faint },
	divider: { width: stroke.hairline, alignSelf: "stretch", marginBlock: space.xs, marginInline: space.xs, backgroundColor: color.line },
	// buttons keep their width and scroll rather than squeeze
	pill: { borderRadius: corner.pill, flexShrink: 0 },
	icon: { width: 14, height: 14, flexShrink: 0 },
	notice: { color: color.danger, fontSize: font.sm },
	// the calm bar: roomier, the count first and ✕ last
	compact: { gap: `calc(${space.md} + ${space.xxs})`, minHeight: `calc(${density.control} + ${space.sm} * 2)`, padding: space.sm, paddingInlineStart: space.xl },
	round: { borderRadius: corner.pill, flexShrink: 0, inlineSize: density.control, blockSize: density.control, color: color.muted },
})

const Close = <M>(h: Html.H<M>) =>
	h.svg
		.attrs({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "aria-hidden": "true", ...sx(styles.icon) })
		.children(h.path.attr("d", iconPaths.close))

// the Actions menu's values for the bar's own buttons, apart from the app's `more` entries
const FIELD = "selection-bar:field:"
const ACTION = "selection-bar:action:"

/** The calm bar: the count, one menu of everything (or the only action, as a button), and ✕ last. */
const CompactBar = <M>(h: Html.H<M>, options: SelectionBarOptions<M>) => {
	const fields = options.fields ?? []
	const actions = options.actions ?? []
	// `more` already offers each field's choices, so its fields aren't listed twice
	const listed = options.more === undefined ? fields : []
	const entries: ReadonlyArray<MenuEntry> = [
		...listed.map((f): MenuEntry => ({ _tag: "Item", value: `${FIELD}${f.key}`, label: f.label, ...(f.shortcut === undefined ? {} : { shortcut: f.shortcut }) })),
		...(listed.length > 0 && actions.length > 0 ? [{ _tag: "Separator" } as const] : []),
		...actions.map((a): MenuEntry => ({ _tag: "Item", value: `${ACTION}${a.key}`, label: a.label, ...(a.shortcut === undefined ? {} : { shortcut: a.shortcut }), ...(a.tone === "danger" ? { tone: "danger" as const } : {}) })),
		...(options.more !== undefined && (listed.length > 0 || actions.length > 0) ? [{ _tag: "Separator" } as const] : []),
		...(options.more?.entries ?? []),
	]
	const picked = (event: typeof MenuEvents.Type): M | undefined => {
		if (event._tag === "RequestedPick" && event.value.startsWith(FIELD)) return fields.find((f) => `${FIELD}${f.key}` === event.value)?.onPress
		if (event._tag === "RequestedPick" && event.value.startsWith(ACTION)) return actions.find((a) => `${ACTION}${a.key}` === event.value)?.onPress
		return options.more?.onSelect(event)
	}
	const only = entries.length === 1 && actions.length === 1 ? actions[0]! : undefined
	return h.div.attrs({ role: "toolbar", "aria-label": options.label, ...sx(styles.bar, styles.compact) }).children(
		h.span.attrs(sx(styles.count)).children(options.count),
		only !== undefined
			? h.button
				.attrs({ type: "button", "aria-keyshortcuts": only.shortcut, ...sx(...buttonStyle({ size: "md", tone: only.tone ?? "neutral", emphasis: "outline", style: styles.pill })) })
				.on("click", only.onPress)
				.children(only.label)
			: entries.length > 0 &&
				Menu(h, {
					key: "actions",
					props: { label: t(h, "selectionBar.actions"), entries, emphasis: "outline", size: "md", align: "end" },
					onEmit: {
						RequestedPick: ({ value }) => picked(MenuEvents.RequestedPick({ value })),
						RequestedToggle: ({ value, checked }) => picked(MenuEvents.RequestedToggle({ value, checked })),
						RequestedPickRadio: ({ group, value }) => picked(MenuEvents.RequestedPickRadio({ group, value })),
					},
				}),
		h.button
			.attrs({ type: "button", "aria-label": options.clear.label, title: options.clear.label, "aria-keyshortcuts": "Escape", ...sx(...buttonStyle({ size: "md", emphasis: "ghost", iconOnly: true, style: styles.round })) })
			.on("click", options.clear.onClear)
			.children(Close(h)),
		h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.notice) }).children(options.notice ?? null),
	)
}

/** The selection's floating bar. */
export const SelectionBar = <M>(h: Html.H<M>, options: SelectionBarOptions<M>) =>
	options.variant !== "full" ? CompactBar(h, options) : h.div.attrs({ role: "toolbar", "aria-label": options.label, ...sx(styles.bar) }).children(
		h.span.attrs(sx(styles.count)).children(options.count),
		h.button
			.attrs({ type: "button", "aria-label": options.clear.label, title: options.clear.label, "aria-keyshortcuts": "Escape", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true, style: [styles.pill, styles.clear] })) })
			.on("click", options.clear.onClear)
			.children(Close(h)),
		((options.fields?.length ?? 0) > 0 || (options.actions?.length ?? 0) > 0 || options.more !== undefined) && h.span.attrs({ "aria-hidden": "true", ...sx(styles.divider) }),
		...(options.fields ?? []).map((f) =>
			h.button
				.key(`field:${f.key}`)
				.attrs({ type: "button", "aria-keyshortcuts": f.shortcut, title: f.shortcut === undefined ? undefined : `${f.label} (${f.shortcut.toUpperCase()})`, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", style: styles.pill })) })
				.on("click", f.onPress)
				.children(f.label),
		),
		...(options.actions ?? []).map((a) =>
			h.button
				.key(a.key)
				.attrs({
					type: "button",
					"aria-keyshortcuts": a.shortcut,
					title: a.shortcut === undefined ? undefined : `${a.label} (${a.shortcut.toUpperCase()})`,
					...sx(...buttonStyle({ size: "sm", tone: a.tone ?? "neutral", emphasis: a.tone === "danger" ? "soft" : "ghost", style: styles.pill })),
				})
				.on("click", a.onPress)
				.children(a.label),
		),
		options.more !== undefined &&
			Menu(h, {
				key: "more",
				props: { label: options.more.label, entries: options.more.entries, iconOnly: true, emphasis: "ghost", size: "sm", align: "end" },
				onEmit: {
					RequestedPick: ({ value }) => options.more!.onSelect(MenuEvents.RequestedPick({ value })),
					RequestedToggle: ({ value, checked }) => options.more!.onSelect(MenuEvents.RequestedToggle({ value, checked })),
					RequestedPickRadio: ({ group, value }) => options.more!.onSelect(MenuEvents.RequestedPickRadio({ group, value })),
				},
			}),
		h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.notice) }).children(options.notice ?? null),
	)
