import * as stylex from "@stylexjs/stylex"
import { Html } from "effect/ui/html"
import { Component } from "effect/ui"
import { Layer } from "effect"
import { AiDraft } from "../../../AiDraft.ts"
import { Menu } from "../../../Menu.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, font, space, weight } from "../../../tokens.stylex.ts"
import { AiMenuLogic, AiMenuMessage, draftProps, menuEntries, menuShown } from "../ai-menu.ts"
import { AskAssist, DiscardDraft, RateDraft, ReadDraft, SettleDraft, StopDraft } from "../queries/Assist.ts"
import { GetCredits } from "../queries/Credits.ts"
import { AssistLive } from "../services/Assist.ts"
import { CreditsLive } from "../services/Credits.ts"

// The AI menu on a page in the browser. What it does is in ../ai-menu.ts, shared with the phone: a
// heading with the page's actions, then the draft the AI writes, to edit and put somewhere.

const nouns = { issue: "issue", project: "project", initiative: "initiative", document: "document", customer: "customer", cycle: "cycle", release: "release", team: "team", view: "view", inbox: "Inbox" } as const

const styles = stylex.create({
	section: { display: "grid", gap: space.sm, paddingTop: space.lg, minWidth: 0 },
	head: { display: "flex", alignItems: "center", gap: space.md, minHeight: 28 },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	bare: { paddingTop: 0 },
	menu: { marginInlineStart: "auto" },
	hint: { margin: 0, fontSize: font.sm, color: color.muted },
	problem: { margin: 0, fontSize: font.sm, color: color.danger },
})

const AiMenuNoDeps = Html.component(AiMenuLogic).make({
	view: (h, model) => {
		const { entity } = h.props
		if (!menuShown(h.props, model, h.queries.credits)) return h.div.attrs({ hidden: "" })
		const busy = model.draft?.status === "writing" || model.settling
		const id = `ai-${entity}-${h.props.ref.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}`
		const titled = h.props.heading !== false && h.props.resume === undefined
		return h.section.attrs({ ...(titled ? { "aria-labelledby": id } : { "aria-label": "AI" }), ...sx(styles.section, !titled && styles.bare) }).children(
			h.props.resume === undefined && h.div.attrs(sx(styles.head)).children(
				titled && h.h2.attrs({ id, ...sx(styles.heading) }).children("AI"),
				h.div.attrs(sx(styles.menu)).children(Menu(h, {
					key: "actions",
					props: { label: "AI actions", size: "sm", align: "end", disabled: busy, entries: menuEntries(entity) },
					onEmit: { RequestedPick: ({ value }) => AiMenuMessage.Picked({ value }), RequestedToggle: () => undefined, RequestedPickRadio: () => undefined },
				})),
			),
			model.draft === null && h.props.resume === undefined && h.p.attrs(sx(styles.hint)).children(`Ask the AI about this ${nouns[entity]}. It reads what’s here, writes a draft, and changes nothing until you confirm.`),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.problem) }).children(model.draft === null ? model.problem : null),
			model.draft !== null && AiDraft(h, {
				key: model.draft.id,
				props: draftProps(entity, { ...model, draft: model.draft }),
				onEmit: {
					RequestedConfirm: ({ destination, text, choice }) => AiMenuMessage.Confirmed({ destination, text, choice }),
					RequestedDiscard: () => AiMenuMessage.Discarded(),
					RequestedStop: () => AiMenuMessage.PressedStop(),
					RequestedClose: () => AiMenuMessage.Closed(),
					RequestedRate: ({ rating }) => AiMenuMessage.Rated({ rating }),
				},
			}),
		)
	},
})

export const AiMenu = AiMenuNoDeps.pipe(Component.provide(Layer.mergeAll(
	Layer.mergeAll(AskAssist.layer, ReadDraft.layer, StopDraft.layer, SettleDraft.layer, DiscardDraft.layer, RateDraft.layer).pipe(Layer.provide(AssistLive)),
	GetCredits.layer.pipe(Layer.provide(CreditsLive)),
)))
