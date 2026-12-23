import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Redacted, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { Appearance } from "../../../../Appearance.ts"
import { Button } from "../../../../Button.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { Select, Textarea } from "../../../../FormControls.ts"
import { Members } from "../../../../Members.ts"
import { QueryView } from "../../../../QueryView.ts"
import { RadioGroup } from "../../../../RadioGroup.ts"
import { SettingsBody, SettingsSection } from "../../../../Settings.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Tabs } from "../../../../Tabs.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space } from "../../../../tokens.stylex.ts"
import { AdminChange, agentModes, AgentMode, type AiSettings, appConnector, AppChange, inviteRoles, isAdmin, isSettingsTab, models, roles, type SettingsTab, settingsTabs, tokenCopy, tokenKey, toolAddress, visibleApps } from "../../domain/Settings.ts"
import { ConnectorCatalog } from "../../../../Connect.ts"
import { me, nameOf } from "../../domain/Doc.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { ChangeApp, ChangeSettings, CreateToken, GetSettings, RevokeToken, SetAi } from "../../queries/Settings.ts"
import { ApiKeys } from "../../../../blocks/saas/ApiKeys.ts"
import { DocWorkspaceRoute, settingsRoute, SIDEBAR } from "../../routes.ts"
import { DocsLive } from "../../services/Docs.ts"

// `/settings/:tab`: what the workspace's AI runs on and may do, who's here and who's invited, how it
// looks, and what reaches the person. Members, Appearance and Notifications are kit pieces; this page
// passes their requests to the service and hands back how each settled.

const NotificationsPage = Component.lazy("NotificationsPage", () => import("./NotificationsPage.ts").then((module) => module.NotificationsPage))
const AgentsPage = Component.lazy("AgentsPage", () => import("./AgentsPage.ts").then((module) => module.AgentsPage))

const SettingsPageMessage = UiSchema.TaggedEnum({
	SelectedTab: { tab: Schema.String },
	Requested: { request: Schema.String, change: AdminChange },
	RequestedApp: { change: AppChange },
	Settled: { request: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
	ClickedRetry: {},
	PickedModel: { model: Schema.String },
	PickedMode: { mode: Schema.String },
	EditedPersonal: { text: Schema.String },
	EditedWorkspace: { text: Schema.String },
	ClickedSaveInstructions: {},
	RequestedToken: { label: Schema.String },
	CreatedToken: { label: Schema.String, token: Schema.Redacted(Schema.String) },
	RequestedRevokeToken: { id: Schema.String },
	ForgotToken: {},
})

const styles = stylex.create({
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", backgroundColor: color.panel },
	// the tabs sit in the settings column, so they line up with the title and the cards under them
	toolbar: { boxSizing: "border-box", width: "100%", maxWidth: 880, marginInline: "auto", paddingTop: { default: 32, "@container (max-width: 560px)": space.xl },
		paddingInline: { default: space.xxl, "@container (max-width: 560px)": space.lg } },
	tabs: { gap: 0 },
	panel: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 },
	stack: { display: "grid", gap: space.md },
	// as wide as the model's name, not the card: a grid item stretches unless told otherwise
	select: { justifySelf: "start", inlineSize: "auto", maxInlineSize: "100%", fieldSizing: "content" },
	area: { minBlockSize: 96 },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
	refused: { margin: 0, fontSize: font.sm, color: color.danger },
	row: { display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap" },
})

const isMode = Schema.is(AgentMode)

/** A change, answered once it settles. */
const changed = (request: string, change: AdminChange) =>
	ChangeSettings.make({ change }).pipe(Command.match({
		onSuccess: () => SettingsPageMessage.Settled({ request }),
		onFailure: ({ reason }) => SettingsPageMessage.Refused({ request, reason }),
	}))

/** A change to an app, answered under the app's id once it settles. */
const changedApp = (change: AppChange) =>
	ChangeApp.make({ change }).pipe(Command.match({
		onSuccess: () => SettingsPageMessage.Settled({ request: change.id }),
		onFailure: ({ reason }) => SettingsPageMessage.Refused({ request: change.id, reason }),
	}))

const savedAi = (request: string, ai: AiSettings) =>
	SetAi.make({ ai }).pipe(Command.match({
		onSuccess: () => SettingsPageMessage.Settled({ request }),
		onFailure: ({ reason }) => SettingsPageMessage.Refused({ request, reason }),
	}))

export const SettingsPageNoDeps = Html.component({
	name: "DocSettingsPage",
	props: Schema.Struct({ tab: Schema.String }),
	model: Schema.Struct({
		outcome: Schema.NullOr(Outcome),
		personal: Schema.NullOr(Schema.String),
		workspace: Schema.NullOr(Schema.String),
		/** the token just made, shown once; never kept past its dialog */
		created: Schema.NullOr(Schema.Struct({ name: Schema.String, value: Schema.Redacted(Schema.String) })),
	}),
	message: SettingsPageMessage,
	queries: { settings: { query: GetSettings, args: () => ({}) } },
	restore: (model) => ({ ...model, outcome: null, created: null }),
}).make({
	init: () => ({ outcome: null, personal: null, workspace: null, created: null }),
	update: {
		SelectedTab: ($, { tab }) => $.evolve({ outcome: null }).run(Router.push(DocWorkspaceRoute, settingsRoute(tab)).pipe(Command.asNoop)),
		Requested: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(changed(request, change)),
		RequestedApp: ($, { change }) => $.evolve({ outcome: pending(change.id) }).run(changedApp(change)),
		Settled: ($, { request }) => $.evolve({ outcome: accepted(request), ...(request === "instructions" ? { personal: null, workspace: null } : {}) }),
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		ClickedRetry: ($) => $.run(ReloadDocs.make()),
		PickedModel: ($, { model }) => {
			const ai = AsyncResult.getOrElse($.queries.settings, () => null)?.ai
			return ai == null ? $.model : $.evolve({ outcome: pending("model") }).run(savedAi("model", { ...ai, model }))
		},
		PickedMode: ($, { mode }) => {
			const ai = AsyncResult.getOrElse($.queries.settings, () => null)?.ai
			return ai == null || !isMode(mode) ? $.model : $.evolve({ outcome: pending("mode") }).run(savedAi("mode", { ...ai, mode }))
		},
		RequestedToken: ($, { label }) => $.evolve({ outcome: pending("create") }).run(CreateToken.make({ label }).pipe(Command.match({
			onSuccess: (token) => SettingsPageMessage.CreatedToken({ label, token }),
			onFailure: ({ reason }) => SettingsPageMessage.Refused({ request: "create", reason }),
		}))),
		CreatedToken: ($, { label, token }) => $.evolve({ outcome: accepted("create"), created: { name: label, value: token } }),
		RequestedRevokeToken: ($, { id }) => $.run(RevokeToken.make({ id })),
		ForgotToken: ($) => $.evolve({ created: null, outcome: null }),
		EditedPersonal: ($, { text }) => $.evolve({ personal: text }),
		EditedWorkspace: ($, { text }) => $.evolve({ workspace: text }),
		ClickedSaveInstructions: ($) => {
			const ai = AsyncResult.getOrElse($.queries.settings, () => null)?.ai
			if (ai == null) return $.model
			return $.evolve({ outcome: pending("instructions") }).run(savedAi("instructions", { ...ai, personal: $.model.personal ?? ai.personal, workspace: $.model.workspace ?? ai.workspace }))
		},
	},
	view: (h, model) => {
		const tab: SettingsTab = isSettingsTab(h.props.tab) ? h.props.tab : "ai"
		const outcome = model.outcome
		const ask = (request: string, change: AdminChange) => SettingsPageMessage.Requested({ request, change })
		const refusal = (request: string) => outcome?._tag === "Refused" && outcome.request === request ? h.p.attrs({ role: "alert", ...sx(styles.refused) }).children(outcome.reason) : null
		const panel = (value: SettingsTab) => value === "agents"
			? AgentsPage(h, { key: "agents", fallback: (result) => result._tag === "Failure" ? h.p.attrs({ role: "alert", ...sx(styles.refused) }).children("Couldn’t load agents. Reload to try again.") : SkeletonList(h, { label: "Loading agents", shape: "rows", count: 3 }) })
			: value === "notifications"
			? NotificationsPage(h, { key: "notifications", fallback: (result) => result._tag === "Failure" ? h.p.attrs({ role: "alert", ...sx(styles.refused) }).children("Couldn’t load notification settings. Reload to try again.") : SkeletonList(h, { label: "Loading notification settings", shape: "rows", count: 6 }) })
			: QueryView(h, h.queries.settings, {
				label: "Loading settings",
				loading: () => SkeletonList(h, { label: "Loading settings", shape: "rows", count: 5 }),
				copy: { Unreachable: "Couldn’t load settings." },
				retry: SettingsPageMessage.ClickedRetry(),
				ready: ({ admin: w, ai, apps, tokens }) => {
					const admin = isAdmin(w, me.id)
					switch (value) {
						case "ai": {
							const personal = model.personal ?? ai.personal
							const workspace = model.workspace ?? ai.workspace
							const dirty = personal !== ai.personal || workspace !== ai.workspace
							const saving = outcome?._tag === "Pending" && outcome.request === "instructions"
							return SettingsBody(h, { title: "AI", headingLevel: 1, lead: "What Ask, Ask AI on a page and agents run on, and what they may do.", children: [
								SettingsSection(h, {
									title: "Model",
									description: "New work uses it; an answer already writing keeps its model.",
									card: "padded",
									children: h.div.attrs(sx(styles.stack)).children(
										Select(h, { style: styles.select })
											.attrs({ "aria-label": "Model", disabled: admin ? undefined : "" })
											.value(ai.model)
											.on("change", ({ value }) => SettingsPageMessage.PickedModel({ model: value }))
											.children(models.map((m) => h.option.key(m.id).attrs({ value: m.id }).children(m.label))),
										!admin && h.p.attrs(sx(styles.note)).children("Owners and admins pick the model."),
										refusal("model"),
									),
								}),
								SettingsSection(h, {
									title: "When the agent edits a page",
									description: "Creating pages, changing database rows and commenting always wait for your approval.",
									card: "padded",
									children: h.div.attrs(sx(styles.stack)).children(
										RadioGroup(h, {
											id: "ai-mode",
											ariaLabel: "When the agent edits a page",
											value: ai.mode,
											options: agentModes.map((m) => ({ value: m.id, label: m.label, description: m.hint })),
											onChange: (mode) => SettingsPageMessage.PickedMode({ mode }),
										}),
										refusal("mode"),
									),
								}),
								SettingsSection(h, {
									title: "Instructions",
									description: "Yours reach only your agent. The workspace’s reach everyone’s: the team, its words, where things live.",
									card: "padded",
									children: h.div.attrs(sx(styles.stack)).children(
										Textarea(h, { style: styles.area })
											.attrs({ "aria-label": "Your instructions", placeholder: "What the agent should know about you" })
											.value(personal)
											.on("input", ({ value }) => SettingsPageMessage.EditedPersonal({ text: value })),
										Textarea(h, { style: styles.area })
											.attrs({ "aria-label": "Workspace instructions", placeholder: "What everyone’s agent should know", readonly: admin ? undefined : "" })
											.value(workspace)
											.on("input", ({ value }) => SettingsPageMessage.EditedWorkspace({ text: value })),
										!admin && h.p.attrs(sx(styles.note)).children("Owners and admins write the workspace’s instructions."),
										refusal("instructions"),
										h.div.attrs(sx(styles.row)).children(
											Button(h, { tone: "primary", size: "sm" })
												.disabled(!dirty || saving)
												.on("click", SettingsPageMessage.ClickedSaveInstructions())
												.children(saving ? "Saving…" : "Save instructions"),
										),
									),
								}),
							] })
						}
						case "members": {
							const others = admin ? w.members.filter((m) => m.id !== me.id).map((m) => m.id) : []
							return SettingsBody(h, { title: "Members", headingLevel: 1, lead: "Guests see only the pages shared with them.", children: Members(h, {
								key: "members",
								props: {
									people: w.members, roles, me: me.id, editable: others, removable: others, suspendable: others, invitations: w.invitations,
									...(admin ? { invite: { roles: inviteRoles, note: "An invitation link works once, for 7 days." } } : { readOnly: "Only owners and admins can change who’s here." }),
									invitation: outcome?._tag === "Accepted" && outcome.request === "invite" ? Redacted.make("https://oakline.example/join/4Fp9-k2Rw") : null,
									outcome,
									removeNote: "Their pages stay, and anything shared only with them moves to you.",
									agentId: "doc-workspace-members",
								},
								onEmit: only({
									RequestedInvite: ({ email, role }) => ask("invite", { _tag: "Invite", email, role }),
									RequestedRole: ({ person, role }) => ask(person, { _tag: "Role", person, role }),
									RequestedRemove: ({ person }) => ask(person, { _tag: "Remove", person }),
									RequestedSuspend: ({ person }) => ask(person, { _tag: "Suspend", person, suspended: true }),
									RequestedRestore: ({ person }) => ask(person, { _tag: "Suspend", person, suspended: false }),
									RequestedResend: ({ invitation }) => ask(invitation, { _tag: "Resend", id: invitation }),
									RequestedRevoke: ({ invitation }) => ask(invitation, { _tag: "Revoke", id: invitation }),
								}),
							}) })
						}
						case "apps": {
							const app = (id: string) => apps.find((a) => a.id === id)
							const uses = (id: string, values: ReadonlyArray<string>) => SettingsPageMessage.RequestedApp({ change: { _tag: "Uses", id, uses: values } })
							return SettingsBody(h, { title: "Connected apps", headingLevel: 1, lead: "Outside apps Brain AI may search, preview and act in, through the account that connected them.", children: [
								// a refused change is said above the list: a row can't say it
								outcome?._tag === "Refused" && apps.some((a) => a.id === outcome.request) && h.p.attrs({ role: "alert", ...sx(styles.refused) }).children(outcome.reason),
								ConnectorCatalog(h, {
									key: "apps",
									props: { label: "Connected apps", agentId: "doc-workspace-apps", layout: "row", connectors: visibleApps(apps, me.id).map((a) => appConnector(a, { me: me.id, admin }, nameOf)) },
									onEmit: only({
										RequestedConnect: ({ id }) => SettingsPageMessage.RequestedApp({ change: { _tag: "Connect", id } }),
										RequestedReconnect: ({ id }) => SettingsPageMessage.RequestedApp({ change: { _tag: "Connect", id } }),
										RequestedDisconnect: ({ id }) => SettingsPageMessage.RequestedApp({ change: { _tag: "Disconnect", id } }),
										RequestedSecondary: ({ id }) => SettingsPageMessage.RequestedApp({ change: { _tag: "Share", id, shared: app(id)?.shared !== true } }),
										RequestedApplies: ({ id, values }) => uses(id, values),
									}),
								}),
							] })
						}
						case "connections": return ApiKeys(h, {
							key: "tokens",
							props: {
								headingLevel: 1, keys: tokens.map((t) => tokenKey(t)), created: model.created, outcome, asks: [],
								usage: toolAddress(typeof location === "undefined" ? "https://brain.oakline.example" : location.origin),
								copy: tokenCopy,
							},
							onEmit: {
								RequestedCreate: ({ name }) => SettingsPageMessage.RequestedToken({ label: name }),
								RequestedRevoke: ({ id }) => SettingsPageMessage.RequestedRevokeToken({ id }),
								RequestedForgetCreated: () => SettingsPageMessage.ForgotToken(),
							},
						})
						case "appearance": return SettingsBody(h, { title: "Appearance", headingLevel: 1, children: Appearance(h, {
							key: "appearance",
							props: { workspace: w.appearance, personal: w.personal, outcome, ...(admin ? {} : { readOnly: "Only owners and admins can change this." }) },
							onEmit: {
								RequestedWorkspace: ({ appearance }) => ask("workspace", { _tag: "Appearance", appearance }),
								RequestedPersonal: ({ personal }) => ask("personal", { _tag: "PersonalAppearance", personal }),
							},
						}) })
					}
				},
			})
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Settings" }, { label: settingsTabs.find((t) => t.value === tab)?.label ?? "AI" }], heading: false }),
			h.div.attrs(sx(styles.page)).children(Tabs(h, {
				label: "Settings",
				value: tab,
				items: settingsTabs,
				onChange: (tab) => SettingsPageMessage.SelectedTab({ tab }),
				panel,
				style: styles.tabs,
				toolbarStyle: styles.toolbar,
				panelStyle: styles.panel,
			})),
		)
	},
})

export const SettingsPage = SettingsPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetSettings.layer, ChangeSettings.layer, ChangeApp.layer, SetAi.layer, CreateToken.layer, RevokeToken.layer).pipe(Layer.provide(DocsLive))))
