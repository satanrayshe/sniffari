import type {
  ArchiveResponse,
  FinishResponse,
  FlairResponse,
  ResultsResponse,
  ShareResponse,
  SimpleResponse,
  StateResponse,
} from '../../shared/api.ts';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      typeof data === 'object' && data !== null && typeof Reflect.get(data, 'message') === 'string'
        ? String(Reflect.get(data, 'message'))
        : `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }
  return data as T;
}

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

export const api = {
  state: (): Promise<StateResponse> => call('/api/state'),
  start: (): Promise<SimpleResponse> => call('/api/start', post({})),
  finish: (path: number[]): Promise<FinishResponse> => call('/api/finish', post({ path })),
  results: (reveal: boolean): Promise<ResultsResponse> => call(`/api/results${reveal ? '?reveal=1' : ''}`),
  share: (): Promise<ShareResponse> => call('/api/share', post({})),
  subscribe: (): Promise<SimpleResponse> => call('/api/subscribe', post({})),
  flair: (on: boolean): Promise<FlairResponse> => call('/api/flair', post({ on })),
  archive: (): Promise<ArchiveResponse> => call('/api/archive'),
};
