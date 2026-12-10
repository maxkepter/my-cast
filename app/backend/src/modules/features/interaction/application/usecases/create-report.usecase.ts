import { CreateReportReq } from '../../dtos/req.dto';
import { ReportSubmissionRes } from '../../dtos/res.dto';

export interface CreateReportUseCase {
  /**
   * Báo cáo nội dung video hoặc comment vi phạm tiêu chuẩn cộng đồng.
   *
   * @param reporterId - ID người báo cáo (null nếu guest báo cáo).
   * @param dto - Nội dung báo cáo.
   * @returns ReportSubmissionRes.
   */
  createReport(
    reporterId: string | null,
    dto: CreateReportReq,
    reporterIp?: string | null,
  ): Promise<ReportSubmissionRes> | ReportSubmissionRes;
}
