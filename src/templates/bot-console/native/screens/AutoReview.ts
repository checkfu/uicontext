import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { only } from "../../../../Emit.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { SettingList } from "../../../../native/SettingList.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { ChangeAutoReview, ReviewChange, WatchAutoReview } from "../../queries/AutoReview.ts"
import { ALWAYS_ASKS, effectWords, MAX_RULE_LENGTH, type ReviewRule, RuleBook, RuleEffect, ruleOwner, reviewSwitches } from "../../review.ts"

// Auto Review on a phone: the switch (and, for an admin, the team's requirement), the custom rules
// with Delete on each the person may change, and Add rule in a sheet: what the bot wants to do in a
// sentence, and whether review asks first or lets it run.

const Message = UiSchema.TaggedEnum({
	Requested: { change: ReviewChange },
	OpenedAdd: { open: Schema.Boolean },
	Typed: { text: Schema.String },
	PickedEffect: { effect: RuleEffect },
	PickedBook: { book: RuleBook },
	PressedAdd: {},
	Done: { added: Schema.Boolean },
	Refused: { reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.lg, paddingBottom: t.space.xxl },
	lead: { ...t.type.body, color: t.color.muted },
	heading: { ...t.type.cardTitle, color: t.color.fg },
	rules: { borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	rule: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md, paddingHorizontal: t.space.lg, paddingVertical: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	first: { borderTopWidth: 0 },
	text: { flex: 1, minWidth: 0, gap: t.space.sm },
	meta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	words: { ...t.type.body, color: t.color.fg },
	owner: { ...t.type.meta, color: t.color.muted },
	empty: { ...t.type.body, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

export const AutoReviewScreen = Native.component({
	name: "AutoReviewScreen",
	props: Schema.Struct({}),
	model: Schema.Struct({ adding: Schema.Boolean, text: Schema.String, effect: RuleEffect, book: RuleBook, busy: Schema.Boolean, refusal: Schema.NullOr(Schema.String) }),
	message: Message,
	reads: { theme: themeSource },
	queries: { review: { query: WatchAutoReview, args: () => ({}) } },
}).make({
	init: () => ({ adding: false, text: "", effect: "allow_automatically" as const, book: "mine" as const, busy: false, refusal: null }),
	update: {
		Requested: ($, { change }) => ($.model.busy ? $.model : $.evolve({ busy: true, refusal: null }).run(ChangeAutoReview.make({ change }).pipe(
			Command.match({ onSuccess: () => Message.Done({ added: change._tag === "Add" }), onFailure: (e) => Message.Refused({ reason: e.reason }) }),
		))),
		OpenedAdd: ($, { open }) => $.evolve({ adding: open, refusal: null }),
		Typed: ($, { text }) => $.evolve({ text }),
		PickedEffect: ($, { effect }) => $.evolve({ effect }),
		PickedBook: ($, { book }) => $.evolve({ book }),
		PressedAdd: ($) => $.model.busy ? $.model : $.evolve({ busy: true, refusal: null }).run(ChangeAutoReview.make({ change: { _tag: "Add", book: $.model.book, effect: $.model.effect, text: $.model.text } }).pipe(
			Command.match({ onSuccess: () => Message.Done({ added: true }), onFailure: (e) => Message.Refused({ reason: e.reason }) }),
		)),
		Done: ($, { added }) => added
			? $.evolve({ busy: false, adding: false, text: "" }).send(ToastProvider, showToast({ id: "rule-added", title: "Rule added", variant: "success" }))
			: $.evolve({ busy: false }),
		Refused: ($, { reason }) => $.evolve({ busy: false, refusal: reason }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const ask = (change: ReviewChange) => Message.Requested({ change })
		const rule = (item: ReviewRule, book: RuleBook, first: boolean) => h.view.key(`${book}:${item.id}`).style({ ...s.rule, ...(first ? s.first : {}) }).children(
			h.view.style(s.text).children(
				h.text.style(s.words).children(item.text),
				h.view.style(s.meta).children(
					Badge(h, { label: effectWords[item.effect], tone: item.effect === "ask_first" ? "warning" : "neutral", size: "sm" }),
					ruleOwner(item, book) !== null && h.text.style(s.owner).children(ruleOwner(item, book)),
				),
			),
			!item.locked && Button(h, { label: "Delete", size: "sm", emphasis: "ghost", tone: "danger", onPress: ask({ _tag: "Remove", book, rule: item.id }) }),
		)
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
			QueryView(h, h.queries.review, {
				label: "Loading Auto Review",
				ready: (review) => {
					const rules = [...review.team.map((r) => [r, "team"] as const), ...review.mine.map((r) => [r, "mine"] as const)]
					return h.view.style({ gap: themeOf(h).space.lg }).children(
						h.text.style(s.lead).children("Auto Review checks each action before a bot takes it. Your rules say what may run on its own, and what must always ask."),
						SettingList(h, {
							key: "switches",
							props: { label: "Auto Review", items: reviewSwitches(review) },
							onEmit: only({ RequestedSwitch: ({ id, on }) => (id === "required" ? ask({ _tag: "Require", required: on }) : ask({ _tag: "Switch", on })) }),
						}),
						model.refusal !== null && !model.adding && h.text.style(s.error).prop("role", "alert").children(model.refusal),
						h.text.style(s.owner).children(ALWAYS_ASKS),
						h.text.style(s.heading).prop("role", "heading").children("Custom rules"),
						!review.on && h.text.style(s.owner).children("Auto Review is off, so these rules wait until it's on."),
						rules.length === 0
							? h.text.style(s.empty).children("No rules yet. Approve a card and pick Always allow next time, or add one.")
							: h.view.style(s.rules).children(rules.map(([r, book], i) => rule(r, book, i === 0))),
						Button(h, { label: "Add rule", emphasis: "outline", onPress: Message.OpenedAdd({ open: true }), testID: "add-rule" }),
						Sheet(h, {
							key: "add", open: model.adding, title: "Add a rule", size: "lg",
							onOpenChange: (open) => (open ? undefined : Message.OpenedAdd({ open: false })),
							children: [
								TextField(h, {
									key: "rule", label: "When a bot wants to", value: model.text, multiline: true, autoFocus: true,
									placeholder: "Send an email to someone outside our company", onChange: (text) => Message.Typed({ text: text.slice(0, MAX_RULE_LENGTH) }),
									...(model.refusal === null ? {} : { error: model.refusal }),
								}),
								SegmentedControl(h, {
									key: "effect", label: "What review does", value: model.effect,
									options: [{ value: "ask_first", label: "Ask first" }, { value: "allow_automatically", label: "Allow" }],
									onChange: (v) => Message.PickedEffect({ effect: v === "ask_first" ? "ask_first" : "allow_automatically" }),
								}),
								review.admin && SegmentedControl(h, {
									key: "book", label: "Whose rule", value: model.book,
									options: [{ value: "mine", label: "Mine" }, { value: "team", label: "The team's" }],
									onChange: (v) => Message.PickedBook({ book: v === "team" ? "team" : "mine" }),
								}),
							],
							footer: [Button(h, { label: "Add rule", tone: "accent", busy: model.busy, busyLabel: "Adding…", onPress: Message.PressedAdd(), testID: "add-rule-save" })],
						}),
					)
				},
			}),
		)
	},
})
