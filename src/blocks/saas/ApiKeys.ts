import { Component } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Badge } from "../../Badge.ts"
import { Button } from "../../Button.ts"
import { Dialog, DialogBody } from "../../Dialog.ts"
import { FormField, Input, Select } from "../../FormControls.ts"
import { SettingsBody, SettingsSection, sectionLevel } from "../../Settings.ts"
import { ShownOnce } from "../../Secret.ts"
import { RadioGroup } from "../../RadioGroup.ts"
import { sx } from "../../Sx.ts"
import { color, corner, font, space, stroke, weight, family } from "../../tokens.stylex.ts"
import { FormAlert } from "./AuthFrame.ts"
import { errorOf, isPending, outcomeOf } from "./form.ts"
import { PathIcon, keyIcon, plusIcon } from "./Icons.ts"
import { accessLabel, accessOptions, ApiKeysLogic, ApiKeysMessage, apiKeysCopy, asks, expiryOptions, nameProblem } from "./ApiKeys.core.ts"

export { accessOptions, ApiAccess, ApiKey, ApiKeyAsk, ApiKeysCopy, ApiKeysEvents, ApiKeysMessage, ApiKeysModel, ApiKeysProps, expiryOptions } from "./ApiKeys.core.ts"

// API keys in the browser: a settings card listing every key, a dialog to create one that then shows
// the whole key once with Copy, and a confirm before revoking. The rules are the core's
// (./ApiKeys.core.ts); this adds where focus goes.

const NameInput = /* @__PURE__ */ Html.ref("ApiKeys.name", "input")
const silent = () => Component.noop

const styles = stylex.create({
	list: { margin: 0, padding: 0, listStyle: "none" },
	// the key, what it is, and Revoke at the end of the line at any width: the words wrap, the button stays
	row: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", alignItems: "start", gap: { default: space.md, "@container (min-width: 560px)": space.lg }, paddingBlock: space.lg },
	rowBorder: { borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	icon: { display: "grid", placeItems: "center", width: 36, height: 36, flexShrink: 0, borderRadius: corner.control, backgroundColor: color.raised, color: color.muted },
	text: { display: "grid", gap: space.xs, minWidth: 0, alignSelf: "center" },
	main: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", fontWeight: weight.medium, overflowWrap: "anywhere" },
	prefix: { fontFamily: family.mono, fontSize: font.xs, color: color.muted, paddingInline: space.xs, borderRadius: corner.tag, backgroundColor: color.raised },
	sub: { fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	expired: { color: color.danger },
	empty: { display: "grid", justifyItems: "center", gap: space.sm, paddingBlock: 40, textAlign: "center" },
	emptyTitle: { margin: 0, fontWeight: weight.medium },
	emptyHint: { margin: 0, fontSize: font.sm, color: color.muted, maxWidth: "44ch" },
	form: { display: "grid", gap: space.xl },
	usage: { direction: "ltr", margin: 0, marginBottom: space.md, padding: space.md, borderRadius: corner.control, backgroundColor: color.raised, fontFamily: family.mono, fontSize: font.xs, whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
})

export const ApiKeys = /* @__PURE__ */ Html.component(ApiKeysLogic).make({
	update: {
		// after the core's step: the name field takes focus when the form opens, or when it's missing
		ClickedCreate: ($) => $.run(HtmlCommand.focus(NameInput, silent)),
		SubmittedCreate: ($) => ($.model.tried && $.model.name.trim() === "" ? $.run(HtmlCommand.focus(NameInput, silent)) : $.model),
	},
	view: (h, model) => {
		const props = h.props
		const create = outcomeOf(props.outcome, "create")
		const created = props.created ?? null
		const revoking = props.keys.find((k) => k.id === model.revoking)
		const revokeRefused = props.outcome?._tag === "Refused" && props.outcome.request.startsWith("revoke:") ? props.outcome.reason : null
		const words = apiKeysCopy(props.copy)
		const problem = nameProblem(model, words.noun)
		const showAccess = asks(props, "access")
		return h.div.children(
			SettingsBody(h, {
				headingLevel: props.headingLevel ?? 1,
				title: words.title,
				lead: words.lead,
				children: [
					revokeRefused !== null && FormAlert(h, { tone: "danger", text: revokeRefused }),
					SettingsSection(h, {
					headingLevel: sectionLevel(props.headingLevel),
						title: words.section,
						description: words.description,
						aside: [Button(h, { size: "sm", tone: "primary" }).on("click", ApiKeysMessage.ClickedCreate()).children(PathIcon(h, plusIcon, 14), words.create)],
						children:
							[props.usage !== undefined && h.pre.attrs(sx(styles.usage)).children(props.usage),
							props.keys.length === 0
								? h.div.attrs(sx(styles.empty)).children(
										h.span.attrs(sx(styles.icon)).children(PathIcon(h, keyIcon, 18)),
										h.p.attrs(sx(styles.emptyTitle)).children(words.empty),
										h.p.attrs(sx(styles.emptyHint)).children(words.emptyHint),
									)
								: h.ul.attrs(sx(styles.list)).children(
										props.keys.map((key, i) => {
											const busy = isPending(props.outcome, `revoke:${key.id}`)
											return h.li.key(key.id).attrs(sx(styles.row, i > 0 && styles.rowBorder)).children(
												h.span.attrs(sx(styles.icon)).children(PathIcon(h, keyIcon, 18)),
												h.div.attrs(sx(styles.text)).children(
													h.span.attrs(sx(styles.main)).children(
														key.name,
														h.code.attrs({ "aria-label": `Starts with ${key.prefix}`, ...sx(styles.prefix) }).children(`${key.prefix}…`),
														showAccess && Badge(h, { tone: key.access === "admin" ? "warning" : "neutral" }).children(accessLabel[key.access]),
													),
													h.span.attrs(sx(styles.sub)).children(
														`${key.created} · ${key.lastUsed}`,
														key.expires !== undefined && [" · ", h.span.attrs(sx(key.expired && styles.expired)).children(key.expires)],
													),
												),
												Button(h, { size: "sm", emphasis: "ghost", tone: "danger" })
													.attr("aria-label", `Revoke ${key.name}`)
													.attr("aria-disabled", busy ? "true" : undefined)
													.on("click", ApiKeysMessage.ClickedRevoke({ id: key.id }))
													.children(busy ? "Revoking…" : "Revoke"),
											)
										}),
									)],
					}),
				],
			}),
			Dialog(h, {
				key: "api-key-create",
				open: model.creating,
				onOpenChange: () => created === null ? ApiKeysMessage.ClosedCreate() : ApiKeysMessage.ClickedDoneShownOnce(),
				...(created !== null
					? {
							title: `“${created.name}” is ready`,
							description: `Copy the ${words.noun} now. You won’t see it again; if you lose it, create a new one.`,
							children: DialogBody(h, [ShownOnce(h, {
								props: { label: words.secret, value: created.value, description: "Store it in your secrets manager or environment.", doneLabel: "I’ve copied it" },
								onEmit: { RequestedDone: () => ApiKeysMessage.ClickedDoneShownOnce() },
							})]),
						}
					: {
							title: words.createTitle,
							onSubmit: ApiKeysMessage.SubmittedCreate(),
							children: DialogBody(h, [h.div.attrs(sx(styles.form)).children(
										create?._tag === "Refused" && FormAlert(h, { tone: "danger", text: create.reason }),
										FormField(h, { id: "api-key-name", label: "Name", description: `What uses it: “${words.namePlaceholder}”.`, ...errorOf(problem) }, (attrs) =>
											Input(h, { invalid: problem !== undefined }).ref(NameInput).attrs({ ...attrs, name: "name", autocomplete: "off", maxlength: "60" }).value(model.name).on("input", ({ value }) => ApiKeysMessage.UpdatedName({ name: value })),
										),
										showAccess && FormField(h, { id: "api-key-access", label: "Access", group: true }, (field) =>
											RadioGroup(h, { id: "api-key-access-option", value: model.access, options: accessOptions, onChange: (access) => ApiKeysMessage.PickedAccess({ access }), field }),
										),
										asks(props, "expires") && FormField(h, { id: "api-key-expires", label: "Expires after" }, (attrs) =>
											Select(h).attrs({ ...attrs, name: "expires" }).on("change", ({ value }) => ApiKeysMessage.PickedExpiry({ expires: value })).children(
												expiryOptions.map((o) => h.option.key(o.value).attrs({ value: o.value, selected: o.value === model.expires ? "" : undefined }).children(o.label)),
											),
										),
									)]),
							footer: [
								Button(h).on("click", ApiKeysMessage.ClosedCreate()).children("Cancel"),
								Button(h, { tone: "primary", type: "submit" }).attr("aria-disabled", isPending(create) ? "true" : undefined).children(isPending(create) ? "Creating…" : words.create),
							],
						}),
			}),
			Dialog(h, {
				key: "api-key-revoke",
				open: revoking !== undefined,
				alert: true,
				size: "sm",
				title: `Revoke “${revoking?.name ?? ""}”?`,
				description: `Anything using this ${words.noun} stops working at once. You can’t undo this.`,
				onOpenChange: () => ApiKeysMessage.ClosedRevoke(),
				children: [],
				footer: [
					Button(h).on("click", ApiKeysMessage.ClosedRevoke()).children("Cancel"),
					Button(h, { tone: "danger" }).on("click", ApiKeysMessage.ConfirmedRevoke()).children(`Revoke ${words.noun}`),
				],
			}),
		)
	},
})
