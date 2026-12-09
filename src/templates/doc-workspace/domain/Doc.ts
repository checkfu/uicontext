import { Query } from "effect/ui"
import { Schema } from "effect"
import { Actor } from "../../../domain/Actor.ts"
import { ReviewedChange } from "../../../SuggestedEdits.core.ts"
import { defaultView, FormConfig, Item, Property, SavedView, Value, type View } from "../../../domain/Record.ts"
import { formatTime } from "../../../domain/Time.ts"
import { Block, Range } from "../../../Blocks.ts"
import { Shape } from "../../../canvas/Scene.ts"
import { CommentThread, EditorComment } from "../../../domain/Comment.ts"
import type { DatabaseLayout, DatabaseView } from "../../../domain/Database.ts"
import { ancestorsOf, type Crumb, PageSection, trailOf, TreePage } from "../../../domain/PageTree.ts"
import { closesLoop, daysBetween, dependenciesOf, shiftDependents } from "../../../domain/Dependency.ts"
import { nestRefusal } from "../../../domain/RecordTree.ts"
import { Automation, noticeText } from "../../../domain/Automation.ts"
import { aiInputs, isAiProperty, staleAfter } from "../../../domain/AiProperty.ts"
import { RowTemplate } from "../../../domain/RowTemplate.ts"
import { formatCount } from "../../../domain/Format.ts"
import { draftAiCell } from "./Writer.ts"
import { type RoleOption, ShareEntry } from "../../../domain/Share.ts"

// The company brain's nouns. A page has a place in the tree, a header (icon, cover, title and, for a
// page that is a record, its properties) and a body of blocks. Top-level pages are teamspaces: each
// has members, an access level and a default role for its pages. A wiki page lists the pages under
// it with their owners, and an owner verifies a page until a date. A database block shows a
// collection of records. Comments are threads anchored to a range of a page's text. The fields,
// roles and people below are configuration the app owns.

/** Who vouches for a page and until when: `until` null is verified with no end. */
export const Verification = /* @__PURE__ */ Schema.Struct({
	/** who verified it last */
	by: Schema.String,
	at: Schema.String,
	until: Schema.NullOr(Schema.String),
})
export type Verification = typeof Verification.Type

const DAY = 86_400_000
/** Verifications that run out sooner than this ask their owner to look again. */
export const REMIND_WITHIN = 7 * DAY

export type VerificationState = "none" | "verified" | "expiring" | "expired"

/** Where a page's verification stands at `now`. */
export const verificationState = (verification: Verification | undefined, now: string): VerificationState => {
	if (verification === undefined) return "none"
	if (verification.until === null) return "verified"
	const left = Date.parse(verification.until) - Date.parse(now)
	return left < 0 ? "expired" : left < REMIND_WITHIN ? "expiring" : "verified"
}

const verifiedDay = (iso: string) => formatTime(Date.parse(iso), { locale: "en" }, { month: "short", day: "numeric" })

/** "Verified until Mar 3", "Verification expired Nov 20", "Verified". */
export const verificationLabel = (verification: Verification | undefined, now: string) => {
	const state = verificationState(verification, now)
	if (verification === undefined || state === "none") return "Not verified"
	if (verification.until === null) return "Verified"
	return state === "expired" ? `Expired ${verifiedDay(verification.until)}` : `Verified until ${verifiedDay(verification.until)}`
}

/** A page on the open web: its link's token, whether search engines may list it, and who put it there. */
export const Publication = /* @__PURE__ */ Schema.Struct({
	/** the token in its public address; publishing again after taking it down makes a new one */
	link: Schema.String,
	indexing: Schema.Boolean,
	by: Schema.String,
	at: Schema.String,
})
export type Publication = typeof Publication.Type

/** How a page reads: its typeface, smaller text, and whether it uses the screen's whole width. */
export const PageStyle = /* @__PURE__ */ Schema.Struct({
	font: Schema.Literals(["default", "serif", "mono"]),
	small: Schema.Boolean,
	wide: Schema.Boolean,
})
export type PageStyle = typeof PageStyle.Type
export const plainStyle: PageStyle = { font: "default", small: false, wide: false }

/** A page with its body. */
export const Page = /* @__PURE__ */ Schema.Struct({
	...TreePage.fields,
	cover: Schema.optional(Schema.String),
	blocks: Schema.Array(Block),
	/** a page that is a record in a database */
	record: Schema.optional(Item),
	/** a database row's own page: the database it's a row of; it isn't in the page tree */
	row: Schema.optional(Schema.String),
	/** "wiki": the page lists the pages under it, each with an owner and a verification */
	kind: Schema.optional(Schema.Literal("wiki")),
	/** who answers for it: a person's id */
	owner: Schema.optional(Schema.String),
	verification: Schema.optional(Verification),
	/** who made it, and when */
	author: Schema.optional(Schema.String),
	createdAt: Schema.optional(Schema.String),
	/** on the open web, with the pages under it */
	published: Schema.optional(Publication),
	/** how it reads; absent is the plain style */
	style: Schema.optional(PageStyle),
	/** a whiteboard: its canvas takes the place of the text */
	board: Schema.optional(Schema.Array(Shape)),
})
export type Page = typeof Page.Type

/** A page's place on the web: published itself, or public through a page above it that is. */
export const PageWeb = /* @__PURE__ */ Schema.Struct({
	published: Schema.NullOr(Publication),
	via: Schema.NullOr(Schema.Struct({ id: Schema.String, title: Schema.String })),
})
export type PageWeb = typeof PageWeb.Type

/** The page at or above `id` that puts it on the web: the nearest published one. */
export const publishedRoot = <P extends TreePage & { readonly published?: Publication | undefined }>(pages: ReadonlyArray<P>, id: string): P | undefined => {
	const byId = new Map(pages.map((p) => [p.id, p]))
	return [id, ...ancestorsOf(pages, id, byId)].map((at) => byId.get(at)).find((p) => p?.published !== undefined)
}

/** Where `id` stands on the web. */
export const webOf = (pages: ReadonlyArray<Page>, id: string): PageWeb => {
	const page = pages.find((p) => p.id === id)
	const root = publishedRoot(pages, id)
	return {
		published: page?.published ?? null,
		via: root === undefined || root.id === id ? null : { id: root.id, title: root.title || "Untitled" },
	}
}

/** Someone's request for access to a page, for whoever has full access on it to answer. */
export const AccessRequest = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	page: Schema.String,
	person: Schema.String,
	/** the role asked for */
	role: Schema.String,
	note: Schema.String,
	at: Schema.String,
})
export type AccessRequest = typeof AccessRequest.Type

/** Where the person's own request for a page stands. */
export const MyRequest = /* @__PURE__ */ Schema.Struct({
	status: Schema.Literals(["none", "asked", "declined"]),
	role: Schema.optional(Schema.String),
})
export type MyRequest = typeof MyRequest.Type

/** The records an inline database shows, what they are, its title and the view it shows them in. */
export const Collection = /* @__PURE__ */ Schema.Struct({
	title: Schema.String,
	/** which properties and views it has: "tasks", "roadmap", "accounts" */
	schema: Schema.optional(Schema.String),
	items: Schema.Array(Item),
	/** the view shown, by id */
	view: Schema.String,
	/** its views, each with its own filter, sort and fields, once someone changed one; the schema's until then */
	views: Schema.optional(Schema.Array(SavedView)),
	/**
	 * a linked view: the database whose records it shows, through views of its own. Its records and
	 * fields are that database's, and a new or changed record lands there.
	 */
	source: Schema.optional(Schema.Struct({ id: Schema.String, title: Schema.String })),
	/** what happens on its own when a record is added or a field is set */
	automations: Schema.optional(Schema.Array(Automation)),
	/** a table of its own, as an imported CSV brings: the title column's name and the other fields */
	table: Schema.optional(Schema.Struct({ title: Schema.String, fields: Schema.Array(Property) })),
	/** properties added to it after its schema's: an AI summary, a translation */
	added: Schema.optional(Schema.Array(Property)),
	/** templates for its new rows, in the New menu; a row the AI writes may follow one */
	templates: Schema.optional(Schema.Array(RowTemplate)),
	/** the template New starts each row from; absent, rows start blank */
	rowDefault: Schema.optional(Schema.String),
})
export type Collection = typeof Collection.Type

/** A database's form as anyone with its link fills it: what it asks, never the records. */
export const PublicForm = /* @__PURE__ */ Schema.Struct({
	collection: Schema.String,
	view: Schema.String,
	/** the database's title */
	label: Schema.String,
	fields: Schema.Array(Property),
	form: FormConfig,
})
export type PublicForm = typeof PublicForm.Type

/** A page as anyone with its public link reads it: no comments, sharing or history. */
export const PublicPage = /* @__PURE__ */ Schema.Struct({
	link: Schema.String,
	page: Schema.Struct({ id: Schema.String, title: Schema.String, icon: Schema.optional(Schema.String), cover: Schema.optional(Schema.String), blocks: Schema.Array(Block) }),
	/** from the published page down to this one */
	trail: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String })),
	/** the pages under it, each public through the same link */
	children: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String, icon: Schema.optional(Schema.String) })),
	collections: Schema.Record(Schema.String, Collection),
	indexing: Schema.Boolean,
})
export type PublicPage = typeof PublicPage.Type

/** A database on a screen of its own: the records, and the page it sits in. */
export const DatabaseDetail = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	collection: Collection,
	page: Schema.NullOr(Schema.Struct({ id: Schema.String, title: Schema.String, icon: Schema.optional(Schema.String) })),
})
export type DatabaseDetail = typeof DatabaseDetail.Type

export const TeamspaceAccess = /* @__PURE__ */ Schema.Literals(["open", "closed", "private"])
export type TeamspaceAccess = typeof TeamspaceAccess.Type

export const TeamspaceRole = /* @__PURE__ */ Schema.Literals(["owner", "member"])
export type TeamspaceRole = typeof TeamspaceRole.Type

/** A teamspace: the top-level page its pages live under, its members and who may join or see it. */
export const Teamspace = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	icon: Schema.String,
	description: Schema.String,
	/** the top-level page the teamspace's pages sit under */
	page: Schema.String,
	access: TeamspaceAccess,
	/** what members may do with its pages unless a page says otherwise: a role from `roles` */
	pageAccess: Schema.String,
	members: Schema.Array(Schema.Struct({ person: Schema.String, role: TeamspaceRole })),
})
export type Teamspace = typeof Teamspace.Type

/** What search and the wiki need to know of each page, without its body. */
export const PageInfo = /* @__PURE__ */ Schema.Struct({
	author: Schema.String,
	createdAt: Schema.String,
	editedAt: Schema.String,
	kind: Schema.optional(Schema.Literal("wiki")),
	owner: Schema.optional(Schema.String),
	verification: Schema.optional(Verification),
	/** it holds a database */
	database: Schema.Boolean,
})
export type PageInfo = typeof PageInfo.Type

/** The sidebar's tree: every page without its body, the starred ones, and how many are in the trash. */
export const Workspace = /* @__PURE__ */ Schema.Struct({
	pages: Schema.Array(TreePage),
	favorites: Schema.Array(Schema.String),
	trashed: Schema.Number,
	teamspaces: Schema.Array(Teamspace),
	/** each page's author, dates, owner and verification, by id */
	info: Schema.Record(Schema.String, PageInfo),
	/** pages the person opened lately, newest first */
	recent: Schema.Array(Schema.String),
	/** closed teamspaces the person asked to join */
	asked: Schema.Array(Schema.String),
	/** the databases a page can show a linked view of */
	databases: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String })),
	/** the linked views, each by its own name */
	linkedViews: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String })),
	/** the synced blocks a page can show: each with its blocks, as the page it was made in has them */
	synced: Schema.Array(Schema.Struct({ id: Schema.String, page: Schema.String, blocks: Schema.Array(Block) })),
})
export type Workspace = typeof Workspace.Type

/** Where a person stands with a teamspace: in it, free to join, able to ask, or asked; null for a private one they aren't in. */
export type Standing = "member" | "join" | "ask" | "asked"
export const standingOf = (t: Teamspace, person: string, asked: ReadonlyArray<string>): Standing | null =>
	t.members.some((m) => m.person === person) ? "member"
		: t.access === "open" ? "join"
			: t.access === "closed" ? (asked.includes(t.id) ? "asked" : "ask")
				: null

/** The teamspaces a person may find, theirs first, then ones to join, then ones to ask to join. */
export const browsable = (teamspaces: ReadonlyArray<Teamspace>, person: string, asked: ReadonlyArray<string>) => {
	const rank: Readonly<Record<Standing, number>> = { member: 0, join: 1, ask: 2, asked: 2 }
	return teamspaces
		.flatMap((teamspace) => {
			const standing = standingOf(teamspace, person, asked)
			return standing === null ? [] : [{ teamspace, standing }]
		})
		.toSorted((a, b) => rank[a.standing] - rank[b.standing])
}
/** A teamspace's members in a line: "Iris Park, Sam Ortiz and 1 more". */
export const membersLine = (t: Teamspace) => {
	const names = t.members.slice(0, 2).map((m) => nameOf(m.person))
	const rest = t.members.length - names.length
	return rest > 0 ? `${names.join(", ")} and ${rest} more` : names.join(" and ")
}

/** The pages of teamspaces a person isn't in, by id: the sidebar leaves them out until they join. */
export const outsidePages = (pages: ReadonlyArray<{ readonly id: string; readonly parent?: string | null | undefined }>, teamspaces: ReadonlyArray<Teamspace>, person: string) => {
	const roots = new Set(teamspaces.filter((t) => !t.members.some((m) => m.person === person)).map((t) => t.page))
	if (roots.size === 0) return new Set<string>()
	const parentOf = new Map(pages.map((p) => [p.id, p.parent ?? null]))
	const top = (id: string) => {
		let at = id
		for (let i = 0; i < 64; i++) {
			const up = parentOf.get(at) ?? null
			if (up === null) return at
			at = up
		}
		return at
	}
	return new Set(pages.filter((p) => roots.has(top(p.id))).map((p) => p.id))
}

/** Who the page is shared with, and what everyone else in the workspace may do. */
export const Sharing = /* @__PURE__ */ Schema.Struct({ entries: Schema.Array(ShareEntry), general: Schema.String })
export type Sharing = typeof Sharing.Type

/** A page that links here, with the words around its link. */
export const Backlink = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	icon: Schema.optional(Schema.String),
	/** the linking block's text */
	excerpt: Schema.String,
	/** the linking block, to open the page at it */
	block: Schema.optional(Schema.String),
})
export type Backlink = typeof Backlink.Type

/** One page as the editor opens it: the page, the databases in it, its comments and its backlinks. */
/** Edits an agent suggested to a page, waiting for a person: each change accepted, rejected or pending. */
export const PageSuggestion = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	by: Actor,
	summary: Schema.String,
	at: Schema.String,
	changes: Schema.Array(ReviewedChange),
})
export type PageSuggestion = typeof PageSuggestion.Type

export const PageDetail = /* @__PURE__ */ Schema.Struct({
	page: Page,
	collections: Schema.Record(Schema.String, Collection),
	threads: Schema.Array(CommentThread),
	anchors: Schema.Array(EditorComment),
	sharing: Sharing,
	web: PageWeb,
	/** when it last changed */
	editedAt: Schema.String,
	/** the pages that link here, in tree order */
	linkedFrom: Schema.Array(Backlink),
	/** edits suggested to it that still have changes to review */
	suggestions: Schema.Array(PageSuggestion),
})
export type PageDetail = typeof PageDetail.Type

/** A page in the trash, with the subpages it took along. */
export const TrashEntry = /* @__PURE__ */ Schema.Struct({ page: Page, children: Schema.Array(Page), deletedAt: Schema.String })
export type TrashEntry = typeof TrashEntry.Type

/** A change to a page's header or body. `null` clears the icon or the cover. */
export const PagePatch = /* @__PURE__ */ Schema.Struct({
	title: Schema.optional(Schema.String),
	icon: Schema.optional(Schema.NullOr(Schema.String)),
	cover: Schema.optional(Schema.NullOr(Schema.String)),
	blocks: Schema.optional(Schema.Array(Block)),
	board: Schema.optional(Schema.Array(Shape)),
})
export type PagePatch = typeof PagePatch.Type

/** Where a page goes: under `parent`, or at the top of `section`, before `before`. */
export const PageMove = /* @__PURE__ */ Schema.Struct({
	page: Schema.String,
	parent: Schema.NullOr(Schema.String),
	section: PageSection,
	before: Schema.NullOr(Schema.String),
})
export type PageMove = typeof PageMove.Type

/** A comment to post: on a thread, or a new thread on the quoted range. */
export const NewComment = /* @__PURE__ */ Schema.Struct({
	page: Schema.String,
	thread: Schema.NullOr(Schema.String),
	body: Schema.String,
	anchor: Schema.NullOr(Schema.Struct({ range: Range, quote: Schema.String })),
})
export type NewComment = typeof NewComment.Type

/** A saved state of a page: its title and blocks as they were at `at`, and who wrote them. */
export const PageVersion = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	at: Schema.String,
	author: Schema.String,
	title: Schema.String,
	blocks: Schema.Array(Block),
	/** what made it: "Restored from Nov 28, 10:12" */
	note: Schema.optional(Schema.String),
})
export type PageVersion = typeof PageVersion.Type

/** Who read a page and how often, over the last 28 days. */
export const PageAnalytics = /* @__PURE__ */ Schema.Struct({
	/** views per day, oldest first, ending today */
	days: Schema.Array(Schema.Number),
	viewers: Schema.Array(Schema.Struct({ person: Schema.String, views: Schema.Number, last: Schema.String })),
})
export type PageAnalytics = typeof PageAnalytics.Type

/** Something in the inbox: a page of yours whose verification runs out, a mention of you, a reminder that came due, or someone asking for access. */
export const InboxItem = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	kind: Schema.Literals(["expiring", "expired", "mention", "access", "reminder", "automation"]),
	page: Schema.String,
	/** when it happened, or when the verification runs out */
	at: Schema.String,
	/** the mention's words */
	excerpt: Schema.optional(Schema.String),
	block: Schema.optional(Schema.String),
	/** who mentioned you, or asks for access */
	actor: Schema.optional(Schema.String),
	/** the access asked for: the role, and the request to answer */
	access: Schema.optional(Schema.Struct({ request: Schema.String, role: Schema.String })),
	/** what it's about, when that's a database's row and not a page in the tree */
	title: Schema.optional(Schema.String),
	/** a notice (a mention, a reminder, what an automation said) you've opened; requests and pages to verify wait until they're done */
	read: Schema.optional(Schema.Boolean),
})
export type InboxItem = typeof InboxItem.Type

/** Whether an item is a notice, read once it's opened, rather than something waiting until it's done. */
export const isNotice = (item: Pick<InboxItem, "kind">) => item.kind === "mention" || item.kind === "reminder" || item.kind === "automation"
/** The notices not yet read, by id: what "Mark all as read" marks. */
export const unreadNotices = (items: ReadonlyArray<InboxItem>) => items.filter((i) => isNotice(i) && i.read !== true).map((i) => i.id)

/** The inbox's number, the same on every screen: what waits on you and isn't read, and how many of those name you. */
export const inboxBadge = (items: ReadonlyArray<InboxItem>): { readonly count: number; readonly mentions: number; readonly label: string } => {
	const waiting = items.filter((item) => item.read !== true)
	const mentions = waiting.filter((item) => item.kind === "mention").length
	return {
		count: waiting.length,
		mentions,
		label: mentions === 0 ? `${waiting.length} waiting` : `${waiting.length} waiting, ${formatCount(mentions, "mention")}`,
	}
}

/** What a notify automation told someone about a row: the row's page opens from it. */
export interface Notice {
	readonly id: string
	readonly person: string
	readonly page: string
	readonly title: string
	readonly message: string
	readonly at: string
}

/** The notices the automations that ran (`ran`) on `item` send. */
export const noticesOf = (automations: ReadonlyArray<Automation>, ran: ReadonlyArray<string>, item: Item, at: string): ReadonlyArray<Notice> =>
	automations.flatMap((a) => (a.notify === undefined || !ran.includes(a.id) ? [] : [{
		id: `notice:${a.id}:${item.id}:${at}`, person: a.notify.person, page: item.id, title: item.title || "Untitled", message: noticeText(a.notify, item), at,
	}]))

export const RecordValue = Value

export class PageNotFound extends Schema.TaggedError<PageNotFound>()("PageNotFound", { id: Schema.String }) {}

/** The tree: titles, icons, places, favorites and the trash count. */
export const TreeTag = Query.Tag("doc-workspace/tree")
/** Every open page, its databases and its comments. */
export const PagesTag = Query.Tag("doc-workspace/pages")
/** What's read in the inbox. */
export const InboxTag = Query.Tag("doc-workspace/inbox")
/** The trash. */
export const TrashTag = Query.Tag("doc-workspace/trash")
/** The Ask conversation. */
export const ChatTag = Query.Tag("doc-workspace/chat")

/** The page the workspace opens on: the company wiki. */
export const homePage = "p-home"

/** The company the sample workspace belongs to. */
export const company = "Oakline"

/** The person using the app. With sign-in, this comes from the session. */
export const me: Actor = { id: "freya", name: "Freya Lindgren", kind: "person" }
export const people: ReadonlyArray<Actor> = [
	me,
	{ id: "ana", name: "Ana Ruiz", kind: "person" },
	{ id: "theo", name: "Theo Lambert", kind: "person" },
	{ id: "iris", name: "Iris Park", kind: "person" },
	{ id: "sam", name: "Sam Okafor", kind: "person" },
	{ id: "priya", name: "Priya Pillai", kind: "person" },
	{ id: "jonas", name: "Jonas Brandt", kind: "person" },
	{ id: "lena", name: "Lena Duarte", kind: "person" },
	{ id: "kofi", name: "Kofi Darko", kind: "person" },
	{ id: "grace", name: "Grace Tan", kind: "person" },
	{ id: "scribe", name: "Scribe", kind: "agent" },
]
/** Who the share dialog can add: the workspace's people and agents who aren't on the page yet. */
export const shareCandidates = (entries: ReadonlyArray<{ readonly id: string }>) =>
	people.filter((p) => p.id !== me.id && !entries.some((e) => e.id === p.id)).map((p) => ({
		id: p.id, name: p.name, kind: p.kind === "agent" ? "agent" as const : "person" as const, detail: p.kind === "agent" ? "Agent" : `${p.id}@oakline.example`,
	}))

/** A new entry on a page's sharing: a workspace member by id, or an invited email address. */
export const shareEntryFor = (id: string, role: string) => {
	const person = people.find((p) => p.id === id)
	return person === undefined
		? { id, name: id, kind: "person" as const, role, detail: "Invited" }
		: { id, name: person.name, kind: person.kind === "agent" ? "agent" as const : "person" as const, role, detail: person.kind === "agent" ? "Agent" : `${person.id}@oakline.example` }
}

/** A person's name by id; the id itself for someone who left. */
export const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? id

/** The address of a page, for "Copy link" and the share dialog. */
export const pageLink = (id: string) => `https://oakline.example/${id}`

/** The public address of a published page's link, as `/public/:link` reads it. */
export const publicLink = (link: string) => `https://oakline.example/public/${link}`

const personOptions = people.filter((a) => a.kind === "person").map((a) => ({ value: a.id, label: a.name }))

export const pageFields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [
		{ value: "draft", label: "Draft", tone: "gray" }, { value: "review", label: "In review", tone: "orange" }, { value: "approved", label: "Approved", tone: "green" },
	] },
	{ key: "owner", label: "Owner", kind: "person", options: personOptions },
	{ key: "target", label: "Target date", kind: "date" },
	{ key: "team", label: "Teams", kind: "multiSelect", options: [
		{ value: "editor", label: "Editor", tone: "blue" }, { value: "platform", label: "Platform", tone: "purple" },
	] },
]

export const taskFields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [
		{ value: "todo", label: "Not started", tone: "gray" }, { value: "doing", label: "In progress", tone: "blue" }, { value: "done", label: "Done", tone: "green" },
	] },
	{ key: "owner", label: "Owner", kind: "person", options: personOptions },
	{ key: "start", label: "Start", kind: "date" },
	{ key: "due", label: "Due", kind: "date" },
	// relations to other tasks: their choices are the database's own records (see `fieldsOf`)
	{ key: "blockedBy", label: "Blocked by", kind: "relation", relation: { target: "Launch tasks", multiple: true }, empty: "Nothing" },
	{ key: "parent", label: "Parent task", kind: "relation", relation: { target: "Launch tasks" } },
]

export const roadmapFields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [
		{ value: "planned", label: "Planned", tone: "gray" }, { value: "building", label: "Building", tone: "blue" },
		{ value: "beta", label: "Beta", tone: "purple" }, { value: "shipped", label: "Shipped", tone: "green" },
	] },
	{ key: "owner", label: "Owner", kind: "person", options: personOptions },
	{ key: "quarter", label: "Quarter", kind: "select", options: [
		{ value: "q4", label: "Q4 2026", tone: "gray" }, { value: "q1", label: "Q1 2027", tone: "blue" }, { value: "q2", label: "Q2 2027", tone: "indigo" },
	] },
	{ key: "due", label: "Target", kind: "date" },
]

export const accountFields: ReadonlyArray<Property> = [
	{ key: "stage", label: "Stage", kind: "select", options: [
		{ value: "trial", label: "Trial", tone: "gray" }, { value: "proposal", label: "Proposal", tone: "orange" },
		{ value: "won", label: "Won", tone: "green" }, { value: "renewal", label: "Renewal due", tone: "yellow" },
	] },
	{ key: "owner", label: "Owner", kind: "person", options: personOptions },
	{ key: "seats", label: "Seats", kind: "number" },
	{ key: "arr", label: "ARR", kind: "number", format: { style: "currency", currency: "USD", decimals: 0 } },
	{ key: "renews", label: "Renews", kind: "date" },
]

/** A database's properties, the column a board groups by, its views and what a new record is called. */
export interface DatabaseSchema {
	readonly fields: ReadonlyArray<Property>
	readonly view: { readonly order: ReadonlyArray<string>; readonly widths: Readonly<Record<string, number>> }
	readonly groupBy: string
	readonly card: ReadonlyArray<string>
	/** the views it starts with; `mine` filters to the person reading */
	readonly views: (mine: string) => ReadonlyArray<SavedView>
	/** the title column's heading */
	readonly title: string
	readonly create: string
	/** what a new record starts with */
	readonly blank: Readonly<Record<string, string>>
	/**
	 * the relation listing what blocks each record, and the dates it runs between: moving a record's
	 * end moves what it blocks by the same days
	 */
	readonly dependencies?: { readonly field: string; readonly start: string; readonly end: string }
	/** the relation naming each record's parent, for sub-items */
	readonly parent?: string
}

/** The launch tasks' intake: anyone asks the team for something, and it lands as a task to do. */
export const taskForm: FormConfig = {
	title: "Ask the launch team",
	description: "Tell us what you need. We pick requests up within a day.",
	fields: [
		{ key: "title", label: "What do you need?", required: true },
		{ key: "due", label: "Needed by", help: "Leave it empty if there’s no date." },
		{ key: "status", hidden: true },
	],
	defaults: { status: "todo" },
	success: "Thanks! It’s on the launch board.",
}

/** Records whose owner is `person`. */
const owned = (person: string) => ({ match: "all" as const, conditions: [{ key: "owner", op: "is" as const, value: [person] }] })

const tasks: DatabaseSchema = {
	fields: taskFields,
	view: { order: ["status", "owner", "start", "due", "blockedBy", "parent"], widths: { status: 130, owner: 150, start: 110, due: 150, blockedBy: 200, parent: 200 } },
	groupBy: "status", card: ["owner", "due"], title: "Task", create: "New task", blank: { status: "todo" },
	dependencies: { field: "blockedBy", start: "start", end: "due" }, parent: "parent",
	views: (mine) => [
		{ id: "all", label: "All tasks", view: defaultView("table", { subItems: "parent", hidden: ["parent"], calculations: { status: "count_values", due: "date_range" } }) },
		{ id: "timeline", label: "Timeline", view: defaultView("timeline", { start: "start", end: "due", hidden: ["parent"] }) },
		{ id: "mine", label: "My tasks", view: defaultView("list", { filter: owned(mine), sort: [{ key: "due", direction: "asc" }], groupBy: "status" }) },
		{ id: "board", label: "Board", view: defaultView("board", { groupBy: "status" }) },
		{ id: "calendar", label: "Calendar", view: defaultView("calendar", { start: "due" }) },
		{ id: "chart", label: "By owner", view: defaultView("chart", { chart: { kind: "bar", groupBy: "owner", stackBy: "status", aggregate: "count" } }) },
		{ id: "form", label: "Request form", view: defaultView("form", { form: taskForm }) },
	],
}

export const databaseSchemas: Readonly<Record<string, DatabaseSchema>> = {
	tasks,
	roadmap: {
		fields: roadmapFields,
		view: { order: ["status", "owner", "quarter", "due"], widths: { status: 120, owner: 150, quarter: 110, due: 110 } },
		groupBy: "status", card: ["owner", "quarter"], title: "Project", create: "New project", blank: { status: "planned", quarter: "q1" },
		views: (mine) => [
			{ id: "all", label: "All projects", view: defaultView("table", { sort: [{ key: "due", direction: "asc" }] }) },
			{ id: "mine", label: "Mine", view: defaultView("table", { filter: owned(mine) }) },
			{ id: "board", label: "By status", view: defaultView("board", { groupBy: "status" }) },
			{ id: "gallery", label: "Gallery", view: defaultView("gallery") },
		],
	},
	accounts: {
		fields: accountFields,
		view: { order: ["stage", "owner", "seats", "arr", "renews"], widths: { stage: 130, owner: 150, seats: 80, arr: 110, renews: 110 } },
		groupBy: "stage", card: ["owner", "arr"], title: "Account", create: "New account", blank: { stage: "trial" },
		views: (mine) => [
			{ id: "all", label: "All accounts", view: defaultView("table", { sort: [{ key: "arr", direction: "desc" }], calculations: { arr: "sum", seats: "average", renews: "earliest" } }) },
			{ id: "mine", label: "My accounts", view: defaultView("table", { filter: owned(mine) }) },
			{ id: "board", label: "Pipeline", view: defaultView("board", { groupBy: "stage" }) },
			{ id: "renewals", label: "Renewals", view: defaultView("calendar", { start: "renews" }) },
			{ id: "arr", label: "ARR by stage", view: defaultView("chart", { chart: { kind: "hbar", groupBy: "stage", aggregate: "sum", field: "arr" } }) },
		],
	},
}
/** The schema a collection uses; tasks when it names none. */
/**
 * A page's trail for Breadcrumbs. A row's page isn't in the tree: its trail runs through the page
 * holding its database, then the database, which links to its own page.
 */
export const pageTrail = (tree: ReadonlyArray<TreePage>, page: Pick<Page, "id" | "title" | "icon" | "parent" | "row">, database: { readonly title: string; readonly href: string } | null): ReadonlyArray<Crumb> => {
	if (page.row === undefined) return tree.some((p) => p.id === page.id) ? trailOf(tree, page.id) : []
	const self: Crumb = { id: page.id, label: page.title || "Untitled", ...(page.icon === undefined ? {} : { icon: page.icon }) }
	const host = page.parent === undefined || page.parent === null ? [] : trailOf(tree, page.parent)
	return [...host, ...(database === null ? [] : [{ id: `database:${page.row}`, label: database.title || "Untitled", href: database.href }]), self]
}

/** A table of its own fields: a view of all its rows, a board by its first choice field. */
const tableSchema = (table: NonNullable<Collection["table"]>): DatabaseSchema => {
	const choice = table.fields.find((f) => f.kind === "select")
	return {
		fields: table.fields,
		view: { order: table.fields.map((f) => f.key), widths: {} },
		groupBy: choice?.key ?? "",
		card: table.fields.slice(0, 2).map((f) => f.key),
		views: () => [
			{ id: "all", label: "All rows", view: defaultView("table") },
			...(choice === undefined ? [] : [{ id: "board", label: "Board", view: defaultView("board", { groupBy: choice.key }) }]),
		],
		title: table.title,
		create: "New row",
		blank: {},
	}
}

export const schemaOf = (collection: Pick<Collection, "schema" | "table">): DatabaseSchema =>
	collection.table !== undefined ? tableSchema(collection.table) : databaseSchemas[collection.schema ?? "tasks"] ?? tasks

/**
 * A collection's fields as its views take them: a relation with no choices of its own links the
 * database's records to each other, so its choices are those records, by title.
 */
export const fieldsOf = (collection: Pick<Collection, "schema" | "table" | "title" | "items" | "added">): ReadonlyArray<Property> =>
	[...schemaOf(collection).fields, ...(collection.added ?? [])].map((f) =>
		f.kind === "relation" && f.options === undefined
			? { ...f, options: collection.items.map((i) => ({ value: i.id, label: i.title || "Untitled" })) }
			: f,
	)

/** What an AI property wrote on a record: the sample model's answer, marked as the AI's. */
const writtenBy = { label: "AI", agent: true }

const writeCell = (item: Item, property: Property, fields: ReadonlyArray<Property>): Item => {
	if (!isAiProperty(property)) return item
	const { [property.key]: _was, ...cells } = item.cells ?? {}
	return { ...item, values: { ...item.values, [property.key]: draftAiCell(property.ai, item.title, aiInputs(item, property, fields)) }, cells: { ...cells, [property.key]: { setBy: writtenBy } } }
}

const markCell = (item: Item, key: string, state: NonNullable<Item["cells"]>[string]): Item => ({ ...item, cells: { ...item.cells, [key]: state } })

/** Every record's cell in the AI property `key`, written now. */
export const aiWritten = (items: ReadonlyArray<Item>, fields: ReadonlyArray<Property>, key: string): ReadonlyArray<Item> => {
	const property = fields.find((f) => f.key === key)
	return property === undefined ? items : items.map((i) => writeCell(i, property, fields))
}

/** Every record's cell in `key` while the model writes it. */
export const aiWriting = (items: ReadonlyArray<Item>, key: string): ReadonlyArray<Item> => items.map((i) => markCell(i, key, { status: "generating" }))

/** What a CSV did to a database: rows added and updated, columns left out, rows with no name. */
export const ImportedRows = /* @__PURE__ */ Schema.Struct({ added: Schema.Number, updated: Schema.Number, ignored: Schema.Array(Schema.String), untitled: Schema.Number })
export type ImportedRows = typeof ImportedRows.Type

const rows = (n: number) => formatCount(n, "row")

/** What an import did, in a line: "Added 2 rows, updated 1. Left out the column “Mood”: …" */
export const importNote = ({ added, updated, ignored, untitled }: ImportedRows): string => [
	added === 0 && updated === 0 ? "Nothing changed." : `${[added > 0 ? `Added ${rows(added)}` : "", updated > 0 ? `${added > 0 ? "updated" : "Updated"} ${added > 0 ? updated : rows(updated)}` : ""].filter((x) => x !== "").join(", ")}.`,
	ignored.length === 0 ? "" : `Left out ${ignored.length === 1 ? "the column" : "the columns"} ${ignored.map((c) => `“${c}”`).join(", ")}: no property has ${ignored.length === 1 ? "that name" : "those names"}.`,
	untitled === 0 ? "" : `Skipped ${rows(untitled)} with no name.`,
].filter((x) => x !== "").join(" ")

/**
 * A record after a person changed `changed` (null: a new record): the AI properties that read it are
 * written again, or, while paused, marked outdated.
 */
export const aiRefreshed = (item: Item, fields: ReadonlyArray<Property>, changed: string | null): Item =>
	(changed === null ? fields.filter(isAiProperty) : staleAfter(fields, changed)).reduce(
		(i, p) => (p.ai?.paused === true ? (changed === null ? i : markCell(i, p.key, { status: "outdated", note: "Inputs changed" })) : writeCell(i, p, fields)),
		item,
	)

/** The collection with `property` in place of the one with its key, or added after the rest. */
export const withProperty = (collection: Collection, property: Property): Collection => {
	const table = collection.table
	if (table !== undefined && table.fields.some((f) => f.key === property.key)) {
		return { ...collection, table: { ...table, fields: table.fields.map((f) => (f.key === property.key ? property : f)) } }
	}
	const added = collection.added ?? []
	return { ...collection, added: added.some((f) => f.key === property.key) ? added.map((f) => (f.key === property.key ? property : f)) : [...added, property] }
}

/**
 * A collection's records once `item`'s `key` is `value`. A parent that would put a record under
 * itself, or too deep, is refused, as is a blocker that would close a loop; a new end moves what
 * the record blocks by the same days.
 */
export const editedRecords = (collection: Pick<Collection, "schema" | "table" | "items">, item: string, key: string, value: Value): ReadonlyArray<Item> => {
	const schema = schemaOf(collection)
	const items = collection.items
	const before = items.find((i) => i.id === item)
	if (before === undefined) return items
	if (key === "title") return items.map((i) => (i.id === item ? { ...i, title: String(value ?? "") } : i))
	const ids = Array.isArray(value) ? value : typeof value === "string" ? [value] : []
	if (key === schema.parent && nestRefusal(items, key, item, ids[0] ?? null) !== null) return items
	const deps = schema.dependencies
	let next = value
	if (deps !== undefined && key === deps.field) {
		const others = dependenciesOf(items, key).filter((d) => d.to !== item)
		next = ids.filter((b) => !closesLoop(others, b, item))
	}
	const set = (values: Item["values"], k: string, v: Value) => ({ ...values, [k]: v })
	let out = items.map((i) => (i.id === item ? { ...i, values: set(i.values, key, next) } : i))
	const days = deps !== undefined && key === deps.end ? daysBetween(before.values[key], value) : null
	if (deps !== undefined && days !== null && days !== 0) {
		const moves = shiftDependents(out, dependenciesOf(out, deps.field), item, days, deps)
		out = out.map((i) => moves.filter((m) => m.item === i.id).reduce((r, m) => ({ ...r, values: set(r.values, m.key, m.value) }), i))
	}
	return out
}

/** A collection's views: its own once changed, else its schema's for the person reading. */
export const viewsOf = (collection: Pick<Collection, "schema" | "table" | "views">): ReadonlyArray<SavedView> =>
	collection.views ?? schemaOf(collection).views(me.id)

/** The view a collection shows: the one it names, else its first. */
export const shownView = (collection: Pick<Collection, "schema" | "table" | "views" | "view">): SavedView => {
	const views = viewsOf(collection)
	return views.find((v) => v.id === collection.view) ?? views[0]!
}

const tabLayouts: ReadonlyArray<DatabaseLayout> = ["table", "board", "gallery", "list", "calendar", "timeline", "chart", "form"]

/** A collection's views as an inline database's tabs. */
export const tabsOf = (views: ReadonlyArray<SavedView>): ReadonlyArray<DatabaseView> =>
	views.map((v) => ({ id: v.id, label: v.label, layout: tabLayouts.find((l) => l === v.view.layout) ?? "table" }))

/** The month a calendar opens on: this one, or the next with a record in it. */
export const firstMonth = (records: ReadonlyArray<Item>, view: View, now: string): string => {
	const month = now.slice(0, 7)
	const days = records.flatMap((r) => { const d = r.values[view.start ?? ""]; return typeof d === "string" ? [d.slice(0, 7)] : [] }).sort()
	return days.includes(month) ? month : (days.find((d) => d > month) ?? month)
}

/** The days a timeline opens on: a few before the first record starts to a week past the last one's end, or a month from today. */
export const timelineRange = (records: ReadonlyArray<Item>, view: View, now: string): { readonly from: string; readonly to: string } => {
	const days = records.flatMap((r) => [r.values[view.start ?? ""], r.values[view.end ?? ""]]).flatMap((d) => (typeof d === "string" && d.length >= 10 ? [d.slice(0, 10)] : [])).sort()
	const shift = (iso: string, by: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + by * DAY).toISOString().slice(0, 10)
	const today = now.slice(0, 10)
	return days.length === 0 ? { from: shift(today, -3), to: shift(today, 28) } : { from: shift(days[0]!, -3), to: shift(days.at(-1)!, 7) }
}

/** A collection's form view: the one named, else its first form; undefined when it has none. */
export const formViewOf = (collection: Pick<Collection, "schema" | "table" | "views">, id?: string | null): SavedView | undefined => {
	const forms = viewsOf(collection).filter((v) => v.view.layout === "form")
	return forms.find((v) => v.id === id) ?? forms[0]
}

/** The form a view asks, as a builder edits it: its own, or one asking every field. */
export const formConfigOf = (view: View, title: string, fields: ReadonlyArray<Property>): FormConfig =>
	// what the AI writes isn't asked for
	view.form ?? { title, fields: [{ key: "title" }, ...fields.filter((f) => f.ai === undefined).map((f) => ({ key: f.key }))] }

/** The views with `id` changed to `view`. */
export const withView = (views: ReadonlyArray<SavedView>, id: string, view: View): ReadonlyArray<SavedView> =>
	views.map((v) => (v.id === id ? { ...v, view } : v))

export const roles: ReadonlyArray<RoleOption> = [
	{ value: "view", label: "Can view" },
	{ value: "comment", label: "Can comment" },
	{ value: "edit", label: "Can edit" },
	{ value: "full", label: "Full access", description: "Edit, share and delete" },
]

/** What a role lets someone do, as a request says it: "edit", "comment on", "view". */
export const roleVerb = (role: string) => (role === "comment" ? "comment on" : role === "full" ? "manage" : role === "edit" ? "edit" : "view")

/** The roles someone can ask for on a page they can't open. */
export const requestRoles: ReadonlyArray<RoleOption> = roles.filter((r) => r.value !== "full")

/** What a teamspace's members may be: owners manage its members and settings. */
export const teamspaceRoles: ReadonlyArray<{ readonly value: TeamspaceRole; readonly label: string; readonly description: string }> = [
	{ value: "owner", label: "Teamspace owner", description: "Manages members and settings" },
	{ value: "member", label: "Member", description: "Works in the teamspace’s pages" },
]

/** Who may find and join a teamspace. */
export const accessOptions: ReadonlyArray<{ readonly value: TeamspaceAccess; readonly label: string; readonly description: string }> = [
	{ value: "open", label: "Open", description: "Anyone at the company can see and join it" },
	{ value: "closed", label: "Closed", description: "Anyone can see it; members add people" },
	{ value: "private", label: "Private", description: "Only members know it exists" },
]

/** A page's general access as the share sheet offers it: only the people invited, or the whole company. */
export const generalAccess = (value: string, teamspace: string | undefined) => ({
	value,
	role: "comment",
	options: [
		{ value: "restricted", label: "Only people invited", description: "Only the people above can open it" },
		{ value: "workspace", label: `Everyone at ${company}`, description: teamspace === undefined ? "Anyone in the workspace can comment" : `Anyone in the workspace can comment; ${teamspace} members follow the teamspace’s role` },
	],
})

/** A "moved blocks" toast's id starts with this, then the page they went to: its action opens that page. */
export const MOVED_BLOCKS = "moved-blocks:"

/**
 * The pages "Move to" offers for a page's blocks, nearest first: the page above it, its neighbours,
 * its subpages, then favorites and the top of each section. Daily notes and the page itself aren't offered.
 */
export const moveTargetsFor = (page: string, tree: ReadonlyArray<TreePage>, favorites: ReadonlyArray<string>) => {
	const here = tree.find((p) => p.id === page)
	const parent = here?.parent ?? null
	const near = [
		...tree.filter((p) => p.id === parent),
		...tree.filter((p) => (p.parent ?? null) === parent && parent !== null),
		...tree.filter((p) => p.parent === page),
		...favorites.flatMap((id) => tree.filter((p) => p.id === id)),
		...tree.filter((p) => (p.parent ?? null) === null),
	]
	const seen = new Set<string>([page])
	return near
		.filter((p) => !p.id.startsWith("daily-") && !seen.has(p.id) && (seen.add(p.id), true))
		.slice(0, 12)
		.map((p) => ({ id: p.id, label: p.title || "Untitled", ...(p.icon === undefined ? {} : { icon: p.icon }) }))
}
