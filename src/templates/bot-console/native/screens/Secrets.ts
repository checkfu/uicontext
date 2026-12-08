import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatTime } from "../../../../domain/Time.ts"
import { accepted, Outcome, pendingOf, pending, refused } from "../../../../domain/Outcome.ts"
import { Button } from "../../../../native/Button.ts"
import { Callout } from "../../../../native/Callout.ts"
import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { StatusBadge } from "../../../../native/StatusBadge.ts"
import { Switch } from "../../../../native/Switch.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { type BotSecret, timeZone } from "../../domain/Bot.ts"
import { ListAccounts } from "../../queries/ListAccounts.ts"
import { ListSecrets, ReloadSecrets } from "../../queries/ListSecrets.ts"
import { WatchBots } from "../../queries/WatchBots.ts"
import { BotsRoute } from "../../routes.ts"
import { accountLine, loginsOf, requestOf } from "../../secrets.ts"
import { ChangeSecret, SecretChange, ShareAccount } from "../../writes.ts"

// A bot's secrets on a phone: where each website sign-in stands, with Sign in and Take over, and
// every key and login by name and site, with Remove, and each app's account, shared with the team or
// each person's own. A value goes in on the web, where it's typed straight into the vault; a phone
// never holds one.

const SecretsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	RequestedChange: { change: SecretChange },
	SucceededChange: { request: Schema.String },
	FailedChange: { request: Schema.String, reason: Schema.String },
	PressedRemove: { secret: Schema.String },
	CancelledRemove: {},
	PressedTakeOver: {},
	ToggledShare: { app: Schema.String, shared: Schema.Boolean },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.lg, paddingBottom: t.space.xxl },
	hint: { ...t.type.meta, color: t.color.muted },
	heading: { ...t.type.cardTitle, color: t.color.fg },
	section: { gap: t.space.sm },
	row: { gap: t.space.xs, paddingVertical: t.space.md },
	rowHead: { flexDirection: "row", alignItems: "center", gap: t.space.sm, flexWrap: "wrap" },
	name: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg, flexShrink: 1 },
	code: { ...t.type.code, fontSize: t.font.xs, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	note: { ...t.type.body, color: t.color.fg },
	refusal: { ...t.type.meta, color: t.color.danger },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
} as const))

export const SecretsScreen = Native.component({
	name: "SecretsScreen",
	props: Schema.Struct({ bot: Schema.String }),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome), removing: Schema.NullOr(Schema.String) }),
	message: SecretsMessage,
	reads: { theme: themeSource },
	queries: {
		secrets: { query: ListSecrets, args: ({ props }) => ({ bot: props.bot }) },
		accounts: { query: ListAccounts, args: ({ props }) => ({ bot: props.bot }) },
		bots: { query: WatchBots, args: () => ({}) },
	},
}).make({
	init: () => ({ outcome: null, removing: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadSecrets.make({ bot: $.props.bot })),
		RequestedChange: ($, { change }) => {
			const request = requestOf(change)
			return $.evolve({ outcome: pending(request), removing: null }).run(ChangeSecret.make({ bot: $.props.bot, change }).pipe(Command.match({
				onSuccess: () => SecretsMessage.SucceededChange({ request }),
				onFailure: (e) => SecretsMessage.FailedChange({ request, reason: e.reason }),
			})))
		},
		SucceededChange: ($, { request }) => $.evolve({ outcome: accepted(request) }),
		FailedChange: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		PressedRemove: ($, { secret }) => $.evolve({ removing: secret }),
		CancelledRemove: ($) => $.evolve({ removing: null }),
		ToggledShare: ($, { app, shared }) => {
			const request = `share:${app}`
			return $.evolve({ outcome: pending(request) }).run(ShareAccount.make({ bot: $.props.bot, app, shared }).pipe(Command.match({
				onSuccess: () => SecretsMessage.SucceededChange({ request }),
				onFailure: (e) => SecretsMessage.FailedChange({ request, reason: e.reason }),
			})))
		},
		// the bot's conversation shows its screen when it asks for you
		PressedTakeOver: ($) => $.run(Router.push(BotsRoute, BotsRoute.Bot({ params: { bot: $.props.bot } })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		if (!AsyncResult.isSuccess(h.queries.secrets)) return h.view.style(s.screen).children(QueryView(h, h.queries.secrets, { label: "Loading the secrets", fill: true, retry: SecretsMessage.PressedRetry(), ready: () => null }))
		const secrets = h.queries.secrets.value
		const found = AsyncResult.getOrElse(h.queries.bots, () => []).find((b) => b.id === h.props.bot)
		const name = found?.name ?? "This bot"
		const locked = found?.locked
		const logins = loginsOf(secrets)
		const inFlight = pendingOf(model.outcome)
		const refusalFor = (request: string) => (model.outcome?._tag === "Refused" && model.outcome.request === request ? model.outcome.reason : null)
		const removing = secrets.find((x) => x.id === model.removing)
		const saved = (x: BotSecret) => `Saved ${formatTime(x.savedAt, { locale: "en-US", timeZone }, { month: "short", day: "numeric" })} by ${x.savedBy}`
		return h.scroll.style(s.screen).contentContainerStyle(s.content).children(
			locked !== undefined && Callout(h, { tone: "info" }, locked),
			h.text.style(s.hint).children(`${name} writes a secret's name, like $PORTLINE_API_KEY. The vault puts the value in on the way to that one site, so ${name} never sees it.`),
			h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children("Website logins"),
				logins.length === 0 && h.text.style(s.hint).children(`${name} has no logins.`),
				...logins.map((login, i) => {
					const request = `signin:${login.id}`
					const refusal = refusalFor(request)
					return h.view.key(login.id).style(s.row).prop("testID", `login-${login.id}`).children(
						h.view.style(s.rowHead).children(h.text.style(s.name).children(login.host), StatusBadge(h, { tone: login.stage.tone, label: login.stage.label })),
						h.text.style(s.meta).children(`${login.username} · $${login.name}`),
						login.note !== undefined && h.text.style(s.note).children(login.note),
						(login.canSignIn || login.needsPerson) && h.view.style(s.actions).children(
							login.canSignIn && Button(h, { label: "Sign in", size: "sm", emphasis: "outline", busy: inFlight === request, busyLabel: "Signing in…", disabled: inFlight !== null, onPress: SecretsMessage.RequestedChange({ change: { _tag: "SignIn", secret: login.id } }) }),
							login.needsPerson && Button(h, { label: "Take over", size: "sm", tone: "primary", onPress: SecretsMessage.PressedTakeOver() }),
						),
						refusal !== null && h.text.style(s.refusal).prop("role", "alert").children(refusal),
						i < logins.length - 1 && RowSeparator(h, { inset: 0 }),
					)
				}),
			),
			AsyncResult.isSuccess(h.queries.accounts) && h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children("Shared accounts"),
				h.text.style(s.hint).children(`Share one account so everyone who works with ${name} uses it, or leave each person to sign in with their own.`),
				h.queries.accounts.value.length === 0 && h.text.style(s.hint).children(`${name} uses no apps yet.`),
				...h.queries.accounts.value.map((a, i, accounts) => {
					const refusal = refusalFor(`share:${a.app}`)
					return h.view.key(a.app).style(s.row).children(
						Switch(h, {
							key: `share-${a.app}`, checked: a.sharedBy !== null, label: a.name, testID: `share-${a.app}`,
							description: accountLine(name, a), disabled: inFlight !== null || locked !== undefined,
							onToggle: (shared) => SecretsMessage.ToggledShare({ app: a.app, shared }),
						}),
						refusal !== null && h.text.style(s.refusal).prop("role", "alert").children(refusal),
						i < accounts.length - 1 && RowSeparator(h, { inset: 0 }),
					)
				}),
			),
			h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children("Vault"),
				secrets.length === 0 && h.text.style(s.hint).children("Nothing saved yet."),
				...secrets.map((x, i) => {
					const refusal = refusalFor(x.id)
					return h.view.key(x.id).style(s.row).prop("testID", `secret-${x.id}`).children(
						h.view.style(s.rowHead).children(h.text.style(s.code).children(x.name), h.text.style(s.meta).children(x.kind === "key" ? "Key" : "Login")),
						h.text.style(s.meta).children(x.kind === "key" ? `Sent only to ${x.host}` : `${x.username ?? ""} · ${x.host}`),
						h.text.style(s.meta).children(saved(x)),
						locked === undefined && h.view.style(s.actions).children(Button(h, { label: "Remove", size: "sm", emphasis: "ghost", busy: inFlight === x.id, busyLabel: "Removing…", disabled: inFlight !== null, onPress: SecretsMessage.PressedRemove({ secret: x.id }) })),
						refusal !== null && h.text.style(s.refusal).prop("role", "alert").children(refusal),
						i < secrets.length - 1 && RowSeparator(h, { inset: 0 }),
					)
				}),
			),
			locked === undefined && Callout(h, { tone: "neutral" }, "Add a secret or change a value on the web. It goes straight into the vault, and nobody can read it back."),
			ConfirmDialog(h, {
				key: "remove-secret",
				open: removing !== undefined,
				title: removing === undefined ? "" : `Remove ${removing.name}?`,
				description: removing === undefined ? "" : removing.kind === "key" ? `Anything that sends $${removing.name} fails until you add it again.` : `${name} can't sign in to ${removing.host} until you add it again.`,
				confirmLabel: removing?.kind === "login" ? "Remove login" : "Remove key",
				onCancel: SecretsMessage.CancelledRemove(),
				onConfirm: SecretsMessage.RequestedChange({ change: { _tag: "Remove", secret: removing?.id ?? "" } }),
			}),
		)
	},
})
