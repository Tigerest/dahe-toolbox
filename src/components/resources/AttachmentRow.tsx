import { Paperclip, Replace, Trash2 } from 'lucide-react';
import { LIMITS } from '../../../shared/limits';
import { fileNameOf } from '../../../shared/paths';
import type { MkvAttachmentOption } from '../../../shared/types';
import { formatSize } from '../../domain/format';
import { useWorkspaceActions } from '../../state/context';
import { LabeledInput } from './LabeledInput';

function originOf(attachment: MkvAttachmentOption): string {
  if (attachment.replacementPath) return `替换内容：${fileNameOf(attachment.replacementPath)}`;
  if (attachment.isNew) return fileNameOf(attachment.externalPath ?? attachment.fileName);
  return `来自输入 ${attachment.sourceIndex + 1}`;
}

interface AttachmentRowProps {
  taskId: string;
  attachment: MkvAttachmentOption;
}

function AttachmentActions({ taskId, attachment }: AttachmentRowProps) {
  const { changeAttachment, replaceAttachment, removeAttachment } = useWorkspaceActions();
  const { key, isNew, replacementPath } = attachment;

  const toggleReplacement = () => {
    if (replacementPath) changeAttachment(taskId, key, { replacementPath: undefined });
    else void replaceAttachment(taskId, key);
  };
  const exclude = () => {
    if (isNew) removeAttachment(taskId, key);
    else changeAttachment(taskId, key, { selected: false });
  };

  return (
    <div className="attachment-actions">
      {!isNew && (
        <button type="button" title={replacementPath ? '取消内容替换' : '用另一个文件替换附件内容'} onClick={toggleReplacement}>
          <Replace size={13} />
        </button>
      )}
      <button type="button" className="danger-icon" title={isNew ? '移除新增计划' : '不写入输出 MKV'} onClick={exclude}>
        <Trash2 size={13} />
      </button>
    </div>
  );
}

export function AttachmentRow({ taskId, attachment }: AttachmentRowProps) {
  const { changeAttachment } = useWorkspaceActions();
  const change = (patch: Partial<MkvAttachmentOption>) => changeAttachment(taskId, attachment.key, patch);
  return (
    <div className={`attachment-row ${attachment.selected ? 'is-selected' : ''}`}>
      <label className="resource-check" title="决定该附件是否写入输出 MKV">
        <input type="checkbox" checked={attachment.selected} onChange={(event) => change({ selected: event.target.checked })} />
        <span><Paperclip size={14} /></span>
      </label>
      <div className="attachment-identity">
        <b>{attachment.isNew ? '新增' : `#${attachment.id}`} · {formatSize(attachment.size)}</b>
        <small title={attachment.replacementPath || attachment.externalPath}>{originOf(attachment)}</small>
      </div>
      <LabeledInput
        label="文件名"
        value={attachment.fileName}
        maxLength={LIMITS.attachmentNameLength}
        onChange={(fileName) => change({ fileName })}
      />
      <LabeledInput
        label="MIME 类型"
        value={attachment.contentType}
        maxLength={LIMITS.mimeTypeLength}
        placeholder="application/octet-stream"
        onChange={(contentType) => change({ contentType })}
      />
      <LabeledInput
        label="说明"
        value={attachment.description ?? ''}
        maxLength={LIMITS.attachmentDescriptionLength}
        placeholder="可选"
        onChange={(description) => change({ description })}
      />
      <AttachmentActions taskId={taskId} attachment={attachment} />
    </div>
  );
}
