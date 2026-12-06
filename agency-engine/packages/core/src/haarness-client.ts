export interface HaarnessConfig {
  baseUrl: string;
  apiKey?: string;
}

export class HaarnessClient {
  private readonly baseUrl: string;
  private readonly headers: Record<string, string>;

  constructor(config: HaarnessConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, '');
    this.headers = {
      'Content-Type': 'application/json',
      ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
    };
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: this.headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Haarness ${method} ${path} failed (${res.status}): ${text}`);
    }
    return (await res.json()) as T;
  }

  async health(): Promise<unknown> {
    return this.request('GET', '/v1/info');
  }

  async createThread(input: { title?: string; agent?: string; workspace?: string }): Promise<{ id: string }> {
    return this.request('POST', '/v1/threads', input);
  }

  async startTurn(threadId: string, input: { prompt: string; requestId?: string }): Promise<unknown> {
    return this.request('POST', `/v1/threads/${encodeURIComponent(threadId)}/turns`, input);
  }

  async getThreadActivity(threadId: string): Promise<unknown> {
    return this.request('GET', `/v1/threads/${encodeURIComponent(threadId)}/activity`);
  }

  async createWorkspace(input: { name?: string; path?: string }): Promise<{ reference: string }> {
    return this.request('POST', '/v1/workspaces', input);
  }

  async listAgents(): Promise<unknown> {
    return this.request('GET', '/v1/agents');
  }
}
