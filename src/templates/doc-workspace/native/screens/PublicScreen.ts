import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { QueryView } from "../../../../native/QueryView.ts"
import { themed, themeOf, themeSource, pressFeedback, lineOf } from "../../../../native/Theme.ts"
import { company } from "../../domain/Doc.ts"
import { GetPublicPage } from "../../queries/GetPublicPage.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { DocWorkspaceRoute, publicRoute } from "../../routes.ts"
import { Blocks } from "../blocks.ts"

// `/public/:link` on a phone: a published page as anyone with its link reads it. The trail from the
// published page, the title, the blocks (toggles open; nothing else changes) and the pages under it,
// each at the same link.

const PublicMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedPage: { page: Schema.String },
	PressedToggle: { block: Schema.String },
	/** a to-do or a database on a read-only page: nothing changes */
	PressedReadOnly: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, paddingBottom: t.space.xxl * 2, gap: t.space.xl, width: "100%", maxWidth: t.density.prose + t.space.xl * 2, alignSelf: "center" },
	head: { gap: t.space.sm },
	trail: { ...t.type.meta, color: t.color.muted },
	icon: { fontSize: 40, lineHeight: lineOf(t, "title", 40) },
	title: { ...t.type.section, fontSize: t.font.xl + 6, lineHeight: t.font.xl + 14, color: t.color.fg },
	note: { ...t.type.meta, color: t.color.muted },
	section: { gap: t.space.xs },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	link: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control, paddingHorizontal: t.space.sm, borderRadius: t.corner.control },
	pressed: { backgroundColor: t.color.hover },
	emoji: { fontSize: t.font.lg, width: 24, textAlign: "center" },
	linkTitle: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flex: 1, minWidth: 0 },
} as const))

export const PublicScreen = Native.component({
	name: "PublicScreen",
	props: Schema.Struct({ link: Schema.String, page: Schema.NullOr(Schema.String) }),
	model: Schema.Struct({ open: Schema.Array(Schema.String) }),
	message: PublicMessage,
	reads: { theme: themeSource },
	queries: { detail: { query: GetPublicPage, args: ({ props }) => ({ link: props.link, page: props.page }) } },
}).make({
	init: () => ({ open: [] }),
	update: {
		PressedRetry: ($) => $.run(ReloadDocs.make()),
		PressedPage: ($, { page }) => $.run(Router.push(DocWorkspaceRoute, publicRoute($.props.link, page)).pipe(Command.asNoop)),
		PressedToggle: ($, { block }) => $.evolve({ open: (open) => (open.includes(block) ? open.filter((b) => b !== block) : [...open, block]) }),
		PressedReadOnly: ($) => $.model,
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.detail
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(QueryView(h, result, {
				label: "Loading the page", fill: true, retry: PublicMessage.PressedRetry(),
				copy: { PageNotFound: { sentence: "This page isn’t on the web.", nextStep: "Its link may have been turned off." } },
				ready: () => null,
			}))
		}
		const { page, trail, children, collections } = result.value
		return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("testID", `public-${page.id}`).children(
			h.view.style(s.head).children(
				h.text.style(s.trail).prop("numberOfLines", 1).children([company, ...trail.slice(0, -1).map((p) => p.title)].join(" / ")),
				page.icon !== undefined && h.text.style(s.icon).prop("importantForAccessibility", "no").children(page.icon),
				h.text.style(s.title).prop("role", "heading").children(page.title || "Untitled"),
				h.text.style(s.note).children("Read-only · anyone with the link can read it"),
			),
			Blocks(h, {
				blocks: page.blocks,
				collections,
				open: model.open,
				readOnly: true,
				onTick: () => PublicMessage.PressedReadOnly(),
				onToggle: (block) => PublicMessage.PressedToggle({ block }),
				onOpen: (target) => PublicMessage.PressedPage({ page: target }),
				onDatabase: () => PublicMessage.PressedReadOnly(),
			}),
			children.length > 0 && h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children("Pages inside"),
				...children.map((c) => Pressable(h, { onPress: PublicMessage.PressedPage({ page: c.id }), props: { ...pressFeedback(s.pressed) } })
					.key(c.id).style(s.link).prop("role", "link").prop("accessibilityLabel", c.title || "Untitled").children(
						h.text.style(s.emoji).prop("importantForAccessibility", "no").children(c.icon ?? "📄"),
						h.text.style(s.linkTitle).prop("numberOfLines", 1).children(c.title || "Untitled"),
					)),
			),
		)
	},
})
