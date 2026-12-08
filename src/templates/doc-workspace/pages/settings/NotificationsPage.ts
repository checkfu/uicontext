import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { Button } from "../../../../Button.ts"
import { Select } from "../../../../FormControls.ts"
import { NotificationMatrix, NotifyValue } from "../../../../NotificationMatrix.ts"
import { QueryView } from "../../../../QueryView.ts"
import { RadioGroup } from "../../../../RadioGroup.ts"
import { SettingsBody, SettingsSection } from "../../../../Settings.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { digestOn, hourLabel, levelLabel, notifyChannels, notifyGroups, WatchLevel, watchChoices } from "../../domain/Notify.ts"
import { GetNotify } from "../../queries/GetNotify.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { pageHref, SIDEBAR } from "../../routes.ts"
import { DocsLive } from "../../services/Docs.ts"
import { SetNotify } from "../../writes.ts"

// `/settings/notifications`: how loudly the person hears about the workspace, which events reach the
// inbox, email and their phone and how often, the hour the daily digest goes out, and the pages they
// gave a level of their own (it beats the workspace's, and their subpages follow it).

const NotificationsMessage = UiSchema.TaggedEnum({
	ClickedRetry: {},
	PickedWorkspace: { level: Schema.String },
	ChangedMatrix: { value: NotifyValue, cadence: Schema.Record(Schema.String, Schema.String) },
	PickedHour: { hour: Schema.String },
	PickedPageLevel: { page: Schema.String, level: Schema.String },
	ClickedFollowWorkspace: { page: Schema.String },
})

const styles = stylex.create({
	digest: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", fontSize: font.sm, color: color.muted },
	stack: { display: "grid", gap: space.md },
	list: { listStyle: "none", margin: 0, padding: 0 },
	row: {
		display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap", paddingBlock: space.sm, paddingInline: space.md,
		borderBlockStartWidth: { default: stroke.hairline, ":first-child": 0 }, borderBlockStartStyle: "solid", borderBlockStartColor: color.line,
	},
	title: { flexGrow: 1, minWidth: 0, color: color.fg, fontSize: font.sm, fontWeight: weight.medium, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
	select: { inlineSize: "auto", maxInlineSize: "100%" },
	empty: { margin: 0, padding: space.md, fontSize: font.sm, color: color.muted },
})

const isLevel = Schema.is(WatchLevel)

const NotificationsPageNoDeps = Html.component({
	name: "NotificationsPage",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: NotificationsMessage,
	queries: { notify: { query: GetNotify, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		ClickedRetry: ($) => $.run(ReloadDocs.make()),
		PickedWorkspace: ($, { level }) => (isLevel(level) ? $.run(SetNotify.make({ change: { workspace: level } })) : $.model),
		ChangedMatrix: ($, { value, cadence }) => $.run(SetNotify.make({ change: { value, cadence } })),
		PickedHour: ($, { hour }) => $.run(SetNotify.make({ change: { digestHour: Number(hour) } })),
		PickedPageLevel: ($, { page, level }) => (isLevel(level) ? $.run(SetNotify.make({ change: { page: { page, level } } })) : $.model),
		ClickedFollowWorkspace: ($, { page }) => $.run(SetNotify.make({ change: { page: { page, level: null } } })),
	},
	view: (h) => {
		const bar = PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Settings" }, { label: "Notifications" }], heading: false })
		const result = h.queries.notify
		if (!AsyncResult.isSuccess(result)) {
			return h.div.attrs(sx(frame.page)).children(bar, QueryView(h, result, {
				label: "Loading notification settings",
				fill: true,
				loading: () => SkeletonList(h, { label: "Loading notification settings", shape: "rows", count: 6 }),
				copy: { Unreachable: "Couldn’t load your notification settings." },
				retry: NotificationsMessage.ClickedRetry(),
				ready: () => null,
			}))
		}
		const n = result.value
		return h.div.attrs(sx(frame.page)).children(bar, SettingsBody(h, {
			title: "Notifications",
			lead: "What reaches you, where, and how often.",
			children: [
				SettingsSection(h, {
					title: "Across the workspace",
					description: "A page you set yourself beats this, and its subpages follow it.",
					card: "padded",
					children: RadioGroup(h, {
						id: "notify-workspace",
						ariaLabel: "Across the workspace",
						value: n.workspace,
						options: watchChoices.map((c) => ({ value: c.id, label: c.label, description: c.hint })),
						onChange: (level) => NotificationsMessage.PickedWorkspace({ level }),
					}),
				}),
				SettingsSection(h, {
					title: "Where you hear it",
					description: "Each event, by channel. A daily digest sends what you haven’t read; a day with nothing new sends nothing.",
					card: false,
					children: h.div.attrs(sx(styles.stack)).children(
						NotificationMatrix(h, {
							key: "matrix",
							props: { label: "Events by channel", channels: notifyChannels, groups: notifyGroups, value: n.value, cadence: n.cadence },
							onEmit: { RequestedChange: ({ value, cadence }) => NotificationsMessage.ChangedMatrix({ value, cadence }) },
						}),
						digestOn(n) && h.label.key("digest").attrs({ "data-testid": "digest-hour", ...sx(styles.digest) }).children(
							"Send the digest at",
							Select(h, { size: "sm", style: styles.select })
								.attrs({ "aria-label": "Digest hour" })
								.value(String(n.digestHour))
								.on("change", ({ value }) => NotificationsMessage.PickedHour({ hour: value }))
								.children(Array.from({ length: 24 }, (_, hour) => h.option.key(String(hour)).attrs({ value: String(hour) }).children(hourLabel(hour)))),
							"your time",
						),
					),
				}),
				SettingsSection(h, {
					title: "Pages with their own level",
					description: "Set one from a page’s menu.",
					card: "flush",
					children: n.pages.length === 0
						? h.p.attrs(sx(styles.empty)).children("None yet. Every page follows the workspace.")
						: h.ul.attrs({ "aria-label": "Pages with their own level", ...sx(styles.list) }).children(n.pages.map((p) =>
							h.li.key(p.page).attrs({ "data-testid": `notify-page-${p.page}`, ...sx(styles.row) }).children(
								h.a.attrs({ href: pageHref(p.page), ...sx(styles.title) }).children(p.title),
								Select(h, { size: "sm", style: styles.select })
									.attrs({ "aria-label": `How you hear about ${p.title}` })
									.value(p.level)
									.on("change", ({ value }) => NotificationsMessage.PickedPageLevel({ page: p.page, level: value }))
									.children(watchChoices.map((c) => h.option.key(c.id).attrs({ value: c.id }).children(levelLabel(c.id)))),
								Button(h, { emphasis: "ghost", size: "sm" })
									.attrs({ "aria-label": `${p.title}: follow the workspace` })
									.on("click", NotificationsMessage.ClickedFollowWorkspace({ page: p.page }))
									.children("Follow workspace"),
							))),
				}),
			],
		}))
	},
})

export const NotificationsPage = NotificationsPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetNotify.layer, SetNotify.layer).pipe(Layer.provide(DocsLive))))
