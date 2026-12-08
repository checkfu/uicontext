import { Command, Component } from "effect/ui"
import { Effect, Stream } from "effect"
import { Issues } from "../services/Issues.ts"
import { GetIssue } from "./GetIssue.ts"
import { ListIssues } from "./ListIssues.ts"
import { ListNotifications } from "./ListNotifications.ts"

/** What others do in the workspace, as it happens. */
export const trackerEvents = Stream.unwrap(Effect.map(Effect.service(Issues), (issues) => issues.events))

/** Refetches what someone else changed: the issues, the open issue, and the Inbox and its count. */
export const RefetchChanged = Command.make("issue-tracker/RefetchChanged", {}, () =>
	Effect.as(Effect.all([ListIssues.invalidate(), GetIssue.invalidate(), ListNotifications.invalidate()]), Component.noop))
