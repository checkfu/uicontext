import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatTime } from "../../../../domain/Time.ts"
import { localeSource } from "../../../../locale/key.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { GetMe } from "../../queries/GetMe.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { TeamChatRoute } from "../../routes.ts"
import { Loaded } from "../Loaded.ts"

// You on a phone: who the reader is to everyone else, their status, and whether they're here; then
// what they hear about, the workspace's settings, and Sign out.

export const YouScreenMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PressedNotifications: {}, PressedSettings: {}, PressedSignOut: {} })

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	card: { alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.xl, paddingVertical: t.space.xxl },
	name: { ...t.type.pageTitle, color: t.color.fg, textAlign: "center" },
	title: { ...t.type.body, color: t.color.muted, textAlign: "center" },
	rows: { borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.xl, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	label: { ...t.type.body, color: t.color.muted },
	value: { ...t.type.body, color: t.color.fg, flexShrink: 1, textAlign: "right" },
	pressed: { backgroundColor: t.color.hover },
	signOut: { ...t.type.body, color: t.color.danger },
	gap: { height: t.space.xl },
} as const))

export const YouScreen = Native.component({
	name: "YouScreen",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Null,
	message: YouScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { me: { query: GetMe, args: () => ({}) } },
}).make({
	init: () => null,
	update: {
		PressedRetry: ($) => $.run(ReloadChat.make()),
		PressedNotifications: ($) => $.run(Router.push(TeamChatRoute, TeamChatRoute.Notifications()).pipe(Command.asNoop)),
		PressedSettings: ($) => $.run(Router.push(TeamChatRoute, TeamChatRoute.Settings()).pipe(Command.asNoop)),
		// signing out leaves the workspace for the sign-in screen
		PressedSignOut: ($) => $.run(Router.replace(TeamChatRoute, TeamChatRoute.SignIn({ search: { out: "1" } })).pipe(Command.asNoop)),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const row = (label: string, value: string) =>
			h.view.key(label).style(s.row).prop("accessible", true).children(h.text.style(s.label).children(label), h.text.style(s.value).children(value))
		const page = h.props.page
		const loaded = AsyncResult.isSuccess(h.queries.me)
		return h.view.style(s.screen).children(
			// while it loads the title waits above; once loaded it scrolls with the profile
			!loaded && LargeTitle(h, page),
			Loaded(h, h.queries.me, {
				label: "Loading your profile",
				failed: "Couldn't load your profile.",
				retry: YouScreenMessage.PressedRetry(),
				ready: ({ person, away, pausedUntil }) =>
					h.scroll.pipe(pageScroll(h, page)).children(
						LargeTitle(h, page),
						h.view.style(s.card).children(
							Avatar(h, { id: person.id, name: person.name, size: "xl", presence: away ? "away" : person.presence, decorative: true }),
							h.text.style(s.name).prop("role", "heading").children(person.name),
							person.title !== undefined && h.text.style(s.title).children(person.title),
						),
						h.view.style(s.rows).children(
							row("Status", person.status === undefined ? "No status" : `${person.status.emoji} ${person.status.text}`),
							row("Availability", away ? "Away" : "Active"),
							Pressable(h, { onPress: YouScreenMessage.PressedNotifications(), props: { ...pressFeedback(s.pressed) } })
								.style(s.row).prop("role", "link").prop("testID", "notification-settings")
								.prop("accessibilityLabel", `Notifications, ${pausedUntil === null ? "on" : "paused"}`)
								.children(
									h.text.style(s.label).children("Notifications"),
									h.text.style(s.value).children(`${pausedUntil === null ? "On" : `Paused until ${formatTime(pausedUntil, {}, { timeStyle: "short" })}`} ›`),
								),
							Pressable(h, { onPress: YouScreenMessage.PressedSettings(), props: { ...pressFeedback(s.pressed) } })
								.style(s.row).prop("role", "link").prop("testID", "workspace-settings").prop("accessibilityLabel", "Workspace settings")
								.children(h.text.style(s.label).children("Workspace settings"), h.text.style(s.value).children("Members, teams, theme ›")),
						),
						h.view.style(s.gap),
						h.view.style(s.rows).children(
							Pressable(h, { onPress: YouScreenMessage.PressedSignOut(), props: { ...pressFeedback(s.pressed) } })
								.style(s.row).prop("role", "button").prop("testID", "sign-out")
								.children(h.text.style(s.signOut).children("Sign out")),
						),
					),
			}),
		)
	},
})
