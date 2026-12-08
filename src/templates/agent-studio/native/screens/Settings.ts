import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { formatTime } from "../../../../domain/Time.ts"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { WorkspaceRefused } from "../../domain/Workspace.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ListRepos } from "../../queries/ListRepos.ts"
import { Workspaces } from "../../services/Workspaces.ts"
import { cost } from "../words.ts"

// The studio's settings on a phone: each repository's setup and spend limits and the saved prompts
// to read, the apps to connect or disconnect, and the outside AI tools let in, to revoke. Setup,
// environment, prompts and new tokens are made on a computer, where the tools that use them run.

const SettingsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedConnection: { id: Schema.String, connected: Schema.Boolean },
	PressedRevoke: { id: Schema.NullOr(Schema.String) },
	ConfirmedRevoke: { id: Schema.String },
	Settled: {},
	Failed: { reason: Schema.String },
})

/** Connects an app or disconnects it, then reads the settings again. */
export class SetConnection extends Command.Service<SetConnection>()("agent-studio/native/SetConnection", {
	args: { id: Schema.String, connected: Schema.Boolean },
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
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	body: { padding: t.space.xl, gap: t.space.xl, paddingBottom: 0 },
	// under a large title, which brings its own gap
	titled: { paddingTop: 0 },
	section: { gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	card: { gap: t.space.xs, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold },
	line: { ...t.type.meta, color: t.color.muted },
	code: { ...t.type.meta, color: t.color.fg, fontFamily: t.monospace },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	grow: { flex: 1, gap: t.space.xxs },
	hint: { ...t.type.meta, color: t.color.faint },
	failed: { ...t.type.meta, color: t.color.danger },
} as const))

const limit = (dollars: number | null, none: string) => (dollars === null ? none : cost(dollars))

export const Settings = Native.component({
	name: "Settings",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ busy: Schema.NullOr(Schema.String), revoking: Schema.optional(Schema.NullOr(Schema.String)) }),
	message: SettingsMessage,
	reads: { theme: themeSource },
	queries: { settings: { query: GetSettings, args: () => ({}) }, repos: { query: ListRepos, args: () => ({}) } },
}).make({
	init: () => ({ busy: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadSettings.make({})),
		PressedConnection: ($, { id, connected }) => ($.model.busy !== null ? $.model : $.evolve({ busy: id }).run(SetConnection.make({ id, connected }).pipe(Command.match({
			onSuccess: () => SettingsMessage.Settled(),
			onFailure: (e) => SettingsMessage.Failed({ reason: e.reason }),
		})))),
		PressedRevoke: ($, { id }) => $.evolve({ revoking: id }),
		ConfirmedRevoke: ($, { id }) => ($.model.busy !== null ? $.model : $.evolve({ busy: id, revoking: null }).run(RevokeGrant.make({ id }).pipe(Command.match({
			onSuccess: () => SettingsMessage.Settled(),
			onFailure: (e) => SettingsMessage.Failed({ reason: e.reason }),
		})))),
		Settled: ($) => $.evolve({ busy: null }),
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
		const day = (iso: string) => formatTime(iso, {}, { month: "short", day: "numeric" })
		return h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			h.view.style({ ...s.body, ...(drawsLargeTitle(h, page) ? s.titled : {}) }).children(
				h.view.style(s.section).children(
					h.text.style(s.heading).prop("role", "heading").children("Repositories"),
					settings.repos.length === 0
						? EmptyState(h, { title: "No repositories yet", hint: "Connect one, and its settings show here." })
						: settings.repos.map((r) => h.view.key(r.repo).style(s.card).prop("accessible", true).children(
							h.text.style(s.name).children(names.find((n) => n.id === r.repo)?.name ?? r.repo),
							...r.setup.map((line, i) => h.text.key(`setup-${i}`).style(s.code).prop("numberOfLines", 1).children(line)),
							r.run !== "" && h.text.style(s.line).children(`Runs ${r.run}`),
							h.text.style(s.line).children(`${r.env.length === 1 ? "1 variable" : `${r.env.length} variables`} · ${limit(r.budget, "No monthly limit")} a month · ${limit(r.turnCap, "no cap")} a turn`),
						)),
				),
				h.view.style(s.section).children(
					h.text.style(s.heading).prop("role", "heading").children("Saved prompts"),
					settings.prompts.length === 0
						? h.text.style(s.hint).children("No saved prompts.")
						: settings.prompts.map((p) => h.view.key(p.name).style(s.card).children(
							h.text.style(s.code).children(`/${p.name}`),
							p.description !== undefined && h.text.style(s.line).children(p.description),
						)),
					h.text.style(s.hint).children("Edit setup, environment and prompts on a computer."),
				),
				h.view.style(s.section).children(
					h.text.style(s.heading).prop("role", "heading").children("Connected apps"),
					...settings.connections.map((c) => h.view.key(c.id).style({ ...s.card, ...s.row }).children(
						h.view.style(s.grow).children(
							h.text.style(s.name).children(c.name),
							c.status === "failed" ? h.text.style(s.failed).children("Stopped answering")
								: h.text.style(s.line).children(c.status === "connected" ? `Connected${c.account === undefined ? "" : ` · ${c.account}`}` : c.description ?? "Not connected"),
						),
						Button(h, {
							label: c.status === "connected" ? "Disconnect" : c.status === "failed" ? "Reconnect" : "Connect",
							size: "sm",
							emphasis: c.status === "connected" ? "outline" : "solid",
							busy: model.busy === c.id,
							disabled: model.busy !== null && model.busy !== c.id,
							onPress: SettingsMessage.PressedConnection({ id: c.id, connected: c.status !== "connected" }),
							testID: `connection-${c.id}`,
						}),
					)),
				),
				settings.grants !== undefined && h.view.style(s.section).children(
					h.text.style(s.heading).prop("role", "heading").children("Agent access"),
					grants.length === 0
						? h.text.style(s.hint).children("No outside tool can use the studio.")
						: grants.map((g) => h.view.key(g.id).style({ ...s.card, ...s.row }).children(
							h.view.style(s.grow).children(
								h.text.style(s.name).children(g.name),
								h.text.style(s.line).children([
									g.scope === "drive" ? "Read and drive" : "Read",
									g.repo === "*" ? "every repository" : names.find((n) => n.id === g.repo)?.name ?? g.repo,
									g.status === "active" ? `until ${day(g.expiresAt)}` : g.status,
								].join(" · ")),
							),
							g.status === "active" && Button(h, {
								label: "Revoke", size: "sm", emphasis: "outline", busy: model.busy === g.id, disabled: model.busy !== null && model.busy !== g.id,
								onPress: SettingsMessage.PressedRevoke({ id: g.id }), testID: `revoke-${g.id}`,
							}),
						)),
					h.text.style(s.hint).children("Make a token on a computer, where the tool that uses it runs."),
				),
				ConfirmDialog(h, {
					key: "revoke-grant",
					open: revoking !== undefined,
					title: revoking === undefined ? "" : `Revoke ${revoking.name}?`,
					description: "Its token stops working for good. A new grant gets a new token.",
					confirmLabel: "Revoke grant",
					onCancel: SettingsMessage.PressedRevoke({ id: null }),
					onConfirm: SettingsMessage.ConfirmedRevoke({ id: revoking?.id ?? "" }),
				}),
			),
		)
	},
})
