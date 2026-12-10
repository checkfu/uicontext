import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../native/Avatar.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { themed, themeOf, themeSource, lineOf } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { accessOptions, nameOf, roles, teamspaceRoles } from "../../domain/Doc.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { DocWorkspaceRoute, pageRoute } from "../../routes.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { formatCount } from "../../../../domain/Format.ts"

// A teamspace on a phone: what it's for, who may find it, what members may do with its pages, and
// its members. Changing them stays in the browser.

const TeamspaceMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PressedPages: { page: Schema.String } })

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl },
	column: { gap: t.space.xl },
	// under a large title, which brings its own inset
	titled: { paddingHorizontal: 0, paddingTop: 0 },
	titledColumn: { paddingHorizontal: t.space.xl },
	head: { gap: t.space.sm },
	icon: { fontSize: 40, lineHeight: lineOf(t, "title", 40) },
	title: { ...t.type.section, fontSize: t.font.xl, color: t.color.fg },
	body: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	muted: { ...t.type.body, color: t.color.muted },
	section: { gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	member: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control },
	name: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flex: 1 },
} as const))

export const TeamspaceScreen = Native.component({
	name: "TeamspaceScreen",
	props: Schema.Struct({ id: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: TeamspaceMessage,
	reads: { theme: themeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadDocs.make()),
		PressedPages: ($, { page }) => $.run(Router.push(DocWorkspaceRoute, pageRoute(page)).pipe(Command.asNoop)),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const result = h.queries.workspace
		const page = h.props.page
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, result, { label: "Loading the teamspace", fill: true, retry: TeamspaceMessage.PressedRetry(), ready: () => null }))
		const space = AsyncResult.isSuccess(result) ? result.value.teamspaces.find((t) => t.id === h.props.id) : undefined
		if (space === undefined) return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, { title: "Teamspace not found", hint: "It may have been removed, or you aren't a member." }))
		const access = accessOptions.find((a) => a.value === space.access)
		const pageAccess = roles.find((r) => r.value === space.pageAccess)?.label ?? space.pageAccess
		const titled = drawsLargeTitle(h, page)
		const body = h.view.style({ ...s.column, ...(titled ? s.titledColumn : {}) }).children(
			h.view.style(s.head).children(
				h.text.style(s.icon).prop("importantForAccessibility", "no").children(space.icon),
				// the large title names it already
				!titled && h.text.style(s.title).prop("role", "heading").children(space.name),
				space.description !== "" && h.text.style(s.body).children(space.description),
			),
			Button(h, { label: "Open its pages", onPress: TeamspaceMessage.PressedPages({ page: space.page }) }),
			h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children("Access"),
				h.text.style(s.body).children(access?.label ?? space.access),
				access !== undefined && h.text.style(s.muted).children(access.description),
				h.text.style(s.muted).children(`Members ${pageAccess.charAt(0).toLowerCase()}${pageAccess.slice(1)} its pages.`),
			),
			h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children(formatCount(space.members.length, "member")),
				...space.members.map((m) => h.view.key(m.person).style(s.member).children(
					Avatar(h, { id: m.person, name: nameOf(m.person), size: "sm", decorative: true }),
					h.text.style(s.name).prop("numberOfLines", 1).children(nameOf(m.person)),
					h.text.style(s.muted).children(teamspaceRoles.find((r) => r.value === m.role)?.label ?? m.role),
				)),
			),
		)
		return h.scroll.style(s.screen).contentContainerStyle({ ...s.content, ...(titled ? s.titled : {}) }).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			body,
		)
	},
})
