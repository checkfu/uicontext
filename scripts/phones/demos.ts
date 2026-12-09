import * as Native from "@effect/ui-native/Native"
import { Command, Component, UiSchema } from "effect/ui"
import { Locator, type Play } from "effect/ui/testing"
import { Cause, Effect, Layer, Redacted, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { CommandItem } from "../../src/CommandMenu.core.ts"
import type { GalleryProps } from "../../src/Gallery.core.ts"
import type { InboxProps } from "../../src/Inbox.core.ts"
import type { LightboxProps } from "../../src/Lightbox.core.ts"
import type { MenuEntry } from "../../src/Menu.core.ts"
import type { ComboboxOption } from "../../src/Picker.core.ts"
import type { SettingItem } from "../../src/SettingList.core.ts"
import { Route } from "effect/ui"
import type { ActivityItem } from "../../src/ActivityInbox.core.ts"
import type { BoardProps } from "../../src/Board.core.ts"
import type { CalendarProps } from "../../src/Calendar.core.ts"
import type { CommentsProps } from "../../src/Comments.core.ts"
import type { Actor } from "../../src/domain/Actor.ts"
import type { Team } from "../../src/domain/Team.ts"
import type { Item, Property, Value } from "../../src/domain/Record.ts"
import type { MembersProps } from "../../src/Members.core.ts"
import type { NavSection } from "../../src/Nav.core.ts"
import type { SwipeItem } from "../../src/SwipeList.core.ts"
import type { TreeNode } from "../../src/TreeView.core.ts"
import { ActivityInbox } from "../../src/native/ActivityInbox.ts"
import { Approval } from "../../src/native/Approval.ts"
import { Ask } from "../../src/native/Ask.ts"
import { Delegation } from "../../src/native/Delegation.ts"
import { RecordLinks } from "../../src/native/RecordLinks.ts"
import { InlineAi } from "../../src/native/InlineAi.ts"
import { SuggestedEdits } from "../../src/native/SuggestedEdits.ts"
import { Suggest } from "../../src/native/Suggest.ts"
import { Checkpoints } from "../../src/native/Checkpoints.ts"
import { BackgroundTasks } from "../../src/native/BackgroundTasks.ts"
import { PlanReview } from "../../src/native/PlanReview.ts"
import { MemoryViewer } from "../../src/native/Memory.ts"
import { SkillLibrary } from "../../src/native/Skills.ts"
import { AgentEditor } from "../../src/native/AgentEditor.ts"
import { AgentList, AgentRow } from "../../src/native/AgentList.ts"
import { ConversationList } from "../../src/native/ConversationList.ts"
import { RunHistory } from "../../src/native/RunHistory.ts"
import { ComputerView } from "../../src/native/Computer.ts"
import { screenImage } from "../../src/templates/bot-console/domain/screen.ts"
import { DiffReview } from "../../src/native/DiffReview.ts"
import { Checks } from "../../src/native/Checks.ts"
import { ToolCallGroup } from "../../src/native/ToolCallGroup.ts"
import { ChangeSummary } from "../../src/native/ChangeSummary.ts"
import { TurnFooter } from "../../src/native/TurnFooter.ts"
import { ConversationViewport } from "../../src/native/ConversationViewport.ts"
import { Terminal } from "../../src/native/Terminal.ts"
import { AppFrame } from "../../src/native/AppFrame.ts"
import { AppShell } from "../../src/native/AppShell.ts"
import { Board } from "../../src/native/Board.ts"
import { Calendar } from "../../src/native/Calendar.ts"
import { TimeGrid } from "../../src/native/TimeGrid.ts"
import { Comments } from "../../src/native/Comments.ts"
import { Channel } from "../../src/native/Channel.ts"
import { Composer } from "../../src/native/Composer.ts"
import { AvatarGroup } from "../../src/native/AvatarGroup.ts"
import { DateRangePicker } from "../../src/native/DateRangePicker.ts"
import { Activity } from "../../src/native/Activity.ts"
import { CitedText, SourceList } from "../../src/native/Cite.ts"
import { Stream } from "../../src/native/Stream.ts"
import { BarList } from "../../src/native/BarList.ts"
import { ColorDot } from "../../src/native/ColorDot.ts"
import { Stepper } from "../../src/native/Stepper.ts"
import { CopyButton } from "../../src/native/CopyButton.ts"
import { FactGrid } from "../../src/native/FactGrid.ts"
import { FieldValue } from "../../src/native/Fields.ts"
import { ChatScreen, ConversationView } from "../../src/native/Conversation.ts"
import { QueryView } from "../../src/native/QueryView.ts"
import { StatTile } from "../../src/native/StatTile.ts"
import { Prose } from "../../src/native/Prose.ts"
import { Detail } from "../../src/native/Detail.ts"
import { Teams } from "../../src/native/Teams.ts"
import { EmailSignIn, emailSignInLayer, sampleAuth } from "../../src/native/EmailSignIn.ts"
import { Members } from "../../src/native/Members.ts"
import { Appearance } from "../../src/native/Appearance.ts"
import { AccountMenu } from "../../src/native/AccountMenu.ts"
import { ViewingNow } from "../../src/native/ViewingNow.ts"
import { defaultPersonal, type WorkspaceAppearance } from "../../src/domain/Appearance.ts"
import { Bubble, BubbleGroup, ThreadEvent, TimeDivider } from "../../src/native/Messaging.ts"
import { Nav } from "../../src/native/Nav.ts"
import { PageHeader } from "../../src/native/PageHeader.ts"
import { Reactions } from "../../src/native/Reactions.ts"
import { Receipt, SeenBy } from "../../src/native/ReadReceipts.ts"
import { RecordList } from "../../src/native/RecordList.ts"
import { ScrollArea } from "../../src/native/ScrollArea.ts"
import { Search } from "../../src/native/Search.ts"
import { SearchList } from "../../src/native/SearchList.ts"
import { SwipeList } from "../../src/native/SwipeList.ts"
import { TabBar } from "../../src/native/TabBar.ts"
import { AuditLog } from "../../src/native/AuditLog.ts"
import { GroupedList, GroupedRow, GroupedSection } from "../../src/native/GroupedList.ts"
import { Tabs } from "../../src/native/Tabs.ts"
import { ViewToolbar } from "../../src/native/ViewToolbar.ts"
import { FieldEditor } from "../../src/native/FieldEditor.ts"
import { Timeline } from "../../src/native/Timeline.ts"
import { TreeView } from "../../src/native/TreeView.ts"
import { Avatar } from "../../src/native/Avatar.ts"
import { Badge } from "../../src/native/Badge.ts"
import { Button } from "../../src/native/Button.ts"
import { Callout } from "../../src/native/Callout.ts"
import { Chart } from "../../src/native/Chart.ts"
import { Checkbox } from "../../src/native/Checkbox.ts"
import { CheckboxGroup } from "../../src/native/CheckboxGroup.ts"
import { Chip, ChipList } from "../../src/native/Chip.ts"
import { Accordion, Disclosure } from "../../src/native/Accordion.ts"
import { ReviewSummary } from "../../src/native/ReviewSummary.ts"
import { PullToRefresh } from "../../src/native/PullToRefresh.ts"
import { type AppAccess, PermissionList, PermissionRequest } from "../../src/native/PermissionSheet.ts"
import { DeliverableCard, DeliverableViewer } from "../../src/native/Deliverable.ts"
import { CommandMenu } from "../../src/native/CommandMenu.ts"
import { ContextMenu } from "../../src/native/ContextMenu.ts"
import { CountBadge, CountOverlay } from "../../src/native/CountBadge.ts"
import { SlaBadge } from "../../src/native/SlaBadge.ts"
import { ChannelBrowser } from "../../src/native/ChannelBrowser.ts"
import { DatePicker } from "../../src/native/DatePicker.ts"
import { DescriptionList } from "../../src/native/DescriptionList.ts"
import { ConfirmDialog, Dialog } from "../../src/native/Dialog.ts"
import { EmptyState } from "../../src/native/EmptyState.ts"
import { Gallery } from "../../src/native/Gallery.ts"
import { InlineDatabase } from "../../src/native/InlineDatabase.ts"
import { RecordChart } from "../../src/native/RecordChart.ts"
import { RunPolicy } from "../../src/native/RunPolicy.ts"
import { ClientGrants } from "../../src/native/ClientGrants.ts"
import { ConnectorCatalog } from "../../src/native/Connect.ts"
import { StepPanel } from "../../src/native/StepPanel.ts"
import { HeldRuns } from "../../src/native/HeldRuns.ts"
import { WorkspaceMap } from "../../src/native/WorkspaceMap.ts"
import { ReplayInput } from "../../src/native/ReplayInput.ts"
import { SampleEmail } from "../../src/native/SampleEmail.ts"
import { TriggerAddress } from "../../src/native/TriggerAddress.ts"
import { GlyphView } from "../../src/native/Glyph.ts"
import { Icon } from "../../src/native/Icon.ts"
import { Inbox } from "../../src/native/Inbox.ts"
import { Lightbox } from "../../src/native/Lightbox.ts"
import { Menu } from "../../src/native/Menu.ts"
import { ModePicker } from "../../src/native/ModePicker.ts"
import { CommandCards, PluginMenu } from "../../src/native/PluginMenu.ts"
import { WorkRail, type WorkRailCard } from "../../src/native/WorkRail.ts"
import { Meter, MeterBreakdown } from "../../src/native/Meter.ts"
import { NumberInput } from "../../src/native/NumberInput.ts"
import { OneTimeCode } from "../../src/native/OneTimeCode.ts"
import { PieChart } from "../../src/native/PieChart.ts"
import { Combobox } from "../../src/native/Picker.ts"
import { Popover } from "../../src/native/Popover.ts"
import { Progress, ProgressCircle } from "../../src/native/Progress.ts"
import { RadioGroup } from "../../src/native/RadioGroup.ts"
import { SegmentedControl } from "../../src/native/SegmentedControl.ts"
import { Separator } from "../../src/native/Separator.ts"
import { SettingList } from "../../src/native/SettingList.ts"
import { SettingsBody, SettingsSaveBar, SettingsSection } from "../../src/native/Settings.ts"
import { Sheet } from "../../src/native/Sheet.ts"
import { Skeleton, SkeletonGroup, SkeletonList } from "../../src/native/Skeleton.ts"
import { Slider } from "../../src/native/Slider.ts"
import { Sparkline } from "../../src/native/Sparkline.ts"
import { StatusBadge } from "../../src/native/StatusBadge.ts"
import { Switch } from "../../src/native/Switch.ts"
import { TagInput } from "../../src/native/TagInput.ts"
import { TextField } from "../../src/native/TextField.ts"
import { type Theme, ThemeProvider, themed, themeOf, themeSource } from "../../src/native/Theme.ts"
import { TimePicker } from "../../src/native/TimePicker.ts"
import { Editor } from "../../src/native/Editor.ts"
import type { Block } from "../../src/Blocks.ts"
import { Toggle } from "../../src/native/Toggle.ts"
import { showToast, ToastProvider, Toaster } from "../../src/native/Toast.ts"
import { ToggleGroup } from "../../src/native/ToggleGroup.ts"
import { PersonaAvatar } from "../../src/native/Persona.ts"
import { CanvasViewport } from "../../src/native/canvas/Viewport.ts"
import { LayerTree } from "../../src/native/canvas/LayerTree.ts"
import { Properties } from "../../src/native/canvas/Properties.ts"
import { VersionHistory } from "../../src/native/canvas/VersionHistory.ts"
import { applyChanges } from "../../src/canvas/Scene.ts"
import { Toolbar as CanvasToolbar } from "../../src/native/canvas/Toolbar.ts"
import { designTools } from "../../src/canvas/tools.ts"
import type { Shape as CanvasShape } from "../../src/canvas/Scene.ts"
import { PublicLink } from "../../src/native/PublicLink.ts"
import { AccessRequest } from "../../src/native/AccessRequest.ts"
import { NotificationMatrix } from "../../src/native/NotificationMatrix.ts"
import { FormBuilder } from "../../src/native/FormBuilder.ts"
import { Share } from "../../src/native/Share.ts"
import { Call } from "../../src/native/Call.ts"
import { FormView } from "../../src/native/FormView.ts"
import { ScheduleForm } from "../../src/native/ScheduleForm.ts"
import { FilePicker, PickedFiles } from "../../src/native/FilePicker.ts"
import { type PickedFile, sampleFilePicker, sampleFiles } from "../../src/FilePicker.core.ts"

// What each piece's Phone preview shows: a small screen that draws it, as the browser's preview does.
// scripts/phones.ts draws it at build time on TestHost; the docs' Native tab runs it live
// (www/src/phone/live.ts). A screen keeps what the reader changes (`state`), so a switch switches.

export const Message = UiSchema.TaggedEnum({ Noop: {}, Set: { key: Schema.String, value: Schema.Unknown }, Put: { values: Schema.Record(Schema.String, Schema.Unknown) } })
export type Message = typeof Message.Type
const noop = Message.Noop()
const none = () => noop

// a kept value's type: "home" keeps any string, true any boolean
type Widen<A> = A extends string ? string : A extends number ? number : A extends boolean ? boolean : A

/** What a demo screen keeps: a value per key, `initial` until the reader changes it. */
export interface State {
	readonly get: <A>(key: string, initial: A) => Widen<A>
	/** the message that keeps `value` under `key` */
	readonly set: (key: string) => (value: unknown) => Message
	/** the message that keeps a fixed `value` under `key` */
	readonly to: (key: string, value: unknown) => Message
	/** the message that keeps several values at once */
	readonly put: (values: Readonly<Record<string, unknown>>) => Message
}

const stateOf = (values: Readonly<Record<string, unknown>>): State => ({
	get: <A,>(key: string, initial: A) => (key in values ? values[key] : initial) as Widen<A>,
	set: (key) => (value) => Message.Set({ key, value }),
	to: (key, value) => Message.Set({ key, value }),
	put: (values) => Message.Put({ values }),
})

// a demo may draw pieces that need what the app gives them (a router, the toast provider)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Draw = (h: Native.H<Message>, state: State) => Native.NoTextInput<Message, any>

export interface Demo {
	readonly view: Draw
	/** presses the screen into the state shown, such as a menu open */
	readonly act?: (play: Pick<Play.Play<unknown, Message, never, never>, "fire">) => Effect.Effect<void, unknown>
}

const styles = themed((t: Theme) => ({
	body: { gap: t.space.xl, padding: t.space.xl },
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.md },
	line: { ...t.type.body, color: t.color.fg, paddingVertical: t.space.md, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	status: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl, paddingVertical: t.space.xs },
} as const))

/** A screen of stacked rows, padded like an app's. */
const screen = (...rows: ReadonlyArray<Draw>): Demo => ({ view: (h, state) => h.view.style(styles(themeOf(h)).body).children(...rows.map((row) => row(h, state))) })

const row = (...items: ReadonlyArray<Draw>): Draw => (h, state) => h.view.style(styles(themeOf(h)).row).children(...items.map((item) => item(h, state)))

/** A stateful piece, optionally pressed into a state first. */
const scene = (view: Draw, act?: Demo["act"]): Demo => (act === undefined ? { view } : { view, act })

/** The same, padded like a screen's content. */
const padded = (view: Draw, act?: Demo["act"]): Demo => scene((h, state) => h.view.style(styles(themeOf(h)).body).children(view(h, state)), act)

const press = (name: string): Demo["act"] => (play) =>
	play.fire(Locator.make(name, (root) => Locator.elements(root).filter((n) => n.props?.["role"] === "button" && n.props?.["accessibilityLabel"] === name)), "press", { x: 0, y: 0 })

// a picker over the sample files, already holding a photo and a note
const PreviewFilePicker = FilePicker.pipe(Component.provide(sampleFilePicker()))
const PreviewSignIn = EmailSignIn.pipe(Component.provide(emailSignInLayer.pipe(Layer.provide(sampleAuth()))))
const pickedAlready: ReadonlyArray<PickedFile> = [sampleFiles[5]!, sampleFiles[0]!].map((file, i) => ({ id: `sample-${i}`, name: file.name, type: file.type, size: file.size, uri: file.uri }))
const PickDemo: Draw = (h, s) => {
	const files = s.get<ReadonlyArray<PickedFile>>("picked", pickedAlready)
	return h.view.style({ gap: 16 }).children(
		h.view.style(styles(themeOf(h)).row).children(
			PreviewFilePicker(h, { key: "photos", props: { label: "Add photos", from: "photos", multiple: true }, onEmit: { Picked: ({ files: added }) => s.to("picked", [...files, ...added]) } }),
			PreviewFilePicker(h, { key: "files", props: { label: "Import a file", accept: [".md", ".csv"], read: "text" }, onEmit: { Picked: ({ files: added }) => s.to("picked", [...files, ...added]) } }),
		),
		PickedFiles(h, { files, onRemove: (id) => s.to("picked", files.filter((file) => file.id !== id)) }),
	)
}

// ---- data ---------------------------------------------------------------------------------------

const maya = { kind: "person", id: "maya", label: "Maya Chen" }
const page: ReadonlyArray<Block> = [
	{ id: "h", type: "heading1", content: [{ text: "Launch plan" }] },
	{ id: "p", type: "paragraph", content: [{ text: "We ship the beta on " }, { text: "Thursday", marks: ["bold"] }, { text: ". " }, { text: "Maya Chen", mention: maya }, { text: " owns the checklist." }] },
	{ id: "t1", type: "todo", checked: true, content: [{ text: "Freeze the release branch" }] },
	{ id: "t2", type: "todo", content: [{ text: "Write the changelog" }] },
	{ id: "t3", type: "todo", content: [{ text: "Email the waitlist" }] },
	{ id: "h2", type: "heading2", content: [{ text: "Risks" }] },
	{ id: "b1", type: "bulleted", content: [{ text: "Sync can lag on " }, { text: "slow networks", marks: ["italic"] }] },
	{ id: "b2", type: "bulleted", content: [{ text: "Import misses nested pages" }] },
	{ id: "q", type: "quote", content: [{ text: "Ship small, ship often." }] },
]

const commands: ReadonlyArray<CommandItem> = [
	{ id: "new", label: "New issue", group: "Issue", shortcut: ["C"] },
	{ id: "status", label: "Change status…", group: "Issue" },
	{ id: "assign", label: "Assign to…", group: "Issue" },
	{ id: "archive", label: "Archive", group: "Issue", disabled: "Only admins" },
	{ id: "go-inbox", label: "Go to inbox", group: "Navigation" },
	{ id: "go-settings", label: "Go to settings", group: "Navigation" },
]

const inbox: InboxProps = {
	label: "Inbox",
	now: "2026-11-30T10:00:00Z",
	items: [
		{ id: "a", prefix: "ENG-41", title: "Export to CSV drops the last row", summary: "Scout needs a decision", at: "2026-11-30T09:40:00Z", read: false, needsYou: true, href: "/", actions: [{ id: "allow", label: "Allow", tone: "accent" }, { id: "deny", label: "Deny" }] },
		{ id: "b", prefix: "ENG-38", title: "Dark mode flickers on load", summary: "Ada mentioned you", at: "2026-11-30T08:10:00Z", read: false, href: "/" },
		{ id: "c", prefix: "DES-12", title: "New onboarding illustrations", summary: "Ben asked for review", at: "2026-11-29T16:00:00Z", read: true, href: "/" },
		{ id: "d", prefix: "ENG-30", title: "Flaky upload test", summary: "Completed since", closed: "Completed since", at: "2026-11-28T12:00:00Z", read: true, href: "/" },
	],
}

const entries: ReadonlyArray<MenuEntry> = [
	{ _tag: "Item", value: "rename", label: "Rename", description: "Give it a new name" },
	{ _tag: "Item", value: "duplicate", label: "Duplicate" },
	{ _tag: "Checkbox", value: "pinned", label: "Pinned", checked: true },
	{ _tag: "Separator" },
	{ _tag: "Submenu", value: "move", label: "Move to", entries: [{ _tag: "Item", value: "archive", label: "Archive" }] },
	{ _tag: "Item", value: "delete", label: "Delete", tone: "danger" },
]

const status = (value: string, label: string, progress: number): ComboboxOption => ({ value, label, glyph: { _tag: "Ring", color: "#5e6ad2", progress, label } })

const settings: ReadonlyArray<SettingItem> = [
	{ id: "digest", label: "Weekly digest", description: "A summary every Monday", on: true },
	{ id: "mentions", label: "Mentions", description: "When someone mentions you", on: false },
	{ id: "lang", label: "Language", options: [{ value: "en", label: "English" }, { value: "de", label: "German" }], value: "en" },
	{ id: "sso", label: "Single sign-on", on: true, readOnly: "Only the Owner can change this." },
]

const canvasShapes: ReadonlyArray<CanvasShape> = [
	{ id: "home", kind: "frame", name: "Home", parent: null, x: 0, y: 0, w: 342, h: 560, fills: [{ id: "f", color: "#FFFFFF" }], clip: true },
	{ id: "title", kind: "text", name: "Title", parent: "home", x: 24, y: 40, w: 294, h: 34, text: "Good morning", fills: [{ id: "t", color: "#18181B" }], font: { family: "Inter", size: 26, weight: 700, lineHeight: 1.3, letterSpacing: 0, align: "left" } },
	{ id: "card", kind: "rect", name: "Card", parent: "home", x: 24, y: 96, w: 294, h: 140, radius: 16, fills: [{ id: "c", color: "#5B5BD6" }] },
	{ id: "dot", kind: "ellipse", name: "Avatar", parent: "home", x: 24, y: 256, w: 56, h: 56, fills: [{ id: "d", color: "#F5A524" }] },
]

const photos: LightboxProps = {
	label: "Photos of the flat",
	items: ["Kitchen", "Hall", "Bedroom", "Balcony"].map((alt, i) => ({ id: `p${i}`, src: `/p${i}.jpg`, alt, width: 1200, height: 900 })),
}

const projects: GalleryProps = {
	label: "Projects",
	records: [
		{ id: "r1", title: "Atlas", prefix: "PRJ-1", values: { cover: "/atlas.jpg", status: "live", budget: 12000 } },
		{ id: "r2", title: "Beacon", prefix: "PRJ-2", values: { status: "draft", budget: 4800 } },
		{ id: "r3", title: "Comet", prefix: "PRJ-3", values: { cover: "/comet.jpg", status: "live", budget: 300 } },
		{ id: "r4", title: "Delta", prefix: "PRJ-4", values: { cover: "/delta.jpg", status: "draft", budget: 950 } },
	],
	fields: [
		{ key: "cover", label: "Cover", kind: "attachment" },
		{ key: "status", label: "Status", kind: "select", options: [{ value: "live", label: "Live" }, { value: "draft", label: "Draft" }] },
		{ key: "budget", label: "Budget", kind: "number" },
	],
	view: { cover: "cover" },
	create: "New project",
}


/** The routes links in the demos go to; scripts/phones.ts serves them, as an app's router would. */
export const PhoneRoute = Route.union({ Home: Route.make("/"), Issues: Route.make("/issues"), You: Route.make("/you"), Settings: Route.make("/settings") })

const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
const alan: Actor = { id: "alan", name: "Alan Turing", kind: "person" }
const scout: Actor = { id: "scout", name: "Scout", kind: "agent" }

const chat = [
	{ id: "c1", actor: ada, body: "Which invoices are still unpaid?", at: "2026-12-07T09:12:00Z" },
	{ id: "c2", actor: scout, body: "Three are past due:\n\n- **#1042** Northwind, $1,280, 12 days\n- **#1047** Bluefin, $640, 5 days\n- **#1051** Cedar & Pine, $2,150, 2 days\n\nWant me to send reminders?", at: "2026-12-07T09:12:20Z",
		reasoning: { seconds: 4 } },
	{ id: "c3", actor: ada, body: "Yes, but not to Cedar & Pine yet.", at: "2026-12-07T09:13:00Z" },
]

const channel = [
	{ id: "m1", actor: alan, body: "Deploy is green. Anyone seeing the login loop still?", at: "2026-12-07T08:40:00Z",
		reactions: [{ emoji: "👀", count: 2, mine: false, names: ["Ada", "Scout"] }] },
	{ id: "m2", actor: scout, body: "Checked 40 sessions since the deploy: none looped.", at: "2026-12-07T08:42:00Z",
		status: { status: "succeeded" as const, label: "Checked sessions", detail: "40 of 40" },
		replies: { count: 2, participants: [ada, alan], lastAt: "2026-12-07T08:51:00Z" } },
	{ id: "m3", actor: ada, body: "Closing ENG-41 then. Thanks @Scout.", at: "2026-12-07T08:55:00Z" },
]

const board: BoardProps = {
	label: "Tasks",
	fields: [
		{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "doing", label: "Doing" }, { value: "done", label: "Done" }] },
		{ key: "points", label: "Points", kind: "number" },
	],
	records: [
		{ id: "t1", title: "Write the brief", prefix: "T-1", values: { status: "todo", points: 3 } },
		{ id: "t2", title: "Draw the flows", prefix: "T-2", values: { status: "todo", points: 5 } },
		{ id: "t3", title: "Ship it", prefix: "T-3", values: { status: "doing", points: 8 } },
	],
	view: { groupBy: "status" },
	total: "points",
	create: "New task",
}

const calendar: CalendarProps = {
	label: "Tasks",
	month: "2026-12",
	today: "2026-12-03",
	locale: "en-US",
	create: "New task",
	fields: [{ key: "due", label: "Due", kind: "date" }],
	records: [
		{ id: "a", title: "Write the brief", values: { due: "2026-12-03T09:30" } },
		{ id: "b", title: "Review", values: { due: "2026-12-03" } },
		{ id: "c", title: "Ship it", values: { due: "2026-12-10" } },
	],
}

const lookSample: WorkspaceAppearance = { theme: "paper", scheme: "system", density: "comfortable" }

const teamPeople: ReadonlyArray<Actor> = [
	{ id: "u1", name: "Ana Lima", kind: "person" },
	{ id: "u2", name: "Bo Chen", kind: "person" },
	{ id: "u3", name: "Cy Park", kind: "person" },
	{ id: "u4", name: "Di Okafor", kind: "person" },
]
const teamsSample: ReadonlyArray<Team> = [
	{ id: "t1", name: "Web", key: "WEB", members: ["u1", "u2", "u3"] },
	{ id: "t2", name: "Mobile", key: "MOB", members: ["u4"] },
	{ id: "t3", name: "Growth", members: [], archived: true },
]

const members: MembersProps = {
	people: [
		{ id: "u1", name: "Ana Lima", kind: "person", email: "ana@example.com", role: "owner" },
		{ id: "u2", name: "Bo Chen", kind: "person", email: "bo@example.com", role: "member" },
		{ id: "u3", name: "Cy Park", kind: "person", email: "cy@example.com", role: "admin", suspended: true },
	],
	roles: [{ value: "owner", label: "Owner" }, { value: "admin", label: "Admin" }, { value: "member", label: "Member" }],
	me: "u1",
	editable: ["u2", "u3"],
	removable: ["u2", "u3"],
	suspendable: ["u2", "u3"],
	invitations: [{ id: "i1", email: "di@example.com", role: "member", sent: "Sent Nov 28" }],
	invite: { roles: ["member", "admin"] },
}

const comments: CommentsProps = {
	label: "Comments on ENG-12",
	me: ada,
	mentionables: [ada, alan, scout],
	now: "2026-12-04T10:00:00Z",
	locale: "en",
	timeZone: "UTC",
	threads: [
		{
			id: "th1",
			comments: [
				{ id: "c1", actor: alan, body: "Can @Scout check the export?", at: "2026-12-04T09:00:00Z", reactions: [{ emoji: "👍", count: 1, mine: false }] },
				{ id: "c2", actor: ada, body: "On it.", at: "2026-12-04T09:30:00Z", mine: true },
			],
		},
		{ id: "th2", resolved: true, comments: [{ id: "c3", actor: alan, body: "Fixed.", at: "2026-12-03T09:00:00Z" }] },
	],
}

const mail: ReadonlyArray<SwipeItem> = [
	{ id: "m1", title: "Invoice 1042", description: "Due Friday", meta: "9:41", unread: true },
	{ id: "m2", title: "Standup notes", description: "Three things for today", meta: "2d", glyph: { _tag: "Person", id: "ada", name: "Ada Lovelace", agent: false } },
	{ id: "m3", title: "Design review", description: "Moved to Thursday", meta: "3d" },
]

const activity: ReadonlyArray<ActivityItem> = [
	{ id: "a1", kind: "mention", actor: ada, context: "#design", snippet: "Can you check the spacing?", at: "2026-12-07T09:55:00Z", unread: true, href: "/" },
	{ id: "a2", kind: "reaction", actor: alan, context: "#design", snippet: "Shipped it", emoji: "🎉", others: 2, at: "2026-12-07T08:00:00Z", unread: false, href: "/" },
]

const tree: ReadonlyArray<TreeNode> = [
	{ id: "src", parent: null, label: "src" },
	{ id: "app", parent: "src", label: "App.ts", meta: "2 KB" },
	{ id: "routes", parent: "src", label: "routes.ts", meta: "1 KB" },
	{ id: "docs", parent: null, label: "docs", hasChildren: true },
	{ id: "readme", parent: null, label: "README.md" },
]

const tickets = [
	{ value: "1042", key: "#1042", label: "Refund not received", detail: "Open" },
	{ value: "1043", key: "#1043", label: "Login loop", detail: "Pending" },
	{ value: "1044", key: "#1044", label: "Card declined twice", detail: "Open" },
]

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "done", label: "Done" }] },
	{ key: "labels", label: "Labels", kind: "multiSelect", options: [{ value: "bug", label: "Bug" }, { value: "ui", label: "UI" }] },
	{ key: "points", label: "Points", kind: "number" },
	{ key: "urgent", label: "Urgent", kind: "checkbox" },
]
const issues: ReadonlyArray<Item> = [
	{ id: "i1", prefix: "ENG-1", title: "Crash on save", values: { status: "todo", labels: ["bug"], points: 3 } },
	{ id: "i2", prefix: "ENG-2", title: "Dark mode", values: { status: "done", labels: [], points: 1 } },
	{ id: "i3", prefix: "ENG-3", title: "Slow search", values: { status: "todo", labels: ["ui"], points: 5 } },
]

// one field of each kind a record screen draws, with a value
const kinds: ReadonlyArray<readonly [Property, Value | undefined]> = [
	[{ key: "status", label: "Status", kind: "select", options: [{ value: "doing", label: "In progress", tone: "blue" }] }, "doing"],
	[{ key: "priority", label: "Priority", kind: "select", options: [{ value: "high", label: "High", tone: "red" }] }, "high"],
	[{ key: "labels", label: "Labels", kind: "multiSelect", options: [{ value: "bug", label: "Bug", tone: "red" }, { value: "ios", label: "iOS" }, { value: "billing", label: "Billing", tone: "purple" }, { value: "v2", label: "v2" }] }, ["bug", "ios", "billing", "v2"]],
	[{ key: "score", label: "Score", kind: "rating" }, 4],
	[{ key: "due", label: "Due", kind: "date" }, "2026-03-14"],
	[{ key: "site", label: "Website", kind: "url" }, "https://acme.app/"],
	[{ key: "files", label: "Files", kind: "attachment" }, ["https://acme.app/files/contract.pdf", "https://acme.app/files/logo.png"]],
	[{ key: "owner", label: "Owner", kind: "person" }, undefined],
]

const sources = [
	{ id: "c1", label: "1", title: "Q3 forecast", source: "Drive", snippet: "Revenue: $4.1M, up 12% on Q2." },
	{ id: "c2", label: "2", title: "Annual plans launch", href: "https://acme.app/blog/annual", snippet: "Annual plans now make up a third of new revenue." },
]

const setup = [
	{ id: "account", title: "Create your account" },
	{ id: "import", title: "Import contacts", description: "3 rows have no email." },
	{ id: "invite", title: "Invite your team", optional: true },
	{ id: "done", title: "Start selling" },
]

const dated: ReadonlyArray<Property> = [{ key: "start", label: "Start", kind: "date" }, { key: "end", label: "End", kind: "date" }]
const plans: ReadonlyArray<Item> = [
	{ id: "p1", title: "Launch", values: { start: "2026-03-02", end: "2026-03-08" } },
	{ id: "p2", title: "Docs", values: { start: "2026-03-05", end: "2026-03-14" } },
	{ id: "p3", title: "Pricing", values: { start: "2026-03-12", end: "2026-03-20" } },
]

const navSections: ReadonlyArray<NavSection> = [
	{ id: "top", items: [{ id: "inbox", label: "Inbox", href: "/", count: 3, countLabel: "unread" }] },
	{ id: "teams", title: "Teams", add: "New team", items: [
		{ id: "eng", label: "Engineering", hasChildren: true },
		{ id: "web", label: "Web", parent: "eng", badge: "Guest" },
		{ id: "design", label: "Design" },
	] },
]

const frameCustomers = [
	{ id: "harbor", name: "Harbor Freight Lines", plan: "Enterprise", mrr: "$12,400/mo", seats: 180, owner: "Ada Okafor", renews: "Mar 1", risk: false },
	{ id: "lumen", name: "Lumen Health", plan: "Team", mrr: "$2,150/mo", seats: 42, owner: "Sam Rivera", renews: "Jan 14", risk: true },
	{ id: "fjord", name: "Fjord Studio", plan: "Team", mrr: "$890/mo", seats: 12, owner: "Ada Okafor", renews: "Feb 2", risk: false },
] as const

const tabItems = [
	{ id: "home", label: "Home", icon: "chat" },
	{ id: "activity", label: "Activity", icon: "bell", count: 3, noun: "mention" },
	{ id: "you", label: "You", icon: "person", dot: true },
] as const

const rows = (h: Native.H<Message>, ...titles: ReadonlyArray<string>) => titles.map((title) => h.text.style(styles(themeOf(h)).line).children(title))

// ---- stateful screens -----------------------------------------------------------------------------

const ToastMessage = UiSchema.TaggedEnum({ Archived: {} })
const Poster = Native.component({ name: "PhoneToastPoster", model: Schema.Struct({}), message: ToastMessage, reads: { theme: themeSource } }).make({
	init: () => ({}),
	update: { Archived: ($) => $.send(ToastProvider, showToast({ id: "archived", title: "Issue archived", description: "ENG-41 moved to the archive.", variant: "success", timeout: 0 })) },
	view: (h) => h.view.style(styles(themeOf(h)).body).children(Button(h, { label: "Archive", onPress: ToastMessage.Archived() })),
})

// ---- the demos ------------------------------------------------------------------------------------

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug"]
const revenue = [42, 46, 45, 51, 58, 61, 66, 72]
const costs = [30, 31, 35, 34, 36, 38, 37, 40]
const usd = { style: "currency", currency: "USD", digits: 0 } as const
const seriesOf = (id: string, label: string, values: ReadonlyArray<number>, extra: { readonly line?: "dashed"; readonly mark?: "line"; readonly axis?: "end" } = {}) => ({
	id, label, points: months.map((x, i) => ({ x, y: (values[i] ?? 0) * 1000 })), ...extra,
})
const customers = [
	{ id: "free", label: "Free", value: 1240 },
	{ id: "pro", label: "Pro", value: 620 },
	{ id: "team", label: "Team", value: 310 },
	{ id: "enterprise", label: "Enterprise", value: 74 },
]

// a list that reloads when pulled: the reload takes a moment, then a new row is on top
const PullMessage = UiSchema.TaggedEnum({ Pulled: {}, Reloaded: {} })
const Reload = Command.make("PullDemo.reload", { args: {} }, () => Effect.as(Effect.sleep("1200 millis"), PullMessage.Reloaded()))
const pulled = ["Invoice #1043 paid", "Maya replied to the brief", "Build 812 passed", "Q4 plan shared with you", "Ben left a comment", "Renewal call moved to 3 PM"]
const PullDemo = Native.component({
	name: "PullDemo",
	model: Schema.Struct({ refreshing: Schema.Boolean, rounds: Schema.Number }),
	message: PullMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ refreshing: false, rounds: 0 }),
	update: {
		Pulled: ($) => ($.model.refreshing ? $.model : $.evolve({ refreshing: true }).run(Reload.make({}))),
		Reloaded: ($) => $.evolve({ refreshing: false, rounds: (n) => n + 1 }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const rows = [...pulled.slice(0, model.rounds).reverse(), "Weekly digest sent", "Ada joined the workspace", "Invoice #1042 paid", "Design review moved to Thursday"].slice(0, 10)
		return h.scroll.style({ flex: 1 }).contentContainerStyle(s.body).children(
			PullToRefresh(h, { refreshing: model.refreshing, onRefresh: PullMessage.Pulled() }),
			...rows.map((text, i) => h.text.key(`${model.rounds}-${i}`).style(s.line).children(text)),
		)
	},
})

const deliverableDeck = {
	_tag: "Slides" as const,
	slides: [
		{ title: "Q4 plan", eyebrow: "Planning", subtitle: "Where we grow next quarter", cover: true },
		{ title: "Revenue by region", eyebrow: "Forecast", stats: [{ value: "$2.4M", label: "Current ARR" }, { value: "+18%", label: "Next quarter" }],
			chart: { label: "ARR by region", bars: [{ label: "NA", value: 1.2, display: "$1.2M", highlight: true }, { label: "EU", value: 0.8, display: "$0.8M" }, { label: "APAC", value: 0.4, display: "$0.4M" }] },
			source: "Billing, Nov 30" },
		{ title: "Next steps", bullets: ["Close the Halden pilot by Jan 15", "Hire two account managers", "Ship audit logs"] },
	],
}

export const demos: Readonly<Record<string, Demo>> = {
	"line-chart": screen((h) => Chart(h, { type: "line", label: "Revenue and costs", series: [seriesOf("revenue", "Revenue", revenue), seriesOf("costs", "Costs", costs, { line: "dashed" })], format: usd, width: 340, onSelect: none })),
	"area-chart": screen((h) => Chart(h, { type: "area", label: "Revenue by plan", stacked: "stacked", series: [seriesOf("pro", "Pro", costs), seriesOf("team", "Team", revenue.map((v) => v / 2))], format: usd, width: 340, curve: "smooth" })),
	"bar-chart": screen((h) => Chart(h, { type: "bar", label: "Signups by month", series: [seriesOf("signups", "Signups", revenue)], width: 340, active: "Jun", onSelect: none })),
	"combo-chart": screen((h) => Chart(h, { type: "combo", label: "Orders and conversion", series: [seriesOf("orders", "Orders", revenue), { ...seriesOf("rate", "Conversion", costs, { mark: "line", axis: "end" }), points: months.map((x, i) => ({ x, y: (costs[i] ?? 0) / 1000 })) }], endFormat: { style: "percent" }, width: 340 })),
	"donut-chart": screen((h) => PieChart(h, { label: "Customers by plan", data: customers, center: "customers", onSelect: none })),
	sparkline: screen(row(
		(h) => Sparkline(h, { label: "Signups, last 8 months", values: revenue, area: true }),
		(h) => Sparkline(h, { label: "Costs, last 8 months", values: costs, extremes: true, color: 2, width: 96 }),
	)),
	button: screen(
		row(
			(h) => Button(h, { label: "Save", tone: "accent", onPress: noop }),
			(h) => Button(h, { label: "Cancel", onPress: noop }),
			(h) => Button(h, { label: "Details", emphasis: "ghost", onPress: noop }),
		),
		row(
			(h) => Button(h, { label: "Approve", tone: "success", emphasis: "soft", onPress: noop }),
			(h) => Button(h, { label: "Learn more", tone: "info", emphasis: "outline", onPress: noop }),
			(h) => Button(h, { label: "Delete", tone: "danger", onPress: noop }),
		),
		row((h) => Button(h, { label: "Add", iconOnly: true, icon: Icon(h, "plus"), onPress: noop }), (h) => Button(h, { label: "Off", disabled: true, onPress: noop })),
	),
	input: screen(
		(h, s) => TextField(h, { label: "Name", value: s.get("name", ""), placeholder: "Ada Lovelace", onChange: s.set("name") }),
		(h, s) => {
			const email = s.get("email", "ada@")
			return TextField(h, { label: "Email", value: email, required: true, description: "For receipts.", ...(/^[^@\s]+@[^@\s]+\.[^@\s]+$/u.test(email) ? {} : { error: "Enter an email address." }), onChange: s.set("email") })
		},
	),
	switch: screen(
		(h, s) => Switch(h, { checked: s.get("digest", true), label: "Weekly digest", description: "A summary every Monday", onToggle: s.set("digest") }),
		(h, s) => Switch(h, { checked: s.get("mentions", false), label: "Mentions", onToggle: s.set("mentions") }),
	),
	sheet: screen(
		(h, s) => Button(h, { label: "Filters", onPress: s.to("open", true) }),
		(h, s) => Sheet(h, {
			open: s.get("open", true),
			title: "Filters",
			description: "Narrow the list to what matters now.",
			onOpenChange: s.set("open"),
			children: [TextField(h, { label: "Search", value: s.get("search", ""), placeholder: "Title or ID", onChange: s.set("search") }), Switch(h, { checked: s.get("mine", true), label: "Only mine", onToggle: s.set("mine") })],
			footer: [Button(h, { label: "Reset", onPress: s.to("mine", true) }), Button(h, { label: "Apply", tone: "accent", onPress: s.to("open", false) })],
		}),
	),
	badge: screen(row(
		(h) => Badge(h, { label: "Paid", tone: "success", dot: true }),
		(h) => Badge(h, { label: "Beta", emphasis: "solid" }),
		(h) => Badge(h, { label: "Overdue", tone: "danger" }),
		(h) => Badge(h, { label: "Draft" }),
	)),
	status: screen(row(
		(h) => StatusBadge(h, { label: "Running", tone: "success" }),
		(h) => StatusBadge(h, { label: "Queued", tone: "info" }),
		(h) => StatusBadge(h, { label: "Failed", tone: "danger" }),
	)),
	separator: screen(
		(h) => h.text.children("Above"),
		(h) => Separator(h),
		(h) => h.text.children("Below"),
		(h) => Separator(h, { label: "New", tone: "accent" }),
	),
	"count-badge": screen(row(
		(h) => CountBadge(h, { count: 3, noun: "message" }),
		(h) => CountBadge(h, { count: 120, noun: "notification" }),
		(h) => CountOverlay(h, { dot: true, label: "New activity" }, Icon(h, "bell", 22)),
	)),
	"sla-badge": screen(row(
		(h) => SlaBadge(h, { clock: { start: "2026-12-07T10:00:00.000Z", due: "2026-12-08T10:00:00.000Z" }, now: "2026-12-07T12:00:00.000Z" }),
		(h) => SlaBadge(h, { clock: { start: "2026-12-06T10:00:00.000Z", due: "2026-12-07T12:40:00.000Z" }, now: "2026-12-07T12:00:00.000Z" }),
		(h) => SlaBadge(h, { clock: { start: "2026-12-05T10:00:00.000Z", due: "2026-12-06T10:00:00.000Z" }, now: "2026-12-07T12:00:00.000Z" }),
	)),
	toggle: screen(row(
		(h, s) => Toggle(h, { label: "Pin", pressed: s.get("pin", true), onPress: s.to("pin", !s.get("pin", true)) }),
		(h, s) => Toggle(h, { label: "Mute", pressed: s.get("mute", false), onPress: s.to("mute", !s.get("mute", false)) }),
	)),
	"toggle-group": screen((h, s) => ToggleGroup(h, {
		label: "Text style",
		multiple: true,
		value: s.get("style", ["bold"]),
		items: [{ value: "bold", label: "Bold" }, { value: "italic", label: "Italic" }, { value: "strike", label: "Strike", disabled: true }],
		onChange: s.set("style"),
	})),
	"segmented-control": screen((h, s) => SegmentedControl(h, {
		label: "View",
		value: s.get("view", "list"),
		options: [{ value: "list", label: "List" }, { value: "board", label: "Board", count: 3 }, { value: "chart", label: "Chart" }],
		onChange: s.set("view"),
	})),
	"radio-group": screen((h, s) => RadioGroup(h, {
		label: "Plan",
		value: s.get("plan", "pro"),
		options: [{ value: "free", label: "Free" }, { value: "pro", label: "Pro", description: "$8 a month" }, { value: "team", label: "Team", description: "$20 a seat" }],
		onChange: s.set("plan"),
	})),
	checkbox: screen(
		(h, s) => Checkbox(h, { label: "Remember me", checked: s.get("remember", true), onToggle: s.set("remember") }),
		(h, s) => Checkbox(h, { label: "Send a copy to my email", checked: s.get("copy", false), onToggle: s.set("copy") }),
	),
	"checkbox-group": screen((h, s) => CheckboxGroup(h, {
		legend: "Email me about",
		all: "Everything",
		value: s.get("topics", ["news"]),
		options: [{ value: "news", label: "News" }, { value: "tips", label: "Tips", description: "Once a week" }, { value: "sales", label: "Sales" }],
		onChange: s.set("topics"),
	})),
	"number-input": screen((h, s) => NumberInput(h, { label: "Seats", value: s.get<number | null>("seats", 2), min: 1, max: 10, onChange: s.set("seats") })),
	"one-time-code": screen((h, s) => OneTimeCode(h, { label: "Verification code", value: s.get("code", Redacted.make("4821")), hint: "We sent it to your phone", onChange: s.set("code") })),
	slider: screen(
		(h, s) => Slider(h, { key: "volume", label: "Volume", value: s.get("volume", 40), step: 10, format: (n) => `${n}%`, onMove: s.set("volume") }),
		(h, s) => Slider(h, { key: "price", label: "Price", value: s.get<readonly [number, number]>("price", [20, 60]), marks: [{ value: 0, label: "$0" }, { value: 100, label: "$100" }], onMove: s.set("price") }),
	),
	"tag-input": screen((h) => TagInput(h, { props: { label: "Labels", tags: ["design", "docs"], suggestions: ["design", "docs", "api"], max: 5 } })),
	avatar: screen(row(
		(h) => Avatar(h, { id: "ada", name: "Ada Lovelace", presence: "active", size: "lg" }),
		(h) => Avatar(h, { id: "ben", name: "Ben Ito", presence: "away", size: "lg" }),
		(h) => Avatar(h, { id: "bot", name: "Triage agent", agent: true, size: "lg" }),
		(h) => Avatar(h, { id: "cy", name: "Cy Park" }),
	)),
	// a chip that links needs the app's router; these only press
	chip: screen((h, s) => ChipList(h, { label: "Filters" }, [
		s.get("status", true) ? Chip(h, { label: "Status: Open", onRemove: s.to("status", false) }) : null,
		Chip(h, { label: "Remote", selected: s.get("remote", true), onPress: s.to("remote", !s.get("remote", true)) }),
		Chip(h, { label: "Full time", selected: s.get("full", false), onPress: s.to("full", !s.get("full", false)) }),
	] as never)),
	accordion: screen(
		(h, s) => Accordion(h, {
			boxed: true,
			items: [{ value: "refunds", title: "How do refunds work?" }, { value: "seats", title: "Can I add seats mid-month?", meta: "Billing" }, { value: "export", title: "How do I export my data?" }],
			open: s.get<ReadonlyArray<string>>("faq", ["refunds"]),
			onOpenChange: s.set("faq"),
			panel: (item) => h.text.children(item.value === "refunds" ? "Refunds go back to the card within 5 to 10 days." : item.value === "seats" ? "Yes. You pay for the days left in the month." : "Settings, then Export, sends a file by email."),
		}),
		(h, s) => Disclosure(h, { title: "Advanced options", open: s.get("advanced", false), onOpenChange: s.set("advanced"), children: h.text.children("Retry failed charges after 3 days.") }),
	),
	"review-summary": screen(
		(h, s) => ReviewSummary(h, {
			reviews: [
				{ id: "r1", author: "Maya R.", rating: 5, title: "Warm and light", body: "Wore it all week on the trail. Packs small.", date: "2026-11-30", verified: true, notes: ["Bought M"] },
				{ id: "r2", author: "Tom K.", rating: 4, title: "Runs a little large", body: "Great coat. Size down if you're between sizes.", date: "2026-11-22", verified: true },
				{ id: "r3", author: "Ines", rating: 5, body: "Second one I've bought.", date: "2026-11-12" },
				{ id: "r4", author: "Dev P.", rating: 2, title: "Zip stuck", body: "The zip caught twice in the first week.", date: "2026-10-28" },
			],
			counts: [1, 2, 4, 12, 31],
			stars: s.get<number | null>("stars", null),
			onStarsChange: s.set("stars"),
			shown: s.get("shown", 2),
			onMore: s.to("shown", s.get("shown", 2) + 2),
		}),
	),
	"pull-to-refresh": scene((h) => PullDemo(h, {})),
	"file-picker": padded(PickDemo),
	// a tap shows a version; the run of autosaves between named ones opens on a tap
	"version-history": padded((h, s) => VersionHistory(h, {
		now: "2026-12-08T16:00:00Z",
		timeZone: "UTC",
		current: s.get<string | null>("version", null),
		open: s.get<ReadonlyArray<string>>("open", []),
		onCurrentChange: s.set("version"),
		onToggleRun: (first) => {
			const open = s.get<ReadonlyArray<string>>("open", [])
			return s.to("open", open.includes(first) ? open.filter((id) => id !== first) : [...open, first])
		},
		onRestore: () => noop,
		versions: [
			{ id: "v6", name: null, author: "Ana Lima", at: "2026-12-08T15:52:00Z" },
			{ id: "v5", name: "Checkout, final", note: "Card form and the success screen", author: "Ana Lima", at: "2026-12-08T14:10:00Z" },
			{ id: "v4", name: null, author: "Bo Chen", at: "2026-12-08T11:30:00Z" },
			{ id: "v3", name: null, author: "Ana Lima", at: "2026-12-08T10:05:00Z" },
			{ id: "v2", name: "Review with Bo", author: "Ana Lima", at: "2026-12-07T17:40:00Z" },
			{ id: "v1", name: "First draft", author: "Ana Lima", at: "2026-12-05T09:00:00Z" },
		],
	})),
	// the card picked on the canvas: each edit applies to the scene the screen keeps
	properties: padded((h, s) => {
		const shapes = s.get<ReadonlyArray<CanvasShape>>("shapes", canvasShapes)
		return Properties(h, { shapes, selection: ["card"], palette: ["#5B5BD6", "#E5484D", "#30A46C", "#F5D90A", "#18181B"], onChange: (changes) => s.to("shapes", applyChanges(shapes, changes)) })
	}),
	"audit-log": scene((h) => h.scroll.children(h.view.style({ paddingVertical: 12 }).children(AuditLog(h, {
		label: "Audit log",
		timeZone: "UTC",
		hasMore: true,
		onMore: noop,
		onRowAction: () => noop,
		entries: [
			{ id: "a1", at: "2026-12-08T15:02:00Z", actor: { kind: "agent", id: "scout", name: "Scout" }, onBehalfOf: { kind: "person", id: "ada", name: "Ada Park" }, via: "MCP", action: "Sent", target: { label: "the weekly report" }, place: "#finance", result: { status: "succeeded" } },
			{ id: "a2", at: "2026-12-08T11:40:00Z", actor: { kind: "agent", id: "scout", name: "Scout" }, action: "Called", target: { label: "api.example.com" }, result: { status: "refused", reason: "Outside the allowed hosts" } },
			{ id: "a3", at: "2026-12-08T09:30:00Z", actor: { kind: "person", id: "ada", name: "Ada Park" }, action: "Signed in", place: "Lisbon", result: { status: "info" }, rowAction: "End session" },
			{ id: "a4", at: "2026-12-07T18:00:00Z", actor: { kind: "person", id: "ben", name: "Ben Ito" }, action: "Changed", target: { label: "the spend limit" }, detail: "$500 → $2,000", result: { status: "waiting", label: "Held for approval" } },
		],
	})))),
	"grouped-list": scene((h, s) => GroupedList(h, {
		page: { title: "Settings", scroll: "demo:grouped-list", ground: "grouped" },
		children: [
			GroupedSection(h, { key: "account", title: "Account", icons: true, rows: [
				GroupedRow(h, { key: "name", icon: "person", label: "Name", value: "Ada Park" }),
				GroupedRow(h, { key: "email", icon: "mail", label: "Email", value: "ada@northstar.dev" }),
				GroupedRow(h, { key: "alerts", icon: "bell", label: "Notifications", value: "Mentions", onPress: noop }),
			] }),
			GroupedSection(h, { key: "digest", title: "Email", note: "Sent every Monday at 9am.", rows: [
				GroupedRow(h, { key: "digest", label: "Weekly digest", end: Switch(h, { checked: s.get("digest", true), ariaLabel: "Weekly digest", onToggle: s.set("digest") }) }),
			] }),
			GroupedSection(h, { key: "out", rows: [GroupedRow(h, { key: "out", label: "Sign out", tone: "danger", role: "button", onPress: noop })] }),
		],
	})),
	// in an AppShell, which keeps the bar clear of the home indicator
	"tab-bar": scene((h, s) => {
		const current = s.get("tab", "activity")
		const title = tabItems.find((item) => item.id === current)?.label ?? "Home"
		return AppShell(h, {
			mainLabel: title,
			header: PageHeader(h, { title, density: "compact" }),
			main: h.view.style(styles(themeOf(h)).body).children(...rows(h, ...(current === "home" ? ["Design review", "Launch plan", "Standup"] : current === "activity" ? ["Ada mentioned you", "Ben replied", "Cy mentioned you"] : ["Profile", "Settings"]))),
			tabs: TabBar(h, { current, items: tabItems, onPress: s.set("tab") }),
		})
	}),
	"permission-sheet": screen(
		(h) => PermissionRequest(h, {
			agent: "Work", state: "pending", onAllow: noop, onDeny: noop, note: "You'll be asked again next task.",
			apps: [{ id: "mail", name: "Mail", mark: { letter: "M", tone: "red" }, scope: "full", warning: "Can send email as you" }, { id: "ledger", name: "Accounting", mark: { letter: "A", tone: "orange" }, scope: "view" }],
		}),
		(h, s) => PermissionList(h, {
			apps: [
				{ id: "files", name: "Files", mark: { letter: "F", tone: "blue" }, description: "Read and edit files in your drive", access: s.get("files", "always") as AppAccess },
				{ id: "chat", name: "Team chat", mark: { letter: "T", tone: "purple" }, description: "Read channels and post messages", access: s.get("chat", "ask") as AppAccess },
				{ id: "crm", name: "CRM", mark: { letter: "R", tone: "yellow" }, description: "Read accounts and deals", access: "ask", disconnected: true },
			],
			onChange: (app, access) => s.to(app, access),
		}),
	),
	"work-rail": screen((h, s) => WorkRail(h, {
		progress: [
			{ id: "p1", label: "Read the data room", status: "done" },
			{ id: "p2", label: "Pull Q4 usage from the sheet", status: "done" },
			{ id: "p3", label: "Add the forecast slide", status: "in-progress" },
			{ id: "p4", label: "Check it against the deck's style", status: "not-started" },
		],
		outputs: [{ id: "deck", name: "Halden-Account-Plan.pptx", detail: "Slides · 9 slides", onOpen: noop }, { id: "sheet", name: "Forecast.xlsx", generating: true, onOpen: noop }],
		context: {
			connectors: [{ id: "files", name: "Files", mark: { letter: "F", tone: "blue" }, access: "Allowed" }, { id: "chat", name: "Team chat", mark: { letter: "T", tone: "purple" }, access: "Asks first" }],
			folder: "Halden / Data room",
			files: [{ id: "f1", name: "Halden-usage-Q4.xlsx" }],
		},
		open: s.get<ReadonlyArray<WorkRailCard>>("rail", ["progress", "outputs"]),
		onToggle: (card, open) => s.to("rail", open ? [...s.get<ReadonlyArray<WorkRailCard>>("rail", ["progress", "outputs"]), card] : s.get<ReadonlyArray<WorkRailCard>>("rail", ["progress", "outputs"]).filter((c) => c !== card)),
	})),
	"plugin-menu": screen(
		(h, s) => PluginMenu(h, {
			plugins: [{ id: "sales", name: "Sales", commands: [{ name: "account-plan", description: "Update an account deck from the data room" }, { name: "call-prep", description: "Talking points and risks for a customer meeting" }] }],
			connectors: [
				{ id: "files", name: "Files", included: s.get("files", true) },
				{ id: "mail", name: "Mail", included: s.get("mail", false) },
				{ id: "crm", name: "CRM", included: false, disconnected: true },
			],
			onCommand: () => noop,
			onConnector: (id, included) => s.to(id, included),
		}),
		(h) => CommandCards(h, {
			commands: [
				{ plugin: "sales", pluginName: "Sales", name: "account-plan", description: "Update an account deck from the data room" },
				{ plugin: "finance", pluginName: "Finance", name: "reconcile", description: "Match last month's invoices to payments" },
			],
			onSelect: () => noop,
		}),
	),
	"mode-picker": padded((h, s) => ModePicker(h, {
		modes: [{ id: "work", label: "Work", description: "Does the task in your apps and hands back a file" }, { id: "ask", label: "Ask", description: "Answers from what it can read; changes nothing" }],
		value: s.get("mode", "work"),
		onChange: s.set("mode"),
	}), press("Work")),
	"deliverable-viewer": scene((h, s) => s.get("open", false)
		? DeliverableViewer(h, { key: "deck", props: { id: "deck", name: "Q4-Plan.pptx", content: deliverableDeck }, onEmit: { RequestedClose: () => s.to("open", false) } })
		: h.view.style(styles(themeOf(h)).body).children(DeliverableCard(h, { name: "Q4-Plan.pptx", content: deliverableDeck, onOpen: s.to("open", true) }))),
	skeleton: screen(
		(h) => SkeletonGroup(h, { label: "Loading issues" }).children(Skeleton(h, { shape: "circle" }), Skeleton(h, { text: "base", lines: 3 })),
		(h) => SkeletonList(h, { label: "Loading members", shape: "rows", count: 3 }),
	),
	progress: screen(
		(h) => Progress(h, { label: "Uploading", value: 62, tone: "success" }),
		(h) => Progress(h, { label: "Preparing", value: null }),
		(h) => ProgressCircle(h, { label: "Storage", value: 0.8, max: 1 }),
	),
	meter: screen(
		(h) => Meter(h, { label: "Disk", value: 480, max: 500, valueText: "480 of 500 GB", advice: "Delete old recordings." }),
		(h) => MeterBreakdown(h, { label: "Storage", max: 50, unit: "GB", parts: [{ label: "Videos", value: 22 }, { label: "Photos", value: 8.5 }] }),
	),
	alert: screen(
		(h) => Callout(h, { tone: "danger", title: "Payment failed", href: "/billing", linkLabel: "Update payment" }, "The card was declined."),
		(h) => Callout(h, {}, "Only admins can change this."),
	),
	// the failure a list shows in place of its rows, with a way to try again
	"query-view": screen((h) =>
		h.view.style({ height: 360 }).children(QueryView(h, AsyncResult.failure(Cause.fail({ _tag: "Offline" })), { label: "Loading deals", fill: true, retry: noop, copy: { Offline: { sentence: "You're offline.", nextStep: "Deals load when you're back online.", action: "Try again" } }, ready: () => null })),
	),
	"avatar-group": screen((h) =>
		AvatarGroup(h, {
			props: {
				label: "In this doc",
				people: [
					{ id: "ada", name: "Ada Lovelace", presence: "active" },
					{ id: "grace", name: "Grace Hopper" },
					{ id: "alan", name: "Alan Turing", presence: "away" },
					{ id: "katherine", name: "Katherine Johnson" },
					{ id: "edsger", name: "Edsger Dijkstra" },
					{ id: "barbara", name: "Barbara Liskov" },
				],
				size: "md",
			},
		}),
	),
	// pressed, so it shows the moment after a copy
	"copy-button": padded(
		(h) =>
			h.view.style({ flexDirection: "row", alignItems: "center", gap: 12 }).children(
				h.text.style({ flex: 1, color: themeOf(h).color.muted }).prop("numberOfLines", 1).prop("selectable", true).children("acme.app/invite/7Fq2"),
				CopyButton(h, { props: { value: "https://acme.app/invite/7Fq2", label: "Copy", accessibleName: "Copy invite link" } }),
			),
		press("Copy invite link"),
	),
	"fact-grid": screen((h) =>
		FactGrid(h, {
			label: "Account",
			facts: [
				{ label: "Plan", value: "Business", hint: "Renews 1 March" },
				{ label: "Seats", value: "48 of 50", tone: "warning" },
				{ label: "Lifetime value", value: "$48,200", hint: "+12% this year" },
				{ label: "Open tickets", value: "0", tone: "success" },
			],
		})),
	fields: screen((h) =>
		h.view.style({ gap: 14 }).children(
			...kinds.map(([property, value]) =>
				h.view.key(property.key).style({ flexDirection: "row", alignItems: "center", gap: 12 }).children(
					h.text.style({ width: 96, color: themeOf(h).color.muted }).children(property.label),
					h.view.style({ flex: 1, minWidth: 0, alignItems: "flex-start" }).children(FieldValue(h, { property, value, locale: "en-US", labelEmpty: true })),
				)),
		)),
	// open, with the period's last day picked and the comparison on
	"date-range-picker": padded(
		(h) => DateRangePicker(h, { props: { label: "Period", value: { start: "2026-03-01", end: "2026-03-14" }, today: "2026-03-14", locale: "en-US", offerCompare: true, compare: true } }),
		(play) => play.fire(Locator.make("Period", (root) => Locator.elements(root).filter((n) => n.props?.["role"] === "button" && String(n.props?.["accessibilityLabel"]).startsWith("Period,"))), "press", { x: 0, y: 0 }),
	),
	"activity-feed": screen((h) =>
		Activity(h, {
			props: {
				label: "Activity",
				now: "2026-03-14T16:00:00Z",
				timeZone: "UTC",
				locale: "en-US",
				entries: [
					{ id: "a1", actor: { id: "ada", name: "Ada Lovelace", kind: "person" }, action: "created this deal", at: "2026-03-13T09:12:00Z" },
					{ id: "a2", actor: { id: "scout", name: "Scout", kind: "agent" }, onBehalfOf: { id: "ada", name: "Ada", kind: "person" }, action: "changed the stage", from: { label: "Qualified" }, to: { label: "Proposal" }, at: "2026-03-14T10:02:00Z" },
					{ id: "a3", actor: { id: "scout", name: "Scout", kind: "agent" }, action: "set the amount", to: { label: "$48,200" }, at: "2026-03-14T10:03:00Z" },
					{ id: "a4", actor: { id: "grace", name: "Grace Hopper", kind: "person" }, action: "edited the summary", at: "2026-03-14T14:40:00Z", detail: "Added the renewal terms.", restore: "Restore" },
				],
			},
		})),
	citations: screen(
		(h) => CitedText(h, { text: "Revenue grew 12% in Q3 [1], mostly from the new annual plans [2].", citations: sources, onOpen: () => noop }),
		(h) => SourceList(h, { citations: sources, onOpen: () => noop }),
	),
	"streaming-text": screen(
		(h) => Stream(h, { key: "a", status: "streaming", text: "The login loop comes from the session cookie: it's set for **app.acme.dev** but the sign-in page", reasoning: { seconds: 12 }, onStop: noop }),
		(h) => Stream(h, { key: "b", status: "failed", text: "Checking the deploy logs", failure: "the logs service timed out", onRetry: noop }),
	),
	"bar-list": screen((h) =>
		BarList(h, {
			label: "Top pages",
			headings: ["Page", "Views"],
			share: true,
			items: [
				{ id: "home", label: "/", value: 18240 },
				{ id: "pricing", label: "/pricing", value: 9120 },
				{ id: "docs", label: "/docs/getting-started", value: 6410 },
				{ id: "blog", label: "/blog/annual-plans", value: 2380 },
				{ id: "changelog", label: "/changelog", value: 940 },
			],
			locale: "en-US",
			onSelect: () => noop,
		})),
	stepper: screen(
		(h, s) => Stepper(h, { steps: setup, current: s.get("step", "invite"), onCurrentChange: s.set("step") }),
		(h, s) => Stepper(h, { steps: setup, current: s.get("step", "invite"), errors: ["import"], orientation: "vertical", onCurrentChange: s.set("step") }),
	),
	"color-dot": screen((h) =>
		h.view.style({ gap: 12 }).children(
			...[["Work", "#2563eb", "dot"], ["Personal", "#16a34a", "dot"], ["Launch", "#7c3aed", "square"], ["Holidays (hidden)", "#ea580c", "ring"], ["Paper", "#f5f5f4", "dot"]].map(([name, color, shape]) =>
				h.view.key(name!).style({ flexDirection: "row", alignItems: "center", gap: 10 }).children(
					ColorDot(h, { color: color!, shape: shape as "dot" | "square" | "ring", size: "md" }),
					h.text.style({ color: themeOf(h).color.fg }).children(name!),
				)),
		)),
	stat: screen((h) =>
		h.view.style({ flexDirection: "row", gap: 12 }).children(
			h.view.style({ flex: 1 }).children(StatTile(h, { label: "Revenue", value: 48210, format: { style: "currency", currency: "USD" }, change: { value: 0.124, period: "vs Oct" }, trend: [31, 34, 33, 38, 41, 40, 45, 48], locale: "en-US" })),
			h.view.style({ flex: 1 }).children(StatTile(h, { label: "Churn", value: 0.021, format: { style: "percent" }, change: 0.004, changeFormat: { style: "percent" }, good: "down", trend: [1.6, 1.8, 1.7, 2, 2.1, 2.1], locale: "en-US" })),
		),
	),
	"empty-state": screen((h) => EmptyState(h, { title: "No connectors yet", hint: "Connected apps show here.", icon: "∅", actions: Button(h, { label: "Connect an app", onPress: noop }) })),
	dialog: screen(
		(h, s) => h.text.children(s.get("name", "Website")),
		(h, s) => Button(h, { label: "Rename", onPress: s.to("open", true) }),
		(h, s) => Dialog(h, {
			open: s.get("open", true),
			title: "Rename project",
			description: "Everyone sees the new name.",
			onOpenChange: s.set("open"),
			children: [TextField(h, { label: "Name", value: s.get("draft", "Website"), onChange: s.set("draft") })],
			footer: [Button(h, { label: "Cancel", onPress: s.to("open", false) }), Button(h, { label: "Save", tone: "accent", onPress: s.put({ name: s.get("draft", "Website"), open: false }) })],
		}),
	),
	"confirm-dialog": screen(
		(h, s) => Button(h, { label: "Delete project", tone: "danger", onPress: s.to("open", true) }),
		(h, s) => ConfirmDialog(h, { open: s.get("open", true), title: "Delete Website?", description: "This can't be undone.", confirmLabel: "Delete project", onCancel: s.to("open", false), onConfirm: s.to("open", false) }),
	),
	menu: padded((h) => Menu(h, { props: { label: "Options", entries } }), press("Options")),
	"context-menu": padded((h, s) =>
		ContextMenu(h, {
			state: s.get("menu", { open: true, target: "website", submenu: null }),
			title: "Website",
			entries,
			onStateChange: s.set("menu"),
			onSelect: none,
			view: (area) => [area(h.view.style({ padding: 12 }).children(h.text.children("Website")), "website")],
		})),
	popover: screen(
		(h, s) => Button(h, { label: "Share", onPress: s.to("open", true) }),
		(h, s) => Popover(h, { id: "share", open: s.get("open", true), label: "Share", onOpenChange: s.set("open"), children: [h.text.children("Anyone with the link can view.")] }),
	),
	// each with what it stands for, as a row in a list shows it
	glyphs: screen(
		row((h) => GlyphView(h, { _tag: "Ring", color: "#5e6ad2", progress: 0.5, label: "In progress" }, 20), (h) => h.text.children("In progress")),
		row((h) => GlyphView(h, { _tag: "Bars", level: 2, label: "High" }, 20), (h) => h.text.children("High priority")),
		row((h) => GlyphView(h, { _tag: "Person", id: "ada", name: "Ada Lovelace", agent: false, presence: "away" }, 20), (h) => h.text.children("Ada Lovelace, away")),
		row((h) => GlyphView(h, { _tag: "Swatch", color: "#e5484d" }, 20), (h) => h.text.children("Bug")),
	),
	combobox: padded((h) => Combobox(h, { props: { name: "Status", options: [status("todo", "Todo", 0), status("doing", "In progress", 0.5), status("done", "Done", 1)], selected: "todo", empty: status("none", "No status", 0) } }), press("Status: Todo")),
	gallery: scene((h) => Gallery(h, { props: projects })),
	// a database in a page: its views as tabs, a few records, Open for the rest
	"inline-database": padded((h) => InlineDatabase(h, {
		props: {
			block: "tasks",
			title: "Launch tasks",
			views: [{ id: "all", label: "All tasks", layout: "table" }, { id: "mine", label: "My tasks", layout: "list" }, { id: "board", label: "Board", layout: "board" }],
			view: "all",
			count: 3,
			create: "New task",
		},
		slots: {
			view: h.view.style({ gap: themeOf(h).space.md }).children(
				...[["Room and clinician views", "Done · Theo"], ["Conflict detection on drag", "In progress · Kofi"], ["Pilot with two clinics", "Not started · Freya"]].map(([title, meta]) =>
					h.view.key(title!).children(
						h.text.style({ ...themeOf(h).type.body, color: themeOf(h).color.fg }).children(title!),
						h.text.style({ ...themeOf(h).type.body, fontSize: themeOf(h).font.sm, color: themeOf(h).color.muted }).children(meta!),
					)),
			),
		},
	})),
	"client-grants": padded((h) => ClientGrants(h, {
		props: {
			now: "2026-11-30T13:45:00.000Z", appName: "Relay", url: "https://relay.example/mcp",
			grants: [
				{ id: "g2", client: "Editor on my laptop", level: 2, reach: [], issuedAt: "2026-11-24T16:30:00Z", expiresAt: "2026-12-24T16:30:00Z", lastUsedAt: "2026-11-30T11:02:00Z" },
				{ id: "g1", client: "Quarter-end script", level: 1, reach: ["Invoice won deals"], issuedAt: "2026-09-30T08:00:00Z", expiresAt: "2026-10-31T08:00:00Z" },
			],
		},
	})),
	"run-policy": padded((h) => RunPolicy(h, {
		props: { label: "Lead intake's runs", policy: { retries: 2, pauseAfter: 5, budget: 200, unit: "tasks" }, paused: "Turned off after 5 failed runs in a row. Fix the step, then turn it on." },
	})),
	"replay-input": padded((h) => ReplayInput(h, {
		props: { label: "Replay Invoice won deals with changes", fields: [{ path: "deal", label: "Deal", value: "Harbor Co renewal" }, { path: "email", label: "Billing email", value: "", type: "email" }] },
	})),
	"sample-email": padded((h) => SampleEmail(h, {
		props: {
			from: "billing@harbor.example", subject: "Invoice NW-4471 overdue",
			body: "Hi,\n\nThe invoice below is 14 days overdue.\n\nInvoice number: NW-4471\nAmount due: $1,290.00\nDue date: Nov 18, 2026\n\nThanks,\nHarbor billing",
			marked: [{ label: "Invoice number", value: "NW-4471" }],
		},
	})),
	call: padded((h) => Call(h, {
		props: {
			layout: "stage", title: "#design-crit", noun: "huddle",
			participants: [
				{ id: "mira", name: "Mira Patel", speaking: true },
				{ id: "dana", name: "Dana Ruiz", muted: true },
				{ id: "ben", name: "Ben Okafor" },
				{ id: "maya", name: "Maya Chen" },
			],
			muted: false, video: false, sharing: false, startedAt: "2026-12-07T09:00:00Z", now: "2026-12-07T09:12:30Z", chat: 3,
		},
	})),
	"form-view": padded((h) => FormView(h, {
		props: {
			label: "Report a bug", records: issues, fields,
			view: { layout: "form", form: { title: "Report a bug", description: "Tell us what broke.", fields: [{ key: "title", label: "What went wrong?", required: true }, { key: "status", hidden: true }, { key: "labels", label: "Labels" }, { key: "points", label: "How big is it?" }], submitLabel: "Send report" } },
		},
	})),
	routines: padded((h) => ScheduleForm(h, {
		props: { initial: { title: "Weekly pipeline review", instruction: "Sum up new deals and the ones that slipped." }, timeZone: "America/New_York", today: "2026-12-07" },
	})),
	"workspace-map": scene((h) => h.scroll.children(h.view.style({ paddingVertical: 12 }).children(WorkspaceMap(h, {
		props: {
			label: "Workspace map",
			kinds: [{ id: "form", label: "Form", tone: "info" }, { id: "workflow", label: "Workflow", tone: "neutral" }, { id: "app", label: "App", tone: "agent" }],
			columns: [
				{ label: "Forms", items: [{ id: "form:demo", kind: "form", label: "Demo requests", detail: "Form · 214 answers" }] },
				{ label: "Workflows", items: [{ id: "flow:intake", kind: "workflow", label: "Route demo requests", detail: "On · 5 steps" }, { id: "flow:digest", kind: "workflow", label: "Weekly pipeline digest", detail: "Draft · 4 steps", muted: true }] },
				{ label: "Apps", items: [{ id: "app:crm", kind: "app", label: "Sales CRM" }, { id: "app:chat", kind: "app", label: "Team chat" }] },
			],
			links: [
				{ from: "form:demo", to: "flow:intake", label: "starts", passive: "started by" },
				{ from: "flow:intake", to: "app:crm", label: "writes", passive: "written by" },
				{ from: "flow:intake", to: "app:chat", label: "writes", passive: "written by" },
				{ from: "flow:digest", to: "app:crm", label: "reads", passive: "read by" },
			],
		},
	})))),
	"held-runs": padded((h) => HeldRuns(h, {
		props: { count: 3, reason: "They arrived while the workflow was off.", oldest: "yesterday" },
	})),
	"trigger-address": padded((h) => TriggerAddress(h, {
		props: { kind: "webhook", address: "https://hooks.relay.example/w/store-orders", waiting: true, rotatable: true },
	})),
	"step-panel": padded((h) => StepPanel(h, {
		props: {
			id: "contact", title: "2. Create contact", can: ["test", "connect", "change"],
			app: { value: "crm", options: [{ value: "crm", label: "Pipeline CRM" }] },
			event: { value: "contact", options: [{ value: "contact", label: "Create contact" }] },
			account: { value: "sales", options: [{ value: "sales", label: "sales@northwind.example" }] },
			fields: [
				{ id: "email", label: "Email", kind: "text", value: "{{form.email}}", required: true },
				{ id: "note", label: "Note", kind: "long", value: "Asked about {{form.plan}} pricing" },
				{ id: "owner", label: "Owner", kind: "select", value: "ana", options: [{ value: "ana", label: "Ana Reyes" }, { value: "tariq", label: "Tariq Hassan" }] },
				{ id: "notify", label: "Tell the owner", kind: "boolean", value: "true" },
			],
			data: [{ step: "form", label: "1. New form response", fields: [{ path: "email", label: "Email", sample: "dana@halcyon.example" }, { path: "plan", label: "Plan", sample: "Team" }] }],
			test: { note: "Testing creates a real contact and uses 1 task." },
		},
	})),
	connections: padded((h) => ConnectorCatalog(h, {
		props: { label: "Apps", layout: "row", connectors: [
			{ id: "crm", name: "Pipeline CRM", category: "Sales", status: "connected", account: "sales@northwind.example", usedBy: "Used in 4 workflows", can: ["connect", "disconnect"], disconnectWarning: "4 workflows stop at the step that uses it." },
			{ id: "billing", name: "Billing", category: "Finance", status: "expired", account: "Northwind billing", detail: "Sign in again: the password changed." },
			{ id: "sheets", name: "Sheets", category: "Productivity", status: "available", description: "Add rows and find them." },
		] },
	})),
	"record-chart": padded((h) => RecordChart(h, {
		props: { label: "Points by status", properties: fields, items: issues, config: { kind: "bar", groupBy: "status", stackBy: "labels", aggregate: "sum", field: "points" } },
	})),
	lightbox: scene((h) => Lightbox(h, { props: photos }), press("Hall, open full size")),
	canvas: scene((h) => h.view.style({ flex: 1 }).children(
		h.view.style({ flex: 1 }).children(CanvasViewport(h, {
			props: { label: "Home", shapes: canvasShapes.map((s) => ({ ...s, x: s.x + 24, y: s.y + 40 })), selection: ["card"], tool: "select", peers: [{ id: "ana", name: "Ana", color: "#E5484D", cursor: { x: 240, y: 300 } }] },
		})),
		CanvasToolbar(h, { tool: "select", groups: designTools, onToolChange: none }),
	)),
	"layer-tree": screen((h) => LayerTree(h, {
		props: { label: "Layers", shapes: canvasShapes, selection: ["card"] },
	})),
	"description-list": screen((h) => DescriptionList(h, {
		label: "Order",
		onCopy: none,
		items: [
			{ term: "Order", value: "#10482", copy: "10482" },
			{ term: "Total", value: "$1,284.00", hint: "Paid by card" },
			{ term: "Placed", value: "Nov 30, 2026" },
		],
	})),
	// the save bar sits under the scroll, as a screen pins it
	settings: scene((h, s) => h.view.style({ flex: 1 }).children(
		SettingsBody(h, {
			title: "Notifications",
			lead: "Choose what reaches you.",
			children: [
				SettingsSection(h, { title: "Email", description: "Sent to ada@example.com", children: Switch(h, { checked: s.get("digest", true), label: "Weekly digest", onToggle: s.set("digest") }) }),
			],
		}),
		SettingsSaveBar(h, { state: s.get("digest", true) === s.get("saved", false) ? "clean" : "dirty", changes: 1, onSave: s.to("saved", s.get("digest", true)), onDiscard: s.to("digest", s.get("saved", false)) }),
	)),
	"setting-list": padded((h) => SettingList(h, { props: { label: "Email", items: settings } })),
	"date-picker": padded((h) => DatePicker(h, { props: { label: "Due date", value: "2026-12-09", today: "2026-12-07", locale: "en-US" } })),
	"time-picker": padded((h) => TimePicker(h, { props: { label: "Start", value: "09:30", locale: "en-US", step: 900 } })),
	"command-menu": padded((h) => CommandMenu(h, { props: { commands, trigger: "Search" } }), press("Search")),
	// the toaster's body is the app's; drawn here as one view
	toast: scene((h) => Toaster(h, { children: [Poster(h, {})], action: () => ({ label: "Undo", message: noop }) }) as never, press("Archive")),
	editor: scene(
		(h) => Editor(h, { props: { id: "launch", label: "Launch plan", blocks: page, mentions: true, mentionOptions: [maya] } }),
		(play) => play.fire(Locator.testId("text-t2"), "press", { x: 0, y: 0 }),
	),
	composer: scene((h) => ChatScreen(h, { thread: h.view, composer: Composer(h, { props: { label: "Message Scout", mentionables: [scout, ada] } }) })),
	members: padded((h) => Members(h, { props: members })),
	"email-sign-in": padded((h) => PreviewSignIn(h, { key: "sign-in", props: { app: "Northstar", invitation: { workspace: "Northstar", inviter: "Ana Lima", role: "Member", token: "sample" } } })),
	teams: padded((h, s) => {
		const teams = s.get<ReadonlyArray<Team>>("teams", teamsSample)
		const change = (f: (t: Team) => Team, id: string) => s.to("teams", teams.map((t) => (t.id === id ? f(t) : t)))
		return Teams(h, {
			props: { teams, people: teamPeople },
			onEmit: {
				RequestedCreate: ({ name }) => s.to("teams", [...teams, { id: `t${teams.length + 1}`, name, members: [] }]),
				RequestedRename: ({ team, name }) => change((t) => ({ ...t, name }), team),
				RequestedArchive: ({ team, archived }) => change((t) => ({ ...t, archived }), team),
				RequestedMember: ({ team, person, member }) => change((t) => ({ ...t, members: member ? [...t.members, person] : t.members.filter((p) => p !== person) }), team),
			},
		})
	}),
	"viewing-now": screen(
		(h) => ViewingNow(h, { viewers: [{ id: "ana", name: "Ana Lima" }, { id: "bo", name: "Bo Chen" }] }),
		(h) => ViewingNow(h, { viewers: [{ id: "ana", name: "Ana Lima" }, { id: "bo", name: "Bo Chen", doing: "replying" }] }),
		(h) => ViewingNow(h, { viewers: ["Ana Lima", "Bo Chen", "Cy Park", "Di Okafor", "Eli Ross", "Scout"].map((name, i) => ({ id: `v${i}`, name, ...(name === "Scout" ? { kind: "agent" as const, doing: "editing" as const } : {}) })) }),
	),
	"account-menu": padded((h) => AccountMenu(h, {
		props: {
			person: { id: "ada", name: "Ada Park", kind: "person", email: "ada@northstar.dev" },
			workspace: { id: "northstar", name: "Northstar" },
			workspaces: [{ id: "northstar", name: "Northstar", detail: "Team plan · 14 members" }, { id: "labs", name: "Northstar Labs" }],
			items: [{ id: "settings", label: "Settings" }, { id: "help", label: "Help" }],
		},
	})),
	appearance: padded((h, s) => Appearance(h, {
		props: { workspace: s.get("workspace", lookSample), personal: s.get("personal", defaultPersonal), themes: ["default", "paper", "slate", "midnight"] },
		onEmit: { RequestedWorkspace: ({ appearance }) => s.to("workspace", appearance), RequestedPersonal: ({ personal }) => s.to("personal", personal) },
	})),
	conversation: scene((h) => ChatScreen(h, {
		thread: ConversationView(h, { props: { messages: chat, me: ada.id, label: "Scout", locale: "en-US", timeZone: "UTC" } }),
		composer: Composer(h, { props: { label: "Message Scout", mentionables: [scout, alan] } }),
	})),
	channel: scene((h) => ChatScreen(h, {
		thread: Channel(h, { props: { label: "#eng", messages: channel, me: ada.id, locale: "en-US", timeZone: "UTC", now: "2026-12-07T10:00:00Z" } }),
		composer: Composer(h, { props: { label: "Message #eng", mentionables: [scout, alan] } }),
	})),
	markdown: padded((h) => Prose(h, { props: { text: "## Release notes\n\nLogin no longer **loops** after a password reset. See [ENG-41](https://example.com) for the fix.\n\n1. Sign out everywhere\n2. Reset the password\n3. Sign in once\n\n- [x] Tests\n- [ ] Docs\n\n> Ship it Friday.\n\n`retry: 3`" } })),
	reactions: screen((h, s) => {
		const mine = s.get<ReadonlyArray<string>>("mine", ["👍"])
		const counts: Readonly<Record<string, number>> = { "👍": 1, "🎉": 1 }
		const others: Readonly<Record<string, ReadonlyArray<string>>> = { "👍": ["Ben"], "🎉": ["Cy"] }
		const emoji = [...new Set([...Object.keys(counts), ...mine])]
		return Reactions(h, {
			reactions: emoji.flatMap((e) => {
				const count = (counts[e] ?? 0) + (mine.includes(e) ? 1 : 0)
				return count === 0 ? [] : [{ emoji: e, count, mine: mine.includes(e), names: [...(mine.includes(e) ? ["Ada"] : []), ...(others[e] ?? [])] }]
			}),
			onToggle: (e, on) => s.to("mine", on ? [...mine, e] : mine.filter((m) => m !== e)),
			picker: { id: "react", open: s.get("picker", false), onOpenChange: s.set("picker") },
		})
	}),
	messaging: screen(
		(h) => TimeDivider(h, "Today, 2:41 PM"),
		(h) => BubbleGroup(h, { children: [Bubble(h, { text: "Can @Scout sort the queue?", mentions: ["Scout"] })] }),
		(h) => ThreadEvent(h, { text: "Created routine", subject: "Morning briefing", icon: "routine", onSelect: noop }),
		(h) => BubbleGroup(h, { mine: true, children: [Bubble(h, { mine: true, text: "Thanks, on it." })] }),
	),
	"read-receipts": screen(
		(h) => BubbleGroup(h, { mine: true, children: [Bubble(h, { mine: true, text: "Sent the draft." })] }),
		(h) => Receipt(h, { status: "read", at: "2026-12-04T14:41:00Z", locale: "en-US", timeZone: "UTC" }),
		(h) => SeenBy(h, { people: [{ id: "maya", name: "Maya" }, { id: "tom", name: "Tom" }, { id: "ana", name: "Ana" }, { id: "li", name: "Li" }], locale: "en" }),
	),
	board: scene((h) => Board(h, { props: board })),
	calendar: scene((h) => Calendar(h, { props: calendar })),
	"time-grid": scene((h) => TimeGrid(h, {
		label: "Calendar",
		date: "2026-12-09",
		view: "day",
		views: ["day", "week"],
		timeZone: "America/New_York",
		secondZone: "Europe/London",
		now: "2026-12-09T15:20:00Z",
		locale: "en-US",
		scrollTo: 8 * 60,
		occurrences: [
			{ id: "a", event: "a", title: "Design review", start: "2026-12-09T14:00:00Z", end: "2026-12-09T15:00:00Z", color: "purple", location: "Room 2" },
			{ id: "b", event: "b", title: "Lunch with Priya", start: "2026-12-09T17:00:00Z", end: "2026-12-09T18:00:00Z", color: "green" },
			{ id: "c", event: "c", title: "Hiring sync", start: "2026-12-09T14:30:00Z", end: "2026-12-09T15:30:00Z", color: "blue" },
			{ id: "d", event: "d", title: "Product offsite", start: "2026-12-09", end: "2026-12-10", allDay: true, color: "orange" },
		],
		onView: () => noop,
		onDate: () => noop,
	})),
	comments: padded((h) => Comments(h, { props: comments })),
	"swipe-list": scene((h) => SwipeList(h, { props: { label: "Inbox", items: mail, left: { id: "archive", label: "Archive", tone: "danger", removes: true }, right: { id: "read", label: "Mark read", tone: "info" } } })),
	"activity-inbox": scene((h) => ActivityInbox(h, { props: { items: activity, filter: "all", now: "2026-12-07T10:00:00Z" } })),
	"tree-view": padded((h) => TreeView(h, { props: { label: "Files", nodes: tree, expanded: ["src"], selected: "app" } })),
	"search-list": padded((h) => SearchList(h, { props: { label: "Find a ticket", items: tickets } })),
	"view-toolbar": scene((h) => {
		const saved = { layout: "list" as const, filter: { match: "all" as const, conditions: [] }, sort: [], groupBy: null, hidden: [] }
		return ViewToolbar(h, {
			props: {
				label: "Issues",
				fields,
				view: { layout: "list", groupBy: "status", filter: { match: "all", conditions: [{ key: "labels", op: "is", value: ["bug"] }] } },
				views: [{ id: "all", label: "All issues", view: saved }, { id: "mine", label: "Mine", view: saved }, { id: "bugs", label: "Bugs", view: saved }],
				active: "all",
				count: { shown: 2, total: 3 },
			},
		})
	}),
	"field-editor": scene((h) => FieldEditor(h, { props: { open: true, field: fields[0]!, fields, can: ["delete"] } })),
	"record-list": scene((h) => RecordList(h, { props: { label: "Issues", records: issues, fields, view: { groupBy: "status" }, create: "New issue" } })),
	"record-detail": scene((h) => Detail(h, {
		props: { record: { id: "t1", title: "Fix the login loop", values: { status: "todo", labels: ["bug"], points: 3, urgent: false } }, fields, position: { index: 2, count: 40, previous: "t0", next: "t2" } },
		slots: { body: h.text.children("Users get sent back to sign in.") },
	})),
	timeline: scene((h) => Timeline(h, { props: { label: "Projects", records: plans, fields: dated, from: "2026-03-01", to: "2026-03-30", today: "2026-03-10" } }),
		// the bars are laid out against the axis's measured width
		(play) => play.fire(Locator.testId("timeline-axis"), "layout", { layout: { x: 0, y: 0, width: 328, height: 28 } })),
	search: scene((h) => Search(h, {
		props: {
			query: "launch",
			results: [{ id: "r1", title: "Launch plan", source: "Docs", meta: "2d" }, { id: "r2", title: "Launch retro", source: "Docs" }, { id: "r3", title: "Launch checklist", source: "Issues" }],
			status: "ready",
			sources: [{ id: "docs", label: "Docs", count: 2 }, { id: "issues", label: "Issues", count: 1 }],
		},
	})),
	tabs: screen((h, s) => Tabs(h, {
		label: "Views",
		value: s.get("tab", "open"),
		items: [{ value: "open", label: "Open", count: 4 }, { value: "done", label: "Done" }, { value: "later", label: "Later" }],
		onChange: s.set("tab"),
		panel: (tab) => h.view.children(...rows(h, ...(tab === "open" ? ["Crash on save", "Slow search", "Dark mode", "Export drops a row"] : tab === "done" ? ["Login loop", "Flaky upload test"] : ["Offline mode"]))),
	})),
	"page-header": screen((h) => PageHeader(h, {
		title: "Checkout redesign",
		description: "Owned by Design",
		back: { label: "Projects", onPress: noop },
		metadata: h.text.children("12 issues"),
		actions: Button(h, { label: "Share", onPress: noop }),
	})),
	"scroll-area": screen((h) => ScrollArea(h, { label: "Members", children: h.view.children(...rows(h, "Ana Lima", "Bo Chen", "Cy Park", "Di Okafor", "Eli Ross", "Fay Wu")) })),
	sidebar: padded((h) => Nav(h, { props: { label: "Workspace", sections: navSections, current: "inbox" } })),
	"app-shell": scene((h, s) => {
		const current = s.get("tab", "home")
		const title = tabItems.find((item) => item.id === current)?.label ?? "Home"
		return AppShell(h, {
			mainLabel: title,
			header: PageHeader(h, { title, density: "compact" }),
			main: h.view.style(styles(themeOf(h)).body).children(...rows(h, ...(current === "home" ? ["Review the draft", "Standup notes", "Invoice 1042"] : current === "activity" ? ["Ada mentioned you", "Ben replied", "Cy reacted"] : ["Profile", "Settings"]))),
			tabs: TabBar(h, { current, items: tabItems, onPress: s.set("tab") }),
		})
	}),
	// every region of the browser's frame, as a phone has them: the rail's places in the tab bar, the
	// customer list in the drawer, the tabs under the bar, details in a sheet, sync state over the tab bar
	"app-frame": scene((h, s) => {
		const customer = frameCustomers.find((c) => c.id === s.get("customer", "harbor")) ?? frameCustomers[0]!
		const view = s.get("view", "overview")
		return AppFrame(h, {
			app: { name: "Northwind", mark: "N", href: "/" },
			sections: [{ label: "Customers", items: frameCustomers.map((c) => ({ id: c.id, label: c.name, href: `/customers/${c.id}`, ...(c.risk ? { dot: "#dc2626" } : {}) })) }],
			tabBar: [
				{ id: "home", label: "Home", href: "/", icon: "grid" },
				{ id: "search", label: "Search", href: "/search", icon: "search" },
				{ id: "alerts", label: "Alerts", href: "/alerts", icon: "bell", count: 2 },
				{ id: "docs", label: "Docs", href: "/docs", icon: "doc" },
				{ id: "settings", label: "Settings", href: "/settings", icon: "settings" },
			],
			current: customer.id,
			currentTab: "home",
			title: customer.name,
			account: { name: "Ada Okafor", meta: "Northwind" },
			navigate: (href) => (href.startsWith("/customers/") ? s.put({ customer: href.slice("/customers/".length), drawer: false }) : s.to("drawer", false)),
			drawer: { open: s.get("drawer", false), onOpenChange: s.set("drawer") },
			actions: Button(h, { label: "Details", size: "sm", emphasis: "ghost", onPress: s.to("details", true) }),
			tabs: SegmentedControl(h, { label: "View", value: view, onChange: s.set("view"), fullWidth: true, size: "sm",
				options: [{ value: "overview", label: "Overview" }, { value: "invoices", label: "Invoices" }, { value: "usage", label: "Usage" }] }),
			main: h.view.style(styles(themeOf(h)).body).children(
				view === "invoices" ? rows(h, "INV-2041 · Dec 1 · Paid", "INV-1987 · Nov 1 · Paid", "INV-1932 · Oct 1 · Paid")
				: view === "usage" ? rows(h, `${customer.seats} seats used`, `${Math.round(customer.seats * 0.8)} active this week`)
				: rows(h, `Revenue ${customer.mrr}`, `${customer.seats} seats`, `Renews ${customer.renews}`),
			),
			panel: { open: s.get("details", false), label: "Details", closed: s.to("details", false),
				content: h.view.style(styles(themeOf(h)).body).children(rows(h, `Plan: ${customer.plan}`, `Owner: ${customer.owner}`, customer.risk ? "At risk" : "Healthy")) },
			status: h.text.style(styles(themeOf(h)).status).children("Production · Synced just now"),
		})
	}),
	inbox: scene((h) => Inbox(h, { props: inbox })),
	"suggested-edits": padded((h) => SuggestedEdits(h, { key: "edits", props: {
		id: "edits",
		by: { id: "scribe", name: "Scribe", kind: "agent" },
		summary: "Tightened the first steps and added the benefits deadline.",
		changes: [
			{ decision: "pending", change: { index: 0, kind: "changed", block: "a", after: "", before: { id: "a", type: "paragraph", content: [{ text: "Your laptop arrives at least 2 working days before you start." }] }, next: { id: "a", type: "paragraph", content: [{ text: "Your laptop arrives 2 working days before you start." }] } } },
			{ decision: "accepted", change: { index: 1, kind: "added", block: "b", after: "a", before: null, next: { id: "b", type: "todo", content: [{ text: "Pick your benefits by your second Friday." }] } } },
			{ decision: "pending", conflict: "edited", change: { index: 2, kind: "removed", block: "c", after: "b", before: { id: "c", type: "paragraph", content: [{ text: "Have lunch with your buddy." }] }, next: null } },
		],
	} })),
	"inline-ai": padded((h) => h.view.style({ gap: 24 }).children(
		InlineAi(h, { key: "rewrite", props: { id: "rewrite", status: "proposed", original: "Due to the fact that the migration is taking longer than we anticipated, the billing page will ship next week.", result: "The migration is taking longer than planned, so the billing page ships next week.", keepOptions: [{ id: "replace", label: "Replace selection" }, { id: "below", label: "Insert below" }] } }),
		InlineAi(h, { key: "ask", props: { id: "ask", status: "idle", result: "", presets: [{ id: "summarize", label: "Summarize", prompt: "Summarize it", group: "Write" }, { id: "actions", label: "Find action items", prompt: "List the action items", group: "Write" }, { id: "brainstorm", label: "Brainstorm ideas", prompt: "Brainstorm ideas", group: "Write" }] } }),
		InlineAi(h, { key: "cell", props: { id: "cell", variant: "cell", status: "succeeded", result: "Churn risk: low. Renewed early twice.", label: "Summary" } }),
	)),
	suggestions: padded((h) => h.view.style({ gap: 16 }).children(
		Suggest(h, { key: "assignee", props: { id: "s1", field: "Assignee", value: { value: "priya", label: "Priya Das", glyph: { _tag: "Person", id: "priya", name: "Priya Das", agent: false } }, status: "pending", reason: "Priya fixed the last three checkout bugs.", source: "Triage" } }),
		Suggest(h, { key: "label", props: { id: "s2", field: "Label", value: { value: "bug", label: "Bug" }, status: "auto-applied", source: "Triage" } }),
		Suggest(h, { key: "duplicate", props: { id: "s3", field: "Duplicate of", value: { value: "WEB-31", label: "WEB-31" }, status: "pending", layout: "card", title: "Looks like a duplicate of WEB-31", reason: "Same steps, same browser, filed a day apart.", acceptLabel: "Mark as duplicate" } }),
	)),
	"channel-browser": padded((h) => ChannelBrowser(h, {
		props: {
			id: "browse",
			can: ["join", "leave", "create"],
			channels: [
				{ id: "general", name: "general", topic: "Company-wide news and questions.", members: 58, joined: true, stays: "Everyone is in #general." },
				{ id: "data-science", name: "data-science", topic: "Models, notebooks and the numbers behind them.", members: 19, joined: false },
				{ id: "book-club", name: "book-club", topic: "One book a month.", members: 8, joined: false },
				{ id: "design-crit", name: "design-crit", topic: "Post work in progress.", members: 14, joined: true },
			],
		},
	})),
	"record-links": padded((h) => RecordLinks(h, {
		props: {
			id: "ENG-42",
			can: ["attach", "detach"],
			links: [
				{ id: "l1", url: "https://code.example/acme/checkout/pull/311", title: "Round each line before the sum" },
				{ id: "l2", url: "https://www.design.example/file/k2/checkout-totals" },
				{ id: "l3", url: "https://docs.example.com/checkout/rounding", title: "How totals are rounded" },
			],
		},
	})),
	delegation: padded((h) => Delegation(h, {
		props: {
			id: "ENG-42",
			agent: { id: "scout", name: "Scout", kind: "agent" },
			can: ["delegate", "prompt", "stop"],
			session: {
				id: "s1",
				status: "running",
				now: "Rounding the tax per line",
				plan: [
					{ id: "p1", label: "Reproduce the wrong total", status: "done" },
					{ id: "p2", label: "Fix the rounding", status: "in-progress" },
					{ id: "p3", label: "Open a pull request", status: "not-started" },
				],
				steps: [
					{ id: "t1", title: "Read checkout/total.ts", status: "succeeded", duration: "0.4s" },
					{ id: "t2", title: "Ran the checkout tests", status: "failed", duration: "4.1s", error: "2 tests failed: totals off by a cent" },
					{ id: "t3", title: "Round each line before the sum", status: "succeeded", fromPerson: true },
				],
			},
		},
	})),
	"changed-files": padded((h) => ChangeSummary(h, { props: { id: "turn-3", files: [
				{ path: "src/webhooks/send.ts", additions: 24, deletions: 9 },
				{ path: "src/webhooks/retry.ts", additions: 61, deletions: 0, status: "added" },
				{ path: "test/webhooks/send.test.ts", additions: 18, deletions: 2, unseen: true },
				{ path: "src/config/defaults.ts", additions: 2, deletions: 1 },
				{ path: "README.md", additions: 4, deletions: 0 },
			] } })),
	terminal: padded((h) => Terminal(h, {
		label: "Terminal",
		streaming: true,
		entries: [
			{ id: "1", cwd: "~/webhooks", command: "bun install", output: [{ text: "\x1b[32m✓\x1b[0m 214 packages installed \x1b[2m[1.2s]\x1b[0m\n" }], exitCode: 0 },
			{ id: "2", cwd: "~/webhooks", command: "bun test send", output: [{ text: "\x1b[32m✓\x1b[0m delivers once\n\x1b[31m✗\x1b[0m retries three times\n" }, { text: "Expected 3 calls, got 1\n", error: true }], exitCode: 1 },
			{ id: "3", cwd: "~/webhooks", command: "bun test send --watch", output: [{ text: "\x1b[1mwatching\x1b[0m src/webhooks\n" }], exitCode: null },
		],
	})),
	"conversation-viewport": scene((h) => ConversationViewport(h, {
		key: "chat",
		props: { label: "Conversation with the agent", latest: "m4" },
		slots: {
			content: h.view.style(styles(themeOf(h)).body).children(
				...[
					"Retries should back off. Can you look at send.ts?",
					"Retries fire at once today. I'll add a backoff that doubles from one second, capped at a minute.",
					"Make the cap configurable.",
					"Done: `retry.maxDelay` in the config, one minute by default. The tests cover the cap and the doubling.",
					"Run the tests once more.",
					"All 318 pass.",
				].map((text, i) => Prose(h, { key: `m${i}`, props: { text, size: "reading" } })),
			),
		},
	})),
	"turn-footer": padded((h) => TurnFooter(h, {
		key: "turn-3", elapsed: 134_000, at: "2026-12-07T09:41:00.000Z", timeZone: "UTC", model: "Large", tokens: 48_200, cost: 0.86,
		files: [
			{ path: "src/webhooks/send.ts", additions: 24, deletions: 9 },
			{ path: "src/webhooks/retry.ts", additions: 61, deletions: 0 },
			{ path: "test/webhooks/send.test.ts", additions: 18, deletions: 2 },
			{ path: "src/config/defaults.ts", additions: 2, deletions: 1 },
			{ path: "README.md", additions: 4, deletions: 0 },
		],
	})),
	"ci-checks": padded((h) => Checks(h, {
		props: {
			id: "512",
			checks: [
				{ name: "Typecheck", status: "passed", required: true, duration: 41_000 },
				{ name: "Unit tests", status: "failed", required: true, description: "2 of 318 failed", duration: 72_000 },
				{ name: "Preview deploy", status: "pending", required: false },
				{ name: "Lint", status: "passed", required: false, duration: 18_000 },
			],
			autoFix: true,
			autoMerge: false,
			can: ["rerun", "auto"],
		},
	})),
	"tool-call-group": padded((h) => ToolCallGroup(h, {
		props: {
			id: "turn-3",
			calls: [
				{ id: "a", kind: "read", target: "src/webhooks/send.ts", status: "succeeded", duration: 300 },
				{ id: "b", kind: "search", target: "DeliveryFailed", status: "succeeded", duration: 900 },
				{ id: "c", kind: "edit", target: "src/webhooks/send.ts", status: "succeeded", additions: 12, deletions: 4, duration: 1200 },
				{ id: "d", kind: "run", target: "bun test webhooks", status: "running" },
			],
		},
	})),
	"code-review": padded((h) => DiffReview(h, {
		props: {
			id: "webhook-retries",
			files: [
				{
					path: "src/webhooks/send.ts",
					before: "export async function deliver(hook, event) {\n  const response = await fetch(hook.url, { method: \"POST\" })\n  if (!response.ok) throw new DeliveryFailed(hook.id)\n}\n",
					after: "export async function deliver(hook, event) {\n  for (let attempt = 1; ; attempt++) {\n    const response = await fetch(hook.url, { method: \"POST\" })\n    if (response.ok) return\n    if (attempt >= 3) throw new DeliveryFailed(hook.id)\n    await sleep(1000 * 2 ** (attempt - 1))\n  }\n}\n",
				},
			],
			comments: [{ id: "c1", path: "src/webhooks/send.ts", side: "after", line: 5, body: "Read the limit from config.", author: "Rohan Mehta", state: "draft" }],
			can: ["comment", "send"],
		},
	})),
	"plan-review": padded((h) => PlanReview(h, {
		props: {
			id: "export-retry",
			summary: "Make the nightly export survive a slow storage call.",
			steps: ["Read how the export job calls storage today", "Retry a timed-out upload three times, waiting longer each time", "Add a test for the third failure", "Run the typecheck and the export tests"],
			state: "proposed",
			can: ["answer"],
		},
	})),
	checkpoints: padded((h) => Checkpoints(h, {
		props: {
			id: "export-retry",
			checkpoints: [
				{ id: "c0", turn: 0, files: 0, at: "2026-12-07T09:02:00.000Z" },
				{ id: "c1", turn: 1, prompt: "Retry the export when the storage call times out", files: 2, at: "2026-12-07T09:06:00.000Z" },
				{ id: "c2", turn: 2, prompt: "Cap it at three tries and back off between them", files: 3, at: "2026-12-07T09:11:00.000Z" },
				{ id: "c3", turn: 3, prompt: "Add a test for the third failure", files: 4, at: "2026-12-07T09:15:00.000Z" },
			],
			current: "c3",
			can: ["restore", "fork"],
			timeZone: "UTC",
		},
	})),
	"background-tasks": padded((h) => BackgroundTasks(h, {
		props: {
			id: "dark-mode",
			now: "2026-12-07T09:14:00.000Z",
			layout: "pane",
			can: ["stop"],
			tasks: [
				{ id: "dev", kind: "command", title: "bun run dev --port 5173", state: "running", startedAt: "2026-12-07T09:02:00.000Z", endedAt: null, output: "VITE v7.1  ready in 412 ms\n➜  Local:   http://localhost:5173/\n12:14:02 [vite] hmr update /src/settings/SettingsPage.tsx" },
				{
					id: "colors", kind: "subagent", title: "Find every hard-coded color under src/settings", state: "finished", startedAt: "2026-12-07T09:03:00.000Z", endedAt: "2026-12-07T09:03:42.000Z",
					output: "Three files set colors by hand: SettingsPage.tsx (4), Toggle.tsx (2), ThemeMenu.tsx (1). Everything else reads the tokens.",
					calls: [
						{ id: "s1", kind: "search", target: "#[0-9a-f]{3,6}", status: "succeeded", duration: 900 },
						{ id: "r1", kind: "read", target: "src/settings/SettingsPage.tsx", status: "succeeded", duration: 300 },
						{ id: "r2", kind: "read", target: "src/settings/Toggle.tsx", status: "succeeded", duration: 200 },
					],
				},
			],
		},
	})),
	approval: padded((h) => Approval(h, {
		props: {
			id: "refund-1042",
			title: "Refund order #1042",
			digest: "refund-1042:payments.refund",
			actor: { id: "scout", name: "Scout", kind: "agent" },
			tool: "payments.refund",
			fields: [
				{ label: "Amount", value: "$84.00 to Dana Wu" },
				{ label: "Why", value: "The parcel arrived damaged; photos are on the ticket." },
				{ label: "Call", value: "refund(order: 1042, amount: 8400)", kind: "code" },
			],
			choices: [
				{ id: "deny", label: "Deny", answered: "Denied", dismiss: true },
				{ id: "edit", label: "Edit" },
				{ id: "approve", label: "Approve", answered: "Approved", primary: true },
			],
			can: ["answer"],
			expires: "Expires in 30 minutes",
			state: { _tag: "Pending" },
		},
	})),
	question: padded((h) => Ask(h, {
		props: {
			id: "post-where",
			question: "Where should I post the weekly numbers?",
			detail: "I'll post there every Monday at 9.",
			actor: { id: "tally", name: "Tally", kind: "agent" },
			options: [
				{ value: "ops", label: "#ops", description: "The whole team sees it" },
				{ value: "leads", label: "#leads", description: "Only the shift leads" },
				{ value: "dm", label: "Only to me" },
			],
			other: "Somewhere else",
			can: ["answer"],
			expires: "Waiting since 8:02 AM",
		},
	})),
	computer: padded((h) => ComputerView(h, {
		props: {
			id: "otto",
			label: "Otto's computer",
			source: { _tag: "Image", src: screenImage({ state: "live", control: "offered", url: "https://halden.example/account/sign-in", page: { title: "Halden Imports · Sign in", lines: ["Enter the 6-digit code we sent to ••• 0417", "Code: ______"], highlight: 1 } }) },
			state: "live",
			url: "https://halden.example/account/sign-in",
			control: "offered",
			controlNote: "Halden wants the code sent to your phone. Take over to enter it; I'll wait.",
			can: ["take", "return"],
			timeZone: "UTC",
			actions: [{ id: "reset", label: "Reset computer", confirm: { title: "Reset Otto's computer?", description: "Its browser and files go." } }],
		},
	})),
	skills: padded((h) => SkillLibrary(h, {
		props: {
			id: "wren",
			label: "Wren's skills",
			skills: [
				{ id: "draft", name: "Book a table", description: "Book for the team on Fridays, near the office.", draft: true, enabled: false, origin: "Drafted by Wren" },
				{ id: "menus", name: "Check café menus", description: "Every Monday, read the menus and list what changed.", enabled: true, usage: "Used 4 times this week" },
				{ id: "receipts", name: "File receipts", description: "Sort receipts by month and total them.", enabled: false },
			],
			can: ["enable", "accept", "delete", "edit"],
		},
	})),
	"agent-settings": padded((h) => AgentEditor(h, {
		props: {
			id: "digest",
			name: "Weekly digest",
			instructions: { value: "Every Friday, summarize what changed in the pages you can open, at the top of Weekly notes.", tokens: [{ insert: "{Page}", label: "Page" }] },
			choices: [{ id: "trigger", label: "Runs", value: "schedule", options: [{ value: "manual", label: "When you run it" }, { value: "schedule", label: "On a schedule" }] }],
			tools: { items: [{ id: "comment", label: "Comment", on: true }, { id: "edit", label: "Edit pages", description: "Each edit waits for your answer.", on: false }] },
			knowledge: { label: "Pages it can open", items: [{ id: "weekly", label: "Weekly notes", detail: "Can edit" }, { id: "launches", label: "Launches", detail: "Can view" }], addLabel: "Share a page" },
			version: { state: "published", label: "v3" },
			can: ["edit", "delete"],
		},
	})),
	"run-history": padded((h) => RunHistory(h, {
		props: {
			label: "Runs",
			status: "ready",
			timeZone: "UTC",
			runs: [
				{ id: "run-41", title: "Invoice sync", status: "failed", reason: "Rate limit exceeded", trigger: "Schedule", startedAt: "2026-11-29T16:00:00Z", durationMs: 4200, cost: { value: 2, unit: "tasks" }, version: "v12", can: ["replay", "replayFromStart", "delete"] },
				{ id: "run-40", title: "New lead to CRM", status: "running", trigger: "Webhook", onBehalfOf: { id: "ada", name: "Ada Lovelace", kind: "person" }, startedAt: "2026-11-29T15:10:00Z", can: ["stop"] },
				{ id: "run-39", title: "Weekly digest", status: "succeeded", trigger: "Schedule", startedAt: "2026-11-28T09:00:00Z", durationMs: 2100, cost: { value: 3, unit: "tasks" }, can: ["replay", "delete"] },
			],
		},
	})),
	"conversation-list": padded((h) => ConversationList(h, {
		key: "chats",
		props: {
			now: "2026-12-09T12:00:00Z",
			timeZone: "UTC",
			current: "c2",
			share: false,
			conversations: [
				{ id: "c1", title: "How do I file an expense?", updatedAt: "2026-12-02T09:00:00Z", pinned: true },
				{ id: "c2", title: "Who is on call this week?", updatedAt: "2026-12-09T10:00:00Z" },
				{ id: "c3", title: "Summarize the launch plan and every open question its owners still have", updatedAt: "2026-12-08T16:00:00Z" },
				{ id: "c4", title: "What changed in the handbook?", updatedAt: "2026-11-20T16:00:00Z" },
			],
		},
	})),
	"agent-list": padded((h) => AgentList(h, { label: "Agents" }, [
		AgentRow(h, { key: "digest", name: "Weekly digest", persona: { shape: "drop", color: "teal" }, state: "waiting", stamp: "Fri", preview: "Every week · Needs you", unread: true }),
		AgentRow(h, { key: "incidents", name: "Incident tidy-up", persona: { shape: "hexagon", color: "amber" }, role: "Ops", stamp: "Nov 19", preview: "When a page is added under Incidents · Paused" }),
		AgentRow(h, { key: "glossary", name: "Glossary keeper with a very long name that needs to be cut", persona: { shape: "cloud", color: "purple" }, stamp: "Yesterday", preview: "When you run it", last: true }),
	])),
	memory: padded((h) => MemoryViewer(h, {
		props: {
			id: "tally",
			label: "What Tally remembers",
			timeZone: "UTC",
			locale: "en-US",
			can: ["correct", "forget", "approve", "reset"],
			memory: { state: "on" },
			entries: [
				{ id: "m1", text: "Reorder green coffee when any lot drops under 10 days of stock.", state: "proposed", author: "Taught by Sam", group: "Stock" },
				{ id: "m2", text: "The roastery closes on Sundays; nothing ships then.", state: "remembered", group: "Schedule", savedAt: "2026-11-28T14:00:00Z", source: { label: "Chat" } },
				{ id: "m3", text: "Halden Imports is the preferred supplier for Ethiopian lots.", state: "remembered", group: "Suppliers", savedAt: "2026-11-20T09:30:00Z" },
			],
		},
	})),
	"persona-avatar": padded((h) => h.view.style({ flexDirection: "row", flexWrap: "wrap", gap: 16, alignItems: "center" }).children(
		PersonaAvatar(h, { persona: { shape: "drop", color: "teal" }, size: "xl", label: "Wren" }),
		PersonaAvatar(h, { persona: { shape: "hexagon", color: "amber" }, size: "lg", state: "working" }),
		PersonaAvatar(h, { persona: { shape: "cloud", color: "purple" }, size: "lg", state: "waiting" }),
		PersonaAvatar(h, { persona: { shape: "square", color: "red" }, size: "lg", state: "blocked" }),
		PersonaAvatar(h, { persona: { shape: "triangle", color: "green" }, size: "md", state: "thinking" }),
		PersonaAvatar(h, { persona: { shape: "pill", color: "blue" }, size: "md" }),
		PersonaAvatar(h, { persona: { shape: "circle", color: "pink" }, size: "sm" }),
		PersonaAvatar(h, { persona: { shape: "blob", color: "brown" }, size: "xs" }),
	)),
	sharing: padded((h) => Share(h, {
		props: {
			objectName: "Q3 plan",
			roles: [{ value: "view", label: "Can view" }, { value: "comment", label: "Can comment" }, { value: "edit", label: "Can edit" }, { value: "full", label: "Full access" }],
			entries: [
				{ id: "ana", name: "Ana Ruiz", detail: "ana@acme.app", kind: "person", role: "full", lockedReason: "Owner", you: true },
				{ id: "kofi", name: "Kofi Mensah", detail: "kofi@acme.app", kind: "person", role: "edit" },
				{ id: "design", name: "Design team", detail: "8 people", kind: "group", role: "comment", source: "From Product" },
			],
			candidates: [{ id: "mei", name: "Mei Tanaka", detail: "mei@acme.app", kind: "person" }],
			inviteEmails: true,
			defaultRole: "edit",
			general: { value: "restricted", options: [{ value: "restricted", label: "Only people with access" }, { value: "workspace", label: "Everyone at Acme", description: "Anyone in the workspace can find and open it." }], role: "view" },
			link: "https://acme.app/p/q3-plan",
			can: ["manage"],
		},
	})),
	"public-link": padded((h) => PublicLink(h, {
		props: { id: "weekly-sales", url: "https://example.com/p/weekly-sales-7f3k", title: "Weekly sales", can: ["share"], indexing: false },
	})),
	"access-request": padded((h) => AccessRequest(h, {
		props: { roles: [{ value: "view", label: "Can view" }, { value: "comment", label: "Can comment" }, { value: "edit", label: "Can edit" }], defaultRole: "edit", status: "none" },
	})),
	"form-builder": padded((h) => FormBuilder(h, {
		props: {
			label: "Request form",
			titleLabel: "Request",
			fields: [
				{ key: "team", label: "Team", kind: "select", options: [{ value: "design", label: "Design" }, { value: "eng", label: "Engineering" }] },
				{ key: "due", label: "Due", kind: "date" },
				{ key: "notes", label: "Notes", kind: "text" },
			],
			form: { title: "Ask the launch team", description: "We pick requests up within a day.", fields: [{ key: "title", label: "What do you need?", required: true }, { key: "due", label: "Needed by" }] },
		},
	})),
	"notification-matrix": padded((h) => NotificationMatrix(h, {
		props: {
			label: "Notifications",
			channels: [{ id: "inbox", name: "Inbox" }, { id: "email", name: "Email", cadences: ["Right away", "Daily digest"] }, { id: "chat", name: "Chat", unavailable: "Connect a chat app in Integrations" }],
			groups: [
				{ name: "Pages", events: [{ id: "mention", label: "Mentioned", hint: "In a page or a comment" }, { id: "reply", label: "Replies to me" }, { id: "edit", label: "Edits to pages I follow" }] },
				{ name: "Account", events: [{ id: "sign-in", label: "New sign-in", locked: { email: "Security mail always sends" } }] },
			],
			value: { mention: ["inbox", "email"], reply: ["inbox"] },
		},
	})),
}

// ---- the phone ------------------------------------------------------------------------------------

/** One piece's demo screen, under the theme the phone shares. */
export const PieceScreen = Native.component({
	name: "PhoneScreen",
	props: Schema.Struct({ slug: Schema.String }),
	model: Schema.Struct({ values: Schema.Record(Schema.String, Schema.Unknown) }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ values: {} }),
	update: {
		Noop: ($) => $.model,
		Set: ($, { key, value }) => $.evolve({ values: { ...$.model.values, [key]: value } }),
		Put: ($, { values }) => $.evolve({ values: { ...$.model.values, ...values } }),
	},
	view: (h, { values }) => h.view.style({ flex: 1 }).children(demos[h.props.slug]!.view(h, stateOf(values))),
})

/** The phone a piece's demo runs on: its screen in a theme, light, dark or the device's. */
export const PiecePhone = Native.component({
	name: "Phone",
	props: Schema.Struct({ slug: Schema.String, name: Schema.String, scheme: Schema.Literals(["light", "dark", "system"]) }),
	model: Schema.Struct({}),
	message: Message,
}).make({
	init: () => ({}),
	update: { Noop: ($) => $.model, Set: ($) => $.model, Put: ($) => $.model },
	view: (h) => ThemeProvider(h, { props: { name: h.props.name, scheme: h.props.scheme }, view: () => PieceScreen(h, { props: { slug: h.props.slug } }) }),
})
