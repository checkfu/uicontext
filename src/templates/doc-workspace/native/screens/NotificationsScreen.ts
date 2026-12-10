import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { NotificationMatrix } from "../../../../native/NotificationMatrix.ts"
import { NotifyValue } from "../../../../NotificationMatrix.core.ts"
import { Combobox } from "../../../../native/Picker.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { RadioGroup } from "../../../../native/RadioGroup.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { SettingsBody, SettingsSection } from "../../../../native/Settings.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { digestOn, hourLabel, notifyChannels, notifyGroups, WatchLevel, watchChoices } from "../../domain/Notify.ts"
import { GetNotify } from "../../queries/GetNotify.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { DocWorkspaceRoute, pageRoute } from "../../routes.ts"
import { SetNotify } from "../../writes.ts"

// Notification settings on a phone, over the browser's read and write (../../domain/Notify.ts): how
// loudly across the workspace, which events reach which channel and how often, the digest's hour,
// and the pages with a level of their own.

const NotificationsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedWorkspace: { level: Schema.String },
	ChangedMatrix: { value: NotifyValue, cadence: Schema.Record(Schema.String, Schema.String) },
	PickedHour: { hour: Schema.String },
	PickedPageLevel: { page: Schema.String, level: Schema.String },
	PressedFollowWorkspace: { page: Schema.String },
	PressedPage: { page: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	stack: { gap: t.space.lg },
	digest: { gap: t.space.xs },
	digestLabel: { ...t.type.control, color: t.color.fg },
	row: { gap: t.space.sm, paddingVertical: t.space.md, paddingHorizontal: t.space.md },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	link: { flex: 1, minWidth: 0, minHeight: t.density.control, justifyContent: "center" },
	pressed: { opacity: t.state.pressed },
	title: { ...t.type.body, fontSize: t.font.lg, fontWeight: t.weight.medium, color: t.color.fg },
	control: { minHeight: t.density.control, justifyContent: "center", borderWidth: t.stroke.control, borderColor: t.color.controlLine, borderRadius: t.corner.control, backgroundColor: t.color.panel },
	empty: { ...t.type.body, color: t.color.muted, padding: t.space.md },
} as const))

const isLevel = Schema.is(WatchLevel)
const noGlyph = { _tag: "Text", text: "" } as const

export const NotificationsScreen = Native.component({
	name: "NotificationsScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: NotificationsMessage,
	reads: { theme: themeSource },
	queries: { notify: { query: GetNotify, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadDocs.make()),
		PickedWorkspace: ($, { level }) => (isLevel(level) ? $.run(SetNotify.make({ change: { workspace: level } })) : $.model),
		ChangedMatrix: ($, { value, cadence }) => $.run(SetNotify.make({ change: { value, cadence } })),
		PickedHour: ($, { hour }) => $.run(SetNotify.make({ change: { digestHour: Number(hour) } })),
		PickedPageLevel: ($, { page, level }) => (isLevel(level) ? $.run(SetNotify.make({ change: { page: { page, level } } })) : $.model),
		PressedFollowWorkspace: ($, { page }) => $.run(SetNotify.make({ change: { page: { page, level: null } } })),
		PressedPage: ($, { page }) => $.run(Router.push(DocWorkspaceRoute, pageRoute(page)).pipe(Command.asNoop)),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const result = h.queries.notify
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading notification settings", fill: true, retry: NotificationsMessage.PressedRetry(), ready: () => null }))
		}
		const n = result.value
		return h.view.style(s.screen).children(SettingsBody(h, {
			title: "Notifications",
			titleInBar: true,
			page: h.props.page,
			lead: "What reaches you, where, and how often.",
			children: h.view.style(s.stack).children(
				SettingsSection(h, {
					title: "Across the workspace",
					description: "A page you set yourself beats this, and its subpages follow it.",
					card: "padded",
					children: RadioGroup(h, {
						ariaLabel: "Across the workspace",
						value: n.workspace,
						options: watchChoices.map((c) => ({ value: c.id, label: c.label, description: c.hint })),
						onChange: (level) => NotificationsMessage.PickedWorkspace({ level }),
						testID: "notify-workspace",
					}),
				}),
				SettingsSection(h, {
					title: "Where you hear it",
					description: "A daily digest sends what you haven’t read; a day with nothing new sends nothing.",
					card: false,
					children: h.view.style(s.stack).children(
						NotificationMatrix(h, {
							key: "matrix",
							props: { label: "Events by channel", channels: notifyChannels, groups: notifyGroups, value: n.value, cadence: n.cadence },
							onEmit: { RequestedChange: ({ value, cadence }) => NotificationsMessage.ChangedMatrix({ value, cadence }) },
						}),
						digestOn(n) && h.view.key("digest").style(s.digest).children(
							h.text.style(s.digestLabel).children("Send the digest at"),
							h.view.style(s.control).children(Combobox(h, {
								key: "digest-hour",
								props: {
									name: "Digest hour",
									options: Array.from({ length: 24 }, (_, hour) => ({ value: String(hour), label: hourLabel(hour), glyph: noGlyph })),
									selected: String(n.digestHour),
									empty: { value: "", label: "Pick an hour", glyph: noGlyph },
								},
								onEmit: { RequestedChange: ({ value }) => NotificationsMessage.PickedHour({ hour: value }) },
							})),
						),
					),
				}),
				SettingsSection(h, {
					title: "Pages with their own level",
					description: "Set one from a page’s More menu.",
					card: "flush",
					children: n.pages.length === 0
						? h.text.style(s.empty).children("None yet. Every page follows the workspace.")
						: h.view.children(n.pages.map((p, i) =>
							h.view.key(p.page).style(s.row).prop("testID", `notify-page-${p.page}`).children(
								h.view.style(s.head).children(
									Pressable(h, { onPress: NotificationsMessage.PressedPage({ page: p.page }), props: { ...pressFeedback(s.pressed) } }).style(s.link)
										.prop("role", "link").prop("accessibilityLabel", p.title)
										.children(h.text.style(s.title).prop("numberOfLines", 1).children(p.title)),
									Button(h, { label: "Follow workspace", size: "sm", emphasis: "soft", onPress: NotificationsMessage.PressedFollowWorkspace({ page: p.page }), testID: `follow-${p.page}` }),
								),
								SegmentedControl(h, {
									key: `level:${p.page}`,
									label: `How you hear about ${p.title}`,
									value: p.level,
									fullWidth: true,
									size: "sm",
									options: watchChoices.map((c) => ({ value: c.id, label: c.short })),
									onChange: (level) => NotificationsMessage.PickedPageLevel({ page: p.page, level }),
									testID: `level-${p.page}`,
								}),
								i < n.pages.length - 1 && RowSeparator(h, { inset: themeOf(h).space.md }),
							))),
				}),
			),
		}))
	},
})
