import { Paperclip, Plus } from 'lucide-react';
import type { MediaTask } from '../../../shared/types';
import { useWorkspaceActions } from '../../state/context';
import { AttachmentRow } from './AttachmentRow';

export function AttachmentList({ task }: { task: MediaTask }) {
  const { addAttachments } = useWorkspaceActions();
  const attachments = task.attachmentOptions ?? [];
  const selectedCount = attachments.filter((attachment) => attachment.selected).length;
  return (
    <div className="attachment-editor">
      <div className="resource-toolbar">
        <div>
          <strong>{selectedCount} / {attachments.length} 个附件将写入</strong>
          <span>取消勾选会从新 MKV 中移除；源文件始终不变。</span>
        </div>
        <button type="button" onClick={() => void addAttachments(task.id)}><Plus size={14} />添加附件</button>
      </div>
      {attachments.length === 0 ? (
        <div className="resource-empty">
          <Paperclip size={22} />
          <strong>当前没有附件</strong>
          <span>可添加字体、封面、说明文件或任意二进制资源。</span>
          <button type="button" onClick={() => void addAttachments(task.id)}><Plus size={14} />选择文件</button>
        </div>
      ) : (
        <div className="attachment-list">
          {attachments.map((attachment) => <AttachmentRow key={attachment.key} taskId={task.id} attachment={attachment} />)}
        </div>
      )}
    </div>
  );
}
