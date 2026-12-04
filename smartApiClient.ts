import type { CandlePoint } from '../types/market.ts';
import { normalizeAndValidateCandles } from './candleStore.ts';
import { logServerEvent } from './errorLogger.ts';

export type SmartApiInterval = 'ONE_DAY' | 'ONE_HOUR' | 'FIFTEEN_MINUTE';

export interface SmartApiEnvConfig {
  apiKey: string;
  clientCode: string;
  pin: string;
  totpSecret: string;
  accessToken: string;
  refreshToken: string;
  feedToken: string;
  redirectUrl: string;
  localIp: string;
  publicIp: string;
  macAddress: string;
}

export interface SmartApiSessionState {
  configured: boolean;
  authenticated: boolean;
  hasFeedToken: boolean;
  websocketState: 'IDLE' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING' | 'DISCONNECTED';
  reconnectAttempts: number;
  lastError: string | null;
  lastConnectedAt: string | null;
}

export function getSmartApiEnvConfig(): SmartApiEnvConfig {
  return {
    apiKey: process.env.SMARTAPI_API_KEY?.trim() || '',
    clientCode: process.env.SMARTAPI_CLIENT_CODE?.trim() || '',
    pin: process.env.SMARTAPI_PIN?.trim() || '',
    totpSecret: process.env.SMARTAPI_TOTP_SECRET?.trim() || '',
    accessToken: process.env.SMARTAPI_ACCESS_TOKEN?.trim() || '',
    refreshToken: process.env.SMARTAPI_REFRESH_TOKEN?.trim() || '',
    feedToken: process.env.SMARTAPI_FEED_TOKEN?.trim() || '',
    redirectUrl: process.env.SMARTAPI_REDIRECT_URL?.trim() || '',
    localIp: process.env.SMARTAPI_LOCAL_IP?.trim() || '127.0.0.1',
    publicIp: process.env.SMARTAPI_PUBLIC_IP?.trim() || '127.0.0.1',
    macAddress: process.env.SMARTAPI_MAC_ADDRESS?.trim() || '00:00:00:00:00:00',
  };
}

export function isSmartApiConfigured(): boolean {
  const cfg = getSmartApiEnvConfig();
  return Boolean(
    cfg.apiKey &&
      ((cfg.clientCode && (cfg.pin || cfg.totpSecret)) || cfg.accessToken)
  );
}

/**
 * Server-side Angel One SmartAPI Client & WebSocket Manager.
 * Never fabricates responses or exposes secrets to the browser.
 * Live calls execute ONLY when valid Angel One SmartAPI credentials are supplied via process.env.
 */
export class SmartApiClient {
  private static readonly BASE_URL = 'https://apiconnect.angelone.in';
  private static readonly WS_URL = 'wss://smartapisocket.angelone.in/smart-stream';

  private jwtToken: string | null = null;
  private refreshToken: string | null = null;
  private feedToken: string | null = null;
  private websocketState: SmartApiSessionState['websocketState'] = 'DISCONNECTED';
  private reconnectAttempts = 0;
  private lastError: string | null = null;
  private lastConnectedAt: string | null = null;
  private subscribedTokens = new Set<string>();
  private wsInstance: WebSocket | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    const cfg = getSmartApiEnvConfig();
    if (cfg.accessToken) this.jwtToken = cfg.accessToken;
    if (cfg.refreshToken) this.refreshToken = cfg.refreshToken;
    if (cfg.feedToken) this.feedToken = cfg.feedToken;
  }

  getState(): SmartApiSessionState {
    const configured = isSmartApiConfigured();
    const authenticated = Boolean(this.jwtToken);
    return {
      configured,
      authenticated,
      hasFeedToken: Boolean(this.feedToken),
      websocketState: this.websocketState,
      reconnectAttempts: this.reconnectAttempts,
      lastError: this.lastError,
      lastConnectedAt: this.lastConnectedAt,
    };
  }

  private buildHeaders(apiKey: string, includeAuth = false): Record<string, string> {
    const cfg = getSmartApiEnvConfig();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-UserType': 'USER',
      'X-SourceID': 'WEB',
      'X-ClientLocalIP': cfg.localIp,
      'X-ClientPublicIP': cfg.publicIp,
      'X-MACAddress': cfg.macAddress,
      'X-PrivateKey': apiKey,
    };
    if (includeAuth && this.jwtToken) {
      headers.Authorization = `Bearer ${this.jwtToken}`;
    }
    return headers;
  }

  /**
   * Authenticates with Angel One SmartAPI using server-side credentials + current 6-digit TOTP.
   * Note: TOTP generation requires passing the 6-digit TOTP code derived from SMARTAPI_TOTP_SECRET.
   */
  async authenticateSession(totpCode: string): Promise<{
    ok: boolean;
    error?: string;
  }> {
    const cfg = getSmartApiEnvConfig();
    if (!cfg.apiKey || !cfg.clientCode || !cfg.pin) {
      const msg =
        'Angel One SmartAPI credentials are not configured in server environment variables.';
      this.lastError = msg;
      return { ok: false, error: msg };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const resp = await fetch(
        `${SmartApiClient.BASE_URL}/rest/auth/angelbroking/user/v1/loginByPassword`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: this.buildHeaders(cfg.apiKey, false),
          body: JSON.stringify({
            clientcode: cfg.clientCode,
            password: cfg.pin,
            totp: totpCode.trim(),
          }),
        }
      );
      clearTimeout(timer);

      const json = (await resp.json()) as {
        status?: boolean;
        message?: string;
        data?: {
          jwtToken?: string;
          refreshToken?: string;
          feedToken?: string;
        };
      };

      if (!resp.ok || !json.status || !json.data?.jwtToken) {
        const errMsg = json.message || `SmartAPI login failed (HTTP ${resp.status})`;
        this.lastError = errMsg;
        logServerEvent('ERROR', 'smartApiAuth', errMsg);
        return { ok: false, error: errMsg };
      }

      this.jwtToken = json.data.jwtToken;
      this.refreshToken = json.data.refreshToken ?? null;
      this.feedToken = json.data.feedToken ?? null;
      this.lastError = null;
      logServerEvent('INFO', 'smartApiAuth', 'Angel One SmartAPI session authenticated.');
      return { ok: true };
    } catch (err) {
      clearTimeout(timer);
      const errMsg = err instanceof Error ? err.message : String(err);
      this.lastError = errMsg;
      logServerEvent('ERROR', 'smartApiAuth', `Auth request failed: ${errMsg}`);
      return { ok: false, error: errMsg };
    }
  }

  /**
   * Refreshes an existing SmartAPI JWT session using the stored refreshToken.
   */
  async renewSessionToken(): Promise<boolean> {
    const cfg = getSmartApiEnvConfig();
    if (!cfg.apiKey || !this.refreshToken) return false;

    try {
      const resp = await fetch(
        `${SmartApiClient.BASE_URL}/rest/auth/angelbroking/jwt/v1/generateTokens`,
        {
          method: 'POST',
          headers: this.buildHeaders(cfg.apiKey, true),
          body: JSON.stringify({ refreshToken: this.refreshToken }),
        }
      );
      const json = (await resp.json()) as {
        status?: boolean;
        data?: { jwtToken?: string; refreshToken?: string; feedToken?: string };
      };
      if (!resp.ok || !json.status || !json.data?.jwtToken) return false;
      this.jwtToken = json.data.jwtToken;
      this.refreshToken = json.data.refreshToken ?? this.refreshToken;
      this.feedToken = json.data.feedToken ?? this.feedToken;
      return true;
    } catch (err) {
      logServerEvent(
        'WARN',
        'smartApiAuth',
        `Token refresh failed: ${err instanceof Error ? err.message : String(err)}`
      );
      return false;
    }
  }

  /**
   * Fetches historical OHLCV candles from SmartAPI for ONE_DAY, ONE_HOUR, or FIFTEEN_MINUTE.
   * Date format expected by Angel One: "YYYY-MM-DD HH:MM"
   */
  async getHistoricalCandles(params: {
    exchange: 'NSE' | 'BSE';
    symbolToken: string;
    interval: SmartApiInterval;
    fromDate: string;
    toDate: string;
  }): Promise<CandlePoint[]> {
    const cfg = getSmartApiEnvConfig();
    if (!cfg.apiKey || !this.jwtToken) {
      throw new Error('SmartAPI session is not authenticated.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const resp = await fetch(
        `${SmartApiClient.BASE_URL}/rest/secure/angelbroking/historical/v1/getCandleData`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: this.buildHeaders(cfg.apiKey, true),
          body: JSON.stringify({
            exchange: params.exchange,
            symboltoken: params.symbolToken,
            interval: params.interval,
            fromdate: params.fromDate,
            todate: params.toDate,
          }),
        }
      );
      clearTimeout(timer);

      const json = (await resp.json()) as {
        status?: boolean;
        message?: string;
        data?: Array<[string, number, number, number, number, number]>;
      };

      if (!resp.ok || !json.status || !Array.isArray(json.data)) {
        throw new Error(json.message || `SmartAPI historical error (HTTP ${resp.status})`);
      }

      const mapped: CandlePoint[] = json.data.map(([ts, o, h, l, c, v]) => ({
        date:
          params.interval === 'ONE_DAY'
            ? String(ts).slice(0, 10)
            : `${String(ts).slice(5, 10)} ${String(ts).slice(11, 16)}`,
        open: Number(o),
        high: Number(h),
        low: Number(l),
        close: Number(c),
        volume: Number(v),
      }));

      return normalizeAndValidateCandles(mapped);
    } catch (err) {
      clearTimeout(timer);
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      logServerEvent('ERROR', 'smartApiCandles', msg);
      throw err;
    }
  }

  /**
   * Fetches live LTP / Full market quote batch from Angel One SmartAPI Market Data API.
   */
  async getLiveQuotes(exchangeTokens: { NSE?: string[]; BSE?: string[] }): Promise<{
    fetched: Array<{
      exchange: string;
      tradingSymbol: string;
      symbolToken: string;
      ltp: number;
      open: number;
      high: number;
      low: number;
      close: number;
      tradeVolume: number;
      percentChange: number;
    }>;
  }> {
    const cfg = getSmartApiEnvConfig();
    if (!cfg.apiKey || !this.jwtToken) {
      throw new Error('SmartAPI session is not authenticated.');
    }

    const resp = await fetch(
      `${SmartApiClient.BASE_URL}/rest/secure/angelbroking/market/v1/quote/`,
      {
        method: 'POST',
        headers: this.buildHeaders(cfg.apiKey, true),
        body: JSON.stringify({
          mode: 'FULL',
          exchangeTokens,
        }),
      }
    );

    const json = (await resp.json()) as {
      status?: boolean;
      message?: string;
      data?: { fetched?: Array<Record<string, unknown>> };
    };

    if (!resp.ok || !json.status) {
      throw new Error(json.message || `SmartAPI quote failed (HTTP ${resp.status})`);
    }

    const rows = json.data?.fetched ?? [];
    return {
      fetched: rows.map((r) => ({
        exchange: String(r.exchange ?? 'NSE'),
        tradingSymbol: String(r.tradingSymbol ?? ''),
        symbolToken: String(r.symbolToken ?? ''),
        ltp: Number(r.ltp ?? 0),
        open: Number(r.open ?? 0),
        high: Number(r.high ?? 0),
        low: Number(r.low ?? 0),
        close: Number(r.close ?? 0),
        tradeVolume: Number(r.tradeVolume ?? 0),
        percentChange: Number(r.percentChange ?? 0),
      })),
    };
  }

  /**
   * Initiates Angel One SmartStream WebSocket connection when valid feedToken + jwtToken exist.
   * Uses exponential backoff reconnect and 30s heartbeat ping per Angel One SmartStream v2 spec.
   */
  connectWebSocket(tokens: string[], onTick?: (rawPayload: unknown) => void): {
    started: boolean;
    reason?: string;
  } {
    const cfg = getSmartApiEnvConfig();
    if (!cfg.apiKey || !cfg.clientCode || !this.jwtToken || !this.feedToken) {
      this.websocketState = 'DISCONNECTED';
      return {
        started: false,
        reason: 'Missing SmartAPI apiKey, clientCode, jwtToken, or feedToken.',
      };
    }

    for (const t of tokens) {
      this.subscribedTokens.add(t);
    }

    if (this.wsInstance && this.websocketState === 'CONNECTED') {
      return { started: true };
    }

    this.websocketState = 'CONNECTING';
    try {
      const wsUrl = `${SmartApiClient.WS_URL}?clientCode=${encodeURIComponent(
        cfg.clientCode
      )}&feedToken=${encodeURIComponent(this.feedToken)}&apiKey=${encodeURIComponent(cfg.apiKey)}`;

      const ws = new WebSocket(wsUrl);
      this.wsInstance = ws;

      ws.onopen = () => {
        this.websocketState = 'CONNECTED';
        this.reconnectAttempts = 0;
        this.lastConnectedAt = new Date().toISOString();
        this.lastError = null;
        logServerEvent('INFO', 'smartApiWS', 'Connected to Angel One SmartStream WebSocket.');

        if (this.subscribedTokens.size > 0) {
          ws.send(
            JSON.stringify({
              correlationID: 'nexora_sub_1',
              action: 1,
              params: {
                mode: 1, // LTP mode
                tokenList: [
                  {
                    exchangeType: 1, // NSE_CM
                    tokens: Array.from(this.subscribedTokens),
                  },
                ],
              },
            })
          );
        }

        if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send('ping');
          }
        }, 30000);
      };

      ws.onmessage = (event) => {
        if (onTick) onTick(event.data);
      };

      ws.onerror = () => {
        this.lastError = 'SmartStream WebSocket encountered a transport error.';
        logServerEvent('ERROR', 'smartApiWS', this.lastError);
      };

      ws.onclose = () => {
        if (this.heartbeatTimer) {
          clearInterval(this.heartbeatTimer);
          this.heartbeatTimer = null;
        }
        this.wsInstance = null;
        if (this.reconnectAttempts < 5 && this.jwtToken && this.feedToken) {
          this.websocketState = 'RECONNECTING';
          this.reconnectAttempts++;
          const delayMs = Math.min(30000, 1500 * 2 ** (this.reconnectAttempts - 1));
          this.reconnectTimer = setTimeout(() => {
            this.connectWebSocket([], onTick);
          }, delayMs);
        } else {
          this.websocketState = 'DISCONNECTED';
        }
      };

      return { started: true };
    } catch (err) {
      this.websocketState = 'DISCONNECTED';
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      logServerEvent('ERROR', 'smartApiWS', msg);
      return { started: false, reason: msg };
    }
  }

  disconnectWebSocket(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.wsInstance) {
      this.wsInstance.close();
      this.wsInstance = null;
    }
    this.websocketState = 'DISCONNECTED';
  }
}

export const smartApiClient = new SmartApiClient();
