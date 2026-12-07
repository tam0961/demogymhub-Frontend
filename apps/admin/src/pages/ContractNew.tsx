import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api'
import { apiError } from '../lib/errors'
import { CreateFlowError, STEP_LABEL, runCreateContract, type CreateOutcome } from '../lib/contracts'
import { GENDER_LABEL, METHODS, METHOD_LABEL, isPtCategory, fmtDate, fmtMoney, parseMoney, todayISO, dobFromYear, validBirthYear, yearOfDob } from '../lib/format'
import { PackageOptions } from '../components/PackageOptions'
import { BANKS, bankReady, loadBank, transferContent, vietQrUrl } from '../lib/bank'
import { createIpadSession, getBranchIpad, getIpadSession, ipadUrl, setIpadStage } from '../lib/ipad'
import { QRImage } from '../components/QRImage'
import { IpadPairBox } from '../components/IpadPairBox'
import { PROMO_OPTIONS, addDays, defaultStart, promoAllowed, quote, renewedFromId, type Promo, type PromoType } from '../lib/promo'
import type { ProcessedPhoto } from '../lib/photo'
import { bodyHtml, templateKeyOf } from '../lib/printDoc'
import { useAuth } from '../context/AuthContext'
import { useBranch } from '../context/BranchContext'
import { usePermission } from '../context/usePermission'
import { SignaturePad } from '../components/SignaturePad'
import { FaceModal } from '../components/FaceModal'
import { MemberAvatar } from '../components/MemberAvatar'
import { Button, Field, Input, Modal, MoneyInput, Segmented, Select, Textarea, useToast } from '../components/ui'
import type { Gender, ListResp, Member, PayMethod, Pkg } from '../types'


export function BundleInfo({ pkg, runningEnd }: { pkg: Pkg; runningEnd: string | null }) {
  const b = pkg.bundled_member_package
  if (!b) return <div className="full pending-box" role="status">Gói PT này chưa gắn gói member; khách cần có gói member riêng để check-in.</div>
  return (
    <div className="full info-ok" role="status">
      Gói member đi kèm: {b.name} ({b.duration_days ?? 0} ngày). Hệ thống tự gán cho khách khi tạo hợp đồng.
      {runningEnd && <div>Sẽ nối tiếp sau khi gói member hiện tại hết hạn ngày {fmtDate(runningEnd)}.</div>}
    </div>
  )
}

export default function ContractNew({ memberId, onClose, onCreated }: { memberId?: string | null; onClose: () => void; onCreated: (contractId: string) => void }) {
  const { user } = useAuth()
  const { branchId } = useBranch()
  const { can } = usePermission()
  const toast = useToast()
  const branches = useMemo(() => user?.branches ?? [], [user])
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [ipadToken, setIpadToken] = useState('')
  const [ipadSigned, setIpadSigned] = useState(false)
  const [ipadPaired, setIpadPaired] = useState(false)
  const paidShown = useRef(false)
  const [mode, setMode] = useState<'new' | 'existing'>(memberId ? 'existing' : 'new')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [gender, setGender] = useState<Gender | ''>('')
  const [dob, setDob] = useState('')
  const [branch] = useState(branchId ?? branches[0]?.id ?? '')
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Member[]>([])
  const [member, setMember] = useState<Member | null>(null)
  const [email, setEmail] = useState('')
  const [emailTouched, setEmailTouched] = useState(false)
  const [pkgs, setPkgs] = useState<Pkg[]>([])
  const [pkgId, setPkgId] = useState('')
  const [start, setStart] = useState(todayISO())
  const [startTouched, setStartTouched] = useState(false)
  const [promoType, setPromoType] = useState<'' | PromoType>('')
  const [promoValue, setPromoValue] = useState('')
  const [note, setNote] = useState('')
  const [saleId, setSaleId] = useState('')
  const [collectorId, setCollectorId] = useState('')
  const [sales, setSales] = useState<{ id: string; name: string }[]>([])
  const [ptId, setPtId] = useState('')
  const [pts, setPts] = useState<{ id: string; name: string }[]>([])
  const [paid, setPaid] = useState('')
  const [paidTouched, setPaidTouched] = useState(false)
  const [nextPay, setNextPay] = useState('')
  const [method, setMethod] = useState<PayMethod>('cash')
  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null)
  const [faceId, setFaceId] = useState('')
  const [faceOpen, setFaceOpen] = useState(false)
  const [sig, setSig] = useState<string | null>(null)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [partial, setPartial] = useState<CreateOutcome | null>(null)
  const [showErr, setShowErr] = useState(false)
  const tpls = useRef<{ key: string; body: string }[]>([])
  useEffect(() => {
    api.get<{ data: { key: string; body: string }[] }>('/settings/print-templates').then((r) => { tpls.current = r.data.data }).catch(() => {})
  }, [])

  const existing = mode === 'existing'
  const effBranch = existing && member ? member.branch_id : branch

  useEffect(() => {
    if (!memberId) return
    api.get(`/members/${memberId}`).then((r) => setMember(r.data.data)).catch(() => {})
  }, [memberId])

  useEffect(() => {
    if (!startTouched) setStart(defaultStart(existing ? member : null))
  }, [member, existing, startTouched])

  useEffect(() => {
    if (!existing || memberId) return
    let stale = false
    const t = setTimeout(async () => {
      try {
        const { data } = await api.get<ListResp<Member>>('/members', { params: { q: q || undefined, branch_id: branchId ?? undefined, limit: 6 } })
        if (!stale) setResults(data.data)
      } catch {
        if (!stale) setResults([])
      }
    }, 150)
    return () => { stale = true; clearTimeout(t) }
  }, [q, existing, memberId, branchId])

  useEffect(() => {
    if (!effBranch) return
    api.get<ListResp<Pkg>>('/packages', { params: { branch_id: effBranch, active: true, limit: 200 } })
      .then((r) => {
        const list = r.data.data.filter((p) => p.active && !p.bundle_only && (!p.branch_id || p.branch_id === effBranch))
        setPkgs(list)
        setPkgId((cur) => (list.some((p) => p.id === cur) ? cur : ''))
      })
      .catch(() => setPkgs([]))
  }, [effBranch])

  const pkg = pkgs.find((p) => p.id === pkgId)
  const needsPt = pkg?.category === 'pt_1on1' || pkg?.category === 'pt_1on2'
  const isGroup = pkg?.category === 'pt_group' || pkg?.display_group === 'pt_group'
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  useEffect(() => {
    if (!emailTouched) setEmail(existing ? member?.email ?? '' : '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member?.id, existing])
  const cur = existing ? member?.current_contract : null
  const chainEnd = existing && renewedFromId(member) && cur?.end_date && cur.end_date >= todayISO() ? cur.end_date : null
  const runningEnd = cur && cur.status === 'active' && cur.end_date && cur.end_date >= todayISO() ? cur.end_date : null
  useEffect(() => {
    if (promoType && !promoAllowed(promoType, pkg?.type)) { setPromoType(''); setPromoValue('') }
  }, [pkg, promoType])
  useEffect(() => {
    if (!pkg) return
    const live = !!pkg.promo_type && (!pkg.promo_until || pkg.promo_until >= todayISO())
    setPromoType(live ? (pkg.promo_type as PromoType) : '')
    setPromoValue(live ? String(pkg.promo_value ?? '') : '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pkgId])

  const promoNum = parseMoney(promoValue)
  const promo: Promo | null = promoType && promoNum > 0 ? { type: promoType, value: promoNum } : null
  const promoErr = promoType === 'percent' && promoNum > 100 ? 'Tối đa 100%' : ''
  const defaultPaid = quote(pkg, promo, 0, start).total
  const qt = quote(pkg, promo, paidTouched ? parseMoney(paid) : defaultPaid, start)
  const nextPayDate = nextPay || addDays(todayISO(), 25)
  const nameOk = existing ? !!member : name.trim().length > 1
  const phoneOk = existing ? true : phone.trim().length >= 8
  const memberGender = existing ? member?.gender || gender : gender
  const memberDob = existing ? yearOfDob(member?.dob) || dob : dob
  const genderOk = !needsPt || !!memberGender
  const dobOk = !needsPt || validBirthYear(memberDob)
  const pkgOk = !!pkg
  const startOk = !!start
  const saleOk = !!saleId || sales.length === 0
  const collectorOk = qt.paid <= 0 || !!collectorId || sales.length === 0
  const ptOk = !needsPt || !!ptId || pts.length === 0
  const emailReq = isGroup || needsPt
  const emailReqOk = emailReq ? emailOk : !email.trim() || emailOk
  const missingCount = [nameOk, phoneOk, pkgOk, startOk, saleOk, collectorOk, ptOk, emailReqOk, genderOk, dobOk].filter((x) => !x).length
  const canNext = missingCount === 0 && !promoErr
  const goNext = () => {
    if (!canNext) {
      setShowErr(true)
      window.setTimeout(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0)
      return
    }
    setStep(needsTransfer ? 2 : 3)
  }
  const who = existing ? member?.name ?? '' : name.trim()
  const promoLabel = PROMO_OPTIONS.find((o) => o.value === promoType)
  const photoThumb = existing
    ? member ? <MemberAvatar member={member} size={44} /> : null
    : photo ? <img className="avatar" style={{ width: 44, height: 44 }} src={photo.dataUrl} alt="Ảnh hội viên" /> : null
  const curFaceId = existing ? member?.face_id ?? '' : faceId
  const hasPhoto = existing ? !!member?.has_photo : !!photo
  const faceNote = `${hasPhoto ? (existing ? 'Đã có ảnh.' : 'Đã chọn ảnh.') : 'Chưa có ảnh.'}${curFaceId ? ` Face ID: ${curFaceId}.` : ''}`

  const saveFace = async (r: { photo: ProcessedPhoto | null; faceId: string }) => {
    if (!existing || !member) {
      setPhoto(r.photo ?? photo)
      setFaceId(r.faceId)
      return
    }
    const merge = (m: Member) => setMember((prev) => (prev ? { ...prev, ...m, current_contract: m.current_contract ?? prev.current_contract, branch: m.branch ?? prev.branch } : prev))
    if (r.photo) merge((await api.put(`/members/${member.id}/photo`, { content_type: r.photo.content_type, image_base64: r.photo.image_base64 })).data.data)
    const nf = r.faceId || null
    if ((member.face_id ?? null) !== nf) merge((await api.patch(`/members/${member.id}`, { face_id: nf })).data.data)
  }

  useEffect(() => {
    if (!effBranch) return
    let alive = true
    api.get<{ data: { id: string; name: string }[] }>('/contracts/sale-staff', { params: { branch_id: effBranch } })
      .then((r) => { if (alive) setSales(r.data.data) })
      .catch(() => { if (alive) setSales([]) })
    api.get<{ data: { id: string; name: string }[] }>('/contracts/pt-staff', { params: { branch_id: effBranch } })
      .then((r) => { if (alive) setPts(r.data.data) })
      .catch(() => { if (alive) setPts([]) })
    return () => { alive = false }
  }, [effBranch])

  const finish = async (withSignature: boolean) => {
    if (!pkg) return
    setBusy(true)
    setErr('')
    try {
      const groupEmail = emailOk ? email.trim().toLowerCase() : ''
      if (existing && member && groupEmail && groupEmail !== (member.email ?? '').toLowerCase()) {
        try {
          await api.patch(`/members/${member.id}`, { email: groupEmail })
        } catch (e) {
          setErr(`Không lưu được email hội viên: ${apiError(e).message}`)
          setBusy(false)
          return
        }
      }
      if (existing && member && needsPt) {
        const fix = { ...(!member.dob && dobFromYear(dob) ? { dob: dobFromYear(dob)! } : {}), ...(!member.gender && gender ? { gender } : {}) }
        if (Object.keys(fix).length) {
          try {
            await api.patch(`/members/${member.id}`, fix)
          } catch (e) {
            setErr(`Không lưu được ngày sinh, giới tính: ${apiError(e).message}`)
            setBusy(false)
            return
          }
        }
      }
      const out = await runCreateContract(
        (url, body) => api.post(url, body),
        {
          member: existing && member ? { id: member.id } : { name, phone, gender, dob: dobFromYear(dob) ?? undefined, branch_id: branch },
          email: !existing && groupEmail ? groupEmail : null,
          package_id: pkg.id,
          promo,
          renewed_from_id: existing ? renewedFromId(member) : null,
          photo: !existing && photo ? { content_type: photo.content_type, image_base64: photo.image_base64 } : null,
          faceId: !existing ? faceId.trim() || null : null,
          sale_user_id: saleId || null,
          pt_user_id: needsPt ? ptId || null : null,
          note, signature: withSignature ? sig : null, paid: withSignature ? qt.paid : 0, method, collector_user_id: collectorId || null,
          canApprove: can('contracts.approve'), startDate: start,
        },
        (e) => apiError(e).message,
        (url, body) => api.put(url, body),
      )
      out.notes.forEach((n) => toast(n))
      toast(out.activated ? 'Đã tạo và kích hoạt hợp đồng' : 'Đã tạo hợp đồng')
      onCreated(out.contractId as string)
    } catch (e) {
      if (e instanceof CreateFlowError) {
        setPartial(e.outcome)
        const kept = [e.outcome.memberId && 'hội viên mới', e.outcome.contractId && 'hợp đồng', e.outcome.signed && 'chữ ký', e.outcome.paymentId && 'phiếu thu'].filter(Boolean)
        setErr(`Không thể ${STEP_LABEL[e.step]}: ${e.message}.${kept.length ? ` Đã lưu: ${kept.join(', ')}. Hãy mở hợp đồng để hoàn tất các bước còn lại.` : ''}`)
      } else setErr('Có lỗi xảy ra, hãy thử lại.')
    } finally {
      setBusy(false)
    }
  }

  const bank = loadBank()
  const needsTransfer = (method === 'transfer' || method === 'vietqr') && qt.paid > 0
  const content = transferContent(who, pkg?.name ?? '')
  const bankName = BANKS.find((b) => b.code === bank.bank)?.name ?? bank.bank

  useEffect(() => {
    if (step === 1 || ipadToken) return
    getBranchIpad(branch).catch(() => null).then((t) => {
      if (t) { setIpadPaired(true); setIpadToken(t); return }
      return createIpadSession().then(setIpadToken).catch(() => setIpadToken(''))
    })
  }, [step, ipadToken, branch])

  useEffect(() => {
    if (!ipadToken) return
    if (step === 2 && pkg && bankReady(bank)) {
      setIpadStage(ipadToken, 'pay', { amount: qt.paid, content, bankName, account: bank.account, holder: bank.holder, qrUrl: vietQrUrl(bank, qt.paid, content) }).catch(() => {})
    } else if (step === 3 && pkg) {
      const rows: [string, string][] = [
        ['Họ và tên', who], ['Gói tập', pkg.name],
        ['Thời hạn', `${fmtDate(start)}${qt.endDate ? ` đến ${fmtDate(qt.endDate)}` : `, ${qt.sessions ?? 0} buổi`}`],
        ['Giá trị', fmtMoney(qt.total)], ['Đã thanh toán', fmtMoney(qt.paid)], ['Còn thiếu', fmtMoney(qt.remain)],
      ]
      setIpadSigned(false)
      const tpl = tpls.current.find((t) => t.key === templateKeyOf(pkg.category))
      const docHtml = tpl ? bodyHtml(tpl.body, {
        chi_nhanh: branches.find((b) => b.id === branch)?.name ?? '', ten_hoi_vien: who, ma_hoi_vien: existing ? member?.code ?? '' : '(cấp khi lưu)', sdt: existing ? member?.phone ?? '' : phone,
        ma_hop_dong: '(cấp khi lưu)', goi_tap: pkg.name, ngay_bat_dau: fmtDate(start), ngay_het_han: qt.endDate ? fmtDate(qt.endDate) : '-',
        tong_tien: fmtMoney(qt.total), da_thanh_toan: fmtMoney(qt.paid), con_thieu: fmtMoney(qt.remain),
        nhan_vien_sale: sales.find((u) => u.id === saleId)?.name ?? '-', pt_phu_trach: pts.find((u) => u.id === ptId)?.name ?? '-', ngay_in: fmtDate(todayISO()),
        gioi_tinh: existing ? '-' : gender ? (GENDER_LABEL as Record<string, string>)[gender] ?? '-' : '-', ngay_sinh: existing ? '-' : dob ? fmtDate(dob) : '-', email: existing ? member?.email ?? '-' : email || '-',
        so_buoi: qt.sessions != null ? String(qt.sessions) : '-', so_thang: qt.endDate ? String(Math.max(1, Math.round((Date.parse(qt.endDate) - Date.parse(start)) / 86400000 / 30.4))) : '-', loai_hop_dong: existing && renewedFromId(member) ? 'Gia hạn' : 'Mới',
        han_thanh_toan: nextPay ? fmtDate(nextPay) : '-', gia_tri_goi: fmtMoney(qt.gross), giam_gia: fmtMoney(qt.discount), phuong_thuc: qt.paid > 0 ? METHOD_LABEL[method] : '-',
        bao_luu_tu: '-', bao_luu_den: '-', phi_bao_luu: '-', so_buoi_con: '-', so_ngay_con: '-',
        so_ngay_bao_luu: '-', ly_do: '-', nguoi_nhan: '-', sdt_nguoi_nhan: '-', phi_chuyen_nhuong: '-',
      }) : undefined
      if (paidShown.current) {
        paidShown.current = false
        setIpadStage(ipadToken, 'paid', { title: 'Đã nhận thanh toán', rows: [['Họ và tên', who], ['Gói tập', pkg.name], ['Số tiền', fmtMoney(qt.paid)]] }).catch(() => {})
        const t = window.setTimeout(() => { setIpadStage(ipadToken, 'sign', { title: 'Hợp đồng hội viên', rows, docHtml }).catch(() => {}) }, 3000)
        return () => window.clearTimeout(t)
      }
      setIpadStage(ipadToken, 'sign', { title: 'Hợp đồng hội viên', rows, docHtml }).catch(() => {})
    } else {
      setIpadStage(ipadToken, 'idle', null).catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, ipadToken])

  useEffect(() => {
    if (!ipadToken || !ipadPaired) return
    return () => { setIpadStage(ipadToken, 'idle', null).catch(() => {}) }
  }, [ipadToken, ipadPaired])

  useEffect(() => {
    if (!ipadToken || step !== 3) return
    const id = window.setInterval(() => {
      getIpadSession(ipadToken).then((r) => {
        if (r.stage === 'signed' && r.signature) { setSig(r.signature); setConsent(true); setIpadSigned(true) }
      }).catch(() => {})
    }, 2000)
    return () => window.clearInterval(id)
  }, [ipadToken, step])

  const ipadPanel = ipadToken && ipadPaired ? (
    <div className="ipad-box"><div><div className="cell-main">Đã gửi lên iPad quầy lễ tân</div><div className="hint-muted">Mã QR chuyển khoản và bước ký tên đều hiện trên iPad.</div></div></div>
  ) : ipadToken ? (
    <>
      <IpadPairBox branchId={branch} token={null} onChanged={() => { setIpadPaired(false); setIpadToken('') }} />
    <div className="ipad-box">
      <QRImage text={ipadUrl(ipadToken)} size={110} />
      <div>
        <div className="cell-main">Mở trên iPad cho khách</div>
        <div className="ipad-link hint-muted">{ipadUrl(ipadToken)}</div>
        <Button small onClick={() => navigator.clipboard?.writeText(ipadUrl(ipadToken)).then(() => toast('Đã sao chép liên kết iPad')).catch(() => {})}>Sao chép liên kết</Button>
      </div>
    </div>
    </>
  ) : null

  const footer =
    partial?.contractId ? (
      <>
        <Button onClick={onClose}>Đóng</Button>
        <Button variant="primary" onClick={() => onCreated(partial.contractId as string)}>Mở hợp đồng</Button>
      </>
    ) : step === 1 ? (
      <>
        <Button onClick={onClose}>Hủy</Button>
        <Button variant="primary" onClick={goNext}>Tiếp tục</Button>
      </>
    ) : step === 2 ? (
      <>
        <Button onClick={() => setStep(1)} disabled={busy}>Quay lại</Button>
        <Button variant="primary" onClick={() => { paidShown.current = true; setStep(3) }}>Đã nhận tiền, tiếp tục</Button>
      </>
    ) : (
      <>
        <Button onClick={() => setStep(needsTransfer ? 2 : 1)} disabled={busy}>Quay lại</Button>
        <Button onClick={() => finish(false)} disabled={busy}>Bỏ qua, ký sau</Button>
        <Button variant="primary" disabled={busy || !sig || !consent} onClick={() => finish(true)}>{busy ? 'Đang xử lý...' : 'Hoàn tất'}</Button>
      </>
    )

  return (
    <>
    <Modal title="Tạo hợp đồng mới" size="large" onClose={onClose} footer={footer}>
      <ol className="wiz-steps" aria-label="Các bước">
        <li aria-current={step === 1 ? 'step' : undefined}>1. Nhập thông tin</li>
        {needsTransfer && <li aria-current={step === 2 ? 'step' : undefined}>2. Chuyển khoản</li>}
        <li aria-current={step === 3 ? 'step' : undefined}>{needsTransfer ? 3 : 2}. Ký xác nhận</li>
      </ol>
      {err && <div className="form-error" role="alert" style={{ marginBottom: 12 }}>{err}</div>}

      {step === 1 && (
        <div className="cn-form cn-grid">
          {!memberId && (
            <div className="cn-mode">
              <Segmented fill ariaLabel="Loại hội viên" value={mode} onChange={(v) => { setMode(v); setMember(null) }} options={[{ value: 'new', label: 'Hội viên mới' }, { value: 'existing', label: 'Hội viên đã có' }]} />
            </div>
          )}
          {(
            <>
              {showErr && missingCount > 0 && <div className="form-error" role="alert">Còn {missingCount} ô bắt buộc (*) chưa nhập, đã khoanh đỏ.</div>}
              <section className="cn-box">
              <h3 className="cn-box-title">Khách hàng</h3>
              <div className="form-grid cols-3">
              <Field label="Họ và tên" htmlFor="cn-name" required>
                <Input id="cn-name" required invalid={showErr && !nameOk} autoFocus readOnly={existing && !!member} placeholder={existing && !member ? 'Gõ tên, SĐT hoặc mã để tìm hội viên' : undefined} value={existing ? (member ? member.name : q) : name} onChange={(e) => (existing ? setQ(e.target.value) : setName(e.target.value))} />
                {existing && !member && !memberId && q.trim().length >= 1 && (
                  <ul className="pick-list pick-drop">
                    {results.map((m) => (
                      <li key={m.id}><button type="button" className="pick" onClick={() => setMember(m)}><b>{m.name}</b><span className="cell-sub">{m.code} - {m.phone}</span></button></li>
                    ))}
                    {results.length === 0 && <li className="hint-muted" style={{ padding: 8 }}>Không tìm thấy hội viên</li>}
                  </ul>
                )}
              </Field>
              <Field label="Số điện thoại" htmlFor="cn-phone" required={!existing}><Input id="cn-phone" invalid={showErr && !phoneOk} type="tel" inputMode="tel" placeholder="0903123456" readOnly={existing} value={existing ? member?.phone ?? '' : phone} onChange={(e) => setPhone(e.target.value)} /></Field>
              <Field label="Giới tính" htmlFor="cn-gender" required={needsPt} error={showErr && !genderOk ? 'Gói PT cần giới tính khách' : undefined}>
                <Segmented<string> fill ariaLabel="Giới tính" disabled={existing && !!member?.gender} value={memberGender} options={[{ value: 'male', label: 'Nam' }, { value: 'female', label: 'Nữ' }]} onChange={(v) => setGender((v === gender ? '' : v) as Gender | '')} />
              </Field>
              <div className="full face-row">
                <div className="face-line">
                  <div className="face-col">
                    <div className="face-label">Ảnh và khuôn mặt <span className="hint-muted">{faceNote}</span></div>
                    <div className="face-btn">
                      {photoThumb}
                      <Button onClick={() => setFaceOpen(true)} disabled={existing && (!member || !can('members.update'))}>{curFaceId ? 'Cập nhật khuôn mặt' : 'Tạo khuôn mặt'}</Button>
                    </div>
                  </div>
                  <Field label="Năm sinh" htmlFor="cn-dob" required={needsPt} error={showErr && !dobOk ? 'Gói PT cần năm sinh khách (4 chữ số)' : undefined}>
                    <Input id="cn-dob" inputMode="numeric" maxLength={4} placeholder="Ví dụ: 1998" invalid={showErr && !dobOk} readOnly={existing && !!member?.dob} value={memberDob} onChange={(e) => setDob(e.target.value.replace(/\D/g, ''))} />
                  </Field>
                  <Field label="Email" htmlFor="cn-email" required={emailReq} error={email.trim() && !emailOk ? 'Email chưa đúng định dạng' : undefined}>
                    <Input id="cn-email" type="email" placeholder="Email hội viên" required={emailReq} invalid={(showErr && !emailReqOk) || (!!email.trim() && !emailOk)} value={email} onChange={(e) => { setEmailTouched(true); setEmail(e.target.value) }} />
                  </Field>
                </div>
              </div>
              </div>
              </section>
              <section className="cn-box">
              <h3 className="cn-box-title">Gói tập</h3>
              <div className="form-grid cols-3">
              <Field label="Gói tập" htmlFor="cn-pkg" required hint={pkgs.length === 0 ? 'Chi nhánh này chưa có gói đang bán' : pkg && pkg.price === 0 ? 'Gói này có giá 0 ₫, hãy kiểm tra lại trước khi tiếp tục' : undefined}>
                <Select id="cn-pkg" aria-invalid={showErr && !pkgOk ? true : undefined} value={pkgId} onChange={(e) => setPkgId(e.target.value)}>
                  <option value="">Chọn gói tập</option>
                  <PackageOptions pkgs={pkgs} />
                </Select>
              </Field>
              <Field label={<>Ngày bắt đầu<span className="req" aria-hidden="true"> *</span>{chainEnd && <small className="hint-muted" style={{ marginLeft: 6, fontWeight: 400, fontSize: 11, whiteSpace: "nowrap" }}>Nối tiếp gói cũ, HH {fmtDate(chainEnd).slice(0, 5)}</small>}</>} htmlFor="cn-start"><Input id="cn-start" invalid={showErr && !startOk} type="date" value={start} onChange={(e) => { setStart(e.target.value); setStartTouched(true) }} /></Field>
              <Field label="Ngày hết hạn" htmlFor="cn-end">
                <Input id="cn-end" readOnly value={pkg ? (qt.endDate ? fmtDate(qt.endDate) : 'Tính khi kích hoạt') : ''} />
              </Field>
              <div className="full cn-slot">{pkg && isPtCategory(pkg.category) && <BundleInfo pkg={pkg} runningEnd={runningEnd} />}</div>
              <Field label="Nhân viên sale" htmlFor="cn-sale" required={sales.length > 0}>
                <Select id="cn-sale" aria-invalid={showErr && !saleOk ? true : undefined} value={saleId} onChange={(e) => { setSaleId(e.target.value); setCollectorId(e.target.value) }}>
                  <option value="">Chọn nhân viên sale</option>
                  {sales.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </Select>
              </Field>
              <Field label="Khuyến mãi" htmlFor="cn-promo">
                <Select id="cn-promo" value={promoType} onChange={(e) => { setPromoType(e.target.value as '' | PromoType); setPromoValue('') }}>
                  {PROMO_OPTIONS.map((o) => <option key={o.value} value={o.value} disabled={!promoAllowed(o.value, pkg?.type)}>{o.label}</option>)}
                </Select>
              </Field>
              {promoType && (
                <Field label={promoLabel?.valueLabel ?? 'Giá trị'} htmlFor="cn-promo-val" error={promoErr}>
                  {promoType === 'amount'
                    ? <MoneyInput id="cn-promo-val" invalid={!!promoErr} placeholder="0 ₫" value={promoValue} onValueChange={setPromoValue} />
                    : <Input id="cn-promo-val" inputMode="numeric" invalid={!!promoErr} placeholder="0" value={promoValue} onChange={(e) => setPromoValue(e.target.value)} />}
                </Field>
              )}
              {needsPt && (
                <Field label="Nhân viên PT phụ trách" htmlFor="cn-pt" required={pts.length > 0}>
                  <Select id="cn-pt" aria-invalid={showErr && !ptOk ? true : undefined} value={ptId} onChange={(e) => setPtId(e.target.value)}>
                    <option value="">Chọn PT phụ trách</option>
                    {pts.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </Select>
                </Field>
              )}
              </div>
              </section>
              <section className="cn-box">
              <h3 className="cn-box-title">Thanh toán</h3>
              <div className="cn-money">
                <div className="cn-money-item"><span className="cn-money-label">Thành tiền</span><b className="cn-money-val">{fmtMoney(qt.total)}</b></div>
                <div className="cn-money-item cn-money-in">
                  <label className="cn-money-label" htmlFor="cn-paid">Thu ngay</label>
                  <MoneyInput id="cn-paid" placeholder="0 ₫" value={paidTouched ? paid : defaultPaid ? String(defaultPaid) : ''} onValueChange={(v) => { setPaidTouched(true); setPaid(v) }} />
                </div>
                <div className="cn-money-item"><span className="cn-money-label">Còn thiếu</span><b className={`cn-money-val ${pkg && qt.remain === 0 ? 'ok' : 'bad'}`}>{pkg && qt.remain === 0 ? 'Đã thu đủ' : fmtMoney(qt.remain)}</b></div>
              </div>
              <div className="form-grid cols-3">
              <Field label="Ngày thanh toán" htmlFor="cn-pdate"><Input id="cn-pdate" type="date" readOnly value={todayISO()} /></Field>
              <Field label="Nhân viên thu" htmlFor="cn-staff" required={qt.paid > 0 && sales.length > 0}>
                <Select id="cn-staff" aria-invalid={showErr && !collectorOk ? true : undefined} value={collectorId} onChange={(e) => setCollectorId(e.target.value)}>
                  <option value="">Chọn nhân viên thu</option>
                  {sales.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </Select>
              </Field>
              <Field label="Hình thức thanh toán" htmlFor="cn-method">
                <Select id="cn-method" value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
                  {METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
                </Select>
              </Field>
              {qt.remain > 0 && (
                <Field label="Ngày đóng tiếp theo" htmlFor="cn-next" hint={nextPay ? undefined : 'Thời hạn thanh toán 25 ngày'}><Input id="cn-next" type="date" min={todayISO()} value={nextPayDate} onChange={(e) => setNextPay(e.target.value)} /></Field>
              )}
              <Field label="Ghi chú" htmlFor="cn-note" full><Textarea id="cn-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
              </div>
              </section>
            </>
          )}
        </div>
      )}

      {step === 2 && pkg && (
        <div className="stack">
          <div className="transfer-step">
            {bankReady(bank) ? (
              <>
                <img className="transfer-qr" src={vietQrUrl(bank, qt.paid, content)} alt="Mã QR chuyển khoản" width={260} height={260} />
                <dl className="kv">
                  <dt>Ngân hàng</dt><dd>{bankName}</dd>
                  <dt>Số tài khoản</dt><dd><b>{bank.account}</b></dd>
                  <dt>Chủ tài khoản</dt><dd>{bank.holder}</dd>
                  <dt>Số tiền</dt><dd><b>{fmtMoney(qt.paid)}</b></dd>
                  <dt>Nội dung</dt><dd><b>{content}</b></dd>
                </dl>
              </>
            ) : (
              <div className="form-error" role="alert">Chưa cài đặt tài khoản ngân hàng của công ty. Vào Thiết lập, mục Tài khoản ngân hàng để nhập, rồi quay lại tạo hợp đồng.</div>
            )}
          </div>
          {ipadPanel}
          <p className="hint-muted">Khách quét mã để chuyển khoản (trên màn hình này hoặc trên iPad). Khi tiền đã về tài khoản, bấm "Đã nhận tiền, tiếp tục".</p>
        </div>
      )}
      {step === 3 && pkg && (
        <div className="stack">
          <div className="contract-sheet">
            <h3>TH Gym &amp; Fitness, hợp đồng hội viên</h3>
            <dl className="kv">
              <dt>Mã hợp đồng</dt><dd>(tự sinh khi hoàn tất)</dd>
              <dt>Họ và tên</dt><dd><b>{who}</b></dd>
              <dt>Gói tập</dt><dd>{pkg.name}</dd>
              <dt>Thời hạn</dt><dd>{fmtDate(start)}{qt.endDate ? ` đến ${fmtDate(qt.endDate)}` : `, ${qt.sessions ?? 0} buổi`}</dd>
              <dt>Giá trị</dt><dd>{fmtMoney(qt.total)}{qt.discount > 0 ? ` (đã giảm ${fmtMoney(qt.discount)})` : ''}</dd>
              {promo && <><dt>Khuyến mãi</dt><dd>{promoLabel?.label}: {promoNum.toLocaleString('vi-VN')}</dd></>}
              <dt>Đã thanh toán</dt><dd>{fmtMoney(qt.paid)}{qt.paid > 0 ? `, ${METHOD_LABEL[method]}` : ''}</dd>
              {qt.paid > 0 && <><dt>Nhân viên thu</dt><dd>{sales.find((u) => u.id === collectorId)?.name ?? user?.name ?? '-'}</dd></>}
              <dt>Còn thiếu</dt><dd>{fmtMoney(qt.remain)}</dd>
              {qt.remain > 0 && <><dt>Ngày đóng tiếp theo</dt><dd>{fmtDate(nextPayDate)}</dd></>}
            </dl>
          </div>
          {ipadPanel}
          <div>
            <div className="sig-label">Chữ ký của {who}</div>
            {ipadSigned && sig ? <div className="info-ok" role="status">Khách đã ký trên iPad. <img src={sig} alt="Chữ ký" style={{ height: 60, verticalAlign: 'middle' }} /></div> : <SignaturePad onChange={setSig} />}
          </div>
          <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />Hội viên đã đọc và đồng ý với nội dung hợp đồng.</label>
        </div>
      )}
    </Modal>
    {faceOpen && (
      <FaceModal member={existing ? member : null} initialPhoto={existing ? null : photo} initialFaceId={curFaceId} onSave={saveFace} onClose={() => setFaceOpen(false)} />
    )}
    </>
  )
}
