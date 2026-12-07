import { Readable } from 'node:stream';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance, AxiosRequestConfig } from 'axios';
import {
  ClientService,
  RequestConfig,
} from '../application/client-service.interface';

@Injectable()
export class AxiosClientService implements ClientService {
  private readonly logger = new Logger(AxiosClientService.name);
  private readonly client: AxiosInstance;

  constructor(private readonly config: ConfigService) {
    const baseURL = this.config.get<string>('BACKEND_URL');
    const timeout = this.config.get<number>('BACKEND_TIMEOUT', 30000);
    this.client = axios.create({
      ...(baseURL ? { baseURL } : {}),
      timeout,
      headers: { 'Content-Type': 'application/json' },
    });

    this.client.interceptors.response.use(
      (res) => res,
      (err) => {
        this.logger.error('HTTP request failed');
        return Promise.reject(err);
      },
    );
  }

  private buildRequestConfig(
    config?: RequestConfig,
    data?: unknown,
  ): AxiosRequestConfig | undefined {
    const headers = config?.headers ? { ...config.headers } : {};
    let fallbackContentType = false;

    if (
      (Buffer.isBuffer(data) ||
        data instanceof Readable ||
        (typeof data === 'object' &&
          data !== null &&
          typeof (data as { pipe?: unknown }).pipe === 'function')) &&
      !Object.keys(headers).some(
        (name) => name.toLowerCase() === 'content-type',
      )
    ) {
      headers['content-type'] = 'application/octet-stream';
      fallbackContentType = true;
    }

    if (!config?.headers && !fallbackContentType) {
      return config;
    }
    return { ...config, headers };
  }

  async get<T = any>(url: string, config?: RequestConfig): Promise<T> {
    const res = await this.client.get<T>(url, this.buildRequestConfig(config));
    return res.data;
  }

  async post<T = any>(
    url: string,
    data?: any,
    config?: RequestConfig,
  ): Promise<T> {
    const res = await this.client.post<T>(
      url,
      data,
      this.buildRequestConfig(config, data),
    );
    return res.data;
  }

  async put<T = any>(
    url: string,
    data?: any,
    config?: RequestConfig,
  ): Promise<T> {
    const res = await this.client.put<T>(
      url,
      data,
      this.buildRequestConfig(config, data),
    );
    return res.data;
  }

  async patch<T = any>(
    url: string,
    data?: any,
    config?: RequestConfig,
  ): Promise<T> {
    const res = await this.client.patch<T>(
      url,
      data,
      this.buildRequestConfig(config, data),
    );
    return res.data;
  }

  async delete<T = any>(url: string, config?: RequestConfig): Promise<T> {
    const res = await this.client.delete<T>(
      url,
      this.buildRequestConfig(config),
    );
    return res.data;
  }
}
