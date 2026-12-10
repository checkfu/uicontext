import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button, buttonStyle } from "../../Button.ts"
import { formatCount } from "../../domain/Format.ts"
import { Outcome } from "../../domain/Outcome.ts"
import { Avatar, Mark } from "../../Glyph.ts"
import { sx } from "../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../tokens.stylex.ts"
import { AuthFrame, AuthHeader, authStyles, Brand, FormAlert, TextLink } from "./AuthFrame.ts"
import { isPending, outcomeOf } from "./form.ts"
import { PathIcon, alertIcon, checkIcon, logOutIcon } from "./Icons.ts"
import { localeSource } from "../../Locale.ts"

// An invitation, opened from its email: who invited you, to which workspace, with which role, and
// Accept or Decline. Signed in as someone else, it says so and offers to switch, since accepting
// would add the wrong account. Signed out, it sends you to sign in or make an account first.
// An expired or used invitation names who can send a new one.

const Person = /* @__PURE__ */ Schema.Struct({ name: Schema.String, email: Schema.String, id: Schema.String })

export const AcceptInviteProps = /* @__PURE__ */ Schema.Struct({
	brand: Brand,
	workspace: Schema.Struct({ name: Schema.String, letter: Schema.optional(Schema.String), members: Schema.Number }),
	inviter: Person,
	/** the role's name: "Editor" */
	role: Schema.String,
	/** the address the invitation went to */
	invitedEmail: Schema.String,
	/** who is signed in on this device, or null */
	signedInAs: Schema.NullOr(Person),
	status: Schema.Literals(["open", "expired"]),
	links: Schema.Struct({ signIn: Schema.String, signUp: Schema.String, workspace: Schema.String }),
	/** the app's answer: request `accept` or `decline` */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
})
export type AcceptInviteProps = typeof AcceptInviteProps.Type

export const AcceptInviteMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ ClickedAccept: {}, ClickedDecline: {}, ClickedSwitchAccount: {} })

export const AcceptInviteEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedAccept: {},
	RequestedDecline: {},
	/** sign out and sign back in as the invited address */
	RequestedSwitchAccount: {},
})

const styles = stylex.create({
	faces: { position: "relative", display: "flex", justifyContent: "center", paddingBottom: space.xs },
	face: { borderRadius: corner.pill, boxShadow: `0 0 0 3px ${color.panel}`, display: "inline-flex" },
	faceOverlap: { marginInlineStart: `calc(-1 * ${space.sm})` },
	workspace: {
		display: "grid",
		gridTemplateColumns: "auto minmax(0, 1fr)",
		gap: space.lg,
		alignItems: "center",
		padding: space.lg,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.raised,
	},
	workspaceText: { display: "grid", gap: space.xxs, minWidth: 0 },
	workspaceName: { fontWeight: weight.semibold, fontSize: font.base, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	workspaceMeta: { fontSize: font.sm, color: color.muted },
	actions: { display: "grid", gap: space.md },
	as: { margin: 0, textAlign: "center", fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
})

export const AcceptInvite = /* @__PURE__ */ Html.component({
	name: "AcceptInvite",
	props: AcceptInviteProps,
	model: Schema.Null,
	message: AcceptInviteMessage,
	events: AcceptInviteEvents,
	reads: { locale: localeSource },
}).make({
	init: () => null,
	update: {
		ClickedAccept: ($) => (isPending($.props.outcome) ? $.model : $.emit(AcceptInviteEvents.RequestedAccept())),
		ClickedDecline: ($) => (isPending($.props.outcome) ? $.model : $.emit(AcceptInviteEvents.RequestedDecline())),
		ClickedSwitchAccount: ($) => $.emit(AcceptInviteEvents.RequestedSwitchAccount()),
	},
	view: (h) => {
		const props = h.props
		const { workspace, inviter } = props
		const strong = (text: string) => h.strong.attrs(sx(authStyles.strong)).children(text)
		const frame = { brand: props.brand }
		const accept = outcomeOf(props.outcome, "accept")
		const decline = outcomeOf(props.outcome, "decline")
		if (props.status === "expired") {
			return AuthFrame(h, {
				...frame,
				children: [AuthHeader(h, { icon: alertIcon, title: "This invitation has expired", lede: ["Invitations work for 7 days. Ask ", strong(inviter.name), " to send a new one to ", strong(props.invitedEmail), "."] })],
			})
		}
		if (decline?._tag === "Accepted") {
			return AuthFrame(h, { ...frame, children: [AuthHeader(h, { title: "Invitation declined", lede: ["We’ll let ", strong(inviter.name), " know. You can close this page."] })] })
		}
		if (accept?._tag === "Accepted") {
			return AuthFrame(h, {
				...frame,
				children: [
					AuthHeader(h, { icon: checkIcon, title: `You joined ${workspace.name}`, lede: `Your role is ${props.role}.` }),
					h.a.attrs({ href: props.links.workspace, ...sx(...buttonStyle({ tone: "primary", size: "lg", style: authStyles.full })) }).children(`Open ${workspace.name}`),
				],
			})
		}
		const me = props.signedInAs
		const mismatch = me !== null && me.email.toLowerCase() !== props.invitedEmail.toLowerCase()
		const busy = isPending(props.outcome)
		const refused = accept?._tag === "Refused" ? accept.reason : decline?._tag === "Refused" ? decline.reason : null
		return AuthFrame(h, {
			...frame,
			children: [
				h.div.attrs({ "aria-hidden": "true", ...sx(styles.faces) }).children(
					h.span.attrs(sx(styles.face)).children(Avatar(h, inviter, 48)),
					h.span.attrs(sx(styles.face, styles.faceOverlap)).children(Mark(h, workspace.letter ?? workspace.name.slice(0, 1).toUpperCase(), 48)),
				),
				AuthHeader(h, { title: `Join ${workspace.name}`, lede: [strong(inviter.name), ` (${inviter.email}) invited you to join as `, strong(props.role), "."] }),
				h.div.attrs(sx(styles.workspace)).children(
					Mark(h, workspace.letter ?? workspace.name.slice(0, 1).toUpperCase(), 36),
					h.div.attrs(sx(styles.workspaceText)).children(
						h.span.attrs({ title: workspace.name, ...sx(styles.workspaceName) }).children(workspace.name),
						h.span.attrs(sx(styles.workspaceMeta)).children(formatCount(workspace.members, "member")),
					),
				),
				refused !== null && FormAlert(h, { tone: "danger", text: refused }),
				mismatch && FormAlert(h, { tone: "info", text: `You’re signed in as ${me.email}, but this invitation is for ${props.invitedEmail}.` }),
				me === null
					? h.div.attrs(sx(styles.actions)).children(
							h.a.attrs({ href: props.links.signUp, ...sx(...buttonStyle({ tone: "primary", size: "lg", style: authStyles.full })) }).children("Create an account to join"),
							h.p.attrs(sx(authStyles.foot)).children("Have an account? ", TextLink(h, props.links.signIn).children(`Sign in as ${props.invitedEmail}`)),
						)
					: mismatch
						? h.div.attrs(sx(styles.actions)).children(
								Button(h, { tone: "primary", size: "lg", style: authStyles.full }).on("click", AcceptInviteMessage.ClickedSwitchAccount()).children(PathIcon(h, logOutIcon, 16), `Sign in as ${props.invitedEmail}`),
								Button(h, { emphasis: "outline", size: "lg", style: authStyles.full })
									.attr("aria-disabled", busy ? "true" : undefined)
									.on("click", AcceptInviteMessage.ClickedAccept())
									.children(isPending(accept) ? "Joining…" : `Join as ${me.email}`),
							)
						: h.div.attrs(sx(styles.actions)).children(
								Button(h, { tone: "primary", size: "lg", style: authStyles.full })
									.attr("aria-disabled", busy ? "true" : undefined)
									.on("click", AcceptInviteMessage.ClickedAccept())
									.children(isPending(accept) ? "Joining…" : "Accept invitation"),
								Button(h, { emphasis: "ghost", size: "lg", style: authStyles.full })
									.attr("aria-disabled", busy ? "true" : undefined)
									.on("click", AcceptInviteMessage.ClickedDecline())
									.children(isPending(decline) ? "Declining…" : "Decline"),
							),
				me !== null && !mismatch && h.p.attrs(sx(styles.as)).children(`Signed in as ${me.email}`),
			],
		})
	},
})
