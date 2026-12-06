import { useAuth } from '../context/AuthContext'
import { useBranch } from '../context/BranchContext'
import { Panel } from './ui'
import { IpadPairBox, useBranchIpad } from './IpadPairBox'

export default function IpadDevice() {
  const { user } = useAuth()
  const { branchId } = useBranch()
  const branch = branchId || user?.branches.find((b) => b.code === 'q7')?.id || user?.branches[0]?.id || ''
  const { token, loaded, refresh } = useBranchIpad(branch)
  return (
    <Panel>
      <div className="ipad-plain">{!branch ? <p className="hint-muted">Chưa có chi nhánh.</p> : !loaded ? <p className="hint-muted">Đang kiểm tra iPad...</p> : <IpadPairBox branchId={branch} token={token} onChanged={refresh} />}</div>
    </Panel>
  )
}
