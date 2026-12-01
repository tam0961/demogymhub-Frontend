import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PayrollSheetSettings, PayrollSheetsSection } from '../pages/PayrollSheets'
import { ToastProvider } from '../components/Toast'

vi.mock('../lib/api', async () => {
  const ax = (await import('axios')).default
  const { mockAdapter: adapter } = await import('../mock/adapter')
  return { api: ax.create({ adapter, headers: { Authorization: 'Bearer t' } }) }
})

describe('payroll sheets', () => {
  it('asks to configure before any sheet exists', async () => {
    render(<ToastProvider><PayrollSheetsSection month="2026-11" nonce={0} /></ToastProvider>)
    await waitFor(() => expect(screen.getByText(/Chưa cấu hình/)).toBeTruthy())
  })

  it('saves the settings, then lists a link per staff member', async () => {
    render(<ToastProvider><PayrollSheetSettings canManage /></ToastProvider>)
    fireEvent.change(screen.getByLabelText(/Địa chỉ Web app Apps Script/), { target: { value: 'https://script.google.com/macros/s/abc/exec' } })
    fireEvent.click(screen.getByText('Lưu'))
    await waitFor(() => expect((screen.getByLabelText(/Địa chỉ Web app Apps Script/) as HTMLInputElement).value).toContain('/exec'))
    render(<ToastProvider><PayrollSheetsSection month="2026-11" nonce={0} /></ToastProvider>)
    await waitFor(() => expect(screen.getByText(/Mở Google Sheet tháng/)).toBeTruthy())
    expect(screen.getAllByText('Mở tab').length).toBeGreaterThan(0)
  })
})
