import * as Native from "@effect/ui-native/Native"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Component } from "effect/ui"
import { Layer } from "effect"
import { AiDraft } from "../../../native/AiDraft.ts"
import { iconPaths, PathIcon } from "../../../native/Icon.ts"
import { Menu } from "../../../native/Menu.ts"
import { Sheet } from "../../../native/Sheet.ts"
import { pressFeedback, themed, themeOf } from "../../../native/Theme.ts"
import { AiMenuLogic, AiMenuMessage, draftProps, menuEntries, menuShown } from "../ai-menu.ts"
import { titleOfDraft } from "../domain/Assist.ts"
import { AskAssist, DiscardDraft, RateDraft, ReadDraft, SettleDraft, StopDraft } from "../queries/Assist.ts"
import { GetCredits } from "../queries/Credits.ts"
import { AssistLive } from "../services/Assist.ts"
import { CreditsLive } from "../services/Credits.ts"

// The AI menu on a phone. What it does is in ../ai-menu.ts, shared with the browser: a row with the
// page's actions in a sheet, then the draft in a sheet of its own, tall enough to edit. Put the sheet
// away and the draft waits behind a row that brings it back.

const styles = themed((t) => ({
	root: { gap: t.space.sm },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: 44 },
	end: { justifyContent: "flex-end" },
	heading: { ...t.type.body, flex: 1, fontWeight: t.weight.semibold, color: t.color.fg },
	hint: { ...t.type.meta, color: t.color.muted },
	problem: { ...t.type.meta, color: t.color.danger },
	waiting: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: 44, paddingHorizontal: t.space.md, borderRadius: t.corner.card, backgroundColor: t.color.panel },
	waitingText: { ...t.type.body, flex: 1, color: t.color.fg },
	waitingMeta: { ...t.type.meta, color: t.color.muted },
	// without a heading the menu sits at the end of another row: the draft waits as a pill beside it
	pill: { flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: 32, paddingHorizontal: t.space.md, borderRadius: t.corner.pill, backgroundColor: t.color.panel, borderWidth: 1, borderColor: t.color.line },
	pressed: { backgroundColor: t.color.hover },
} as const))

const AiMenuNoDeps = Native.component(AiMenuLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { entity } = h.props
		if (!menuShown(h.props, model, h.queries.credits)) return h.view
		const draft = model.draft
		const busy = draft?.status === "writing" || model.settling
		const titled = h.props.heading !== false
		return h.view.style(s.root).prop("testID", `ai-menu-${entity}`).children(
			h.props.resume === undefined && h.view.style(titled ? s.head : { ...s.head, ...s.end }).children(
				titled && h.text.style(s.heading).prop("role", "heading").children("AI"),
				!titled && draft !== null && model.hidden && Pressable(h, { onPress: AiMenuMessage.ToggledSheet({ open: true }), props: { ...pressFeedback(s.pressed), hitSlop: 6 } })
					.style(s.pill).prop("role", "button").prop("accessibilityLabel", `Open the draft: ${titleOfDraft(draft)}`).prop("testID", "ai-draft-open")
					.children(
						PathIcon(h, iconPaths.spark, { size: 14, color: theme.color.agent }),
						h.text.style(s.waitingMeta).children(draft.status === "writing" ? "Writing…" : "Draft"),
					),
				Menu(h, {
					key: "actions",
					props: { label: "AI actions", title: "Ask the AI", size: "sm", disabled: busy, entries: menuEntries(entity) },
					onEmit: { RequestedPick: ({ value }) => AiMenuMessage.Picked({ value }), RequestedToggle: () => undefined, RequestedPickRadio: () => undefined },
				}),
			),
			draft === null && h.props.resume === undefined && titled && h.text.style(s.hint).children("It reads what’s here, writes a draft, and changes nothing until you confirm."),
			draft === null && model.problem !== null && h.text.style(s.problem).prop("role", "alert").children(model.problem),
			// the draft waits here while its sheet is put away
			titled && draft !== null && model.hidden && Pressable(h, { onPress: AiMenuMessage.ToggledSheet({ open: true }), props: { ...pressFeedback(s.pressed) } })
				.style(s.waiting).prop("role", "button").prop("accessibilityLabel", `Open the draft: ${titleOfDraft(draft)}`).prop("testID", "ai-draft-open")
				.children(
					PathIcon(h, iconPaths.spark, { size: 16, color: theme.color.agent }),
					h.text.style(s.waitingText).prop("numberOfLines", 1).children(titleOfDraft(draft)),
					h.text.style(s.waitingMeta).children(draft.status === "writing" ? "Writing…" : "Draft"),
				),
			draft !== null && Sheet(h, {
				key: "draft",
				open: !model.hidden,
				size: "lg",
				title: titleOfDraft(draft),
				titleHidden: true,
				onOpenChange: (open) => AiMenuMessage.ToggledSheet({ open }),
				children: AiDraft(h, {
					key: draft.id,
					props: draftProps(entity, { ...model, draft }),
					onEmit: {
						RequestedConfirm: ({ destination, text, choice }) => AiMenuMessage.Confirmed({ destination, text, choice }),
						RequestedDiscard: () => AiMenuMessage.Discarded(),
						RequestedStop: () => AiMenuMessage.PressedStop(),
						RequestedClose: () => AiMenuMessage.Closed(),
						RequestedRate: ({ rating }) => AiMenuMessage.Rated({ rating }),
					},
				}),
			}),
		)
	},
})

export const AiMenu = AiMenuNoDeps.pipe(Component.provide(Layer.mergeAll(
	Layer.mergeAll(AskAssist.layer, ReadDraft.layer, StopDraft.layer, SettleDraft.layer, DiscardDraft.layer, RateDraft.layer).pipe(Layer.provide(AssistLive)),
	GetCredits.layer.pipe(Layer.provide(CreditsLive)),
)))
