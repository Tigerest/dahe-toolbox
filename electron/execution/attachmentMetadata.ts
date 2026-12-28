import { attachmentMetadataArgs, attachmentMetadataChanged } from '../../shared/commands/mkvtoolnix';
import type { ExecutionTask, MediaAttachmentInfo, MkvAttachmentOption } from '../../shared/types';
import { inspectMedia } from '../mkv/identification';
import type { JobContext } from './job';
import { runMkvTool } from './mkvtoolnix';
import type { ExecutionTools } from './tools';

interface AttachmentMatch {
  option: MkvAttachmentOption;
  /** ID of the attachment in the new file. mkvmerge numbers attachments anew. */
  outputId: number;
}

/**
 * Finds the copied attachments in the new file, or takes them by position when nothing fits. mkvmerge
 * keeps their UIDs. It writes attachments of several sources only once when the UID, or the name,
 * description and size are equal, whatever their types are, so all of them find the same one.
 */
export function matchAttachments(options: MkvAttachmentOption[], written: MediaAttachmentInfo[]): AttachmentMatch[] {
  const unmatched = [...written];
  return options.map((option) => {
    const hasSameUid = (attachment: MediaAttachmentInfo) => option.uid !== undefined && attachment.uid === option.uid;
    const looksAlike = (attachment: MediaAttachmentInfo) => attachment.fileName === option.originalFileName
      && (attachment.description ?? '') === option.originalDescription
      && attachment.size === option.size;
    const match = written.find(hasSameUid) ?? unmatched.find(looksAlike) ?? written.find(looksAlike) ?? unmatched.at(0);
    if (!match) throw new Error(`无法在输出文件中定位附件“${option.originalFileName}”`);
    if (unmatched.includes(match)) unmatched.splice(unmatched.indexOf(match), 1);
    return { option, outputId: match.id };
  });
}

/** mkvmerge copies attachments unchanged, so new names, types and descriptions are written into the finished file. */
export async function updateAttachmentMetadata(task: ExecutionTask, tools: ExecutionTools, context: JobContext): Promise<void> {
  const copied = (task.attachmentOptions ?? []).filter((attachment) => attachment.selected && !attachment.isNew && !attachment.replacementPath);
  if (!copied.some(attachmentMetadataChanged)) return;
  const { mkvmerge, mkvpropedit } = tools;
  if (!mkvmerge || !mkvpropedit) throw new Error('附件元数据编辑需要 mkvmerge 与 mkvpropedit 核心');

  const { attachments } = await inspectMedia({ mkvmerge }, task.outputPath, context.signal);
  const updates = matchAttachments(copied, attachments)
    .filter(({ option }) => attachmentMetadataChanged(option))
    .flatMap(({ option, outputId }) => [...attachmentMetadataArgs(option), '--update-attachment', String(outputId)]);
  context.reportProgress({ progress: 98 });
  await runMkvTool('mkvpropedit', mkvpropedit, [task.outputPath, ...updates], context);
}
