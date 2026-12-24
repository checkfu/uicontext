import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Redacted } from "effect"
import { Badge } from "./Badge.ts"
import { Button } from "./Button.ts"
import {
	busyWith,
	ClientGrantsEvents,
	ClientGrantsLogic,
	ClientGrantsMessage,
	ClientGrantsProps,
	grantLifetimes,
	grantsInOrder,
	levelWords,
	lifetimeWords,
} from "./ClientGrants.core.ts"
import { CopyButton } from "./CopyButton.ts"
import { clientSetup, grantStands } from "./domain/ClientGrant.ts"
import { refusalOf } from "./domain/Outcome.ts"
import { relativeTime } from "./domain/Time.ts"
import { only } from "./Emit.ts"
import { FormField, Input, Select } from "./FormControls.ts"
import { labels, localeOf } from "./Locale.ts"
import { clientGrantsLabels } from "./locale/en/clientGrants.ts"
import { ShownOnce } from "./Secret.ts"
import { sx } from "./Sx.ts"
import { color, corner, family, font, leading, space, stroke, weight } from "./tokens.stylex.ts"

// Grants for outside AI clients: a form to make one, its token once with setup to paste, and the
// grants that stand, each with Revoke behind a confirmation. Ended grants stay listed, dimmed.
//
//   ClientGrants(h, { props: { grants, now, appName: "Workflows", url: "https://example.com/mcp", made, outcome },
//     onEmit: only({ RequestedGrant: ({ request }) => Msg.AskedGrant({ request }), RequestedRevoke: ({ id }) => Msg.AskedRevoke({ id }), RequestedDismiss: () => Msg.PutTokenAway() }) })

export { ClientGrantsEvents, ClientGrantsProps }

const { t } = labels(clientGrantsLabels)

const styles = stylex.create({
	root: { display: "grid", gap: space.xl, minWidth: 0 },
	form: {
		display: "grid", gap: space.lg, padding: space.lg, minWidth: 0,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel,
	},
	made: { display: "grid", gap: space.lg, minWidth: 0 },
	heading: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg },
	levels: { display: "grid", gap: space.xs, margin: 0, padding: 0, borderWidth: 0, minWidth: 0 },
	legend: { padding: 0, marginBlockEnd: space.xs, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	level: {
		display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", columnGap: space.sm, alignItems: "baseline", cursor: "pointer",
		paddingBlock: space.sm, paddingInline: space.md, borderRadius: corner.control,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: { default: color.line, ":has(:checked)": color.fg },
	},
	levelName: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	levelHint: { gridColumn: "2", fontSize: font.xs, color: color.muted, textWrap: "pretty" },
	pair: { display: "grid", gap: space.lg, alignItems: "start", gridTemplateColumns: { default: "minmax(0, 2fr) minmax(0, 1fr)", "@container (max-width: 520px)": "minmax(0, 1fr)" } },
	actions: { display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap" },
	refused: { margin: 0, fontSize: font.sm, color: color.danger },
	setup: { display: "grid", gap: space.sm, minWidth: 0 },
	setupHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	setupLabel: { margin: 0, fontSize: font.sm, color: color.muted },
	code: {
		direction: "ltr",
		margin: 0, padding: space.md, borderRadius: corner.control, backgroundColor: color.raised, color: color.fg,
		fontFamily: family.mono, fontSize: font.xs, lineHeight: leading.prose, whiteSpace: "pre-wrap", overflowWrap: "anywhere",
	},
	list: {
		listStyle: "none", margin: 0, padding: 0, display: "grid",
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, overflow: "hidden",
	},
	row: {
		display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap", minWidth: 0, paddingBlock: space.md, paddingInline: space.lg,
		borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line,
	},
	// an ended grant reads quieter by its name, not by fading the row, so its words keep their contrast
	ended: { color: color.muted },
	text: { display: "grid", gap: space.xxs, flexGrow: 1, flexBasis: "16rem", minWidth: 0 },
	name: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	clip: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
	meta: { fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	ask: { margin: 0, fontSize: font.sm, color: color.fg, flexBasis: "100%" },
	none: { margin: 0, fontSize: font.sm, color: color.muted },
})

const levelTone = { 1: "neutral", 2: "info", 3: "warning" } as const

export const ClientGrants = /* @__PURE__ */ Html.component(ClientGrantsLogic).make({
	view: (h, model) => {
		const p = h.props
		const locale = localeOf(h, p.locale)
		const busy = busyWith(p)
		const refusal = refusalOf(p.outcome)
		const id = h.id("client-grants")
		const made = p.made ?? null
		const grants = grantsInOrder(p)
		const levelName = (level: 1 | 2 | 3) => t(h, levelWords[level - 1]!.label)
		return h.div.attrs({ ...sx(styles.root) }).children(
			made !== null
				? h.section.key("made").attrs({ "aria-label": t(h, "clientGrants.tokenFor", { client: made.client }), ...sx(styles.made) }).children(
					ShownOnce(h, {
						key: "token",
						props: { label: t(h, "clientGrants.tokenFor", { client: made.client }), value: made.token, description: t(h, "clientGrants.tokenHint"), doneLabel: t(h, "clientGrants.done") },
						onEmit: only({ RequestedDone: () => ClientGrantsMessage.ClickedDone() }),
					}),
					...clientSetup({ appName: p.appName, url: p.url, token: Redacted.value(made.token) }).map((setup) => {
						const what = t(h, setup.id === "config" ? "clientGrants.setupConfig" : "clientGrants.setupCheck")
						return h.div.key(setup.id).attrs(sx(styles.setup)).children(
							h.div.attrs(sx(styles.setupHead)).children(
								h.p.attrs(sx(styles.setupLabel)).children(what),
								CopyButton(h, { key: `copy-${setup.id}`, props: { value: setup.text, label: t(h, "clientGrants.copy"), accessibleName: t(h, "clientGrants.copyNamed", { what }) } }),
							),
							h.pre.attrs({ "aria-label": what, ...sx(styles.code) }).children(setup.text),
						)
					}),
				)
				: h.form.key("form").attrs({ "aria-labelledby": `${id}-make`, novalidate: "", ...sx(styles.form) }).on("submit", ClientGrantsMessage.ClickedMake()).children(
					h.h3.attrs({ id: `${id}-make`, ...sx(styles.heading) }).children(t(h, "clientGrants.make")),
					FormField(h, {
						id: `${id}-client`,
						label: t(h, "clientGrants.client"),
						description: t(h, "clientGrants.clientHint"),
						...(model.problem === "client" ? { error: t(h, "clientGrants.clientProblem") } : {}),
					}, (attrs) =>
						Input(h).attrs({ ...attrs, name: "client", autocomplete: "off", maxlength: "100" }).value(model.client).on("input", ({ value }) => ClientGrantsMessage.TypedClient({ text: value }))),
					h.fieldset.attrs(sx(styles.levels)).children(
						h.legend.attrs(sx(styles.legend)).children(t(h, "clientGrants.level")),
						...levelWords.map((w) =>
							h.label.key(String(w.level)).attrs(sx(styles.level)).children(
								h.input.attrs({ type: "radio", name: `${id}-level`, value: String(w.level) }).checked(model.level === w.level).on("change", () => ClientGrantsMessage.PickedLevel({ level: w.level })),
								h.span.attrs(sx(styles.levelName)).children(t(h, w.label)),
								h.span.attrs(sx(styles.levelHint)).children(t(h, w.hint)),
							)),
					),
					h.div.attrs(sx(styles.pair)).children(
						FormField(h, { id: `${id}-reach`, label: t(h, "clientGrants.reach"), optional: true, description: p.reachHint ?? t(h, "clientGrants.reachHint") }, (attrs) =>
							Input(h).attrs({ ...attrs, name: "reach", autocomplete: "off" }).value(model.reach).on("input", ({ value }) => ClientGrantsMessage.TypedReach({ text: value }))),
						FormField(h, { id: `${id}-lifetime`, label: t(h, "clientGrants.lifetime") }, (attrs) =>
							Select(h).attrs({ ...attrs, name: "lifetime" }).value(String(model.lifetime)).on("change", ({ value }) => ClientGrantsMessage.PickedLifetime({ lifetime: Number(value) })).children(
								...grantLifetimes.map((ms) => {
									const words = lifetimeWords(ms)
									return h.option.key(String(ms)).attrs({ value: String(ms) }).children(t(h, words.key, { n: words.n }))
								}),
							)),
					),
					h.div.attrs(sx(styles.actions)).children(
						Button(h, { tone: "primary" }).attrs({ type: "submit", "aria-busy": busy === "make" ? "true" : undefined }).disabled(busy !== null).children(busy === "make" ? t(h, "clientGrants.making") : t(h, "clientGrants.make")),
						refusal !== null && p.outcome?.request === "make" && h.p.attrs({ role: "alert", ...sx(styles.refused) }).children(refusal),
					),
				),
			h.section.attrs({ "aria-labelledby": `${id}-grants`, ...sx(styles.setup) }).children(
				h.h3.attrs({ id: `${id}-grants`, ...sx(styles.heading) }).children(t(h, "clientGrants.standing")),
				grants.length === 0
					? h.p.attrs(sx(styles.none)).children(t(h, "clientGrants.none"))
					: h.ul.attrs({ "aria-labelledby": `${id}-grants`, ...sx(styles.list) }).children(grants.map((g) => {
						const stands = grantStands(g, p.now)
						const where = g.reach.length === 0 ? t(h, "clientGrants.everywhere") : t(h, "clientGrants.only", { places: g.reach.join(", ") })
						const ends = stands ? t(h, "clientGrants.ends", { when: relativeTime(g.expiresAt, p.now, { locale }) }) : t(h, "clientGrants.ended")
						const used = g.lastUsedAt === undefined ? t(h, "clientGrants.noCalls") : t(h, "clientGrants.lastCall", { when: relativeTime(g.lastUsedAt, p.now, { locale }) })
						const asking = model.confirming === g.id
						const refused = p.outcome?.request === g.id ? refusal : null
						return h.li.key(g.id).attrs({ "aria-label": g.client, ...sx(styles.row) }).children(
							h.div.attrs(sx(styles.text)).children(
								h.span.attrs(sx(styles.name)).children(
									h.span.attrs({ dir: "auto", ...sx(styles.clip, !stands && styles.ended) }).children(g.client),
									Badge(h, { tone: levelTone[g.level], size: "sm" }).children(levelName(g.level)),
								),
								h.span.attrs(sx(styles.meta)).children(`${where} · ${ends} · ${used}`),
							),
							...(!stands ? [] : asking
								? [
									h.p.attrs({ role: "status", ...sx(styles.ask) }).children(t(h, "clientGrants.revokeAsk", { client: g.client })),
									Button(h, { tone: "danger", size: "sm" }).disabled(busy !== null).on("click", ClientGrantsMessage.ConfirmedRevoke({ id: g.id })).children(t(h, "clientGrants.revoke")),
									Button(h, { size: "sm", emphasis: "ghost" }).on("click", ClientGrantsMessage.ClickedKeep()).children(t(h, "clientGrants.keep")),
								]
								: [Button(h, { size: "sm" }).attrs({ "aria-label": t(h, "clientGrants.revokeNamed", { client: g.client }) }).disabled(busy === g.id).on("click", ClientGrantsMessage.ClickedRevoke({ id: g.id })).children(t(h, "clientGrants.revoke"))]),
							refused !== null && h.p.attrs({ role: "alert", ...sx(styles.refused, styles.ask) }).children(refused),
						)
					})),
			),
		)
	},
})
