import { createContext, useContext } from 'react'
import type { Locale, Localized } from '@domain/types.ts'
import { tx } from '@domain/i18n.ts'

const DICT = {
  firstName: ['First name', 'Име'],
  lastName: ['Last name', 'Фамилия'],
  email: ['Email', 'Имейл'],
  phone: ['Phone (optional)', 'Телефон (по желание)'],
  company: ['Company (optional)', 'Фирма (по желание)'],
  date: ['Date', 'Дата'],
  from: ['From', 'От'],
  to: ['To', 'До'],
  guests: ['Guests', 'Гости'],
  continue: ['Continue', 'Продължи'],
  briefPlaceholder: ['A one-day conference for 40 people with presentations, two coffee breaks and lunch…', 'Еднодневна конференция за 40 души с презентации, две кафе паузи и обяд…'],
  send: ['Send', 'Изпрати'],
  composer: ['Ask anything or change something…', 'Попитайте или променете нещо…'],
  choose: ['Choose', 'Избери'],
  chosen: ['Chosen', 'Избрано'],
  upTo: ['up to', 'до'],
  from_: ['from', 'от'],
  notAvailable: ['Not a perfect fit', 'Не е идеално'],
  setupTitle: ['Room setup', 'Подредба'],
  perPerson: ['per person', 'на човек'],
  perPack: ['per pack', 'на пакет'],
  each: ['each', 'бр.'],
  min: ['min.', 'мин.'],
  included: ['Included', 'Включено'],
  add: ['Add', 'Добави'],
  remove: ['Remove', 'Махни'],
  next: ['Next', 'Напред'],
  skip: ['Skip', 'Пропусни'],
  noThanks: ['No, thanks', 'Не, благодаря'],
  single: ['Single use', 'Единично'],
  double: ['Double use', 'Двойно'],
  rooms: ['Rooms', 'Стаи'],
  nights: ['Nights', 'Нощувки'],
  breakfast: ['Breakfast', 'Закуска'],
  yourEvent: ['Your event', 'Вашето събитие'],
  total: ['Total incl. VAT', 'Общо с ДДС'],
  estimate: ['Live estimate', 'Текуща оценка'],
  vat: ['VAT', 'ДДС'],
  net: ['Net', 'Нето'],
  noteForTeam: ['A note for the team (dietary needs, timings, anything else)', 'Бележка за екипа (хранителни нужди, график, друго)'],
  submit: ['Send my request', 'Изпрати запитването'],
  submitted: ['Request sent', 'Запитването е изпратено'],
  viewOffer: ['View offer', 'Виж офертата'],
  fixFirst: ['Please resolve these first:', 'Моля, първо коригирайте:'],
  edit: ['Edit', 'Промени'],
  thinking: ['Thinking…', 'Мисля…'],
  sections_package: ['Package', 'Пакет'],
  sections_space: ['Venue', 'Зала'],
  packages: ['Packages for this space', 'Пакети за тази зала'],
  packagesHint: ['One price that covers several things. You can still add anything else below.', 'Една цена, която покрива няколко неща. Можете да добавите и друго по-долу.'],
  choosePackage: ['Choose package', 'Избери пакета'],
  removePackage: ['Remove package', 'Премахни пакета'],
  inPackage: ['In your package', 'Във вашия пакет'],
  hallIncluded: ['Hall hire included', 'Наемът на залата е включен'],
  forGuests: ['guests', 'гости'],
  floorPlan: ['Floor plan', 'План на залата'],
  otherServices: ['Other services', 'Други услуги'],
  recommended: ['Recommended for your event', 'Препоръчваме за вашето събитие'],
  requiredByVenue: ['Required by the venue', 'Задължително за мястото'],
  perPkg: ['for the event', 'за събитието'],
  sections_fnb: ['Food & drinks', 'Храна и напитки'],
  sections_extras: ['Extras', 'Допълнителни'],
  sections_rooms: ['Accommodation', 'Настаняване'],
  sections_fees: ['Fees and adjustments', 'Такси и корекции'],
  print: ['Print / save as PDF', 'Принтирай / запази PDF'],
  dishPick: ['Choose one per course', 'Изберете по едно за всеки курс'],
  servings: ['Servings', 'Порции'],
  preview: ['Preview — nothing is sent to anyone', 'Преглед — нищо не се изпраща'],
  poweredBy: ['Powered by FormJoe', 'Работи с FormJoe'],
  embedBlocked: ['This booking flow cannot be embedded on this site.', 'Този формуляр не може да бъде вграден тук.'],
  loading: ['Loading…', 'Зареждане…'],
  notFound: ['This link is not valid.', 'Този линк не е валиден.'],
  overtime: ['Overtime (hours)', 'Удължаване (часове)'],
} as const

export type Key = keyof typeof DICT

export const LocaleCtx = createContext<Locale>('en')
export const useLocale = () => useContext(LocaleCtx)

export function useT() {
  const locale = useContext(LocaleCtx)
  const t = (k: Key) => DICT[k][locale === 'bg' ? 1 : 0]
  const l = (v: Localized | undefined) => tx(v, locale)
  return { t, l, locale }
}
