import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  CurrentUser,
  OptionalJwtGuard,
} from '../../../auth/contracts/auth.contract';
import { ContentReportService } from '../../application/services/content-report.service';
import { CreateReportReq } from '../../dtos/req.dto';
import { ReportSubmissionRes } from '../../dtos/res.dto';

@Controller(['api/reports', 'reports'])
export class ContentReportController {
  constructor(private readonly contentReportService: ContentReportService) {}

  @Post()
  @UseGuards(OptionalJwtGuard)
  @HttpCode(HttpStatus.CREATED)
  async createReport(
    @CurrentUser('userId') reporterId?: string,
    @Body() dto?: CreateReportReq,
    @Req() req?: Request,
  ): Promise<ReportSubmissionRes> {
    const forwardedFor = req?.headers?.['x-forwarded-for'];
    const forwardedIp = Array.isArray(forwardedFor)
      ? forwardedFor[0]
      : forwardedFor?.split(',')[0]?.trim();
    const reporterIp = req?.ip || forwardedIp || null;

    return this.contentReportService.createReport(
      reporterId ?? null,
      dto as CreateReportReq,
      reporterIp,
    );
  }
}
