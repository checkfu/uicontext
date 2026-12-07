import { Component } from "effect/ui"
import type { Html } from "effect/ui/html"
import { waitAttrs } from "../stage.ts"

const previews = {
	"activity-feed": Component.lazy("ActivitySection", () => import("./Activity.ts").then((m) => m.ActivitySection)),
	"agent": Component.lazy("AgentSection", () => import("./Agent.ts").then((m) => m.AgentSection)),
	"tool-confirmation": Component.lazy("AgentConfirmSection", () => import("./AgentConfirm.ts").then((m) => m.AgentConfirmSection)),
	"app-shell": Component.lazy("AppShellSection", () => import("./AppShell.ts").then((m) => m.AppShellSection)),
	"artifact": Component.lazy("ArtifactSection", () => import("./Artifact.ts").then((m) => m.ArtifactSection)),
	"audit-log": Component.lazy("AuditSection", () => import("./Audit.ts").then((m) => m.AuditSection)),
	"board": Component.lazy("BoardSection", () => import("./Board.ts").then((m) => m.BoardSection)),
	"flow-diagram": Component.lazy("FlowDiagramSection", () => import("./FlowDiagram.ts").then((m) => m.FlowDiagramSection)),
	"command-menu": Component.lazy("CommandMenuSection", () => import("./CommandMenu.ts").then((m) => m.CommandMenuSection)),
	"comments": Component.lazy("CommentsSection", () => import("./Comments.ts").then((m) => m.CommentsSection)),
	"computer": Component.lazy("ComputerSection", () => import("./Computer.ts").then((m) => m.ComputerSection)),
	connections: Component.lazy("ConnectSection", () => import("./Connect.ts").then((m) => m.ConnectSection)),
	"conversation": Component.lazy("ConversationSection", () => import("./Conversation.ts").then((m) => m.ConversationSection)),
	"record-detail": Component.lazy("DetailSection", () => import("./Detail.ts").then((m) => m.DetailSection)),
	"diff": Component.lazy("DiffSection", () => import("./Diff.ts").then((m) => m.DiffSection)),
	"editor": Component.lazy("EditorSection", () => import("./Editor.ts").then((m) => m.EditorSection)),
	"view-toolbar": Component.lazy("FilterSection", () => import("./Filter.ts").then((m) => m.FilterSection)),
	"upgrade-prompt": Component.lazy("GateSection", () => import("./Gate.ts").then((m) => m.GateSection)),
	"inbox": Component.lazy("InboxSection", () => import("./Inbox.ts").then((m) => m.InboxSection)),
	"inline-ai": Component.lazy("InlineAiSection", () => import("./InlineAi.ts").then((m) => m.InlineAiSection)),
	"record-list": Component.lazy("ListSection", () => import("./RecordList.ts").then((m) => m.ListSection)),
	"step-panel": Component.lazy("StepPanelSection", () => import("./StepPanel.ts").then((m) => m.StepPanelSection)),
	"members": Component.lazy("MembersSection", () => import("./Members.ts").then((m) => m.MembersSection)),
	"memory": Component.lazy("MemorySection", () => import("./Memory.ts").then((m) => m.MemorySection)),
	"native-controls": Component.lazy("NativeControlsSection", () => import("./NativeControls.ts").then((m) => m.NativeControlsSection)),
	"provenance": Component.lazy("ProvenanceSection", () => import("./Provenance.ts").then((m) => m.ProvenanceSection)),
	"pull-request": Component.lazy("PullRequestSection", () => import("./PullRequest.ts").then((m) => m.PullRequestSection)),
	"records": Component.lazy("RecordsSection", () => import("./Records.ts").then((m) => m.RecordsSection)),
	"route-tabs": Component.lazy("RouteNavSection", () => import("./RouteNav.ts").then((m) => m.RouteNavSection)),
	routines: Component.lazy("RoutineSection", () => import("./Routine.ts").then((m) => m.RoutineSection)),
	"agent-permissions": Component.lazy("RulesSection", () => import("./Rules.ts").then((m) => m.RulesSection)),
	"run-history": Component.lazy("RunsSection", () => import("./Runs.ts").then((m) => m.RunsSection)),
	"inherited-settings": Component.lazy("ScopeSection", () => import("./Scope.ts").then((m) => m.ScopeSection)),
	"search": Component.lazy("SearchSection", () => import("./Search.ts").then((m) => m.SearchSection)),
	secrets: Component.lazy("SecretSection", () => import("./Secret.ts").then((m) => m.SecretSection)),
	"sign-in-form": Component.lazy("SessionSection", () => import("./Session.ts").then((m) => m.SessionSection)),
	"settings": Component.lazy("SettingsPageSection", () => import("./Settings.ts").then((m) => m.SettingsPageSection)),
	sharing: Component.lazy("ShareSection", () => import("./Share.ts").then((m) => m.ShareSection)),
	terminal: Component.lazy("ShellSection", () => import("./Shell.ts").then((m) => m.ShellSection)),
	"skills": Component.lazy("SkillsSection", () => import("./Skills.ts").then((m) => m.SkillsSection)),
	"empty-state": Component.lazy("StatesSection", () => import("./States.ts").then((m) => m.StatesSection)),
	suggestions: Component.lazy("SuggestSection", () => import("./Suggest.ts").then((m) => m.SuggestSection)),
	"ai-summary": Component.lazy("SummarySection", () => import("./Summary.ts").then((m) => m.SummarySection)),
	"data-grid": Component.lazy("DataGridSection", () => import("./DataGrid.ts").then((m) => m.DataGridSection)),
	"tabs": Component.lazy("TabsSection", () => import("./Tabs.ts").then((m) => m.TabsSection)),
	"timeline": Component.lazy("TimelineSection", () => import("./Timeline.ts").then((m) => m.TimelineSection)),
	"usage": Component.lazy("UsageSection", () => import("./Usage.ts").then((m) => m.UsageSection)),
	"badge": Component.lazy("BadgeSection", () => import("./Badge.ts").then((m) => m.BadgeSection)),
	"checkbox": Component.lazy("CheckboxSection", () => import("./Checkbox.ts").then((m) => m.CheckboxSection)),
	"kbd": Component.lazy("KbdSection", () => import("./Kbd.ts").then((m) => m.KbdSection)),
	"menu": Component.lazy("MenuSection", () => import("./Menu.ts").then((m) => m.MenuSection)),
	"radio-group": Component.lazy("RadioGroupSection", () => import("./RadioGroup.ts").then((m) => m.RadioGroupSection)),
	"segmented-control": Component.lazy("SegmentedControlSection", () => import("./SegmentedControl.ts").then((m) => m.SegmentedControlSection)),
	"sheet": Component.lazy("SheetSection", () => import("./Sheet.ts").then((m) => m.SheetSection)),
	"switch": Component.lazy("SwitchSection", () => import("./Switch.ts").then((m) => m.SwitchSection)),
	"toast": Component.lazy("ToastSection", () => import("./Toast.ts").then((m) => m.ToastSection)),
	"field-editor": Component.lazy("FieldEditorSection", () => import("./FieldEditor.ts").then((m) => m.FieldEditorSection)),
	"form-view": Component.lazy("FormViewSection", () => import("./FormView.ts").then((m) => m.FormViewSection)),
	"peek": Component.lazy("PeekSection", () => import("./Peek.ts").then((m) => m.PeekSection)),
}

export const sectionSlugs = Object.keys(previews)
type SectionSlug = keyof typeof previews

export const isSectionSlug = (slug: string): slug is SectionSlug => Object.hasOwn(previews, slug)

export const preloadSection = (slug: SectionSlug): Promise<void> => previews[slug].preload()

export const renderPreview = <M>(h: Html.H<M>, slug: SectionSlug, example: string) => {
	const fallback = (result: { readonly _tag: string }) => h.p.attrs(waitAttrs()).children(
		result._tag === "Failure" ? "Couldn’t load this preview. Reload the page to retry." : "Loading preview…",
	)
	if (slug === "conversation") return previews.conversation(h, { key: example, props: { example }, fallback })
	if (slug === "records") return previews.records(h, { key: example, props: { example }, fallback })
	if (slug === "app-shell") return previews["app-shell"](h, { key: example, props: { example }, fallback })
	if (slug === "agent") return previews.agent(h, { key: example, props: { example }, fallback })
	return previews[slug](h, { key: slug, fallback })
}
