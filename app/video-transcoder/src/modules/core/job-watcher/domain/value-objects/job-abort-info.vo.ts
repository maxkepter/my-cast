import { JobAbortInfo } from '../../contracts/job-watcher.contract';

export type JobAbortInfoInput = Omit<JobAbortInfo, 'abortedAt'> & {
  readonly abortedAt: number;
};

/**
 * Creates a clean, frozen JobAbortInfo value object with undefined optional fields omitted.
 */
export function createFrozenAbortInfo(input: JobAbortInfoInput): JobAbortInfo {
  const info: {
    category: JobAbortInfo['category'];
    abortedAt: number;
    code?: string;
    conditionId?: string;
    childId?: string;
    detail?: string;
  } = {
    category: input.category,
    abortedAt: input.abortedAt,
  };

  if (input.code !== undefined) {
    info.code = input.code;
  }
  if (input.conditionId !== undefined) {
    info.conditionId = input.conditionId;
  }
  if (input.childId !== undefined) {
    info.childId = input.childId;
  }
  if (input.detail !== undefined) {
    info.detail = input.detail;
  }

  return Object.freeze(info);
}
