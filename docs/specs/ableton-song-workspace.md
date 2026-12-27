# Ableton song workspace

Design approved December 26, 2026. Option A uses a compact song menu.
Implementation awaits a separate go-ahead.

[Approved design direction in Doop](http://localhost:4300/c/evjUqAXiS2?frame=7JOnAa7dlu) ·
[Clickable review](http://localhost:4300/c/evjUqAXiS2/proto?page=8QHcDA9NYE) ·
[Original workflow and supporting states](http://localhost:4300/c/evjUqAXiS2?page=TDKCOTZUOD)

The Option A header governs all song views and dialogs. The original workflow
supplies the creation, checkpoint, and editing states that the compact prototype
links back to. The template name in the original mockup predates the current
configured Beat & Vocals starter.

## Outcome

A musician can start Song 01, name it 01 · After Hours, write and recover a Hook,
then open Vocals, Mix A, or Mix B with the same note. They can revisit a saved
mix and see the exact lyrics and tasks that went with it.

## Starting point

`music-project new <ID> <working-title> --ableton` already seeds
`01 Beat.als` and `00_Project Info/Lyrics.md` inside a new project.
It currently uses `Default Beat & Vocals.als` through its configured starter
path. Number allocation, linked opening, visible title synchronization, and
checkpoint references are new behavior. The existing launcher owns project
creation and rename. PhantomPad consumes stable links and owns the note UI.

The [Song Chain baseline](https://github.com/TheKelvinPerez/phantompad/blob/67dad49805bcd241da63893dc0446651b0d280ed/docs/specs/song-chain.md)
remains on its own branch. **SW-02** changes the presentation of C1 through C4
when the compact header is active. C5 through C7 and the existing timer behavior
still apply. Integrate or port the reviewed Song Chain implementation before
using it as the foundation for this work. Keep open worktrees separate.

## Requirements

### SW-01 · Create and identify the song

- Provide one **New Song** action in the existing music-project workflow.
  Allocate the next sequential numeric ID, with at least two digits. Check
  active and archived songs and serialize allocation with creation so concurrent
  requests get different IDs. Imported projects retain their existing IDs.
- Seed a Live Project from the configured starter and link its existing
  `Lyrics.md`. Show **01** before naming. **Open Beat and note** opens the set
  in Live and its note in PhantomPad. A launch failure offers retry against the
  created project. Missing template or failed creation produces no usable
  partial song. Existing explicit-ID commands remain available.
- **Rename song…** updates the display title in Music Projects and PhantomPad.
  The ID and existing set filenames stay stable. Resolve the current project
  location by ID after a project folder rename. Preserve lyrics, Archive,
  Song Chain, set links, and History.
- Verify through the launcher with two quick creations, an archived ID, a missing
  starter, and a launch retry. In human QA, a first-time user creates, opens,
  and names the song unaided.

### SW-02 · Use Option A and retain Song Chain controls

- The top row shows back, song identity, the current Ableton set picker, and
  the familiar Look and feel, More, and Hide icons. The second row shows the
  current view with a chevron and the timer
  summary. Keep two rows at the normal 420 px width and the narrow 280 px
  width. Truncate a long title before dropping an essential control. Keep menus
  inside the panel and usable at the supported minimum height.
- The current-view button opens the grouped song menu. It offers Lyrics,
  Preview, Song sheet, Cue, Mix Notes, History, Song archive, and song actions.
  Command + E switches between editing and Markdown Preview. Show the
  selected view. Keep view-specific primary actions in their views. History
  opens directly to its list. Back from a checkpoint goes to History, and Back
  from History returns to the originating live view.
- Menus support keyboard navigation, selection, Escape dismissal, and focus
  return. Closing a menu or dismissing a timer detail view should preserve
  editor position, and incoming Cue keys must be handled by the open menu
  before reaching the Cue view. Preserve the native floating window behavior.
- For songs with Song Chain enabled, keep the countdown, state, and progress
  visible while working and browsing History. Clicking the timer reveals
  the existing named steps, start/pause/resume, Next step, and total. Clicking a
  named step still changes to it and retains time spent. A time-up state expands
  the controls immediately, with Next step and 10 more minutes. The 20-hour
  finish/save-best-parts flow stays available. Preserve the opt-in, pauses on
  hiding the chain or closing the app, and existing timer persistence rules.
  Changing views or sets never advances the chain.
- Verify the History-to-checkpoint-and-back flow using the shared header first.
  Check compact, expanded, time-up, long-title, and minimum-size states, keyboard
  navigation and focus, AeroSpace exclusion, and visibility across workspace
  switches. A first-time user can find History and the named steps unaided.

### SW-03 · Switch Ableton sets and keep one live note

- Use Live's native Save As or the existing project fork workflow for new
  versions. Link each relative, project-local `.als` path with a stable set ID
  and a display label. Beat opens Write, Vocals opens Cue, and Mix A and Mix B
  open Mix Notes. These labels are examples of set roles, with support for
  additional mix versions. Opening a set uses the system launch path and lets
  Live handle its own unsaved changes.
- Resolve the same live note and Archive across every set. Existing projects
  can link their current note and sets in place. Add or repair a link by
  choosing the local project file. If Live, a set, or its location cannot be
  found, keep the song note available and offer retry or relink.
- A set can reference a checkpoint ID. Offer access to that snapshot from its
  set entry and show its set association in History. Opening a linked set
  leaves the live note in place. Checkpoint recall is an explicit action.
- Verify from Beat through Vocals, Mix A, and Mix B, then reopen after rename
  and after moving a set. A first-time user opens the intended set and can find
  which lyrics went with it.

### SW-04 · Checkpoint, compare, and restore lyrics

- **Save now** and Command + S record the lyrics in History, including when
  autosave has already written that draft. Autosave alone writes the draft.
  Saving identical lyrics again skips the duplicate History entry. Preserve
  the lyrics present when the user saves, including during an in-flight autosave.
- **Save checkpoint** can also create a named snapshot for linked songs.
  History shows saved lyrics, named checkpoints, set associations, and
  recovery checkpoints. The empty view shows the save shortcut. Song archive
  remains the place for ideas and alternate lines.
- Compare a saved checkpoint with the current draft by section. Show unchanged
  sections and line additions/removals with labels or signs as well as color.
  Identify repeated section headings unambiguously. Offer a read-only preview
  of a checkpoint linked to a saved set.
- Restore only a chosen section after confirmation. Commit a recoverable
  snapshot of the current draft before writing the replacement. If that
  snapshot cannot be saved, leave the draft intact. Handle a missing or
  ambiguous target without guessing. Reload or reconcile if the external
  draft changed while comparing. A recovery checkpoint can restore its own
  section through the same path.
- Verify the two-line Hook revision, repeated Hook labels, write failure,
  outside edit, and recovery after reopening. A first-time user can recover
  the original Hook and find the newer draft again.

### SW-05 · Keep Mix Notes and tasks on the song

- Let users add freeform notes or checkable tasks. A version tag, section, and
  bar reference are optional. A task with no version tag is shared across all
  mixes. Mix A and Mix B show the shared list with tags identifying scope.
- Persist a task toggle immediately, with save status and a recoverable error
  if persistence fails. **Open only** hides completed tasks and leaves
  freeform notes visible. Offer a useful empty state and a way to clear the
  filter when no tasks remain. Support keyboard access with an announced
  checkbox state.
- Verify adding a note and both tagged and whole-song tasks, toggling,
  filtering, and reopening the note in a different mix. Human QA uses an
  unfinished Mix A vocal task and a completed whole-song mono check.

### SW-06 · Recall a mix checkpoint

- From Mix Notes, take a named checkpoint of the lyrics, freeform notes,
  tasks, tags, references, and completion state as a consistent snapshot.
  Link the saved checkpoint to the selected set and retain earlier linked
  checkpoints in History when saving another. If the selected set cannot be
  linked, show what failed and keep existing links usable.
- Show the saved snapshot read-only and offer a clear return to live Mix Notes.
  Later changes to the live note do not change the saved state. Opening a
  checkpoint leaves the Ableton session as it was.
- Verify saving **Mix A bounce**, changing a task and lyric line live,
  inspecting the old words and checkbox states, and returning to the live
  note. Test failed snapshot/link persistence as well as the happy path.

## Local data and action boundaries

- Keep `Lyrics.md` human-editable and retain its Archive section. Store stable
  song identity, title, version links, timer metadata, Mix Notes, and checkpoint
  metadata outside the lyric text. New metadata is versioned. One project owns
  the relative note path, zero or more set links, and the checkpoint IDs.
- Music Mode notes without a linked project keep their lyric History in local
  app storage on the Mac.
- At the launcher/app boundary pass or resolve the existing project root and
  stable song ID. File references are project-relative paths. Validate links
  after resolving them, including symlinks. Invalid or out-of-project set
  paths must show a repair action. Treat names and content as data in launcher
  arguments and the renderer.
- Keep writes serialized with the existing unsaved-note and outside-change
  guards. Publish new snapshots and their links consistently. A retry may
  finish a pending operation, and should not duplicate the existing song or
  snapshot. Use fixtures for recoverable read/write, stale-link, and interrupted
  save scenarios. Keep working notes, recordings, and machine-local paths out
  of Git and test evidence.
- Scope ends at opening Live sets and consuming project links. Editing Live
  internals, adding custom Live devices, automatic audio processing, cloud
  sync, and installer work are outside this feature.

## Delivery and verification

Start with the committed spec and project foundation, then ship the compact
History shell with an alternate timer state before applying it to other
views. Use black-box checks through the CLI, renderer, and file workflow.
Run `npm test`, `npm run check`, and the locked Rust tests via the project's
verification workflow. Complete human QA in the floating macOS panel with
Ableton using a disposable project. Confirm the new song, rename, Hook
compare/restore, set changes, Mix Notes, and checkpoint recall in one journey.

Planning is complete when the parent issue and its ordered implementation
tickets are published. Start implementation only after explicit authorization.
