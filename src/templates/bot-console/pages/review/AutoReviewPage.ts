import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { SidebarButton } from "../../../../AppShell.ts"
import { buttonStyle } from "../../../../Button.ts"
import { only } from "../../../../Emit.ts"
import { FormField, Textarea } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { SettingList } from "../../../../SettingList.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, leading, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { ChangeAutoReview, ReviewChange, WatchAutoReview } from "../../queries/AutoReview.ts"
import { ALWAYS_ASKS, effectWords, MAX_RULE_LENGTH, type ReviewRule, RuleBook, RuleEffect, ruleOwner, reviewSwitches } from "../../review.ts"
import { BotsLive } from "../../services/Bots.ts"

// `/settings/review`: Auto Review. The switch is the person's own; when an admin requires it, it
// stays on. Custom rules are plain sentences, "Ask first" or "Allow automatically"; Ask first wins
// when both match. The team's rules show in the same list, locked for everyone but an admin.

const phone = "@container review (max-width: 639px)"

const styles = stylex.create({
	root: { containerName: "review", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: density.header, paddingInline: { default: space.xxl, [phone]: space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { margin: 0, flexGrow: 1, fontSize: font.sm, fontWeight: weight.medium },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "flex", flexDirection: "column", gap: space.xl, width: "100%", maxWidth: 720, marginInline: "auto", boxSizing: "border-box", padding: { default: space.xxl, [phone]: space.lg } },
	lead: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: leading.body },
	section: { display: "flex", flexDirection: "column", gap: space.md },
	heading: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	list: { margin: 0, padding: 0, listStyle: "none", borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	rule: { display: "flex", gap: space.lg, alignItems: "flex-start", paddingBlock: space.md,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	badge: { fontSize: font.xs, fontWeight: weight.semibold, paddingBlock: space.xxs, paddingInline: space.sm, borderRadius: corner.pill, backgroundColor: color.raised, color: color.fg, whiteSpace: "nowrap" },
	ask: { backgroundColor: `color-mix(in srgb, ${color.warning} 16%, ${color.panel})` },
	text: { display: "flex", flexDirection: "column", gap: space.xs, flexGrow: 1, minWidth: 0 },
	meta: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	words: { margin: 0, fontSize: font.sm, lineHeight: leading.body, overflowWrap: "anywhere", whiteSpace: "pre-wrap" },
	owner: { margin: 0, fontSize: font.xs, color: color.muted },
	empty: { margin: 0, fontSize: font.sm, color: color.muted },
	form: { display: "flex", flexDirection: "column", gap: space.md, padding: space.lg, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card },
	pickers: { display: "flex", flexWrap: "wrap", gap: space.md, alignItems: "center" },
	actions: { display: "flex", justifyContent: "flex-end", alignItems: "center", gap: space.sm, flexGrow: 1 },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
})

const AutoReviewMessage = UiSchema.TaggedEnum({
	Requested: { change: ReviewChange },
	Typed: { text: Schema.String },
	PickedEffect: { effect: RuleEffect },
	PickedBook: { book: RuleBook },
	SubmittedRule: {},
	Done: { added: Schema.Boolean },
	Refused: { reason: Schema.String },
})

export const AutoReviewPageNoDeps = Html.component({
	name: "AutoReviewPage",
	props: Schema.Struct({ sidebarId: Schema.String }),
	model: Schema.Struct({ text: Schema.String, effect: RuleEffect, book: RuleBook, busy: Schema.Boolean, refusal: Schema.NullOr(Schema.String) }),
	message: AutoReviewMessage,
	queries: { review: { query: WatchAutoReview, args: () => ({}) } },
}).make({
	init: () => ({ text: "", effect: "allow_automatically" as const, book: "mine" as const, busy: false, refusal: null }),
	update: {
		Requested: ($, { change }) => ($.model.busy ? $.model : $.evolve({ busy: true, refusal: null }).run(ChangeAutoReview.make({ change }).pipe(
			Command.match({ onSuccess: () => AutoReviewMessage.Done({ added: change._tag === "Add" }), onFailure: (e) => AutoReviewMessage.Refused({ reason: e.reason }) }),
		))),
		Typed: ($, { text }) => $.evolve({ text }),
		PickedEffect: ($, { effect }) => $.evolve({ effect }),
		PickedBook: ($, { book }) => $.evolve({ book }),
		SubmittedRule: ($) => $.model.busy ? $.model : $.evolve({ busy: true, refusal: null }).run(ChangeAutoReview.make({ change: { _tag: "Add", book: $.model.book, effect: $.model.effect, text: $.model.text } }).pipe(
			Command.match({ onSuccess: () => AutoReviewMessage.Done({ added: true }), onFailure: (e) => AutoReviewMessage.Refused({ reason: e.reason }) }),
		)),
		Done: ($, { added }) => $.evolve({ busy: false, ...(added ? { text: "" } : {}) }),
		Refused: ($, { reason }) => $.evolve({ busy: false, refusal: reason }),
	},
	view: (h, model) => {
		const ask = (change: ReviewChange) => AutoReviewMessage.Requested({ change })
		const rule = (item: ReviewRule, book: RuleBook) => h.li.key(`${book}:${item.id}`).attrs(sx(styles.rule)).children(
			h.div.attrs(sx(styles.text)).children(
				h.p.attrs(sx(styles.words)).children(item.text),
				h.div.attrs(sx(styles.meta)).children(
					h.span.attrs(sx(styles.badge, item.effect === "ask_first" && styles.ask)).children(effectWords[item.effect]),
					ruleOwner(item, book) !== null && h.span.attrs(sx(styles.owner)).children(ruleOwner(item, book)),
				),
			),
			!item.locked && h.button.attrs({ type: "button", "aria-label": `Delete rule: ${item.text}`, "aria-disabled": model.busy ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
				.on("click", ask({ _tag: "Remove", book, rule: item.id })).children("Delete"),
		)
		return h.section.attrs({ "aria-labelledby": "review-title", ...sx(styles.root) }).children(
			h.header.attrs(sx(styles.head)).children(
				SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show bots" }),
				h.h1.attrs({ id: "review-title", ...sx(styles.title) }).children("Auto Review"),
			),
			h.div.attrs(sx(styles.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.p.attrs(sx(styles.lead)).children("Auto Review checks each action before a bot takes it: a command, a connected app, its computer. Most run on their own; your rules say what else may, and what must always ask."),
				QueryView(h, h.queries.review, {
					label: "Loading Auto Review",
					copy: { Unreachable: "Couldn’t load Auto Review." },
					ready: (review) => [
						SettingList(h, {
							key: "switches",
							props: { label: "Auto Review", agentId: "bots-auto-review", items: reviewSwitches(review) },
							onEmit: only({ RequestedSwitch: ({ id, on }) => (id === "required" ? ask({ _tag: "Require", required: on }) : ask({ _tag: "Switch", on })) }),
						}),
						model.refusal !== null && h.p.key("refusal").attrs({ role: "alert", ...sx(styles.error) }).children(model.refusal),
						h.p.key("always").attrs(sx(styles.lead)).children(ALWAYS_ASKS),
						h.div.key("rules").attrs(sx(styles.section)).children(
							h.h2.attrs(sx(styles.heading)).children("Custom rules"),
							h.p.attrs(sx(styles.lead)).children(review.on
								? "Say in a sentence what a bot may do on its own, or must ask about. Ask first wins when both match."
								: "Auto Review is off, so these rules wait until it's on."),
							review.mine.length + review.team.length === 0
								? h.p.attrs(sx(styles.empty)).children("No rules yet. Approve a card and pick Always allow next time, or add one here.")
								: h.ul.attrs({ "aria-label": "Custom rules", ...sx(styles.list) }).children(
									...review.team.map((r) => rule(r, "team")),
									...review.mine.map((r) => rule(r, "mine")),
								),
							h.form.attrs({ "aria-label": "Add a rule", novalidate: "", ...sx(styles.form) }).on("submit", AutoReviewMessage.SubmittedRule(), { preventDefault: true }).children(
								FormField(h, { id: "rule-text", label: "When a bot wants to" }, (attrs) =>
									Textarea(h).attrs({ ...attrs, rows: "2", maxlength: String(MAX_RULE_LENGTH), placeholder: "Send an email to someone outside our company" }).value(model.text)
										.on("input", ({ value }) => AutoReviewMessage.Typed({ text: value }))),
								h.div.attrs(sx(styles.pickers)).children(
									SegmentedControl(h, { key: "effect", label: "What review does", size: "sm", value: model.effect,
										options: [{ value: "ask_first", label: "Ask first" }, { value: "allow_automatically", label: "Allow automatically" }],
										onChange: (v) => AutoReviewMessage.PickedEffect({ effect: v === "ask_first" ? "ask_first" : "allow_automatically" }) }),
									review.admin && SegmentedControl(h, { key: "book", label: "Whose rule", size: "sm", value: model.book,
										options: [{ value: "mine", label: "Mine" }, { value: "team", label: "The team's" }],
										onChange: (v) => AutoReviewMessage.PickedBook({ book: v === "team" ? "team" : "mine" }) }),
									h.div.attrs(sx(styles.actions)).children(
										h.button.attrs({ type: "submit", "aria-disabled": model.busy ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", tone: "primary" })) }).children(model.busy ? "Adding…" : "Add rule"),
									),
								),
							),
						),
					],
				}),
			)),
		)
	},
})

export const AutoReviewPage = AutoReviewPageNoDeps.pipe(Component.provide(Layer.mergeAll(WatchAutoReview.layer, ChangeAutoReview.layer).pipe(Layer.provide(BotsLive))))
