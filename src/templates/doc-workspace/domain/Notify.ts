import { Query } from "effect/ui"
import { Schema } from "effect"
import { NotifyValue, type NotifyChannel, type NotifyGroup } from "../../../NotificationMatrix.core.ts"

// What a person sets about being told: how loudly they hear about the workspace, the pages they set
// a level of their own on, which events reach which channel, and when the daily digest goes out.

/** How loudly: everything, mentions and replies, or only a direct mention. */
export const WatchLevel = /* @__PURE__ */ Schema.Literals(["all", "mentions", "off"])
export type WatchLevel = typeof WatchLevel.Type

export const watchChoices: ReadonlyArray<{ readonly id: WatchLevel; readonly label: string; readonly short: string; readonly hint: string }> = [
	{ id: "all", label: "All activity", short: "All", hint: "Edits, comments and new subpages, besides mentions and replies." },
	{ id: "mentions", label: "Mentions and replies", short: "Mentions", hint: "When someone mentions you, replies to you, or a reminder comes due." },
	{ id: "off", label: "Only direct mentions", short: "Direct only", hint: "No replies and no activity: only an @-mention or a reminder you set." },
]

export const levelLabel = (level: WatchLevel) => watchChoices.find((c) => c.id === level)?.label ?? level

export const NotifySettings = /* @__PURE__ */ Schema.Struct({
	workspace: WatchLevel,
	/** pages with a level of their own, which beats the workspace's; their subpages follow them */
	pages: Schema.Array(Schema.Struct({ page: Schema.String, title: Schema.String, level: WatchLevel })),
	/** by event, the channels it reaches */
	value: NotifyValue,
	/** by channel, how often it sends */
	cadence: Schema.Record(Schema.String, Schema.String),
	/** the hour (0 to 23) the daily digest goes out */
	digestHour: Schema.Int,
})
export type NotifySettings = typeof NotifySettings.Type

export const NotifyChange = /* @__PURE__ */ Schema.Struct({
	workspace: Schema.optional(WatchLevel),
	/** a page's own level, or null to follow the workspace again */
	page: Schema.optional(Schema.Struct({ page: Schema.String, level: Schema.NullOr(WatchLevel) })),
	value: Schema.optional(NotifyValue),
	cadence: Schema.optional(Schema.Record(Schema.String, Schema.String)),
	digestHour: Schema.optional(Schema.Int),
})
export type NotifyChange = typeof NotifyChange.Type

export const DIGEST = "Daily digest"

export const notifyChannels: ReadonlyArray<NotifyChannel> = [
	{ id: "inbox", name: "Inbox" },
	{ id: "email", name: "Email", cadences: ["Right away", DIGEST] },
	{ id: "push", name: "Mobile", cadences: ["Right away", "Only when away"] },
]

export const notifyGroups: ReadonlyArray<NotifyGroup> = [
	{
		name: "Pages",
		events: [
			{ id: "mention", label: "Mentions", hint: "In a page or a comment" },
			{ id: "reply", label: "Replies to my comments" },
			{ id: "edit", label: "Edits to pages I follow" },
			{ id: "subpage", label: "New subpages", hint: "Under pages I follow" },
		],
	},
	{
		name: "Reminders",
		events: [
			{ id: "reminder", label: "Reminders I set" },
			{ id: "verify", label: "Verification running out", hint: "On pages I own" },
		],
	},
	{
		name: "Access",
		events: [
			{ id: "access", label: "Access requests", hint: "On pages I manage" },
			{ id: "invite", label: "Invites to a page or teamspace" },
			{ id: "sign-in", label: "New sign-in", locked: { email: "Security mail always sends" } },
		],
	},
]

/** What a fresh account starts with: mentions and asks everywhere, edits in the inbox only. */
export const notifyDefault: NotifyValue = {
	mention: ["inbox", "email", "push"],
	reply: ["inbox", "push"],
	edit: ["inbox"],
	subpage: ["inbox"],
	reminder: ["inbox", "email", "push"],
	verify: ["inbox", "email"],
	access: ["inbox", "email"],
	invite: ["inbox", "email"],
}

/** The clock face an hour (0 to 23) shows as: 9:00 AM. */
export const hourLabel = (hour: number): string => {
	const h = ((hour % 24) + 24) % 24
	return `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "AM" : "PM"}`
}

/** The level the person set on a page themselves, if any. */
export const ownLevel = (settings: Pick<NotifySettings, "pages">, page: string): WatchLevel | undefined =>
	settings.pages.find((p) => p.page === page)?.level

/** Whether email goes out as one daily digest. */
export const digestOn = (settings: Pick<NotifySettings, "cadence">) => settings.cadence.email === DIGEST

/** The notification settings. */
export const NotifyTag = Query.Tag("doc-workspace/notify")
