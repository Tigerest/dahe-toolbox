# Feature workspaces implementation plan

**Goal:** Give each media function a useful workspace, expose track import/removal, and make editor height adjustable.

**Architecture:** Keep the existing task model and execution engines. Present a card queue beside batch/focused editors, and a compact queue above composition editors. Keep source tracks in the model when excluded from output so removal is reversible and mkvmerge receives explicit exclusions.

**Tech stack:** Electron, React, TypeScript, CSS, Vitest and existing CDP UI checks.

**Spec:** User feedback in this task: function-specific right-side pages, discoverable track add/remove, resizable editor, clear explanations.

## Work

- [x] Add `appendTrackSources(task, candidates)` in `src/domain/mkv.ts`; test preservation of edited tracks, chapters, attachments, source indices and duplicate file handling in `src/domain/mkv.test.ts`.
- [x] Add generation-guarded source import in `src/App.tsx`. Support selecting files and dropping onto the current task; reject execution while importing and invalidate imports when tasks are removed.
- [x] Expose add/remove/restore and bulk track selection in `src/components/TrackInspector.tsx`. Add/remove/reorder segments within the merge editor.
- [x] Add `PanelResizeHandle` and per-feature persisted heights in `ParameterPanel`; support pointer, keyboard and reset without resizing the native window during a drag.
- [x] Restructure `App`, `TaskTable`, `ParameterPanel` and `workspace.css`: batch encoding uses queue left/settings right; trim, audio, subtitle and GIF use editor left/queue right; merge and MKV use a compact queue above a large editor. Use function-specific mode cards and controls.
- [x] Verify via `npm test`, `npm run build`, execution integration and expanded `scripts/ui-workflow-check.mjs`. Check all eight pages, compact/large viewports, resize persistence, track append/removal output, and existing batch workflows.
- [x] Review the changes, update workspace documentation, and restart the requested project instance with its saved task state preserved.
