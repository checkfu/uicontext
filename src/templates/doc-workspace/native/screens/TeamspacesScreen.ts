import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback, lineOf } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { browsable, me, membersLine } from "../../domain/Doc.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { DocWorkspaceRoute, pageRoute } from "../../routes.ts"
import { AskToJoin, EditTeamspace } from "../../writes.ts"
import { formatCount } from "../../../../domain/Format.ts"

// Every teamspace the person may find, on a phone, as in the browser (../../domain/Doc.ts
// `browsable`): theirs open their pages; an open one joins at once; a closed one asks its owners.

const TeamspacesMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedOpen: { page: Schema.String },
	PressedJoin: { teamspace: Schema.String },
	PressedAsk: { teamspace: Schema.String },
})

const ICON = 34

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingVertical: t.space.lg },
	hint: { ...t.type.body, color: t.color.muted, paddingHorizontal: t.space.xl, paddingBottom: t.space.md },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingVertical: t.space.md, paddingHorizontal: t.space.xl, backgroundColor: t.color.panel },
	pressed: { backgroundColor: t.color.hover },
	// a set width, so every row's hairline starts where its name does
	icon: { fontSize: 28, lineHeight: lineOf(t, "title", 28), width: ICON, textAlign: "center" },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	nameRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	name: { ...t.type.body, fontSize: t.font.lg, fontWeight: t.weight.semibold, color: t.color.fg, flexShrink: 1 },
	description: { ...t.type.body, color: t.color.muted },
	members: { ...t.type.meta, color: t.color.faint },
	asked: { ...t.type.meta, color: t.color.muted },
} as const))

export const TeamspacesScreen = Native.component({
	name: "TeamspacesScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: TeamspacesMessage,
	reads: { theme: themeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadDocs.make()),
		PressedOpen: ($, { page }) => $.run(Router.push(DocWorkspaceRoute, pageRoute(page)).pipe(Command.asNoop)),
		PressedJoin: ($, { teamspace }) => $.run(EditTeamspace.make({ teamspace, add: me.id })),
		PressedAsk: ($, { teamspace }) => $.run(AskToJoin.make({ teamspace })),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.workspace
		const page = h.props.page
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, result, { label: "Loading teamspaces", fill: true, retry: TeamspacesMessage.PressedRetry(), ready: () => null }))
		const items = browsable(result.value.teamspaces, me.id, result.value.asked)
		// the large title sits right under the bar
		return h.scroll.style(s.screen).contentContainerStyle({ ...s.content, ...(drawsLargeTitle(h, page) ? { paddingTop: 0 } : {}) }).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			h.text.style(s.hint).children("Join a teamspace to see its pages in the menu. A closed one asks its owners first."),
			...items.map(({ teamspace: t, standing }, i) => {
				const text = h.view.style(s.text).children(
					h.view.style(s.nameRow).children(
						h.text.style(s.name).prop("numberOfLines", 1).children(t.name),
						t.access === "closed" && Badge(h, { label: "Closed", size: "sm" }),
					),
					h.text.style(s.description).prop("numberOfLines", 2).children(t.description),
					h.text.style(s.members).prop("numberOfLines", 1).children(`${formatCount(t.members.length, "member")} · ${membersLine(t)}`),
				)
				const icon = h.text.style(s.icon).prop("importantForAccessibility", "no").children(t.icon)
				const foot = i < items.length - 1 && RowSeparator(h, { inset: theme.space.xl + ICON + theme.space.md })
				// a teamspace of theirs opens its pages; the rest join or ask from the row's button
				return standing === "member"
					? Pressable(h, { onPress: TeamspacesMessage.PressedOpen({ page: t.page }), props: { ...pressFeedback(s.pressed) } }).key(t.id).style(s.row)
						.prop("role", "link").prop("accessibilityLabel", `${t.name}. ${t.description}`).prop("testID", `teamspace-${t.id}`)
						.children(icon, text, foot)
					: h.view.key(t.id).style(s.row).prop("testID", `teamspace-${t.id}`).children(
						icon, text,
						standing === "join"
							? Button(h, { label: "Join", size: "sm", tone: "primary", onPress: TeamspacesMessage.PressedJoin({ teamspace: t.id }), testID: `join-${t.id}` })
							: standing === "ask"
								? Button(h, { label: "Ask to join", size: "sm", emphasis: "soft", onPress: TeamspacesMessage.PressedAsk({ teamspace: t.id }), testID: `ask-${t.id}` })
								: h.text.style(s.asked).children("Asked"),
						foot,
					)
			}),
		)
	},
})
