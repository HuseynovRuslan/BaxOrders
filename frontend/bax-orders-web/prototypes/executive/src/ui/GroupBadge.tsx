import { Link } from 'react-router'
import { Building2 } from 'lucide-react'
import { groupName, type SiteGroupId } from '../data/siteGroups'

/**
 * Under a page's heading, while its figures are one group of objects only: which group, and the way back to every
 * object. Beside the monthly orders' approval (`package`) it also says what the approval is for: the whole month.
 */
export function GroupBadge({ id, everyObject, package: monthly = false }: { id: SiteGroupId; everyObject: string; package?: boolean }) {
  const name = <b className="font-semibold text-ink">{id === 'diger' ? groupName(id).toLocaleLowerCase('az') : groupName(id)}</b>
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-2xl bg-paper px-2.5 py-1 text-ink-2 ring-1 ring-line">
        <span className="inline-flex items-center gap-2">
          <Building2 aria-hidden="true" className="size-4 shrink-0 text-sea" />
          <span>Yalnız {name}{id === 'diger' ? '' : ' qrupu'}</span>
        </span>
        <Link to={everyObject} className="font-semibold text-sea underline-offset-4 hover:underline">bütün obyektlər üzrə bax</Link>
      </span>
      {monthly && <span className="text-xs text-muted">Təsdiq ayın bütün aylıq sifarişlərinə aiddir.</span>}
    </span>
  )
}
