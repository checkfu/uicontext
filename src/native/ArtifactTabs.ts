import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { artifactKindPath } from "../Artifact.core.ts"
import { MADE_HERE, type MadeArtifact, type MadeStatus, madeOrder, opens, tabsOf, type ArtifactTabsState } from "../ArtifactTabs.core.ts"
import { labels } from "../locale/labels.ts"
import { artifactTabsLabels } from "../locale/en/artifactTabs.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Button } from "./Button.ts"
import { EmptyState } from "./EmptyState.ts"
import { Icon, PathIcon } from "./Icon.ts"
import { TabRow } from "./Tabs.ts"
import { pressFeedback, themed, themeOf } from "./Theme.ts"

export {
	closeArtifact, MADE_HERE, type MadeArtifact, type MadeStatus, madeOrder, moveArtifact, noArtifactTabs, openArtifact, opens, showArtifact, tabsOf, type ArtifactTabsState,
} from "../ArtifactTabs.core.ts"

const { t } = labels(artifactTabsLabels)

// Artifact Tabs on a phone: what a conversation made, as in the browser's ArtifactTabs.ts. A row of
// pills, Made here first, then one per open artifact; the shown one closes from the × at the row's
// end. Made here lists everything, newest first, and a tap opens it. The open tabs and the shown one
// are the caller's (`ArtifactTabsState`); `body` draws an open one.
//
//   ArtifactTabs(h, { made, state: model.tabs, body: (a) => Page(h, a),
//     onOpen: (id) => Msg.OpenedArtifact({ id }), onShow: (id) => Msg.ShowedTab({ id }), onClose: (id) => Msg.ClosedTab({ id }) })

export interface ArtifactTabsOptions<M, B> {
	readonly key?: string | undefined
	readonly made: ReadonlyArray<MadeArtifact>
	readonly state: ArtifactTabsState
	readonly onOpen: (id: string) => M
	readonly onShow: (id: string) => M
	readonly onClose: (id: string) => M
	readonly body: (artifact: MadeArtifact) => B
	readonly empty?: { readonly title: string; readonly hint?: string } | undefined
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: { flex: 1, minHeight: 0, gap: t.space.sm },
	row: { paddingHorizontal: t.space.md },
	panel: { flex: 1, minHeight: 0 },
	list: { marginHorizontal: t.space.md, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	item: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.listRow, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm },
	rule: { height: t.stroke.hairline, marginStart: t.space.lg + t.icon.size + t.space.md, backgroundColor: t.color.separator },
	inert: { opacity: t.state.disabled },
	words: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.body, fontWeight: t.weight.medium, color: t.color.fg },
	detail: { ...t.type.meta, color: t.color.muted },
	failed: { ...t.type.meta, color: t.color.danger },
	tag: { ...t.type.meta, color: t.color.faint },
	pressed: { backgroundColor: t.color.pressed },
} as const))

const statusWord = <M>(h: Native.H<M>, status: MadeStatus | undefined): string | null => {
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

export const ArtifactTabs = <M, B extends Native.NoTextInput<M>>(h: Native.H<M>, o: ArtifactTabsOptions<M, B>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const { tabs, current } = tabsOf(o.made, o.state)
	const shown = tabs.find((a) => a.id === current)
	const made = madeOrder(o.made)
	const item = (a: MadeArtifact, i: number) => {
		const open = opens(a)
		const word = statusWord(h, a.status)
		const isOpen = tabs.some((tab) => tab.id === a.id)
		const detail = [a.detail, word].filter((x) => x !== undefined && x !== null).join(" · ")
		return h.view.key(a.id).children(
			i > 0 && h.view.style(s.rule),
			Pressable(h, open ? { onPress: o.onOpen(a.id), props: { ...pressFeedback(s.pressed) } } : {})
				.style(open ? s.item : { ...s.item, ...s.inert })
				.prop("role", "button")
				.prop("accessibilityState", a11yState({ disabled: !open }))
				.prop("accessibilityLabel", [a.title, detail, isOpen ? t(h, "artifactTabs.open") : ""].filter((x) => x !== "").join(", "))
				.prop("testID", `made-${a.id}`)
				.children(
					PathIcon(h, artifactKindPath(a.kind), { viewBox: 16, size: theme.icon.size, color: theme.color.muted }),
					h.view.style(s.words).children(
						h.text.style(s.title).prop("numberOfLines", 1).children(a.title),
						detail !== "" && h.text.style(a.status === "failed" ? s.failed : s.detail).prop("numberOfLines", 1).children(detail),
					),
					isOpen && h.text.style(s.tag).children(t(h, "artifactTabs.open")),
				),
		)
	}
	const list = made.length === 0
		? EmptyState(h, { art: "docs", density: "compact", title: o.empty?.title ?? t(h, "artifactTabs.empty"), hint: o.empty?.hint ?? t(h, "artifactTabs.emptyHint") })
		: h.scroll.contentContainerStyle({ paddingBottom: theme.space.xl }).children(h.view.style(s.list).children(...made.map(item)))
	const root = h.view.style(s.root).prop("testID", o.testID).children(
		h.view.style(s.row).children(TabRow(h, {
			label: t(h, "artifactTabs.label"),
			variant: "pills",
			value: current,
			items: [{ value: MADE_HERE, label: t(h, "artifactTabs.madeHere") }, ...tabs.map((a) => ({ value: a.id, label: a.title }))],
			onChange: (id) => o.onShow(id),
			...(shown === undefined ? {} : {
				actions: Button(h, { label: t(h, "artifactTabs.close", { title: shown.title }), iconOnly: true, emphasis: "ghost", size: "sm", icon: Icon(h, "close", 16), onPress: o.onClose(shown.id) }),
			}),
		})),
		h.view.style(s.panel).prop("role", "tabpanel").prop("accessibilityLabel", shown?.title ?? t(h, "artifactTabs.madeHere")).children(shown === undefined ? list : o.body(shown)),
	)
	return o.key === undefined ? root : root.key(o.key)
}
