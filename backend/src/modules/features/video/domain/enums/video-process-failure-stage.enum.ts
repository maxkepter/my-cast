export const VideoProcessFailureStage = {
  TRANSCODE: 'TRANSCODE',
  UPLOAD: 'UPLOAD',
  DLQ: 'DLQ',
} as const;

export type VideoProcessFailureStage =
  (typeof VideoProcessFailureStage)[keyof typeof VideoProcessFailureStage];
