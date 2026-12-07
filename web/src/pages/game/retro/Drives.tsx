
import { Card, Section } from '../../../components/ui'
import type { RetroGame } from '../../../data/contract'
import { DriveField } from '../../../charts'
import { driveLede, driveText } from '../helpers'

export function DriveByDrive({ r }: { r: RetroGame }) {
  if (!r.drives?.length) return null
  return (
    <Section title="Drive by drive" help="One row per drive, in order. Away drives run left to right, home right to left.">
      <p className="mb-3 text-[15px]">{driveLede(r)}</p>
      <Card>
        <DriveField drives={r.drives} home={r.home} away={r.away} describe={driveText} />
      </Card>
    </Section>
  )
}
