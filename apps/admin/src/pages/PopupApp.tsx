import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import ScanPopup from '../components/ScanPopup'

export default function PopupApp() {
  const { user, ready } = useAuth()
  if (!ready) return <div className="loading">Đang tải...</div>
  if (!user) return <Navigate to="/login" replace state={{ from: '/popup' }} />
  return <ScanPopup appMode />
}
