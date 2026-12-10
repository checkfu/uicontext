import * as Native from "@effect/ui-native/Native"
import { Redacted } from "effect"
import { busyWith, ClientGrantsLogic, ClientGrantsMessage, grantLifetimes, grantsInOrder, levelWords, lifetimeWords } from "../ClientGrants.core.ts"
import { clientSetup, grantStands } from "../domain/ClientGrant.ts"
import { refusalOf } from "../domain/Outcome.ts"
import { relativeTime } from "../domain/Time.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { clientGrantsLabels } from "../locale/en/clientGrants.ts"
import { Badge } from "./Badge.ts"
import { Button } from "./Button.ts"
import { Chip } from "./Chip.ts"
import { CopyButton } from "./CopyButton.ts"
import { RadioGroup } from "./RadioGroup.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

export { ClientGrantsEvents, ClientGrantsProps } from "../ClientGrants.core.ts"

const { t } = labels(clientGrantsLabels)

// Grants for outside AI clients on a phone: the browser's piece (../ClientGrants.core.ts). The token
// shows once with Copy; the setup to paste is one Copy each, since nobody reads a config on a phone.

const styles = themed((t) => ({
	root: { gap: t.space.xl },
	card: { gap: t.space.lg, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	heading: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	label: { ...t.type.meta, fontWeight: t.weight.medium, color: t.color.fg },
	hint: { ...t.type.meta, color: t.color.muted },
	token: { ...t.type.code, padding: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.raised, color: t.color.fg },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	refused: { ...t.type.meta, color: t.color.danger },
	list: { borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	grant: { gap: t.space.xs, paddingVertical: t.space.md, paddingHorizontal: t.space.lg, borderTopWidth: t.stroke.hairline, borderTopColor: t.color.line },
	first: { borderTopWidth: 0 },
	ended: { opacity: 0.6 },
	name: { ...t.type.body, fontWeight: t.weight.medium, color: t.color.fg, flexShrink: 1 },
	confirm: { gap: t.space.sm, padding: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	body: { ...t.type.body, color: t.color.fg },
} as const))

const levelTone = { 1: "neutral", 2: "info", 3: "warning" } as const

export const ClientGrants = /* @__PURE__ */ Native.component(ClientGrantsLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const locale = props.locale ?? localeRead(h)?.locale
		const busy = busyWith(props)
		const refusal = refusalOf(props.outcome)
		const made = props.made ?? null
		const grants = grantsInOrder(props)
		const when = (iso: string) => relativeTime(iso, props.now, locale === undefined ? {} : { locale })
		return h.view.style(s.root).prop("testID", "client-grants").children(
			made !== null
				? h.view.key("made").style(s.card).prop("testID", "client-token").children(
					h.text.style(s.heading).prop("role", "heading").children(t(h, "clientGrants.tokenFor", { client: made.client })),
					h.text.style(s.hint).children(t(h, "clientGrants.tokenHint")),
					h.text.style(s.token).prop("selectable", true).prop("numberOfLines", 2).children(Redacted.value(made.token)),
					...clientSetup({ appName: props.appName, url: props.url, token: Redacted.value(made.token) }).map((setup) => {
						const what = t(h, setup.id === "config" ? "clientGrants.setupConfig" : "clientGrants.setupCheck")
						return h.view.key(setup.id).style(s.row).children(
							CopyButton(h, { key: `copy-${setup.id}`, props: { value: setup.text, label: what, accessibleName: t(h, "clientGrants.copyNamed", { what }) } }),
						)
					}),
					h.view.style(s.row).children(
						CopyButton(h, { key: "copy-token", props: { value: Redacted.value(made.token), label: t(h, "clientGrants.copy") } }),
						Button(h, { label: t(h, "clientGrants.done"), size: "sm", onPress: ClientGrantsMessage.ClickedDone(), testID: "client-token-done" }),
					),
				)
				: h.view.key("form").style(s.card).prop("testID", "client-grant-form").children(
					h.text.style(s.heading).prop("role", "heading").children(t(h, "clientGrants.make")),
					TextField(h, {
						key: "client",
						label: t(h, "clientGrants.client"),
						description: t(h, "clientGrants.clientHint"),
						value: model.client,
						autoCapitalize: "sentences",
						returnKey: "done",
						onChange: (text) => ClientGrantsMessage.TypedClient({ text }),
						...(model.problem === "client" ? { error: t(h, "clientGrants.clientProblem") } : {}),
						testID: "client-grant-name",
					}),
					RadioGroup(h, {
						key: "level",
						label: t(h, "clientGrants.level"),
						value: String(model.level),
						options: levelWords.map((w) => ({ value: String(w.level), label: t(h, w.label), description: t(h, w.hint) })),
						onChange: (value) => ClientGrantsMessage.PickedLevel({ level: Number(value) as 1 | 2 | 3 }),
						testID: "client-grant-level",
					}),
					TextField(h, {
						key: "reach",
						label: t(h, "clientGrants.reach"),
						description: props.reachHint ?? t(h, "clientGrants.reachHint"),
						optional: true,
						value: model.reach,
						autoCapitalize: "none",
						returnKey: "done",
						onChange: (text) => ClientGrantsMessage.TypedReach({ text }),
					}),
					h.view.prop("role", "radiogroup").prop("accessibilityLabel", t(h, "clientGrants.lifetime")).style({ gap: themeOf(h).space.md }).children(
						h.text.style(s.label).prop("importantForAccessibility", "no").children(t(h, "clientGrants.lifetime")),
						h.view.style(s.chips).children(grantLifetimes.map((ms) => {
							const words = lifetimeWords(ms)
							return Chip(h, { label: t(h, words.key, { n: words.n }), selected: model.lifetime === ms, onPress: ClientGrantsMessage.PickedLifetime({ lifetime: ms }) }).key(String(ms))
						})),
					),
					Button(h, { label: t(h, "clientGrants.make"), tone: "accent", busy: busy === "make", busyLabel: t(h, "clientGrants.making"), disabled: busy !== null, onPress: ClientGrantsMessage.ClickedMake(), testID: "client-grant-make" }),
					refusal !== null && props.outcome?.request === "make" && h.text.style(s.refused).prop("role", "alert").children(refusal),
				),
			h.view.style({ gap: themeOf(h).space.md }).children(
				h.text.style(s.heading).prop("role", "heading").children(t(h, "clientGrants.standing")),
				props.grants.length === 0
					? h.text.style(s.hint).children(t(h, "clientGrants.none"))
					: h.view.style(s.list).children(grants.map((g, i) => {
						const stands = grantStands(g, props.now)
						const where = g.reach.length === 0 ? t(h, "clientGrants.everywhere") : t(h, "clientGrants.only", { places: g.reach.join(", ") })
						const ends = stands ? t(h, "clientGrants.ends", { when: when(g.expiresAt) }) : t(h, "clientGrants.ended")
						const used = g.lastUsedAt === undefined ? t(h, "clientGrants.noCalls") : t(h, "clientGrants.lastCall", { when: when(g.lastUsedAt) })
						const level = t(h, levelWords[g.level - 1]!.label)
						const refused = props.outcome?.request === g.id ? refusal : null
						return h.view.key(g.id).style({ ...s.grant, ...(i === 0 ? s.first : {}), ...(stands ? {} : s.ended) }).prop("testID", `grant-${g.id}`).children(
							h.view.style(s.row).children(
								h.text.style(s.name).prop("numberOfLines", 1).children(g.client),
								Badge(h, { label: level, tone: levelTone[g.level], size: "sm" }),
							),
							h.text.style(s.hint).children(`${where} · ${ends} · ${used}`),
							stands && model.confirming !== g.id && h.view.style(s.row).children(
								Button(h, { label: t(h, "clientGrants.revoke"), size: "sm", disabled: busy === g.id, onPress: ClientGrantsMessage.ClickedRevoke({ id: g.id }), testID: `revoke-${g.id}` }).prop("accessibilityLabel", t(h, "clientGrants.revokeNamed", { client: g.client })),
							),
							stands && model.confirming === g.id && h.view.style(s.confirm).children(
								h.text.style(s.body).children(t(h, "clientGrants.revokeAsk", { client: g.client })),
								h.view.style(s.row).children(
									Button(h, { label: t(h, "clientGrants.revoke"), size: "sm", tone: "danger", disabled: busy !== null, onPress: ClientGrantsMessage.ConfirmedRevoke({ id: g.id }), testID: `confirm-revoke-${g.id}` }),
									Button(h, { label: t(h, "clientGrants.keep"), size: "sm", onPress: ClientGrantsMessage.ClickedKeep() }),
								),
							),
							refused !== null && h.text.style(s.refused).prop("role", "alert").children(refused),
						)
					})),
			),
		)
	},
})
