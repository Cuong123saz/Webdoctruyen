import fp from 'fastify-plugin';
import { AppError } from '../lib/errors.ts';

interface FastifyLikeError {
  statusCode?: number;
  code?: string;
  validation?: unknown;
  message: string;
}

/** Mọi lỗi trả về cùng một format: { statusCode, code, message }. */
export const errorsPlugin = fp(
  async (app) => {
    app.setErrorHandler((err: FastifyLikeError, request, reply) => {
      if (err instanceof AppError) {
        return reply.status(err.statusCode).send({ statusCode: err.statusCode, code: err.code, message: err.message });
      }
      if (err.validation) {
        return reply.status(400).send({ statusCode: 400, code: 'VALIDATION_ERROR', message: err.message });
      }
      const status = err.statusCode && err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 500;
      if (status === 500) request.log.error({ err }, 'unhandled error');
      return reply.status(status).send({
        statusCode: status,
        code: status === 500 ? 'INTERNAL_ERROR' : (err.code ?? 'REQUEST_ERROR'),
        message: status === 500 ? 'Lỗi hệ thống, vui lòng thử lại sau' : err.message,
      });
    });

    app.setNotFoundHandler((request, reply) => {
      reply.status(404).send({ statusCode: 404, code: 'ROUTE_NOT_FOUND', message: `Không có route ${request.method} ${request.url}` });
    });
  },
  { name: 'errors' },
);
