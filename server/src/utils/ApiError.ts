export class ApiError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public code: string = 'ERROR',
    public details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
  static badRequest(msg: string, details?: unknown) { return new ApiError(400, msg, 'BAD_REQUEST', details); }
  static unauthorized(msg = 'Authentication required') { return new ApiError(401, msg, 'UNAUTHORIZED'); }
  static forbidden(msg = 'You do not have permission to perform this action') { return new ApiError(403, msg, 'FORBIDDEN'); }
  static notFound(msg = 'Resource not found') { return new ApiError(404, msg, 'NOT_FOUND'); }
  static conflict(msg: string, details?: unknown) { return new ApiError(409, msg, 'CONFLICT', details); }
  static unprocessable(msg: string, details?: unknown) { return new ApiError(422, msg, 'UNPROCESSABLE', details); }
}
