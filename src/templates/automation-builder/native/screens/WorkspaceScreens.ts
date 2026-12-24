import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Redacted, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { relativeTime } from "../../../../domain/Time.ts"
import { AuditLog } from "../../../../native/AuditLog.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { cleanDomain, joinDomainProblem, mayManagePerson } from "../../../../domain/WorkspaceAdmin.ts"
import { only } from "../../../../Emit.ts"
import { Members } from "../../../../native/Members.ts"
import { MemoryViewer } from "../../../../native/Memory.ts"
import { FilePicker, PickedFiles } from "../../../../native/FilePicker.ts"
import { PickedFile } from "../../../../FilePicker.core.ts"
import { knowledgeAccept, MAX_FILES } from "../../domain/Knowledge.ts"
import { AddKnowledge, ListKnowledge, RemoveKnowledge } from "../../queries/Knowledge.ts"
import { timeZone } from "../../../shared/clock.ts"
import { everything } from "../../domain/AuditLog.ts"
import { memoryEntries } from "../../domain/Memory.ts"
import { ForgetNotes, GetMemory } from "../../queries/Memory.ts"
import { SettingsBody, SettingsSection } from "../../../../native/Settings.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { TextField } from "../../../../native/TextField.ts"
import { WorkspaceMap } from "../../../../native/WorkspaceMap.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { appOf } from "../../domain/Apps.ts"
import { GetMap, GetWorkspace, ListAudit, ListTriggers } from "../../queries/Workspace.ts"
import { mapKinds, mapRoute } from "../../workspaceMap.ts"
import { WorkflowRoute } from "../../routes.ts"
import { AdminChange, inviteRoles, isAdmin, roles } from "../../domain/Members.ts"
import { builder } from "../../domain/Workflow.ts"
import { ChangeMembers, GetMembers } from "../../queries/Members.ts"
import { PauseAll, ResumeAll } from "../../writes.ts"
import { Row, styles as shared } from "../parts.ts"
import { Reload } from "../../../shared/Reload.ts"

// The workspace on a phone: the browser's Triggers, Map, Knowledge files, Memory, Members and Audit log pages
// (../../pages/workspace/*.ts) as lists. Triggers carries the switch that pauses every workflow.

const styles = themed((t) => ({
	card: { gap: t.space.md, padding: t.space.lg, marginHorizontal: t.space.xl, marginTop: t.space.lg, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	paused: { borderColor: t.color.danger },
	domain: { gap: t.space.md },
	refusal: { ...t.type.meta, color: t.color.danger },
} as const))

const TriggerListMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	TypedReason: { reason: Schema.String },
	PressedPause: {},
	PressedResume: {},
	Settled: { paused: Schema.Boolean },
	PressedWorkflow: { id: Schema.String },
})

const statusWords = { on: "On", off: "Off", draft: "Draft" } as const

export const TriggerList = Native.component({
	name: "TriggerList",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ reason: Schema.String, busy: Schema.Boolean }),
	message: TriggerListMessage,
	reads: { theme: themeSource },
	queries: {
		workspace: { query: GetWorkspace, args: () => ({}) },
		triggers: { query: ListTriggers, args: () => ({}) },
	},
}).make({
	init: () => ({ reason: "", busy: false }),
	update: {
		PressedRetry: ($) => $.run(Reload.make()),
		TypedReason: ($, { reason }) => $.evolve({ reason }),
		PressedPause: ($) => ($.model.busy ? $.model : $.evolve({ busy: true }).run(PauseAll.make({ reason: $.model.reason, at: $.props.now }).pipe(Command.map(() => TriggerListMessage.Settled({ paused: true }))))),
		PressedResume: ($) => ($.model.busy ? $.model : $.evolve({ busy: true }).run(ResumeAll.make({ at: $.props.now }).pipe(Command.map(() => TriggerListMessage.Settled({ paused: false }))))),
		Settled: ($, { paused }) => $.evolve({ busy: false, reason: "" }).send(ToastProvider, showToast({ id: `pause:${paused}`, title: paused ? "Every workflow is paused." : "Every workflow is back to its own on or off.", variant: "success" })),
		PressedWorkflow: ($, { id }) => $.run(Router.push(WorkflowRoute, WorkflowRoute.Workflow({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const { now } = h.props
		const failedView = (failed: AsyncResult.AsyncResult<unknown, unknown>) => h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, failed, { label: "Loading triggers", fill: true, retry: TriggerListMessage.PressedRetry(), ready: () => null }))
		if (AsyncResult.isFailure(h.queries.triggers)) return failedView(h.queries.triggers)
		if (AsyncResult.isFailure(h.queries.workspace)) return failedView(h.queries.workspace)
		const pause = AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value.paused : undefined
		const triggers = AsyncResult.getOrElse(h.queries.triggers, () => [])
		const card = pause === undefined ? null : pause !== null
			? h.view.style({ ...s.card, ...s.paused }).prop("testID", "paused").children(
				h.text.style(s.title).prop("role", "heading").children("Every workflow is paused"),
				h.text.style(s.note).children(pause.reason),
				h.text.style(s.meta).children(`${pause.by.name} paused them ${relativeTime(pause.at, now)}. Runs that arrive are refused, to replay later.`),
				Button(h, { label: "Resume every workflow", tone: "primary", onPress: TriggerListMessage.PressedResume(), busy: model.busy }),
			)
			: h.view.style(s.card).children(
				h.text.style(s.title).prop("role", "heading").children("Pause everything"),
				h.text.style(s.meta).children("Stops every workflow at once. Each keeps its own on or off, so resuming puts everything back."),
				TextField(h, { label: "Why (everyone sees this)", value: model.reason, placeholder: "Billing is down", onChange: (reason) => TriggerListMessage.TypedReason({ reason }), testID: "pause-reason" }),
				Button(h, { label: "Pause every workflow", tone: "danger", onPress: TriggerListMessage.PressedPause(), busy: model.busy }),
			)
		return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("testID", "triggers").pipe(pageScroll(h, h.props.page)).children(
			LargeTitle(h, h.props.page),
			card,
			h.text.style(s.section).prop("role", "heading").children("Every trigger"),
			triggers.length === 0 && AsyncResult.isSuccess(h.queries.triggers)
				? EmptyState(h, { title: "No triggers yet", hint: "A workflow’s first step is its trigger." })
				: h.view.children(...triggers.map((t) => h.view.key(t.workflow).children(Row(h, {
					title: t.title,
					meta: [appOf(t.app)?.name, t.summary, t.address?.address, t.lastFired === null ? "Never fired" : `Fired ${relativeTime(t.lastFired, now)}`].filter((x) => x !== undefined && x !== "").join(" · "),
					problem: t.paused ?? undefined,
					end: Badge(h, { label: t.paused !== null ? "Turned off" : statusWords[t.status], tone: t.paused !== null ? "danger" : t.status === "on" ? "success" : "neutral" }),
					onPress: TriggerListMessage.PressedWorkflow({ id: t.workflow }),
					testID: `trigger-${t.workflow}`,
				})))),
		)
	},
})

const AuditListMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PressedMore: {} })

export const AuditList = Native.component({
	name: "AuditList",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: AuditListMessage,
	reads: { theme: themeSource },
	queries: { audit: { query: ListAudit, args: () => everything } },
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(Reload.make()),
		PressedMore: ($) => $.loadMore("audit"),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const result = h.queries.audit
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading the audit log", fill: true, retry: AuditListMessage.PressedRetry(), ready: () => null }))
		const { items, pages: [first], more } = result.value
		return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("testID", "audit").pipe(pageScroll(h, h.props.page)).children(
			LargeTitle(h, h.props.page),
			h.view.style(s.padded).children(h.text.style(s.note).children("Who changed what in the workspace. It never shows the data runs carry.")),
			AuditLog(h, { label: "Audit log", entries: items, total: first?.total, hasMore: more._tag !== "End", loadingMore: more._tag === "Loading", onMore: AuditListMessage.PressedMore(), testID: "audit-entries" }),
			more._tag === "Failed" && h.view.style(s.padded).children(h.text.style(s.refusal).prop("role", "alert").children("Couldn’t load older entries. Try again.")),
		)
	},
})

const MapListMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PressedItem: { id: Schema.String } })

/** How forms, workflows, sheets and apps connect, as the kit's map list: a press opens the part. */
export const MapList = Native.component({
	name: "MapList",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: MapListMessage,
	reads: { theme: themeSource },
	queries: { map: { query: GetMap, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(Reload.make()),
		PressedItem: ($, { id }) => {
			const route = mapRoute(id)
			return $.run(Router.push(WorkflowRoute, route).pipe(Command.asNoop))
		},
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const result = h.queries.map
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading the map", fill: true, retry: MapListMessage.PressedRetry(), ready: () => null }))
		return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("testID", "map").pipe(pageScroll(h, h.props.page)).children(
			LargeTitle(h, h.props.page),
			h.view.style(s.padded).children(h.text.style(s.note).children("How your forms, workflows, sheets and apps connect, read from each workflow’s steps.")),
			WorkspaceMap(h, {
				key: "map",
				props: { label: "Workspace map", kinds: mapKinds, ...result.value },
				onEmit: { RequestedOpen: ({ id }) => MapListMessage.PressedItem({ id }) },
			}),
		)
	},
})

const MembersListMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	Requested: { request: Schema.String, change: AdminChange },
	Settled: { request: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
	TypedDomain: { domain: Schema.String },
	PressedSaveDomain: {},
})

const changedMembers = (request: string, change: AdminChange) =>
	ChangeMembers.make({ change }).pipe(Command.match({
		onSuccess: () => MembersListMessage.Settled({ request }),
		onFailure: ({ reason }) => MembersListMessage.Refused({ request, reason }),
	}))

/** Who's in the workspace, as the kit's members list, and the email domain anyone may join from. */
export const MembersList = Native.component({
	name: "MembersList",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome), domain: Schema.NullOr(Schema.String) }),
	message: MembersListMessage,
	reads: { theme: themeSource },
	queries: { members: { query: GetMembers, args: () => ({}) } },
}).make({
	init: () => ({ outcome: null, domain: null }),
	update: {
		PressedRetry: ($) => $.run(Reload.make()),
		Requested: ($, { request, change }) => $.evolve({ outcome: pending(request) }).run(changedMembers(request, change)),
		Settled: ($, { request }) => $.evolve({ outcome: accepted(request), ...(request === "domain" ? { domain: null } : {}) }),
		Refused: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		TypedDomain: ($, { domain }) => $.evolve({ domain, outcome: $.model.outcome?.request === "domain" ? null : $.model.outcome }),
		PressedSaveDomain: ($) => {
			const admin = AsyncResult.getOrElse($.queries.members, () => null)
			const saved = admin?.joinDomain ?? ""
			const domain = cleanDomain($.model.domain ?? saved)
			const problem = joinDomainProblem(domain, admin?.publicMail)
			if (problem !== undefined) return $.evolve({ outcome: refused("domain", problem) })
			if (domain === saved) return $.evolve({ domain: null })
			return $.evolve({ outcome: pending("domain") }).run(changedMembers("domain", { _tag: "JoinDomain", domain }))
		},
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const result = h.queries.members
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading members", fill: true, retry: MembersListMessage.PressedRetry(), ready: () => null }))
		const w = result.value
		const outcome = model.outcome
		const admin = isAdmin(w, builder.id)
		// owners and admins manage people; only an owner manages an owner
		const others = w.members.filter((m) => mayManagePerson(w, builder.id, m.id)).map((m) => m.id)
		const ask = (request: string, change: AdminChange) => MembersListMessage.Requested({ request, change })
		const saved = w.joinDomain ?? ""
		const typed = model.domain ?? saved
		const busy = outcome?._tag === "Pending" && outcome.request === "domain"
		const domainError = outcome?._tag === "Refused" && outcome.request === "domain" ? outcome.reason : undefined
		const turningOff = cleanDomain(typed) === "" && saved !== ""
		return h.view.style(s.screen).prop("testID", "members").children(SettingsBody(h, {
			title: "Members",
			page: h.props.page,
			children: [
				SettingsSection(h, {
					title: "People",
					description: `${w.members.length} in the workspace. Builders make workflows; viewers see them and their runs.`,
					card: false,
					children: Members(h, {
						key: "members",
						props: {
							people: w.members, roles, me: builder.id, editable: others, removable: others, suspendable: others, invitations: w.invitations,
							...(admin ? { invite: { roles: inviteRoles, note: "An invitation link works once, for 7 days." } } : { readOnly: "Only owners and admins can change who’s here." }),
							invitation: outcome?._tag === "Accepted" && outcome.request === "invite" ? Redacted.make("https://relay.example/join/7Qm2-x9Lp") : null,
							removeNote: "They lose access at once. Their workflows keep running and move to you.",
							...(outcome === null ? {} : { outcome }),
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
					}),
				}),
				SettingsSection(h, {
					title: "Allowed email domain",
					description: saved === "" ? "Off: people join only by invitation." : `Anyone with an @${saved} email can join as a viewer.`,
					card: "padded",
					children: admin
						? h.view.style(s.domain).children(
							TextField(h, {
								key: "join-domain", label: "Domain", value: typed, placeholder: "example.com", autoCapitalize: "none", testID: "join-domain",
								...(domainError === undefined ? { description: "Leave it empty to let only invitations in." } : { error: domainError }),
								onChange: (domain) => MembersListMessage.TypedDomain({ domain }),
								onSubmit: MembersListMessage.PressedSaveDomain(),
							}),
							Button(h, {
								label: busy ? "Saving…" : turningOff ? "Turn off" : "Save", tone: turningOff ? "neutral" : "primary", busy,
								disabled: cleanDomain(typed) === saved, onPress: MembersListMessage.PressedSaveDomain(), testID: "join-domain-save",
							}),
						)
						: h.text.style(s.note).children("Owners and admins set this."),
				}),
			],
		}))
	},
})

const MemoryListMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	RequestedForget: { workflow: Schema.String, note: Schema.optional(Schema.String) },
	Settled: {},
	Refused: { reason: Schema.String },
})

/** What agent steps remember: each workflow's notes, as the kit's memory list, deleted one by one or all at once. */
export const MemoryList = Native.component({
	name: "MemoryList",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		pending: Schema.NullOr(Schema.Struct({ workflow: Schema.String, action: Schema.String, entry: Schema.optional(Schema.String) })),
		refusal: Schema.NullOr(Schema.Struct({ workflow: Schema.String, reason: Schema.String })),
	}),
	message: MemoryListMessage,
	reads: { theme: themeSource },
	queries: { memory: { query: GetMemory, args: () => ({}) } },
}).make({
	init: () => ({ pending: null, refusal: null }),
	update: {
		PressedRetry: ($) => $.run(Reload.make()),
		RequestedForget: ($, { workflow, note }) =>
			$.evolve({ pending: { workflow, action: note === undefined ? "reset" : "forget", ...(note === undefined ? {} : { entry: note }) }, refusal: null })
				.run(ForgetNotes.make({ workflow, ...(note === undefined ? {} : { note }) }).pipe(Command.match({
					onSuccess: () => MemoryListMessage.Settled(),
					onFailure: ({ reason }) => MemoryListMessage.Refused({ reason }),
				}))),
		Settled: ($) => $.evolve({ pending: null }),
		Refused: ($, { reason }) => $.evolve({ pending: null, refusal: $.model.pending === null ? null : { workflow: $.model.pending.workflow, reason } }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const result = h.queries.memory
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading memory", fill: true, retry: MemoryListMessage.PressedRetry(), ready: () => null }))
		const all = result.value
		return h.view.style(s.screen).prop("testID", "memory").children(SettingsBody(h, {
			title: "Memory",
			page: h.props.page,
			lead: "Notes agent steps keep between runs. Delete any that’s wrong or old.",
			children: all.length === 0
				? EmptyState(h, { title: "Nothing remembered yet", hint: "Turn on “Remember across runs” on an agent step.", density: "compact" })
				: all.map((memory) => SettingsSection(h, {
					title: memory.title,
					description: memory.notes.length === 0 ? "Nothing remembered yet." : `${memory.notes.length} ${memory.notes.length === 1 ? "note" : "notes"} from ${memory.steps.map((x) => x.title).join(", ")}`,
					card: false,
					children: MemoryViewer(h, {
						key: memory.workflow,
						props: {
							id: memory.workflow, label: `What ${memory.title} remembers`, hideLabel: true,
							entries: memoryEntries(memory),
							can: ["forget", "reset"],
							empty: { title: "Nothing remembered yet", hint: "Notes show up after the agent step’s next run." },
							resetText: `Every note agent steps in ${memory.title} keep. They start fresh on the next run.`,
							timeZone, locale: "en-US",
							pending: model.pending?.workflow === memory.workflow ? { action: model.pending.action, ...(model.pending.entry === undefined ? {} : { entry: model.pending.entry }) } : null,
							refusal: model.refusal?.workflow === memory.workflow ? model.refusal.reason : null,
							agentId: `workflow-memory:${memory.workflow}`,
						},
						onEmit: only({
							RequestedForget: ({ entry }) => MemoryListMessage.RequestedForget({ workflow: memory.workflow, note: entry }),
							RequestedReset: () => MemoryListMessage.RequestedForget({ workflow: memory.workflow }),
						}),
					}),
				})),
		}))
	},
})

const KnowledgeListMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedFiles: { files: Schema.Array(PickedFile) },
	PressedRemove: { id: Schema.String },
	Done: { said: Schema.String },
	Refused: { reason: Schema.String },
})

const settleKnowledge = (said: string) => Command.match({
	onSuccess: () => KnowledgeListMessage.Done({ said }),
	onFailure: ({ reason }: { readonly reason: string }) => KnowledgeListMessage.Refused({ reason }),
})

/** The files AI steps answer from: pick files to keep them, remove the ones that are out of date. */
export const KnowledgeList = Native.component({
	name: "KnowledgeList",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ busy: Schema.Boolean, said: Schema.NullOr(Schema.Struct({ danger: Schema.Boolean, text: Schema.String })) }),
	message: KnowledgeListMessage,
	reads: { theme: themeSource },
	queries: { files: { query: ListKnowledge, args: () => ({}) } },
}).make({
	init: () => ({ busy: false, said: null }),
	update: {
		PressedRetry: ($) => $.run(Reload.make()),
		PickedFiles: ($, { files }) => $.evolve({ busy: true, said: null })
			.run(AddKnowledge.make({ files: files.map((f) => ({ name: f.name, size: f.size })) }).pipe(settleKnowledge(files.length === 1 ? `Added ${files[0]!.name}.` : `Added ${files.length} files.`))),
		PressedRemove: ($, { id }) => {
			const name = AsyncResult.getOrElse($.queries.files, () => [])?.find((f) => f.id === id)?.name ?? "the file"
			return $.evolve({ busy: true, said: null }).run(RemoveKnowledge.make({ id }).pipe(settleKnowledge(`Removed ${name}.`)))
		},
		Done: ($, { said }) => $.evolve({ busy: false, said: { danger: false, text: said } }),
		Refused: ($, { reason }) => $.evolve({ busy: false, said: { danger: true, text: reason } }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const result = h.queries.files
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, h.props.page), QueryView(h, result, { label: "Loading your files", fill: true, retry: KnowledgeListMessage.PressedRetry(), ready: () => null }))
		const files = result.value
		return h.view.style(s.screen).prop("testID", "knowledge").children(SettingsBody(h, {
			title: "Knowledge files",
			page: h.props.page,
			lead: "AI steps answer from these when their “Knowledge files” choice is set. Nothing is copied into run history.",
			children: [
				FilePicker(h, {
					key: "add",
					props: {
						label: model.busy ? "Saving…" : "Add files", multiple: true, accept: [...knowledgeAccept.types!],
						...(model.busy ? { disabledReason: "Saving…" } : files.length >= MAX_FILES ? { disabledReason: `You have ${MAX_FILES} files. Remove one first.` } : {}),
					},
					onEmit: only({ Picked: ({ files: picked }) => KnowledgeListMessage.PickedFiles({ files: picked }) }),
				}),
				model.said !== null && h.text.style(model.said.danger ? s.refusal : s.note).prop("role", model.said.danger ? "alert" : "status").children(model.said.text),
				SettingsSection(h, {
					title: "Your files",
					description: `${files.length} of ${MAX_FILES}. Up to 5 MB each.`,
					card: false,
					children: files.length === 0
						? EmptyState(h, { title: "No files yet", hint: "Add one, then pick it on an AI step.", density: "compact" })
						: PickedFiles(h, {
							label: "Your knowledge files",
							files: files.map((f) => ({ id: f.id, name: f.name, type: "", size: f.size, uri: "" })),
							...(model.busy ? {} : { onRemove: (id: string) => KnowledgeListMessage.PressedRemove({ id }) }),
						}),
				}),
			],
		}))
	},
})
