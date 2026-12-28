/** Size limits enforced on both sides of the IPC boundary. */
export const LIMITS = {
  sourcesPerTask: 200,
  tracksPerTask: 1000,
  attachmentsPerTask: 2000,
  chapterEditions: 200,
  chapterAtoms: 10_000,
  chapterDepth: 32,
  chapterChildren: 1000,
  chapterDisplays: 100,
  /** Longest text that is read from a media file. Everything read must also be accepted again. */
  mediaTextLength: 1000,
  trackNameLength: 1000,
  attachmentNameLength: 1000,
  attachmentDescriptionLength: 1000,
  mimeTypeLength: 200,
  languageTagLength: 35,
  chapterTitleLength: 1000,
  previousOutputs: 20_000,
  savedTasks: 10_000,
} as const;
