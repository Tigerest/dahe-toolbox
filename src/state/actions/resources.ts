import type { AttachmentFile } from '../../../shared/ipc';
import type { MkvAttachmentOption, MkvTrackOption } from '../../../shared/types';
import { withExtractionOutput } from '../../domain/queue';
import { createNewAttachmentOption } from '../../domain/resources';
import type { WorkspaceActions } from '../types';
import { editTask, type ActionContext } from './context';

/** Tracks, attachments and chapters of a single MKV task. */
export function createResourceActions({ store, desktop, notify }: ActionContext) {
  const editTracks = (taskId: string, edit: (track: MkvTrackOption) => MkvTrackOption) => editTask(store, taskId, (task) => (
    task.trackOptions ? withExtractionOutput({ ...task, trackOptions: task.trackOptions.map(edit) }) : task
  ));

  const editAttachments = (taskId: string, edit: (attachments: MkvAttachmentOption[]) => MkvAttachmentOption[]) => (
    editTask(store, taskId, (task) => ({ ...task, attachmentOptions: edit(task.attachmentOptions ?? []) }))
  );

  const patchAttachment = (taskId: string, attachmentKey: string, patch: Partial<MkvAttachmentOption>) => (
    editAttachments(taskId, (attachments) => attachments.map((attachment) => (attachment.key === attachmentKey ? { ...attachment, ...patch } : attachment)))
  );

  const chooseAttachments = async (): Promise<AttachmentFile[]> => {
    try {
      return await desktop?.selectAttachments() ?? [];
    } catch (error) {
      notify(`选择附件失败：${String(error)}`, 'error');
      return [];
    }
  };

  return {
    changeTrack: (taskId, trackKey, patch) => {
      editTracks(taskId, (track) => (track.key === trackKey ? { ...track, ...patch } : track));
    },

    selectTracks: (taskId, isSelected) => {
      editTracks(taskId, (track) => ({ ...track, selected: isSelected(track) }));
    },

    addAttachments: async (taskId) => {
      const files = await chooseAttachments();
      if (!files.length) return;
      const added = editAttachments(taskId, (attachments) => [
        ...attachments,
        ...files.map((file) => createNewAttachmentOption(file.path, file.size)),
      ]);
      if (added) notify(`已添加 ${files.length} 个附件，执行任务时写入新 MKV。`);
    },

    replaceAttachment: async (taskId, attachmentKey) => {
      const replacement = (await chooseAttachments()).at(0);
      if (!replacement) return;
      if (patchAttachment(taskId, attachmentKey, { replacementPath: replacement.path, selected: true })) {
        notify('已选择替换内容；附件名称、MIME 与说明仍可单独编辑。');
      }
    },

    changeAttachment: (taskId, attachmentKey, patch) => {
      patchAttachment(taskId, attachmentKey, patch);
    },

    removeAttachment: (taskId, attachmentKey) => {
      editAttachments(taskId, (attachments) => attachments.filter((attachment) => attachment.key !== attachmentKey));
    },

    changeChapters: (taskId, chapterEditions) => {
      editTask(store, taskId, (task) => ({ ...task, chapterEditions }));
    },
  } satisfies Partial<WorkspaceActions>;
}
