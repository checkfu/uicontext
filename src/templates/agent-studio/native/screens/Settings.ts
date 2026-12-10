import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { formatTime } from "../../../../domain/Time.ts"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Effect, Redacted, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { GroupedList, GroupedRow, GroupedSection } from "../../../../native/GroupedList.ts"
import { LargeTitle, PageProp } from "../../../../native/LargeTitle.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { WorkspaceRefused } from "../../domain/Workspace.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ListRepos } from "../../queries/ListRepos.ts"
import { Workspaces } from "../../services/Workspaces.ts"
import { actionOf, actionsProblem, draftOfAction } from "../../domain/Run.ts"
import { connectionLine, connectionReposOf, connectorOf, editsActions, PERMISSIONS, RepoSettings, RULE_KINDS, ruleProblem, ruleWords } from "../../domain/Settings.ts"
import { ConnectorCard } from "../../../../native/Connect.ts"
import { only } from "../../../../Emit.ts"
import { Members } from "../../../../native/Members.ts"
import { BranchRules } from "../../../../native/BranchRules.ts"
import { Outcome } from "../../../../domain/Outcome.ts"
import { ACCESS_ADMIN_ONLY, AccessChange, accessLine, INVITE_NOTE, INVITE_ROLES, inviteLinkOf, managedBy, managesAccess, REPO_ROLES, RULES_ADMIN_ONLY } from "../../domain/Access.ts"
import { ChangeAccess } from "../../queries/ChangeAccess.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Switch } from "../../../../native/Switch.ts"
import { cost } from "../words.ts"
import { AgentChoice, choiceWords, defaultOf, Effort, startingChoice, tuned } from "../../../../domain/AgentDefault.ts"
import { harnesses, me, models } from "../../domain/Workspace.ts"
import { ListModels } from "../../queries/ListModels.ts"
import { SaveDefaultAgent } from "../../queries/SaveDefaultAgent.ts"
import { AgentFields } from "../AgentFields.ts"

// The studio's settings on a phone: each repository's setup and spend limits and the saved prompts
// to read, the apps to connect or disconnect, and the outside AI tools let in, to revoke. Setup,
// environment, prompts and new tokens are made on a computer, where the tools that use them run. A
// repository's actions (dev, test, lint) are edited here too, since a phone runs them in its terminal.

const SettingsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedConnection: { id: Schema.String, connected: Schema.Boolean },
	/** an app's detail: what it may do, where, and why it stopped */
	PressedApp: { id: Schema.NullOr(Schema.String) },
	PickedAppRepos: { id: Schema.String, values: Schema.Array(Schema.String) },
	/** a change to who's in a repository, and the runner's answer */
	AskedAccess: { repo: Schema.String, request: Schema.String, change: AccessChange },
	AnsweredAccess: { repo: Schema.String, outcome: Outcome },
	PressedRevoke: { id: Schema.NullOr(Schema.String) },
	ConfirmedRevoke: { id: Schema.String },
	Settled: {},
	Failed: { reason: Schema.String },
	/** an action to edit, or a new one at index -1 */
	PressedAction: { repo: Schema.String, index: Schema.Number },
	EditedAction: { field: Schema.Literals(["name", "command", "port"]), text: Schema.String },
	ToggledDefault: { on: Schema.Boolean },
	ClosedAction: {},
	PressedSaveAction: { remove: Schema.Boolean },
	SavedAction: {},
	RefusedAction: { reason: Schema.String },
	PressedPermission: { repo: Schema.String, permission: Schema.Literals(["read_only", "ask", "accept_edits", "bypass"]) },
	PressedRemoveRule: { repo: Schema.String, index: Schema.Number },
	EditedRule: { repo: Schema.String, pattern: Schema.String },
	PickedRuleKind: { repo: Schema.String, kind: Schema.String },
	PickedRuleEffect: { repo: Schema.String, effect: Schema.String },
	PressedAddRule: { repo: Schema.String },
	AddedRule: {},
	/** where new workspaces start: yours (repo null) or a repository's */
	PressedStart: { scope: Schema.Literals(["person", "repo"]), repo: Schema.NullOr(Schema.String) },
	PickedStart: { field: Schema.Literals(["harness", "model", "effort"]), value: Schema.String },
	ToggledStartFast: { on: Schema.Boolean },
	ClosedStart: {},
	PressedSaveStart: { clear: Schema.Boolean },
	SavedStart: {},
	RefusedStart: { reason: Schema.String },
})

const StartForm = Schema.Struct({ scope: Schema.Literals(["person", "repo"]), repo: Schema.NullOr(Schema.String), choice: AgentChoice })

const RuleDraft = Schema.Struct({ repo: Schema.String, kind: Schema.Literals(["command", "tool", "host"]), effect: Schema.Literals(["allow", "deny"]), pattern: Schema.String })
type RuleDraft = typeof RuleDraft.Type
const ruleDraft = (model: { readonly rule?: RuleDraft | null | undefined }, repo: string): RuleDraft =>
	model.rule?.repo === repo ? model.rule : { repo, kind: "command", effect: "allow", pattern: "" }

const ActionForm = Schema.Struct({ repo: Schema.String, index: Schema.Number, name: Schema.String, command: Schema.String, port: Schema.String, isDefault: Schema.Boolean })
type ActionForm = typeof ActionForm.Type

/** Saves a repository's settings with its actions changed, then reads the settings again. */
export class SaveActions extends Command.Service<SaveActions>()("agent-studio/native/SaveActions", {
	args: { repo: RepoSettings },
	success: Schema.Void,
	error: WorkspaceRefused,
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ repo }) =>
		ws.saveRepoSettings === undefined ? Effect.fail(new WorkspaceRefused({ reason: "This runner can’t do that." }))
			: ws.saveRepoSettings(repo).pipe(Effect.andThen(GetSettings.invalidate()), Effect.asVoid, Effect.mapError((e) => (e._tag === "WorkspaceRefused" ? e : new WorkspaceRefused({ reason: "That repository is gone." }))))))
}

/** The repository with the form's action saved into it, or removed; a problem in words instead. */
const withAction = (repo: RepoSettings, form: ActionForm, remove: boolean): RepoSettings | string => {
	const drafts = (repo.actions ?? []).map(draftOfAction)
	const before = drafts[form.index]
	const next = remove ? drafts.filter((_, i) => i !== form.index)
		: form.index < 0 ? [...drafts, form] : drafts.map((a, i) => (i === form.index ? form : a))
	const problem = remove ? null : actionsProblem(next)
	if (problem !== null) return problem
	const actions = next.map(actionOf)
	const named = form.name.trim()
	const fallback = !remove && form.isDefault ? named
		: repo.defaultAction !== undefined && repo.defaultAction !== before?.name ? repo.defaultAction
			: actions[0]?.name
	const { defaultAction: _, ...rest } = repo
	return { ...rest, actions, ...(fallback === undefined || !actions.some((a) => a.name === fallback) ? {} : { defaultAction: fallback }) }
}

/** Connects an app or disconnects it, then reads the settings again. */
export class SetConnection extends Command.Service<SetConnection>()("agent-studio/native/SetConnection", {
	args: { id: Schema.String, connected: Schema.optional(Schema.Boolean), repos: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))) },
	success: Schema.Void,
	error: WorkspaceRefused,
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => (input) =>
		ws.setConnection === undefined ? Effect.fail(new WorkspaceRefused({ reason: "This runner can’t do that." }))
			: ws.setConnection(input).pipe(Effect.andThen(GetSettings.invalidate()), Effect.asVoid)))
}

/** Revokes a grant for an outside AI tool, then reads the settings again. */
export class RevokeGrant extends Command.Service<RevokeGrant>()("agent-studio/native/RevokeGrant", {
	args: { id: Schema.String },
	success: Schema.Void,
	error: WorkspaceRefused,
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ id }) =>
		ws.revokeGrant === undefined ? Effect.fail(new WorkspaceRefused({ reason: "This runner can’t do that." }))
			: ws.revokeGrant(id).pipe(Effect.andThen(GetSettings.invalidate()), Effect.asVoid)))
}

const ReloadSettings = Command.make("agent-studio/native/ReloadSettings", { args: {} }, () => Effect.as(GetSettings.invalidate(), SettingsMessage.Settled()))

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.grouped },
	// a repository or a prompt: a few lines in a row of its group
	entry: { gap: t.space.xs, paddingHorizontal: t.space.xl, paddingVertical: t.space.md },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold },
	line: { ...t.type.meta, color: t.color.muted },
	code: { ...t.type.meta, color: t.color.fg, fontFamily: t.monospace },
	people: { gap: t.space.sm },
	peopleHead: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl },
} as const))

const limit = (dollars: number | null, none: string) => (dollars === null ? none : cost(dollars))

export const Settings = Native.component({
	name: "Settings",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		busy: Schema.NullOr(Schema.String), revoking: Schema.optional(Schema.NullOr(Schema.String)),
		/** the app whose detail is open */
		app: Schema.optional(Schema.NullOr(Schema.String)),
		/** the runner's answer to the last change of who's in each repository */
		people: Schema.optional(Schema.Record(Schema.String, Outcome)),
		action: Schema.optional(Schema.NullOr(ActionForm)), actionError: Schema.optional(Schema.NullOr(Schema.String)),
		/** the rule being written, for one repository */
		rule: Schema.optional(Schema.NullOr(RuleDraft)), ruleError: Schema.optional(Schema.NullOr(Schema.String)),
		/** the default being set, and why the last save was refused */
		start: Schema.optional(Schema.NullOr(StartForm)), startError: Schema.optional(Schema.NullOr(Schema.String)),
	}),
	message: SettingsMessage,
	reads: { theme: themeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) }, repos: { query: ListRepos, args: () => ({}) }, models: { query: ListModels, args: () => ({}) } },
}).make({
	init: () => ({ busy: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadSettings.make({})),
		PressedConnection: ($, { id, connected }) => ($.model.busy !== null ? $.model : $.evolve({ busy: id }).run(SetConnection.make({ id, connected }).pipe(Command.match({
			onSuccess: () => SettingsMessage.Settled(),
			onFailure: (e) => SettingsMessage.Failed({ reason: e.reason }),
		})))),
		PressedApp: ($, { id }) => $.evolve({ app: id }),
		AskedAccess: ($, { repo, request, change }) => $.evolve({ people: { ...$.model.people, [repo]: { _tag: "Pending", request } } }).run(ChangeAccess.make({ repo, change }).pipe(Command.match({
			onSuccess: () => SettingsMessage.AnsweredAccess({ repo, outcome: { _tag: "Accepted", request } }),
			onFailure: ({ reason }) => SettingsMessage.AnsweredAccess({ repo, outcome: { _tag: "Refused", request, reason } }),
		}))),
		AnsweredAccess: ($, { repo, outcome }) => $.evolve({ people: { ...$.model.people, [repo]: outcome } }),
		PickedAppRepos: ($, { id, values }) => {
			const settings = AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value : null
			const app = settings?.connections.find((c) => c.id === id)
			return app === undefined || settings === null || $.model.busy !== null ? $.model
				: $.evolve({ busy: id }).run(SetConnection.make({ id, repos: connectionReposOf(values, settings.repos.map((r) => r.repo)) }).pipe(Command.match({
					onSuccess: () => SettingsMessage.Settled(),
					onFailure: (e) => SettingsMessage.Failed({ reason: e.reason }),
				})))
		},
		PressedRevoke: ($, { id }) => $.evolve({ revoking: id }),
		ConfirmedRevoke: ($, { id }) => ($.model.busy !== null ? $.model : $.evolve({ busy: id, revoking: null }).run(RevokeGrant.make({ id }).pipe(Command.match({
			onSuccess: () => SettingsMessage.Settled(),
			onFailure: (e) => SettingsMessage.Failed({ reason: e.reason }),
		})))),
		Settled: ($) => $.evolve({ busy: null }),
		// the mode and the rules save at once, like a switch; a refusal comes back as a toast
		PressedPermission: ($, { repo, permission }) => {
			const r = AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value.repos.find((x) => x.repo === repo) : undefined
			return r === undefined || $.model.busy !== null ? $.model : $.evolve({ busy: `permission-${repo}` }).run(SaveActions.make({ repo: { ...r, permission } }).pipe(Command.match({
				onSuccess: () => SettingsMessage.Settled(),
				onFailure: (e) => SettingsMessage.Failed({ reason: e.reason }),
			})))
		},
		PressedRemoveRule: ($, { repo, index }) => {
			const r = AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value.repos.find((x) => x.repo === repo) : undefined
			return r === undefined || $.model.busy !== null ? $.model : $.evolve({ busy: `rule-${repo}` }).run(SaveActions.make({ repo: { ...r, rules: (r.rules ?? []).filter((_, i) => i !== index) } }).pipe(Command.match({
				onSuccess: () => SettingsMessage.Settled(),
				onFailure: (e) => SettingsMessage.Failed({ reason: e.reason }),
			})))
		},
		EditedRule: ($, { repo, pattern }) => $.evolve({ rule: { ...ruleDraft($.model, repo), pattern }, ruleError: null }),
		PickedRuleKind: ($, { repo, kind }) => (kind === "command" || kind === "tool" || kind === "host" ? $.evolve({ rule: { ...ruleDraft($.model, repo), kind } }) : $.model),
		PickedRuleEffect: ($, { repo, effect }) => (effect === "allow" || effect === "deny" ? $.evolve({ rule: { ...ruleDraft($.model, repo), effect } }) : $.model),
		PressedAddRule: ($, { repo }) => {
			const r = AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value.repos.find((x) => x.repo === repo) : undefined
			if (r === undefined || $.model.busy !== null) return $.model
			const { kind, effect, pattern } = ruleDraft($.model, repo)
			const rule = { kind, effect, pattern: pattern.trim() }
			const problem = ruleProblem(r.rules ?? [], rule)
			if (problem !== null) return $.evolve({ ruleError: problem })
			return $.evolve({ busy: `rule-${repo}` }).run(SaveActions.make({ repo: { ...r, rules: [...(r.rules ?? []), rule] } }).pipe(Command.match({
				onSuccess: () => SettingsMessage.AddedRule(),
				onFailure: (e) => SettingsMessage.Failed({ reason: e.reason }),
			})))
		},
		AddedRule: ($) => $.evolve({ busy: null, rule: null, ruleError: null }),
		PressedAction: ($, { repo, index }) => {
			const settings = AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value : null
			const r = settings?.repos.find((x) => x.repo === repo)
			if (r === undefined) return $.model
			const a = (r.actions ?? [])[index]
			const isDefault = a !== undefined && (r.defaultAction ?? r.actions?.[0]?.name) === a.name
			return $.evolve({ action: { repo, index: a === undefined ? -1 : index, ...(a === undefined ? { name: "", command: "", port: "" } : draftOfAction(a)), isDefault: a === undefined ? (r.actions ?? []).length === 0 : isDefault }, actionError: null })
		},
		EditedAction: ($, { field, text }) => ($.model.action == null ? $.model : $.evolve({ action: { ...$.model.action, [field]: text }, actionError: null })),
		ToggledDefault: ($, { on }) => ($.model.action == null ? $.model : $.evolve({ action: { ...$.model.action, isDefault: on } })),
		ClosedAction: ($) => $.evolve({ action: null, actionError: null }),
		PressedSaveAction: ($, { remove }) => {
			const form = $.model.action
			const settings = AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value : null
			const r = settings?.repos.find((x) => x.repo === form?.repo)
			if (form == null || r === undefined || $.model.busy !== null) return $.model
			const next = withAction(r, form, remove)
			return typeof next === "string" ? $.evolve({ actionError: next })
				: $.evolve({ busy: "action", actionError: null }).run(SaveActions.make({ repo: next }).pipe(Command.match({
					onSuccess: () => SettingsMessage.SavedAction(),
					onFailure: (e) => SettingsMessage.RefusedAction({ reason: e.reason }),
				})))
		},
		SavedAction: ($) => $.evolve({ busy: null, action: null, actionError: null }),
		// opens on what's set, else on the first model
		PressedStart: ($, { scope, repo }) => {
			const list = AsyncResult.getOrElse($.queries.models, () => models)
			const set = defaultOf(AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value.defaults ?? [] : [], scope, repo ?? undefined)
			const { from: _, ...first } = startingChoice([], list, harnesses.map((x) => x.id), undefined)
			return $.evolve({ start: { scope, repo, choice: set === undefined ? first : { harness: set.harness, model: set.model, effort: set.effort, fast: set.fast } }, startError: null })
		},
		PickedStart: ($, { field, value }) => {
			const form = $.model.start
			if (form == null || (field === "effort" && !Schema.is(Effort)(value))) return $.model
			const c = { ...form.choice, [field]: value }
			const list = AsyncResult.getOrElse($.queries.models, () => models)
			return $.evolve({ start: { ...form, choice: { ...c, ...tuned(list, c.model, c.effort, c.fast) } }, startError: null })
		},
		ToggledStartFast: ($, { on }) => ($.model.start == null ? $.model : $.evolve({ start: { ...$.model.start, choice: { ...$.model.start.choice, fast: on } } })),
		ClosedStart: ($) => $.evolve({ start: null, startError: null }),
		PressedSaveStart: ($, { clear }) => {
			const form = $.model.start
			if (form == null || $.model.busy !== null) return $.model
			return $.evolve({ busy: "start", startError: null }).run(SaveDefaultAgent.make({ scope: form.scope, ...(form.repo === null ? {} : { repo: form.repo }), choice: clear ? null : form.choice }).pipe(Command.match({
				onSuccess: () => SettingsMessage.SavedStart(),
				onFailure: (e) => SettingsMessage.RefusedStart({ reason: e.reason }),
			})))
		},
		SavedStart: ($) => $.evolve({ busy: null, start: null, startError: null }),
		RefusedStart: ($, { reason }) => $.evolve({ busy: null, startError: reason }),
		RefusedAction: ($, { reason }) => $.evolve({ busy: null, actionError: reason }),
		Failed: ($, { reason }) => $.evolve({ busy: null }).send(ToastProvider, showToast({ id: "settings-failed", title: "That didn't work", description: reason, variant: "danger" })),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const page = h.props.page
		if (!AsyncResult.isSuccess(h.queries.settings)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.settings, { label: "Loading settings", fill: true, retry: SettingsMessage.PressedRetry(), ready: () => null }))
		const settings = h.queries.settings.value
		const names = AsyncResult.getOrElse(h.queries.repos, () => [])
		const grants = settings.grants ?? []
		const revoking = grants.find((g) => g.id === model.revoking)
		const app = settings.connections.find((c) => c.id === model.app)
		const day = (iso: string) => formatTime(iso, {}, { month: "short", day: "numeric" })
		const list = AsyncResult.getOrElse(h.queries.models, () => models)
		const defaults = settings.defaults ?? []
		const words = (c: AgentChoice) => choiceWords(c, { model: (id) => list.find((m) => m.id === id)?.name ?? id, ...(harnesses.length > 1 ? { harness: (id) => harnesses.find((x) => x.id === id)?.name ?? id } : {}) })
		const firstModel = list[0]?.name ?? "the first model"
		const start = model.start ?? null
		const startSet = start === null ? undefined : defaultOf(defaults, start.scope, start.repo ?? undefined)
		return GroupedList(h, {
			page,
			label: "Settings",
			children: [
				settings.repos.length === 0
					? h.view.key("no-repos").children(EmptyState(h, { title: "No repositories yet", hint: "Connect one, and its settings show here." }))
					: GroupedSection(h, {
						key: "repos",
						title: "Repositories",
						rows: settings.repos.map((r) => h.view.key(r.repo).style(s.entry).prop("accessible", true).children(
							h.text.style(s.name).children(names.find((n) => n.id === r.repo)?.name ?? r.repo),
							...r.setup.map((line, i) => h.text.key(`setup-${i}`).style(s.code).prop("numberOfLines", 1).children(line)),
							r.run !== "" && h.text.style(s.line).children(`Runs ${r.run}`),
							h.text.style(s.line).children(`${r.env.length === 1 ? "1 variable" : `${r.env.length} variables`} · ${limit(r.budget, "No monthly limit")} a month · ${limit(r.turnCap, "no cap")} a turn`),
						)),
					}),
				...settings.repos.map((r) => {
					const actions = r.actions ?? []
					const fallback = r.defaultAction ?? actions[0]?.name
					const repoName = names.find((n) => n.id === r.repo)?.name ?? r.repo
					// a member reads the actions and runs them; owners and admins change them
					const editable = editsActions(r)
					return GroupedSection(h, {
						key: `actions-${r.repo}`,
						title: settings.repos.length > 1 ? `Actions · ${repoName}` : "Actions",
						note: !editable ? "Owners and admins change these. You run them from the terminal."
							: actions.length === 0 ? "No actions yet. Add dev, test or lint to run them from the terminal." : "Run runs the default one. Give a server its port.",
						rows: [
							...actions.map((a, i) => GroupedRow(h, {
								key: a.name,
								label: a.name,
								detail: [a.command.split("\n")[0] ?? "", a.port === undefined ? null : `port ${a.port}`].filter((x) => x !== null && x !== "").join(" · "),
								...(a.name === fallback ? { value: "Default" } : {}),
								...(editable ? { onPress: SettingsMessage.PressedAction({ repo: r.repo, index: i }) } : {}),
								testID: `action-${r.repo}-${a.name}`,
							})),
							editable && GroupedRow(h, { key: "add", label: "Add action", icon: "plus", tone: "accent", role: "button", onPress: SettingsMessage.PressedAction({ repo: r.repo, index: -1 }), testID: `action-add-${r.repo}` }),
						],
					})
				}),
				...settings.repos.map((r) => {
					const editable = editsActions(r)
					const repoName = names.find((n) => n.id === r.repo)?.name ?? r.repo
					const mode = PERMISSIONS.find((p) => p.value === (r.permission ?? "accept_edits")) ?? PERMISSIONS[2]!
					const rules = r.rules ?? []
					return GroupedSection(h, {
						key: `permissions-${r.repo}`,
						title: settings.repos.length > 1 ? `Permissions · ${repoName}` : "Permissions",
						note: !editable ? "Owners and admins change these." : "A rule lifts an ask to a yes, never past the mode. A never always wins.",
						rows: [
							...(editable
								? PERMISSIONS.map((p) => GroupedRow(h, {
									key: p.value, label: p.label, detail: p.hint, role: "button",
									...(p.value === mode.value ? { value: "Chosen" } : { onPress: SettingsMessage.PressedPermission({ repo: r.repo, permission: p.value }) }),
									testID: `permission-${r.repo}-${p.value}`,
								}))
								: [GroupedRow(h, { key: "mode", label: "Agents may", value: mode.label, detail: mode.hint })]),
							...rules.map((rule, i) => GroupedRow(h, {
								key: `${rule.kind}:${rule.pattern}`, label: ruleWords(rule), detail: RULE_KINDS.find((k) => k.value === rule.kind)?.label ?? rule.kind,
								...(editable ? { end: Button(h, { label: "Remove", size: "sm", emphasis: "ghost", onPress: SettingsMessage.PressedRemoveRule({ repo: r.repo, index: i }), disabled: model.busy !== null, testID: `rule-remove-${r.repo}-${i}` }) } : {}),
							})),
							// a new rule: what it matches, and whether it always or never runs
							editable && h.view.key("add-rule").style(s.entry).children(
								SegmentedControl(h, { key: "effect", label: "Rule", value: ruleDraft(model, r.repo).effect, options: [{ value: "allow", label: "Always" }, { value: "deny", label: "Never" }], onChange: (effect) => SettingsMessage.PickedRuleEffect({ repo: r.repo, effect }) }),
								SegmentedControl(h, { key: "kind", label: "Matches", value: ruleDraft(model, r.repo).kind, options: RULE_KINDS.map((k) => ({ value: k.value, label: k.label })), onChange: (kind) => SettingsMessage.PickedRuleKind({ repo: r.repo, kind }) }),
								TextField(h, {
									key: `rule-pattern-${r.repo}`, label: "Pattern", value: ruleDraft(model, r.repo).pattern,
									placeholder: RULE_KINDS.find((k) => k.value === ruleDraft(model, r.repo).kind)?.placeholder ?? "", autoCapitalize: "none", returnKey: "done",
									onChange: (pattern) => SettingsMessage.EditedRule({ repo: r.repo, pattern }), onSubmit: SettingsMessage.PressedAddRule({ repo: r.repo }), testID: `rule-pattern-${r.repo}`,
								}),
								model.ruleError != null && model.rule?.repo === r.repo && h.text.style(s.line).prop("role", "alert").children(model.ruleError),
								Button(h, { label: "Add rule", size: "sm", tone: "accent", busy: model.busy === `rule-${r.repo}`, disabled: model.busy !== null || ruleDraft(model, r.repo).pattern.trim() === "", onPress: SettingsMessage.PressedAddRule({ repo: r.repo }), testID: `rule-add-${r.repo}` }),
							),
						],
					})
				}),
				...(settings.access ?? []).map((a) => {
					const repoName = names.find((n) => n.id === a.repo)?.name ?? a.repo
					const others = managedBy(a, me.id)
					const outcome = model.people?.[a.repo] ?? null
					const ask = (request: string, change: AccessChange) => SettingsMessage.AskedAccess({ repo: a.repo, request, change })
					// the kit's members list draws its own groups, so it sits under the heading rather than in one
					return h.view.key(`people-${a.repo}`).style(s.people).prop("accessibilityLabel", `People in ${repoName}`).children(
						h.text.style(s.peopleHead).prop("role", "heading").children((settings.access ?? []).length > 1 ? `People · ${repoName}` : "People"),
						h.text.style(s.peopleHead).children(accessLine(a, me.id)),
						Members(h, {
							key: `people-${a.repo}`,
							props: {
								people: a.members, roles: REPO_ROLES, me: me.id, editable: others, removable: others, invitations: a.invitations,
								...(managesAccess(a, me.id) ? { invite: { roles: INVITE_ROLES, note: INVITE_NOTE } } : { readOnly: ACCESS_ADMIN_ONLY }),
								removeNote: "Their workspaces stay; open ones move to you.",
								invitation: outcome?._tag === "Accepted" && outcome.request === "invite" && a.invitations.length > 0 ? Redacted.make(inviteLinkOf(a.invitations[a.invitations.length - 1]!.id)) : null,
								outcome,
							},
							onEmit: only({
								RequestedInvite: ({ email, role }) => ask("invite", { _tag: "Invite", email, role }),
								RequestedRole: ({ person, role }) => ask(person, { _tag: "Role", person, role }),
								RequestedRemove: ({ person }) => ask(person, { _tag: "Remove", person }),
								RequestedResend: ({ invitation }) => ask(invitation, { _tag: "Resend", id: invitation }),
								RequestedRevoke: ({ invitation }) => ask(invitation, { _tag: "Revoke", id: invitation }),
							}),
						}),
						a.rules !== undefined && h.text.style(s.peopleHead).prop("role", "heading").children("Branch rules"),
						a.rules !== undefined && BranchRules(h, {
							key: `rules-${a.repo}`,
							props: { label: `Branch rules for ${repoName}`, rules: a.rules, outcome, ...(managesAccess(a, me.id) ? {} : { readOnly: RULES_ADMIN_ONLY }) },
							onEmit: only({
								RequestedSave: ({ rule }) => ask(rule.id, { _tag: "SaveRule", rule }),
								RequestedRemove: ({ id }) => ask(id, { _tag: "RemoveRule", id }),
							}),
						}),
					)
				}),
				GroupedSection(h, {
					key: "defaults",
					title: "Where a new workspace starts",
					note: `Yours wins, then the repository’s, then ${firstModel}. Owners and admins set a repository’s.`,
					rows: [
						{ scope: "person" as const, repo: null, name: "You", editable: true },
						...settings.repos.map((r) => ({ scope: "repo" as const, repo: r.repo, name: names.find((n) => n.id === r.repo)?.name ?? r.repo, editable: editsActions(r) })),
					].map((row) => {
						const set = defaultOf(defaults, row.scope, row.repo ?? undefined)
						return GroupedRow(h, {
							key: `${row.scope}:${row.repo ?? ""}`,
							label: row.name,
							detail: set === undefined ? "Not set" : words(set),
							...(row.editable ? { onPress: SettingsMessage.PressedStart({ scope: row.scope, repo: row.repo }) } : { value: "Admins" }),
							testID: `default-${row.repo ?? "you"}`,
						})
					}),
				}),
				GroupedSection(h, {
					key: "prompts",
					title: "Saved prompts",
					note: settings.prompts.length === 0 ? "No saved prompts. Edit setup, environment and prompts on a computer." : "Edit setup, environment and prompts on a computer.",
					rows: settings.prompts.map((p) => h.view.key(p.name).style(s.entry).prop("accessible", true).children(
						h.text.style(s.code).children(`/${p.name}`),
						p.description !== undefined && h.text.style(s.line).children(p.description),
					)),
				}),
				GroupedSection(h, {
					key: "connections",
					title: "Connected apps",
					note: "Tap one to see what it may do and where.",
					rows: settings.connections.map((c) => GroupedRow(h, {
						key: c.id,
						label: c.name,
						detail: connectionLine(c, settings.repos.length),
						onPress: SettingsMessage.PressedApp({ id: c.id }),
						// a stopped app reconnects from its row; the rest open their detail
						...(c.status === "failed" || c.status === "expired" ? {
							end: Button(h, {
								label: "Reconnect", size: "sm", emphasis: "outline", busy: model.busy === c.id, disabled: model.busy !== null && model.busy !== c.id,
								onPress: SettingsMessage.PressedConnection({ id: c.id, connected: true }), testID: `connection-${c.id}`,
							}),
						} : {}),
						testID: `app-${c.id}`,
					})),
				}),
				settings.grants !== undefined && GroupedSection(h, {
					key: "grants",
					title: "Agent access",
					note: grants.length === 0 ? "No outside tool can use the studio. Make a token on a computer, where the tool that uses it runs." : "Make a token on a computer, where the tool that uses it runs.",
					rows: grants.map((g) => GroupedRow(h, {
						key: g.id,
						label: g.name,
						detail: [
							g.scope === "drive" ? "Read and drive" : "Read",
							g.repo === "*" ? "every repository" : names.find((n) => n.id === g.repo)?.name ?? g.repo,
							g.status === "active" ? `until ${day(g.expiresAt)}` : g.status,
						].join(" · "),
						end: g.status === "active" && Button(h, {
							label: "Revoke", size: "sm", emphasis: "outline", busy: model.busy === g.id, disabled: model.busy !== null && model.busy !== g.id,
							onPress: SettingsMessage.PressedRevoke({ id: g.id }), testID: `revoke-${g.id}`,
						}),
					})),
				}),
				Sheet(h, {
					key: "app", open: app !== undefined, title: app?.name ?? "", size: "lg",
					onOpenChange: (open) => (open ? undefined : SettingsMessage.PressedApp({ id: null })),
					children: app === undefined ? [] : [
						ConnectorCard(h, {
							key: `app-${app.id}`,
							props: connectorOf(app, settings.repos.map((r) => ({ id: r.repo, name: names.find((n) => n.id === r.repo)?.name ?? r.repo })), { busy: model.busy === app.id }),
							onEmit: only({
								RequestedConnect: () => SettingsMessage.PressedConnection({ id: app.id, connected: true }),
								RequestedReconnect: () => SettingsMessage.PressedConnection({ id: app.id, connected: true }),
								RequestedDisconnect: () => SettingsMessage.PressedConnection({ id: app.id, connected: false }),
								RequestedApplies: ({ values }) => SettingsMessage.PickedAppRepos({ id: app.id, values }),
							}),
						}),
					],
				}),
				Sheet(h, {
					key: "action", open: model.action != null, title: model.action == null || model.action.index < 0 ? "New action" : `Edit ${model.action.name.trim() || "action"}`, size: "lg",
					onOpenChange: (open) => (open ? undefined : SettingsMessage.ClosedAction()),
					children: model.action == null ? [] : [
						TextField(h, { key: "name", label: "Name", value: model.action.name, placeholder: "dev", autoCapitalize: "none", onChange: (text) => SettingsMessage.EditedAction({ field: "name", text: text.slice(0, 40) }), testID: "action-name" }),
						TextField(h, { key: "command", label: "Command", value: model.action.command, placeholder: "bun run dev", multiline: true, autoCapitalize: "none", onChange: (text) => SettingsMessage.EditedAction({ field: "command", text }), testID: "action-command" }),
						TextField(h, { key: "port", label: "Port", description: "For a server: the port it listens on.", value: model.action.port, placeholder: "5173", keyboard: "numeric", optional: true, onChange: (text) => SettingsMessage.EditedAction({ field: "port", text }), testID: "action-port", ...(model.actionError == null ? {} : { error: model.actionError }) }),
						Switch(h, { key: "default", label: "Default", description: "Run runs this one when none is picked.", checked: model.action.isDefault, onToggle: (on) => SettingsMessage.ToggledDefault({ on }), testID: "action-default" }),
					],
					footer: [
						model.action != null && model.action.index >= 0 && Button(h, { label: "Remove", tone: "danger", emphasis: "outline", disabled: model.busy !== null, onPress: SettingsMessage.PressedSaveAction({ remove: true }), testID: "action-remove" }),
						Button(h, { label: "Save", tone: "accent", busy: model.busy === "action", busyLabel: "Saving…", onPress: SettingsMessage.PressedSaveAction({ remove: false }), testID: "action-save" }),
					],
				}),
				Sheet(h, {
					key: "start", open: start !== null, size: "lg",
					title: start === null ? "" : start.scope === "person" ? "Your default" : `Default for ${names.find((n) => n.id === start.repo)?.name ?? start.repo ?? ""}`,
					onOpenChange: (open) => (open ? undefined : SettingsMessage.ClosedStart()),
					children: start === null ? [] : [
						...AgentFields(h, {
							choice: start.choice, list,
							picked: (field, value) => SettingsMessage.PickedStart({ field, value }),
							toggledFast: (on) => SettingsMessage.ToggledStartFast({ on }),
						}),
						model.startError != null && h.text.key("start-error").style(s.line).prop("role", "alert").prop("accessibilityLiveRegion", "polite").children(model.startError),
					],
					footer: [
						startSet !== undefined && Button(h, { label: "Clear", tone: "danger", emphasis: "outline", disabled: model.busy !== null, onPress: SettingsMessage.PressedSaveStart({ clear: true }), testID: "default-clear" }),
						Button(h, { label: "Save", tone: "accent", busy: model.busy === "start", busyLabel: "Saving…", onPress: SettingsMessage.PressedSaveStart({ clear: false }), testID: "default-save" }),
					],
				}),
				ConfirmDialog(h, {
					key: "revoke-grant",
					open: revoking !== undefined,
					title: revoking === undefined ? "" : `Revoke ${revoking.name}?`,
					description: "Its token stops working for good. A new grant gets a new token.",
					confirmLabel: "Revoke grant",
					onCancel: SettingsMessage.PressedRevoke({ id: null }),
					onConfirm: SettingsMessage.ConfirmedRevoke({ id: revoking?.id ?? "" }),
				}),
			],
		})
	},
})
