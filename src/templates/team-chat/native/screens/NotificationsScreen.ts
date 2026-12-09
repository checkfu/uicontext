import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { localeSource } from "../../../../locale/key.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TagInput } from "../../../../native/TagInput.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { TimePicker } from "../../../../native/TimePicker.ts"
import { isQuiet, NotificationPrefs } from "../../domain/Notifications.ts"
import { GetMe } from "../../queries/GetMe.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { SetNotificationPrefs } from "../../queries/SetNotificationPrefs.ts"
import { DevicePush } from "../DevicePush.ts"
import { OtherDevices } from "../OtherDevices.ts"
import { Loaded } from "../Loaded.ts"

// What notifies the reader on a phone, as on the web: pushes to this phone, keywords that count like a mention, quiet
// hours each night, and the unread count. Each change saves at once.

const NotificationsMessage = UiSchema.TaggedEnum({ Changed: { prefs: NotificationPrefs }, PressedRetry: {} })

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { gap: t.space.xl, padding: t.space.lg, paddingBottom: t.space.xxl },
	section: { gap: t.space.sm },
	heading: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold },
	hint: { ...t.type.meta, color: t.color.muted },
	times: { flexDirection: "row", gap: t.space.md },
	half: { flex: 1 },
} as const))

export const NotificationsScreen = Native.component({
	name: "NotificationsScreen",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ prefs: Schema.NullOr(NotificationPrefs) }),
	message: NotificationsMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { me: { query: GetMe, args: () => ({}) } },
}).make({
	init: () => ({ prefs: null }),
	update: {
		Changed: ($, { prefs }) => $.evolve({ prefs }).run(SetNotificationPrefs.make({ prefs })),
		PressedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		return h.view.style(s.screen).children(Loaded(h, h.queries.me, {
			label: "Loading your notification settings",
			failed: "Couldn't load your notification settings.",
			retry: NotificationsMessage.PressedRetry(),
			ready: (me) => {
				const prefs = model.prefs ?? me.prefs
				const change = (to: Partial<NotificationPrefs>) => NotificationsMessage.Changed({ prefs: { ...prefs, ...to } })
				const quiet = (to: Partial<NotificationPrefs["quiet"]>) => change({ quiet: { ...prefs.quiet, ...to } })
				const heading = (text: string) => h.text.style(s.heading).prop("role", "heading").children(text)
				return h.scroll.contentContainerStyle(s.content).children(
					h.view.key("device").style(s.section).children(
						heading("This phone"),
						DevicePush(h, { key: "device-push", props: { place: "settings", system: "sample", open: null } }),
					),
					h.view.key("devices").style(s.section).children(
						heading("Your other devices"),
						OtherDevices(h, { key: "other-devices", props: {} }),
					),
					h.view.key("keywords").style(s.section).children(
						heading("Keywords"),
						h.text.style(s.hint).children("A message with one of these words notifies you like a mention."),
						TagInput(h, { key: "keywords", props: { label: "Keywords", tags: prefs.keywords, placeholder: "Add a word or phrase", max: 20 }, onEmit: { RequestedChange: ({ tags }) => change({ keywords: tags }) } }),
					),
					h.view.key("quiet").style(s.section).children(
						heading("Quiet hours"),
						h.text.style(s.hint).children("Nothing notifies you in these hours, and you show as do not disturb."),
						Switch(h, { key: "quiet-on", checked: prefs.quiet.on, label: "Pause notifications every night", onToggle: (on) => quiet({ on }), testID: "quiet-on" }),
						h.view.style(s.times).children(
							h.view.style(s.half).children(TimePicker(h, { key: "quiet-from", props: { label: "From", value: prefs.quiet.from, step: 30, required: true, disabled: !prefs.quiet.on }, onEmit: { RequestedChange: ({ value }) => quiet({ from: value ?? prefs.quiet.from }) } })),
							h.view.style(s.half).children(TimePicker(h, { key: "quiet-to", props: { label: "To", value: prefs.quiet.to, step: 30, required: true, disabled: !prefs.quiet.on }, onEmit: { RequestedChange: ({ value }) => quiet({ to: value ?? prefs.quiet.to }) } })),
						),
						isQuiet(prefs.quiet, h.props.now, me.person.timeZone) && h.text.style(s.hint).children("Quiet hours are on now."),
					),
					h.view.key("badge").style(s.section).children(
						heading("Unread count"),
						Switch(h, { key: "badge", checked: prefs.badge, label: "Show the unread count on the app", onToggle: (badge) => change({ badge }), testID: "badge-on" }),
					),
				)
			},
		}))
	},
})
