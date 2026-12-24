// Talks to the C++ server. /auth/* and /users/me use the bank-style envelope
// { ok, message?, data? } / { ok:false, error }; /api/* returns plain JSON (errors are still { error }).

export type Role = 'supervisor' | 'approver' | 'host'
export type SessionUser = { username: string; full_name: string; role: Role }
export type ManagedUser = {
  username: string
  name: string
  role: Role
  contracts: string[]
  me: boolean
  can_edit: boolean
  can_set_role: boolean
}

const TOKEN_KEY = 'roaddep.token'
const EXPIRES_KEY = 'roaddep.expires_in'

export const tokenStore = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY) } catch { return null } },
  set: (token: string, expiresIn: number) => { try { localStorage.setItem(TOKEN_KEY, token); localStorage.setItem(EXPIRES_KEY, String(expiresIn)) } catch { /* private mode */ } },
  clear: () => { try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(EXPIRES_KEY) } catch { /* private mode */ } },
  expiresIn: () => { try { return Number(localStorage.getItem(EXPIRES_KEY)) || 900 } catch { return 900 } },
}

export class ApiError extends Error {
  status: number
  body: any   // the JSON the server answered with (reports send { errors, warnings } here)
  constructor(status: number, message: string, body: any = null) { super(message); this.status = status; this.body = body }
}

// the server answers in short English messages (like the bank server); the site shows them in Persian
const messages: Record<string, string> = {
  'national_code, phone, password and full_name are required': 'نام، کد ملی، شماره موبایل و رمز عبور را وارد کنید.',
  'username and password are required': 'نام کاربری و رمز عبور را وارد کنید.',
  'Invalid username': 'نام کاربری نامعتبر است (۳ تا ۳۲ نویسه: حروف انگلیسی، عدد، _ یا .).',
  'Password must be at least 4 characters': 'رمز عبور باید حداقل ۴ نویسه باشد.',
  'Full name is required': 'نام و نام خانوادگی را وارد کنید.',
  'User already exists': 'با این کد ملی قبلاً ثبت‌نام شده است.',
  'Invalid mobile number': 'شماره موبایل نامعتبر است (۱۱ رقم و شروع با ۰۹، مثل ۰۹۱۲۳۴۵۶۷۸۹).',
  'Phone number already registered': 'این شماره تلفن قبلاً برای کاربر دیگری ثبت شده است.',
  'User not found': 'کاربری با این کد ملی پیدا نشد.',
  'Wrong password': 'رمز عبور اشتباه است.',
  'Too many failed attempts; try again later': 'تلاش ناموفق زیاد بود؛ چند دقیقه بعد دوباره امتحان کنید.',
  'Too many sign-ups from this device': 'تعداد ثبت‌نام از این دستگاه زیاد است؛ بعداً امتحان کنید.',
  'Unauthorized': 'ابتدا وارد حساب خود شوید.',
  'Invalid token': 'نشست شما معتبر نیست؛ دوباره وارد شوید.',
  'Session expired': 'نشست شما به‌دلیل بی‌فعالیتی تمام شد؛ دوباره وارد شوید.',
  'Access denied': 'شما به این بخش دسترسی ندارید.',
  'Only the host can change roles': 'فقط ادمین اصلی می‌تواند نقش‌ها را تغییر دهد.',
  'You cannot edit your own account here': 'حساب خودتان را از اینجا نمی‌توانید ویرایش کنید.',
  'Role must be supervisor or approver': 'نقش نامعتبر است.',
  'Bad request': 'درخواست نامعتبر است.',
  'Invalid username (3-32 characters: letters, digits, _ or .)': 'نام کاربری نامعتبر است (۳ تا ۳۲ نویسه: حروف انگلیسی، عدد، _ یا .).',
  'Full name is required (up to 80 characters)': 'نام و نام خانوادگی را وارد کنید (حداکثر ۸۰ نویسه).',
  'Invalid role': 'نقش نامعتبر است.',
  'Invalid phone number': 'شماره تلفن نامعتبر است (۱۱ رقم، مثل ۰۹۱۲۳۴۵۶۷۸۹).',
  'Invalid national code': 'کد ملی نامعتبر است.',
  'National code already registered': 'این کد ملی قبلاً برای کاربر دیگری ثبت شده است.',
  'Admin not found': 'ناظر عالی انتخاب‌شده پیدا نشد.',
  'Only a resident supervisor can have an admin': 'فقط ناظر مقیم می‌تواند ناظر عالی داشته باشد.',
  'Unassign his contracts first': 'ابتدا قراردادهای این ناظر مقیم را به شخص دیگری بسپارید.',
  'Note is too long': 'توضیحات بیش از حد طولانی است.',
  'Invalid contract number': 'شماره قرارداد نامعتبر است.',
  'Contract title is required (up to 200 characters)': 'نوع یا عنوان قرارداد را وارد کنید.',
  'Too many or too long axes': 'محورها زیاد یا بیش از حد طولانی‌اند.',
  'At least one axis is required': 'حداقل یک محور لازم است.',
  'Text is too long': 'یکی از متن‌ها بیش از حد طولانی است.',
  'Resident supervisor not found': 'ناظر مقیم انتخاب‌شده پیدا نشد.',
  'Contract already exists': 'قراردادی با این شماره قبلاً ثبت شده است.',
  'Contract not found': 'قرارداد پیدا نشد.',
  'Contract has reports': 'برای این قرارداد گزارش ثبت شده است؛ حذف نمی‌شود.',
}
export const errorText = (message: string) => messages[message] ?? message

let onUnauthorized: (message: string) => void = () => {}
export const setUnauthorizedHandler = (handler: (message: string) => void) => { onUnauthorized = handler }

export async function request<T>(method: string, path: string, body?: unknown, auth = true): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const token = tokenStore.get()
  if (auth && token) headers.Authorization = `Bearer ${token}`
  let response: Response
  try {
    response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    throw new ApiError(0, 'اتصال به سرور برقرار نشد.')
  }
  let json: any = null
  try { json = await response.json() } catch { /* empty body */ }
  if (!response.ok) {
    const message = errorText(json?.error ?? 'خطای نامشخص')
    // a 401 on an authenticated call means the session is gone (expired, logged out elsewhere, user deleted)
    if (response.status === 401 && auth) onUnauthorized(message)
    throw new ApiError(response.status, message, json)
  }
  return json as T
}

// a file the server sends (Excel): the answer is kept as a Blob
export async function download(path: string): Promise<{ blob: Blob; filename: string }> {
  const token = tokenStore.get()
  let response: Response
  try { response = await fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} }) }
  catch { throw new ApiError(0, 'اتصال به سرور برقرار نشد.') }
  if (!response.ok) {
    let json: any = null
    try { json = await response.json() } catch { /* empty body */ }
    const message = errorText(json?.error ?? 'خطای نامشخص')
    if (response.status === 401) onUnauthorized(message)
    throw new ApiError(response.status, message, json)
  }
  const match = (response.headers.get('X-File-Name') ?? '').trim() || (response.headers.get('Content-Disposition') ?? '').match(/filename="?([^";]+)"?/)?.[1]
  return { blob: await response.blob(), filename: match || 'download' }
}

export const authApi = {
  // the national code is the username; the mobile number is kept for a forgot-password code later
  signup: (nationalCode: string, phone: string, password: string, fullName: string) =>
    request<{ ok: true; message: string }>('POST', '/auth/signup', { national_code: nationalCode, phone, password, full_name: fullName }, false),
  login: (username: string, password: string) =>
    request<{ ok: true; data: { token: string; expires_in: number; user: SessionUser } }>('POST', '/auth/login', { username, password }, false),
  logout: () => request<{ ok: true }>('POST', '/auth/logout', {}),
  me: () => request<{ ok: true; data: SessionUser }>('GET', '/users/me'),
}

export const userAdminApi = {
  list: () => request<ManagedUser[]>('GET', '/api/users'),
  setRole: (username: string, role: 'supervisor' | 'approver') =>
    request<{ ok: true }>('POST', '/api/users/update', { username, role }),
}
