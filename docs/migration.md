# Migrating to the shared domain

Components now import one schema per noun from the `domain` item (`src/domain/`) instead of
defining their own. If you vendored an older version, rename these props, events and types.

## Shared rules

- **Actor.** Anything authored or performed carries `actor: Actor` (`{ id, name, kind, href? }`,
  `kind` is `person`, `agent`, `routine`, `integration` or `system`). `onBehalfOf` is always an
  `Actor`. Shapes with `agent?: boolean` become `kind`.
- **Message.** Message text is `body`. Timestamps are ISO strings; components format them with
  their `locale` and `timeZone` props.
- **Run status.** `queued`, `running`, `waiting`, `succeeded`, `failed`, `stopped`, `skipped`,
  `refused`. `done` and `passed` become `succeeded` wherever they meant an execution.
- **Outcome.** `{ request, refused: null }` becomes `{ _tag: "Accepted", request }`;
  `{ request, refused: "why" }` becomes `{ _tag: "Refused", request, reason: "why" }`;
  `{ _tag: "Pending", request }` is new. `pending` + `refusal`/`error` pairs become one `outcome`.
  Where a component allows one request per action, the action's id is the request id.
- **Permissions.** Boolean `canX` props become `can: [...]`. Where a boolean defaulted to allowed,
  leaving `can` out still allows it.

## Renames

| Component | Old | New |
| --- | --- | --- |
| Attribution | `Actor`, `ActorKind` defined here | from `domain/Actor.ts` (still re-exported) |
| Attribution | `AttributionData.by` | `actor` |
| Comments | `Comment.by` | `actor` (Comment is `Message` + `mine`, `streaming`) |
| Comments | `PostOutcome` | `Outcome` |
| Comments | snapshot `comments[].by` | `actor` |
| Activity | `ActivityEntry.by` | `actor`; new `timeZone` prop |
| Inbox | `InboxItem.by` | `actor`; new `timeZone` prop |
| Audit | `AuditActorKind`, inline actor | `Actor` |
| Audit | `onBehalfOf: string` | `onBehalfOf: Actor` |
| Audit | `outcome: { kind }` | `result: { status }` (`done` → `succeeded`, `held` → `waiting`, `info` kept) |
| Audit | filter field `"outcome"`; snapshot `outcome` | `"status"`; `result` |
| Artifact | `by` (an attribution line) | `attribution` |
| InlineAi | `by` | `attribution` |
| InlineAi | `canRun: false` | `can: []` |
| InlineAi | status `"done"` | `"succeeded"` |
| InlineAi | `generatedAt` (display text) | ISO, with `locale`, `timeZone` |
| Thread | `ThreadAuthor` | `Actor` |
| Thread | `ThreadMessage.author`, `text` | `actor`, `body` (ThreadMessage is `Message` + `actions`) |
| Thread | `onBehalfOf: string` | `onBehalfOf: Actor` |
| Thread | `at` (display text) | ISO, with `locale`, `timeZone` |
| Thread | `pending.author`, `pendingAuthor` | `pending.actor`, `pendingActor` |
| Thread | snapshot `latest[].author`, `text` | `actor`, `body` |
| Approval | `requester` | `actor: Actor` |
| Approval | `canAnswer: boolean` | `can: ["answer"]` |
| Approval | `Answered.by: string`, `Answered.at` (display text) | `Answered.actor: Actor`, ISO `at` |
| Ask | `canAnswer`; `answer.by: string` | `can: ["answer"]`; `answer.actor: Actor` |
| Composer | `submissionOutcome`, `ComposerSubmissionOutcome` | `outcome`, `Outcome` |
| Summary | status `"done"` | `"succeeded"` |
| Summary | `canRegenerate`, `canStop` | `can: ["regenerate", "stop"]` |
| Summary | `by` | `attribution` |
| Summary | `generatedAt` (display text) | ISO, with `now`, `locale`, `timeZone` |
| Suggestion | `canAccept` | `can: ["accept"]` |
| Steps | `Step.status` `"done"` | `RunStatus` (`"succeeded"`) |
| Stream | status `"done"`; `stoppedBy: string` | `"succeeded"`; `stoppedBy: Actor` |
| Runs | `RunStatus` | from `domain/Run.ts`, adds `"refused"` |
| Runs | `RunSummary.requester: string` | `onBehalfOf: Actor` |
| Runs | `RunSummary.refusal` | `outcome: Outcome` |
| Runs | `RunStep.status: "reused"` | `status: "succeeded", reused: true` |
| WorkflowCanvas | `CanvasStepStatus` | `CanvasStepSetup` (`ready`, `attention`, `error`) or `RunStatus` |
| WorkflowCanvas | step `canMove`, `canRemove` | step `can: ["move", "remove"]` |
| WorkflowCanvas | `pending`, `refusal` | `outcome` |
| RoutineCard | `lastResults[].outcome` | `lastResults[].status: RunStatus` |
| RoutineCard | `pending`, `refusal` | `outcome` (request: the action) |
| StepConfigurator | `test.state` (`untested`, `testing`, `passed`, `failed`) | `test.status?: RunStatus` (absent, `running`, `succeeded`, `failed`) |
| StepConfigurator | `pending`, `refusal` (Notice) | `outcome` |
| PullRequestCard | `pending`, `refusal` | `outcome` (request `"review"`) |
| ComputerView | `pending`, `refusal` | `outcome` (request: the action) |
| FileEditor | `pending`, `refusal` | `outcome` (request `"save"`) |
| SkillLibrary | `pending: { action, skill }`, `refusal` | `outcome` (request `"save"` or `skillRequest(action, skill)`) |
| AgentCard, AgentEditor | `pending`, `refusal` | `outcome` |
| All of the above | snapshot `pending`, `refusal` | `outcome` |
| Table, List, Board, Timeline, Detail, IssueWorkspace | `outcomes: { request, refused }[]` | `outcomes: Outcome[]` |
| FilterBar | `saveViewOutcome` | `outcome` |
| MemoryViewer | `correctionOutcome`, `MemoryCorrectionOutcome` | `outcome`, `Outcome` |
| Property | `Item`, `Property`, `Value`, `Sort` | also `Record`, `Field`, `FieldValue`, `Sort` in `domain/Record.ts` |
| Members | `Member.agent?: boolean` | `kind: ActorKind` (Member is the domain `Member` + `gone`) |
| Members | `inviting`, `error` | `outcome` |
| Session | `SignedInMember` | domain `Member`; `kind` decodes to `"person"` when absent |
| AccountMenu | `person: { id, name, email? }` | `Actor` + `email?` |
| ScopeSetting | `canEdit` | `can: ["edit"]` |
| ScopeSetting | `pending`, `error` | `outcome` |
| UsageLimit | `canEdit`, `canClear` | `can: ["edit", "clear"]` |
| UsageLimit | `pending` | `outcome` |
| SettingList | `SettingItem.pending`, `error` | `SettingItem.outcome` |
| Share | `canManage` | `can: ["manage"]` |
| Share | `ShareEntry.pending`, `invite.pending`, `error` | `outcomes` |
| SecretField | `canEdit`, `canRemove` | `can: ["edit", "remove"]` |
| SecretField | `pending`, `error`; snapshot `error` | `outcome`; snapshot `refusal` |
| SavedSecret | `by?: string` | `actor?: Actor` |
| Vault | `VaultItem.canReplace`, `canRemove` | `VaultItem.can: ["replace", "remove"]` |
| Vault | `VaultItem.pending`, `error`; snapshot `error` | `VaultItem.outcome`; snapshot `refusal` |
| Vault | `agentNote: { by, text }` | `agentNote: { actor, body }` |
| ToolRules, PlainRules | `canEdit` | `can: ["edit"]` |
| ToolRules, PlainRules | rule `pending`, `error` | `outcomes` |
| PlainRules | `addedBy: string`, `addedAt` (display text) | `actor?: Actor`, ISO `at` with `locale`, `timeZone` |
| PlainRules | `RuleCase.outcome` | `result` |
| ConnectorCard | `canConnect`, `canDisconnect` | `can: ["connect", "disconnect"]` |
| Search | `canAsk` | `can: ["ask"]` |
| Search | `SearchAnswer.status` `"done"` | `"succeeded"` |

## Documents

Nothing was renamed. These additions change what a caller of the Editor writes:

| Component | Change | What to do |
| --- | --- | --- |
| Editor | new event `OpenedComment` (a comment's highlight or bubble was clicked) | add `OpenedComment` to `onEmit` |
| Editor | block handles, the block menu and Escape to choose blocks are on unless `compact` | pass `handles: false` to keep a plain editor |
| Editor | new slot `databases` for the views of `database` blocks | render `InlineDatabase` there, keyed by the block's id |
| Editor | `Trigger.kind` adds `"page"` (typing `[[`) | code that reads `Trigger` handles the new kind |
| Blocks | `BlockType` adds `"database"`; `Block` adds `color`; `MentionRef` adds `icon` | a `switch` over `BlockType` adds the case |
| Menu | `size` adds `"xs"` | none |

## Record views

Every record view now takes the same input and emits the same events (contract 2), so a Data Grid
becomes a Board by changing `view.layout`. The input is `records`, `fields` and `view`. A `view` is
a `View` from `domain/Record.ts`, or any part of one (`ViewInput`): its layout, filter, sort,
grouping, hidden fields, field order, column widths, and the date, cover and form settings a layout
needs. The events are `RecordViewEvents`: `RequestedEdit`, `RequestedOpen`, `RequestedCreate`,
`RequestedAction`, `RequestedReorder`, `RequestedView` and `Selected`. A layout that can't do one
of these never emits it, so one set of handlers fits every layout. Views apply `view.filter` and
`view.sort` themselves, and every change a person makes to how records show (sorting, resizing,
hiding a field) arrives as `RequestedView` carrying the whole next view.

Saved views keep a whole `View`, not only its filter.

| Component | Old | New |
| --- | --- | --- |
| List, Data Grid (Table), Board, Calendar, Gallery, Timeline | `items`, `properties` | `records`, `fields` |
| Record Detail (Detail) | `item`, `properties` | `record`, `fields` |
| List, Data Grid, Board | `sort: Sort \| null` | `view.sort: Sort[]` (several keys, applied in order) |
| List, Data Grid, Board | `groupBy` | `view.groupBy` |
| Data Grid | `columns: [{ key, width }]` | `view.order`, `view.hidden`, `view.widths` |
| Data Grid | `RequestedSort { sort }`, `ResizedColumn { key, width }` | `RequestedView { view }` |
| Data Grid | Model `widths` | `view.widths`, which the app passes back |
| Board | `hidden` (column values to leave out) | `hiddenColumns`; `view.hidden` now hides fields on cards |
| Calendar | `dateKey` | `view.start` |
| Timeline | `start`, `end` | `view.start`, `view.end` |
| Gallery | `cover`; `fields` (how many fields a card shows) | `view.cover`; `cardFields` |
| List | `RequestedCreate {}` | `RequestedCreate { group?: string }` (from a group's "+") |
| Data Grid | `RequestedCreate { group?: string \| null }` | `RequestedCreate { group?: string }` |
| Board | `RequestedCreate { group: string }` | `RequestedCreate { group?: string }` |
| Record Detail | `RequestedAction { action, item }` | `RequestedAction { action, items: [id] }` |
| List, Board | Space selects | `x` selects; Space opens Peek (Space still toggles a checkbox cell) |
| All record views | snapshot `rows` (List), titles without a prefix | snapshot `records`; titles read `prefix title` |
| FilterBar | `SavedView { id, label, filter, shared? }` | `SavedView { id, label, view: View, shared? }` |
| FilterBar | `RequestedSaveView { view, label, filter }` | `RequestedSaveView { view, label, config: View }`; new `current` prop for the rest of the view |
| Filter | `FilterOperator`, `Condition`, `Filter`, `SavedView` defined here | from `domain/Record.ts` (still re-exported) |

New in the family: the View Toolbar (`ViewToolbar` in `kit/Filter.ts`), the Field Editor, the Form
View (the `form` layout), Peek, and the field kinds `email`, `phone`, `rating`, `attachment`,
`relation`, `rollup` and `formula`. List, Board and Data Grid share a keymap (`kit/RecordKeys.ts`):
`j`/`k` move, `x` selects, Space peeks, Enter opens, and the single keys an app passes as
`shortcuts` open a field's picker on the focused or selected records. A refused edit rolls back and
posts a toast through the nearest `ToastProvider`.

## Kept separate

These look like statuses but describe something other than an execution, so they keep their own
words: checklist items (`not-started`, `in-progress`, `done`: a plan, not a run), canvas setup
(`ready`, `attention`, `error`), pull request checks and state (the code host's words), a
computer's machine state, an artifact's lifecycle, a cell's `generating`/`outdated`/`error`, Inline
AI's proposal states, and Summary's `idle`, `streaming` and `empty`.

## Conversation

The conversation pieces gained mentions, attachments with previews, Stop, grouping and keyboard
answers. Nothing was renamed; these are the changes a vendored copy has to follow.

| Component | Change | What to do |
| --- | --- | --- |
| Composer | new event `RequestedStop` (Stop replaces Send while `running`) | add `RequestedStop` to `onEmit`; ignore it if you don't pass `running` |
| Composer | `Sent` carries `mentions` when `mentionables` is set | nothing; read it to notify mentioned members or start an agent |
| Composer | the Model's `files` are `ComposerFile`s (`name`, `size`, `type`, `preview`) instead of names | nothing; `Attached` still reports names |
| Comments | `mentionQuery`, `mentionMatches`, `mentionsIn`, `insertMention` live in `kit/Mention.ts` | nothing; Comments still re-exports them |
| Thread | the reader's own messages have no header; others share one header per group | nothing; `groupMessages` exposes the grouping |
| Thread | `MessageAction.icon`; actions with ids `copy`, `retry`, `edit`, `react`, `reply`, `delete` show as icon buttons | nothing; the label stays the accessible name |
| Stream | waiting with no text shows "Thinking…" (was "Working…") | pass `waitingLabel` to keep your own words |
| Approval | `ApprovalChoice.dismiss`; Escape and ⌘↵ answer while the card has focus | mark the choice Escape should pick, if it isn't the first secondary one |
| Avatar | agents show the agent mark on a neutral tile; new `image` | nothing |

## Record views: month controls, numeric slots and lock reasons

| Component | Change | What to do |
| --- | --- | --- |
| Calendar | draws Previous, Today and Next itself, and PageUp and PageDown (Shift for a year) page; all emit `RequestedMonth` (it was agents only) | handle `RequestedMonth` by passing the new `month` back; pass `controls: false` if you draw your own buttons |
| Calendar | with `links`, the three are links as before, now drawn as ‹ Today › | nothing |
| List | number, rollup and formula slots fit their widest formatted value (48px was too narrow for currency); new `ListColumn.width` in pixels | pass `width` on a column to fix a slot's width |
| List, Board, Timeline, Record Detail | a lock reason or a note on a value is the element's `aria-describedby` and shows beside it on focus, tap or hover, instead of a `title` | nothing; `CellHint` in `kit/CellHint.ts` does the same for your own cells |
| Timeline | the titles column narrows to 136px, and drops the prefix, in a container under 560px wide | nothing |

## Overlays above modals

Dialog is now the kit's modal dialog in the top layer rather than the browser's `showModal()`, so
toasts and popups drawn above an open dialog stay visible and usable. Its options are unchanged.

| Component | Change | What to do |
| --- | --- | --- |
| Dialog | the `<dialog>` is shown as a popover: it matches `:popover-open`, not `:modal` or `[open]`, and is in the page only while open | select an open dialog with `dialog:popover-open` in tests and styles |
| Dialog | new `key`; by default the dialog is named by `label` (or `labelledBy`) | give two dialogs in one view different labels, or a `key` when the label changes while it's open |
| Dialog | `KeepLayerEscape` is gone: Escape inside a menu or popover above the dialog closes only that layer by itself | remove it from your own dialogs |
| Status | `ConfirmDialog` takes `key`, `"confirm"` by default | pass a `key` for a second confirmation in the same view |
| Menu, Sheet, Toast | new `MenuPreview`, `SheetPreview` and `ToastPreview` draw each overlay as it looks open, with no behaviour, for docs pages and pictures | nothing |

## More component changes

| Component | Change | What to do |
| --- | --- | --- |
| Calendar | under 520px wide, days show dots and the month's records are listed by day under the grid | nothing |
| Field Editor | new `inline` draws the editor as a panel in the page instead of a dialog; color swatches are one Tab stop moved with the arrow keys | pass `inline: true` to place it in a page or side panel |
| Peek | new `PeekFields` draws a record's note and fields as the peek shows them | nothing |
| Comments | new `mac`, true by default, shows the send shortcut as ⌘↵ or Ctrl+↵ | pass `mac: false` on other platforms |
| View Toolbar | the count names what it counts: "48 records", "12 of 48 records" | nothing |
| Approval, Artifact, Comments, Computer, Diff, Inline AI, Terminal, Form View, Members | cards clip their corners with `overflow: clip`, so a grid or flex parent short of room no longer squeezes them to their borders | remove wrappers you added to keep them full height |
| Avatar, Diff, Pull Request, Cite, Activity | small marks with names are `role="img"`; the App Shell sidebar is an `aside` | update tests that query these by element |
| Document Blocks | bulleted and numbered blocks render as `ul` and `ol` lists | nothing |

## Records: views, fields and forms

| Component | Change | What to do |
| --- | --- | --- |
| Domain `Filter` | optional `groups`: conditions that count as one, with their own `match` | nothing; filters without groups work as before. Code that reads `filter.conditions` alone should use `allConditions` or `isEmptyFilter` from Filter |
| Domain `FormField` | optional `when: Condition` asks a question only while an earlier answer meets it | nothing |
| View Toolbar | new events `RequestedRenameView` and `RequestedShareView`; a view's menu offers Rename, Duplicate (a `RequestedSaveView` with `view: null`) and, with `can: ["shareViews"]`, sharing; Delete asks to confirm | add both handlers to `onEmit` |
| View Toolbar | Sort opens a panel that edits every sort level | nothing |
| Field Editor | Enter in a choice adds the next one instead of saving; it warns before a save that loses values | nothing |
| Domain `View` | optional `frozen`: how many shown fields after the title stay put | nothing |
| Data Grid | Shift+Arrow, Shift+click and dragging stretch a cell range; Mod+C copies it as tab-separated text, a single pasted value fills it, Delete clears it, Mod+D fills down; an edit on a range or on selected rows writes every row | nothing |
| Data Grid | Mod+Z and Mod+Shift+Z undo and redo the grid's own edits, as new `RequestedEdit` requests | nothing |
| Data Grid | new props `freezable` ("Freeze up to here" in a column's menu) and `movable` (drag a header, or Alt+Shift+Arrow); both ask with `RequestedView` | pass them to offer the features |
| Record Detail | new `position` prop and `RequestedOpen` event for the previous and next record; new `activity` slot | add `RequestedOpen` to `onEmit` |
| Fields | the item is the value display (`ValueView`); editing a record's fields lives in Record Detail and the Data Grid | nothing |
| Timeline | a toolbar with Earlier, Today, Later and a Days, Weeks, Months switch emits new events `RequestedRange` and `RequestedScale`; an undated row offers Schedule | add both handlers to `onEmit` and pass the range and scale back |
| Board | new props `limits` (work-in-progress limits per column) and `quickAdd`; columns fold; an empty column offers to add | nothing |
| Calendar, Gallery | drag or Alt+Arrow reschedules a calendar chip; `create` adds on a day; a gallery card opens as a whole and shows an initial without a cover | nothing |
## Automation

New: **Step Picker** (`src/kit/StepPicker.ts`), a searchable catalog of apps and their triggers, actions and searches.

| Component | Change | What to do |
| --- | --- | --- |
| Workflow Canvas | new events `RequestedSelectPath`, `RequestedAddPath`, `RequestedDuplicate` and `RequestedDisable`; `can` takes `"duplicate"` and `"disable"`; a step's `×` is now a menu (Duplicate, Turn off, Move up, Move down, Delete) | handle the new events in `onEmit` (map them to `undefined` to ignore them); query `Actions for <step>` instead of `Remove <step>` in tests |
| Workflow Canvas | new step kinds `search`, `loop`, `formatter` and `approval`; steps take `disabled`; paths take `condition` and `status` | nothing |
| Step Configurator | new `catalog` replaces the app and event lists with the Step Picker and emits `RequestedAppEvent`; new events `RequestedOptions`, `RequestedSample` and `RequestedRename`; `RequestedConnect` may carry `account` to sign in again | handle the new events in `onEmit` |
| Step Configurator | text fields show data as pills between runs of text instead of `{{step.path}}` in a textarea; the value is still the same string | query a field's text by `<label>, text N of M` when it holds pills |
| Step Configurator | new field kind `conditions` (rules as JSON, see `conditionsOf` and `encodeConditions`); fields take `type`, `mappable`, `optionsStatus` and `operators`; data takes `type`; the test takes `stale`, `samples` and `fields`; `account` takes `reconnect`; `can` takes `"rename"` and `"change"` | nothing |
| Run History | new event `RequestedMore` with `more` and `loadingMore`; status filters show when runs differ in outcome | handle `RequestedMore` in `onEmit` |
| Run Detail | new events `RequestedReplayFromStep` and `RequestedFix`; `RunAction` takes `"replayFromStep"`; a step takes `fix` | handle the new events in `onEmit` |
| Menu | the `xs` trigger is 40px on touch screens | nothing |
| Members | new `invitations` with `RequestedResend` and `RequestedRevoke`; search and paging over long lists; the inline confirm's button names the person | handle the new events in `onEmit` |
| Workflow Builder template | steps are a tree with paths and loops, fields by id, accounts and tests; the `Workflows` service gains `update`, `publish`, `setOn`, `versions`, `restore`, `connections`, `connect` and `replayFromStep` | port a custom `Workflows` implementation to the new interface |

## Workspace

| Component | Change | What to do |
| --- | --- | --- |
| Sign-in | new `methods` (`"password"`, `"link"`, `"passkey"`); new routes `signInLink` and `passkey` in `AuthPaths`; a 429 says when to try again | serve `POST /sign-in-link` and `GET`/`POST /passkey` to offer those methods |
| Sign-in | the password field's label is its own `<label for>`, beside a Show button | query it by label "Password" as before |
| Settings | new `SettingsSaveBar` and `GuardUnsavedChanges` for forms saved together | nothing |
| Secrets | `Vault` items take `scopes`, `expires`, `expired`, `rotateWarning`; `can` takes `"rotate"`; new event `RequestedRotate`; `SecretValues` is exported | handle `RequestedRotate` in `onEmit` |
| Connections, Secrets | Escape in an inline confirm keeps the item | nothing |
## Conversation and agents

| Component | Change | What to do |
| --- | --- | --- |
| Agent Tools | two components with one `agentId` both render; the later one is `id#2` to agents until the first leaves, and the console warns | give each its own `agentId` |
| Tool Confirmation | `ConfirmRequest` gains `expiresAt`; the dialog counts down, drops message tags from its wording and colours Allow as a danger when the step can't be undone; mounted twice, only the first mount asks | nothing |
| Thread | new `attachments` on a message, shown as chips; a person's single line breaks are kept | pass the files a message was sent with |
| Thread | `ThreadView` copies a message itself and edits your own message in place; `RequestedAction` carries `body` for `edit`; new `branch: { index, count }` on a message | store `body` when `action` is `edit` |
| Streaming Text | new `onRetry` and `key`; code blocks show their language and Copy | pass `key` (the message id) when a page shows several replies |
| Steps and Tool Calls | new `error`, `onRetry(step)` and `detail(step)` | show a failure's reason in `error`; put an Approval in `detail` |
| Conversation | new `latest`: the id of the reader's newest message, which jumps the view down when it changes | pass it |
| Composer | `ComposerFile` gains `id`; `Attached` carries `files` and `added` (the `File`s); `Sent` carries `files` and `command`; new `commands` | upload `Attached.added` by id; read `Sent.files` |
| Channel | new `RequestedEdit` (required in `onEmit`), `lastRead`, `can: ["edit"]` | handle `RequestedEdit`; pass `lastRead` for the "New" line |
| Question | `Answered` carries `request`; new `outcome`, `input` checks, `multiple` and `other` | settle each answer through `outcome` |
| Approval | new `outcome`: Pending holds the buttons, Refused shows the reason | pass the app's answer by the approval's `id` |
| Inbox | new `undo` and `RequestedUndo` (required in `onEmit`) | pass the last change and handle undo |
| Computer | new state `reconnecting`, `can: ["reconnect"]` and `RequestedReconnect` (required in `onEmit`) | handle reconnecting |
| Memory, Skills | search; new `can` value `import` and `RequestedImport` (required in `onEmit`) with the picked `File`s | handle or ignore `RequestedImport` |
## Foundations

| Component | Change | What to do |
| --- | --- | --- |
| App Bootstrap, Themes | `createApp`'s root and `createAppTheme({ scheme: "system" })` no longer set `color-scheme: light dark`; the page's scheme shows (base.css follows the device, `<html data-scheme>` pins one) | load `base.css` from App Setup; to let people pick, add `schemeScript` to index.html's head and run `ChangeScheme` |
| App Shell | the sidebar becomes a drawer below 640px of frame (was 768px); between 640 and 1023px an open end panel floats over the page | nothing, unless you relied on the drawer at 640–767px |
| App Shell | the toggle buttons send `ClickedSidebarToggle` and move focus to the other toggle; Mod+\ and agents still send `RequestedToggleSidebar` | nothing |
| Command Menu | matching is looser (letters in order at word starts) and ranks by fit; the group with the best match comes first while searching | update tests that assert the order of search results |
| Command Menu | new `recent` lists recent commands when the menu opens; the trigger shows the shortcut only while `shortcut` is on | pass `recent` from `RequestedCommand` |
| Copy Button | “Copied” shows in the button, not beside it | update tests that read the status text beside the button |
| Dialog | under 640px wide it's a full-width sheet at the bottom | nothing |
| Button, Menu, Picker, Tabs, Segmented Control, inputs | 40px tall on coarse pointers | check dense layouts on touch screens |
| Checkbox, Switch, Radio Group, Segmented Control, Picker | new `readOnly` | pass it for values someone else controls |
| Account Menu | new `detail` on a workspace; long lists scroll | nothing |
| Search | new `recent` lists recent searches before anything is typed | pass `recent` from `RequestedSearch` |
| Tabs | one row that scrolls instead of wrapping | nothing |
## Documents and collaboration

| Component | Change | What to do |
| --- | --- | --- |
| Editor | new `image` block type (`Block.image`: `src`, `alt`, `width`, `height`, `uploading`), offered as "Image" in the `/` menu; a pasted, dropped or chosen picture becomes one | handle the new `RequestedUpload` event: store the file (fetch it from `preview`), then send the block back with its `src` and without `uploading` |
| Editor | a caret in a link shows a card to open, edit or remove it; Mod+K there edits the whole link; an address the editor can't link keeps the form open with an error | nothing |
| Editor | a code block's language is a list in its corner; Enter after two empty lines at the end leaves the code | nothing |
| Editor | pasting onto an empty line keeps the pasted blocks' types, and a `<b style="font-weight:normal">` wrapper isn't bold | nothing |
| Document Blocks | a toggle renders as `details` and `summary` with its nested blocks inside, so readers can open it | style toggles by `details`/`summary` instead of hidden siblings |
| Blocks | `updateBlock` removes any field passed as `undefined` (it took only `color` off before) | nothing |
| Comments | `RequestedEdit` and `RequestedDelete` carry a `request` id and settle from `outcomes` like a post; new `RequestedReaction` and `Comment.reactions` | handle `RequestedReaction`; answer edits and deletes in `outcomes` with the same `request` |
| Comments | with no reactions, "Add a reaction" sits in the comment's header; resolving a thread moves focus to "Show N resolved" | nothing |
| Diff | new line comments: `comments`, `openComment`, `can: ["comment"]`, the `thread` slot, and the events `RequestedComment` and `OpenedComment` | add both events to `onEmit` (`() => undefined` if you don't take comments) |
| Diff | new `ChangedFiles`: several files with a tree, comment counts, and one layout switch | use it for a pull request's files instead of a list of `Diff`s |
| Pull Request | new `reviewers`, `requiredApprovals`, `mergeable`, check `required` and `description`; new events `RequestedMerge` and `RequestedRerun`, answered through `outcome` | add both events to `onEmit`; pass `can: ["merge", "rerun"]` to offer them |
| Page Title | `RequestedCover` may carry `position` (0–100) after "Reposition"; new `coverPosition` | store `position` with the cover and pass it back as `coverPosition` |
| Page Tree | a drag that rests on a closed page opens it; an empty rename is refused | nothing |
| Sharing | new `inviteEmails` lets people type or paste addresses; new event `RequestedInvite` with `request`, `emails` and `role` | handle `RequestedInvite` and answer it in `outcomes` with the same `request` |
| Inline Database | new `loading` and `empty`; the views menu is a radio group | nothing |
| Editor | Mod+K on a selection or a link is the editor's (the key arrives `defaultPrevented`); new `pageTitle` sends ArrowUp on the first line into that PageTitle | a global shortcut of your own skips a `defaultPrevented` key; pass `pageTitle` with the PageTitle's `id` |
| Command Menu | its ⌘K skips a key a focused control already claimed | nothing |
| Menu | a menu button with words is 40px tall on touch screens | nothing |
| Pull Request | after Re-run, focus moves to the check's row, and the checks stay open | nothing |
| Citations | Escape hides the source card under the pointer or focus | nothing |
