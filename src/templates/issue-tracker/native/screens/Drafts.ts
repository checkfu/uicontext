import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, UiSchema } from "effect/ui"
import { Layer, Schema } from "effect"
import { pushTo } from "../../../../layout/stack.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { iconPaths, PathIcon } from "../../../../native/Icon.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { SkeletonList } from "../../../../native/Skeleton.ts"
import { pressFeedback, themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { draftRoute, draftStanding } from "../../ai-menu.ts"
import { AssistDraft, titleOfDraft } from "../../domain/Assist.ts"
import { LoadDrafts } from "../../queries/Assist.ts"
import { IssueTrackerRoute } from "../../routes.ts"
import { AssistLive } from "../../services/Assist.ts"
import { AiMenu } from "../AiMenu.ts"

// My AI drafts on a phone: each draft the AI wrote for you and you haven't settled, as a row. A tap
// opens it in a sheet to edit, place and confirm, or discard; "About" goes to the page it's from.

const push = pushTo(IssueTrackerRoute)

const DraftsMessage = UiSchema.TaggedEnum({
	Loaded: { drafts: Schema.Array(AssistDraft) },
	Failed: {},
	PressedRetry: {},
	PressedDraft: { id: Schema.String },
	PressedAbout: { id: Schema.String },
	ClosedDraft: { id: Schema.String, done: Schema.Boolean },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { gap: t.space.md, padding: t.space.lg, paddingBottom: t.space.xxl },
	lede: { ...t.type.meta, color: t.color.muted },
	list: { borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingStart: t.space.lg, paddingEnd: t.space.sm },
	main: { flex: 1, flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control + t.space.md, paddingVertical: t.space.sm },
	text: { flex: 1, gap: 2 },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	meta: { ...t.type.meta, color: t.color.muted },
	about: { minHeight: 44, justifyContent: "center", paddingHorizontal: t.space.sm },
	aboutText: { ...t.type.meta, color: t.color.accent, fontWeight: t.weight.medium },
	pressed: { backgroundColor: t.color.hover },
	problem: { ...t.type.body, color: t.color.danger },
} as const))

const load = LoadDrafts.make({}).pipe(Command.match({ onSuccess: (drafts) => DraftsMessage.Loaded({ drafts }), onFailure: () => DraftsMessage.Failed() }))

const DraftsScreenNoDeps = Native.component({
	name: "TrackerDrafts",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ drafts: Schema.NullOr(Schema.Array(AssistDraft)), failed: Schema.Boolean, open: Schema.NullOr(Schema.String), closed: Schema.Array(Schema.String) }),
	message: DraftsMessage,
	reads: { theme: themeSource },
}).make({
	init: ($) => $.set({ drafts: null, failed: false, open: null, closed: [] }).run(load),
	update: {
		Loaded: ($, { drafts }) => $.evolve({ drafts, failed: false }),
		Failed: ($) => $.evolve({ failed: true }),
		PressedRetry: ($) => $.evolve({ failed: false }).run(load),
		PressedDraft: ($, { id }) => $.evolve({ open: id }),
		PressedAbout: ($, { id }) => {
			const draft = $.model.drafts?.find((d) => d.id === id)
			return draft === undefined ? $.model : $.run(push(draftRoute(draft)))
		},
		// a draft settled or discarded leaves the list; one only put away stays
		ClosedDraft: ($, { id, done }) => $.evolve({ open: null, closed: (c) => (done ? [...c, id] : c) }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const page = h.props.page
		const drafts = (model.drafts ?? []).filter((d) => !model.closed.includes(d.id))
		const open = drafts.find((d) => d.id === model.open)
		const body = model.failed
			? [h.text.style(s.problem).prop("role", "alert").children("Couldn't load your drafts."), Button(h, { label: "Try again", emphasis: "outline", onPress: DraftsMessage.PressedRetry() })]
			: model.drafts === null
			? [SkeletonList(h, { label: "Loading your drafts", count: 3 })]
			: drafts.length === 0
			? [EmptyState(h, { title: "No drafts waiting", hint: "Ask the AI from an issue, a project or any page's AI menu. A draft you leave unsettled waits here." })]
			: [h.view.style(s.list).children(...drafts.map((d, i) =>
				h.view.key(d.id).children(
					h.view.style(s.row).children(
						Pressable(h, { onPress: DraftsMessage.PressedDraft({ id: d.id }), props: { ...pressFeedback(s.pressed) } })
							.style(s.main).prop("role", "button").prop("testID", `draft-${d.id}`)
							.prop("accessibilityLabel", `${titleOfDraft(d)}, about ${d.label}. ${draftStanding(d, h.props.now)}`)
							.children(
								PathIcon(h, iconPaths.spark, { size: 16, color: theme.color.agent }),
								h.view.style(s.text).children(
									h.text.style(s.name).prop("numberOfLines", 1).children(titleOfDraft(d)),
									h.text.style(s.meta).prop("numberOfLines", 1).children(`${d.label} · ${draftStanding(d, h.props.now)}`),
								),
							),
						Pressable(h, { onPress: DraftsMessage.PressedAbout({ id: d.id }), props: { ...pressFeedback(s.pressed) } })
							.style(s.about).prop("role", "link").prop("accessibilityLabel", `Go to ${d.label}`).children(h.text.style(s.aboutText).children("Open")),
					),
					i < drafts.length - 1 && RowSeparator(h, { inset: theme.space.lg }),
				)))]
		return h.view.style(s.screen).children(
			h.scroll.style(s.scroll).pipe(pageScroll(h, page)).children(
				LargeTitle(h, page),
				h.view.style(s.content).children(
					h.text.style(s.lede).children("What the AI wrote for you and you haven't settled. Only you see these."),
					...body,
				),
			),
			open !== undefined && AiMenu(h, {
				key: `draft:${open.id}`,
				props: { entity: open.entity, ref: open.ref, label: open.label, resume: open.id },
				onEmit: { Closed: ({ draft, done }) => DraftsMessage.ClosedDraft({ id: draft ?? open.id, done }) },
			}),
		)
	},
})

export const DraftsScreen = DraftsScreenNoDeps.pipe(Component.provide(LoadDrafts.layer.pipe(Layer.provide(AssistLive))))
