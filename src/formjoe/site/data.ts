/** The sample venue (Lumen House) the homepage plays with. Invented names and prices, not a real client. */
const files = import.meta.glob('./img/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
export const IMG = (n: string) => files['./img/' + n + '.webp']
export const eur = (n: number) => '€' + String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ',')
export const EVENTS = [
  {
    t: 'wedding',
    img: 'vivaldi',
    hall: 'Vivaldi Hall',
    g: 120,
    when: '16:00 to 02:00',
    ok: true,
    lines: [
      ['Hall, ceremony and dinner', 1500],
      ['Three-course dinner', 7440],
      ['Live band', 900],
      ['Flower arrangements', 640],
    ],
  },
  {
    t: 'conference',
    img: 'grand',
    hall: 'The Grand Hall',
    g: 240,
    when: '09:00 to 17:00',
    ok: false,
    lines: [
      ['Hall, seated in rows', 2400],
      ['Two coffee breaks', 2880],
      ['Lunch buffet', 6240],
      ['Projectors and microphones', 380],
    ],
  },
  {
    t: 'workshop',
    img: 'boardroom',
    hall: 'The Conference Room',
    g: 28,
    when: '10:00 to 16:00',
    ok: true,
    lines: [
      ['Room, full day', 320],
      ['Coffee break', 252],
      ['Working lunch', 672],
      ['Screen and flipcharts', 120],
    ],
  },
  {
    t: 'company party',
    img: 'toast',
    hall: 'The Ballroom',
    g: 180,
    when: '19:00 to 02:00',
    ok: true,
    lines: [
      ['Ballroom, evening', 1800],
      ['Standing dinner', 7560],
      ['Open bar, four hours', 5400],
      ['DJ and two hours overtime', 750],
    ],
  },
  {
    t: 'birthday',
    img: 'dance',
    hall: 'The Restaurant',
    g: 60,
    when: '19:00 to 01:00',
    ok: false,
    lines: [
      ['Private hire', 600],
      ['Set menu', 2700],
      ['Birthday cake', 180],
      ['DJ, four hours', 450],
    ],
  },
  {
    t: 'product launch',
    img: 'launch',
    hall: 'Enrico Hall',
    g: 150,
    when: '18:00 to 00:00',
    ok: true,
    lines: [
      ['Hall and stage', 1400],
      ['Standing dinner', 6300],
      ['Projectors and sound', 680],
      ['DJ and overtime', 700],
    ],
  },
].map((e) => ({
  ...e,
  chip: e.ok ? 'Deposit received' : 'Offer sent',
  chipBg: e.ok ? '#DCEE45' : '#FFFFFF',
  total: eur(e.lines.reduce((a, l) => a + (l[1] as number), 0)),
  lines: e.lines.map((l) => ({ label: l[0], amount: eur(l[1] as number) })),
}))
export const MAIL = [
  'Hi, are you free on 12 June?',
  'Yes! How many guests?',
  'About 64. Can I see the halls?',
  'Photos attached, 9 MB',
  'Is the big one too big for us?',
  'It holds 300. Floor plan attached',
  'And the smaller one?',
  'A bit tight for a dance floor',
  'Can you send the catering menu?',
  'Attached',
  'And the cocktail menu?',
  'Attached, sorry',
  'What would it all cost?',
  'Let me ask the kitchen',
  'Any news on the price?',
  'Offer attached',
  'Do you have DJs?',
  'We do, €450',
  'And flower arrangements?',
  'I’ll check with the florist',
  'Can we come and see it?',
  'Thursday at five?',
  'We’re 70 now, sorry!',
  'New offer attached',
  'Is this the latest version?',
  'No, please use this one',
  'How do we pay the deposit?',
  'Bank details attached',
]
/* The client's side of the race: what the pointer taps (null = nothing, just a beat), after how many ms, and what it adds. */
export const TAPS: [string | null, number, number?][] = [
  ['ch1', 1000],
  ['l0', 1100, 700],
  [null, 500],
  ['cm1', 850],
  ['q1', 1150],
  [null, 450],
  ['b0', 850],
  ['b1', 750],
  ['b2', 750, 3072],
  [null, 650],
  ['cm0', 800, 1152],
  ['cx0', 750, 450],
  ['cx1', 700, 280],
  ['pay', 1000],
]
export const OCC: Record<
  string,
  { name: string; say: string; title: string; g: number; img: string; hall: string; food: string[]; ex: string[] }
> = {
  wedding: {
    name: 'A wedding',
    say: 'A wedding! There will be 64 of us.',
    title: 'Wedding dinner',
    g: 64,
    img: 'couple',
    hall: 'vivaldi',
    food: ['drinks', 'dinner'],
    ex: ['music', 'flowers'],
  },
  conference: {
    name: 'A conference',
    say: 'A conference, for 120 people.',
    title: 'Conference',
    g: 120,
    img: 'grand',
    hall: 'grand',
    food: ['coffee', 'starter'],
    ex: ['screen'],
  },
  party: {
    name: 'A party',
    say: 'A party, for 90 people.',
    title: 'Party',
    g: 90,
    img: 'toast',
    hall: 'grand',
    food: ['drinks'],
    ex: ['music', 'lights'],
  },
}
export const HALLS: Record<string, [string, number, number]> = {
  boardroom: ['The Meeting Room', 35, 300],
  vivaldi: ['Vivaldi Hall', 120, 700],
  grand: ['The Grand Hall', 300, 1400],
}
export const FOOD: Record<string, [string, number, string, string]> = {
  drinks: ['Welcome drinks', 18, 'drinks', 'welcome drinks'],
  starter: ['Chef’s starter', 12, 'starter', 'the starter'],
  dinner: ['Three-course dinner', 48, 'dish', 'the three-course dinner'],
  coffee: ['Coffee and pastries', 9, 'pastry', 'coffee and pastries'],
}
export const EXTRA: Record<string, [string, number, string, string]> = {
  music: ['Live duo or DJ', 450, 'music', 'live music'],
  flowers: ['Flower arrangements', 280, 'flowers', 'flowers'],
  lights: ['Fairy lights', 150, 'lights', 'fairy lights'],
  screen: ['Screen, microphones', 120, 'screen', 'a screen'],
}
export const SAVED = [2, 10, 14, 18, 26, 28]
export const verdict = (g: number, cap: number) =>
  g > cap ? { t: 'Too small', bg: '#FFFFFF' } : g < cap * 0.35 ? { t: 'Quite big', bg: '#FFFFFF' } : { t: 'Fits well', bg: '#DCEE45' }
export const swap = (list: string[], k: string) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k])
