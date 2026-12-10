import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pendingOf, pending, refused } from "../../../domain/Outcome.ts"
import { Button, ButtonLabel } from "../../../Button.ts"
import { only } from "../../../Emit.ts"
import { localeSource } from "../../../Locale.ts"
import { QueryView } from "../../../QueryView.ts"
import { SecretField, SecretValues, Vault, type VaultItem } from "../../../Secret.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { StatusBadge } from "../../../StatusBadge.ts"
import { Switch } from "../../../Switch.ts"
import { InlineNotice } from "../../../InlineNotice.ts"
import { sx } from "../../../Sx.ts"
import { color, font, leading, space, stroke, weight, family } from "../../../tokens.stylex.ts"
import { Bot, type BotSecret, timeZone } from "../domain/Bot.ts"
import { ListAccounts } from "../queries/ListAccounts.ts"
import { ListSecrets, ReloadSecrets } from "../queries/ListSecrets.ts"
import { botHref } from "../routes.ts"
import { BotsLive } from "../services/Bots.ts"
import { accountLine, addOf, loginsOf, requestOf } from "../secrets.ts"
import { ChangeSecret, SecretChange, ShareAccount } from "../writes.ts"

// The keys and website logins a bot uses, in its side panel. The bot writes $NAME; the vault puts
// the value in on the way to that one site, so the bot never sees it. Values go in and never come
// back: Replace types a new one. Each login says where its sign-in stands, and signs in again. An
// owner or manager can share one app account with the whole team, and switch it off again.

const styles = stylex.create({
	frame: { display: "contents" },
	root: { display: "flex", flexDirection: "column", gap: space.lg, padding: space.lg },
	hint: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: leading.body },
	code: { fontFamily: family.mono, fontSize: font.xs, color: color.fg },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	logins: { display: "flex", flexDirection: "column", gap: 0, margin: 0, padding: 0, listStyle: "none" },
	login: {
		display: "flex", flexDirection: "column", gap: space.xs, paddingBlock: space.md,
		borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line,
	},
	loginHead: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
	host: { fontWeight: weight.semibold, fontSize: font.sm, flexGrow: 1, minWidth: 0, overflowWrap: "anywhere" },
	meta: { color: color.muted, fontSize: font.sm, overflowWrap: "anywhere" },
	note: { margin: 0, fontSize: font.sm, color: color.fg },
	actions: { display: "flex", gap: space.sm, flexWrap: "wrap", alignItems: "center" },
	link: { color: color.fg, fontSize: font.sm, fontWeight: weight.medium, textUnderlineOffset: "3px" },
	refusal: { margin: 0, color: color.danger, fontSize: font.sm },
	section: { display: "flex", flexDirection: "column", gap: space.sm },
	accountHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm },
	sectionHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm },
})

/** Every secret as a vault row: its name, what it is, where it goes, and who saved it. */
const vaultItemsOf = (secrets: ReadonlyArray<BotSecret>, outcome: Outcome | null): ReadonlyArray<VaultItem> =>
	secrets.map((s) => ({
		id: s.id,
		name: s.name,
		kind: s.kind === "key" ? "Key" : "Login",
		detail: s.kind === "key" ? `Sent only to ${s.host}` : `${s.username ?? ""} · ${s.host}`,
		saved: { at: s.savedAt, actor: { id: s.savedBy, name: s.savedBy, kind: "person" } },
		...(s.stage === "rejected" ? { expires: "Turned away", expired: true } : {}),
		inputs: [{ name: "value", label: s.kind === "key" ? "New value" : "New password" }],
		removeWarning: s.kind === "key" ? `Anything that sends $${s.name} fails until you add it again.` : `The bot can't sign in to ${s.host} until you add it again.`,
		...(outcome !== null && outcome.request === s.id ? { outcome } : {}),
	}))

export const SecretsPanelMessage = UiSchema.TaggedEnum({
	RequestedChange: { change: SecretChange },
	SucceededChange: { request: Schema.String },
	FailedChange: { request: Schema.String, reason: Schema.String },
	ClickedAdd: { kind: Schema.Literals(["key", "login"]) },
	ClickedCancelAdd: {},
	SubmittedAdd: { values: SecretValues },
	ToggledShare: { app: Schema.String, shared: Schema.Boolean },
	ClickedRetry: {},
})

export const SecretsPanelNoDeps = Html.component({
	name: "SecretsPanel",
	props: Schema.Struct({ bot: Bot }),
	model: Schema.Struct({ adding: Schema.NullOr(Schema.Literals(["key", "login"])), outcome: Schema.NullOr(Outcome) }),
	message: SecretsPanelMessage,
	reads: { locale: localeSource },
	queries: {
		secrets: { query: ListSecrets, args: ({ props }) => ({ bot: props.bot.id }) },
		accounts: { query: ListAccounts, args: ({ props }) => ({ bot: props.bot.id }) },
	},
	restore: () => ({ adding: null, outcome: null }),
}).make({
	init: () => ({ adding: null, outcome: null }),
	update: {
		RequestedChange: ($, { change }) => {
			const request = requestOf(change)
			return $.evolve({ outcome: pending(request) }).run(ChangeSecret.make({ bot: $.props.bot.id, change }).pipe(Command.match({
				onSuccess: () => SecretsPanelMessage.SucceededChange({ request }),
				onFailure: (e) => SecretsPanelMessage.FailedChange({ request, reason: e.reason }),
			})))
		},
		// a new secret's form closes once the vault has it
		SucceededChange: ($, { request }) => $.evolve({ outcome: accepted(request), adding: (a) => (request === "add" ? null : a) }),
		FailedChange: ($, { request, reason }) => $.evolve({ outcome: refused(request, reason) }),
		ClickedAdd: ($, { kind }) => $.evolve({ adding: kind, outcome: null }),
		ClickedCancelAdd: ($) => $.evolve({ adding: null, outcome: null }),
		SubmittedAdd: ($, { values }) => {
			const kind = $.model.adding
			if (kind === null) return $.model
			const change = addOf(kind, values)
			return $.evolve({ outcome: pending("add") }).run(ChangeSecret.make({ bot: $.props.bot.id, change }).pipe(Command.match({
				onSuccess: () => SecretsPanelMessage.SucceededChange({ request: "add" }),
				onFailure: (e) => SecretsPanelMessage.FailedChange({ request: "add", reason: e.reason }),
			})))
		},
		ToggledShare: ($, { app, shared }) => {
			const request = `share:${app}`
			return $.evolve({ outcome: pending(request) }).run(ShareAccount.make({ bot: $.props.bot.id, app, shared }).pipe(Command.match({
				onSuccess: () => SecretsPanelMessage.SucceededChange({ request }),
				onFailure: (e) => SecretsPanelMessage.FailedChange({ request, reason: e.reason }),
			})))
		},
		ClickedRetry: ($) => $.run(ReloadSecrets.make({ bot: $.props.bot.id })),
	},
	view: (h, model) => {
		const { bot } = h.props
		const change = (c: SecretChange) => SecretsPanelMessage.RequestedChange({ change: c })
		const inFlight = pendingOf(model.outcome)
		const locked = bot.locked !== undefined
		// the wrapper only holds whichever state shows
		return h.div.attrs(sx(styles.frame)).children(QueryView(h, h.queries.secrets, {
			label: `Loading ${bot.name}’s secrets`,
			loading: () => SkeletonList(h, { label: `Loading ${bot.name}’s secrets`, shape: "rows", count: 3 }),
			copy: { Unreachable: "Couldn’t load the secrets." },
			retry: SecretsPanelMessage.ClickedRetry(),
			ready: (secrets) => {
				const logins = loginsOf(secrets)
				const adding = model.adding
				return h.div.attrs(sx(styles.root)).children(
					locked && InlineNotice(h, { tone: "info", text: bot.locked ?? "" }),
					h.p.attrs(sx(styles.hint)).children(`${bot.name} writes a secret’s name, like `, h.code.attrs(sx(styles.code)).children("$PORTLINE_API_KEY"), `. The vault puts the value in on the way to that one site, so ${bot.name} never sees it.`),
					adding !== null && SecretField(h, {
						key: `add-${adding}`,
						props: {
							label: adding === "key" ? "New key" : "New login",
							description: adding === "key" ? `${bot.name} can use it only on the site you name.` : `${bot.name} signs in with it on that site only.`,
							saved: null,
							inputs: adding === "key"
								? [
									{ name: "name", label: "Name", secret: false, placeholder: "PORTLINE_API_KEY", autocomplete: "off" },
									{ name: "host", label: "Site", secret: false, placeholder: "api.portline.example", autocomplete: "off" },
									{ name: "value", label: "Value" },
								]
								: [
									{ name: "host", label: "Site", secret: false, placeholder: "millworks.example", autocomplete: "off" },
									{ name: "username", label: "Username", secret: false, autocomplete: "off" },
									{ name: "value", label: "Password" },
								],
							cancel: { label: "Cancel" },
							outcome: model.outcome?.request === "add" ? model.outcome : undefined,
							timeZone,
						},
						onEmit: only({
							RequestedSave: ({ values }) => SecretsPanelMessage.SubmittedAdd({ values }),
							RequestedCancel: () => SecretsPanelMessage.ClickedCancelAdd(),
						}),
					}),
					h.section.attrs({ "aria-labelledby": `signins-${bot.id}`, ...sx(styles.section) }).children(
						h.div.attrs(sx(styles.sectionHead)).children(
							h.h3.attrs({ id: `signins-${bot.id}`, ...sx(styles.heading) }).children("Website logins"),
							adding === null && !locked && Button(h, { size: "sm", emphasis: "ghost" }).on("click", SecretsPanelMessage.ClickedAdd({ kind: "login" })).children("Add login"),
						),
						logins.length === 0
							? h.p.attrs(sx(styles.hint)).children(locked ? `${bot.name} has no logins.` : `${bot.name} has no logins. Add one for a site it should sign in to.`)
							: h.ul.attrs(sx(styles.logins)).children(logins.map((login) => {
								const request = `signin:${login.id}`
								const refusal = model.outcome?._tag === "Refused" && model.outcome.request === request ? model.outcome.reason : null
								return h.li.key(login.id).attrs(sx(styles.login)).children(
									h.div.attrs(sx(styles.loginHead)).children(
										h.span.attrs(sx(styles.host)).children(login.host),
										StatusBadge(h, { tone: login.stage.tone, label: login.stage.label }),
									),
									h.span.attrs(sx(styles.meta)).children(login.username, " · ", h.code.attrs(sx(styles.code)).children(`$${login.name}`)),
									login.note !== undefined && h.p.attrs(sx(styles.note)).children(login.note),
									(login.canSignIn || login.needsPerson) && h.div.attrs(sx(styles.actions)).children(
										login.canSignIn && Button(h, { size: "sm" })
											.disabled(inFlight !== null)
											.on("click", change({ _tag: "SignIn", secret: login.id }))
											.children(ButtonLabel(h, inFlight === request, "Sign in", "Signing in…")),
										login.needsPerson && h.a.attrs({ href: botHref(bot.id), ...sx(styles.link) }).children(`Take over ${bot.name}’s screen`),
									),
									refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
								)
							})),
					),
					AsyncResult.isSuccess(h.queries.accounts) && h.section.attrs({ "aria-labelledby": `accounts-${bot.id}`, ...sx(styles.section) }).children(
						h.h3.attrs({ id: `accounts-${bot.id}`, ...sx(styles.heading) }).children("Shared accounts"),
						h.p.attrs(sx(styles.hint)).children(`Share one account so everyone who works with ${bot.name} uses it, or leave each person to sign in with their own.`),
						h.queries.accounts.value.length === 0
							? h.p.attrs(sx(styles.hint)).children(`${bot.name} uses no apps yet.`)
							: h.ul.attrs(sx(styles.logins)).children(h.queries.accounts.value.map((a) => {
								const request = `share:${a.app}`
								const refusal = model.outcome?._tag === "Refused" && model.outcome.request === request ? model.outcome.reason : null
								return h.li.key(a.app).attrs(sx(styles.login)).children(
									h.div.attrs(sx(styles.accountHead)).children(
										h.span.attrs(sx(styles.host)).children(a.name),
										Switch(h, {
											key: `share-${a.app}`, checked: a.sharedBy !== null, size: "sm",
											disabled: inFlight !== null || locked,
											ariaLabel: `Share ${a.name} with the team`,
											onToggle: (shared) => SecretsPanelMessage.ToggledShare({ app: a.app, shared }),
										}),
									),
									h.span.attrs(sx(styles.meta)).children(accountLine(bot.name, a)),
									refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
								)
							})),
					),
					Vault(h, {
						key: `vault-${bot.id}`,
						props: {
							label: "Vault",
							agentId: `bot-console-vault:${bot.id}`,
							items: locked ? vaultItemsOf(secrets, model.outcome).map((item) => ({ ...item, can: [] })) : vaultItemsOf(secrets, model.outcome),
							...(adding === null && !locked ? { addLabel: "Add key" } : {}),
							emptyTitle: "Nothing saved yet",
							emptyHint: locked ? `${bot.name} has no keys.` : `Add a key for a service ${bot.name} calls.`,
							timeZone,
						},
						onEmit: only({
							RequestedAdd: () => SecretsPanelMessage.ClickedAdd({ kind: "key" }),
							RequestedReplace: ({ id, values }) => {
								const value = values["value"]
								return value === undefined ? undefined : change({ _tag: "Replace", secret: id, value })
							},
							RequestedRemove: ({ id }) => change({ _tag: "Remove", secret: id }),
						}),
					}),
				)
			},
		}))
	},
})

export const SecretsPanel = SecretsPanelNoDeps.pipe(Component.provide(Layer.mergeAll(ListSecrets.layer, ChangeSecret.layer, ListAccounts.layer, ShareAccount.layer).pipe(Layer.provide(BotsLive))))
