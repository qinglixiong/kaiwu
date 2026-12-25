/** 契约声明（只声明，无运行时逻辑）。 */

export interface HealthData {
  status: 'ok';
  service: string;
}

export interface ApiOk<T> {
  ok: true;
  data: T;
}

export interface ApiErrorBody {
  ok: false;
  error: { code: 'NOT_FOUND'; message: string };
}

export interface ApiResponse {
  status: number;
  body: ApiOk<unknown> | ApiErrorBody;
}