import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios'
import { ptUsageDeadline } from '../lib/pt'
import { shiftMonth } from '../lib/staff'
import type { DayTicket, InbodyRecord, StaffPosition, StaffRow, Ticket, Lead, PtSession, AuditRow, BundledContract, CheckinItem, Contract, Me, Member, PayMethod, Payment, Pkg, PtContract, PtEligibility, RoleRow, SessionRow, Shift } from '../types'

const branches = [
  { id: 'b-q2', code: 'Q2', name: 'Chi nhánh Quận 2' },
  { id: 'b-nb', code: 'NB', name: 'Chi nhánh Nhà Bè' },
  { id: 'b-q7', code: 'Q7', name: 'Chi nhánh Quận 7' },
]

const P = {
  members: ['members.read', 'members.create', 'members.update'],
  packages: ['packages.read', 'packages.create', 'packages.update'],
  contracts: ['contracts.create', 'contracts.read', 'contracts.sign', 'contracts.activate', 'contracts.edit'],
  payments: ['payments.create', 'payments.read', 'payments.refund_request', 'payments.delete', 'payments.update'],
  shifts: ['shifts.open', 'shifts.close'],
  checkins: ['checkins.create', 'checkins.read'],
  pt: ['pt_sessions.read', 'pt_sessions.create', 'pt_sessions.complete', 'pt_sessions.cancel'],
  leads: ['leads.read', 'leads.create', 'leads.update'],
  day: ['day_tickets.read', 'day_tickets.create'],
  inbody: ['inbody.read', 'inbody.create'],
  meal: ['mealplan.read', 'mealplan.create', 'mealplan.update'],
}
const MANAGER_EXTRA = ['inbody.delete', 'contracts.approve', 'contracts.freeze', 'contracts.cancel', 'payments.confirm', 'payments.refund', 'checkins.override', 'reports.view', 'reports.view_revenue', 'reports.export']
const ALL = [...Object.values(P).flat(), ...MANAGER_EXTRA, 'roles.read', 'roles.assign', 'system.view_audit_log', 'system.manage_settings', 'attendance.read', 'attendance.manage', 'devices.manage', 'payroll.read', 'payroll.manage', 'staff.read', 'staff.manage']

const ptTrainers = [{ id: 'pt1', name: 'PT Đạt', branches: [{ id: 'b-nb', name: 'Chi nhánh Nhà Bè' }] }, { id: 'pt2', name: 'PT Tuấn', branches: [{ id: 'b-q7', name: 'Chi nhánh Quận 7' }] }, { id: 'pt3', name: 'PT Ánh', branches: [{ id: 'b-q7', name: 'Chi nhánh Quận 7' }] }]
const mockOffs: { trainer_id: string; date: string }[] = (() => { const d = new Date(); const p2 = (n: number) => String(n).padStart(2, '0'); return [{ trainer_id: 'pt2', date: `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}` }] })()
const ptDay = (h: number, m = 0) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.toISOString() }
const ptRow = (id: string, t: number, h: number, name: string | null, status: PtSession['status']): PtSession => ({ id, branch_id: 'b-nb', trainer: ptTrainers[t], member: name ? { id: 'm-' + id, code: 'M' + id, name, phone: '0900000000' } : null, contract_id: null, contract_code: null, sessions_left: null, start_at: ptDay(h), end_at: ptDay(h + 1), status, source: name ? 'manual' : 'zalo', note: null, completed_at: null })
const ptSessions: PtSession[] = [ptRow('a', 0, 9, 'Nguyễn Minh Khoa', 'completed'), ptRow('b', 1, 10, null, 'scheduled'), ptRow('c', 1, 17, 'Tô Ngọc Diệp', 'scheduled'), ptRow('d', 0, 18, 'Trần Thị Thu Hà', 'cancelled'), ptRow('e', 2, 19, 'Lê Văn An', 'no_show')]

const users: Record<string, { pw: string; me: Me }> = {
  'pt@gymhub.vn': { pw: 'pt123', me: { id: 'u-pt', email: 'pt@gymhub.vn', name: 'PT Thịnh', roles: ['trainer'], permissions: ['pt_sessions.read', 'pt_sessions.complete', 'me.read'], branches, can_checkin: false, checkin_branch: null } },
  'admin@gymhub.vn': { pw: 'admin123', me: { id: 'u1', email: 'admin@gymhub.vn', name: 'Chủ phòng', roles: ['super_admin'], permissions: ALL, branches, can_checkin: false, checkin_branch: null } },
  'quanly@gymhub.vn': {
    pw: 'quanly123',
    me: { id: 'u3', email: 'quanly@gymhub.vn', name: 'Phạm Minh Quân', roles: ['manager'], permissions: [...Object.values(P).flat(), ...MANAGER_EXTRA], branches: [branches[1]], can_checkin: true, checkin_branch: branches[1] },
  },
  'letan@gymhub.vn': {
    pw: 'letan123',
    me: { id: 'u2', email: 'letan@gymhub.vn', name: 'Lê Thu Hà', roles: ['receptionist'], permissions: [...Object.values(P).flat(), 'system.manage_settings', 'system.view_audit_log', 'devices.manage'], branches: [branches[2]], can_checkin: true, checkin_branch: branches[2] },
  },
}

const roleDefs: RoleRow[] = [
  { id: 'r1', key: 'super_admin', name: 'super_admin', description: 'Toàn quyền', permissions: ALL },
  { id: 'r2', key: 'owner', name: 'owner', description: 'Chủ phòng tập', permissions: ALL },
  { id: 'r3', key: 'manager', name: 'manager', description: 'Quản lý chi nhánh', permissions: [...Object.values(P).flat(), ...MANAGER_EXTRA] },
  { id: 'r4', key: 'receptionist', name: 'receptionist', description: 'Lễ tân', permissions: Object.values(P).flat() },
  { id: 'r5', key: 'accountant', name: 'accountant', description: 'Kế toán', permissions: ['payments.read', 'payments.confirm', 'reports.view', 'reports.view_revenue', 'reports.export', 'contracts.read'] },
]
let mockTermsUrl = ''
let mockTermsText = ''
let scanDemoShown = false
const printDefaults: Record<string, { title: string; body: string }> = {
  contract_member: { title: 'HỢP ĐỒNG HỘI VIÊN', body: 'TH GYM & FITNESS - {{chi_nhanh}}\n\nSố hợp đồng: {{ma_hop_dong}}\nHội viên: {{ten_hoi_vien}} - SĐT: {{sdt}}\nGói tập: {{goi_tap}}\nHiệu lực: {{ngay_bat_dau}} đến {{ngay_het_han}}\nCòn thiếu: {{con_thieu}}' },
  contract_pt: { title: 'HỢP ĐỒNG HUẤN LUYỆN CÁ NHÂN (PT)', body: 'Số hợp đồng: {{ma_hop_dong}}\nHội viên: {{ten_hoi_vien}}\nGói PT: {{goi_tap}}\nPT phụ trách: {{pt_phu_trach}}' },
  contract_pt_group: { title: 'HỢP ĐỒNG HUẤN LUYỆN NHÓM', body: 'Số hợp đồng: {{ma_hop_dong}} - Hội viên: {{ten_hoi_vien}} - Gói PT nhóm: {{goi_tap}}' },
  contract_deposit: { title: 'HỢP ĐỒNG ĐẶT CỌC', body: 'Số hợp đồng: {{ma_hop_dong}}\nHội viên: {{ten_hoi_vien}}\nĐã cọc: {{da_thanh_toan}} / {{tong_tien}}' },
  freeze_form: { title: 'PHIẾU BẢO LƯU HỢP ĐỒNG', body: 'Hợp đồng: {{ma_hop_dong}}\nHội viên: {{ten_hoi_vien}}\nSố ngày bảo lưu: {{so_ngay_bao_luu}}\nLý do: {{ly_do}}' },
  receipt: { title: 'PHIẾU THU', body: 'TH GYM & FITNESS - {{chi_nhanh}}\n\nMã phiếu thu: {{ma_phieu_thu}}      Ngày thu: {{ngay_thu}}\nHội viên: {{ten_hoi_vien}} (Mã: {{ma_hoi_vien}}) - SĐT: {{sdt}}\n\nHợp đồng: {{ma_hop_dong}} - {{goi_tap}}\nSố tiền thu: {{so_tien}}\nHình thức: {{hinh_thuc}}\nCòn thiếu sau phiếu này: {{con_thieu}}\n\nNhân viên thu: {{nhan_vien_thu}}\n\nNgười nộp tiền ký tên' },
  transfer_form: { title: 'PHIẾU CHUYỂN NHƯỢNG HỢP ĐỒNG', body: 'Người chuyển: {{ten_hoi_vien}}\nNgười nhận: {{nguoi_nhan}}\nHợp đồng: {{ma_hop_dong}}\nPhí: {{phi_chuyen_nhuong}}' },
}
const printTpls: Record<string, { title: string; body: string }> = JSON.parse(JSON.stringify(printDefaults))
const eventMailCfg: Record<string, { enabled: boolean; subject: string; intro: string; footer: string; attach: boolean }> = {
  new_contract: { enabled: false, subject: 'Hợp đồng {{ma_hop_dong}} - TH Gym', intro: 'Chào {{ten_hoi_vien}},\n\nTH Gym gửi bạn hợp đồng {{ma_hop_dong}} ({{goi_tap}}), hiệu lực từ {{ngay_bat_dau}} đến {{ngay_het_han}}.', footer: 'Cảm ơn bạn đã tin tưởng TH Gym.', attach: true },
  ticket_freeze: { enabled: true, subject: 'Phiếu bảo lưu {{ma_hop_dong}} - TH Gym', intro: 'Chào {{ten_hoi_vien}},\n\nTH Gym gửi bạn phiếu bảo lưu hợp đồng {{ma_hop_dong}}, bảo lưu đến ngày {{bao_luu_den}}. File phiếu đã ký được đính kèm trong email này.', footer: 'Hẹn gặp bạn tại TH Gym.', attach: true },
  ticket_transfer: { enabled: true, subject: 'Phiếu chuyển nhượng {{ma_hop_dong}} - TH Gym', intro: 'Chào {{ten_hoi_vien}},\n\nTH Gym gửi bạn phiếu chuyển nhượng hợp đồng {{ma_hop_dong}} cho {{nguoi_nhan}}. File phiếu đã ký được đính kèm trong email này.', footer: 'Hẹn gặp bạn tại TH Gym.', attach: true },
  ticket_upgrade: { enabled: true, subject: 'Phiếu nâng cấp {{ma_hop_dong}} - TH Gym', intro: 'Chào {{ten_hoi_vien}},\n\nTH Gym gửi bạn phiếu nâng cấp gói tập của hợp đồng {{ma_hop_dong}}. File phiếu đã ký được đính kèm trong email này.', footer: 'Hẹn gặp bạn tại TH Gym.', attach: true },
}
const printEdited = new Set<string>()
const sheetsCfg = { leads: { name: '', url: '' }, payroll: { name: '', url: '' }, pt_group: { name: '', url: '' } }
const mktAds = { facebook: { account_id: '', has_token: false }, google_ads: { account_id: '', has_token: false }, maps: { account_id: '', has_token: false } }
const mktMetrics: { month: string; channel: string; spend: number; impressions: number; clicks: number; leads: number; note: string }[] = []
const znsCfg = {
  app_id: '', oa_id: '', test_phone: '', has_secret_key: false, has_access_token: false, has_refresh_token: false, linked: false, auth_error: '', redirect_uri: 'http://localhost:3002/api/zalo/oauth/callback',
  events: {
    new_contract: { enabled: false, template_id: '', days: [] as number[], params: {} as Record<string, string> },
    payment_due: { enabled: false, template_id: '', days: [3, 0] as number[], params: {} as Record<string, string> },
    expiring: { enabled: true, template_id: '123456', days: [30, 14, 7], params: { ten_khach: 'customer_name', ngay_het_han: 'end_date' } as Record<string, string> },
    pt_signed: { enabled: false, template_id: '', days: [] as number[], params: {} as Record<string, string> },
  },
}
const znsLogs = [
  { id: 'zl1', event: 'expiring', member_name: 'Đặng Thanh Mai', phone: '84903000111', status: 'sent', error: null as string | null, created_at: new Date(Date.now() - 3600_000).toISOString() },
  { id: 'zl2', event: 'new_contract', member_name: 'Lê Anh Vy', phone: '84903000222', status: 'failed', error: '-118 user not found' as string | null, created_at: new Date(Date.now() - 7200_000).toISOString() },
]
const pendingSheetMembers = [
  { name: 'Lê Vân', phone: '0399797922', email: 'levan.lv96@gmail.com', expiry: '2026-06-05', learned: 10, remaining: 0, note: '', seenAt: new Date().toISOString() },
  { name: 'Bùi Nguyệt Ánh', phone: '0388861801', email: 'anhnguyet18102001@gmail.com', expiry: '2026-08-17', learned: 10, remaining: 0, note: 'KH đki thêm 10 buổi', seenAt: new Date().toISOString() },
]
const sheetSyncCfg = {
  write_on: false, bridge_url: 'https://script.google.com/macros/s/AKfycbMOCK/exec', pull_on: false, dump_url: '', branch_id: '',
  last_pull_at: null as string | null, last_pull_error: null as string | null, last_pull_counts: null as Record<string, number> | null,
  write_log: {
    counts: { ok: 8, pending: 0, failed: 1, skipped: 1 } as Record<string, number>,
    problems: [
      { id: 'w1', status: 'skipped', reason: 'Số điện thoại chưa có trong tab Members của Sheet', attempts: 1, member_name: 'Nguyễn Thị Mai', phone: '0901234567', class_date: '2026-11-24', class_start: '20:00', created_at: new Date().toISOString() },
      { id: 'w2', status: 'failed', reason: 'Apps Script lỗi, sẽ thử lại', attempts: 2, member_name: 'Trần Văn Bình', phone: '0907654321', class_date: '2026-11-25', class_start: '06:30', created_at: new Date().toISOString() },
    ] as { id: string; status: string; reason: string | null; attempts: number; member_name: string; phone: string; class_date: string; class_start: string; created_at: string }[],
  },
}
const botCfg = {
  enabled: false, has_token: false, bot_label: '', bot_name: 'Bot AI TH Gym', pt_group: '', branch_id: '', group_trainer: 'Thịnh', group_windows: '06:30-07:45, 20:00-21:15',
  pt_tpl: { today: 'Báo ca hôm nay {list}', missing: 'Nhắc báo ca {date} {names}', off: 'Nhắc lịch off {bot}', tomorrow: 'Ca lớp nhóm {dow} {date} {list}' } as Record<string, string>,
  pt_tpl_default: { today: 'Báo ca hôm nay {list}', missing: 'Nhắc báo ca {date} {names}', off: 'Nhắc lịch off {bot}', tomorrow: 'Ca lớp nhóm {dow} {date} {list}' } as Record<string, string>,
  shoot_tpl: { form: 'Đăng ký quay tuần {week} {list}', remind: 'Nhắc lịch quay {when} {list} {status}', confirmed: 'Emma xác nhận tuần {week} {list}{missing}' } as Record<string, string>,
  shoot_tpl_default: { form: 'Đăng ký quay tuần {week} {list}', remind: 'Nhắc lịch quay {when} {list} {status}', confirmed: 'Emma xác nhận tuần {week} {list}{missing}' } as Record<string, string>,
  pt_on: true, report_on: false, report_script_url: '', report_ready: false, report_last: null as { month: string; url: string; at: string } | null,
  clean_on: false, clean_group: '', shoot_on: false, shoot_group: '', shoot_boss: 'emma',
  clean_tpl_default: { morning: 'Checklist Ca Sáng', afternoon: 'Checklist Ca Chiều', leaf: 'Lau lá cây ngày {date}', hourly: 'Nhắc vệ sinh định kỳ', done: '{name} đã xác nhận xong {ca} lúc {time}', late: '{ca} quá hạn xác nhận ({deadline})' } as Record<string, string>,
  clean_tpl: { morning: 'Checklist Ca Sáng', afternoon: 'Checklist Ca Chiều', leaf: 'Lau lá cây ngày {date}', hourly: 'Nhắc vệ sinh định kỳ', done: '{name} đã xác nhận xong {ca} lúc {time}', late: '{ca} quá hạn xác nhận ({deadline})' } as Record<string, string>,
  state: { lastPollAt: null as string | null, lastError: null as string | null, lastItemAt: null as string | null, chats: [{ id: 'zgr-demo1', type: 'GROUP', name: 'Nhóm PT TH Gym', at: new Date().toISOString() }] },
}
const MOCK_SIGN = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="150" height="48"><path d="M5 35 C20 5 30 5 35 30 S55 40 70 15 S100 5 145 30" fill="none" stroke="#1a2a6c" stroke-width="2"/></svg>')}`
const invoiceCfg = { live: false, base: 'https://demo-sinvoice.viettel.vn:8443', supplierCode: '', invoiceType: '', templateCode: '', user: '', vat: 10, sellerName: 'TH Gym & Fitness', sellerTaxCode: '', sellerAddress: '', sellerPhone: '', sellerEmail: '', sellerBank: '', sellerAccount: '' }
let invoiceHasPass = false
const invoiceRows: { id: string; contract_id: string | null; status: 'test' | 'issued' | 'failed'; invoice_no: string | null; buyer_name: string; net: number; tax: number; total: number; error: string | null; created_at: string }[] = []
const attDevices = [{ id: 'dv1', name: 'Cổng chính', branch_id: 'b-nb', branch_name: 'Chi nhánh Nhà Bè', device_key: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', last_seen_at: null as string | null }]
const attDay = (d: number, a: string, b: string | null) => {
  const day = new Date(Date.now() - d * 86400000).toISOString().slice(0, 10)
  return { date: day, first: `${day}T${a}:00+07:00`, last: `${day}T${b ?? a}:00+07:00`, count: b ? 2 : 1, hours: b ? Math.round(((Date.parse(`${day}T${b}:00+07:00`) - Date.parse(`${day}T${a}:00+07:00`)) / 3600000) * 100) / 100 : 0 }
}

const payrollTiers = (a: [number | null, number][]) => a.map(([upTo, rate]) => ({ upTo, rate }))
const payrollSheetCfg = { url: '', folder_id: '' }
const contractDriveCfg = { url: '', folder_id: '' }
const payrollSettings = {
  memberTiers: payrollTiers([[15_000_000, 1.5], [25_000_000, 2.5], [35_000_000, 3.5], [null, 4.5]]),
  ptTiers: payrollTiers([[30_000_000, 25], [50_000_000, 27], [65_000_000, 30], [null, 35]]),
  marketingTiers: payrollTiers([[129_000_000, 1.5], [179_000_000, 3], [null, 4]]),
  ptImmediateShare: 0.4,
  ptSessionShare: 0.6,
  classRate: 100000,
  insuranceRate: 10.5,
  insuranceBase: 5_500_000 as number | null,
  fixedTax: 0,
  partTimeTaxRate: 10,
  taxBrackets: [] as { upTo: number | null; rate: number }[],
  personalDeduction: null as number | null,
  dependentDeduction: null as number | null,
}

const staffMonthFactor = (month: string) => 0.7 + ((Number(month.slice(5)) * 37) % 10) / 20
type StaffBase = { user_id: string; name: string; phone: string | null; position: string; active: boolean; hired_on: string | null; left_on: string | null; note: string | null; employee_no: string | null; rev: number; contracts: number; member: number; newc: number; sessions: number; group: number; clients: number; left: number; exp: number; done: number; noshow: number; renew: number | null; debt: number }
const staffBase: StaffBase[] = [
  { user_id: 'st-khanh', name: 'Khánh', phone: '0903111222', position: 'pt_fulltime', active: true, hired_on: '2024-03-01', left_on: null as string | null, note: null as string | null, employee_no: '8000101', rev: 38_000_000, contracts: 6, member: 2, newc: 4, sessions: 58, group: 0, clients: 14, left: 96, exp: 3, done: 0.92, noshow: 0.05, renew: 0.6, debt: 1_200_000 },
  { user_id: 'st-trang', name: 'Trang', phone: '0903333444', position: 'pt_fulltime', active: true, hired_on: '2024-06-15', left_on: null as string | null, note: 'Phụ trách lớp sáng', employee_no: '8000102', rev: 52_500_000, contracts: 8, member: 3, newc: 6, sessions: 71, group: 12, clients: 18, left: 120, exp: 5, done: 0.95, noshow: 0.03, renew: 0.75, debt: 0 },
  { user_id: 'st-thinh', name: 'Thịnh', phone: '0903555666', position: 'pt_parttime', active: true, hired_on: '2025-01-10', left_on: null as string | null, note: null as string | null, employee_no: null as string | null, rev: 21_000_000, contracts: 3, member: 1, newc: 2, sessions: 34, group: 20, clients: 8, left: 44, exp: 2, done: 0.88, noshow: 0.09, renew: null as number | null, debt: 600_000 },
  { user_id: 'st-tam', name: 'Trần Trí Tâm', phone: '0903777888', position: 'marketing', active: true, hired_on: '2023-09-01', left_on: null as string | null, note: null as string | null, employee_no: null as string | null, rev: 64_000_000, contracts: 21, member: 21, newc: 17, sessions: 0, group: 0, clients: 0, left: 0, exp: 0, done: 0, noshow: 0, renew: null as number | null, debt: 2_400_000 },
  { user_id: 'st-letan', name: 'Lễ tân Quận 7', phone: null as string | null, position: 'reception', active: true, hired_on: '2024-01-05', left_on: null as string | null, note: null as string | null, employee_no: '8000110', rev: 9_000_000, contracts: 4, member: 4, newc: 3, sessions: 0, group: 0, clients: 0, left: 0, exp: 0, done: 0, noshow: 0, renew: null as number | null, debt: 0 },
  { user_id: 'st-cu', name: 'PT Minh (đã nghỉ)', phone: '0903999000', position: 'pt_parttime', active: false, hired_on: '2024-02-01', left_on: '2026-08-31', note: null as string | null, employee_no: null as string | null, rev: 0, contracts: 0, member: 0, newc: 0, sessions: 0, group: 0, clients: 0, left: 12, exp: 0, done: 0, noshow: 0, renew: null as number | null, debt: 0 },
]
const staffRows = (month: string): StaffRow[] => {
  const f = staffMonthFactor(month)
  const pf = staffMonthFactor(shiftMonth(month, -1))
  const mk = (b: StaffBase): StaffRow => {
    const pt = b.position === 'pt_fulltime' || b.position === 'pt_parttime'
    const sc = (n: number, fac: number) => Math.round(n * fac)
    return {
      user_id: b.user_id, name: b.name, phone: b.phone, position: b.position as StaffPosition, active: b.active, hired_on: b.hired_on, left_on: b.left_on, note: b.note, employee_no: b.employee_no,
      branches: [{ id: 'b-q7', code: 'Q7', name: 'Chi nhánh Quận 7' }],
      kpi: {
        contracts_sold: sc(b.contracts, f), member_contracts: sc(b.member, f), pt_contracts: sc(b.contracts - b.member, f), new_customers: sc(b.newc, f),
        revenue: Math.round(sc(b.rev, f) / 1000) * 1000, member_revenue: Math.round(sc(b.rev * 0.4, f) / 1000) * 1000, pt_revenue: Math.round(sc(b.rev * 0.6, f) / 1000) * 1000,
        avg_contract_value: b.contracts ? Math.round(b.rev / b.contracts / 1000) * 1000 : 0, debt_outstanding: b.debt,
        active_clients: b.clients, sessions_taught: pt ? sc(b.sessions, f) : 0, group_classes: pt ? sc(b.group, f) : 0,
        session_done_rate: pt ? b.done : null, no_show_rate: pt ? b.noshow : null, sessions_left_total: b.left, expiring_30: b.exp, renewal_rate: b.renew,
      },
      prev: { contracts_sold: sc(b.contracts, pf), revenue: Math.round(sc(b.rev, pf) / 1000) * 1000, sessions_taught: pt ? sc(b.sessions, pf) : 0, new_customers: sc(b.newc, pf) },
      rank: { revenue: null },
    }
  }
  const rows = staffBase.map(mk)
  const ranked = [...rows].filter((r) => r.active && r.kpi.revenue > 0).sort((a, b) => b.kpi.revenue - a.kpi.revenue)
  ranked.forEach((r, i) => { r.rank.revenue = i + 1 })
  return rows
}
const payrollStaff = [
  { user_id: 'pr-khanh', name: 'Khánh', email: 'khanh@thgym.com', roles: ['trainer'], branch_codes: ['q7'], profile: { position: 'pt_fulltime', base_salary: 8_000_000, has_insurance: true, tax_mode: 'progressive', dependents: 0, active: true } as Record<string, unknown> | null },
  { user_id: 'pr-trang', name: 'Trang', email: 'trang@thgym.com', roles: ['trainer'], branch_codes: ['q7'], profile: { position: 'pt_fulltime', base_salary: 8_000_000, has_insurance: true, tax_mode: 'progressive', dependents: 1, active: true } as Record<string, unknown> | null },
  { user_id: 'pr-thinh', name: 'Thịnh', email: 'thinh@thgym.com', roles: ['trainer'], branch_codes: ['q7'], profile: { position: 'pt_parttime', base_salary: 0, has_insurance: false, tax_mode: 'flat10', dependents: 0, active: true } as Record<string, unknown> | null },
  { user_id: 'pr-tam', name: 'Trần Trí Tâm', email: 'tam@thgym.com', roles: ['sales'], branch_codes: ['q7'], profile: { position: 'marketing', base_salary: 12_000_000, has_insurance: true, tax_mode: 'progressive', dependents: 0, active: true } as Record<string, unknown> | null },
]
const payrollAdj: Record<string, { penalty: number; adjustment: number; note: string | null }> = {}
const payrollClosed = new Set<string>()
const prTier = (v: number, tiers: { upTo: number | null; rate: number }[]) => {
  let left = v
  let from = 0
  let sum = 0
  for (const t of tiers) {
    const top = t.upTo ?? Infinity
    const part = Math.max(0, Math.min(left, top - from))
    sum += (part * t.rate) / 100
    left -= part
    from = top
    if (left <= 0) break
  }
  return Math.round(sum)
}
function payrollRows(month: string) {
  const seed: Record<string, { member: number; pt: number; taught: number; classes: number }> = {
    'pr-khanh': { member: 18_000_000, pt: 36_000_000, taught: 22, classes: 0 },
    'pr-trang': { member: 9_000_000, pt: 22_000_000, taught: 16, classes: 8 },
    'pr-thinh': { member: 4_000_000, pt: 0, taught: 6, classes: 20 },
    'pr-tam': { member: 31_000_000, pt: 5_000_000, taught: 0, classes: 0 },
  }
  const s = payrollSettings
  return payrollStaff.filter((u) => u.profile && u.profile.active).map((u) => {
    const p = u.profile as { position: string; base_salary: number; has_insurance: boolean; tax_mode: string }
    const d = seed[u.user_id]
    const adj = payrollAdj[`${u.user_id}:${month}`] ?? { penalty: 0, adjustment: 0, note: null }
    const ptRate = d.pt > 0 ? (s.ptTiers.find((t) => t.upTo == null || d.pt <= t.upTo) as { rate: number }).rate : 0
    const marketing = p.position === 'marketing' ? prTier(120_000_000, s.marketingTiers) : 0
    const memberCommission = prTier(d.member, s.memberTiers)
    const ptImmediate = Math.round((d.pt * ptRate * s.ptImmediateShare) / 100)
    const ptSession = p.position === 'marketing' ? 0 : Math.round(d.taught * 41_000)
    const groupPay = p.position === 'marketing' ? 0 : d.classes * s.classRate
    const makeup = u.user_id === 'pr-trang' ? 2_150_000 : 0
    const gross = p.base_salary + memberCommission + marketing + ptImmediate + ptSession + makeup + groupPay
    const insurance = p.has_insurance ? Math.round(((s.insuranceBase ?? p.base_salary) * s.insuranceRate) / 100) : 0
    const taxPending = false
    const tax = p.tax_mode === 'flat10' ? Math.round((gross * s.partTimeTaxRate) / 100) : p.tax_mode === 'progressive' && s.taxBrackets.length === 0 ? s.fixedTax : 0
    return {
      user_id: u.user_id, name: u.name, position: p.position, base_salary: p.base_salary,
      member_sales: d.member, member_commission: memberCommission, marketing_commission: marketing,
      pt_sales: d.pt, pt_rate: ptRate, pt_immediate: ptImmediate, pt_session_pay: ptSession, pt_session_makeup: makeup, pt_sessions_taught: d.taught,
      group_classes: d.classes, group_pay: groupPay, gross, insurance, tax, tax_pending: taxPending,
      penalty: adj.penalty, adjustment: adj.adjustment, net: gross - insurance - tax - adj.penalty + adj.adjustment, note: adj.note,
    }
  })
}
const attRows = [
  { user_id: 'u2', name: 'Lê Thu Hà', employee_no: '12', linked: true, days: [attDay(2, '08:02', '17:05'), attDay(1, '08:10', '17:00'), attDay(0, '07:58', null)] },
  { user_id: 'u3', name: 'Phạm Minh Quân', employee_no: '15', linked: true, days: [attDay(1, '09:00', '18:10')] },
  { user_id: null, name: 'Chưa gán (mã 21)', employee_no: '21', linked: false, days: [attDay(0, '10:00', '12:00')] },
].map((r) => ({ ...r, total_days: r.days.length, total_hours: Math.round(r.days.reduce((a, d) => a + d.hours, 0) * 100) / 100 }))
const statsPass: Record<string, string> = { u2: '123456' }
const adminUsers = [
  { id: 'u1', email: 'admin@gymhub.vn', name: 'Chủ phòng', roles: [{ id: 'ur1', role: 'super_admin', branch_id: null as string | null }] },
  { id: 'u3', email: 'quanly@gymhub.vn', name: 'Phạm Minh Quân', roles: [{ id: 'ur3', role: 'manager', branch_id: 'b-nb' as string | null }] },
  { id: 'u2', email: 'letan@gymhub.vn', name: 'Lê Thu Hà', roles: [{ id: 'ur2', role: 'receptionist', branch_id: 'b-q7' as string | null }] },
  { id: 'u5', email: 'ketoan@gymhub.vn', name: 'Kế toán', roles: [{ id: 'ur5', role: 'accountant', branch_id: null as string | null }] },
]

let rnd = 7
const rand = (n: number) => {
  rnd = (rnd * 1103515245 + 12345) & 0x7fffffff
  return rnd % n
}
const last = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Ngô', 'Dương', 'Lý']
const mid = ['Văn', 'Thị', 'Minh', 'Gia', 'Thanh', 'Hồng', 'Quốc', 'Ngọc', 'Anh', 'Thùy']
const first = ['An', 'Bình', 'Cường', 'Đức', 'Hà', 'Huy', 'Lan', 'Khang', 'Mai', 'Tuấn', 'Linh', 'Long', 'Yến', 'Phúc', 'Vy', 'Châu', 'Dũng', 'Nhi', 'Hiếu', 'Trinh']
const members: Member[] = Array.from({ length: 60 }, (_, i) => {
  const female = i % 3 === 1 || mid[(i * 7) % 10] === 'Thị' || mid[(i * 7) % 10] === 'Ngọc'
  return {
    id: `m${i + 1}`,
    code: `HV${String(i + 1).padStart(4, '0')}`,
    name: `${last[(i * 4 + 1) % 15]} ${female && i % 2 ? 'Thị' : mid[(i * 7) % 10]} ${first[(i * 3 + 2) % 20]}`,
    phone: `09${String(10000000 + ((i * 913577) % 89999999)).slice(0, 8)}`,
    email: i % 3 === 0 ? `hv${i + 1}@example.com` : null,
    dob: `199${i % 10}-0${(i % 9) + 1}-15`,
    gender: female ? 'female' : 'male',
    status: 'active',
    branch_id: i % 7 === 5 ? 'b-q2' : i % 5 < 2 ? 'b-q7' : 'b-nb',
    avatar_url: null,
    created_at: new Date(Date.now() - (i * 9 + 3) * 86400000).toISOString(),
  }
})

interface PkgTpl { key: string; name: string; category: Pkg['category']; type: Pkg['type']; duration_days: number | null; sessions: number | null; price: number; gift?: string; checkin_before?: string; bundle_only?: boolean; bundle?: string }
const PKG_TPLS: PkgTpl[] = [
  { key: 'm1', name: 'MEMBER 1 THÁNG', category: 'member', type: 'month', duration_days: 30, sessions: null, price: 700000 },
  { key: 'm3', name: 'MEMBER 3 THÁNG + 1', category: 'member', type: 'month', duration_days: 120, sessions: null, price: 1990000 },
  { key: 'm6', name: 'MEMBER 6 THÁNG + 4', category: 'member', type: 'month', duration_days: 300, sessions: null, price: 3990000, gift: 'Túi tote' },
  { key: 'm12', name: 'GÓI 12 THÁNG (TẶNG 6 THÁNG)', category: 'member', type: 'month', duration_days: 540, sessions: null, price: 6590000, gift: 'Ô gấp' },
  { key: 'e1', name: 'ECO 1 THÁNG', category: 'member', type: 'month', duration_days: 30, sessions: null, price: 700000, checkin_before: '14:00' },
  { key: 'e3', name: 'ECO 3 THÁNG', category: 'member', type: 'month', duration_days: 90, sessions: null, price: 1100000, checkin_before: '14:00' },
  { key: 'e6', name: 'ECO 6 THÁNG + 1', category: 'member', type: 'month', duration_days: 210, sessions: null, price: 2200000, gift: 'Túi tote', checkin_before: '14:00' },
  { key: 'e12', name: 'ECO 12 THÁNG + 3', category: 'member', type: 'month', duration_days: 450, sessions: null, price: 4000000, gift: 'Ô gấp', checkin_before: '14:00' },
  { key: 'b1', name: 'Member PT 10b', category: 'member', type: 'month', duration_days: 30, sessions: null, price: 0, bundle_only: true },
  { key: 'b2', name: 'Member PT 20b', category: 'member', type: 'month', duration_days: 60, sessions: null, price: 0, bundle_only: true },
  { key: 'b3', name: 'MEMBER PT 30b', category: 'member', type: 'month', duration_days: 90, sessions: null, price: 0, bundle_only: true },
  { key: 'b6', name: 'Member PT 60b', category: 'member', type: 'month', duration_days: 180, sessions: null, price: 0, bundle_only: true },
  { key: 'b8', name: 'Member PT 100b', category: 'member', type: 'month', duration_days: 240, sessions: null, price: 0, bundle_only: true },
  { key: 'pt10', name: 'PT 1:1 - 10b', category: 'pt_1on1', type: 'session', duration_days: 30, sessions: 10, price: 5850000, bundle: 'b1' },
  { key: 'pt20', name: 'PT 1:1 - 20b', category: 'pt_1on1', type: 'session', duration_days: 60, sessions: 20, price: 9900000, bundle: 'b2', gift: 'Túi Tote' },
  { key: 'pt30', name: 'PT 1:1 - 30b', category: 'pt_1on1', type: 'session', duration_days: 30, sessions: 30, price: 14250000, bundle: 'b3', gift: 'Ô gấp' },
  { key: 'pt60', name: 'PT 1:1 - 60 BUỔI', category: 'pt_1on1', type: 'session', duration_days: 30, sessions: 60, price: 25200000, bundle: 'b6', gift: 'Ô Gấp' },
  { key: 'pt100', name: 'PT 1:1 - 100 BUỔI', category: 'pt_1on1', type: 'session', duration_days: 30, sessions: 100, price: 35800000, bundle: 'b8', gift: 'Ô Gấp' },
  { key: 'grp10', name: 'PT NHÓM 10 BUỔI', category: 'pt_group', type: 'session', duration_days: 30, sessions: 10, price: 2350000, bundle: 'b1' },
  { key: 'grp20', name: 'PT NHÓM 20 BUỔI', category: 'pt_group', type: 'session', duration_days: 30, sessions: 20, price: 4050000, bundle: 'b2', gift: 'Túi Tote' },
]
const LEGACY_IDS: Record<string, Record<string, string>> = {
  'b-nb': { m1: 'p2', m3: 'p7', m6: 'p19', m12: 'p9', pt10: 'p3' },
  'b-q7': { m1: 'p5', m3: 'p17', m6: 'p6', m12: 'p8', pt10: 'p10', pt30: 'p15', pt60: 'p16', grp20: 'p18' },
  'b-q2': { m1: 'p11', m3: 'p12', m12: 'p13', pt10: 'p14' },
}
const packages: Pkg[] = []
const bundleIds = new Map<string, string>()
const PKG_ID: Record<string, Record<string, string>> = {}
for (const br of branches) {
  PKG_ID[br.id] = {}
  for (const t of PKG_TPLS) PKG_ID[br.id][t.key] = LEGACY_IDS[br.id]?.[t.key] ?? `d-${br.code.toLowerCase()}-${t.key}`
  for (const t of PKG_TPLS) {
    const id = PKG_ID[br.id][t.key]
    packages.push({ id, name: t.name, category: t.category, type: t.type, duration_days: t.duration_days, sessions: t.sessions, price: t.price, vat_percent: 0, branch_id: br.id, active: true, bundle_only: !!t.bundle_only, gift: t.gift ?? null, checkin_before: t.checkin_before ?? null, display_group: null })
    if (t.bundle) bundleIds.set(id, PKG_ID[br.id][t.bundle])
  }
}
packages.push(
  { id: 'p4', name: 'GÓI 3 THÁNG (cũ)', category: 'member', type: 'month', duration_days: 90, sessions: null, price: 1500000, vat_percent: 0, branch_id: 'b-q7', active: false },
  { id: 'p20', name: 'PT 1:2 - 12 BUỔI (cũ)', category: 'pt_1on2', type: 'session', duration_days: null, sessions: 12, price: 2400000, vat_percent: 0, branch_id: 'b-nb', active: false },
  { id: 'p21', name: 'GÓI 1 THÁNG KHUYẾN MÃI HÈ (cũ)', category: 'member', type: 'month', duration_days: 30, sessions: null, price: 500000, vat_percent: 0, branch_id: 'b-nb', active: false },
  { id: 'p22', name: 'GÓI 1 THÁNG KHUYẾN MÃI THU (cũ)', category: 'member', type: 'month', duration_days: 30, sessions: null, price: 550000, vat_percent: 0, branch_id: 'b-nb', active: false, replaces_id: 'p21' },
  { id: 'p23', name: 'PT 1:1 - 8 BUỔI (cũ)', category: 'pt_1on1', type: 'session', duration_days: null, sessions: 8, price: 2400000, vat_percent: 0, branch_id: 'b-nb', active: false },
)

const DAY = 86400000
const iso = (offsetDays = 0) => new Date(Date.now() + offsetDays * DAY).toISOString()
const day = (offsetDays = 0) => iso(offsetDays).slice(0, 10)
let seq = 100
const leads: Lead[] = [
  { id: 'ld1', name: 'Phạm Quốc Bảo', phone: '0911000111', email: null, source: 'Facebook', interest: 'PT 1:1 - 20 buổi', status: 'new', note: null, branch_id: 'b-nb', assigned_to: null, trial_at: null, member_id: null, created_at: iso(-2), updated_at: iso(-2) },
  { id: 'ld2', name: 'Võ Thị Mai', phone: '0911000222', email: null, source: 'Giới thiệu', interest: 'Member 3 tháng', status: 'trial_booked', note: 'Hẹn thứ 7', branch_id: 'b-q7', assigned_to: null, trial_at: null, member_id: null, created_at: iso(-5), updated_at: iso(-5) },
]
const nid = (p: string) => `${p}${++seq}`

const contracts: Contract[] = []
const payments: Payment[] = []
const shifts: Shift[] = []
const checkins: (CheckinItem & { branch_id: string; direction: string })[] = []
const audit: AuditRow[] = []
const dayTickets: DayTicket[] = []
const inbodyRows: InbodyRecord[] = members.slice(10, 16).map((m, i) => ({ id: `ib-seed-${i}`, member_id: m.id, measured_on: '2026-12-01', weight: 74 - i, height: 155 + i, body_fat: 30, muscle: 22, source: 'inbody', note: null, created_by: null, created_by_name: null, created_at: '2026-12-01T03:00:00.000Z' } as InbodyRecord))
const mealPlans: { id: string; member_id: string; inbody_id: string; inputs: unknown; result: unknown; created_by_name: string; created_at: string }[] = []

function pkgOf(id: string) {
  return packages.find((p) => p.id === id) as Pkg
}
function pkgOut(p: Pkg): Pkg {
  const n = contracts.filter((c) => c.package_id === p.id).length
  const b = bundleIds.get(p.id)
  const bp = b ? packages.find((x) => x.id === b) : undefined
  return { ...p, replaces_id: p.replaces_id ?? null, contracts_count: n, in_use: n > 0, bundled_member_package: bp ? { id: bp.id, name: bp.name, duration_days: bp.duration_days, price: bp.price } : null }
}
function memberOf(id: string) {
  return members.find((m) => m.id === id) as Member
}
const ORDER = ['active', 'frozen', 'signed', 'draft', 'expired', 'cancelled']
const isPt = (c: Contract) => c.package.category.startsWith('pt_')
function currentOf(memberId: string) {
  const cs = contracts.filter((c) => c.member_id === memberId && !isPt(c))
  return ORDER.map((st) => cs.find((c) => c.status === st)).find(Boolean) ?? null
}
function ptOf(memberId: string) {
  const cs = contracts.filter((c) => c.member_id === memberId && isPt(c) && !['draft', 'signed', 'cancelled'].includes(c.status))
  return ORDER.map((st) => cs.find((c) => c.status === st)).find(Boolean) ?? null
}
const usageDeadlineOf = (c: Contract) => (c.package.category === 'pt_1on1' ? ptUsageDeadline(c.end_date, c.sessions_total) : null)
function ptOut(c: Contract): PtContract {
  const dl = usageDeadlineOf(c)
  return {
    id: c.id, code: c.code, status: c.status, package_name: c.package.name, start_date: c.start_date, end_date: c.end_date,
    package_category: c.package.category, sessions_total: c.sessions_total, sessions_left: c.sessions_left, usage_deadline: dl,
    usage_valid: c.package.category === 'pt_1on1' ? ['active', 'expired'].includes(c.status) && (dl ? dl >= day(0) : true) : c.status === 'active' && (c.end_date ? c.end_date >= day(0) : true),
  }
}
function eligibilityOf(memberId: string): PtEligibility {
  const mc = currentOf(memberId)
  const pc = ptOf(memberId)
  const memberOk = !!mc && mc.status === 'active' && !!mc.end_date && mc.end_date >= day(0)
  const pt = pc ? ptOut(pc) : null
  const reasons: PtEligibility['reasons'] = []
  if (!memberOk) reasons.push('MEMBER_PACKAGE_EXPIRED')
  if (!pt) reasons.push('NO_PT_PACKAGE')
  else if (!pt.usage_valid) reasons.push(pt.package_category === 'pt_1on1' ? 'PT_USAGE_EXPIRED' : 'PT_PACKAGE_EXPIRED')
  return {
    eligible: reasons.length === 0,
    reasons,
    member_package: { ok: memberOk, contract_code: mc?.code ?? null, end_date: mc?.end_date ?? null },
    pt_package: { category: pt?.package_category ?? null, ok: !!pt?.usage_valid, contract_code: pc?.code ?? null, end_date: pc?.end_date ?? null, usage_deadline: pt?.usage_deadline ?? null, sessions_left: pc?.sessions_left ?? null },
  }
}
const photos = new Map<string, { content_type: string; image_base64: string; version: number }>()
const bonusDays = new Map<string, number>()
function memberOut(m: Member): Member {
  const c = currentOf(m.id)
  const ptContract = ptOf(m.id)
  const b = branches.find((x) => x.id === m.branch_id)
  const ph = photos.get(m.id)
  return {
    ...m,
    face_id: m.face_id ?? null,
    has_photo: !!ph,
    photo_version: ph?.version ?? null,
    status: c?.status === 'active' ? 'active' : c?.status === 'frozen' ? 'frozen' : 'expired',
    branch: b ?? null,
    current_contract: c ? { id: c.id, code: c.code, status: c.status, package_name: c.package.name, package_type: c.package.type, start_date: c.start_date, end_date: c.end_date, sessions_left: c.sessions_left, next_start_date: c.status === 'active' && c.start_date && c.start_date > new Date().toISOString().slice(0, 10) && !contracts.some((x) => x.member_id === m.id && (x.status === 'active' || x.status === 'frozen' || x.status === 'expired') && x.start_date && x.start_date <= new Date().toISOString().slice(0, 10)) ? c.start_date : null } : null,
    pt_contract: ptContract ? ptOut(ptContract) : null,
    debt_amount: contracts.filter((x) => x.member_id === m.id && x.status !== 'cancelled' && x.status !== 'draft').reduce((a, x) => a + x.debt_amount, 0),
    debt_due_date: contracts.filter((x) => x.member_id === m.id && x.debt_amount > 0 && x.due_date).map((x) => x.due_date as string).sort()[0] ?? null,
  }
}
const mockTickets: Ticket[] = []
function mockApplyFreeze(tk: Ticket) {
  const k = contracts.find((x) => x.id === tk.contract_id)
  const until = (tk.payload as { until?: string } | null)?.until
  if (tk.type !== 'freeze' || !k || !until) return
  k.status = 'frozen'
  k.frozen_until = until
  addEvent(k, 'frozen', tk.requested_by_name ?? '', tk.reason, { until })
}
function mockTicketQuote(c: Contract, type: string, packageId: string, canApprove: boolean, preset = '') {
  const old = packages.find((x) => x.id === c.package_id)
  const nw = packages.find((x) => x.id === packageId)
  const r1000 = (n: number) => Math.round(n / 1000) * 1000
  const ratio = c.sessions_total ? (c.sessions_left ?? 0) / c.sessions_total : 0.5
  let fee = 0
  let approval = false
  let note: string | null = null
  if (type === 'upgrade' || type === 'convert') {
    if (!nw) return { type, fee: 0, requires_approval: false, new_end_date: null, new_sessions_total: null, new_sessions_left: null, refund: null, note: 'Chọn gói mới' }
    fee = type === 'upgrade' ? Math.max(0, nw.price - (old?.price ?? 0)) : Math.max(0, nw.price - r1000((old?.price ?? 0) * ratio))
  } else if (type === 'downgrade') {
    approval = true
    fee = nw ? -r1000(Math.max(0, (old?.price ?? 0) - nw.price) * ratio) : 0
    note = 'Hạ cấp tính theo phần còn lại của gói cũ'
  } else if (type === 'transfer') {
    fee = 500000
    note = 'Phí chuyển nhượng cố định'
  } else if (type === 'freeze') {
    fee = preset === '6m' ? 300000 : 500000
    note = c.status === 'active' ? 'Phí bảo lưu' : 'Chỉ bảo lưu hợp đồng đang hiệu lực'
  } else if (type === 'cancel') {
    approval = true
    fee = -r1000(c.paid_amount * ratio * 0.9)
    note = 'Hoàn phần còn lại, trừ 10% phí'
  }
  const days = nw?.duration_days ?? null
  const end = days ? new Date(Date.now() + days * 86400000).toISOString().slice(0, 10) : null
  return { type, fee, requires_approval: approval && !canApprove, new_end_date: nw ? end : null, new_sessions_total: nw?.sessions ?? null, new_sessions_left: nw?.sessions ?? null, refund: fee < 0 ? -fee : null, note }
}
function contractOut(c: Contract): Contract {
  const last = payments.filter((p) => p.contract_id === c.id && p.status === 'confirmed').sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  const bundled: BundledContract[] = contracts.filter((x) => x.bundle_of_id === c.id).map((x) => ({ id: x.id, code: x.code, status: x.status, start_date: x.start_date, end_date: x.end_date, package: x.package }))
  const mockSale = { id: 'u-sale2', name: 'Vũ Bảo Khánh' }
  const ptPick = ptTrainers[[...c.id].reduce((a, ch) => a + ch.charCodeAt(0), 0) % ptTrainers.length]
  const mockPt = { id: ptPick.id, name: ptPick.name }
  return { ...c, member: { ...c.member, email: members.find((m) => m.id === c.member_id)?.email ?? null }, sale: c.sale ?? mockSale, pt: c.pt ?? (isPt(c) ? mockPt : null), bundle_of_id: c.bundle_of_id ?? null, bundled_contracts: isPt(c) ? bundled : undefined, usage_deadline: c.package.category === 'pt_1on1' ? usageDeadlineOf(c) : undefined, last_payment_method: last?.method ?? null, last_paid_at: last?.created_at ?? null, branch: branches.find((b) => b.id === c.branch_id) ?? null }
}
function log(actor: string, action: string, resource: string, result = 'ALLOW', ago = 0) {
  audit.unshift({ id: nid('a'), actor_email: actor, actor, action, resource, result, ip: '127.0.0.1', created_at: new Date(Date.now() - ago).toISOString() })
}
function addEvent(c: Contract, type: string, by: string, reason: string | null = null, diff: unknown = null) {
  c.events = c.events ?? []
  c.events.push({ id: nid('e'), type, by_user: by, reason, diff, created_at: new Date().toISOString() })
}
function recalc(c: Contract) {
  c.paid_amount = payments.filter((p) => p.contract_id === c.id && p.status === 'confirmed').reduce((s, p) => s + p.amount, 0)
  c.debt_amount = Math.max(0, c.total_amount - c.paid_amount)
  c.is_deposit = c.status !== 'cancelled' && c.total_amount > 0 && c.paid_amount < Math.ceil(c.total_amount * 0.5)
  if (c.debt_amount === 0) { c.due_date = null; c.overdue_days = 0 }
}
function seedContract(memberId: string, packageId: string, status: Contract['status'], paid: number, startOffset: number | null, by = 'Hệ thống') {
  const m = memberOf(memberId)
  const pk = pkgOf(packageId)
  const total = Math.round(pk.price * (1 + pk.vat_percent / 100))
  const start = startOffset == null ? null : day(startOffset)
  const c: Contract = {
    id: nid('c'), code: `HD${String(contracts.length + 1).padStart(5, '0')}`, member_id: m.id, package_id: pk.id, branch_id: m.branch_id, status,
    total_amount: total, discount: 0, paid_amount: 0, debt_amount: total, due_date: day(25), overdue_days: 0, is_deposit: true, start_date: start,
    end_date: start && pk.duration_days ? day(startOffset! + pk.duration_days) : start ? day(startOffset! + 30) : null,
    sessions_total: pk.sessions, sessions_left: pk.sessions, signed_at: status === 'draft' ? null : iso(-10), activated_at: ['active', 'frozen', 'expired'].includes(status) ? iso(-10) : null,
    frozen_until: status === 'frozen' ? day(10) : null, renewed_from_id: null, note: null, created_at: iso(-12),
    member: { id: m.id, code: m.code, name: m.name, phone: m.phone }, package: { id: pk.id, name: pk.name, type: pk.type, category: pk.category }, events: [],
  }
  addEvent(c, 'created', by)
  if (status !== 'draft') addEvent(c, 'signed', by)
  if (paid > 0) {
    payments.push({ id: nid('pay'), contract_id: c.id, method: 'cash', amount: paid, status: 'confirmed', ref: null, shift_id: null, note: null, created_by: by, created_at: iso(-(startOffset == null ? 1 : -startOffset)), confirmed_at: iso(-(startOffset == null ? 1 : -startOffset)) })
  }
  contracts.unshift(c)
  recalc(c)
  return c
}
const PKG_BY_BRANCH: Record<string, string[]> = Object.fromEntries(branches.map((br) => [br.id, ['m1', 'm3', 'm6', 'm12'].map((k) => PKG_ID[br.id][k])]))
const REMAIN = [1, 1, 2, 3, 5, 6, 9, 15, 20, 28, 45, 70, 120, 200, 300]
seedContract('m3', 'p2', 'expired', 648000, -45)
seedContract('m4', 'p2', 'frozen', 648000, -15)
for (let k = 1; k <= 60; k++) {
  if (k === 3 || k === 4 || k === 9) continue
  const m = memberOf(`m${k}`)
  const pid = PKG_BY_BRANCH[m.branch_id][rand(4)]
  const pk = pkgOf(pid)
  const dur = pk.duration_days ?? 30
  const total = Math.round(pk.price * (1 + pk.vat_percent / 100))
  const r = rand(100)
  const part = rand(5) === 0 ? Math.round(total / 2) : total
  if (r < 58) seedContract(m.id, pid, 'active', part, Math.min(REMAIN[rand(15)], dur - 1) - dur)
  else if (r < 70) seedContract(m.id, pid, 'expired', total, -(dur + 5 + rand(40)))
  else if (r < 77) seedContract(m.id, pid, 'frozen', total, -(Math.min(dur, 30) - 5))
  else if (r < 85) seedContract(m.id, pid, 'signed', Math.round(total / 2), null)
  else if (r < 91) seedContract(m.id, pid, 'draft', 0, null).created_at = iso(0)
  else if (r < 94) seedContract(m.id, pid, 'cancelled', 0, -20)
}
;([-6, -5, -4, -3, -2, -1].forEach((d, i) =>
  payments.push({ id: nid('pay'), contract_id: contracts[i % contracts.length].id, method: (['cash', 'transfer', 'vietqr', 'cash', 'ewallet', 'cash'] as PayMethod[])[i], amount: 400000 + i * 120000, status: 'confirmed', ref: null, shift_id: null, note: null, created_by: 'Hệ thống', created_at: iso(d), confirmed_at: iso(d) }),
))
payments.push(
  { id: nid('pay'), contract_id: contracts[0].id, method: 'cash', amount: 700000, status: 'confirmed', ref: null, shift_id: null, note: null, created_by: 'Hệ thống', created_at: iso(0), confirmed_at: iso(0) },
  { id: nid('pay'), contract_id: contracts[1].id, method: 'transfer', amount: 100000, status: 'confirmed', ref: null, shift_id: null, note: null, created_by: 'Hệ thống', created_at: iso(0), confirmed_at: iso(0) },
)
contracts.slice(0, 2).forEach(recalc)
payments[3].refund_requested = true
const todayStart = new Date().setHours(0, 0, 0, 0)
members
  .filter((m) => contracts.some((c) => c.member_id === m.id && c.status === 'active'))
  .slice(0, 12)
  .forEach((m, k) => {
    const at = Math.max(todayStart + 60000, Date.now() - (15 * k + 5) * 60000)
    checkins.push({
      id: nid('ci'), member: { id: m.id, code: m.code, name: m.name }, result: 'allowed', reason: null, created_at: new Date(at).toISOString(),
      checked_out_at: k < 2 ? null : new Date(at + 50 * 60000).toISOString(), branch_id: m.branch_id, direction: 'in',
    })
  })
log('admin@gymhub.vn', 'auth.login', 'session', 'ALLOW', 3600000)
log('letan@gymhub.vn', 'contracts.cancel', 'contract', 'DENY', 7200000)
log('quanly@gymhub.vn', 'payments.confirm', 'payment', 'ALLOW', 9000000)

const METHOD_CYCLE: PayMethod[] = ['cash', 'transfer', 'vietqr', 'ewallet', 'cash', 'transfer']
for (let k = 0; k < 60; k++) {
  const mi = (k * 7) % 60 + 1
  if (mi === 3 || mi === 4 || mi === 9) continue
  const m = memberOf(`m${mi}`)
  const pid = PKG_BY_BRANCH[m.branch_id][rand(4)]
  const pk = pkgOf(pid)
  const dur = pk.duration_days ?? 30
  const total = Math.round(pk.price * (1 + pk.vat_percent / 100))
  const r = rand(100)
  const ago = 5 + rand(150)
  const part = rand(4) === 0 ? Math.round(total * 0.4) : total
  const c =
    r < 55 ? seedContract(m.id, pid, 'active', part, -Math.min(ago, dur - 2))
    : r < 80 ? seedContract(m.id, pid, 'expired', total, -(dur + ago))
    : r < 88 ? seedContract(m.id, pid, 'frozen', total, -Math.min(dur - 3, 20))
    : r < 94 ? seedContract(m.id, pid, 'signed', Math.round(total / 2), null)
    : seedContract(m.id, pid, 'cancelled', 0, -ago)
  c.signed_at = iso(c.start_date ? -Math.max(1, Math.round((Date.now() - new Date(c.start_date).getTime()) / DAY)) : -2)
  c.created_at = c.signed_at
  payments.filter((p) => p.contract_id === c.id).forEach((p, i) => {
    p.method = METHOD_CYCLE[(k + i) % METHOD_CYCLE.length]
    p.created_at = c.signed_at as string
    p.confirmed_at = c.signed_at
    p.ref = p.method === 'cash' ? null : `GD${100000 + k * 37 + i}`
  })
  recalc(c)
}
const PT_BY_BRANCH: Record<string, string[]> = Object.fromEntries(branches.map((br) => [br.id, ['pt10', 'pt20', 'pt30', 'pt60', 'grp20', 'pt100'].map((k) => PKG_ID[br.id][k])]))
function seedPt(m: Member, pid: string, endOffset: number, left: number) {
  const pk = pkgOf(pid)
  const c = seedContract(m.id, pid, 'active', Math.round(pk.price * (1 + pk.vat_percent / 100)), endOffset - 90)
  c.end_date = day(endOffset)
  c.sessions_left = Math.min(left, pk.sessions ?? left)
  return c
}
const PT_END = [20, 45, -15, -40, -130, -75, 8, -100]
members.filter((m) => currentOf(m.id)?.status === 'active').slice(0, 26).forEach((m, i) => {
  const list = PT_BY_BRANCH[m.branch_id]
  const pid = list[i % list.length]
  seedPt(m, pid, PT_END[i % PT_END.length], Math.max(0, 9 - (i % 5) * 2))
})
members.filter((m) => currentOf(m.id)?.status === 'expired').slice(0, 4).forEach((m, i) => {
  const list = PT_BY_BRANCH[m.branch_id]
  seedPt(m, list[0], [-10, 15, -10, 15][i], 5)
})

// ---- Kịch bản mẫu: mỗi hội viên "TEST ..." đại diện một trường hợp để chỉnh giao diện ----
let scenarioNo = 0
function addScenario(name: string, branch: string, extra: Partial<Member> = {}): Member {
  scenarioNo += 1
  const m: Member = {
    id: `ms${scenarioNo}`, code: `HV9${String(scenarioNo).padStart(3, '0')}`, name: `TEST ${name}`, phone: `0988${String(100000 + scenarioNo * 137).slice(0, 6)}`,
    email: `test${scenarioNo}@example.com`, dob: '1995-05-20', gender: scenarioNo % 2 ? 'male' : 'female', status: 'active', branch_id: branch, avatar_url: null,
    created_at: new Date(Date.now() - (30 + scenarioNo * 5) * DAY).toISOString(), ...extra,
  }
  members.push(m)
  return m
}
const Q7 = 'b-q7'
const pid = (br: string, key: string) => PKG_ID[br][key]
const startFor = (days: number, endInDays: number) => endInDays - days
addScenario('Chưa có hợp đồng', Q7)
addScenario('Member còn hạn dài', Q7, { face_id: 'FACE-0001' })
seedContract(`ms2`, pid(Q7, 'm3'), 'active', 1990000, startFor(120, 110))
addScenario('Sắp hết hạn 2 ngày', Q7)
seedContract('ms3', pid(Q7, 'm1'), 'active', 700000, startFor(30, 2))
addScenario('Hết hạn hôm nay', Q7)
seedContract('ms4', pid(Q7, 'm1'), 'active', 700000, startFor(30, 0))
addScenario('Đã hết hạn', Q7)
seedContract('ms5', pid(Q7, 'm1'), 'expired', 700000, -50)
addScenario('Đang bảo lưu', Q7)
seedContract('ms6', pid(Q7, 'm3'), 'frozen', 1990000, -40)
addScenario('Chờ ký (nháp)', Q7)
seedContract('ms7', pid(Q7, 'm1'), 'draft', 0, null)
addScenario('Đã ký, chưa kích hoạt', Q7)
seedContract('ms8', pid(Q7, 'm6'), 'signed', 1000000, null)
addScenario('Hợp đồng đã hủy', Q7)
seedContract('ms9', pid(Q7, 'm1'), 'cancelled', 0, -20)
addScenario('Nợ một phần', Q7)
seedContract('ms10', pid(Q7, 'm6'), 'active', 1500000, -20)
addScenario('Nợ toàn bộ', Q7)
seedContract('ms11', pid(Q7, 'm3'), 'active', 0, -5)
addScenario('Đã thu đủ', Q7)
seedContract('ms12', pid(Q7, 'm12'), 'active', 6590000, -60)
addScenario('Thanh toán chờ xác nhận', Q7)
{
  const c = seedContract('ms13', pid(Q7, 'm1'), 'signed', 700000, null)
  const pay = payments.find((x) => x.contract_id === c.id)
  if (pay) { pay.status = 'pending'; pay.method = 'vietqr'; pay.confirmed_at = null; pay.ref = 'GDTEST0013'; recalc(c) }
}
addScenario('Yêu cầu hoàn tiền', Q7)
{
  const c = seedContract('ms14', pid(Q7, 'm1'), 'active', 700000, -10)
  const pay = payments.find((x) => x.contract_id === c.id)
  if (pay) { pay.refund_requested = true; pay.method = 'transfer'; pay.ref = 'GDTEST0014' }
}
addScenario('Gói ECO vào trước 14h', Q7)
seedContract('ms15', pid(Q7, 'e3'), 'active', 1100000, -15)
addScenario('PT 1:1 còn nhiều buổi', Q7)
seedContract('ms16', pid(Q7, 'm3'), 'active', 1990000, -30)
seedPt(memberOf('ms16'), pid(Q7, 'pt30'), 60, 24)
addScenario('PT 1:1 hết buổi', Q7)
seedContract('ms17', pid(Q7, 'm3'), 'active', 1990000, -30)
seedPt(memberOf('ms17'), pid(Q7, 'pt10'), 40, 0)
addScenario('PT hết hạn, còn HSD', Q7)
seedContract('ms18', pid(Q7, 'm3'), 'active', 1990000, -30)
seedPt(memberOf('ms18'), pid(Q7, 'pt10'), -15, 6).status = 'expired'
addScenario('PT quá HSD', Q7)
seedContract('ms19', pid(Q7, 'm1'), 'active', 700000, -10)
seedPt(memberOf('ms19'), pid(Q7, 'pt10'), -130, 4).status = 'expired'
addScenario('PT nhóm', Q7)
seedContract('ms20', pid(Q7, 'm3'), 'active', 1990000, -30)
seedPt(memberOf('ms20'), pid(Q7, 'grp20'), 45, 14)
addScenario('PT 60 buổi (HSD +6 tháng)', Q7)
seedContract('ms21', pid(Q7, 'm6'), 'active', 3990000, -100)
seedPt(memberOf('ms21'), pid(Q7, 'pt60'), -100, 33)
addScenario('Có PT nhưng member hết hạn', Q7)
seedContract('ms22', pid(Q7, 'm1'), 'expired', 700000, -50)
seedPt(memberOf('ms22'), pid(Q7, 'pt10'), 20, 7)
addScenario('Mua PT kèm member tặng', Q7)
{
  const c = seedPt(memberOf('ms23'), pid(Q7, 'pt20'), 90, 18)
  const child = seedContract('ms23', pid(Q7, 'b2'), 'active', 0, -1)
  child.bundle_of_id = c.id
  child.end_date = day(60 - 1)
}
addScenario('Gia hạn hợp đồng', Q7)
{
  const old = seedContract('ms24', pid(Q7, 'm1'), 'expired', 700000, -60)
  const nw = seedContract('ms24', pid(Q7, 'm3'), 'active', 1990000, -10)
  nw.renewed_from_id = old.id
}
addScenario('Không email, không SĐT hợp lệ', Q7, { email: null, phone: '0900000000' })
seedContract('ms25', pid(Q7, 'm1'), 'active', 700000, -5)
addScenario('Khách chi nhánh Nhà Bè', 'b-nb')
seedContract('ms26', pid('b-nb', 'm3'), 'active', 1990000, -30)
addScenario('Khách chi nhánh Quận 2', 'b-q2')
seedContract('ms27', pid('b-q2', 'm1'), 'expired', 700000, -45)
addScenario('Nguyễn Thị Kim Ngọc Bảo Trân', Q7)
seedContract('ms28', pid(Q7, 'm12'), 'active', 3000000, -200)
addScenario('Mới đăng ký, chưa bắt đầu', Q7, { created_at: iso(-1) })
seedContract('ms29', pid(Q7, 'm1'), 'active', 700000, 2)
const pendingSeed = payments.filter((p) => p.status === 'confirmed' && p.method === 'vietqr').slice(0, 3)
pendingSeed.forEach((p) => {
  p.status = 'pending'
  p.confirmed_at = null
  recalc(contracts.find((x) => x.id === p.contract_id) as Contract)
})
const VIEW_ONLY_MSG = 'Tài khoản quản trị chỉ xem thống kê, không thực hiện check-in.'
const REASONS: CheckinItem['reason'][] = ['EXPIRED', 'NO_ACTIVE_CONTRACT', 'FROZEN', 'WRONG_BRANCH', 'NO_SESSIONS']
for (let k = 0; k < 90; k++) {
  const m = members[(k * 11) % 60]
  const at = Date.now() - (1 + Math.floor(k / 6)) * DAY - rand(10 * 3600000)
  const denied = k % 9 === 4
  checkins.push({
    id: nid('ci'), member: { id: m.id, code: m.code, name: m.name }, result: denied ? 'denied' : 'allowed', reason: denied ? REASONS[k % REASONS.length] : null,
    created_at: new Date(at).toISOString(), checked_out_at: denied ? null : new Date(at + (40 + rand(50)) * 60000).toISOString(), branch_id: m.branch_id, direction: 'in',
  })
}
checkins.sort((a, b) => b.created_at.localeCompare(a.created_at))
const ACTIONS = ['contracts.create', 'contracts.sign', 'contracts.activate', 'payments.create', 'payments.confirm', 'members.update', 'checkins.override', 'shifts.open', 'shifts.close', 'contracts.cancel']
for (let k = 0; k < 40; k++) {
  const who = ['letan@gymhub.vn', 'quanly@gymhub.vn', 'admin@gymhub.vn'][k % 3]
  log(who, ACTIONS[k % ACTIONS.length], `HD${String(10 + k).padStart(5, '0')}`, k % 11 === 5 ? 'DENY' : 'ALLOW', (k + 1) * 5400000 + rand(3600000))
}
audit.sort((a, b) => b.created_at.localeCompare(a.created_at))

const sessions: SessionRow[] = [
  { id: 's1', user_agent: 'Chrome trên Windows', ip: '127.0.0.1', created_at: iso(-1), last_used_at: iso(0), current: true },
  { id: 's2', user_agent: 'Safari trên iPhone', ip: '10.0.0.8', created_at: iso(-3), last_used_at: iso(-2) },
]

const RT = 'gymhub_mock_rt'
const WORK_PTS: [string, string, number][] = [['u-pt1', 'Vũ Bảo Khánh', 80e6], ['u-pt2', 'Ngô Thị Huyền Trang', 60e6], ['u-pt3', 'Thịnh', 50e6]]
const workTargets: Record<string, number> = {}
const OUT = 'gymhub_mock_out'
const getRt = () => {
  try {
    return sessionStorage.getItem(RT) ?? (sessionStorage.getItem(OUT) ? null : 'admin@gymhub.vn')
  } catch {
    return 'admin@gymhub.vn'
  }
}
const setRt = (v: string | null) => {
  try {
    if (v) sessionStorage.setItem(RT, v)
    else sessionStorage.removeItem(RT)
  } catch {
    /* ignore */
  }
}

function fail(config: InternalAxiosRequestConfig, status: number, code: string, message: string): never {
  const response = { data: { error: { code, message } }, status, statusText: '', headers: {}, config }
  throw new AxiosError(message, 'ERR_BAD_REQUEST', config, null, response)
}

const pdfBlob = (c: Contract) =>
  new Blob([`%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 100]>>endobj\ntrailer<</Root 1 0 R>>\n% ${c.code}`], { type: 'application/pdf' })

const MOCK_NAMES: [string, string][] = [
  ['Cao Trần Nguyên Tiên', '0901000001'], ['Đỗ Ngọc Anh Thư', '0901000002'], ['Lê Thị Mỹ Tiên', '0901000003'], ['Trần Thị Thuỳ Anh', '0901000004'],
  ['Nguyễn Ngọc Ánh', '0901000005'], ['Nguyễn Uyển Hạ Vy', '0901000006'], ['Nguyễn Khánh Phương', '0901000007'], ['Nguyễn Thị Diệu Thanh', '0901000008'], ['Phan Ngọc Trâm', '0901000009'],
]
const MOCK_TITLES = ['Core + Cardio', 'Mông + Đùi + Tổng hợp', 'Lưng + Vai + Tay sau']

function mockPtGroupContract(k: number, category = 'pt_group') {
  const [name, phone] = MOCK_NAMES[k]
  return {
    id: category === 'pt_group' ? `pg-${k}` : `po-${category}-${k}`, code: `HD26${phone.slice(-3)}`, member_id: `m-${phone}`, branch_id: 'b1', status: k === 7 ? 'expired' : 'active', sessions_total: 12, sessions_left: 4 + k, start_date: '2026-09-01', end_date: k === 7 ? '2026-11-10' : '2027-02-28',
    total_amount: 3600000, discount: 0, paid_amount: k % 3 === 0 ? 2000000 : 3600000, debt_amount: k % 3 === 0 ? 1600000 : 0, usage_deadline: null,
    member: { id: `m-${phone}`, code: `HV0${300 + k}`, name, phone, email: k % 3 === 2 ? null : `hv${300 + k}@gmail.com` },
    package: { id: 'pk-g', name: category === 'pt_group' ? 'PT NHÓM 12 BUỔI' : 'PT 1 KÈM 1 - 10 BUỔI', type: 'sessions', category },
    payments: [{ id: `pay-${k}`, created_at: '2026-09-01T09:00:00.000Z', method: 'cash', status: 'confirmed', amount: k % 3 === 0 ? 2000000 : 3600000 }],
  }
}

function mockGroupWeek(from: string, to: string) {
  const pad2 = (n: number) => String(n).padStart(2, '0')
  const classes: { id: string; title: string; start_at: string; end_at: string; capacity: number; registered: number; status: string; [k: string]: unknown }[] = []
  const regs: Record<string, unknown>[] = []
  if (!from || !to) return { classes, regs }
  const now = Date.now()
  const trainer = { id: 'tr-1', name: 'Nguyễn Phú Thịnh' }
  let i = 0
  for (let d = new Date(`${from}T12:00:00`); d <= new Date(`${to}T12:00:00`); d.setDate(d.getDate() + 1)) {
    const wd = d.getDay()
    if (wd === 0) continue
    const date = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
    for (const [slot, startH] of [['06:30', 6.5], ['20:00', 20]] as [string, number][]) {
      i += 1
      if ((wd + startH) % 4 === 0) continue
      const start = new Date(`${date}T${slot}:00`)
      const end = new Date(start.getTime() + 75 * 60000)
      const n = (i * 7 + wd) % 4
      const members = Array.from({ length: n }, (_, k) => MOCK_NAMES[(i + k * 2) % MOCK_NAMES.length])
      const id = `gc-${date}-${slot}`
      const done = end.getTime() < now
      const cls = { id, branch_id: 'b1', title: MOCK_TITLES[(i + wd) % 3], muscle_group: null, trainer, start_at: start.toISOString(), end_at: end.toISOString(), capacity: 3, registered: n, status: done ? 'completed' : 'scheduled', completed_at: null }
      classes.push(cls)
      members.forEach(([name, phone], k) => regs.push({
        id: `${id}-${k}`, member_id: `m-${phone}`, name, phone, email: `${name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/đ/g, 'd').replace(/\s+/g, '.')}@${['gmail.com', 'yahoo.com.vn', 'outlook.com'][k % 3]}`, status: done ? (k === 0 && i % 5 === 0 ? 'absent' : 'attended') : 'booked',
        deducted: true, contract_code: `HD26${phone.slice(-3)}`, sessions_left: 4 + ((i + k) % 8), created_at: new Date(start.getTime() - (20 + ((i * 7 + k * 3) % 40)) * 3600_000 - ((i * 13 + k * 5) % 50) * 60_000).toISOString(), cancel_count: (i + k) % 6 === 0 ? 1 : 0,
        class: { id, title: cls.title, muscle_group: null, start_at: cls.start_at, end_at: cls.end_at, status: cls.status, trainer },
      }))
    }
  }
  return { classes, regs }
}

export const mockAdapter: AxiosAdapter = async (config) => {
  await new Promise((r) => setTimeout(r, 150))
  const url = (config.url ?? '').split('?')[0]
  const method = (config.method ?? 'get').toLowerCase()
  const body = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : (config.data ?? {})
  const params = (config.params ?? {}) as Record<string, string | number | undefined>
  const ok = (data: unknown, extra: object = {}) => ({ data: { data, ...extra }, status: 200, statusText: 'OK', headers: {}, config })
  if (url === '/contracts/drive-config') {
    if (method === 'put') { const b = body as { url: string; folder: string }; contractDriveCfg.url = b.url; contractDriveCfg.folder_id = b.folder; }
    return ok(contractDriveCfg)
  }
  if (url === '/contracts/drive-script') return ok({ code: "const SECRET = 'mock';" })
  if (/^\/contracts\/[^/]+\/file$/.test(url)) return ok({ stored: true, drive_configured: !!contractDriveCfg.url, drive_url: contractDriveCfg.url ? 'https://drive.google.com/file/d/mock/view' : null, drive_error: null, at: new Date().toISOString() })
  if (/^\/contracts\/[^/]+\/file\/retry$/.test(url)) return ok({ drive_url: 'https://drive.google.com/file/d/mock/view', drive_error: null })
  if (url === '/contracts/terms-url') {
    if (method === 'put') { mockTermsUrl = String((body as { url?: string })?.url ?? ''); mockTermsText = String((body as { text?: string })?.text ?? ''); return ok({ url: mockTermsUrl, text: mockTermsText }) }
    return ok({ url: mockTermsUrl, text: mockTermsText })
  }

  if (url === '/auth/login' && method === 'post') {
    const u = users[body.email]
    if (!u || u.pw !== body.password) fail(config, 401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng')
    try { sessionStorage.removeItem(OUT) } catch { /* ignore */ }
    setRt(body.email)
    return ok({ access_token: 'mock-' + Date.now(), user: { id: u.me.id, email: u.me.email, name: u.me.name } })
  }
  if (url === '/auth/renew' && method === 'post') {
    if (!getRt()) fail(config, 401, 'TOKEN_INVALID', 'Phiên đã hết hạn')
    return ok({ access_token: 'mock-' + Date.now() })
  }
  if (url === '/auth/logout') {
    try { sessionStorage.setItem(OUT, '1') } catch { /* ignore */ }
    setRt(null)
    return ok(null)
  }
  if (url === '/auth/forgot-password') return ok({ sent: true })
  if (url === '/auth/reset-password') {
    if (!body.token || body.token === 'bad') fail(config, 400, 'TOKEN_INVALID', 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn')
    return ok({ reset: true })
  }

  if (url === '/public/classes' && method === 'get') {
    const mon = new Date(); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7))
    const iso = (d: Date) => d.toISOString().slice(0, 10)
    const day = (n: number) => { const d = new Date(mon); d.setDate(d.getDate() + n); return iso(d) }
    const mk = (n: number, st: string, en: string, g: string, left: number) => ({ id: `c${n}${st}`, date: day(n), start: st, end: en, muscle_group: g, capacity: 3, left })
    return ok({ branch: { code: 'q7', name: 'Chi nhánh Quận 7' }, sessions: [mk(1, '06:30', '07:45', 'Core + Cardio', 3), mk(1, '20:00', '21:15', 'Mông + Đùi + Tổng hợp', 1), mk(2, '06:30', '07:45', 'Lưng + Vai + Tay sau', 0), mk(2, '20:00', '21:15', 'Core + Cardio', 2), mk(3, '20:00', '21:15', 'Mông + Đùi + Tổng hợp', 3), mk(5, '06:30', '07:45', 'Lưng + Vai + Tay sau', 3)], max_pick: 5, week: { from: day(0), to: day(6) }, now: new Date().toISOString() })
  }
  if (url === '/public/member' && method === 'get') return ok(String(params.phone).replace(/\D/g, '').endsWith('906682737') ? { found: true, name: 'Nguyễn Thị Hải Linh', email: 'ha***@gmail.com' } : { found: false })
  if (url === '/public/book' && method === 'post') return ok({ name: 'Nguyễn Thị Hải Linh', booked: (body.class_ids as string[]).map((id) => ({ class_id: id, date: '2026-11-18', start: '20:00', end: '21:15', muscle_group: 'Core + Cardio' })) })
  const rt = getRt()
  const auth = config.headers?.get?.('Authorization')
  if (!rt || !auth) fail(config, 401, 'TOKEN_INVALID', 'Chưa đăng nhập')
  const rec = users[rt as string]
  const me = rec.me
  const isSuper = me.roles.includes('super_admin')
  const need = (p: string) => {
    if (!isSuper && !me.permissions.includes(p)) {
      log(me.email, p, url, 'DENY')
      fail(config, 403, 'FORBIDDEN', 'Không đủ quyền')
    }
  }
  const branchFilter = String(params.branch_id ?? config.headers?.get?.('X-Branch-Id') ?? '')
  const page = Number(params.page ?? 1)
  const limit = Number(params.limit ?? 10)
  const paged = <T>(rows: T[]) => ok(rows.slice((page - 1) * limit, page * limit), { meta: { page, limit, total: rows.length } })
  const myBranch = (id: string) => me.branches.some((b) => b.id === id) && (!branchFilter || branchFilter === id)

  if (url === '/me') return ok({ ...me, stats_locked: !!statsPass[me.id] })
  if (url === '/me/stats-passcode/verify' && method === 'post') {
    if (statsPass[me.id] !== (body as { passcode: string }).passcode) fail(config, 400, 'PASSCODE_WRONG', 'Passcode không đúng')
    return ok({ ok: true })
  }
  const spm = url.match(/^\/users\/([^/]+)\/stats-passcode$/)
  if (spm && method === 'put') {
    need('roles.assign')
    const pc = (body as { passcode: string | null }).passcode
    if (pc) statsPass[spm[1]] = pc
    else delete statsPass[spm[1]]
    return ok({ id: spm[1], has_stats_passcode: !!pc })
  }
  const tkq = /^\/contracts\/([^/]+)\/ticket-quote$/.exec(url)
  if (tkq && method === 'get') {
    const c = contracts.find((x) => x.id === tkq[1])
    if (!c) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy hợp đồng')
    return ok(mockTicketQuote(c as Contract, String(params.type), String(params.package_id ?? ''), me.permissions.includes('contracts.approve') || isSuper, String(params.preset ?? '')))
  }
  const tkc = /^\/contracts\/([^/]+)\/tickets$/.exec(url)
  if (tkc && method === 'post') {
    need('contracts.create')
    const c = contracts.find((x) => x.id === tkc[1])
    if (!c) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy hợp đồng')
    const q = mockTicketQuote(c as Contract, String(body.type), String(body.package_id ?? ''), me.permissions.includes('contracts.approve') || isSuper, String(body.preset ?? ''))
    if (body.type === 'freeze' && c!.status !== 'active') fail(config, 409, 'INVALID_STATE', 'Chỉ bảo lưu hợp đồng đang hiệu lực')
    const t: Ticket = {
      id: nid('tk'), contract_id: c!.id, contract_code: c!.code, member_name: c!.member.name, member_code: c!.member.code,
      type: body.type as Ticket['type'], status: q.requires_approval ? 'pending' : 'applied', fee: q.fee, payload: body,
      reason: (body.reason as string) ?? null, requested_by: me.id, requested_by_name: me.name, decided_by: null, decided_by_name: null,
      decided_at: null, created_at: new Date().toISOString(),
    }
    if (t.status === 'applied') mockApplyFreeze(t)
    mockTickets.unshift(t)
    log(me.email, 'ticket.' + t.type, c!.code)
    return { ...ok({ ticket: t, contract: contractOut(c as Contract) }), status: 201 }
  }
  if (url === '/tickets' && method === 'get') {
    need('contracts.read')
    const rows = mockTickets.filter((t) => (!params.status || t.status === params.status))
    return paged(rows)
  }
  const tke = /^\/tickets\/([^/]+)\/email$/.exec(url)
  if (tke && method === 'post') {
    need('contracts.create')
    const t = mockTickets.find((x) => x.id === tke[1])
    if (!t) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy phiếu')
    const k = contracts.find((x) => x.id === t!.contract_id)
    const to = members.find((m) => m.id === k?.member_id)?.email
    if (!to) fail(config, 400, 'NO_EMAIL', 'Khách chưa có email')
    return ok({ sent: true, to })
  }
  const tks = /^\/tickets\/([^/]+)\/(sign|pdf)$/.exec(url)
  if (tks) {
    const t = mockTickets.find((x) => x.id === tks[1])
    if (!t) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy phiếu')
    if (tks[2] === 'pdf' && method === 'get') {
      if (!t!.signed_at) fail(config, 404, 'NOT_FOUND', 'Phiếu chưa ký')
      return { data: new Blob(['%PDF-1.4 mock'], { type: 'application/pdf' }), status: 200, statusText: 'OK', headers: {}, config }
    }
    if (tks[2] === 'sign' && method === 'post') {
      if (t!.signed_at) fail(config, 409, 'ALREADY_SIGNED', 'Phiếu đã ký')
      if (t!.type === 'transfer') {
        const party = (JSON.parse(String(config.data ?? '{}')) as { party?: 'transferor' | 'receiver' }).party
        if (!party) fail(config, 400, 'PARTY_REQUIRED', 'Cần chọn bên ký')
        const done = t!.signed_parties ?? []
        if (done.some((x) => x.party === party)) fail(config, 409, 'ALREADY_SIGNED', 'Bên này đã ký')
        t!.signed_parties = [...done, { party: party!, signed_at: new Date().toISOString() }]
        if (t!.signed_parties.length < 2) return ok({ signed: false, waiting_for: party === 'transferor' ? 'receiver' : 'transferor', emailed: false, to: null })
      }
      const k = contracts.find((x) => x.id === t!.contract_id)
      const to = members.find((m) => m.id === k?.member_id)?.email ?? null
      t!.signed_at = new Date().toISOString()
      if (to) { t!.emailed_at = t!.signed_at; t!.emailed_to = to }
      return ok({ signed: true, emailed: !!to, to })
    }
  }
  const tka = /^\/tickets\/([^/]+)\/(approve|reject)$/.exec(url)
  if (tka && method === 'post') {
    need('contracts.approve')
    const t = mockTickets.find((x) => x.id === tka[1])
    if (!t) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy phiếu')
    if (t!.status !== 'pending') fail(config, 409, 'INVALID_STATE', 'Phiếu đã được xử lý')
    t!.status = tka[2] === 'approve' ? 'applied' : 'rejected'
    t!.decided_by = me.id
    t!.decided_by_name = me.name
    t!.decided_at = new Date().toISOString()
    if (tka[2] === 'approve') mockApplyFreeze(t!)
    if (tka[2] === 'reject') t!.reason = (body.reason as string) ?? t!.reason
    return ok({ ticket: t, contract: contracts.find((x) => x.id === t!.contract_id) ? contractOut(contracts.find((x) => x.id === t!.contract_id) as Contract) : null })
  }

  if (url === '/auth/change-password' && method === 'post') {
    if (body.current !== rec.pw) fail(config, 400, 'INVALID_CREDENTIALS', 'Mật khẩu hiện tại không đúng')
    if (String(body.new ?? '').length < 8) fail(config, 422, 'VALIDATION', 'Mật khẩu mới tối thiểu 8 ký tự')
    rec.pw = body.new
    return ok({ access_token: 'mock-' + Date.now() })
  }
  if (url === '/auth/sessions' && method === 'get') return ok(sessions)
  const sm = url.match(/^\/auth\/sessions\/(.+)$/)
  if (sm && method === 'delete') {
    const i = sessions.findIndex((s) => s.id === sm[1])
    if (i >= 0) sessions.splice(i, 1)
    return ok(null)
  }

  if (url === '/members' && method === 'get') {
    const q = String(params.q ?? '').toLowerCase()
    let rows = members.filter((m) => me.branches.some((b) => b.id === m.branch_id))
    if (branchFilter) rows = rows.filter((m) => m.branch_id === branchFilter)
    if (params.status) rows = rows.filter((m) => m.status === params.status)
    if (q) rows = rows.filter((m) => m.name.toLowerCase().includes(q) || m.phone.includes(q) || m.code.toLowerCase().includes(q))
    return paged(rows.map(memberOut))
  }
  if (url === '/members' && method === 'post') {
    need('members.create')
    if (members.some((m) => m.phone === body.phone)) fail(config, 409, 'DUPLICATE_PHONE', 'Số điện thoại đã tồn tại')
    if (body.face_id && members.some((m) => m.face_id === body.face_id)) fail(config, 409, 'DUPLICATE_FACE_ID', 'Face ID đã được dùng cho hội viên khác')
    const m: Member = { id: `m${++seq}`, code: `HV${String(seq).padStart(4, '0')}`, avatar_url: null, created_at: new Date().toISOString(), ...body, face_id: body.face_id ?? null }
    members.unshift(m)
    return ok(memberOut(m))
  }
  const pm0 = url.match(/^\/members\/([^/]+)\/photo$/)
  if (pm0) {
    const m = members.find((x) => x.id === pm0[1])
    if (!m) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
    if (method === 'get') {
      need('members.read')
      const ph = photos.get(pm0[1])
      if (!ph) fail(config, 404, 'NOT_FOUND', 'Hội viên chưa có ảnh')
      const bin = atob((ph as { image_base64: string }).image_base64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      return { data: new Blob([bytes], { type: (ph as { content_type: string }).content_type }), status: 200, statusText: 'OK', headers: { 'content-type': (ph as { content_type: string }).content_type }, config }
    }
    need('members.update')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(body.content_type) || !body.image_base64) fail(config, 400, 'INVALID_IMAGE', 'Ảnh không hợp lệ')
    if (String(body.image_base64).length > 400 * 1024) fail(config, 413, 'PHOTO_TOO_LARGE', 'Ảnh quá lớn')
    photos.set(pm0[1], { content_type: body.content_type, image_base64: body.image_base64, version: Date.now() })
    return ok(memberOut(m as Member))
  }
  if (url === '/day-tickets' && method === 'get') {
    need('day_tickets.read')
    const from = String(params.from ?? params.date ?? iso().slice(0, 10))
    const to = String(params.to ?? params.date ?? from)
    const rows = dayTickets.filter((t) => myBranch(t.branch_id) && t.issued_on >= from && t.issued_on <= to).slice().sort((a, b) => b.created_at.localeCompare(a.created_at))
    return ok(rows, { meta: { from, to, count: rows.length, total: rows.reduce((x, t) => x + t.amount, 0), price: 100000 } })
  }
  if (url === '/day-tickets' && method === 'post') {
    need('day_tickets.create')
    const phone = String(body.phone ?? '').replace(/[\s.\-()]/g, '')
    if (!String(body.name ?? '').trim() || !/^(\+?\d{9,15}|\d{4})$/.test(phone) || !['cash', 'transfer', 'card', 'momo'].includes(body.method)) fail(config, 400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ')
    const bid = String(body.branch_id || branchFilter || me.branches[0]?.id)
    if (!me.branches.some((b) => b.id === bid)) fail(config, 403, 'FORBIDDEN', 'Không đủ quyền')
    const mem = members.find((x) => x.phone === phone)
    if (mem && contracts.some((c) => c.member_id === mem.id && c.status === 'active' && (!c.end_date || c.end_date >= iso().slice(0, 10)))) fail(config, 409, 'MEMBER_HAS_CONTRACT', `Số điện thoại thuộc hội viên ${mem.name} đang còn hợp đồng, không bán vé lẻ`)
    if (dayTickets.some((t) => t.phone === phone && (phone.length > 4 || t.name === String(body.name).trim()) && t.issued_on === iso().slice(0, 10) && !t.checked_out_at)) fail(config, 409, 'TICKET_ACTIVE', 'Số điện thoại này đã có vé hôm nay và vẫn đang trong phòng tập')
    const t: DayTicket = { id: nid('dt'), name: String(body.name).trim(), phone, branch_id: bid, issued_on: iso().slice(0, 10), amount: 100000, method: body.method === 'momo' ? 'ewallet' : body.method, payment_id: nid('pay'), payment_status: 'confirmed', checked_out_at: null, created_at: iso(), created_by: me.id, created_by_name: me.name }
    dayTickets.unshift(t)
    log(me.email, 'day_ticket.sold', t.phone)
    return ok(t)
  }
  const dtc = url.match(/^\/day-tickets\/([^/]+)\/checkout$/)
  if (dtc && method === 'post') {
    need('day_tickets.create')
    const t = dayTickets.find((x) => x.id === dtc[1])
    if (!t) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
    if (t!.checked_out_at) fail(config, 409, 'INVALID_STATE', 'Khách đã ra về')
    t!.checked_out_at = iso()
    return ok(t)
  }
  if (url === '/members/inbody/import' && method === 'post') {
    need('inbody.create')
    const rows = (body?.rows ?? []) as { phone: string; measured_on: string; measured_at?: string; weight: number; height: number; body_fat: number; muscle: number }[]
    let imported = 0
    let duplicate = 0
    const unmatched = new Set<string>()
    for (const r of rows) {
      const m = members.find((x) => x.phone.replace(/\D/g, '') === r.phone.replace(/\D/g, ''))
      if (!m) { unmatched.add(r.phone); continue }
      if (inbodyRows.some((x) => x.member_id === m.id && (r.measured_at ? x.measured_at === r.measured_at : x.measured_on === r.measured_on && x.weight === r.weight) && x.source === 'inbody')) { duplicate++; continue }
      inbodyRows.push({ id: nid('ib'), member_id: m.id, measured_on: r.measured_on, measured_at: r.measured_at ?? null, weight: r.weight, height: r.height, body_fat: r.body_fat, muscle: r.muscle, source: 'inbody', note: null, created_by: me.id, created_by_name: me.name, created_at: iso() })
      imported++
    }
    return ok({ imported, duplicate, unmatched: [...unmatched] })
  }
  const ibm = url.match(/^\/members\/([^/]+)\/inbody(?:\/([^/]+))?$/)
  if (ibm) {
    const m = members.find((x) => x.id === ibm[1])
    if (!m || !myBranch((m as Member).branch_id)) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
    if (method === 'get') {
      need('inbody.read')
      return ok(inbodyRows.filter((r) => r.member_id === ibm[1]).sort((a, b) => (b.measured_at ?? b.measured_on).localeCompare(a.measured_at ?? a.measured_on) || b.created_at.localeCompare(a.created_at)))
    }
    if (method === 'post') {
      need('inbody.create')
      const lim: [string, number, number][] = [['weight', 20, 300], ['height', 100, 250], ['body_fat', 1, 70], ['muscle', 5, 150]]
      const bad = lim.some(([k, lo, hi]) => !(typeof body[k] === 'number' && body[k] >= lo && body[k] <= hi))
      if (bad || (body.measured_on && body.measured_on > iso().slice(0, 10))) fail(config, 400, 'VALIDATION_ERROR', 'Chỉ số không hợp lệ')
      const r: InbodyRecord = { id: nid('ib'), member_id: ibm[1], measured_on: body.measured_on ?? iso().slice(0, 10), weight: body.weight, height: body.height, body_fat: body.body_fat, muscle: body.muscle, source: 'manual', note: body.note ?? null, created_by: me.id, created_by_name: me.name, created_at: iso() }
      inbodyRows.push(r)
      log(me.email, 'inbody.created', (m as Member).code)
      return ok(r)
    }
    if (method === 'delete') {
      need('inbody.create')
      const i = inbodyRows.findIndex((r) => r.id === ibm[2] && r.member_id === ibm[1])
      if (i < 0) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
      if (inbodyRows[i].created_by !== me.id && !isSuper && !me.permissions.includes('inbody.delete')) fail(config, 403, 'FORBIDDEN', 'Không đủ quyền')
      inbodyRows.splice(i, 1)
      return ok({ ok: true })
    }
  }
  const mpm = url.match(/^\/members\/([^/]+)\/meal-plans$/)
  if (mpm) {
    const m = members.find((x) => x.id === mpm[1]) as (Member & { gender?: string; dob?: string }) | undefined
    if (!m || !myBranch(m.branch_id)) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
    if (method === 'get') {
      need('mealplan.read')
      const age = m!.dob ? Math.floor((Date.now() - new Date(m!.dob).getTime()) / 31557600000) : null
      const list = mealPlans.filter((p) => p.member_id === m!.id).sort((a, b) => b.created_at.localeCompare(a.created_at))
      return ok(list, { meta: { prefill: { gender: m!.gender === 'male' || m!.gender === 'female' ? m!.gender : null, age } } })
    }
    if (method === 'post') {
      need('mealplan.create')
      if (!body?.inputs || !body?.result || !body?.inbody_id) fail(config, 400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ')
      if (!inbodyRows.some((x) => x.id === body.inbody_id && x.member_id === m!.id)) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
      if (mealPlans.some((p) => p.inbody_id === body.inbody_id)) fail(config, 409, 'PLAN_EXISTS', 'Lần đo này đã có meal plan')
      const r = { id: nid('mp'), member_id: m!.id, inbody_id: body.inbody_id, inputs: body.inputs, result: body.result, created_by_name: me.name, created_at: iso() }
      mealPlans.push(r)
      log(me.email, 'mealplan.created', m!.code)
      return ok({ id: r.id })
    }
  }
  const mpe = url.match(/^\/members\/([^/]+)\/meal-plans\/email$/)
  if (mpe && method === 'post') {
    need('mealplan.read')
    const m = members.find((x) => x.id === mpe[1])
    if (!m?.email) fail(config, 400, 'NO_EMAIL', 'Khách chưa có email')
    return ok({ sent: true, to: m!.email })
  }
  const mpu = url.match(/^\/members\/([^/]+)\/meal-plans\/([^/]+)$/)
  if (mpu && method === 'put') {
    need('mealplan.update')
    const p = mealPlans.find((x) => x.id === mpu[2] && x.member_id === mpu[1])
    if (!p) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
    p!.inputs = body.inputs
    p!.result = body.result
    return ok({ id: p!.id })
  }
  const pe = url.match(/^\/members\/([^/]+)\/pt-eligibility$/)
  if (pe && method === 'get') {
    need('members.read')
    const m = members.find((x) => x.id === pe[1])
    if (!m) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
    return ok(eligibilityOf((m as Member).id))
  }
  const mm = url.match(/^\/members\/(.+)$/)
  if (mm) {
    const m = members.find((x) => x.id === mm[1])
    if (!m) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
    if (method === 'get') return ok(memberOut(m as Member))
    need('members.update')
    if (body.phone && members.some((x) => x.phone === body.phone && x.id !== m?.id)) fail(config, 409, 'DUPLICATE_PHONE', 'Số điện thoại đã tồn tại')
    if (body.face_id && members.some((x) => x.face_id === body.face_id && x.id !== m?.id)) fail(config, 409, 'DUPLICATE_FACE_ID', 'Face ID đã được dùng cho hội viên khác')
    Object.assign(m as Member, body)
    return ok(memberOut(m as Member))
  }

  if (url === '/leads' && method === 'get') {
    need('leads.read')
    const q = String(params.q ?? '').toLowerCase()
    let rows = leads.filter((l) => me.branches.some((b) => b.id === l.branch_id) && (!branchFilter || l.branch_id === branchFilter))
    if (params.status) rows = rows.filter((l) => l.status === params.status)
    if (q) rows = rows.filter((l) => l.name.toLowerCase().includes(q) || l.phone.includes(q))
    return paged(rows)
  }
  if (url === '/leads' && method === 'post') {
    need('leads.create')
    const now = new Date().toISOString()
    const l: Lead = { id: nid('ld'), email: null, source: null, interest: null, note: null, assigned_to: null, trial_at: null, member_id: null, ...body, status: 'new', created_at: now, updated_at: now }
    leads.unshift(l)
    return ok(l)
  }
  const lm = url.match(/^\/leads\/([^/]+)(?:\/(status|convert))?$/)
  if (lm) {
    const l = leads.find((x) => x.id === lm[1])
    if (!l) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
    need('leads.update')
    const cur = l as Lead
    if (lm[2] === 'convert') {
      if (cur.status === 'converted') fail(config, 409, 'ALREADY_CONVERTED', 'Khách đã được chuyển')
      if (members.some((m) => m.phone === cur.phone)) fail(config, 409, 'DUPLICATE_PHONE', 'Số điện thoại đã tồn tại')
      const m: Member = { id: `m${++seq}`, code: `HV${String(seq).padStart(4, '0')}`, name: cur.name, phone: cur.phone, email: cur.email, gender: null, dob: null, status: 'active', branch_id: cur.branch_id, avatar_url: null, face_id: null, created_at: new Date().toISOString() }
      members.unshift(m)
      Object.assign(cur, { status: 'converted', member_id: m.id })
      return ok({ lead: cur, member: m })
    }
    if (lm[2] === 'status') {
      if (cur.status === 'converted') fail(config, 409, 'ALREADY_CONVERTED', 'Khách đã được chuyển')
      cur.status = body.status
    } else Object.assign(cur, body)
    return ok(cur)
  }
  if (url === '/reports/expiring' && method === 'get') {
    need('reports.view')
    const days = Number(params.days ?? 7)
    const rows = members
      .filter((m) => me.branches.some((b) => b.id === m.branch_id) && (!branchFilter || m.branch_id === branchFilter))
      .map((m) => ({ m, c: m.current_contract }))
      .filter((x) => x.c && x.c.status === 'active' && x.c.end_date)
      .map((x) => ({ member_id: x.m.id, member_code: x.m.code, name: x.m.name, phone: x.m.phone, package_name: x.c!.package_name, end_date: x.c!.end_date as string, days_left: Math.round((Date.parse(x.c!.end_date as string) - Date.parse(day())) / DAY), branch: branches.find((b) => b.id === x.m.branch_id)! }))
      .filter((r) => r.days_left >= 0 && r.days_left <= days)
      .sort((a, b) => a.days_left - b.days_left)
    return ok(rows)
  }
  if (url === '/pt/trainers' && method === 'get') return ok(ptTrainers)
  const ptc = url.match(/^\/pt-app\/clients\/([^/]+)\/(inbody|meal-plans)(?:\/([^/]+))?$/)
  if (ptc) {
    const [, cid, kind, sub] = ptc
    if (!['pm1', 'pm2', 'pm3'].includes(cid)) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
    if (!inbodyRows.some((r) => r.member_id === cid)) {
      const mk = (d: string, w: number, bf: number, mu: number): InbodyRecord => ({ id: nid('ib'), member_id: cid, measured_on: d, weight: w, height: 172, body_fat: bf, muscle: mu, source: 'manual', note: null, created_by: me.id, created_by_name: me.name, created_at: d + 'T08:00:00.000Z' })
      inbodyRows.push(mk('2026-11-05', 78.5, 24.2, 32.1), mk('2026-11-26', 76.8, 22.9, 32.8))
    }
    if (kind === 'inbody' && method === 'get') {
      const rows = inbodyRows.filter((r) => r.member_id === cid).sort((x, y) => y.measured_on.localeCompare(x.measured_on))
      return ok(rows)
    }
    if (kind === 'meal-plans' && method === 'get') {
      return ok(mealPlans.filter((x) => x.member_id === cid).sort((x, y) => y.created_at.localeCompare(x.created_at)), { meta: { prefill: { gender: 'male', age: 30 } } })
    }
    if (kind === 'meal-plans' && method === 'post') {
      if (!body?.inputs || !body?.result || !body?.inbody_id) fail(config, 400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ')
      if (mealPlans.some((x) => x.inbody_id === body.inbody_id)) fail(config, 409, 'PLAN_EXISTS', 'Lần đo này đã có meal plan')
      const r = { id: nid('mp'), member_id: cid, inbody_id: body.inbody_id, inputs: body.inputs, result: body.result, created_by_name: me.name, created_at: iso() }
      mealPlans.push(r)
      return ok({ id: r.id })
    }
    if (kind === 'meal-plans' && sub && method === 'put') {
      const x = mealPlans.find((y) => y.id === sub && y.member_id === cid)
      if (!x) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
      x!.inputs = body.inputs
      x!.result = body.result
      return ok({ id: x!.id })
    }
  }
  if (url.startsWith('/pt-app/') && method === 'get') {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0)
    const at = (off: number, h: number, m = 0) => { const x = new Date(d0.getTime() + off * DAY); x.setHours(h, m, 0, 0); return x.toISOString() }
    const people = [{ id: 'pm1', code: 'HV0001', name: 'Trần Văn Cường', phone: '0910000000', face_id: '2612-0001', has_photo: true, photo_version: 1 }, { id: 'pm2', code: 'HV0002', name: 'Huỳnh Thị Huy', phone: '0910913577', face_id: null, has_photo: false, photo_version: null }, { id: 'pm3', code: 'HV0007', name: 'Bùi Minh An', phone: '0915481462', face_id: '2611-0007', has_photo: true, photo_version: 1 }]
    const ptPhoto = url.match(/^\/pt-app\/members\/([^/]+)\/photo$/)
    if (ptPhoto) {
      const c = ptPhoto[1] === 'pm1' ? '#3b82f6' : '#10b981'
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="${c}"/><circle cx="100" cy="78" r="38" fill="#fff"/><ellipse cx="100" cy="175" rx="62" ry="48" fill="#fff"/></svg>`
      return { data: new Blob([svg], { type: 'image/svg+xml' }), status: 200, statusText: 'OK', headers: { 'content-type': 'image/svg+xml' }, config }
    }
    if (url === '/pt-app/contracts') return ok(people.map((m, i) => ({ id: `pc${i}`, code: `HD0010${i}`, status: 'active', member: m, package_name: i === 2 ? 'PT 1:2 - 10b' : 'PT 1:1 - 10b', category: i === 2 ? 'pt_1on2' : 'pt_1on1', sessions_total: 10, sessions_left: 5 + i, start_date: at(-20, 0).slice(0, 10), end_date: at(40, 0).slice(0, 10), total_amount: 5000000, paid_amount: 5000000, last_active: at(-2, 8), off_track: false })))
    if (url === '/pt-app/schedule') return ok([
      { id: 'ps1', start_at: at(0, 7), end_at: at(0, 8), status: 'scheduled', note: null, kind: 'pt_1on1', member: people[0], contract_code: 'HD00100', sessions_left: 5, package_name: 'PT 1:1 - 10b' },
      { id: 'ps2', start_at: at(0, 9, 30), end_at: at(0, 10, 30), status: 'scheduled', note: null, kind: 'pt_1on1', member: null, contract_code: null, sessions_left: null },
      { id: 'ps3', start_at: at(0, 18), end_at: at(0, 19), status: 'scheduled', note: null, kind: 'pt_1on1', member: people[1], contract_code: 'HD00101', sessions_left: 6, package_name: 'PT 1:1 - 10b' },
    ])
    if (url === '/pt-app/off') return ok([])
    if (url === '/pt-app/classes/trainers') return ok([{ id: 'pt1', name: 'PT Thịnh' }, { id: 'pt9', name: 'PT Khánh' }])
    if (/^\/pt-app\/classes\/[^/]+\/trainer$/.test(url) && String(config.method).toLowerCase() === 'post') return ok({})
    if (/^\/pt\/classes\/[^/]+\/complete$/.test(url) && String(config.method).toLowerCase() === 'post') return ok({})
    if (url === '/pt-app/classes') return ok([
      { id: 'pcl1', title: 'PT nhóm', muscle_group: 'Ngực', trainer: { id: 'pt1', name: 'PT Thịnh' }, mine: true, start_at: at(-2, 6, 30), end_at: at(-2, 7, 30), capacity: 3, status: 'scheduled', registered: 1, registrations: people.slice(0, 1).map((m, i) => ({ id: `pr${i}`, name: m.name, phone: m.phone, status: 'registered', member_id: m.id, has_photo: true, photo_version: 1, sessions_used: 3 + i * 2, sessions_total: 10 })) },
      { id: 'pcl2', title: 'PT nhóm', muscle_group: 'Chân', trainer: { id: 'pt1', name: 'PT Thịnh' }, mine: true, start_at: at(-2, 20, 0), end_at: at(-2, 21, 0), capacity: 3, status: 'scheduled', registered: 2, registrations: people.slice(0, 2).map((m, i) => ({ id: `pr${i}`, name: m.name, phone: m.phone, status: 'registered', member_id: m.id, has_photo: true, photo_version: 1, sessions_used: 3 + i * 2, sessions_total: 10 })) },
      { id: 'pcl3', title: 'PT nhóm', muscle_group: 'Ngực', trainer: { id: 'pt1', name: 'PT Thịnh' }, mine: false, start_at: at(-1, 6, 30), end_at: at(-1, 7, 30), capacity: 3, status: 'scheduled', registered: 3, registrations: people.slice(0, 3).map((m, i) => ({ id: `pr${i}`, name: m.name, phone: m.phone, status: 'registered', member_id: m.id, has_photo: true, photo_version: 1, sessions_used: 3 + i * 2, sessions_total: 10 })) },
      { id: 'pcl4', title: 'PT nhóm', muscle_group: 'Chân', trainer: { id: 'pt1', name: 'PT Thịnh' }, mine: false, start_at: at(-1, 20, 0), end_at: at(-1, 21, 0), capacity: 3, status: 'scheduled', registered: 0, registrations: [] },
      { id: 'pcl5', title: 'PT nhóm', muscle_group: 'Ngực', trainer: { id: 'pt1', name: 'PT Thịnh' }, mine: true, start_at: at(0, 6, 30), end_at: at(0, 7, 30), capacity: 3, status: 'scheduled', registered: 1, registrations: people.slice(0, 1).map((m, i) => ({ id: `pr${i}`, name: m.name, phone: m.phone, status: 'registered', member_id: m.id, has_photo: true, photo_version: 1, sessions_used: 3 + i * 2, sessions_total: 10 })) },
      { id: 'pcl6', title: 'PT nhóm', muscle_group: 'Chân', trainer: { id: 'pt1', name: 'PT Thịnh' }, mine: true, start_at: at(0, 20, 0), end_at: at(0, 21, 0), capacity: 3, status: 'scheduled', registered: 2, registrations: people.slice(0, 2).map((m, i) => ({ id: `pr${i}`, name: m.name, phone: m.phone, status: 'registered', member_id: m.id, has_photo: true, photo_version: 1, sessions_used: 3 + i * 2, sessions_total: 10 })) },
      { id: 'pcl7', title: 'PT nhóm', muscle_group: 'Ngực', trainer: null, mine: false, start_at: at(1, 6, 30), end_at: at(1, 7, 30), capacity: 3, status: 'scheduled', registered: 3, registrations: people.slice(0, 3).map((m, i) => ({ id: `pr${i}`, name: m.name, phone: m.phone, status: 'registered', member_id: m.id, has_photo: true, photo_version: 1, sessions_used: 3 + i * 2, sessions_total: 10 })) },
      { id: 'pcl8', title: 'PT nhóm', muscle_group: 'Chân', trainer: { id: 'pt1', name: 'PT Thịnh' }, mine: false, start_at: at(1, 20, 0), end_at: at(1, 21, 0), capacity: 3, status: 'scheduled', registered: 0, registrations: [] },
      { id: 'pcl9', title: 'PT nhóm', muscle_group: 'Ngực', trainer: { id: 'pt1', name: 'PT Thịnh' }, mine: true, start_at: at(2, 6, 30), end_at: at(2, 7, 30), capacity: 3, status: 'scheduled', registered: 1, registrations: people.slice(0, 1).map((m, i) => ({ id: `pr${i}`, name: m.name, phone: m.phone, status: 'registered', member_id: m.id, has_photo: true, photo_version: 1, sessions_used: 3 + i * 2, sessions_total: 10 })) },
      { id: 'pcl10', title: 'PT nhóm', muscle_group: 'Chân', trainer: { id: 'pt1', name: 'PT Thịnh' }, mine: true, start_at: at(2, 20, 0), end_at: at(2, 21, 0), capacity: 3, status: 'scheduled', registered: 2, registrations: people.slice(0, 2).map((m, i) => ({ id: `pr${i}`, name: m.name, phone: m.phone, status: 'registered', member_id: m.id, has_photo: true, photo_version: 1, sessions_used: 3 + i * 2, sessions_total: 10 })) },
      { id: 'pcl11', title: 'PT nhóm', muscle_group: 'Ngực', trainer: { id: 'pt1', name: 'PT Thịnh' }, mine: false, start_at: at(3, 6, 30), end_at: at(3, 7, 30), capacity: 3, status: 'scheduled', registered: 3, registrations: people.slice(0, 3).map((m, i) => ({ id: `pr${i}`, name: m.name, phone: m.phone, status: 'registered', member_id: m.id, has_photo: true, photo_version: 1, sessions_used: 3 + i * 2, sessions_total: 10 })) },
      { id: 'pcl12', title: 'PT nhóm', muscle_group: 'Chân', trainer: { id: 'pt1', name: 'PT Thịnh' }, mine: false, start_at: at(3, 20, 0), end_at: at(3, 21, 0), capacity: 3, status: 'scheduled', registered: 0, registrations: [] },
      { id: 'pcl13', title: 'PT nhóm', muscle_group: 'Ngực', trainer: { id: 'pt1', name: 'PT Thịnh' }, mine: true, start_at: at(4, 6, 30), end_at: at(4, 7, 30), capacity: 3, status: 'scheduled', registered: 1, registrations: people.slice(0, 1).map((m, i) => ({ id: `pr${i}`, name: m.name, phone: m.phone, status: 'registered', member_id: m.id, has_photo: true, photo_version: 1, sessions_used: 3 + i * 2, sessions_total: 10 })) },
      { id: 'pcl14', title: 'PT nhóm', muscle_group: 'Chân', trainer: { id: 'pt1', name: 'PT Thịnh' }, mine: true, start_at: at(4, 20, 0), end_at: at(4, 21, 0), capacity: 3, status: 'scheduled', registered: 2, registrations: people.slice(0, 2).map((m, i) => ({ id: `pr${i}`, name: m.name, phone: m.phone, status: 'registered', member_id: m.id, has_photo: true, photo_version: 1, sessions_used: 3 + i * 2, sessions_total: 10 })) },
    ])
    if (url === '/pt-app/leads') return ok([
      { id: 'pl1', name: 'Nguyễn Thị Lan', phone: '0987000111', source: 'Facebook', interest: 'PT 1:1 - 20b', status: 'new', note: null, pt_name: 'PT Thịnh', call_response: null, created_at: at(-1, 10) },
      { id: 'pl2', name: 'Lê Hoàng Nam', phone: '0987000222', source: 'Zalo', interest: 'MEMBER 3 THÁNG', status: 'new', note: null, pt_name: 'PT Thịnh', call_response: null, created_at: at(-2, 15) },
    ])
    return ok([])
  }
  if (/^\/pt\/sessions\/[^/]+\/assign$/.test(url) && method === 'post') return ok({ id: url.split('/')[3] })
  if (url === '/pt/sessions' && method === 'get') {
    const f = String(params.from ?? ''), t = String(params.to ?? '')
    return ok(ptSessions.filter((x) => (!f || x.start_at.slice(0, 10) >= f) && (!t || x.start_at.slice(0, 10) <= t)))
  }
  if (url === '/pt/sessions' && method === 'post') {
    need('pt_sessions.create')
    const tr = ptTrainers.find((x) => x.id === body.trainer_id) ?? ptTrainers[0]
    const mem = members.find((x) => x.id === body.member_id)
    const start = new Date(body.start_at)
    const row: PtSession = { id: 'ps' + Date.now(), branch_id: 'b-nb', trainer: tr, member: mem ? { id: mem.id, code: mem.code, name: mem.name, phone: mem.phone } : null, contract_id: null, contract_code: null, sessions_left: null, start_at: start.toISOString(), end_at: new Date(start.getTime() + (body.duration_min ?? 60) * 60000).toISOString(), status: 'scheduled', source: 'manual', note: body.note ?? null, completed_at: null }
    const mc = /^po-(.+)-(\d+)$/.exec(String(body.contract_id ?? ''))
    if (!mem && mc) { const c = mockPtGroupContract(Number(mc[2]), mc[1]); row.member = c.member; row.contract_id = c.id; row.contract_code = c.code; row.sessions_left = c.sessions_left }
    row.id = `ps${Date.now()}-${ptSessions.length}`
    ptSessions.push(row)
    return ok(row)
  }
  const ptm = url.match(/^\/pt\/sessions\/(.+)\/(complete|cancel|assign|no-show)$/)
  if (ptm && method === 'post') {
    const row = ptSessions.find((x) => x.id === ptm[1])
    if (!row) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
    else if (ptm[2] === 'assign') {
      const mem = members.find((x) => x.id === body.member_id)
      const mc = /^po-(.+)-(\d+)$/.exec(String(body.contract_id ?? ''))
      if (mem) row.member = { id: mem.id, code: mem.code, name: mem.name, phone: mem.phone }
      else if (mc) { const c = mockPtGroupContract(Number(mc[2]), mc[1]); row.member = c.member; row.contract_id = c.id; row.contract_code = c.code; row.sessions_left = c.sessions_left }
    }
    else row.status = ptm[2] === 'complete' ? 'completed' : ptm[2] === 'no-show' ? 'no_show' : 'cancelled'
    return ok(row)
  }
  if (/^\/pt\/sessions\/[^/]+\/note$/.test(url) && method === 'patch') { need('pt_sessions.create'); return ok({ id: url.split('/')[3] }) }
  const ptp = url.match(/^\/pt\/sessions\/(.+)$/)
  if (ptp && method === 'patch') {
    const row = ptSessions.find((x) => x.id === ptp[1])
    if (!row) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
    else if (body.start_at) { const d = new Date(row.end_at).getTime() - new Date(row.start_at).getTime(); row.start_at = new Date(body.start_at).toISOString(); row.end_at = new Date(new Date(body.start_at).getTime() + (body.duration_min ? body.duration_min * 60000 : d)).toISOString() }
    return ok(row)
  }
  if (url === '/pt/classes/cancel-counts' && method === 'get') return ok(Object.fromEntries(MOCK_NAMES.map(([, phone], k) => [`m-${phone}`, k % 3])))
  if (url.startsWith('/pt/classes') && method === 'get') {
    const { classes: gc, regs: gr } = mockGroupWeek(String(params.from ?? ''), String(params.to ?? ''))
    if (url.endsWith('/registrations')) return ok(gr)
    if (url.endsWith('/stats')) {
      const live = gc.filter((c) => c.status !== 'cancelled')
      const seats = live.reduce((n, c) => n + c.capacity, 0)
      const cnt = (st: string) => gr.filter((r) => r.status === st).length
      return ok({ classes: { total: live.length, scheduled: live.filter((c) => c.status === 'scheduled').length, completed: live.filter((c) => c.status === 'completed').length, cancelled: 0 }, registrations: { booked: cnt('booked'), attended: cnt('attended'), absent: cnt('absent'), cancelled: cnt('cancelled'), waitlist: 0 }, fill_rate: seats ? Math.round((live.reduce((n, c) => n + c.registered, 0) / seats) * 100) : 0, trainers: [] })
    }
    return ok(gc)
  }
  if (url.startsWith('/pt/classes')) return ok({})
  if (url === '/packages' && method === 'get') {
    let rows = packages
    if (branchFilter) rows = rows.filter((p) => !p.branch_id || p.branch_id === branchFilter)
    if (params.category) rows = rows.filter((p) => p.category === params.category)
    if (params.active !== undefined && params.active !== '') rows = rows.filter((p) => p.active === (String(params.active) === 'true'))
    if (params.q) rows = rows.filter((p) => p.name.toLowerCase().includes(String(params.q).toLowerCase()))
    return paged(rows.map(pkgOut))
  }
  const bundleCheck = (category: string, branch: string | null, bid: unknown) => {
    if (!bid) return
    const bp = packages.find((x) => x.id === bid)
    if (!category.startsWith('pt_') || !bp || bp.category !== 'member' || !bp.active || bp.branch_id !== branch) fail(config, 409, 'INVALID_BUNDLE', 'Gói member đi kèm không hợp lệ')
  }
  if (url === '/packages' && method === 'post') {
    need('packages.create')
    const { bundled_member_package_id, deactivate_replaced, ...rest } = body as Record<string, unknown>
    const category = String(rest.category ?? 'member')
    bundleCheck(category, (rest.branch_id as string) ?? null, bundled_member_package_id)
    const p = { id: `p${++seq}`, ...rest, category, active: rest.active ?? true, replaces_id: (rest.replaces_id as string) ?? null } as unknown as Pkg
    packages.unshift(p)
    if (bundled_member_package_id) bundleIds.set(p.id, String(bundled_member_package_id))
    if (p.replaces_id && deactivate_replaced) {
      const old = packages.find((x) => x.id === p.replaces_id)
      if (old) old.active = false
    }
    return ok(pkgOut(p))
  }
  const pm = url.match(/^\/packages\/(.+)$/)
  if (pm) {
    const p = packages.find((x) => x.id === pm[1]) as Pkg | undefined
    if (!p) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
    if (method === 'get') return ok(pkgOut(p as Pkg))
    need('packages.update')
    if (method === 'delete') {
      if (contracts.some((c) => c.package_id === (p as Pkg).id)) fail(config, 409, 'PACKAGE_IN_USE', 'Gói đã có hợp đồng, không xóa được')
      if ([...bundleIds.values()].includes((p as Pkg).id)) fail(config, 409, 'PACKAGE_IS_BUNDLE', 'Gói đang được gói PT khác gắn kèm, không xóa được')
      packages.splice(packages.indexOf(p as Pkg), 1)
      bundleIds.delete((p as Pkg).id)
      return ok({ id: (p as Pkg).id })
    }
    const { bundled_member_package_id, ...rest } = body as Record<string, unknown>
    const used = contracts.some((c) => c.package_id === (p as Pkg).id)
    if (used && (Object.keys(rest).some((k) => k !== 'active') || bundled_member_package_id !== undefined)) fail(config, 409, 'PACKAGE_IN_USE', 'Gói đã có hợp đồng, không sửa được')
    if (bundled_member_package_id !== undefined) {
      bundleCheck(String(rest.category ?? (p as Pkg).category), (p as Pkg).branch_id, bundled_member_package_id)
      if (bundled_member_package_id) bundleIds.set((p as Pkg).id, String(bundled_member_package_id))
      else bundleIds.delete((p as Pkg).id)
    }
    Object.assign(p as Pkg, rest)
    return ok(pkgOut(p as Pkg))
  }

  /* contracts */
  const ipadStore = (): Record<string, { stage: string; payload: unknown; signature: string | null }> => { try { return JSON.parse(localStorage.getItem('gymhub.mock.ipad') ?? '{}') } catch { return {} } }
  const ipadSave = (o: ReturnType<typeof ipadStore>) => { try { localStorage.setItem('gymhub.mock.ipad', JSON.stringify(o)) } catch { /* ignore */ } }
  if (url === '/ipad/sessions' && method === 'post') {
    const token = `mock${Math.random().toString(36).slice(2)}${Date.now().toString(36)}abcdefghij`
    const o = ipadStore(); o[token] = { stage: 'idle', payload: null, signature: null }; ipadSave(o)
    return ok({ token })
  }
  if (url === '/public/ipad/pair' && method === 'post') {
    const token = `mock${Math.random().toString(36).slice(2)}${Date.now().toString(36)}abcdefghij`
    const o = ipadStore(); o[token] = { stage: 'idle', payload: null, signature: null }; ipadSave(o)
    return ok({ token, code: '123456' })
  }
  if (url === '/ipad/branch' && method === 'get') {
    if (localStorage.getItem('gymhub.mock.ipadPaired') !== '1') return ok({ token: null })
    const o = ipadStore(); if (!o['mock-ipad']) { o['mock-ipad'] = { stage: 'idle', payload: null, signature: null }; ipadSave(o) }
    return ok({ token: 'mock-ipad' })
  }
  if (url === '/ipad/pair' && method === 'post') { try { localStorage.setItem('gymhub.mock.ipadPaired', '1') } catch { /* ignore */ } return ok({ token: 'mock' }) }
  if (url === '/ipad/branch' && method === 'delete') { try { localStorage.removeItem('gymhub.mock.ipadPaired') } catch { /* ignore */ } return ok({ ok: true }) }
  const ipm = /^\/(ipad\/sessions|public\/ipad)\/([^/]+)(\/sign)?$/.exec(url)
  if (ipm) {
    const o = ipadStore(); const sess = o[ipm[2]]
    if (!sess) { fail(config, 404, 'NOT_FOUND', 'Không tìm thấy phiên'); return ok(null) }
    if (ipm[1] === 'ipad/sessions' && method === 'put') { o[ipm[2]] = { stage: body.stage, payload: body.payload ?? null, signature: null }; ipadSave(o); return ok({ stage: body.stage }) }
    if (ipm[1] === 'ipad/sessions' && method === 'get') return ok({ stage: sess.stage, signature: sess.signature })
    if (ipm[1] === 'public/ipad' && !ipm[3] && method === 'get') return ok({ stage: sess.stage, payload: sess.payload, paired: true, code: null })
    if (ipm[1] === 'public/ipad' && ipm[3] && method === 'post') { o[ipm[2]] = { ...sess, stage: 'signed', signature: String(body.signature) }; ipadSave(o); return ok({ stage: 'signed' }) }
  }
  if (url === '/pt/off' && method === 'get') return ok(mockOffs.filter((o) => o.date >= String(params.from) && o.date <= String(params.to)))
  if (url === '/pt/off' && method === 'put') {
    const i = mockOffs.findIndex((o) => o.trainer_id === body.trainer_id && o.date === body.date)
    if (body.off && i < 0) mockOffs.push({ trainer_id: body.trainer_id, date: body.date })
    if (!body.off && i >= 0) mockOffs.splice(i, 1)
    return ok({ ...body })
  }
  const mmem = /^\/members\/m-(\d+)$/.exec(url)
  if (mmem && method === 'get') {
    const k = MOCK_NAMES.findIndex(([, ph]) => ph === mmem[1])
    if (k >= 0) { const c = mockPtGroupContract(k); return ok({ ...c.member, gender: 'female', dob: null, status: 'active', branch_id: 'b-q7', avatar_url: null, created_at: '2026-09-01T00:00:00.000Z', branch: branches[0], current_contract: null, pt_contract: null }) }
  }
  const mcd = /^\/contracts\/(?:pg-(\d+)|po-(.+)-(\d+))$/.exec(url)
  if (mcd && method === 'get') return ok(mcd[1] !== undefined ? mockPtGroupContract(Number(mcd[1])) : mockPtGroupContract(Number(mcd[3]), mcd[2]))
  if (url === '/contracts' && method === 'get') {
    need('contracts.read')
    if (params.category === 'pt_1on1' || params.category === 'pt_1on2') {
      const list = MOCK_NAMES.slice(0, 9).map((_, k) => ({ ...mockPtGroupContract(k, String(params.category)), pt: { id: ptTrainers[k % 3].id, name: ptTrainers[k % 3].name } }))
      return paged((params.pt_user_id ? list.filter((c) => c.pt.id === params.pt_user_id) : list) as never)
    }
    if (params.category === 'pt_group') return paged(MOCK_NAMES.map((_, k) => mockPtGroupContract(k)) as never)
    const q = String(params.q ?? '').toLowerCase()
    let rows = contracts.filter((c) => myBranch(c.branch_id))
    if (params.member_id) rows = rows.filter((c) => c.member_id === params.member_id)
    if (params.status) rows = rows.filter((c) => c.status === params.status)
    if (String(params.has_debt) === 'true') rows = rows.filter((c) => c.debt_amount > 0)
    if (params.expiring_within_days) {
      const lim = day(Number(params.expiring_within_days))
      rows = rows.filter((c) => c.status === 'active' && c.end_date && c.end_date <= lim && c.end_date >= day(0))
    }
    if (q) rows = rows.filter((c) => c.code.toLowerCase().includes(q) || c.member.name.toLowerCase().includes(q) || c.member.phone.includes(q))
    return paged(rows.map((c) => ({ ...contractOut(c), events: undefined })))
  }
  if (url === '/contracts' && method === 'post') {
    need('contracts.create')
    const m = members.find((x) => x.id === body.member_id)
    const pk = packages.find((x) => x.id === body.package_id)
    if (!m || !pk) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy hội viên hoặc gói')
    if (pk!.branch_id && pk!.branch_id !== m!.branch_id) fail(config, 422, 'BRANCH_MISMATCH', 'Gói tập không thuộc chi nhánh của hội viên')
    if (!pk!.active) fail(config, 409, 'PACKAGE_INACTIVE', 'Gói đã vô hiệu hóa, không bán được')
    const bundledPk = bundleIds.has(pk!.id) ? pkgOf(bundleIds.get(pk!.id) as string) : undefined
    if (bundledPk && !bundledPk.active) fail(config, 409, 'BUNDLED_PACKAGE_INACTIVE', 'Gói member đi kèm đã bị vô hiệu hóa')
    const pr = body.promo as { type?: string; value?: number } | undefined
    let prev: Contract | undefined
    if (body.renewed_from_id) {
      prev = contracts.find((x) => x.id === body.renewed_from_id)
      if (!prev || prev.member_id !== m!.id) fail(config, 422, 'VALIDATION', 'Hợp đồng gia hạn không hợp lệ')
    }
    if (pr) {
      const types = ['bonus_months', 'bonus_days', 'bonus_sessions', 'percent', 'amount']
      if (!types.includes(String(pr.type)) || !Number.isInteger(pr.value) || (pr.value as number) <= 0 || (pr.type === 'percent' && (pr.value as number) > 100)) fail(config, 422, 'VALIDATION', 'Khuyến mãi không hợp lệ')
      if (pr.type === 'bonus_sessions' && pk!.type !== 'session') fail(config, 422, 'VALIDATION', 'Chỉ tặng buổi cho gói theo buổi')
      if ((pr.type === 'bonus_months' || pr.type === 'bonus_days') && pk!.type === 'session') fail(config, 422, 'VALIDATION', 'Gói theo buổi không tặng ngày hoặc tháng')
    }
    const c = seedContract(m!.id, pk!.id, 'draft', 0, null, me.name)
    const v = pr?.value ?? 0
    const discount = pr?.type === 'percent' ? Math.round((c.total_amount * v) / 100) : pr?.type === 'amount' ? Math.min(v, c.total_amount) : 0
    c.discount = discount
    c.total_amount = Math.max(0, c.total_amount - discount)
    if (pr?.type === 'bonus_months') bonusDays.set(c.id, v * 30)
    if (pr?.type === 'bonus_days') bonusDays.set(c.id, v)
    if (pr?.type === 'bonus_sessions' && c.sessions_total != null) { c.sessions_total += v; c.sessions_left = c.sessions_total }
    if (prev) { c.renewed_from_id = prev.id; addEvent(prev, 'renewed', me.name) }
    c.note = body.note ?? null
    recalc(c)
    if (bundledPk) {
      const b = seedContract(m!.id, bundledPk.id, 'draft', 0, null, me.name)
      b.total_amount = 0
      b.bundle_of_id = c.id
      recalc(b)
    }
    log(me.email, 'contracts.create', c.code)
    return ok(contractOut(c))
  }
  const th = url.match(/^\/contracts\/([^/]+)\/training-history$/)
  if (th) {
    need('contracts.read')
    const c = contracts.find((x) => x.id === th[1])
    if (!c) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy hợp đồng')
    const cat = (c as Contract).package.category
    const trainers = ['Vũ Bảo Khánh', 'Ngô Thị Huyền Trang', 'Nguyễn Phú Thịnh']
    const rows = (cat === 'pt_1on1' || cat === 'pt_1on2' || cat === 'pt_group')
      ? Array.from({ length: 6 }, (_, i) => {
          const start = new Date(Date.now() - (i * 3 + 1) * DAY)
          start.setHours(i % 2 ? 18 : 7, 0, 0, 0)
          const end = new Date(start.getTime() + 3600000)
          return { id: `th${i}`, kind: cat === 'pt_group' ? 'group' : cat, start_at: start.toISOString(), end_at: end.toISOString(), completed_at: new Date(end.getTime() + 600000).toISOString(), trainer: trainers[i % 3], title: cat === 'pt_group' ? ['Core + Cardio', 'Mông + Đùi', 'Lưng + Vai'][i % 3] : 'PT 1:1', note: null, signed_at: i < 4 ? new Date(end.getTime() + 600000).toISOString() : null, ...(params.signatures && i < 4 ? { signature: MOCK_SIGN } : {}) }
        })
      : []
    return ok({ rows, summary: { sessions_total: (c as Contract).sessions_total ?? null, sessions_left: (c as Contract).sessions_left ?? null, done: rows.length } })
  }
  if (url === '/contracts/sale-staff') return ok([{ id: 'u-sale1', name: 'Ngô Thị Huyền Trang' }, { id: 'u-sale2', name: 'Vũ Bảo Khánh' }])
  if (url === '/contracts/pt-staff') return ok([{ id: 'u-pt1', name: 'Vũ Bảo Khánh' }, { id: 'u-pt2', name: 'Ngô Thị Huyền Trang' }, { id: 'u-pt3', name: 'Thịnh' }])
  const cm = url.match(/^\/contracts\/([^/]+)(?:\/(\w+))?$/)
  if (cm) {
    const c = contracts.find((x) => x.id === cm[1])
    if (!c) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy hợp đồng')
    const k = c as Contract
    const act = cm[2]
    const bad = (m: string): never => fail(config, 409, 'INVALID_STATE', m)
    if (!act && method === 'get') {
      need('contracts.read')
      return ok({ ...contractOut(k), payments: payments.filter((p) => p.contract_id === k.id) })
    }
    if (act === 'pdf') {
      need('contracts.read')
      return { data: pdfBlob(k), status: 200, statusText: 'OK', headers: { 'content-type': 'application/pdf' }, config }
    }
    if (method === 'post') {
      const pk = pkgOf(k.package_id)
      if (act === 'sign') {
        need('contracts.sign')
        if (k.status !== 'draft') bad('Hợp đồng không ở trạng thái nháp')
        if (!String(body.signature ?? '').startsWith('data:image/png')) fail(config, 422, 'VALIDATION', 'Thiếu chữ ký')
        k.status = 'signed'
        k.signed_at = iso()
        addEvent(k, 'signed', me.name)
        contracts.filter((x) => x.bundle_of_id === k.id && x.status === 'draft').forEach((x) => { x.status = 'signed'; x.signed_at = iso(); addEvent(x, 'signed', me.name) })
      } else if (act === 'activate') {
        need('contracts.activate')
        if (k.status !== 'signed') bad('Chỉ kích hoạt được hợp đồng đã ký')
        if (k.debt_amount > 0) {
          if (!body.allow_debt) fail(config, 409, 'UNPAID', 'Hợp đồng chưa thanh toán đủ')
          need('contracts.approve')
        }
        const start = body.start_date ?? day(0)
        k.start_date = start
        k.end_date = new Date(new Date(start).getTime() + ((pk.duration_days ?? (pk.category.startsWith('pt_') ? 90 : 365)) + (bonusDays.get(k.id) ?? 0)) * DAY).toISOString().slice(0, 10)
        k.status = 'active'
        k.activated_at = iso()
        addEvent(k, 'activated', me.name, body.allow_debt ? 'Kích hoạt có công nợ' : null)
        contracts.filter((x) => x.bundle_of_id === k.id && x.status === 'signed').forEach((x) => {
          const running = contracts.filter((y) => y.member_id === k.member_id && y.id !== x.id && !isPt(y) && ['active', 'frozen'].includes(y.status) && y.end_date && y.end_date >= start)
          const last = running.map((y) => y.end_date as string).sort().pop()
          const bs = last ? new Date(new Date(last).getTime() + DAY).toISOString().slice(0, 10) : start
          x.start_date = bs
          x.end_date = new Date(new Date(bs).getTime() + (pkgOf(x.package_id).duration_days ?? 30) * DAY).toISOString().slice(0, 10)
          x.status = 'active'
          x.activated_at = iso()
          addEvent(x, 'activated', me.name)
        })
      } else if (act === 'renew') {
        need('contracts.create')
        if (k.status !== 'active' && k.status !== 'expired') bad('Chỉ gia hạn hợp đồng đang hiệu lực hoặc đã hết hạn')
        const n = seedContract(k.member_id, body.package_id ?? k.package_id, 'draft', 0, null, me.name)
        n.renewed_from_id = k.id
        addEvent(k, 'renewed', me.name)
        return ok(n)
      } else if (act === 'freeze') {
        need('contracts.freeze')
        if (k.status !== 'active') bad('Chỉ bảo lưu hợp đồng đang hiệu lực')
        k.status = 'frozen'
        k.frozen_until = String(body.until)
        addEvent(k, 'frozen', me.name, body.reason, { until: body.until })
      } else if (act === 'unfreeze') {
        need('contracts.freeze')
        if (k.status !== 'frozen') bad('Hợp đồng không đang bảo lưu')
        k.status = 'active'
        k.frozen_until = null
        addEvent(k, 'unfrozen', me.name)
      } else if (act === 'cancel') {
        need('contracts.cancel')
        if (k.status === 'cancelled' || k.status === 'expired') bad('Không thể hủy hợp đồng này')
        k.status = 'cancelled'
        addEvent(k, 'cancelled', me.name, body.reason)
        contracts.filter((x) => x.bundle_of_id === k.id && x.status !== 'cancelled' && x.status !== 'expired').forEach((x) => { x.status = 'cancelled'; addEvent(x, 'cancelled', me.name, body.reason) })
      } else fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
      log(me.email, `contracts.${act}`, k.code)
      return ok(k)
    }
  }

  /* shifts */
  if (url === '/shifts/current') return ok(shifts.find((s) => s.user_id === me.id && !s.closed_at) ?? null)
  if (url === '/shifts/open' && method === 'post') {
    need('shifts.open')
    if (shifts.some((s) => s.user_id === me.id && !s.closed_at)) fail(config, 409, 'SHIFT_ALREADY_OPEN', 'Bạn đã có ca đang mở')
    const s: Shift = { id: nid('sh'), user_id: me.id, branch_id: branchFilter || me.branches[0].id, opened_at: iso(), closed_at: null, opening_cash: Number(body.opening_cash ?? 0) }
    shifts.push(s)
    return ok(s)
  }
  const shm = url.match(/^\/shifts\/([^/]+)\/close$/)
  if (shm && method === 'post') {
    need('shifts.close')
    const s = shifts.find((x) => x.id === shm[1])
    if (!s || s.closed_at) fail(config, 409, 'INVALID_STATE', 'Ca đã đóng hoặc không tồn tại')
    const sp = payments.filter((p) => p.shift_id === s!.id && p.status === 'confirmed')
    const totals: Record<string, number> = {}
    sp.forEach((p) => (totals[p.method] = (totals[p.method] ?? 0) + p.amount))
    const expected = s!.opening_cash + (totals.cash ?? 0)
    const counted = Number(body.counted_cash ?? 0)
    s!.closed_at = iso()
    return ok({ expected_cash: expected, counted_cash: counted, difference: counted - expected, totals_by_method: totals })
  }

  /* payments */
  if (url === '/payments' && method === 'get') {
    need('payments.read')
    let rows = payments.filter((p) => {
      const c = contracts.find((x) => x.id === p.contract_id)
      return c ? myBranch(c.branch_id) : true
    })
    if (params.contract_id) rows = rows.filter((p) => p.contract_id === params.contract_id)
    if (params.shift_id) rows = rows.filter((p) => p.shift_id === params.shift_id)
    if (params.status) rows = rows.filter((p) => p.status === params.status)
    if (params.method) rows = rows.filter((p) => p.method === params.method)
    if (params.date) rows = rows.filter((p) => p.created_at.slice(0, 10) === params.date)
    if (params.from) rows = rows.filter((p) => p.created_at.slice(0, 10) >= (params.from ?? ''))
    if (params.to) rows = rows.filter((p) => p.created_at.slice(0, 10) <= (params.to ?? ''))
    rows = rows.slice().sort((a, b) => b.created_at.localeCompare(a.created_at))
    return paged(rows.map((p) => {
      const c = contracts.find((x) => x.id === p.contract_id)
      const staffNames = ['Lê Thu Hà', 'Ngô Thị Huyền Trang', 'Vũ Bảo Khánh']
      return { ...p, created_by_name: p.created_by_name ?? (p.created_by && p.created_by !== 'Hệ thống' ? p.created_by : staffNames[p.id.length % 3]), contract: c ? { id: c.id, code: c.code, member: { id: c.member.id, code: c.member.code, name: c.member.name } } : undefined }
    }))
  }
  if (url === '/payments' && method === 'post') {
    need('payments.create')
    const c = contracts.find((x) => x.id === body.contract_id)
    if (!c) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy hợp đồng')
    const amount = Number(body.amount)
    if (!(amount > 0) || amount > c!.debt_amount) fail(config, 422, 'VALIDATION', 'Số tiền không hợp lệ')
    if (body.ref && payments.some((p) => p.ref === body.ref)) fail(config, 409, 'DUPLICATE_PAYMENT', 'Mã giao dịch đã tồn tại')
    let shiftId: string | null = null
    if (body.method === 'cash') {
      const s = shifts.find((x) => x.user_id === me.id && !x.closed_at)
      shiftId = s?.id ?? null
    }
    const p: Payment = {
      id: nid('pay'), contract_id: c!.id, method: body.method, amount, status: body.method === 'cash' ? 'confirmed' : 'pending', ref: body.ref ?? null,
      shift_id: shiftId, note: body.note ?? null, created_by: me.name, created_at: iso(), confirmed_at: body.method === 'cash' ? iso() : null,
    }
    payments.unshift(p)
    recalc(c!)
    if (c!.debt_amount > 0) { c!.due_date = day(25); c!.overdue_days = 0 }
    addEvent(c!, 'payment', me.name, null, { amount, method: body.method })
    log(me.email, 'payments.create', c!.code)
    return ok(p)
  }
  const pyd = url.match(/^\/payments\/([^/]+)$/)
  if (pyd && method === 'patch') {
    need('payments.update')
    const py = payments.find((x) => x.id === pyd[1])
    if (!py) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy giao dịch')
    const b = JSON.parse(config.data ?? '{}') as { method?: Payment['method']; amount?: number; note?: string | null; date?: string }
    if (b.method) py.method = b.method
    if (b.amount) py.amount = b.amount
    if (b.note !== undefined) py.note = b.note
    if (b.date) { const t = (py.confirmed_at ?? py.created_at).slice(10); py.created_at = b.date + t; if (py.confirmed_at) py.confirmed_at = b.date + t }
    const c = contracts.find((x) => x.id === py.contract_id)
    if (c) { recalc(c); addEvent(c, 'payment_edited', me.name, null, { amount: py.amount, method: py.method }) }
    return ok(py)
  }
  if (pyd && method === 'delete') {
    need('payments.delete')
    const i = payments.findIndex((x) => x.id === pyd[1])
    if (i < 0) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy giao dịch')
    const [gone] = payments.splice(i, 1)
    const c = contracts.find((x) => x.id === gone.contract_id)
    if (c) { recalc(c); addEvent(c, 'payment_deleted', me.name, null, { amount: gone.amount, method: gone.method }); log(me.email, 'payments.delete', c.code) }
    return ok({ id: gone.id })
  }
  const pym = url.match(/^\/payments\/([^/]+)\/(\w+)$/)
  if (pym) {
    const p = payments.find((x) => x.id === pym[1])
    if (!p) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy giao dịch')
    const pp = p as Payment
    const c = contracts.find((x) => x.id === pp.contract_id) as Contract
    if (pym[2] === 'qr' && method === 'get') {
      need('payments.read')
      return ok({ transfer_content: `GYMHUB ${c.code} ${pp.id}`, bank: 'MB Bank - 0123456789 - GYMHUB', amount: pp.amount, qr_url: `${location.origin}/vite.svg` })
    }
    if (method === 'post') {
      if (pym[2] === 'confirm') {
        need('payments.confirm')
        if (pp.status !== 'pending') fail(config, 409, 'INVALID_STATE', 'Giao dịch không ở trạng thái chờ xác nhận')
        pp.status = 'confirmed'
        pp.confirmed_at = iso()
        const s = shifts.find((x) => x.user_id === me.id && !x.closed_at)
        pp.shift_id = pp.shift_id ?? s?.id ?? null
      } else if (pym[2] === 'refund-request') {
        need('payments.refund_request')
        if (pp.status !== 'confirmed') fail(config, 409, 'INVALID_STATE', 'Chỉ hoàn tiền giao dịch đã thu')
        pp.refund_requested = true
        pp.note = `Đề nghị hoàn: ${body.reason}`
      } else if (pym[2] === 'refund') {
        need('payments.refund')
        if (pp.status !== 'confirmed') fail(config, 409, 'INVALID_STATE', 'Chỉ hoàn tiền giao dịch đã thu')
        pp.status = 'refunded'
      } else fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
      recalc(c)
      log(me.email, `payments.${pym[2]}`, c.code)
      return ok(pp)
    }
  }

  /* checkins */
  const activeFor = (memberId: string) => contracts.filter((c) => c.member_id === memberId && !isPt(c) && !['draft', 'signed', 'cancelled'].includes(c.status))
  if (url === '/checkins' && method === 'post') {
    need('checkins.create')
    if (!me.can_checkin) fail(config, 403, 'VIEW_ONLY', VIEW_ONLY_MSG)
    const key = String(body.member_code ?? '').trim().toLowerCase().replace(/\s/g, '')
    const m = members.find((x) => x.id === body.member_id || x.code.toLowerCase() === key || x.phone === key)
    if (!m) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy hội viên')
    const mem = m as Member
    const cs = activeFor(mem.id)
    const cur = cs.find((c) => c.status === 'active') ?? cs.find((c) => c.status === 'frozen') ?? cs[0]
    let reason: string | null = null
    if (me.checkin_branch && mem.branch_id !== me.checkin_branch.id) reason = 'WRONG_BRANCH'
    else if (!cur) reason = 'NO_ACTIVE_CONTRACT'
    else if (cur.status === 'frozen') reason = 'FROZEN'
    else if (cur.status === 'expired' || (cur.end_date && cur.end_date < day(0))) reason = 'EXPIRED'
    else if (cur.sessions_total != null && (cur.sessions_left ?? 0) <= 0) reason = 'NO_SESSIONS'
    const allowed = !reason
    if (allowed && cur && cur.sessions_left != null) cur.sessions_left -= 1
    const id = nid('ci')
    checkins.unshift({ id, member: { id: mem.id, code: mem.code, name: mem.name }, result: allowed ? 'allowed' : 'denied', reason: reason as CheckinItem['reason'], created_at: iso(), checked_out_at: null, branch_id: mem.branch_id, direction: 'in' })
    return ok({ result: allowed ? 'allowed' : 'denied', reason, member: { id: mem.id, code: mem.code, name: mem.name, phone: mem.phone }, contract: cur ?? null, checkin_id: id })
  }
  if (url === '/checkins/override' && method === 'post') {
    need('checkins.override')
    if (!me.can_checkin) fail(config, 403, 'VIEW_ONLY', VIEW_ONLY_MSG)
    const m = memberOf(body.member_id)
    if (!m || !body.reason) fail(config, 422, 'VALIDATION', 'Thiếu lý do mở thủ công')
    const id = nid('ci')
    checkins.unshift({ id, member: { id: m.id, code: m.code, name: m.name }, result: 'allowed', reason: null, created_at: iso(), checked_out_at: null, branch_id: m.branch_id, direction: 'in' })
    log(me.email, 'checkins.override', m.code)
    return ok({ result: 'allowed', reason: null, member: { id: m.id, code: m.code, name: m.name, phone: m.phone }, contract: activeFor(m.id)[0] ?? null, checkin_id: id })
  }
  const com = url.match(/^\/checkins\/([^/]+)\/checkout$/)
  if (com && method === 'post') {
    need('checkins.create')
    if (!me.can_checkin) fail(config, 403, 'VIEW_ONLY', VIEW_ONLY_MSG)
    const ci = checkins.find((x) => x.id === com[1])
    if (ci) ci.checked_out_at = iso()
    return ok(ci ?? null)
  }
  if (url === '/checkins/live') {
    need('checkins.read')
    const items = checkins.filter((x) => x.result === 'allowed' && !x.checked_out_at && myBranch(x.branch_id))
    return ok({ count: items.length, items })
  }
  if (url === '/checkins' && method === 'get') {
    need('checkins.read')
    let rows = checkins.filter((x) => myBranch(x.branch_id))
    if (params.result) rows = rows.filter((x) => x.result === params.result)
    if (params.member_id) rows = rows.filter((x) => x.member.id === params.member_id)
    if (params.date) rows = rows.filter((x) => x.created_at.slice(0, 10) === params.date || new Date(x.created_at).toLocaleDateString('sv') === params.date)
    return paged(rows)
  }

  /* reports */
  if (url === '/reports/checkin-stats') {
    need('checkins.read')
    const d = String(params.date ?? day(0))
    const list = branches.filter((b) => myBranch(b.id)).map((b) => {
      const mine = checkins.filter((x) => x.branch_id === b.id)
      const td = mine.filter((x) => new Date(x.created_at).toLocaleDateString('sv') === d)
      const by = new Map<number, number>()
      td.filter((x) => x.result === 'allowed').forEach((x) => by.set(new Date(x.created_at).getHours(), (by.get(new Date(x.created_at).getHours()) ?? 0) + 1))
      return { branch: b, checkins_today: td.filter((x) => x.result === 'allowed').length, denied_today: td.filter((x) => x.result === 'denied').length, inside_now: mine.filter((x) => x.result === 'allowed' && !x.checked_out_at).length, by_hour: [...by.entries()].sort((a, b2) => a[0] - b2[0]).map(([hour, count]) => ({ hour, count })) }
    })
    const sum = (k: 'checkins_today' | 'denied_today' | 'inside_now') => list.reduce((t, x) => t + x[k], 0)
    return ok({ date: d, branches: list, totals: { checkins_today: sum('checkins_today'), denied_today: sum('denied_today'), inside_now: sum('inside_now') } })
  }
  if (url === '/reports/work/targets') {
    need('reports.view')
    const ym = `${config.params?.year}-${config.params?.month}`
    if (method === 'put') { for (const t of (body.targets ?? []) as { user_id: string; target: number }[]) workTargets[`${ym}:${t.user_id}`] = t.target; return ok({ ok: true }) }
    return ok(WORK_PTS.map(([id, name, def]) => ({ user_id: id, name, target: workTargets[`${ym}:${id}`] ?? def })))
  }
  if (url === '/reports/work') {
    need('reports.view')
    const year = Number(config.params?.year ?? new Date().getFullYear())
    const month = Number(config.params?.month ?? new Date().getMonth() + 1)
    const now = new Date()
    const dim = new Date(year, month, 0).getDate()
    const cur = year === now.getFullYear() && month === now.getMonth() + 1
    const elapsed = cur ? now.getDate() : (new Date(year, month - 1, 1) > now ? 0 : dim)
    const pace = elapsed / dim
    const rows = WORK_PTS.map(([id, name, def], k) => {
      const target = workTargets[`${year}-${month}:${id}`] ?? def
      const newS = Math.round(target * [0.42, 0.55, 0.3][k] * pace / 1e6) * 1e6
      const renewS = Math.round(target * [0.38, 0.2, 0.22][k] * pace / 1e6) * 1e6
      const total = newS + renewS
      const pct = target ? total / target : 0
      const ratio = pace ? pct / pace : 0
      const contractsNew = Math.max(0, Math.round([9, 7, 4][k] * pace))
      const contractsRenew = Math.max(0, Math.round([5, 2, 3][k] * pace))
      const leads = Math.max(contractsNew, Math.round([24, 20, 18][k] * pace))
      const booked = Math.round([132, 98, 70][k] * pace)
      const cancelled = Math.round(booked * [0.05, 0.12, 0.2][k])
      const done = booked - cancelled
      const clients = [26, 20, 15][k]
      const offtrack = [2, 4, 6][k]
      const weeks = Math.max(1, elapsed / 7)
      return {
        user_id: id, name, target, new_sales: newS, renew_sales: renewS, total, pct, status: ratio >= 0.9 ? 'on_track' : ratio >= 0.6 ? 'off_track' : 'low',
        renew_share: total ? renewS / total : 0, new_contracts: contractsNew, renew_contracts: contractsRenew, apv: contractsNew ? newS / contractsNew : 0,
        leads, conversion: leads ? contractsNew / leads : 0,
        sessions_done: done, sessions_week: Math.round(done / weeks), booked, cancelled, attend_rate: booked ? done / booked : 0, cancel_rate: booked ? cancelled / booked : 0,
        clients, offtrack, renew_rate: clients ? contractsRenew / clients : 0, frequency: clients ? done / (clients * Math.max(0.5, elapsed / 7)) : 0,
      }
    })
    const offList = [['Nguyễn Thị Hạnh', 'u-pt1', 16], ['Trần Quốc Bảo', 'u-pt2', 21], ['Lê Minh Châu', 'u-pt2', 15], ['Phạm Gia Huy', 'u-pt3', 33], ['Đỗ Thu Trang', 'u-pt3', 18], ['Võ Anh Khoa', 'u-pt3', 27]] as [string, string, number][]
    const teamTotal = rows.reduce((t, r) => t + r.total, 0)
    const pick = rows.find((r) => r.user_id === config.params?.pt_id)
    const fx = pick ? (pick.total || 1) / (teamTotal || 1) : 1
    const daily = Array.from({ length: elapsed }, (_, i) => {
      const dow = new Date(year, month - 1, i + 1).getDay()
      const base = dow === 0 ? 4 : dow === 6 ? 9 : 14 + ((i * 5) % 6)
      return { day: i + 1, dow, sessions: Math.max(1, Math.round(base * fx)), cancelled: Math.round(((i * 7) % 4 === 0 ? 2 : i % 3 === 0 ? 1 : 0) * Math.min(1, fx * 1.5)), revenue: Math.round((teamTotal * fx / Math.max(1, elapsed)) * (0.3 + ((i * 7) % 9) / 4)) }
    })
    const UT = [18, 42, 62, 38, 22, 20, 28, 40, 58, 82, 92, 96, 71, 41, 24, 14]
    const hours = UT.map((util, k) => ({ hour: 6 + k, util: pick ? Math.min(100, Math.max(5, util + ((k * 13 + (pick.name.length * 7)) % 31) - 15)) : util }))
    const teamTarget = pick ? pick.target : rows.reduce((t, r) => t + r.target, 0)
    const history = Array.from({ length: 11 }, (_, i) => { const dt = new Date(year, month - 1 - (11 - i), 1); return { label: `T${dt.getMonth() + 1}`, actual: Math.round(teamTarget * (0.62 + ((i * 5) % 7) / 18) / 1e6) * 1e6, target: Math.round(teamTarget * (0.92 + i * 0.01) / 1e6) * 1e6 } })
    const prev = { total: Math.round((pick ? pick.total : teamTotal) * 0.88), new_sales: Math.round((pick ? pick.new_sales : rows.reduce((t, r) => t + r.new_sales, 0)) * 0.85), renew_sales: Math.round((pick ? pick.renew_sales : rows.reduce((t, r) => t + r.renew_sales, 0)) * 1.1) }
    return ok({ year, month, days_elapsed: elapsed, days_in_month: dim, rows, history, prev, daily, hours, off_track: offList.filter(([, pt]) => !pick || pt === pick.user_id).map(([name, pt, days]) => ({ member: name, pt_name: WORK_PTS.find((p) => p[0] === pt)![1], days_absent: days })) })
  }
  if (url === '/reports/business') {
    need('reports.view')
    const mode = (config.params?.mode as string) === 'year' ? 'year' : 'month'
    const year = Number(config.params?.year ?? new Date().getFullYear())
    const month = Number(config.params?.month ?? new Date().getMonth() + 1)
    const n = mode === 'year' ? 12 : new Date(year, month, 0).getDate()
    const mk = (k: number) => Array.from({ length: n }, (_, i) => ({ label: i + 1, member: ((i * 7 + k) % 5) * 900000, pt: ((i * 3 + k) % 4) * 1500000, group: i % 6 === 0 ? 800000 : 0 }))
    const sum = (rows: { member: number; pt: number; group: number }[]) => rows.reduce((s, r) => s + r.member + r.pt + r.group, 0)
    const rev = mk(1)
    const col = mk(2)
    const spark = (seed: number) => Array.from({ length: 14 }, (_, i) => ((i * seed) % 7) + 3)
    const recent = contracts.slice(0, 6).map((c) => ({ id: c.id, code: c.code, status: c.status, total_amount: c.total_amount, created_at: c.created_at, package: c.package.name, member: { name: c.member.name, code: c.member.code }, branch: branches.find((b) => b.id === c.branch_id) ?? null }))
    return ok({
      mode, year, month,
      revenue: { total: sum(rev), rows: rev },
      collected: { total: sum(col), rows: col },
      cards: {
        member_active: { total: 55, by_branch: [{ branch: 'Chi nhánh Quận 7', code: 'q7', count: 34 }, { branch: 'Chi nhánh Nhà Bè', code: 'nb', count: 21 }], spark: spark(3) },
        expiring_7: { total: 7, by_branch: [{ branch: 'Chi nhánh Quận 7', code: 'q7', count: 3 }, { branch: 'Chi nhánh Nhà Bè', code: 'nb', count: 4 }], spark: spark(5) },
        pt_active: { total: 9, members: 9, by_branch: [{ branch: 'Chi nhánh Quận 7', code: 'q7', count: 4 }, { branch: 'Chi nhánh Nhà Bè', code: 'nb', count: 5 }], spark: spark(2) },
      },
      packages: { total: 55, rows: [{ name: 'Member 6 tháng', group: 'member', contracts: 12, share: 0.218 }, { name: 'Member 12 tháng', group: 'member', contracts: 11, share: 0.2 }, { name: 'Member 1 tháng', group: 'member', contracts: 10, share: 0.182 }, { name: 'PT 1:1 - 10 buổi', group: 'pt', contracts: 9, share: 0.164 }, { name: 'PT nhóm 20 buổi', group: 'group', contracts: 6, share: 0.11 }] },
      health: { score: 89, grade: 'Rất tốt', parts: [{ key: 'revenue', label: 'Doanh thu', score: 25 }, { key: 'members', label: 'Hội viên', score: 18 }, { key: 'collection', label: 'Thu tiền', score: 24 }, { key: 'operations', label: 'Vận hành', score: 22 }] },
      alerts: { expiring_30: { count: 20, impact: 53000000 }, unsigned: { count: 3, impact: 10000000 }, debt: { count: 4, impact: 5919000 }, refund_pending: { count: 1, impact: 2000000 }, renew_rate: 0.6 },
      recent_contracts: recent,
      expiring_list: contracts.slice(0, 5).map((c, i) => ({ id: c.id, member: { id: c.member.id, name: c.member.name }, package: c.package.name, end_date: c.end_date ?? '', days_left: i + 1, branch: branches.find((b) => b.id === c.branch_id) ?? null })),
      activity: [
        { type: 'checkin', at: new Date().toISOString(), text: 'Hà Quang Minh check-in tại Chi nhánh Nhà Bè' },
        { type: 'payment', at: new Date(Date.now() - 3600000).toISOString(), text: 'Trần Thị Thu Hà thanh toán 700.000 ₫' },
        { type: 'lead', at: new Date(Date.now() - 7200000).toISOString(), text: 'Khách tiềm năng mới: Phạm Hoa' },
      ],
    })
  }
  if (url === '/reports/revenue-services') {
    need('reports.view')
    const items = [
      { name: 'Member 6 tháng', group: 'gym', contracts: 8, revenue: 31920000, average: 3990000, share: 0.353 },
      { name: 'PT 1:1 - 10 buổi', group: 'pt', contracts: 5, revenue: 27495000, average: 5499000, share: 0.304 },
      { name: 'PT nhóm 20 buổi', group: 'group', contracts: 6, revenue: 10780000, average: 1796667, share: 0.1 },
      { name: 'Member 3 tháng', group: 'gym', contracts: 5, revenue: 9950000, average: 1990000, share: 0.11 },
      { name: 'Member 1 tháng', group: 'gym', contracts: 10, revenue: 6790000, average: 679000, share: 0.075 },
    ]
    const total = items.reduce((s, i) => s + i.revenue, 0)
    return ok({ days: Number(config.params?.days ?? 30), total, groups: [{ key: 'gym', revenue: items.filter((i) => i.group === 'gym').reduce((s, i) => s + i.revenue, 0) }, { key: 'pt', revenue: items.filter((i) => i.group === 'pt').reduce((s, i) => s + i.revenue, 0) }, { key: 'group', revenue: items.filter((i) => i.group === 'group').reduce((s, i) => s + i.revenue, 0) }], items })
  }
  if (url === '/reports/health') {
    need('reports.view')
    return ok({ score: 72, grade: 'Tốt', renew_rate: null, parts: [{ key: 'revenue', label: 'Doanh thu', score: 20.8 }, { key: 'members', label: 'Hội viên', score: 17.5 }, { key: 'collection', label: 'Thu tiền', score: 22.1 }, { key: 'operations', label: 'Vận hành', score: 11.6 }] })
  }
  if (url === '/reports/alerts') {
    need('reports.view')
    return ok([
      { key: 'expiring_30', label: 'Hợp đồng hết hạn trong 30 ngày', count: 14, impact: 38500000, detail: '5 hội viên bỏ tập hơn 14 ngày', tone: 'warn' },
      { key: 'debt', label: 'Hợp đồng còn nợ', count: 4, impact: 5900000, detail: '1 hợp đồng quá hạn', tone: 'bad' },
      { key: 'unsigned', label: 'Hợp đồng chưa ký hoặc chưa kích hoạt', count: 2, impact: 3200000, detail: '', tone: 'warn' },
    ])
  }
  if (url === '/reports/checkin-heatmap') {
    need('checkins.read')
    const wk = 1 + Number(config.params?.weeks_ago ?? 0)
    const heatmap = Array.from({ length: 7 }, (_, d) => Array.from({ length: 24 }, (_, h) => (h >= 6 && h <= 21 ? Math.floor((((d + 1) * (h % 5) * 2) % 17) / wk) : 0)))
    const t0 = new Date(); t0.setDate(t0.getDate() - ((t0.getDay() + 6) % 7) - 7 * Number(config.params?.weeks_ago ?? 0)); const t1 = new Date(t0); t1.setDate(t1.getDate() + 6); const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
    return ok({ days: 7, week_start: iso(t0), week_end: iso(t1), total_checkins: heatmap.flat().reduce((s, x) => s + x, 0), heatmap })
  }
  if (url === '/reports/capacity') {
    need('reports.view')
    const heatmap = Array.from({ length: 7 }, (_, d) => Array.from({ length: 24 }, (_, h) => (h >= 6 && h <= 21 ? ((d + 1) * (h % 5) * 2) % 17 : 0)))
    return ok({ days: 30, total_checkins: heatmap.flat().reduce((s, x) => s + x, 0), avg_per_day: 21.4, heatmap, peak: { from_hour: 17, to_hour: 19, count: 96 }, pt_funnel: { booked: 40, attended: 31, no_show: 5, cancelled: 4, completion_rate: 0.775 }, day_tickets: { count: 6, amount: 600000 } })
  }
  if (url === '/reports/contract-progress') {
    need('reports.view')
    const recent = contracts.slice(0, 12).map((c, i) => ({ id: c.id, code: c.code, status: c.status === 'active' ? 'active' : c.status === 'frozen' ? 'frozen' : c.status === 'signed' ? 'signed' : 'draft', created_at: c.created_at, package: c.package.name, member: { name: c.member.name, code: c.member.code }, progress: ((i * 17) % 100) / 100 }))
    return ok({ summary: { total_value: 211200000, paid: 205200000, debt: 5900000, debt_contracts: 4, running: 58, average_progress: 0.33 }, buckets: [31, 10, 10, 7], recent })
  }
  if (url === '/reports/dashboard') {
    need('reports.view')
    const t = day(0)
    const confirmed = payments.filter((p) => p.status === 'confirmed')
    const byMethod: Record<string, number> = { cash: 0, transfer: 0, vietqr: 0, ewallet: 0 }
    confirmed.filter((p) => p.confirmed_at?.slice(0, 10) === t).forEach((p) => (byMethod[p.method] += p.amount))
    const r7 = Array.from({ length: 7 }, (_, i) => {
      const d = day(i - 6)
      return { date: d, amount: confirmed.filter((p) => p.confirmed_at?.slice(0, 10) === d).reduce((s, p) => s + p.amount, 0) }
    })
    const cs = contracts.filter((c) => myBranch(c.branch_id))
    const todays = checkins.filter((x) => x.created_at.slice(0, 10) === t)
    return ok({
      revenue_today: Object.values(byMethod).reduce((a, b) => a + b, 0),
      revenue_by_method: byMethod,
      revenue_by_kind: (() => {
        const k: Record<string, number> = { member: 0, pt_1on1: 0, pt_1on2: 0, pt_group: 0 }
        for (const p of payments) {
          if (p.status !== 'confirmed' || !(p.confirmed_at ?? '').startsWith(day(0))) continue
          const c = contracts.find((x) => x.id === p.contract_id)
          if (c) k[c.package.category] = (k[c.package.category] ?? 0) + p.amount
        }
        return k
      })(),
      contract_value_by_kind: (() => {
        const k: Record<string, number> = { member: 0, pt_1on1: 0, pt_1on2: 0, pt_group: 0 }
        for (const c of cs) if (c.created_at.slice(0, 10) === t && c.status !== 'cancelled') k[c.package.category] = (k[c.package.category] ?? 0) + c.total_amount
        return k
      })(),
      new_contracts_today: cs.filter((c) => c.created_at.slice(0, 10) === t).length,
      active_members: new Set(cs.filter((c) => c.status === 'active').map((c) => c.member_id)).size,
      expiring_in_7_days: cs.filter((c) => c.status === 'active' && c.end_date && c.end_date <= day(7) && c.end_date >= t).length,
      checkins_today: todays.filter((x) => x.result === 'allowed').length,
      denied_today: todays.filter((x) => x.result === 'denied').length,
      inside_now: checkins.filter((x) => x.result === 'allowed' && !x.checked_out_at).length,
      debt_total: cs.filter((c) => !['cancelled', 'draft'].includes(c.status)).reduce((s, c) => s + c.debt_amount, 0),
      revenue_7d: r7,
    })
  }
  if (url === '/reports/today-summary') {
    const t = day(0)
    const cs = contracts.filter((c) => myBranch(c.branch_id) && c.status !== 'cancelled')
    return ok({
      revenue_today: cs.filter((c) => c.created_at.slice(0, 10) === t).reduce((s, c) => s + c.total_amount, 0),
      collected_today: payments.filter((p) => p.status === 'confirmed' && p.confirmed_at?.slice(0, 10) === t).reduce((s, p) => s + p.amount, 0),
      new_contracts_today: cs.filter((c) => c.created_at.slice(0, 10) === t).length,
      active_members: new Set(cs.filter((c) => c.status === 'active').map((c) => c.member_id)).size,
      revenue_month: cs.filter((c) => c.created_at.slice(0, 7) === t.slice(0, 7)).reduce((s, c) => s + c.total_amount, 0),
    })
  }
  if (url === '/reports/today-tasks') {
    need('contracts.read')
    const t = day(0)
    const cs = contracts.filter((c) => myBranch(c.branch_id))
    const awaiting = cs.filter((c) => c.status === 'draft')
    const unpaid = cs.filter((c) => !['cancelled', 'draft'].includes(c.status) && c.debt_amount > 0)
    const expiring = cs.filter((c) => c.status === 'active' && c.end_date && c.end_date >= t && c.end_date <= day(2))
    const refunds = payments.filter((p) => p.refund_requested && p.status === 'confirmed' && myBranch(contracts.find((c) => c.id === p.contract_id)?.branch_id ?? ''))
    const dueToday = cs.filter((c) => !['cancelled', 'draft'].includes(c.status) && c.debt_amount > 0 && (c as { payment_due_date?: string | null }).payment_due_date === t)
    return ok({
      due_today: { count: dueToday.length, total: dueToday.reduce((a, c) => a + c.debt_amount, 0) },
      pt_overdue: { count: 1, items: [{ id: 'pt1', start_at: new Date().toISOString(), trainer_name: 'PT Khánh', member_name: 'Lê Anh Vy' }] },
      leads_todo: { count: 2, items: [{ id: 'l1', name: 'Nguyễn Văn A', status: 'new' }, { id: 'l2', name: 'Trần Thị B', status: 'trial_booked' }] },
      pending_tickets: { count: 1, items: [{ id: 't1', contract_id: 'c1', type: 'freeze', status: 'applied', member_name: 'Đặng Thanh Mai' }] },
      zns_failed: { count: 1 },
      awaiting_signature: { count: awaiting.length, items: awaiting.slice(0, 5).map((c) => ({ id: c.id, code: c.code, member_name: c.member.name })) },
      unpaid: { count: unpaid.length, total_debt: unpaid.reduce((s, c) => s + c.debt_amount, 0), items: unpaid.slice(0, 5).map((c) => ({ id: c.id, code: c.code, member_name: c.member.name, debt_amount: c.debt_amount, due_date: c.due_date ?? null, overdue_days: c.overdue_days ?? 0 })) },
      expiring_in_2_days: { count: expiring.length, items: expiring.slice(0, 5).map((c) => ({ id: c.id, code: c.code, member_name: c.member.name, end_date: c.end_date as string })) },
      freeze_due: { count: 0, items: [] },
      pending_refunds: { count: refunds.length, items: refunds.slice(0, 5).map((p) => ({ id: p.id, contract_code: contracts.find((c) => c.id === p.contract_id)?.code ?? '', amount: p.amount })) },
    })
  }
  if (url === '/reports/daily-closing') {
    need('reports.view')
    const d = String(params.date ?? day(0))
    const items = payments.filter((p) => p.status === 'confirmed' && p.confirmed_at?.slice(0, 10) === d)
    const totals: Record<string, number> = {}
    items.forEach((p) => (totals[p.method] = (totals[p.method] ?? 0) + p.amount))
    return ok({ totals_by_method: totals, total: items.reduce((s, p) => s + p.amount, 0), items: items.map((p) => ({ ...p, contract: { id: p.contract_id, code: contracts.find((c) => c.id === p.contract_id)?.code ?? '', member: { name: contracts.find((c) => c.id === p.contract_id)?.member.name ?? '' } } })) })
  }

  /* admin */
  if (url === '/roles') {
    need('roles.read')
    return ok(roleDefs)
  }
  if (url === '/roles/receptionist/permissions' && method === 'put') {
    need('roles.assign')
    const r = roleDefs.find((x) => x.key === 'receptionist')!
    const toggles = ['contracts.freeze', 'contracts.approve', 'contracts.cancel', 'pt_sessions.complete', 'payments.refund_request', 'payments.confirm', 'packages.create', 'packages.update', 'reports.view', 'reports.view_revenue', 'system.manage_settings', 'system.view_audit_log']
    r.permissions = [...r.permissions.map((p) => (typeof p === 'string' ? p : p.key)).filter((k) => !toggles.includes(k)), ...(body.permissions as string[])]
    return ok({ permissions: r.permissions })
  }
  if (url.startsWith('/settings/print-templates')) {
    const key = url.split('/')[3]
    if (!key) return ok(Object.keys(printTpls).map((k) => ({ key: k, ...printTpls[k], is_default: !printEdited.has(k) })))
    if (method === 'put') { printTpls[key] = { title: body.title, body: body.body }; printEdited.add(key); return ok({ key, ...printTpls[key], is_default: false }) }
    if (method === 'delete') { printTpls[key] = { ...printDefaults[key] }; printEdited.delete(key); return ok({ key, ...printTpls[key], is_default: true }) }
  }
  if (url.startsWith('/settings/event-mail')) {
    const key = url.split('/')[3]
    if (key && method === 'put') { eventMailCfg[key] = { ...body }; return ok(eventMailCfg[key]) }
    return ok(eventMailCfg)
  }
  if (url === '/settings/sheets') {
    if (method === 'put') Object.assign(sheetsCfg, body)
    return ok(sheetsCfg)
  }
  if (url === '/marketing/auto/config' && (method === 'get' || method === 'put')) return ok({ fb: { connected: false, account: '', name: '', currency: '', synced: 0, err: '' }, gg: { key: 'mockggkey000000000000000000000000', account: '', name: '', synced: 0 }, gbp: { key: 'mockgbpkey00000000000000000000000', name: '', synced: 0, last: null }, rules: [{ k: 'nhà bè', b: 'nb' }], def_branch: 'q7', counts: { campaigns: 0, daily: 0 } })
  if (url === '/marketing/auto/fb-sync' && method === 'post') return ok({ ok: false, err: 'Chưa nhập token hoặc ID tài khoản quảng cáo', config: { fb: { connected: false, account: '', name: '', currency: '', synced: 0, err: '' }, gg: { key: 'mockggkey000000000000000000000000', account: '', name: '', synced: 0 }, gbp: { key: 'mockgbpkey00000000000000000000000', name: '', synced: 0, last: null }, rules: [], def_branch: 'q7', counts: { campaigns: 0, daily: 0 } } })
  if (url === '/marketing/auto/lead-keys' && method === 'get') return ok([])
  if (url === '/marketing/auto/lead-keys' && method === 'post') return ok({ id: 'lk1', key: 'mockleadkey0000000000000000000000000', branch_id: 'b-nb', label: 'KH Gym' })
  if (url === '/marketing/ads') {
    if (method === 'put') {
      const p = body.platform as keyof typeof mktAds
      mktAds[p] = { account_id: body.account_id, has_token: mktAds[p].has_token || !!body.token }
    }
    return ok(mktAds)
  }
  if (url === '/marketing/overview') {
    const mo = String(config.params?.month ?? new Date().toISOString().slice(0, 7))
    const [yy, mm] = mo.split('-').map(Number)
    const nowD = new Date()
    const cur = yy === nowD.getFullYear() && mm === nowD.getMonth() + 1
    const n = cur ? nowD.getDate() : new Date(yy, mm, 0).getDate()
    const dates = Array.from({ length: n }, (_, i) => `${mo}-${String(i + 1).padStart(2, '0')}`)
    const wave = (i: number, base: number, amp: number, seed: number) => Math.max(0, Math.round(base + amp * Math.sin(i * 0.9 + seed) + amp * 0.6 * Math.sin(i * 2.3 + seed * 2)))
    const fbDaily = dates.map((d, i) => { const form = wave(i, 1, 1.2, 1); const msgs = wave(i, 4, 3, 2); return { date: d, spend: wave(i, 330000, 120000, 3) * 1, results: form + msgs, form, msgs } })
    const ggDaily = dates.map((d, i) => ({ date: d, spend: i === n - 1 ? 10000 : wave(i, 68000, 14000, 4), results: i === n - 1 ? 0 : wave(i, 22, 8, 5), form: 0, msgs: 0 }))
    const sum = (a: { spend: number; results: number }[], k: 'spend' | 'results') => a.reduce((s, x) => s + x[k], 0)
    const mapsDaily = dates.map((d, i) => ({ date: d, maps: i < 5 ? 1200 + i * 200 : 0, search: i < 4 ? 90 : 0, calls: i < 4 ? 3 : 0, directions: i < 5 ? 30 - i * 4 : 0, web: i < 4 ? 2 : 0 }))
    const tot = (k: 'maps' | 'search' | 'calls' | 'directions' | 'web') => mapsDaily.reduce((s, x) => s + x[k], 0)
    return ok({
      month: mo, today: dates[n - 1], days: n,
      platforms: {
        facebook: { has_data: true, synced_at: Date.now() - 8 * 60000, spend: sum(fbDaily, 'spend'), prev_spend: Math.round(sum(fbDaily, 'spend') / 0.97), results: sum(fbDaily, 'results'), clicks: 2160, impressions: 79535, daily: fbDaily,
          campaigns: [{ name: 'TN-011126-video', status: 'active', kind: null, spend: 4100000, results: 52 }, { name: 'TN-011126', status: 'paused', kind: null, spend: 1500000, results: 27 }, { name: 'TN-111126 - Bản sao', status: 'active', kind: null, spend: 1400000, results: 22 }, { name: 'LLTC-Review phòng Gym - 091126', status: 'paused', kind: null, spend: 582000, results: 0 }] },
        google_ads: { has_data: true, synced_at: Date.now() - 7 * 3600000, spend: sum(ggDaily, 'spend'), prev_spend: Math.round(sum(ggDaily, 'spend') / 19.66), results: sum(ggDaily, 'results'), clicks: 1513, impressions: 88727, daily: ggDaily, campaigns: [] },
        maps: { has_data: true, synced_at: Date.now() - 15 * 86400000, data_until: `${mo}-07`, totals: { views: tot('maps') + tot('search'), calls: tot('calls'), directions: tot('directions'), web: tot('web'), msgs: 0, bookings: 0 }, prev: { views: Math.round((tot('maps') + tot('search')) / 0.27), calls: Math.round(tot('calls') / 0.18), directions: Math.round(tot('directions') / 0.23), web: Math.round(tot('web') / 0.25) }, daily: mapsDaily,
          campaigns: [{ name: 'Google Map TH Gym', status: 'active', kind: 'Performance Max', spend: 1576381, results: 538 }] },
      },
    })
  }
  if (url === '/marketing/metrics') {
    if (method === 'put') {
      const i = mktMetrics.findIndex((m) => m.month === body.month && m.channel === body.channel)
      if (i >= 0) mktMetrics[i] = body; else mktMetrics.push(body)
      return ok(body)
    }
    const mo = config.params?.month as string | undefined
    return ok(mo ? mktMetrics.filter((m) => m.month === mo) : mktMetrics)
  }
  if (url === '/permissions') {
    need('roles.read')
    return ok(ALL.map((k) => ({ key: k })))
  }
  if (url === '/zalo/config' && method === 'get') return ok(znsCfg)
  if (url === '/zalo/config' && method === 'put') {
    const b = body as { app_id: string; oa_id: string; test_phone: string; secret_key?: string; access_token?: string; refresh_token?: string; events: typeof znsCfg.events }
    Object.assign(znsCfg, { app_id: b.app_id, oa_id: b.oa_id, test_phone: b.test_phone, events: b.events })
    if (b.secret_key) znsCfg.has_secret_key = true
    if (b.access_token) znsCfg.has_access_token = true
    if (b.refresh_token) znsCfg.has_refresh_token = true
    return ok(znsCfg)
  }
  if (url === '/zalo/templates' && method === 'get') return ok([{ id: '301001', name: 'Xác nhận đăng ký gói', status: 'ENABLE' }, { id: '301002', name: 'Nhắc hết hạn gói tập', status: 'ENABLE' }, { id: '301003', name: 'Nhắc thanh toán', status: 'ENABLE' }, { id: '301004', name: 'Mẫu đang chờ duyệt', status: 'PENDING_REVIEW' }])
  if (url.endsWith('/preview') && url.startsWith('/zalo/templates/') && method === 'get') return ok({ url: 'https://zalo.me' })
  if (url === '/zalo/send' && method === 'post') return ok({ status: 'sent' })
  if (url.startsWith('/zalo/templates/') && method === 'get') return ok([{ name: 'customer_name', required: true }, { name: 'package', required: true }, { name: 'end_date', required: true }])
  if (url === '/zalo/oauth/start' && method === 'post') {
    Object.assign(znsCfg, { linked: true, oa_id: znsCfg.oa_id || 'OA-DEMO', has_access_token: true, has_refresh_token: true })
    return ok({ url: '/settings/zns?zalo=ok' })
  }
  if (url === '/zalo/oauth/unlink' && method === 'post') {
    Object.assign(znsCfg, { linked: false, oa_id: '', has_access_token: false, has_refresh_token: false })
    return ok(znsCfg)
  }
  if (url === '/invoices/config' && method === 'get') return ok({ cfg: invoiceCfg, has_pass: invoiceHasPass, vat_rates: [0, 5, 8, 10] })
  if (url === '/invoices/config' && method === 'put') {
    const { pass, ...rest } = body as typeof invoiceCfg & { pass?: string }
    if (!/^https:\/\//i.test(rest.base)) { fail(config, 400, 'BASE_HTTPS', 'Địa chỉ máy chủ Viettel phải bắt đầu bằng https://'); return ok(null) }
    Object.assign(invoiceCfg, rest)
    if (pass) invoiceHasPass = true
    return ok({ cfg: invoiceCfg, has_pass: invoiceHasPass, vat_rates: [0, 5, 8, 10] })
  }
  if (url === '/invoices/config/public' && method === 'get') return ok({ live: invoiceCfg.live, vat: invoiceCfg.vat, vat_rates: [0, 5, 8, 10] })
  if (url === '/invoices/issue' && method === 'post') {
    const b = body as { contract_id?: string; buyer: { name?: string; legalName?: string }; items: { name: string; gross: number; vat?: number }[] }
    const buyer = (b.buyer.legalName || b.buyer.name || '').trim()
    if (!buyer) { fail(config, 400, 'INVOICE_INVALID', 'Chưa có tên người mua'); return ok(null) }
    const items = b.items.map((x, i) => { const vat = x.vat ?? invoiceCfg.vat; const net = Math.round(x.gross / (1 + vat / 100)); return { line: i + 1, name: x.name, unit: 'Gói', qty: 1, vat, gross: x.gross, net, tax: x.gross - net, unitPrice: net } })
    const net = items.reduce((a, x) => a + x.net, 0)
    const tax = items.reduce((a, x) => a + x.tax, 0)
    const live = invoiceCfg.live
    const row = { id: `inv${invoiceRows.length + 1}`, contract_id: b.contract_id ?? null, status: (live ? 'issued' : 'test') as 'test' | 'issued', invoice_no: live ? `C26TAA${invoiceRows.length + 1}` : null, buyer_name: buyer, net, tax, total: net + tax, error: null, created_at: new Date().toISOString() }
    invoiceRows.unshift(row)
    return ok({ id: row.id, status: row.status, live, note: live ? null : 'Chế độ chạy thử: đã tính và kiểm tra, chưa gửi cho Viettel.', invoice_no: row.invoice_no, reservation_code: null, calc: { items, net, tax, total: net + tax }, words: 'Một triệu một trăm nghìn đồng' })
  }
  if (url === '/invoices' && method === 'get') return ok(invoiceRows.filter((r) => r.contract_id === (params as { contract_id?: string }).contract_id).map(({ contract_id: _c, ...r }) => r))
  if (url === '/zalo/logs') return ok(znsLogs)
  if (url === '/zalo/test') return ok({ status: znsCfg.has_access_token ? 'sent' : 'skipped', error: znsCfg.has_access_token ? undefined : 'not configured' })
  if (url === '/zalo/run-reminders') return ok({ sent: 2 })
  if (url === '/zalo/bot/config' && method === 'get') return ok(botCfg)
  if (url === '/zalo/bot/config' && method === 'put') {
    const b = body as { enabled: boolean; token?: string; bot_name: string; pt_group: string; branch_id: string; group_trainer: string; group_windows: string; clean_on?: boolean; clean_group?: string; clean_tpl?: Record<string, string>; shoot_on?: boolean; shoot_group?: string; shoot_boss?: string; pt_tpl?: Record<string, string>; shoot_tpl?: Record<string, string>; report_on?: boolean; report_script_url?: string; pt_on?: boolean }
    if (b.report_script_url !== undefined) botCfg.report_script_url = b.report_script_url
    if (b.pt_on !== undefined) botCfg.pt_on = b.pt_on
    botCfg.report_ready = !!botCfg.report_script_url
    botCfg.report_on = botCfg.report_ready
    if (b.enabled && ((!botCfg.has_token && !b.token) || !b.pt_group || !b.branch_id)) fail(config, 400, 'BOT_INCOMPLETE', 'Cần token, nhóm PT và chi nhánh để bật bot')
    if (b.token) { botCfg.has_token = true; botCfg.bot_label = 'Bot AI TH Gym' }
    Object.assign(botCfg, { enabled: b.enabled, bot_name: b.bot_name, pt_group: b.pt_group, branch_id: b.branch_id, group_trainer: b.group_trainer, group_windows: b.group_windows, clean_on: b.clean_on ?? botCfg.clean_on, clean_group: b.clean_group ?? botCfg.clean_group, clean_tpl: b.clean_tpl ? { ...botCfg.clean_tpl_default, ...b.clean_tpl } : botCfg.clean_tpl, pt_tpl: b.pt_tpl ? { ...botCfg.pt_tpl_default, ...b.pt_tpl } : botCfg.pt_tpl, shoot_tpl: b.shoot_tpl ? { ...botCfg.shoot_tpl_default, ...b.shoot_tpl } : botCfg.shoot_tpl, shoot_on: b.shoot_on ?? botCfg.shoot_on, shoot_group: b.shoot_group ?? botCfg.shoot_group, shoot_boss: b.shoot_boss ?? botCfg.shoot_boss })
    if (b.enabled) botCfg.state.lastPollAt = new Date().toISOString()
    return ok(botCfg)
  }
  if (url.startsWith('/sheetsync/')) {
    const sub = url.slice('/sheetsync/'.length)
    if (sub === 'config' && method === 'get') return ok(sheetSyncCfg)
    if (sub === 'config' && method === 'put') {
      const b = body as { write_on: boolean; bridge_url: string; pull_on: boolean; dump_url: string; branch_id: string }
      if (b.pull_on && !b.dump_url) { fail(config, 400, 'DUMP_URL_REQUIRED', 'Cần dán địa chỉ Web app của Apps Script để bật kéo dữ liệu từ Sheet'); return ok(null) }
      Object.assign(sheetSyncCfg, b)
      return ok(sheetSyncCfg)
    }
    if (sub === 'import-members' && method === 'post') {
      const dry = (body as { dry_run?: boolean }).dry_run !== false
      return ok({ dryRun: dry, counts: { exists: 3, created: 2, contracts: 2, skipped: 1, other_packages: 0 }, items: [
        { name: 'Nguyễn Thị Mai', phone: '0911000111', email: 'mai@example.test', action: 'create', reason: 'Tạo hội viên và PT NHÓM 10 BUỔI', total: 10, promo: 0, remaining: 4, packageName: 'PT NHÓM 10 BUỔI', end: '2027-01-15', status: 'active' },
        { name: 'Lê Thu Hà', phone: '0911000222', email: '', action: 'create', reason: 'Tạo hội viên và PT NHÓM 20 BUỔI cộng 2 buổi khuyến mãi', total: 22, promo: 2, remaining: 9, packageName: 'PT NHÓM 20 BUỔI', end: '2027-02-01', status: 'active' },
        { name: 'Trần Văn An', phone: '0911000333', email: '', action: 'exists', reason: 'Đã có hội viên trong app, giữ nguyên', total: 0, promo: 0, remaining: 0, packageName: '', end: null, status: null },
      ] })
    }
    if (sub === 'pending-members' && method === 'get') return ok(pendingSheetMembers)
    if (sub === 'pending-members/approve' && method === 'post') {
      const phone = (body as { phone: string }).phone
      const i = pendingSheetMembers.findIndex((m) => m.phone === phone)
      if (i < 0) { fail(config, 400, 'APPROVE_FAILED', 'Hội viên không còn trong danh sách chờ'); return ok(null) }
      pendingSheetMembers.splice(i, 1)
      return ok({ member_id: `m-${phone}`, code: 'HV1500' })
    }
    if (sub === 'script') return ok({ code: ["const SECRET = 'mock';", 'function doGet(e) {}'].join(String.fromCharCode(10)) })
    if (sub === 'pull-now') { sheetSyncCfg.last_pull_at = new Date().toISOString(); sheetSyncCfg.last_pull_counts = { classes: 4, registrations: 12 }; return ok({ ok: true, counts: sheetSyncCfg.last_pull_counts, unmatched: [] }) }
    if (sub === 'retry') return ok(sheetSyncCfg)
  }
  if (url === '/zalo/bot/report-script') return ok({ code: ["const SECRET = 'mock';", 'function doPost(e) {}'].join(String.fromCharCode(10)) })
  if (url === '/zalo/bot/report-preview') return ok(new Blob(['%PDF-1.4'], { type: 'application/pdf' }))
  if (url === '/zalo/bot/report-send') { botCfg.report_last = { month: '2026-10', url: 'https://drive.google.com/file/d/mock/view', at: new Date().toISOString() }; return ok({ month: '2026-10', url: botCfg.report_last.url }) }
  if (url === '/zalo/bot/check' || url === '/zalo/bot/send-test' || url === '/zalo/bot/send-test-clean' || url === '/zalo/bot/send-test-shoot') return ok({ ok: true, message: 'ok' })
  if (/^\/contracts\/[^/]+\/staff$/.test(url) && method === 'patch') return ok({})
  if (/^\/contracts\/[^/]+$/.test(url) && method === 'patch') { need('contracts.edit'); return ok({}) }
  if (url === '/attendance/face-jobs' && method === 'get') return ok([{ id: 'fj1', device_name: 'Máy Q7', status: 'done', message: null, created_at: new Date().toISOString() }])
  if (url === '/attendance/face-jobs' && method === 'post') return ok([{ id: 'fj2', status: 'pending' }])
  if (url === '/staff' || url.startsWith('/staff/')) {
    if (method === 'get') need('staff.read')
    else need('staff.manage')
    const month = String(params.month ?? new Date().toISOString().slice(0, 7))
    if (url === '/staff' && method === 'get') return ok({ month, prev_month: shiftMonth(month, -1), rows: staffRows(month) })
    if (url === '/staff' && method === 'post') {
      const b = body as { name: string; phone?: string | null; position: string; hired_on?: string | null; employee_no?: string | null; note?: string | null }
      staffBase.push({ user_id: nid('st'), name: b.name, phone: b.phone ?? null, position: b.position, active: true, hired_on: b.hired_on ?? null, left_on: null, note: b.note ?? null, employee_no: b.employee_no ?? null, rev: 0, contracts: 0, member: 0, newc: 0, sessions: 0, group: 0, clients: 0, left: 0, exp: 0, done: 0, noshow: 0, renew: null, debt: 0 })
      return ok(staffRows(month).find((r) => r.name === b.name))
    }
    const sm = /^\/staff\/([^/]+)$/.exec(url)
    if (sm) {
      const base = staffBase.find((x) => x.user_id === sm[1])
      if (!base) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy nhân viên')
      if (method === 'put') {
        const b = body as Partial<{ name: string; phone: string | null; position: string; hired_on: string | null; left_on: string | null; employee_no: string | null; note: string | null; active: boolean }>
        Object.assign(base!, b)
        return ok(staffRows(month).find((r) => r.user_id === sm[1]))
      }
      const row = staffRows(month).find((r) => r.user_id === sm[1])!
      const trend = Array.from({ length: 6 }, (_, i) => {
        const m = shiftMonth(month, i - 5)
        const rr = staffRows(m).find((r) => r.user_id === sm[1])!
        return { month: m, contracts_sold: rr.kpi.contracts_sold, revenue: rr.kpi.revenue, sessions_taught: rr.kpi.sessions_taught, new_customers: rr.kpi.new_customers }
      })
      const pt = row.position === 'pt_fulltime' || row.position === 'pt_parttime'
      const clients = pt ? Array.from({ length: Math.min(row.kpi.active_clients, 6) }, (_, i) => ({ member_id: 'm-' + i, member_code: 'HV' + (1400 + i), member_name: ['Lê Thị Ngọc Trang', 'Nguyễn Văn Đối', 'Hà Học Tiến', 'Phạm Hữu Sang', 'Đinh Công Tâm', 'Giang Hoàng'][i], package_name: i % 2 ? 'PT 1:1 - 20b' : 'PT 1:1 - 30b', contract_code: 'HP2601' + (10 + i), sessions_left: 4 + i * 3, end_date: '2027-01-' + String(10 + i), status: 'active' })) : []
      const contracts = Array.from({ length: Math.min(row.kpi.contracts_sold, 5) }, (_, i) => ({ id: 'c' + i, code: (pt ? 'HP2601' : 'HD2610') + (20 + i), member_name: ['Trần Thị Thu Hà', 'Nguyễn Minh Khoa', 'Tô Ngọc Diệp', 'Hà Sỹ Nguyên', 'Giang Hoàng'][i], package_name: pt ? 'PT 1:1 - 20b' : 'MEMBER 3 THÁNG + 1', total_amount: pt ? 9_900_000 : 1_990_000, paid_amount: pt ? 9_900_000 : 1_990_000, created_at: new Date().toISOString(), role: (pt ? 'pt' : 'sale') as 'pt' | 'sale' }))
      return ok({ staff: row, trend, clients, contracts })
    }
  }
  if (url.startsWith('/payroll')) {
    if (method === 'get') need('payroll.read')
    else need('payroll.manage')
    if (url === '/payroll/settings' && method === 'get') return ok(payrollSettings)
    if (url === '/payroll/settings' && method === 'put') { Object.assign(payrollSettings, body); return ok(payrollSettings) }
    if (url === '/payroll/profiles' && method === 'get') return ok(payrollStaff)
    const prm = /^\/payroll\/profiles\/([^/]+)$/.exec(url)
    if (prm && method === 'put') {
      const u = payrollStaff.find((x) => x.user_id === prm[1])
      if (!u) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy nhân viên')
      u!.profile = body as Record<string, unknown>
      return ok(u!.profile)
    }
    if (url === '/payroll/preview' && method === 'get') {
      const month = String(params.month ?? '')
      const rows = payrollRows(month)
      const keys = ['base_salary', 'member_sales', 'member_commission', 'marketing_commission', 'pt_sales', 'pt_immediate', 'pt_session_pay', 'pt_sessions_taught', 'group_classes', 'group_pay', 'gross', 'insurance', 'tax', 'penalty', 'adjustment', 'net'] as const
      const totals: Record<string, number> = {}
      for (const k of keys) totals[k] = rows.reduce((a, r) => a + (r[k] as number), 0)
      return ok({ month, status: payrollClosed.has(month) ? 'closed' : 'open', rows, totals })
    }
    if (url === '/payroll/pt-stats' && method === 'get') {
      const month = String(params.month ?? '')
      const mk = (id: string, name: string, position: string, n: number) => {
        const clients = Array.from({ length: n }, (_, i) => ({ contract_id: `${id}-c${i}`, contract_code: `HD${i + 1}`, member_id: `${id}-m${i}`, member_code: `HV${100 + i}`, member_name: `Học viên ${name} ${i + 1}`, package_name: 'PT 1:1 - 20 buổi', sessions_total: 20, sessions_left: 12 - i, taught_in_month: 4 + i, session_pay: (4 + i) * 90_000, end_date: '2027-02-28' }))
        const sales = n ? [{ contract_id: `${id}-s1`, contract_code: 'HD900', member_name: 'Nguyễn Văn Khách', package_name: 'PT 1:1 - 20 buổi', kind: 'pt' as const, amount: 12_000_000 }, { contract_id: `${id}-s2`, contract_code: 'HD901', member_name: 'Lê Thị Mới', package_name: 'MEMBER 3 THÁNG', kind: 'member' as const, amount: 3_000_000 }] : []
        const classes = n > 1 ? [{ id: `${id}-k1`, title: 'PT nhóm', start_at: `${month}-05T18:00:00+07:00` }, { id: `${id}-k2`, title: 'PT nhóm', start_at: `${month}-12T18:00:00+07:00` }] : []
        return { user_id: id, name, position, clients, sessions_taught: clients.reduce((a, c) => a + c.taught_in_month, 0), group_classes: classes.length, class_rate: 100_000, group_pay: classes.length * 100_000, session_pay: clients.reduce((a, c) => a + c.session_pay, 0), classes, member_sales: sales.filter((x) => x.kind === 'member').reduce((a, x) => a + x.amount, 0), pt_sales: sales.filter((x) => x.kind === 'pt').reduce((a, x) => a + x.amount, 0), sales }
      }
      return ok({ month, rows: [mk('pr-khanh', 'Khánh', 'pt_fulltime', 2), mk('pr-trang', 'Trang', 'pt_fulltime', 1), mk('pr-thinh', 'Thịnh', 'pt_parttime', 0)] })
    }
    if (url === '/payroll/adjustments' && method === 'put') {
      const b = body as { user_id: string; month: string; penalty: number; adjustment: number; note: string }
      if (payrollClosed.has(b.month)) fail(config, 409, 'PERIOD_CLOSED', 'Tháng đã chốt, không sửa được')
      payrollAdj[`${b.user_id}:${b.month}`] = { penalty: b.penalty, adjustment: b.adjustment, note: b.note || null }
      return ok(b)
    }
    if (url === '/payroll/refresh' && method === 'post') return ok({ month: (body as { month: string }).month, refreshed: true })
    if (url === '/payroll/sheet-config' && method === 'get') return ok(payrollSheetCfg)
    if (url === '/payroll/sheet-config' && method === 'put') { const b = body as { url: string; folder: string }; payrollSheetCfg.url = b.url; payrollSheetCfg.folder_id = b.folder; return ok(payrollSheetCfg) }
    if (url === '/payroll/sheet-script' && method === 'get') return ok({ code: "const SECRET = 'mock';" })
    if (url === '/payroll/sheets' && method === 'get') return ok({ month: String(params.month ?? ''), configured: !!payrollSheetCfg.url, status: payrollSheetCfg.url ? 'done' : null, at: new Date().toISOString(), error: null, url: payrollSheetCfg.url ? 'https://docs.google.com/spreadsheets/d/mock/edit' : null, staff: payrollStaff.map((u, i) => ({ user_id: u.user_id, name: u.name, url: payrollSheetCfg.url ? `https://docs.google.com/spreadsheets/d/mock/edit#gid=${i}` : null, error: null })) })
    if (url === '/payroll/sheets/retry' && method === 'post') return ok({ month: (body as { month: string }).month, status: 'running' })
    if (url === '/payroll/close' && method === 'post') { payrollClosed.add((body as { month: string }).month); return ok({ month: (body as { month: string }).month, status: 'closed', closed_at: new Date().toISOString() }) }
    if (url === '/payroll/reopen' && method === 'post') { payrollClosed.delete((body as { month: string }).month); return ok({ month: (body as { month: string }).month, status: 'open' }) }
    if (url === '/payroll/periods' && method === 'get') return ok([...payrollClosed].map((m) => ({ month: m, status: 'closed', closed_at: new Date().toISOString() })))
  }
  if (url === '/attendance/scans') {
    const first = !scanDemoShown
    scanDemoShown = true
    return ok({ now: new Date().toISOString(), items: first ? [{ id: 'sc1', employee_no: 'HV0389', scanned_at: new Date().toISOString(), result: 'allowed', reason: null, member: { id: 'm1', code: 'HV0389', name: 'Lê Thị Ngọc Trang', phone: '0907557550', has_photo: false, photo_version: null, package_name: 'MEMBER 3 THÁNG + 1', end_date: '2027-01-05', state: 'ok', sessions_left: null, debt: 400000 } }] : [] })
  }
  if (url === '/attendance/scan-preview') return ok({ member: { id: 'm1', code: 'HV0389', name: 'Lê Thị Ngọc Trang', phone: '0907557550', has_photo: false, photo_version: null, package_name: 'MEMBER 3 THÁNG + 1', end_date: '2027-01-05', state: 'ok', sessions_left: null, debt: 0, branch: { code: 'q7', name: 'Quận 7' } } })
  if (url === '/attendance/summary') return ok(attRows)
  const devPause = url.match(/^\/attendance\/devices\/([^/]+)\/pause$/)
  if (devPause && method === 'put') {
    const d = attDevices.find((x) => x.id === devPause[1]) as { paused?: boolean } | undefined
    if (d) d.paused = (body as { paused: boolean }).paused
    return ok({ id: devPause[1], paused: (body as { paused: boolean }).paused })
  }
  if (url === '/attendance/devices' && method === 'get') return ok(attDevices)
  if (url === '/attendance/devices' && method === 'post') {
    const b = body as { name: string; branch_id?: string }
    const bid = b.branch_id ?? 'b-nb'
    const d = { id: nid('dv'), name: b.name, branch_id: bid, branch_name: branches.find((x) => x.id === bid)?.name ?? '', device_key: Math.random().toString(16).slice(2).padEnd(32, '0'), last_seen_at: null as string | null }
    attDevices.push(d)
    return ok(d)
  }
  const dvm = url.match(/^\/attendance\/devices\/([^/]+)$/)
  if (dvm && method === 'delete') {
    const i = attDevices.findIndex((d) => d.id === dvm[1])
    if (i >= 0) attDevices.splice(i, 1)
    return ok({ ok: true })
  }
  if (url === '/attendance/punches' && method === 'get') return ok([{ id: 'p1', punched_at: new Date().toISOString(), source: 'device' }])
  if (url.startsWith('/attendance/punches')) return ok({ ok: true })
  const stm = url.match(/^\/attendance\/staff\/([^/]+)$/)
  if (stm) return ok({ user_id: stm[1], employee_no: (body as { employee_no: string | null }).employee_no })
  if (url === '/users' && method === 'get') {
    need('roles.read')
    return paged(config.params?.scope === 'login' ? adminUsers.filter((u) => u.roles.some((r) => ['super_admin', 'owner', 'receptionist'].includes(r.role))).map((u) => ({ ...u, has_stats_passcode: !!statsPass[u.id] })) : adminUsers)
  }
  const urm = url.match(/^\/users\/([^/]+)\/roles(?:\/(.+))?$/)
  if (urm) {
    need('roles.assign')
    const u = adminUsers.find((x) => x.id === urm[1])
    if (!u) fail(config, 404, 'NOT_FOUND', 'Không tìm thấy người dùng')
    if (method === 'post') {
      u!.roles.push({ id: nid('ur'), role: body.role, branch_id: body.branch_id ?? null })
      log(me.email, 'roles.assign', `${u!.email}:+${body.role}`)
      return ok(u)
    }
    if (method === 'delete') {
      u!.roles = u!.roles.filter((r) => r.id !== urm[2])
      log(me.email, 'roles.revoke', u!.email)
      return ok(u)
    }
  }
  if (url === '/audit-logs') {
    need('system.view_audit_log')
    let rows = audit.slice()
    if (params.actor) rows = rows.filter((a) => (a.actor_email ?? '').toLowerCase().includes(String(params.actor).toLowerCase()))
    if (params.action) rows = rows.filter((a) => a.action.toLowerCase().includes(String(params.action).toLowerCase()))
    if (params.from) rows = rows.filter((a) => a.created_at.slice(0, 10) >= String(params.from))
    if (params.to) rows = rows.filter((a) => a.created_at.slice(0, 10) <= String(params.to))
    return paged(rows)
  }

  return fail(config, 404, 'NOT_FOUND', 'Không tìm thấy')
}
