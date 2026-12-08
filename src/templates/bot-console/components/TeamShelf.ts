import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button, ButtonLabel } from "../../../Button.ts"
import { accepted, Outcome, pending, pendingOf, refusalOf, refused } from "../../../domain/Outcome.ts"
import { PersonaAvatar } from "../../../Persona.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { ListTeamBots } from "../queries/ListTeamBots.ts"
import { BotsLive } from "../services/Bots.ts"
import { AddTeamBot } from "../writes.ts"

// Under All bots: the bots coworkers shared with the team. Add one and it joins your list with a
// conversation only you see; the bot itself, with its apps, secrets and memory, stays its owner's.

const styles = stylex.create({
	frame: { display: "contents" },
	root: { display: "flex", flexDirection: "column", gap: space.md, paddingInline: space.xxl, paddingBottom: space.xxl },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	hint: { margin: 0, color: color.muted, fontSize: font.sm },
	grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: space.lg, margin: 0, padding: 0, listStyle: "none" },
	card: {
		display: "flex", flexDirection: "column", gap: space.sm, height: "100%", boxSizing: "border-box", padding: space.lg, borderRadius: corner.card,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
	},
	top: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	names: { display: "flex", flexDirection: "column", minWidth: 0, flexGrow: 1 },
	name: { fontWeight: weight.semibold, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	meta: { color: color.muted, fontSize: font.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	what: { margin: 0, fontSize: font.sm, lineHeight: 1.45, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" },
	actions: { display: "flex", marginTop: "auto" },
	refusal: { margin: 0, color: color.danger, fontSize: font.sm },
})

const TeamShelfMessage = UiSchema.TaggedEnum({
	ClickedAdd: { bot: Schema.String },
	Added: { bot: Schema.String },
	Failed: { bot: Schema.String, reason: Schema.String },
})

export const TeamShelfNoDeps = Html.component({
	name: "TeamShelf",
	props: Schema.Struct({}),
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }),
	message: TeamShelfMessage,
	queries: { shelf: { query: ListTeamBots, args: () => ({}) } },
	restore: () => ({ outcome: null }),
}).make({
	init: () => ({ outcome: null }),
	update: {
		ClickedAdd: ($, { bot }) => $.evolve({ outcome: pending(bot) }).run(AddTeamBot.make({ bot }).pipe(Command.match({
			onSuccess: () => TeamShelfMessage.Added({ bot }),
			onFailure: (e) => TeamShelfMessage.Failed({ bot, reason: e.reason }),
		}))),
		Added: ($, { bot }) => $.evolve({ outcome: accepted(bot) }),
		Failed: ($, { bot, reason }) => $.evolve({ outcome: refused(bot, reason) }),
	},
	view: (h, model) => {
		const shelf = AsyncResult.getOrElse(h.queries.shelf, () => [])
		const busy = pendingOf(model.outcome)
		// the wrapper stays while the shelf loads or empties, so the section can appear in it
		return h.div.attrs(sx(styles.frame)).children(shelf.length > 0 && h.section.attrs({ "aria-labelledby": "team-shelf", ...sx(styles.root) }).children(
			h.h2.attrs({ id: "team-shelf", ...sx(styles.heading) }).children("Shared by your team"),
			h.p.attrs(sx(styles.hint)).children("Add one to talk to it. Only you see your conversation."),
			h.ul.attrs(sx(styles.grid)).children(shelf.map((bot) => {
				const refusal = model.outcome?.request === bot.id ? refusalOf(model.outcome) : null
				return h.li.key(bot.id).attrs(sx(styles.card)).children(
					h.div.attrs(sx(styles.top)).children(
						PersonaAvatar(h, { persona: bot.persona, size: "md", state: "idle" }),
						h.div.attrs(sx(styles.names)).children(
							h.span.attrs(sx(styles.name)).children(bot.name),
							h.span.attrs(sx(styles.meta)).children(`${bot.role} · shared by ${bot.owner ?? "a coworker"}`),
						),
					),
					h.p.attrs(sx(styles.what)).children(bot.instructions),
					h.div.attrs(sx(styles.actions)).children(
						Button(h, { size: "sm" }).attrs({ "aria-label": `Add ${bot.name}` }).disabled(busy !== null).on("click", TeamShelfMessage.ClickedAdd({ bot: bot.id }))
							.children(ButtonLabel(h, busy === bot.id, "Add", "Adding…")),
					),
					refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
				)
			})),
		))
	},
})

export const TeamShelf = TeamShelfNoDeps.pipe(Component.provide(Layer.mergeAll(ListTeamBots.layer, AddTeamBot.layer).pipe(Layer.provide(BotsLive))))
