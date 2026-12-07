import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { diffRoles, needsConfirm } from '../lib/format'
import { useAuth } from '../context/AuthContext'
import { usePermission } from '../context/usePermission'
import { Modal } from '../components/Modal'
import { Avatar, Button, Chip, DataTable, Field, PageHeader, Select, useToast, type Column } from '../components/ui'
import type { AdminUser, ListResp, RoleRow } from '../types'
import { makeMatcher } from '../lib/search'

const LOGIN_ROLES = ['super_admin', 'owner', 'receptionist']
const ROLE_NAME: Record<string, string> = { super_admin: 'Chủ phòng gym', owner: 'Chủ phòng gym', receptionist: 'Lễ tân' }

export default function Users() {
  const { can } = usePermission()
  const [rows, setRows] = useState<AdminUser[]>([])
  const [roles, setRoles] = useState<RoleRow[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<AdminUser | null>(null)
  const [q, setQ] = useState('')
  const [passcodeFor, setPasscodeFor] = useState<AdminUser | null>(null)

  const load = useCallback(async () => {
    try {
      const [u, r] = await Promise.all([api.get<ListResp<AdminUser>>('/users', { params: { limit: 100, scope: 'login' } }), api.get('/roles')])
      setRows(u.data.data)
      setRoles((r.data.data as RoleRow[]).filter((x) => LOGIN_ROLES.includes(x.key ?? x.name)))
      setError('')
    } catch (e) {
      setError(apiError(e).message)
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const filtered = useMemo(() => {
    const k = q.trim()
    const match = makeMatcher(k)
    return k ? rows.filter((u) => match([u.name, u.email])) : rows
  }, [rows, q])

  const columns: Column<AdminUser>[] = [
    { key: 'name', header: 'Họ tên', sortValue: (u) => u.name, render: (u) => <div className="cell-person"><Avatar name={u.name} /><div><div className="cell-main">{u.name}</div><div className="cell-sub">{u.email}</div></div></div> },
    { key: 'roles', header: 'Vai trò', render: (u) => <span className="chips">{u.roles.filter((r) => LOGIN_ROLES.includes(r.role)).map((r) => <Chip key={r.id}>{ROLE_NAME[r.role]}{r.branch_code ? ` - ${r.branch_code.toUpperCase()}` : ''}</Chip>)}</span> },
    { key: 'act', header: '', className: 'actions', render: (u) => can('roles.assign') && (
      <span className="chips">
        {u.roles.some((r) => r.role === 'receptionist') && <Button small onClick={() => setPasscodeFor(u)}>{u.has_stats_passcode ? 'Đổi passcode' : 'Đặt passcode'}</Button>}
        <Button small onClick={() => setEditing(u)}>Sửa vai trò</Button>
      </span>
    ) },
  ]

  return (
    <>
      <PageHeader title="Tài khoản đăng nhập" sub="Chủ phòng gym và lễ tân các chi nhánh" />
      <div className="toolbar">
        <input className="input" type="search" placeholder="Tìm tên hoặc tên đăng nhập" aria-label="Tìm tài khoản" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="grow"><span className="hint-muted">{filtered.length} tài khoản</span></div>
      </div>
      <div className="card">
        <DataTable columns={columns} rows={filtered} rowKey={(u) => u.id} loading={loading} error={error} emptyText="Không có tài khoản" itemLabel="tài khoản" />
      </div>
      {editing && <RoleEditor user={editing} roles={roles} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
      {passcodeFor && <PasscodeEditor user={passcodeFor} onClose={() => setPasscodeFor(null)} onSaved={() => { setPasscodeFor(null); load() }} />}
    </>
  )
}

function PasscodeEditor({ user, onClose, onSaved }: { user: AdminUser; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const save = async (passcode: string | null) => {
    setBusy(true)
    setErr('')
    try {
      await api.put(`/users/${user.id}/stats-passcode`, { passcode })
      toast(passcode ? 'Đã lưu passcode thống kê' : 'Đã xóa passcode thống kê')
      onSaved()
    } catch (e) {
      setErr(apiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={`Passcode thống kê của ${user.name}`}
      onClose={onClose}
      footer={
        <>
          {user.has_stats_passcode && <Button variant="danger" disabled={busy} onClick={() => save(null)}>Xóa passcode</Button>}
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" disabled={code.length !== 6 || busy} onClick={() => save(code)}>{busy ? 'Đang lưu...' : 'Lưu'}</Button>
        </>
      }
    >
      <div className="stack">
        {err && <div className="form-error" role="alert">{err}</div>}
        <Field label="Passcode mới (6 số)" htmlFor="sp-code" hint="Lễ tân phải nhập passcode này mới vào được mục Thống kê.">
          <input id="sp-code" className="input" inputMode="numeric" autoComplete="off" maxLength={6} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
        </Field>
      </div>
    </Modal>
  )
}

function RoleEditor({ user, roles, onClose, onSaved }: { user: AdminUser; roles: RoleRow[]; onClose: () => void; onSaved: () => void }) {
  const { user: me } = useAuth()
  const toast = useToast()
  const before = user.roles.map((r) => r.role)
  const [after, setAfter] = useState<string[]>(before)
  const [branch, setBranch] = useState(me?.branches[0]?.id ?? '')
  const [confirming, setConfirming] = useState(false)
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const diff = diffRoles(before, after)
  const changed = diff.add.length + diff.remove.length > 0
  const risky = needsConfirm(diff)

  const toggle = (r: string) => setAfter((x) => (x.includes(r) ? x.filter((y) => y !== r) : [...x, r]))

  const apply = async () => {
    setBusy(true)
    setErr('')
    try {
      for (const r of diff.add) await api.post(`/users/${user.id}/roles`, { role: r, branch_id: branch || null })
      for (const r of diff.remove) {
        const ref = user.roles.find((x) => x.role === r)
        if (ref) await api.delete(`/users/${user.id}/roles/${ref.id}`)
      }
      toast('Đã cập nhật vai trò')
      onSaved()
    } catch (e) {
      setErr(apiError(e).message)
    } finally {
      setBusy(false)
    }
  }

  const next = () => (risky ? setConfirming(true) : apply())

  return (
    <Modal
      title={`Vai trò của ${user.name}`}
      onClose={onClose}
      footer={
        confirming ? (
          <>
            <Button onClick={() => setConfirming(false)}>Quay lại</Button>
            <Button variant="danger" disabled={!sure || busy} onClick={apply}>{busy ? 'Đang lưu...' : 'Xác nhận thay đổi'}</Button>
          </>
        ) : (
          <>
            <Button onClick={onClose}>Hủy</Button>
            <Button variant="primary" disabled={!changed || busy} onClick={next}>Lưu</Button>
          </>
        )
      }
    >
      <div className="stack">
        {err && <div className="form-error" role="alert">{err}</div>}
        {!confirming && (
          <>
            {roles.map((r) => (
              <label key={r.id} className="check role-opt">
                <input type="checkbox" checked={after.includes(r.key ?? r.name)} onChange={() => toggle(r.key ?? r.name)} />
                {ROLE_NAME[r.key ?? r.name] ?? r.name}
              </label>
            ))}
            {diff.add.length > 0 && (
              <Field label="Chi nhánh áp dụng cho vai trò thêm" htmlFor="ru-branch">
                <Select id="ru-branch" value={branch} onChange={(e) => setBranch(e.target.value)}>
                  {me?.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </Select>
              </Field>
            )}
          </>
        )}
        {changed && (
          <div className="diff" aria-label="Thay đổi">
            {diff.add.map((r) => <div key={`+${r}`} className="diff-add">+{r}</div>)}
            {diff.remove.map((r) => <div key={`-${r}`} className="diff-del">-{r}</div>)}
          </div>
        )}
        {confirming && (
          <>
            <div className="form-error">Thay đổi liên quan đến vai trò quản trị. Hãy kiểm tra kỹ.</div>
            <label className="check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />Tôi hiểu và xác nhận thay đổi này</label>
          </>
        )}
      </div>
    </Modal>
  )
}
