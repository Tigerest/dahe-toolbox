import type { TaskParameters } from '../../../shared/types';

/** Every tab edits parameters through these two; the panel decides whose parameters they are. */
export interface TabProps {
  parameters: TaskParameters;
  onChange: (patch: Partial<TaskParameters>) => void;
}
