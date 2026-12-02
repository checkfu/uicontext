# Integration notes

Contracts that are easy to get wrong.

## Outcomes

A component that waits for the app's answer emits a `request` id and takes an `Outcome`: `Pending`, `Accepted`, or `Refused` with a reason. Return the same `request` string, unchanged, even when several views share one outcome list. Settle every request, including transport errors.

## Composer

Mount with `outcome: null`. `Sent` carries a `request`. Accept it once the app has the message or has queued it. On refusal the draft and files stay for an edit or retry. Keep the composer mounted for the same conversation.

## Conversation

Put the transcript in `ConversationViewport`'s `content` slot. Label the region and give it a height. Keep the composer outside the scroll area. New replies stay in view until the reader scrolls up.

## Editor

Store `Changed.blocks` at once and save in the background. When save responses can arrive out of order, pass `sync: { revision: 0 }` from the first mount and send each edit's `Changed.change` back as `sync.acknowledged`. Apply a response only if its revision, session and sequence still match. For restores, untracked edits and remounts, raise `sync.revision` and clear the acknowledgement.

A pasted, dropped or chosen picture becomes an `image` block at once, shown from a local `blob:` preview with `uploading: true`, and the editor emits `RequestedUpload` with the block's id, the file's name, size and type, and `preview`. Fetch the file from `preview`, store it, then send the block back with its address in `image.src` and without `uploading`. If the upload is refused, remove the block or say why in its caption.

## Memory

Pass `outcome: null` while saving. Put each entry's revision in `entries[].revision`; a correction returns it as `baseRevision`. Use it in the write. For a reset that reaches beyond the loaded rows, pass `resetScope` with a count, a description or both.

## Secrets in links and webhooks

Read claim and invitation routes with `arrivalOf`, which returns redacted codes. Wrap bearer values with `Redacted.make` before passing them to `Members.invitation`, `Share.invite.url` or `RoutineCard.webhook.secret`. Reveal them only at a display, clipboard or HTTP boundary. This protects Effect UI's message log; URL history, HTTP logs and telemetry are the app's job.

## Agent ids

When two instances of one component can mount at once in the same agent registry, give each a distinct `agentId`, for example `artifact:task:${id}` and `artifact:make:${id}`. If two clash anyway, both render and agents see the later one as `id#2`, with a console warning naming the id.

## Schedule previews

With `RoutineCard.requirePreview`, compute the preview from `RequestedPreview`'s `text` and `timeZone`, then return it with the original `text` and `request`. Save stays off until the current request succeeds; late replies don't replace it.

## Agent actions

Agents call `page_snapshot` for ids and actions, then `page_query` for an action's input schema, then `page_act`. A task with `targetAcknowledgement: "explicit"` takes `{ input, target }`.
