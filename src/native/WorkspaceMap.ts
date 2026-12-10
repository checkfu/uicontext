import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { connectionsOf, type MapTone } from "../domain/WorkspaceMap.ts"
import { labels } from "../locale/labels.ts"
import { workspaceMapLabels } from "../locale/en/workspaceMap.ts"
import { WorkspaceMapLogic, WorkspaceMapMessage } from "../WorkspaceMap.core.ts"
import { EmptyState } from "./EmptyState.ts"
import { Icon } from "./Icon.ts"
import { pressFeedback, themed, themeOf } from "./Theme.ts"

export { WorkspaceMapEvents, WorkspaceMapProps } from "../WorkspaceMap.core.ts"

const { t } = labels(workspaceMapLabels)

// A workspace map on a phone: a map of lines doesn't fit a phone, so each column is a section and
// each part a row that says what it connects to, in words. A press opens the part
// (RequestedOpen); the browser's map is ../WorkspaceMap.ts.

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingHorizontal: t.space.xl, paddingTop: t.space.md, paddingBottom: t.space.xs },
	group: { backgroundColor: t.color.panel },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, minHeight: t.density.listRow },
	rule: { borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	pressed: { backgroundColor: t.color.hover },
	bar: { width: 3, alignSelf: "stretch", borderRadius: t.corner.pill },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	label: { ...t.type.body, color: t.color.fg },
	muted: { color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.muted },
	link: { ...t.type.meta, color: t.color.fg },
	none: { ...t.type.meta, color: t.color.faint },
} as const))

export const WorkspaceMap = /* @__PURE__ */ Native.component(WorkspaceMapLogic).make({
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const props = h.props
		const toneColor: Readonly<Record<MapTone, string>> = { neutral: theme.color.lineStrong, info: theme.color.info, agent: theme.color.agent, success: theme.color.success, warning: theme.color.warning }
		const kindOf = new Map(props.kinds.map((k) => [k.id, k]))
		const shown = props.columns.filter((c) => c.items.length > 0)
		if (shown.length === 0) return EmptyState(h, { title: t(h, "workspaceMap.empty") })
		return h.view.style(s.root).prop("accessibilityLabel", props.label).prop("testID", "workspace-map").children(
			...shown.map((c, n) => h.view.key(`${n}:${c.label}`).children(
				h.text.style(s.heading).prop("role", "heading").children(c.label),
				h.view.style(s.group).children(...c.items.map((item, i) => {
					const said = connectionsOf(props.columns, props.links, item.id)
					const detail = item.detail ?? kindOf.get(item.kind)?.label ?? ""
					return Pressable(h, { onPress: WorkspaceMapMessage.PressedItem({ id: item.id }), props: { ...pressFeedback(s.pressed) } })
						.key(item.id)
						.style({ ...s.row, ...(i > 0 ? s.rule : {}) })
						.prop("role", "button")
						.prop("accessibilityLabel", [item.label, detail, ...said.map((x) => x.text)].filter((x) => x !== "").join(". "))
						.prop("testID", `map-${item.id}`)
						.children(
							h.view.style({ ...s.bar, backgroundColor: toneColor[kindOf.get(item.kind)?.tone ?? "neutral"], ...(item.muted === true ? { opacity: 0.4 } : {}) }),
							h.view.style(s.text).children(
								h.text.style({ ...s.label, ...(item.muted === true ? s.muted : {}) }).prop("numberOfLines", 2).children(item.label),
								detail !== "" && h.text.style(s.meta).prop("numberOfLines", 1).children(detail),
								said.length === 0
									? h.text.style(s.none).children(t(h, "workspaceMap.none"))
									: h.view.children(...said.map((x) => h.text.key(x.id).style(s.link).prop("numberOfLines", 2).children(x.text))),
							),
							Icon(h, "forward", { size: 14, color: theme.color.faint }),
						)
				})),
			)),
		)
	},
})
