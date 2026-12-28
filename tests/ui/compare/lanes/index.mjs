import { createDraftLane } from './drafts.mjs';
import { executionLane } from './execution.mjs';
import { mkvLane } from './mkv.mjs';
import { queueLane } from './queue.mjs';
import { windowLane } from './window.mjs';

/**
 * The states to compare, grouped into lanes. Every lane drives its own app and calls
 * `capture` with a name for each state. `volatileProgress` marks lanes that run
 * tasks, whose progress and speed are never the same twice.
 *
 * Longest first, so the lanes that run at the same time end at about the same time.
 */
export const LANES = [
  queueLane,
  mkvLane,
  createDraftLane('video features', ['转码压缩', '无损剪切', '视频合并']),
  createDraftLane('other features', ['音频工具', '字幕封装', 'MKV 封装编辑', '轨道提取', 'GIF 图片']),
  windowLane,
  executionLane,
];
