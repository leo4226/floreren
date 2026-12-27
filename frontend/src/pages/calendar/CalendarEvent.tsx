import type { CalendarEvent as Ev } from './calendarTypes'
import { EVENT_TYPE_BY_ID, EVENT_TYPE_UTILITY_KEY } from './calendarTypes'
import { agendaPlantName } from './workAgendaModel'
import { useT } from '../../context/LanguageContext'
import { resolveIconUrl } from '../../utils/icons'
import Glyph from '../../components/ui/Glyph'

export default function CalendarEvent({ ev }: { ev: Ev }) {
  const t = useT()
  const def = EVENT_TYPE_BY_ID[ev.type]
  const css = def?.cssClass ?? 'water'
  const iconSrc = resolveIconUrl(ev.plant_icon_variant) ?? (ev.plant_id ? '/icons/seed.svg' : null)
  const label = agendaPlantName(ev, t.locale) || t.utility[EVENT_TYPE_UTILITY_KEY[ev.type]] || ev.type
  const completed = ev.status === 'completed'

  return (
    <div
      className={`ev ${css}${completed ? ' completed' : ''}`}
      aria-label={completed ? `${label}, ${t.calendar.completedHistory}` : label}
    >
      {completed && (
        <span className="ev-completed-mark" aria-hidden="true">
          <Glyph name="check" size={10} />
        </span>
      )}
      {iconSrc && <span className="ev-icon"><img src={iconSrc} alt="" /></span>}
      <span className="ev-label">{label}</span>
    </div>
  )
}
