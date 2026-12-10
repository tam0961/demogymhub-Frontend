import { Suspense, lazy, type ComponentType } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { RequireAuth } from './components/Layout'
import PopupApp from './pages/PopupApp'
import { PermRoute } from './components/PermRoute'
import Audit from './pages/Audit'
import Closing from './pages/Closing'
import ContractDetail from './pages/ContractDetail'
import Contracts from './pages/Contracts'
import ForgotPassword from './pages/ForgotPassword'
import Forbidden from './pages/Forbidden'
import Login from './pages/Login'
import Me from './pages/Me'
import Members from './pages/Members'
import Leads from './pages/Leads'
import Expiring from './pages/Expiring'
import NotFound from './pages/NotFound'
import Packages from './pages/Packages'
import Payments from './pages/Payments'
import PtClasses from './pages/PtClasses'
import PublicBooking from './pages/PublicBooking'
import PtOne from './pages/PtOne'
import EventSettings from './pages/EventSettings'
import { ConnectSettings, ContractSettings, PaymentSettings } from './pages/SettingsCombos'
import ZnsSettings from './pages/ZnsSettings'
import PtDesk from './pages/PtDesk'
import RevenueServices from './pages/RevenueServices'
import OpsStats from './pages/OpsStats'
import WorkPerformance from './pages/WorkPerformance'
import MarketingStats from './pages/MarketingStats'
import IpadPage from './pages/IpadPage'
import Reports from './pages/Reports'
import ResetPassword from './pages/ResetPassword'
import Roles from './pages/Roles'
import Today from './pages/Today'
import PtApp from './pages/PtApp'
import { isTrainerOnly } from './lib/roles'
import { useAuth } from './context/AuthContext'
import Staff from './pages/Staff'
import Attendance from './pages/Attendance'
import Users from './pages/Users'
import Tickets from './pages/Tickets'
import DayTickets from './pages/DayTickets'
import Payroll from './pages/Payroll'

const pageModules = import.meta.glob('./pages/{Access,Debt}.tsx') as Record<string, () => Promise<{ default: ComponentType }>>
const optionalPage = (file: string) => lazy(pageModules[`./pages/${file}.tsx`] ?? (() => import('./pages/NotFound')))
const Access = optionalPage('Access')
const Debt = optionalPage('Debt')

function Home() {
  const { user } = useAuth()
  if (user && isTrainerOnly(user.roles)) return <Navigate to="/pt-app" replace />
  return <Today />
}

export default function App() {
  return (
    <Suspense fallback={<div className="loading">Đang tải...</div>}>
    <Routes>
      <Route path="/dang-ky-lop" element={<PublicBooking />} />
      <Route path="/booking" element={<PublicBooking />} />
      <Route path="/ipad" element={<IpadPage />} />
      <Route path="/ipad/:token" element={<IpadPage />} />
      <Route path="/pt-app" element={<PtApp />} />
      <Route path="/login" element={<Login />} />
      <Route path="/popup" element={<PopupApp />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<RequireAuth />}>
        <Route index element={<Home />} />
        <Route path="access" element={<PermRoute permission="checkins.read"><Access /></PermRoute>} />
        <Route path="pt" element={<Navigate to="/pt/one" replace />} />
        <Route path="settings/contract" element={<ContractSettings />} />
        <Route path="settings/contract/:tpl" element={<ContractSettings />} />
        <Route path="settings/payment" element={<PaymentSettings />} />
        <Route path="settings/connect" element={<ConnectSettings />} />
        <Route path="settings/terms" element={<Navigate to="/settings/contract" replace />} />
        <Route path="settings/print" element={<Navigate to="/settings/contract" replace />} />
        <Route path="settings/bank" element={<Navigate to="/settings/payment" replace />} />
        <Route path="settings/invoice" element={<Navigate to="/settings/payment" replace />} />
        <Route path="settings/devices" element={<Navigate to="/settings/connect" replace />} />
        <Route path="settings/sheets" element={<Navigate to="/settings/connect" replace />} />
        <Route path="settings/sheet-sync" element={<Navigate to="/settings/connect" replace />} />
        <Route path="settings/zns" element={<PermRoute permission="system.manage_settings"><ZnsSettings /></PermRoute>} />
        <Route path="settings/events" element={<PermRoute permission="system.manage_settings"><EventSettings /></PermRoute>} />
        <Route path="marketing/stats" element={<PermRoute permission="reports.view"><MarketingStats /></PermRoute>} />
        <Route path="pt/one"element={<PermRoute permission="pt_sessions.read"><PtOne /></PermRoute>} />
        <Route path="pt/desk" element={<PermRoute permission="pt_sessions.read"><PtDesk /></PermRoute>} />
        <Route path="reports/services" element={<PermRoute permission="reports.view"><RevenueServices /></PermRoute>} />
        <Route path="reports/ops" element={<PermRoute permission="reports.view"><OpsStats /></PermRoute>} />
        <Route path="reports/work" element={<PermRoute permission="reports.view"><WorkPerformance /></PermRoute>} />
        <Route path="pt/classes" element={<PermRoute permission="pt_sessions.read"><PtClasses /></PermRoute>} />
        <Route path="debt" element={<PermRoute permission="contracts.read"><Debt /></PermRoute>} />
        <Route path="day-tickets" element={<PermRoute permission="day_tickets.read"><DayTickets /></PermRoute>} />
        <Route path="tickets" element={<PermRoute permission="contracts.read"><Tickets /></PermRoute>} />
        <Route path="payroll" element={<PermRoute permission="payroll.read"><Payroll /></PermRoute>} />
        <Route path="members" element={<PermRoute permission="members.read"><Members /></PermRoute>} />
        <Route path="leads" element={<PermRoute permission="leads.read"><Leads /></PermRoute>} />
        <Route path="expiring" element={<PermRoute permission="reports.view"><Expiring /></PermRoute>} />
        <Route path="packages"element={<PermRoute permission="packages.read"><Packages /></PermRoute>} />
        <Route path="contracts" element={<PermRoute permission="contracts.read"><Contracts /></PermRoute>} />
        <Route path="contracts/new" element={<PermRoute permission="contracts.read"><Contracts /></PermRoute>} />
        <Route path="contracts/:id" element={<PermRoute permission="contracts.read"><ContractDetail /></PermRoute>} />
        <Route path="payments" element={<PermRoute permission="payments.read"><Payments /></PermRoute>} />
        <Route path="reports" element={<PermRoute permission="reports.view"><Reports /></PermRoute>} />
        <Route path="reports/closing" element={<PermRoute permission="reports.view"><Closing /></PermRoute>} />
        <Route path="staff" element={<PermRoute permission="staff.read"><Staff /></PermRoute>} />
        <Route path="attendance" element={<PermRoute permission="attendance.read"><Attendance /></PermRoute>} />
        <Route path="users" element={<PermRoute permission="roles.read"><Users /></PermRoute>} />
        <Route path="roles" element={<PermRoute permission="roles.read"><Roles /></PermRoute>} />
        <Route path="audit" element={<PermRoute permission="system.view_audit_log"><Audit /></PermRoute>} />
        <Route path="me" element={<Me />} />
        <Route path="403" element={<Forbidden />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
    </Suspense>
  )
}
