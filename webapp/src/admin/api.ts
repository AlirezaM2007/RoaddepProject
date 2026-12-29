import { request } from '../auth/api'
import type { Role } from '../auth/api'

// One person as the host (or an admin, with fewer fields) sees them
export type Person = {
  username: string; name: string; role: Role; phone: string; me: boolean; can_edit: boolean; contracts: string[]
  national_code?: string; note?: string; admin?: string; admin_name?: string; consultant_id?: string; consultant_name?: string
}
export type PersonInput = {
  password?: string; full_name: string; role: 'supervisor' | 'approver'
  phone: string; national_code: string; note: string; admin: string
}
export type Consultant = { id: string; name: string; national_id: string; manager: string; phone: string; field: string; supervisor_username?: string }
export type ContractRow = {
  number: string; date?: string; title: string; axes: string[]; contractor: string; consultant: string; consultant_id?: string; hoza: string
  supervisor: string; supervisor_name: string; admin: string; admin_name: string
  total_asphalt_tons: number; consumed_asphalt_tons: number; consumption_percent: number; over_limit: boolean
}
export type ContractInput = {
  number: string; date: string; title: string; axes: string; contractor: string; consultant: string; consultant_id?: string; hoza: string; supervisor: string; total_asphalt_tons: string
}

export const adminApi = {
  people: () => request<Person[]>('GET', '/api/users'),
  createPerson: (p: PersonInput) => request<{ ok: boolean }>('POST', '/api/users/create', p),
  updatePerson: (username: string, p: Partial<PersonInput>) => request<{ ok: boolean; data?: { unassigned: number } }>('POST', '/api/users/update', { username, ...p }),
  contracts: () => request<ContractRow[]>('GET', '/api/contracts'),
  consultants: () => request<Consultant[]>('GET', '/api/consultants'),
  createConsultant: (c: Omit<Consultant, 'id' | 'supervisor_username'> & { supervisor_username?: string }) => request<Consultant>('POST', '/api/consultants', c),
  assignConsultant: (supervisor_username: string, consultant_id: string) => request<{ ok: boolean }>('POST', '/api/consultants/assign', { supervisor_username, consultant_id }),
  createContract: (c: ContractInput) => request<{ ok: boolean }>('POST', '/api/contracts/create', c),
  updateContract: (c: ContractInput) => request<{ ok: boolean }>('POST', '/api/contracts/update', c),
  deleteContract: (number: string) => request<{ ok: boolean }>('POST', '/api/contracts/delete', { number }),
}
