import type { Html } from "effect/ui/html"
import type { View } from "effect/ui"
import * as stylex from "@stylexjs/stylex"
import { artifactKindPath } from "./Artifact.core.ts"
import { MADE_HERE, type MadeArtifact, type MadeStatus, madeOrder, opens, tabsOf, type ArtifactTabsState } from "./ArtifactTabs.core.ts"
import { only } from "./Emit.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels } from "./Locale.ts"
import { artifactTabsLabels } from "./locale/en/artifactTabs.ts"
import { motionStyles } from "./Motion.ts"
import { EmptyState } from "./EmptyState.ts"
import { sx } from "./Sx.ts"
import { TabStrip } from "./TabStrip.ts"
import { color, corner, density, font, space, state, stroke, weight } from "./tokens.stylex.ts"

export {
	closeArtifact, MADE_HERE, type MadeArtifact, type MadeStatus, madeOrder, moveArtifact, noArtifactTabs, openArtifact, opens, showArtifact, tabsOf, type ArtifactTabsState,
} from "./ArtifactTabs.core.ts"

const { t } = labels(artifactTabsLabels)

// Artifact Tabs: what a conversation made, as tabs beside it. The first tab, Made here, lists it all,
// newest first; opening one gives it a tab of its own, and the person moves between the chat's
// pages, documents and pull requests without leaving it. Something still being made, or gone, lists
// with why and doesn't open. Tabs close with their ×, Delete, or a middle click, and drag to reorder.
//
// The open tabs and the shown one are the caller's (`ArtifactTabsState`): apply each request with
// `openArtifact`, `showArtifact`, `closeArtifact` and `moveArtifact`. `body` draws an open one, such
// as an ArtifactViewer or a sandboxed frame.
//
//   ArtifactTabs(h, { made: chat.made, state: model.tabs, body: (a) => Page(h, a),
//     onOpen: (id) => Msg.OpenedArtifact({ id }), onShow: (id) => Msg.ShowedTab({ id }),
//     onClose: (id) => Msg.ClosedTab({ id }), onMove: (id, index) => Msg.MovedTab({ id, index }) })

export interface ArtifactTabsOptions<M, B> {
	/** names it among others on the page */
	readonly key?: string | undefined
	/** everything the conversation made */
	readonly made: ReadonlyArray<MadeArtifact>
	readonly state: ArtifactTabsState
	/** open one from Made here, or bring its tab forward */
	readonly onOpen: (id: string) => M
	/** show another tab: `MADE_HERE` or an open one */
	readonly onShow: (id: string) => M
	readonly onClose: (id: string) => M
	/** a dragged or Alt+Shift+arrowed tab's new place; left out, tabs keep their order */
	readonly onMove?: ((id: string, index: number) => M) | undefined
	/** an open artifact's content */
	readonly body: (artifact: MadeArtifact) => B
	/** what Made here says while there's nothing: your own words for your own kinds */
	readonly empty?: { readonly title: string; readonly hint?: string } | undefined
}

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0, flexGrow: 1, backgroundColor: color.panel },
	strip: { display: "flex", flexShrink: 0, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, backgroundColor: color.raised },
	panel: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflow: "auto", overscrollBehavior: "contain" },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: space.md, listStyle: "none" },
	row: {
		display: "flex", alignItems: "center", gap: space.md, inlineSize: "100%", minBlockSize: density.listRow, paddingInline: space.md,
		borderWidth: 0, borderRadius: corner.control, color: color.fg, textAlign: "start", fontFamily: "inherit", cursor: "pointer",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":active": color.pressed },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	rowInert: { cursor: "default", opacity: state.disabled, backgroundColor: "transparent" },
	mark: { flexShrink: 0, color: color.muted },
	words: { display: "grid", flexGrow: 1, minWidth: 0 },
	title: { fontSize: font.base, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	detail: { fontSize: font.sm, color: color.faint, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	tag: { flexShrink: 0, fontSize: font.sm, color: color.faint, whiteSpace: "nowrap" },
	failed: { color: color.danger },
})

const statusWord = <M>(h: Html.H<M>, status: MadeStatus | undefined): string | null => {
	switch (status) {
		case "generating": return t(h, "artifactTabs.generating")
		case "draft": return t(h, "artifactTabs.draft")
		case "failed": return t(h, "artifactTabs.failed")
		case "blocked": return t(h, "artifactTabs.blocked")
		case "deleted": return t(h, "artifactTabs.deleted")
		case "unavailable": return t(h, "artifactTabs.unavailable")
		default: return null
	}
}

const mark = <M>(h: Html.H<M>, kind: string) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "16", height: "16", fill: "none", "aria-hidden": "true", ...sx(styles.mark) }).children(
		h.path.attrs({ d: artifactKindPath(kind), stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }),
	)

export const ArtifactTabs = <M, B extends View.Input<M, unknown>>(h: Html.H<M>, o: ArtifactTabsOptions<M, B>) => {
	const { tabs, current } = tabsOf(o.made, o.state)
	const shown = tabs.find((a) => a.id === current)
	const made = madeOrder(o.made)
	const list = made.length === 0
		? EmptyState(h, { art: "docs", density: "compact", title: o.empty?.title ?? t(h, "artifactTabs.empty"), hint: o.empty?.hint ?? t(h, "artifactTabs.emptyHint") })
		: h.ul.attrs(sx(styles.list)).children(made.map((a) => {
			const open = opens(a)
			const word = statusWord(h, a.status)
			const isOpen = tabs.some((tab) => tab.id === a.id)
			const detail = [a.detail, word].filter((x) => x !== undefined && x !== null).join(" · ")
			return h.li.key(a.id).children(
				h.button
					.attrs({ type: "button", "aria-disabled": open ? undefined : "true", ...sx(styles.row, motionStyles.hoverFade, !open && styles.rowInert) })
					.on("click", (): M | undefined => (open ? o.onOpen(a.id) : undefined))
					.children(
						mark(h, a.kind),
						h.span.attrs(sx(styles.words)).children(
							h.span.attrs(sx(styles.title)).children(a.title),
							detail !== "" && h.span.attrs(sx(styles.detail, a.status === "failed" && styles.failed)).children(detail),
						),
						isOpen && h.span.attrs(sx(styles.tag)).children(t(h, "artifactTabs.open")),
					),
			)
		}))
	const root = h.div.attrs(sx(styles.root)).children(
		h.div.attrs(sx(styles.strip)).children(TabStrip(h, {
			key: "artifact-tabs",
			props: {
				label: t(h, "artifactTabs.label"),
				tabs: [{ id: MADE_HERE, label: t(h, "artifactTabs.madeHere"), closable: false }, ...tabs.map((a) => ({ id: a.id, label: a.title }))],
				current,
			},
			onEmit: only({
				RequestedSelect: ({ id }) => o.onShow(id),
				RequestedClose: ({ id }) => o.onClose(id),
				// Made here stays first
				RequestedMove: ({ id, index }) => (o.onMove === undefined || id === MADE_HERE || index === 0 ? undefined : o.onMove(id, index - 1)),
			}),
		})),
		h.div.attrs({ role: "tabpanel", "aria-label": shown?.title ?? t(h, "artifactTabs.madeHere"), ...sx(styles.panel) }).children(shown === undefined ? list : o.body(shown)),
	)
	return o.key === undefined ? root : root.key(o.key)
}
