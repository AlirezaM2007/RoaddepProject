// The same checks the server makes (so mistakes show up before anything is sent).
const faDigits = '۰۱۲۳۴۵۶۷۸۹'
const arDigits = '٠١٢٣٤٥٦٧٨٩'
export const toEn = (s: string) => s.replace(/[۰-۹]/g, c => String(faDigits.indexOf(c))).replace(/[٠-٩]/g, c => String(arDigits.indexOf(c))).trim()

// The 10-digit national code, or '' when it is not a valid one (8 or 9 digits are completed with zeros, like the bank system does)
export function normalizeNationalCode(input: string): string {
  let code = toEn(input)
  if (!/^\d{8,10}$/.test(code)) return ''
  code = code.padStart(10, '0')
  let sum = 0
  for (let i = 0; i < 9; i++) sum += Number(code[i]) * (10 - i)
  const remainder = sum % 11
  const check = Number(code[9])
  return (remainder < 2 ? check === remainder : check === 11 - remainder) ? code : ''
}
export const validMobile = (s: string) => /^09\d{9}$/.test(toEn(s))
export const validPhone = (s: string) => /^0\d{10}$/.test(toEn(s))
