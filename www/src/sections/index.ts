import { Component } from "@effect/ui"
import type { Html } from "@effect/ui/html"

const previews = {
	"activity": Component.lazy("ActivitySection", () => import("./Activity.ts").then((m) => m.ActivitySection)),
	"agent": Component.lazy("AgentSection", () => import("./Agent.ts").then((m) => m.AgentSection)),
	"agent-confirm": Component.lazy("AgentConfirmSection", () => import("./AgentConfirm.ts").then((m) => m.AgentConfirmSection)),
	"app-shell": Component.lazy("AppShellSection", () => import("./AppShell.ts").then((m) => m.AppShellSection)),
	"artifact": Component.lazy("ArtifactSection", () => import("./Artifact.ts").then((m) => m.ArtifactSection)),
	"audit": Component.lazy("AuditSection", () => import("./Audit.ts").then((m) => m.AuditSection)),
	"board": Component.lazy("BoardSection", () => import("./Board.ts").then((m) => m.BoardSection)),
	"canvas": Component.lazy("CanvasSection", () => import("./Canvas.ts").then((m) => m.CanvasSection)),
	"command-menu": Component.lazy("CommandMenuSection", () => import("./CommandMenu.ts").then((m) => m.CommandMenuSection)),
	"compact-dashboard": Component.lazy("CompactDashboardSection", () => import("./CompactDashboard.ts").then((m) => m.CompactDashboardSection)),
	"comments": Component.lazy("CommentsSection", () => import("./Comments.ts").then((m) => m.CommentsSection)),
	"computer": Component.lazy("ComputerSection", () => import("./Computer.ts").then((m) => m.ComputerSection)),
	"connect": Component.lazy("ConnectSection", () => import("./Connect.ts").then((m) => m.ConnectSection)),
	"conversation": Component.lazy("ConversationSection", () => import("./Conversation.ts").then((m) => m.ConversationSection)),
	"detail": Component.lazy("DetailSection", () => import("./Detail.ts").then((m) => m.DetailSection)),
	"diff": Component.lazy("DiffSection", () => import("./Diff.ts").then((m) => m.DiffSection)),
	"editor": Component.lazy("EditorSection", () => import("./Editor.ts").then((m) => m.EditorSection)),
	"filter": Component.lazy("FilterSection", () => import("./Filter.ts").then((m) => m.FilterSection)),
	"gate": Component.lazy("GateSection", () => import("./Gate.ts").then((m) => m.GateSection)),
	"inbox": Component.lazy("InboxSection", () => import("./Inbox.ts").then((m) => m.InboxSection)),
	"inline-ai": Component.lazy("InlineAiSection", () => import("./InlineAi.ts").then((m) => m.InlineAiSection)),
	"list": Component.lazy("ListSection", () => import("./List.ts").then((m) => m.ListSection)),
	"mapper": Component.lazy("MapperSection", () => import("./Mapper.ts").then((m) => m.MapperSection)),
	"members": Component.lazy("MembersSection", () => import("./Members.ts").then((m) => m.MembersSection)),
	"memory": Component.lazy("MemorySection", () => import("./Memory.ts").then((m) => m.MemorySection)),
	"native-controls": Component.lazy("NativeControlsSection", () => import("./NativeControls.ts").then((m) => m.NativeControlsSection)),
	"provenance": Component.lazy("ProvenanceSection", () => import("./Provenance.ts").then((m) => m.ProvenanceSection)),
	"pull-request": Component.lazy("PullRequestSection", () => import("./PullRequest.ts").then((m) => m.PullRequestSection)),
	"records": Component.lazy("RecordsSection", () => import("./Records.ts").then((m) => m.RecordsSection)),
	"route-nav": Component.lazy("RouteNavSection", () => import("./RouteNav.ts").then((m) => m.RouteNavSection)),
	"routine": Component.lazy("RoutineSection", () => import("./Routine.ts").then((m) => m.RoutineSection)),
	"rules": Component.lazy("RulesSection", () => import("./Rules.ts").then((m) => m.RulesSection)),
	"runs": Component.lazy("RunsSection", () => import("./Runs.ts").then((m) => m.RunsSection)),
	"scope": Component.lazy("ScopeSection", () => import("./Scope.ts").then((m) => m.ScopeSection)),
	"search": Component.lazy("SearchSection", () => import("./Search.ts").then((m) => m.SearchSection)),
	"secret": Component.lazy("SecretSection", () => import("./Secret.ts").then((m) => m.SecretSection)),
	"session": Component.lazy("SessionSection", () => import("./Session.ts").then((m) => m.SessionSection)),
	"settings": Component.lazy("SettingsPageSection", () => import("./Settings.ts").then((m) => m.SettingsPageSection)),
	"share": Component.lazy("ShareSection", () => import("./Share.ts").then((m) => m.ShareSection)),
	"shell": Component.lazy("ShellSection", () => import("./Shell.ts").then((m) => m.ShellSection)),
	"skills": Component.lazy("SkillsSection", () => import("./Skills.ts").then((m) => m.SkillsSection)),
	"states": Component.lazy("StatesSection", () => import("./States.ts").then((m) => m.StatesSection)),
	"suggest": Component.lazy("SuggestSection", () => import("./Suggest.ts").then((m) => m.SuggestSection)),
	"summary": Component.lazy("SummarySection", () => import("./Summary.ts").then((m) => m.SummarySection)),
	"table": Component.lazy("TableSection", () => import("./Table.ts").then((m) => m.TableSection)),
	"tabs": Component.lazy("TabsSection", () => import("./Tabs.ts").then((m) => m.TabsSection)),
	"timeline": Component.lazy("TimelineSection", () => import("./Timeline.ts").then((m) => m.TimelineSection)),
	"usage": Component.lazy("UsageSection", () => import("./Usage.ts").then((m) => m.UsageSection)),
}

export const sectionSlugs = Object.keys(previews)
type SectionSlug = keyof typeof previews

export const isSectionSlug = (slug: string): slug is SectionSlug => Object.hasOwn(previews, slug)

export const preloadSection = (slug: SectionSlug): Promise<void> => previews[slug].preload()

export const renderPreview = <M>(h: Html.H<M>, slug: SectionSlug, example: string) => {
	const fallback = (result: { readonly _tag: string }) => h.p.attrs({ role: "status", class: "preview-wait" }).children(
		result._tag === "Failure" ? "Couldn’t load this preview. Reload the page to retry." : "Loading preview…",
	)
	if (slug === "conversation") return previews.conversation(h, { key: example, props: { example }, fallback })
	if (slug === "records") return previews.records(h, { key: example, props: { example }, fallback })
	if (slug === "app-shell") return previews["app-shell"](h, { key: example, props: { example }, fallback })
	if (slug === "agent") return previews.agent(h, { key: example, props: { example }, fallback })
	return previews[slug](h, { key: slug, fallback })
}
