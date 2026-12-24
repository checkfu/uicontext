// Pieces that run beyond the browser. A stateful piece has a core, `<Piece>.core.ts`, with its Model,
// messages, update and Commands and no host, and a view per host: the browser's beside the core in
// src, the terminal's in src/tui and native's in src/native. A stateless piece has no core: its
// native view takes the browser one's options, less what only a browser has, and draws the same
// tokens (test/hosts/native-pieces.test.ts holds it to that). The registry installs them as
//
//   <name>-core     the core alone, to write a view for another host
//   <name>-tui      the core and the terminal view
//   <name>-native   the core and the native view
//
// while <name> stays the core and the browser view, as it always installed.

type Host = "tui" | "native"

export interface MultiHostPiece {
	readonly title: string
	/** the host-free Model, messages and update; none for a stateless piece */
	readonly core?: string
	readonly views: Readonly<Partial<Record<Host, readonly string[]>>>
	/** the core's props schema, by its export name, so a host that skips a prop has to say so */
	readonly props?: string
	/** props a host's view doesn't use yet, with why */
	readonly skips?: Readonly<Partial<Record<Host, Readonly<Record<string, string>>>>>
}

export const hostTitles: Readonly<Record<Host, string>> = { tui: "terminal", native: "native" }

export const multiHost: Readonly<Record<string, MultiHostPiece>> = {
	"command-menu": {
		title: "Command Menu",
		core: "src/CommandMenu.core.ts",
		views: { tui: ["src/tui/CommandMenu.ts"], native: ["src/native/CommandMenu.ts"] },
		props: "CommandMenuProps",
		skips: {
			native: {
				shortcut: "a phone has no hardware keyboard for Mod+K",
				agentId: "agents reach the browser's menu; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
			},
		},
	},
	inbox: {
		title: "Inbox",
		core: "src/Inbox.core.ts",
		views: { tui: ["src/tui/Inbox.ts"], native: ["src/native/Inbox.ts"] },
		props: "InboxProps",
		skips: {
			native: {
				agentId: "agents reach the browser's inbox; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
				snoozeChoices: "snoozing waits for a native menu",
				loading: "placeholder rows wait for a native skeleton",
				density: "rows are touch-sized on a phone",
				pageKeys: "a phone has no page keys; the inbox's own keys work where it has focus",
			},
		},
	},
	composer: {
		title: "Composer",
		core: "src/Composer.core.ts",
		views: { tui: ["src/tui/Composer.ts", "src/tui/Conversation.ts"], native: ["src/native/Composer.ts"] },
		props: "ComposerProps",
		skips: {
			native: {
				agentId: "agents reach the browser's composer; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
				dropAnywhere: "a phone has no drag and drop of files",
				editLast: "a phone has no Up key",
				hints: "a phone has no keys to hint",
				send: "Return starts a new line on a phone; the Send button sends",
				initialDraft: "the core reads it as the field mounts, and takes a later one until something is typed",
				returned: "the core puts each new one ahead of what's typed, as on the web",
				focusRequest: "it puts the caret back after the browser's edit box closes; a phone opens an edit from the message's sheet",
				outcome: "the core settles it; the view shows the refusal the model keeps",
				keepsSending: "the browser's composer hears whether it is online; a phone has no connectivity signal in the kit yet, so a send goes out whatever the connection is",
				draftKey: "the core reads and keeps the draft itself, where a KeptDrafts store is provided; a phone brings none, so nothing is kept and nothing fails",
			},
		},
	},
	"email-sign-in": {
		title: "Email Sign-In",
		core: "src/EmailSignIn.core.ts",
		views: { native: ["src/native/EmailSignIn.ts"] },
		props: "EmailSignInProps",
		skips: { native: { email: "the core starts the email field with it" } },
	},
	teams: {
		title: "Teams",
		core: "src/Teams.core.ts",
		views: { native: ["src/native/Teams.ts"] },
		props: "TeamsProps",
		skips: { native: { agentId: "agents reach the browser's list; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship" } },
	},
	"account-menu": {
		title: "Account Menu",
		core: "src/AccountMenu.core.ts",
		views: { native: ["src/native/AccountMenu.ts"] },
		props: "AccountMenuProps",
		skips: { native: {
			side: "the menu opens as a sheet from the bottom",
			agentId: "agents reach the browser's menu; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
		} },
	},
	members: {
		title: "Members",
		core: "src/Members.core.ts",
		views: { native: ["src/native/Members.ts"] },
		props: "MembersProps",
		skips: { native: { agentId: "agents reach the browser's list; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship" } },
	},
	appearance: { title: "Appearance", core: "src/Appearance.core.ts", views: { native: ["src/native/Appearance.ts"] }, props: "AppearanceProps" },
	reactions: { title: "Reactions", views: { native: ["src/native/Reactions.ts"] } },
	messaging: { title: "Messaging", views: { native: ["src/native/Messaging.ts"] } },
	"read-receipts": { title: "Read Receipts", views: { native: ["src/native/ReadReceipts.ts"] } },
	"viewing-now": { title: "Viewing Now", views: { native: ["src/native/ViewingNow.ts"] } },
	board: {
		title: "Board",
		core: "src/Board.core.ts",
		views: { native: ["src/native/Board.ts"] },
		props: "BoardProps",
		skips: {
			native: {
				agentId: "agents reach the browser's board; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
				quickAdd: "the + asks the app for a record; a phone has no inline title field yet",
				selectable: "a long press picks a card up to move it, not to select it",
				actions: "bulk actions wait for selection on a phone",
				peek: "a quick-look card over the board is the browser's; a tap on a phone opens the record",
			},
		},
	},
	calendar: {
		title: "Calendar",
		core: "src/Calendar.core.ts",
		views: { native: ["src/native/Calendar.ts"] },
		props: "CalendarProps",
		skips: {
			native: {
				agentId: "agents reach the browser's calendar; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
				links: "a phone has no URLs to print; the arrows ask with RequestedMonth",
				perDay: "a day shows dots, and the picked day lists every record",
				density: "a phone's month has one size of day",
			},
		},
	},
	"time-grid": { title: "Time Grid", views: { native: ["src/native/TimeGrid.ts"] } },
	conversation: {
		title: "Conversation",
		core: "src/Conversation.core.ts",
		views: { native: ["src/native/Conversation.ts"] },
		props: "ConversationViewProps",
		skips: {
			native: {
				agentId: "agents reach the browser's conversation; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
				runnable: "a phone shows code as text, with nothing to run it in",
			},
		},
	},
	channel: {
		title: "Channel",
		core: "src/Channel.core.ts",
		views: { native: ["src/native/Channel.ts", "src/native/MessageCards.ts"] },
		props: "ChannelProps",
		skips: {
			native: {
				agentId: "agents reach the browser's channel; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
				editRequest: "Up in an empty composer opens an edit; a phone has no Up key, and Edit sits in the message's sheet",
				maxHeight: "a phone's screen sizes the timeline",
				customEmoji: "a phone shows a custom emoji as its :name: for now: the native message text and reaction chips draw no inline pictures yet",
			},
		},
	},
	comments: {
		title: "Comments",
		core: "src/Comments.core.ts",
		views: { native: ["src/native/Comments.ts", "src/native/CommentEditor.ts"] },
		props: "CommentsProps",
		skips: {
			native: {
				agentId: "agents reach the browser's comments; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
				mac: "a phone has no keycaps to draw",
			},
		},
	},
	button: { title: "Button", views: { native: ["src/native/Button.ts"] } },
	input: { title: "Text Field", views: { native: ["src/native/TextField.ts"] } },
	switch: { title: "Switch", views: { native: ["src/native/Switch.ts"] } },
	themes: { title: "Themes", views: { native: ["src/native/Theme.ts"] } },
	sheet: { title: "Sheet", views: { native: ["src/native/Sheet.ts"] } },
	badge: { title: "Badge", views: { native: ["src/native/Badge.ts"] } },
	status: { title: "Status", views: { native: ["src/native/StatusBadge.ts"] } },
	separator: { title: "Separator", views: { native: ["src/native/Separator.ts"] } },
	"count-badge": { title: "Count Badge", views: { native: ["src/native/CountBadge.ts"] } },
	"sla-badge": { title: "SLA Badge", views: { native: ["src/native/SlaBadge.ts"] } },
	"favorite-button": { title: "Favorite Button", views: { native: ["src/native/FavoriteButton.ts"] } },
	"draft-list": { title: "Draft List", views: { native: ["src/native/DraftList.ts"] } },
	"trash-list": { title: "Trash List", views: { native: ["src/native/TrashList.ts"] } },
	"inline-create": { title: "Inline Create", core: "src/InlineCreate.core.ts", views: { native: ["src/native/InlineCreate.ts"] }, props: "InlineCreateProps", skips: { native: { values: "read through the core's valuesOf", outcomes: "read through the core's refusal", open: "read through the core's isOpen" } } },
	"save-conflict": { title: "Save Conflict", views: { native: ["src/native/SaveConflict.ts"] } },
	"triage-actions": {
		title: "Triage Actions",
		core: "src/TriageActions.core.ts",
		views: { native: ["src/native/TriageActions.ts"] },
		props: "TriageActionsProps",
		skips: { native: { shortcuts: "a phone has no page keys; each decision is a button", values: "read through the core's acceptValues" } },
	},
	"snooze-picker": { title: "Snooze Picker", views: { native: ["src/native/SnoozePicker.ts"] } },
	"sidebar-customizer": { title: "Sidebar Customizer", views: { native: ["src/native/SidebarCustomizer.ts"] } },
	"customer-requests": { title: "Customer Requests", views: { native: ["src/native/CustomerRequests.ts"] } },
	"release-pipeline": { title: "Release Pipeline", views: { native: ["src/native/ReleasePipeline.ts"] } },
	"goal-tree": { title: "Goal Tree", views: { native: ["src/native/GoalTree.ts"] } },
	cycles: { title: "Cycles", views: { native: ["src/native/Cycles.ts"] } },
	"team-pace": { title: "Team Pace", views: { native: ["src/native/TeamPace.ts"] } },
	"period-digest": { title: "Period Digest", views: { native: ["src/native/PeriodDigest.ts"] } },
	thumbs: { title: "Thumbs", views: { native: ["src/native/Thumbs.ts"] } },
	handoff: { title: "Handoff", core: "src/Handoff.core.ts", views: { native: ["src/native/Handoff.ts"] }, props: "HandoffProps", skips: { native: { outcome: "read through the core's handing and handRefusal" } } },
	"similar-list": { title: "Similar List", views: { native: ["src/native/SimilarList.ts"] } },
	"audit-log": { title: "Audit Log", views: { native: ["src/native/AuditLog.ts"] } },
	toggle: { title: "Toggle", views: { native: ["src/native/Toggle.ts"] } },
	"toggle-group": { title: "Toggle Group", views: { native: ["src/native/ToggleGroup.ts"] } },
	"segmented-control": { title: "Segmented Control", views: { native: ["src/native/SegmentedControl.ts"] } },
	"radio-group": { title: "Radio Group", views: { native: ["src/native/RadioGroup.ts"] } },
	checkbox: { title: "Checkbox", views: { native: ["src/native/Checkbox.ts"] } },
	"checkbox-group": { title: "Checkbox Group", views: { native: ["src/native/CheckboxGroup.ts"] } },
	"number-input": { title: "Number Input", views: { native: ["src/native/NumberInput.ts"] } },
	"one-time-code": { title: "One-Time Code", views: { native: ["src/native/OneTimeCode.ts"] } },
	slider: { title: "Slider", views: { native: ["src/native/Slider.ts"] } },
	"tag-input": {
		title: "Tag Input",
		core: "src/TagInput.core.ts",
		views: { native: ["src/native/TagInput.ts"] },
		props: "TagInputProps",
		skips: { native: { name: "a phone has no form to submit the tags in" } },
	},
	avatar: { title: "Avatar", views: { native: ["src/native/Avatar.ts"] } },
	"persona-avatar": { title: "Persona Avatar", views: { native: ["src/native/Persona.ts"] } },
	"code-block": { title: "Code Block", core: "src/CodeBlock.core.ts", views: { native: ["src/native/CodeBlock.ts"] }, props: "CodeBlockProps", skips: { native: { code: "read through the core's shownCode", tab: "read through the core's shownCode" } } },
	"copy-button": { title: "Copy Button", core: "src/CopyButton.core.ts", views: { native: ["src/native/CopyButton.ts"] }, props: "CopyButtonProps", skips: { native: { value: "the core copies it; the button never shows it" } } },
	"copy-actions": { title: "Copy Actions", core: "src/CopyActions.core.ts", views: { native: ["src/native/CopyActions.ts"] }, props: "CopyActionsProps" },
	"date-range-picker": { title: "Date Range Picker", core: "src/DateRangePicker.core.ts", views: { native: ["src/native/DateRangePicker.ts"] }, props: "DateRangePickerProps", skips: { native: { id: "the browser's element id; a phone names it by its label" } } },
	"activity-feed": { title: "Activity Feed", core: "src/Activity.core.ts", views: { native: ["src/native/Activity.ts"] }, props: "ActivityProps", skips: { native: { agentId: "agents reach the browser's feed; a phone has no WebMCP" } } },
	call: {
		title: "Call",
		core: "src/Call.core.ts",
		views: { native: ["src/native/Call.ts"] },
		props: "CallProps",
		skips: {
			native: {
				agentId: "agents reach the browser's call; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
			},
		},
	},
	"call-ring": { title: "Call Ring", core: "src/CallRing.core.ts", views: { native: ["src/native/CallRing.ts"] }, props: "CallRingProps" },
	"workflow-form": { title: "Workflow Form", core: "src/WorkflowForm.core.ts", views: { native: ["src/native/WorkflowForm.ts"] }, props: "WorkflowFormProps" },
	"workflow-editor": { title: "Workflow Editor", core: "src/WorkflowEditor.core.ts", views: { native: ["src/native/WorkflowEditor.ts"] }, props: "WorkflowEditorProps" },
	"avatar-group": { title: "Avatar Group", core: "src/AvatarGroup.core.ts", views: { native: ["src/native/AvatarGroup.ts"] }, props: "AvatarGroupProps" },
	chip: { title: "Chip", views: { native: ["src/native/Chip.ts"] } },
	accordion: { title: "Accordion", views: { native: ["src/native/Accordion.ts"] } },
	"review-summary": { title: "Review Summary", views: { native: ["src/native/ReviewSummary.ts"] } },
	"permission-sheet": { title: "Permission Sheet", views: { native: ["src/native/PermissionSheet.ts"] } },
	"deliverable-viewer": { title: "Deliverable Viewer", views: { native: ["src/native/Deliverable.ts"] } },
	"work-rail": { title: "Work Rail", views: { native: ["src/native/WorkRail.ts"] } },
	"plugin-menu": { title: "Plugin Menu", views: { native: ["src/native/PluginMenu.ts"] } },
	"mode-picker": { title: "Mode Picker", views: { native: ["src/native/ModePicker.ts"] } },
	"agent-picker": { title: "Agent Picker", views: { native: ["src/native/AgentPicker.ts"] } },
	"environment-picker": { title: "Environment Picker", views: { native: ["src/native/EnvironmentPicker.ts"] } },
	"setting-card": { title: "Setting Card", views: { native: ["src/native/SettingCard.ts"] } },
	"artifact-tabs": { title: "Artifact Tabs", views: { native: ["src/native/ArtifactTabs.ts"] } },
	"review-queue": { title: "Review Queue", views: { native: ["src/native/ReviewQueue.ts"] } },
	"pull-request-overview": { title: "Pull Request Overview", views: { native: ["src/native/PullRequestOverview.ts"] } },
	"changes-toolbar": { title: "Changes Toolbar", views: { native: ["src/native/ChangesToolbar.ts"] } },
	"diff-stat": { title: "Diff Stat", views: { native: ["src/native/DiffStat.ts"] } },
	"workspace-list": {
		title: "Workspace List", core: "src/WorkspaceList.core.ts", views: { native: ["src/native/WorkspaceList.ts"] }, props: "WorkspaceListProps",
		skips: { native: { newShortcut: "a phone has no key to start a workspace", agentId: "agents read the browser's list" } },
	},
	skeleton: { title: "Skeleton", views: { native: ["src/native/Skeleton.ts"] } },
	progress: { title: "Progress", views: { native: ["src/native/Progress.ts"] } },
	meter: { title: "Meter", views: { native: ["src/native/Meter.ts"] } },
	stat: { title: "Stat", views: { native: ["src/native/StatTile.ts"] } },
	citations: { title: "Citations", views: { native: ["src/native/Cite.ts"] } },
	"streaming-text": { title: "Streaming Text", views: { native: ["src/native/Stream.ts"] } },
	"bar-list": { title: "Bar List", views: { native: ["src/native/BarList.ts"] } },
	stepper: { title: "Stepper", views: { native: ["src/native/Stepper.ts"] } },
	"color-dot": { title: "Color Dot", views: { native: ["src/native/ColorDot.ts"] } },
	"fact-grid": { title: "Fact Grid", views: { native: ["src/native/FactGrid.ts"] } },
	fields: { title: "Fields", views: { native: ["src/native/Fields.ts"] } },
	alert: { title: "Alert", views: { native: ["src/native/Callout.ts"] } },
	"empty-state": { title: "Empty State", views: { native: ["src/native/EmptyState.ts"] } },
	"query-view": { title: "Query View", views: { native: ["src/native/QueryView.ts"] } },
	dialog: { title: "Dialog", views: { native: ["src/native/Dialog.ts"] } },
	menu: {
		title: "Menu",
		core: "src/Menu.core.ts",
		views: { native: ["src/native/Menu.ts"] },
		props: "MenuProps",
		skips: {
			native: {
				align: "the menu opens as a sheet from the bottom, not beside its button",
				side: "the menu opens as a sheet from the bottom, not beside its button",
				tabbable: "a phone has no Tab order",
				split: "a phone has no split button; its alternatives are rows in a sheet",
			},
		},
	},
	"context-menu": { title: "Context Menu", views: { native: ["src/native/ContextMenu.ts"] } },
	toast: { title: "Toast", views: { native: ["src/native/Toast.ts"] } },
	popover: { title: "Popover", views: { native: ["src/native/Popover.ts"] } },
	glyphs: { title: "Glyphs", views: { native: ["src/native/Glyph.ts"] } },
	combobox: {
		title: "Combobox",
		core: "src/Picker.core.ts",
		views: { native: ["src/native/Picker.ts"] },
		props: "ComboboxProps",
		skips: {
			native: {
				agentId: "agents reach the browser's picker; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
				agent: "agents reach the browser's picker; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
			},
		},
	},
	gallery: {
		title: "Gallery",
		core: "src/Gallery.core.ts",
		views: { native: ["src/native/Gallery.ts"] },
		props: "GalleryProps",
		skips: { native: { agentId: "agents reach the browser's gallery; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship" } },
	},
	"inline-database": {
		title: "Inline Database",
		core: "src/InlineDatabase.core.ts",
		views: { native: ["src/native/InlineDatabase.ts"] },
		props: "InlineDatabaseProps",
	},
	"event-triggers": {
		title: "Event Triggers",
		core: "src/EventTriggers.core.ts",
		views: { native: ["src/native/EventTriggers.ts"] },
		props: "EventTriggersProps",
	},
	"client-grants": {
		title: "Client Grants",
		core: "src/ClientGrants.core.ts",
		views: { native: ["src/native/ClientGrants.ts"] },
		props: "ClientGrantsProps",
	},
	"branch-rules": {
		title: "Branch Rules",
		core: "src/BranchRules.core.ts",
		views: { native: ["src/native/BranchRules.ts"] },
		props: "BranchRulesProps",
	},
	"run-policy": {
		title: "Run Policy",
		core: "src/RunPolicy.core.ts",
		views: { native: ["src/native/RunPolicy.ts"] },
		props: "RunPolicyProps",
	},
	"replay-input": {
		title: "Replay Input",
		core: "src/ReplayInput.core.ts",
		views: { native: ["src/native/ReplayInput.ts"] },
		props: "ReplayInputProps",
	},
	"sample-email": {
		title: "Sample Email",
		core: "src/SampleEmail.core.ts",
		views: { native: ["src/native/SampleEmail.ts"] },
		props: "SampleEmailProps",
	},
	"workspace-map": {
		title: "Workspace Map",
		core: "src/WorkspaceMap.core.ts",
		views: { native: ["src/native/WorkspaceMap.ts"] },
		props: "WorkspaceMapProps",
	},
	"held-runs": {
		title: "Held Runs",
		core: "src/HeldRuns.core.ts",
		views: { native: ["src/native/HeldRuns.ts"] },
		props: "HeldRunsProps",
	},
	"trigger-address": {
		title: "Trigger Address",
		core: "src/TriggerAddress.core.ts",
		views: { native: ["src/native/TriggerAddress.ts"] },
		props: "TriggerAddressProps",
	},
	"step-panel": {
		title: "Step Panel",
		core: "src/StepPanel.core.ts",
		views: { native: ["src/native/StepPanel.ts"] },
		props: "StepPanelProps",
		skips: {
			native: {
				agentId: "agents work in the browser's view, which registers it",
				autoFocus: "a phone opens the keyboard only when the person taps a field",
			},
		},
	},
	connections: {
		title: "Connections",
		core: "src/Connect.core.ts",
		views: { native: ["src/native/Connect.ts"] },
		props: "ConnectorCatalogProps",
		skips: { native: { agentId: "agents work in the browser's view, which registers it" } },
	},
	"record-chart": {
		title: "Record Chart",
		core: "src/RecordChart.core.ts",
		views: { native: ["src/native/RecordChart.ts"] },
		props: "RecordChartProps",
	},
	"description-list": { title: "Description List", views: { native: ["src/native/DescriptionList.ts"] } },
	settings: { title: "Settings", views: { native: ["src/native/Settings.ts", "src/native/SettingsDialog.ts"] } },
	"setting-list": {
		title: "Setting List",
		core: "src/SettingList.core.ts",
		views: { native: ["src/native/SettingList.ts"] },
		props: "SettingListProps",
		skips: { native: { agentId: "agents reach the browser's list; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship" } },
	},
	"weekly-hours": { title: "Weekly Hours", views: { native: ["src/native/WeeklyHours.ts"] } },
	"swipe-list": { title: "Swipe List", core: "src/SwipeList.core.ts", views: { native: ["src/native/SwipeList.ts"] }, props: "SwipeListProps" },
	"activity-inbox": {
		title: "Activity Inbox",
		core: "src/ActivityInbox.core.ts",
		views: { native: ["src/native/ActivityInbox.ts"] },
		props: "ActivityInboxProps",
		skips: { native: { agentId: "agents reach the browser's inbox; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship" } },
	},
	"changed-files": {
		title: "Changed Files",
		core: "src/ChangeSummary.core.ts",
		views: { native: ["src/native/ChangeSummary.ts"] },
		props: "ChangeSummaryProps",
		skips: { native: { id: "the core puts it in the events", agentId: "agents reach the browser's card; a phone has no WebMCP" } },
	},
	terminal: { title: "Terminal", views: { native: ["src/native/Terminal.ts"] } },
	"turn-footer": { title: "Turn Footer", views: { native: ["src/native/TurnFooter.ts"] } },
	"chat-find": { title: "Chat Find", views: { native: ["src/native/ChatFind.ts"] } },
	"conversation-viewport": { title: "Conversation Viewport", views: { native: ["src/native/ConversationViewport.ts"] } },
	"ci-checks": {
		title: "CI Checks",
		core: "src/Checks.core.ts",
		views: { native: ["src/native/Checks.ts"] },
		props: "ChecksProps",
		skips: { native: { id: "the core puts it in the events", agentId: "agents reach the browser's checks; a phone has no WebMCP" } },
	},
	"tool-call-group": {
		title: "Tool Call Group",
		core: "src/ToolCallGroup.core.ts",
		views: { native: ["src/native/ToolCallGroup.ts"] },
		props: "ToolCallGroupProps",
		skips: { native: { id: "keys the group; a phone has no WebMCP to name it for", agentId: "agents reach the browser's group; a phone has no WebMCP" } },
	},
	"code-review": {
		title: "Code Review",
		core: "src/DiffReview.core.ts",
		views: { native: ["src/native/DiffReview.ts"] },
		props: "DiffReviewProps",
		skips: { native: { id: "the core puts it in the events", layout: "a phone has room for one column, so it always shows the change unified", agentId: "agents reach the browser's review; a phone has no WebMCP" } },
	},
	"plan-review": {
		title: "Plan Review",
		core: "src/PlanReview.core.ts",
		views: { native: ["src/native/PlanReview.ts"] },
		props: "PlanReviewProps",
		skips: { native: { id: "the core puts it in the events", agentId: "agents reach the browser's plan; a phone has no WebMCP" } },
	},
	checkpoints: { title: "Checkpoints", core: "src/Checkpoints.core.ts", views: { native: ["src/native/Checkpoints.ts"] }, props: "CheckpointsProps", skips: { native: { id: "the core puts it in the events" } } },
	"background-tasks": { title: "Background Tasks", core: "src/BackgroundTasks.core.ts", views: { native: ["src/native/BackgroundTasks.ts"] }, props: "BackgroundTasksProps", skips: { native: { selected: "the core picks the shown task (shownTask)", can: "the core says where Stop shows (showsStop)", outcome: "a Stop on its way, or refused, is the core's rule (stopping, stopRefusal)" } } },
	approval: {
		title: "Approval",
		core: "src/Approval.core.ts",
		views: { native: ["src/native/Approval.ts"] },
		props: "ApprovalProps",
		skips: {
			native: {
				digest: "agents answer by digest in the browser; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
				mac: "a phone has no hardware keyboard, so no keycaps",
				listed: "it hides keycaps until a card has focus; a phone has no keycaps",
			},
		},
	},
	"agent-settings": {
		title: "Agent Settings",
		core: "src/AgentEditor.core.ts",
		views: { native: ["src/native/AgentEditor.ts"] },
		props: "AgentEditorProps",
		skips: { native: { agentId: "agents reach the browser's settings; a phone has no WebMCP" } },
	},
	"agent-list": { title: "Agent List", views: { native: ["src/native/AgentList.ts"] } },
	"conversation-list": { title: "Conversation List", core: "src/chat/ConversationList.core.ts", views: { native: ["src/native/ConversationList.ts"] } },
	"run-history": {
		title: "Run History",
		core: "src/Runs.core.ts",
		views: { native: ["src/native/RunHistory.ts"] },
		props: "RunHistoryProps",
		skips: { native: { agentId: "agents reach the browser's run history; a phone has no WebMCP" } },
	},
	skills: {
		title: "Skills",
		core: "src/Skills.core.ts",
		views: { native: ["src/native/Skills.ts"] },
		props: "SkillLibraryProps",
		skips: { native: {
			scopes: "picking a scope stays in the browser; a phone shows the scope it's given",
			scope: "picking a scope stays in the browser; a phone shows the scope it's given",
			agentId: "agents reach the browser's library; a phone has no WebMCP",
		} },
	},
	computer: {
		title: "Computer",
		core: "src/Computer.core.ts",
		views: { native: ["src/native/Computer.ts"] },
		props: "ComputerViewProps",
		skips: { native: {
			href: "a phone already shows the screen full width; there's no larger window to open",
			agentId: "agents reach the browser's computer; a phone has no WebMCP",
		} },
	},
	memory: {
		title: "Memory",
		core: "src/Memory.core.ts",
		views: { native: ["src/native/Memory.ts"] },
		props: "MemoryViewerProps",
		skips: { native: {
			resetScope: "read through the core's resetCount and canReset",
			outcome: "the core settles the open correction from it",
			agentId: "agents reach the browser's memory; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
		} },
	},
	sharing: {
		title: "Sharing",
		core: "src/Share.core.ts",
		views: { native: ["src/native/Share.ts"] },
		props: "ShareProps",
		skips: {
			native: {
				agentId: "agents reach the browser's sharing; a phone has no WebMCP",
				maxRole: "the core's roleProblem reads it, and the phone offers only the roles it allows",
				keepOne: "the core's removeProblem and changeProblem read it",
				candidates: "the core's suggestionsFor reads it",
				can: "the core's canManage reads it",
			},
		},
	},
	"public-link": { title: "Public Link", core: "src/PublicLink.core.ts", views: { native: ["src/native/PublicLink.ts"] }, props: "PublicLinkProps" },
	"access-request": { title: "Access Request", core: "src/AccessRequest.core.ts", views: { native: ["src/native/AccessRequest.ts"] }, props: "AccessRequestProps" },
	"form-builder": { title: "Form Builder", core: "src/FormBuilder.core.ts", views: { native: ["src/native/FormBuilder.ts"] }, props: "FormBuilderProps" },
	"notification-matrix": {
		title: "Notification Matrix", core: "src/NotificationMatrix.core.ts", views: { native: ["src/native/NotificationMatrix.ts"] }, props: "NotificationMatrixProps",
		skips: { native: { value: "the core seeds its boxes from it, and the view draws the core's", cadence: "the core seeds how often from it, and the view draws the core's" } },
	},
	question: { title: "Question", core: "src/Ask.core.ts", views: { native: ["src/native/Ask.ts"] }, props: "AskProps" },
	"record-links": { title: "Record Links", core: "src/RecordLinks.core.ts", views: { native: ["src/native/RecordLinks.ts"] }, props: "RecordLinksProps" },
	"record-files": { title: "Record Files", core: "src/RecordFiles.core.ts", views: { native: ["src/native/RecordFiles.ts"] }, props: "RecordFilesProps", skips: { native: { accept: "the core checks each file against it", locale: "the core words its refusals in it" } } },
	"channel-browser": { title: "Channel Browser", core: "src/ChannelBrowser.core.ts", views: { native: ["src/native/ChannelBrowser.ts"] }, props: "ChannelBrowserProps" },
	delegation: { title: "Delegation", core: "src/Delegation.core.ts", views: { native: ["src/native/Delegation.ts"] }, props: "DelegationProps" },
	suggestions: {
		title: "Suggestions",
		core: "src/Suggest.core.ts",
		views: { native: ["src/native/Suggest.ts"] },
		props: "SuggestProps",
		skips: { native: { agentId: "agents reach the browser's suggestion; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship" } },
	},
	usage: {
		title: "Usage",
		core: "src/Usage.core.ts",
		views: { native: ["src/native/Usage.ts"] },
		props: "UsageLimitProps",
		skips: {
			native: {
				scope: "UsageMeter(h, props) draws it", period: "UsageMeter(h, props) draws it", held: "UsageMeter(h, props) draws it",
				warnAt: "UsageMeter(h, props) draws it", resets: "UsageMeter(h, props) draws it", atLimit: "UsageMeter(h, props) draws it",
				min: "the core's limitProblem(props) checks a new limit against it", max: "the core's limitProblem(props) checks a new limit against it", step: "the core's limitProblem(props) checks a new limit against it",
			},
		},
	},
	"ai-draft": {
		title: "AI Draft",
		core: "src/AiDraft.core.ts",
		views: { native: ["src/native/AiDraft.ts"] },
		props: "AiDraftProps",
		skips: { native: { choice: "the core's choiceOf(props) reads it", max: "a phone's text field takes no limit; the app refuses a draft past it" } },
	},
	"ai-inputs": {
		title: "AI Inputs",
		core: "src/AiInputs.core.ts",
		views: { native: ["src/native/AiInputs.ts"] },
		props: "AiInputsProps",
	},
	"inline-ai": {
		title: "Inline AI",
		core: "src/InlineAi.core.ts",
		views: { native: ["src/native/InlineAi.ts"] },
		props: "InlineAiProps",
		skips: {
			native: {
				agentId: "agents reach the browser's prompt; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
				prompt: "the core sends it again on Try again and Generate",
				can: "the core's allowed(props) reads it",
				locale: "generatedText(props) formats the time with it",
				timeZone: "generatedText(props) formats the time with it",
				attribution: "a phone marks an AI value with the spark; the byline is the browser's",
			},
		},
	},
	"suggested-edits": {
		title: "Suggested Edits",
		core: "src/SuggestedEdits.core.ts",
		views: { native: ["src/native/SuggestedEdits.ts"] },
		props: "SuggestedEditsProps",
		skips: { native: { can: "the core's canReview(props) reads it" } },
	},
	"tree-view": { title: "Tree View", core: "src/TreeView.core.ts", views: { native: ["src/native/TreeView.ts"] }, props: "TreeViewProps" },
	"search-list": {
		title: "Search List",
		core: "src/SearchList.core.ts",
		views: { native: ["src/native/SearchList.ts"] },
		props: "SearchListProps",
		skips: { native: { agentId: "agents reach the browser's list; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship" } },
	},
	"app-frame": { title: "App Frame", views: { native: ["src/native/AppFrame.ts", "src/native/LargeTitle.ts", "src/native/BarActions.ts"] } },
	"app-shell": { title: "App Shell", views: { native: ["src/native/AppShell.ts"] } },
	"record-detail": {
		title: "Record Detail",
		core: "src/Detail.core.ts",
		views: { native: ["src/native/Detail.ts"] },
		props: "DetailProps",
		skips: {
			native: {
				agentId: "agents reach the browser's page; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
				shortcuts: "a phone has no hardware keyboard",
				undoToast: "a phone undoes by editing again; no undo yet",
				showLocks: "a locked field says why to a screen reader; no lock mark yet",
				undoKeys: "it turns off the page's Ctrl+Z; a phone has no hardware keyboard",
			},
		},
	},
	sidebar: {
		title: "Sidebar",
		core: "src/Nav.core.ts",
		views: { native: ["src/native/Nav.ts"] },
		props: "NavProps",
		skips: { native: { agentId: "agents reach the browser's sidebar; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship" } },
	},
	"record-list": {
		title: "Record List",
		core: "src/RecordList.core.ts",
		views: { native: ["src/native/RecordList.ts"] },
		props: "RecordListProps",
		skips: {
			native: {
				agentId: "agents reach the browser's list; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
				reorderable: "rows move by drag in the browser; a phone reorders on its own screen for now",
				peek: "a quick-look card over the list is the browser's; a tap on a phone opens the record",
				peekButton: "a phone has no peek, so no button for it",
				idAfter: "a phone's row puts the id beside the title, not in a column",
				totals: "the core's layoutOf puts each total on its group, and the phone's header reads it there",
				pageKeys: "a phone has no page keys; the list's own keys work where the list has focus",
			},
		},
	},
	timeline: {
		title: "Timeline",
		core: "src/Timeline.core.ts",
		views: { native: ["src/native/Timeline.ts"] },
		props: "TimelineProps",
		skips: {
			native: {
				agentId: "agents reach the browser's timeline; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
				bar: "a phone's bar is too short for marks; the row shows the colorBy glyph",
			},
		},
	},
	"form-view": {
		title: "Form View",
		core: "src/FormView.core.ts",
		views: { native: ["src/native/FormView.ts"] },
		props: "FormViewProps",
		skips: {
			native: {
				agentId: "agents fill forms in the browser",
				records: "a form asks for a new record; it doesn't show the others",
				label: "the title comes from formOf(props), which falls back to it",
				fields: "the questions come from questionsOf(props, model)",
				view: "the questions and the title come from formOf(props)",
				locale: "the phone formats in the device's locale",
			},
		},
	},
	routines: {
		title: "Routines",
		core: "src/ScheduledTasks.core.ts",
		views: { native: ["src/native/ScheduleForm.ts"] },
		props: "ScheduleFormProps",
		skips: { native: { initial: "the core reads it once as the form mounts; the view draws what the form holds" } },
	},
	search: {
		title: "Search",
		core: "src/Search.core.ts",
		views: { native: ["src/native/Search.ts"] },
		props: "SearchProps",
		skips: { native: { agentId: "agents reach the browser's search; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship" } },
	},
	"field-editor": {
		title: "Field Editor",
		core: "src/FieldEditor.core.ts",
		views: { native: ["src/native/FieldEditor.ts"] },
		props: "FieldEditorProps",
		skips: {
			native: {
				agentId: "agents reach the browser's editor; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
				outcome: "the shared logic settles a save from it; the sheet draws the busy state and the refusal from the model",
				inline: "a phone always edits a field in a sheet",
			},
		},
	},
	"view-toolbar": {
		title: "View Toolbar",
		core: "src/ViewToolbar.core.ts",
		views: { native: ["src/native/ViewToolbar.ts", "src/native/ViewMark.ts"] },
		props: "ViewToolbarProps",
		skips: {
			native: {
				agentId: "agents reach the browser's toolbar; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
				outcome: "a phone's name sheet closes as it asks for the new view, so it has no pending state to settle",
				display: "a phone always gathers the layout, grouping, order and fields in one sheet",
			},
		},
	},
	"version-history": { title: "Version History", core: "src/canvas/VersionHistory.core.ts", views: { native: ["src/native/canvas/VersionHistory.ts"] } },
	"file-library": { title: "File Library", core: "src/canvas/FileLibrary.core.ts", views: { native: ["src/native/canvas/FileLibrary.ts"] }, props: "FileLibraryProps" },
	"layer-tree": {
		title: "Layer Tree",
		core: "src/canvas/LayerTree.core.ts",
		views: { native: ["src/native/canvas/LayerTree.ts"] },
		props: "LayerTreeProps",
		skips: { native: { agentId: "agents reach the browser's layers; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship" } },
	},
	canvas: {
		title: "Canvas",
		core: "src/canvas/Viewport.core.ts",
		views: { native: ["src/native/canvas/Viewport.ts", "src/native/canvas/Toolbar.ts", "src/native/canvas/TextBar.ts", "src/native/canvas/LostWords.ts"] },
		props: "CanvasViewportProps",
		skips: {
			native: {
				agentId: "agents reach the browser's canvas; a phone has no WebMCP, and a relay over NativeHttpClient needs a server the kit doesn't ship",
				background: "the canvas is plain on a phone; dots wait for a native pattern",
				minimap: "a phone has no room for a minimap",
				rulers: "a phone has no room for rulers; guides set in the browser still draw and snap",
				generating: "frames an agent is drawing are outlined in the browser for now",
				uploads: "pictures are dropped and pasted in the browser; a phone pastes layers and SVG, not files",
			},
		},
	},
	lightbox: { title: "Lightbox", core: "src/Lightbox.core.ts", views: { native: ["src/native/Lightbox.ts"] }, props: "LightboxProps" },
	"property-pickers": {
		title: "Property Pickers",
		core: "src/PropertyPickers.core.ts",
		views: { native: ["src/native/PropertyPickers.ts"] },
		props: "PropertyPickersProps",
		skips: { native: { shortcuts: "a phone has no keys to open a field with" } },
	},
	"date-picker": {
		title: "Date Picker",
		core: "src/DatePicker.core.ts",
		views: { native: ["src/native/DatePicker.ts"] },
		props: "DatePickerProps",
		skips: { native: { id: "a form's ids mean nothing on a phone; the label names the field", name: "a phone has no form to submit the day in", months: "a phone has room for one month; the next is a swipe away" } },
	},
	"time-picker": {
		title: "Time Picker",
		core: "src/TimePicker.core.ts",
		views: { native: ["src/native/TimePicker.ts"] },
		props: "TimePickerProps",
		skips: { native: { id: "a form's ids mean nothing on a phone; the label names the field", name: "a phone has no form to submit the time in" } },
	},
	editor: {
		title: "Editor",
		core: "src/Editor.core.ts",
		views: { native: ["src/native/Editor.ts"] },
		props: "EditorProps",
		skips: {
			native: {
				agentId: "agents reach the browser's editor; a phone has no WebMCP",
				sync: "each edit comes back whole; acknowledged revisions are for the browser's typing",
				held: "a phone's field has no range to hold highlighted",
				aside: "a phone's field has no range to hold an aside under",
				handles: "a phone picks a block up with a long press, and turns or deletes it from the toolbar",
				blockLink: "copying a link to a block is the browser's block menu",
				syncs: "making blocks a synced block is the browser's block menu",
				comments: "a phone reads and writes comments in the page's comment sheet",
				activeComment: "a phone reads and writes comments in the page's comment sheet",
				pageTitle: "a phone has no arrow keys to move into the title",
				databaseHeights: "a phone's editor is live from its first frame; no still page stands in while it loads",
			},
		},
	},
	tabs: { title: "Tabs", views: { native: ["src/native/Tabs.ts"] } },
	"page-header": { title: "Page Header", views: { native: ["src/native/PageHeader.ts"] } },
	"scroll-area": { title: "Scroll Area", views: { native: ["src/native/ScrollArea.ts"] } },
	"line-chart": { title: "Line Chart", views: { native: ["src/native/Chart.ts"] } },
	"area-chart": { title: "Area Chart", views: { native: ["src/native/Chart.ts"] } },
	"bar-chart": { title: "Bar Chart", views: { native: ["src/native/Chart.ts"] } },
	"combo-chart": { title: "Combo Chart", views: { native: ["src/native/Chart.ts"] } },
	"donut-chart": { title: "Donut Chart", views: { native: ["src/native/PieChart.ts"] } },
	sparkline: { title: "Sparkline", views: { native: ["src/native/Sparkline.ts"] } },
	markdown: { title: "Markdown", views: { native: ["src/native/Prose.ts"] } },
}

/** Pieces only a phone has, installed as `<name>-native`: a name the catalog doesn't use. */
export const nativeOnly: Readonly<Record<string, { readonly title: string; readonly description: string; readonly views: readonly string[]; readonly page?: string }>> = {
	// the browser's settings are cards on a page; a phone's are inset groups on a gray ground
	"grouped-list": {
		title: "Grouped List",
		description: "A settings or profile screen's rows in rounded groups, each a value, a screen to open or an action.",
		views: ["src/native/GroupedList.ts"],
		page: "Only on Effect UI Native. On the web, Settings and Setting List hold the same rows on a page.",
	},
	"tab-bar": {
		title: "Tab Bar",
		description: "An app's main places along the bottom of a phone screen, each an icon over a name, with counts.",
		// switchTab: a press goes to the tab's place the way the system's tab bars do
		views: ["src/native/TabBar.ts", "src/layout/stack.ts"],
		page: "Only on Effect UI Native. On the web, the Sidebar holds an app's main places.",
	},
	// the browser edits a layer with the inspector's many controls; a phone gets one sheet of fields
	properties: {
		title: "Properties",
		description: "A canvas layer's position, size, turn, opacity, radius, gap and fill, to edit on a phone.",
		views: ["src/native/canvas/Properties.ts"],
		page: "Only on Effect UI Native. On the web, the Inspector Controls edit a layer with the inspector's many controls.",
	},
	// a mouse has no pull: the browser reloads with a button
	"pull-to-refresh": {
		title: "Pull to Refresh",
		description: "Pulling a list down from the top to fetch it again, with a spinner until it's back.",
		views: ["src/native/PullToRefresh.ts"],
		// a docs page of its own, saying plainly why the browser has none
		page: "Only on Effect UI Native. A mouse has no pull, so on the web a list reloads with a button.",
	},
	// the browser picks with its own file input: File Field and Dropzone
	"file-picker": {
		title: "File Picker",
		description: "Choose files and photos on a phone, through the app's own pickers, and show what was chosen.",
		views: ["src/native/FilePicker.ts"],
		page: "Only on Effect UI Native. On the web, File Field and Dropzone open the browser's own picker.",
	},
}

/** Blocks with a phone counterpart, keyed by the block's name: each installs as `<block>-native`. */
export const blockNative: Readonly<Record<string, { readonly views: readonly string[] }>> = {
	billing: { views: ["src/native/Billing.ts"] },
	"assistant-panel": { views: ["src/blocks/AssistantPanel.core.ts", "src/native/AssistantPanel.ts"] },
	"api-keys": { views: ["src/blocks/saas/ApiKeys.core.ts", "src/native/ApiKeys.ts"] },
}

/** Files native pieces draw with, installed with each that imports them: the theme, its generated values, the icons, the layout and reading direction, and the Intl polyfills an app entry loads first. */
export const nativeShared = ["src/native/Theme.ts", "src/native/tokens.ts", "src/native/Icon.ts", "src/native/Layout.ts", "src/native/Direction.ts", "src/native/TileRow.ts", "src/native/AccessibilityState.ts", "src/native/polyfills.ts", "src/native/TextLink.ts", "src/native/LargeTitle.ts", "src/native/BarActions.ts", "src/native/EdgeFade.ts", "src/native/Clipboard.ts", "src/native/canvas/Pdf.ts", "src/native/Video.ts", "src/native/Camera.ts"]

/**
 * Pieces that only mean something in a browser, with why. Every other catalog piece gets a native
 * view in time.
 */
export const webOnly: Readonly<Record<string, string>> = {
	"app-setup": "the browser's build setup; native-setup is the phone's",
	"cookie-consent": "an app asks for tracking through the platform, not a banner",
	kbd: "a phone has no hardware keyboard to show keys for",
	"key-hints": "a phone has no hardware keyboard to show keys for",
	"page-keys": "a phone has no hardware keyboard to map",
	"shortcut-editor": "a phone has no hardware keyboard to map",
	menubar: "a phone has no menu bar",
	"hover-card": "a phone has no hover",
	tooltip: "a phone has no hover; the hint belongs in the control's label",
	breadcrumbs: "a phone shows one screen at a time; PageHeader's back button names the screen under it",
	pagination: "a phone scrolls a long list and loads more at the end",
}

/** Folders whose files load only on their host: the browser's "all" item leaves them out. */
export const hostFolders = ["src/tui/", "src/native/"]
