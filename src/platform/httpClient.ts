import { CapacitorHttp } from '@capacitor/core'
import { isNativeApp } from './runtime'
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public current?: unknown,
  ) {
    super(message)
  }
}
export async function request<T>(
  server: string,
  path: string,
  method: 'GET' | 'POST' | 'PUT' = 'GET',
  token = '',
  body?: object,
): Promise<T> {
  const url = server + '/api/' + path
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  if (body) headers['Content-Type'] = 'application/json'
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    let status: number, data
    if (isNativeApp()) {
      const response = await CapacitorHttp.request({
        url,
        method,
        headers,
        ...(body ? { data: body } : {}),
        connectTimeout: 10000,
        readTimeout: 15000,
        disableRedirects: true,
      })
      status = response.status
      data = response.data
    } else {
      const response = await fetch(url, {
        method,
        headers,
        body: JSON.stringify(body),
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: controller.signal,
      })
      status = response.status
      data = await response.json().catch(() => null)
    }
    if (status < 200 || status >= 300) {
      const message: Record<number, string> = {
        400: '课表数据校验失败，最多 50 套课表，每套最多 500 门课',
        401: token ? '登录已过期，请重新登录' : '用户名或密码错误',
        403:
          data?.error === '当前服务器已关闭新用户注册'
            ? '当前服务器已关闭新用户注册，请直接登录已有账号'
            : data?.error === '注册邀请码缺失或不正确'
              ? '注册邀请码缺失或不正确'
              : '当前服务器不允许此操作',
        409: token ? '云端版本已更新' : '用户名已被注册',
        413: '同步数据超过 2 MB 上限',
        429: '尝试次数过多，请 5 分钟后重试',
      }
      throw new HttpError(status, message[status] || '同步服务器响应异常，请稍后重试', data?.current)
    }
    if (!data || typeof data !== 'object') throw new Error()
    return data
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw new HttpError(0, '无法连接同步服务器，请检查网络或稍后重试')
  } finally {
    clearTimeout(timer)
  }
}
