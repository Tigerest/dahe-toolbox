import { createWorkspace } from '../../lib/workspace.mjs';

const TABS_BY_FEATURE = {
  转码压缩: ['概览', '输入', '视频', '音频', '字幕', '滤镜', '输出', '高级'],
  无损剪切: ['概览', '剪辑范围', '视频', '音频', '字幕', '输出', '高级'],
  视频合并: ['概览', '输入', '输出', '高级'],
  音频工具: ['概览', '输入', '音频', '输出', '高级'],
  字幕封装: ['概览', '输入', '字幕', '输出', '高级'],
  'MKV 封装编辑': ['概览', '输入', '输出', '高级'],
  轨道提取: ['概览', '输入', '输出', '高级'],
  'GIF 图片': ['概览', '画面与尺寸', '输出', '高级'],
};

/** Shows every tab of some features while no task is selected. */
export function createDraftLane(name, features) {
  return {
    name,
    workspace: () => createWorkspace(),
    async play({ page, capture }) {
      for (const feature of features) {
        await page.click('.feature-button', feature);
        for (const tab of TABS_BY_FEATURE[feature]) {
          await page.click('.tabs-scroll button', tab);
          await capture(`${feature} ${tab}`);
        }
      }
    },
  };
}
