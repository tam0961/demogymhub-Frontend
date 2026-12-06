import { usePermission } from '../context/usePermission'
import Forbidden from './Forbidden'
import PrintTemplates from './PrintTemplates'
import BankSettings from './BankSettings'
import InvoiceSettings from './InvoiceSettings'
import Devices from './Devices'

function useSections(parts: [string, () => JSX.Element][]) {
  const { can } = usePermission()
  return parts.filter(([perm]) => can(perm)).map(([, render], i) => <section key={i} className="settings-block">{render()}</section>)
}

export function ContractSettings() {
  const out = useSections([['system.manage_settings', () => <PrintTemplates embedded />]])
  return out.length ? <>{out}</> : <Forbidden />
}

export function PaymentSettings() {
  const out = useSections([['roles.read', () => <BankSettings embedded />], ['system.manage_settings', () => <InvoiceSettings embedded />]])
  return out.length ? <>{out}</> : <Forbidden />
}

export function ConnectSettings() {
  const out = useSections([['devices.manage', () => <Devices embedded />]])
  return out.length ? <>{out}</> : <Forbidden />
}
