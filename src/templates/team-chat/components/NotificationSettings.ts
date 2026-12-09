import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { QueryView } from "../../../QueryView.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { Switch } from "../../../Switch.ts"
import { sx } from "../../../Sx.ts"
import { TagInput } from "../../../TagInput.ts"
import { TimePicker } from "../../../TimePicker.ts"
import { color, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { isQuiet, NotificationPrefs } from "../domain/Notifications.ts"
import { GetMe } from "../queries/GetMe.ts"
import { ReloadChat } from "../queries/ReloadChat.ts"
import { SetNotificationPrefs } from "../queries/SetNotificationPrefs.ts"
import { ChatLive } from "../services/Chat.ts"
import { DevicePushSettings } from "./DevicePushSettings.ts"
import { OtherDevices } from "./OtherDevices.ts"

// What notifies the reader: pushes to this browser, keywords that count like a mention, quiet hours each night, and the
// unread count in the tab's title. Each change saves at once and shows before the service agrees.

const NotificationSettingsMessage = UiSchema.TaggedEnum({
	Changed: { prefs: NotificationPrefs },
	ClickedRetry: {},
})

const styles = stylex.create({
	root: { display: "grid", gap: space.lg, maxInlineSize: 560 },
	section: { display: "grid", gap: space.sm, paddingBlockStart: space.lg, borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	heading: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	hint: { margin: 0, color: color.muted, fontSize: font.sm },
	times: { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: space.md },
	now: { margin: 0, color: color.fg, fontSize: font.sm },
})

export const NotificationSettingsNoDeps = Html.component({
	name: "NotificationSettings",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ prefs: Schema.NullOr(NotificationPrefs) }),
	message: NotificationSettingsMessage,
	queries: { me: { query: GetMe, args: () => ({}) } },
}).make({
	init: () => ({ prefs: null }),
	update: {
		Changed: ($, { prefs }) => $.evolve({ prefs }).run(SetNotificationPrefs.make({ prefs })),
		ClickedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => h.div.children(QueryView(h, h.queries.me, {
		label: "Loading your notification settings",
		loading: () => SkeletonList(h, { label: "Loading your notification settings", shape: "rows", count: 3 }),
		copy: { Unreachable: "Couldn’t load your notification settings." },
		retry: NotificationSettingsMessage.ClickedRetry(),
		ready: (me) => {
			const prefs = model.prefs ?? me.prefs
			const change = (to: Partial<NotificationPrefs>) => NotificationSettingsMessage.Changed({ prefs: { ...prefs, ...to } })
			const quiet = (to: Partial<NotificationPrefs["quiet"]>) => change({ quiet: { ...prefs.quiet, ...to } })
			return h.div.attrs(sx(styles.root)).children(
				h.section.attrs({ "aria-labelledby": "notify-device", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "notify-device", ...sx(styles.heading) }).children("This browser"),
					DevicePushSettings(h, { key: "device-push", props: { place: "settings", system: "browser", open: null } }),
				),
				h.section.attrs({ "aria-labelledby": "notify-devices", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "notify-devices", ...sx(styles.heading) }).children("Your other devices"),
					OtherDevices(h, { key: "other-devices", props: {} }),
				),
				h.section.attrs({ "aria-labelledby": "notify-keywords", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "notify-keywords", ...sx(styles.heading) }).children("Keywords"),
					h.p.attrs(sx(styles.hint)).children("A message with one of these words notifies you like a mention."),
					TagInput(h, {
						key: "keywords",
						props: { label: "Keywords", tags: prefs.keywords, placeholder: "Add a word or phrase", max: 20 },
						onEmit: { RequestedChange: ({ tags }) => change({ keywords: tags }) },
					}),
				),
				h.section.attrs({ "aria-labelledby": "notify-quiet", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "notify-quiet", ...sx(styles.heading) }).children("Quiet hours"),
					h.p.attrs(sx(styles.hint)).children("Nothing notifies you in these hours, and you show as do not disturb."),
					Switch(h, { key: "quiet-on", checked: prefs.quiet.on, label: "Pause notifications every night", onToggle: (on) => quiet({ on }) }),
					h.div.attrs(sx(styles.times)).children(
						TimePicker(h, { key: "quiet-from", props: { label: "From", value: prefs.quiet.from, step: 30, required: true, disabled: !prefs.quiet.on }, onEmit: { RequestedChange: ({ value }) => quiet({ from: value ?? prefs.quiet.from }) } }),
						TimePicker(h, { key: "quiet-to", props: { label: "To", value: prefs.quiet.to, step: 30, required: true, disabled: !prefs.quiet.on }, onEmit: { RequestedChange: ({ value }) => quiet({ to: value ?? prefs.quiet.to }) } }),
					),
					isQuiet(prefs.quiet, h.props.now, me.person.timeZone) && h.p.attrs(sx(styles.now)).children("Quiet hours are on now."),
				),
				h.section.attrs({ "aria-labelledby": "notify-badge", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "notify-badge", ...sx(styles.heading) }).children("Unread count"),
					Switch(h, { key: "badge", checked: prefs.badge, label: "Show the unread count in the tab’s title", onToggle: (badge) => change({ badge }) }),
				),
			)
		},
	})),
})

export const NotificationSettings = NotificationSettingsNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetMe.layer, SetNotificationPrefs.layer).pipe(Layer.provide(ChatLive)),
))
