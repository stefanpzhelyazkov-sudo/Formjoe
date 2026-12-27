/* eslint-disable @typescript-eslint/no-explicit-any */
import { Component, type ChangeEvent } from 'react'
import { EVENTS, EXTRA, FOOD, HALLS, IMG, MAIL, OCC, SAVED, TAPS, eur, swap, verdict } from './data'
import {
  BothSides,
  Events,
  Faq,
  Footer,
  Header,
  Hero,
  JoeAndTeam,
  LastCall,
  Numbers,
  Platform,
  Pricing,
  Questions,
  TwoWays,
} from './sections'
import { Waitlist } from './Waitlist'
import './site.css'

/**
 * The public homepage: what FormJoe is, a demo the visitor can play, plans and questions.
 * It is rendered on the server so search engines and link previews read it. The demo prices a
 * made-up venue in the browser. The real doors are /app/signup and /app/login; until launch the
 * first one opens a "tell me when you open" form (Waitlist.tsx, lib/launch.ts).
 */
type Timer = ReturnType<typeof setInterval>
type Lane = 'mail' | 'link'
const LANES: Lane[] = ['mail', 'link']
type State = {
  /** Hero demo: which step of the chat, what the client picked, and whether it plays by itself. */
  step: number
  occ: string
  hall: string
  food: string[]
  ex: string[]
  auto: boolean
  hold: number
  tick: number
  /** "Booked two ways": emails written so far, and taps done on the link. */
  count: number
  tap: number
  /** Which event the big photo wheel shows. */
  w: number
  /** The small screens in "How it works". */
  gs: number
  menu: boolean[]
  extra: boolean[]
  paid: boolean
  approved: boolean
  kg: number
  group: number
  nums: number[]
  menuOpen: boolean
}
const START: State = {
  step: 0,
  occ: 'wedding',
  hall: 'vivaldi',
  food: ['drinks', 'dinner'],
  ex: ['music', 'flowers'],
  auto: false,
  hold: 0,
  tick: 0,
  count: 28,
  tap: 14,
  w: 0,
  gs: 64,
  menu: [true, false, true, false],
  extra: [true, true, false, false],
  paid: false,
  approved: false,
  kg: 64,
  group: 0,
  nums: [24, 28, 0, 3, 100],
  menuOpen: false,
}

export class Home extends Component<object, State> {
  override state: State = START

  private mq: MediaQueryList | null = null
  private io?: IntersectionObserver
  private go?: IntersectionObserver
  private demoIo?: IntersectionObserver
  private mailIo?: IntersectionObserver
  private co?: IntersectionObserver
  private wt?: Timer
  private dt?: Timer
  private mt?: Timer
  private tt?: Timer
  private again: Partial<Record<Lane, Timer>> = {}
  private raf = 0
  private tf = 0
  private taken = false
  private onMq = () => {}
  private onScroll = () => {}

  /* Phones: fills the bar under the header, names the section you are in, and settles each question card as the next one covers it. */
  private track = () => {
    cancelAnimationFrame(this.tf)
    this.tf = requestAnimationFrame(() => {
      const root = document.querySelector<HTMLElement>('[data-bar]')?.parentElement?.parentElement
      if (!root || root.clientWidth > 600) return
      const bar = document.querySelector<HTMLElement>('[data-bar]'),
        fill = bar?.firstElementChild as HTMLElement | null,
        box = root.getBoundingClientRect(),
        done = Math.min(1, Math.max(0, -box.top / Math.max(1, box.height - window.innerHeight)))
      bar?.toggleAttribute('data-show', -box.top > 60)
      if (fill) fill.style.transform = 'scaleX(' + done + ')'
      const here = document.querySelector<HTMLElement>('[data-here]'),
        line = window.innerHeight * 0.4
      let name = ''
      root.querySelectorAll<HTMLElement>('[data-name]').forEach((n) => {
        const r = n.getBoundingClientRect()
        if (r.height && r.top <= line) name = n.dataset['name'] ?? ''
      })
      if (here && here.textContent !== name) {
        here.textContent = name
        if (!this.mq?.matches && here.animate)
          here.animate(
            [
              { opacity: 0, transform: 'translateY(8px)' },
              { opacity: 1, transform: 'none' },
            ],
            220,
          )
      }
      if (this.mq?.matches) return
      const cards = [...root.querySelectorAll<HTMLElement>('[data-g]')],
        tops = cards.map((c) => c.getBoundingClientRect().top)
      cards.forEach((c, i) => {
        c.style.setProperty('--ch', c.offsetHeight + 'px')
        const gap = i + 1 < cards.length ? tops[i + 1] - tops[i] : c.offsetHeight
        const p = Math.min(1, Math.max(0, 1 - gap / c.offsetHeight))
        c.style.transform = p > 0 ? 'scale(' + (1 - p * 0.06) + ')' : ''
      })
    })
  }

  override componentDidMount() {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    this.mq = mq
    this.onMq = () => {
      clearInterval(this.wt)
      if (mq.matches) {
        clearInterval(this.mt)
        ;[this.tt, this.again.mail, this.again.link].forEach(clearTimeout)
        this.mailIo?.disconnect()
        this.setState({ auto: false, count: MAIL.length, tap: TAPS.length })
      } else this.wt = setInterval(() => this.setState((s) => ({ w: s.w + 1 })), 3200)
    }
    mq.addEventListener('change', this.onMq)
    this.onMq()
    window.addEventListener('scroll', this.track, { passive: true })
    window.addEventListener('resize', this.track)
    this.track()
    if (!('IntersectionObserver' in window)) return
    const still = mq.matches,
      all = (q: string) => document.querySelectorAll(q),
      one = (q: string) => document.querySelector(q)
    this.io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting) {
            e.target.setAttribute('data-play', '')
            this.io?.unobserve(e.target)
          }
        }),
      { threshold: 0.18 },
    )
    all('[data-s]').forEach((n) => this.io?.observe(n))
    this.go = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          e.target.toggleAttribute('data-on', e.isIntersecting)
          if (e.isIntersecting) this.setState({ group: Number(e.target.getAttribute('data-g')) })
        }),
      { root: document, rootMargin: '-55% 0px -44% 0px' },
    )
    all('[data-g]').forEach((n) => this.go?.observe(n))
    this.onScroll = () => {
      const n = one('.s-steps')
      if (n) n.setAttribute('data-live', '')
      document.removeEventListener('scroll', this.onScroll, true)
    }
    document.addEventListener('scroll', this.onScroll, true)
    if (still) return
    this.demoIo = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          clearInterval(this.dt)
          if (e.isIntersecting && !this.taken) {
            this.setState({ auto: true })
            this.dt = setInterval(() => this.autoStep(), 5000)
          }
        }),
      { threshold: window.innerWidth <= 600 ? 0.45 : 0.3 },
    )
    {
      const n = one('[data-demo]')
      if (n) this.demoIo.observe(n)
    }
    this.mailIo = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          const k = e.target.getAttribute('data-lane') as Lane
          if (!e.isIntersecting) this.resetLane(k)
          else if (e.intersectionRatio >= 0.35 && !this.lane[k]) this.startLane(k)
        }),
      { threshold: [0, 0.35] },
    )
    all('[data-lane]').forEach((n) => this.mailIo?.observe(n))
    this.co = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          this.co?.disconnect()
          this.countUp()
        }
      },
      { threshold: 0.2 },
    )
    {
      const n = one('[data-count]')
      if (n) this.co.observe(n)
    }
  }
  override componentWillUnmount() {
    ;[this.wt, this.dt, this.mt].forEach(clearInterval)
    ;[this.tt, this.again.mail, this.again.link].forEach(clearTimeout)
    cancelAnimationFrame(this.raf)
    cancelAnimationFrame(this.tf)
    window.removeEventListener('scroll', this.track)
    window.removeEventListener('resize', this.track)
    ;[this.io, this.go, this.demoIo, this.mailIo, this.co].forEach((o) => o && o.disconnect())
    if (this.mq) this.mq.removeEventListener('change', this.onMq)
    document.removeEventListener('scroll', this.onScroll, true)
  }
  autoStep() {
    this.setState((s) => {
      if (s.step === 5 && s.hold < 1) return { ...s, hold: s.hold + 1 }
      return { ...s, step: (s.step + 1) % 6, hold: 0, tick: s.tick + 1 }
    })
  }
  take(next: Partial<State> | ((s: State) => Partial<State>)) {
    this.taken = true
    clearInterval(this.dt)
    this.setState((s) => ({ ...s, auto: false, tick: s.tick + 1, ...(typeof next === 'function' ? next(s) : next) }))
  }
  /* "Booked two ways": each card starts when the visitor reaches it, holds its ending for a moment and starts over.
     It goes back to the beginning once it is off screen. Side by side, the two cards start over together. */
  private lane = { mail: '', link: '' } as Record<Lane, '' | 'on' | 'done'>
  startLane(k: Lane) {
    this.resetLane(k)
    this.lane[k] = 'on'
    if (k === 'link') return this.tapNext(0)
    this.mt = setInterval(() => {
      const c = this.state.count + 1
      this.setState({ count: c })
      if (c < MAIL.length) return
      clearInterval(this.mt)
      this.endLane('mail')
    }, 580)
  }
  resetLane(k: Lane) {
    this.lane[k] = ''
    clearTimeout(this.again[k])
    if (k === 'mail') {
      clearInterval(this.mt)
      this.setState({ count: 0 })
    } else {
      clearTimeout(this.tt)
      this.setState({ tap: 0 })
      const cur = document.querySelector<HTMLElement>('[data-cur]')
      if (cur) cur.style.opacity = '0'
    }
  }
  endLane(k: Lane) {
    this.lane[k] = 'done'
    const [a, b] = [...document.querySelectorAll<HTMLElement>('[data-lane]')]
    const together = !!a && !!b && a.offsetTop === b.offsetTop
    if (together && LANES.some((l) => this.lane[l] === 'on')) return
    this.again[k] = setTimeout(() => (together ? LANES : [k]).forEach((l) => this.startLane(l)), 4000)
  }
  tapNext(i: number) {
    const cur = document.querySelector<HTMLElement>('[data-cur]')
    if (i >= TAPS.length) {
      if (cur) cur.style.opacity = '0'
      this.endLane('link')
      return
    }
    const [key, ms] = TAPS[i]
    this.tt = setTimeout(() => {
      if (key) this.point(key)
      this.tt = setTimeout(() => {
        if (key && cur && cur.animate) cur.animate([{ scale: 1 }, { scale: 0.72 }, { scale: 1 }], 260)
        this.setState({ tap: i + 1 })
        this.tapNext(i + 1)
      }, ms - 60)
    }, 60)
  }
  /* Moves the pointer onto the thing the client is about to tap. */
  point(key: string) {
    const box = document.querySelector<HTMLElement>('[data-link]'),
      cur = document.querySelector<HTMLElement>('[data-cur]')
    let el = box?.querySelector<HTMLElement>('[data-c="' + key + '"]') as HTMLElement | null
    if (!el || !cur) return
    let x = el.offsetWidth * (/^[lq]/.test(key) ? 0.46 : 0.6),
      y = el.offsetHeight * 0.5
    while (el && el !== box) {
      x += el.offsetLeft
      y += el.offsetTop
      el = el.offsetParent as HTMLElement | null
    }
    cur.style.transform = 'translate(' + x + 'px, ' + y + 'px)'
    cur.style.opacity = '1'
  }
  countUp() {
    const t0 = performance.now(),
      end = [24, 28, 0, 3, 100],
      from = [0, 0, 9, 0, 0]
    const run = (t: number) => {
      const k = Math.min(1, (t - t0) / 1500),
        e = 1 - Math.pow(1 - k, 3)
      this.setState({ nums: end.map((n, i) => Math.round(from[i] + (n - from[i]) * e)) })
      if (k < 1) this.raf = requestAnimationFrame(run)
    }
    this.raf = requestAnimationFrame(run)
  }
  renderVals() {
    const s = this.state,
      out: Record<string, any> = {},
      o = OCC[s.occ],
      g = o.g,
      fl = (k: number) => (k % 2 ? 's-fa' : 's-fb')
    const look = (on: boolean) => ({ on, line: on ? '#2F6BFF' : '#D5D9E0', bg: on ? '#FFC2D1' : '#FFFFFF' })
    const lines: [string, number][] = []
    if (s.step >= 1) lines.push([HALLS[s.hall][0], HALLS[s.hall][2]])
    if (s.step >= 2) s.food.forEach((k) => lines.push([FOOD[k][0], FOOD[k][1] * g]))
    if (s.step >= 3) s.ex.forEach((k) => lines.push([EXTRA[k][0], EXTRA[k][1]]))
    const total = lines.reduce((a, l) => a + l[1], 0),
      saved = SAVED[s.step]
    for (let i = 0; i < 6; i++) out['is' + i] = s.step === i
    for (let i = 0; i < 5; i++) {
      const on = s.step === i || (i === 4 && s.step === 5)
      out['d' + i] = {
        cur: on ? 'step' : 'false',
        bg: on ? '#111111' : 'transparent',
        fg: on ? '#FFFFFF' : '#4A4F5C',
        go: () => this.take((x) => ({ step: i, ...(i > 1 && OCC[x.occ].g > HALLS[x.hall][1] ? { hall: OCC[x.occ].hall } : {}) })),
      }
    }
    for (let i = 0; i < 28; i++) {
      out['k' + i] = i < saved ? '#2F6BFF' : '#D5D9E0'
    }
    for (let i = 0; i < 3; i++) out['t' + i] = s.group === i ? 's-on' : 's-off'
    const prices = [18, 12, 48, 9],
      exs = [450, 280, 150, 120]
    s.menu.forEach((on, i) => {
      out['m' + i] = {
        ...look(on),
        pick: () => this.setState((x) => ({ menu: x.menu.map((v, j) => (j === i ? !v : v)), tick: x.tick + 1 })),
      }
    })
    s.extra.forEach((on, i) => {
      out['x' + i] = { on, pick: () => this.setState((x) => ({ extra: x.extra.map((v, j) => (j === i ? !v : v)), tick: x.tick + 1 })) }
    })
    const got = TAPS.slice(0, s.tap),
      booked = s.tap >= 14,
      hit = (k: string) => got.some((p) => p[0] === k)
    ;['ch', 'cm', 'cx', 'l', 'q', 'b'].forEach((k) =>
      [0, 1, 2].forEach((i) => {
        const v = look(hit(k + i))
        if (k === 'l' || k === 'q') v.line = v.on ? '#2F6BFF' : 'transparent'
        out[k + i] = v
      }),
    )
    const xSum = exs.reduce((a, p, i) => a + (s.extra[i] ? p : 0), 0)
    const n = EVENTS.length,
      wi = s.w % n
    const cap = HALLS[s.hall][1],
      best = HALLS[o.hall][0].replace('The ', 'the '),
      and = (a: string[]) => {
        const t = a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0]
        return t[0].toUpperCase() + t.slice(1)
      }
    const hallSay =
      g > cap
        ? 'That one is too small for ' + g + '. I’d take ' + best + '.'
        : s.hall === o.hall
          ? (s.occ === 'wedding' ? 'Congratulations! ' : 'Lovely. ') + 'For ' + g + ' guests I’d take ' + best + '.'
          : verdict(g, cap).t === 'Quite big'
            ? HALLS[s.hall][0] + ' holds ' + cap + '. Quite big for ' + g + ', but it’s yours if you like.'
            : HALLS[s.hall][0] + ' works well for ' + g + ' too.'
    const joe = [
      'Good evening, I’m Joe. 12 June is free! We’ll choose the hall, then the menus and extras, and you’ll have your offer.',
      hallSay,
      'Good choice. Here are our menus, with prices. What would you like?',
      'Noted. Would you like music, flowers, a screen?',
      'Here is your event, priced. Shall I lock the date?',
      'It’s yours. See you on 12 June!',
    ][s.step]
    /* The client's side of the chat: what they have sent, and the reply their taps are writing. */
    const says = [
      'Hi! Is 12 June still free? We’d love to celebrate at yours.',
      o.say,
      (g > cap ? HALLS[o.hall] : HALLS[s.hall])[0] + ', please.',
      s.food.length ? and(s.food.map((k) => FOOD[k][3])) + ', please.' : 'No food for now, thank you.',
      s.ex.length ? and(s.ex.map((k) => EXTRA[k][3])) + '. That’s everything.' : 'No extras, thank you.',
      'Perfect, we’ll take it.',
    ]
    return {
      ...out,
      year: new Date().getFullYear(),
      menuOpen: s.menuOpen,
      toggleMenu: () => this.setState((x) => ({ menuOpen: !x.menuOpen })),
      burgerPath: s.menuOpen ? 'M5 5 L19 19 M19 5 L5 19' : 'M3 7 H21 M3 12 H21 M3 17 H21',
      takeOver: () => {
        if (!this.taken) this.take({})
      },
      who: s.auto ? 'A client is planning. Tap to take over.' : 'You’re the client. Tap around.',
      dJoe: joe,
      dLive: s.auto || !this.taken ? '' : joe,
      dAsk: 'So, what are we celebrating?',
      dSaid: says[s.step],
      dReply: says[s.step + 1] || '',
      dg: g,
      evTitle: o.title,
      hallImg: IMG(s.hall),
      evCards: Object.keys(OCC).map((k) => ({
        ...look(s.occ === k),
        name: OCC[k].name,
        sub: OCC[k].g + ' guests',
        img: IMG(OCC[k].img),
        pick: () => this.take({ occ: k, hall: OCC[k].hall, food: OCC[k].food, ex: OCC[k].ex }),
      })),
      hallCards: Object.keys(HALLS).map((k) => ({
        ...look(s.hall === k),
        name: HALLS[k][0] + ', ' + eur(HALLS[k][2]),
        sub: 'Up to ' + HALLS[k][1] + '. ' + verdict(g, HALLS[k][1]).t + '.',
        img: IMG(k),
        pick: () => this.take({ hall: k }),
      })),
      foodCards: Object.keys(FOOD).map((k) => ({
        ...look(s.food.includes(k)),
        name: FOOD[k][0],
        sub: eur(FOOD[k][1]) + ' a guest',
        img: IMG(FOOD[k][2]),
        pick: () => this.take((x) => ({ food: swap(x.food, k) })),
      })),
      exCards: Object.keys(EXTRA).map((k) => ({
        ...look(s.ex.includes(k)),
        name: EXTRA[k][0],
        sub: eur(EXTRA[k][1]),
        img: IMG(EXTRA[k][2]),
        pick: () => this.take((x) => ({ ex: swap(x.ex, k) })),
      })),
      dLines: lines.map((l) => ({ label: l[0], amount: eur(l[1]) })),
      dTotal: eur(total),
      dDep: eur(total / 2),
      dCl: fl(s.tick),
      saved,
      dNext: () =>
        this.take((x) => {
          let st = (x.step + 1) % 6
          return x.step === 1 && OCC[x.occ].g > HALLS[x.hall][1] ? { hall: OCC[x.occ].hall, step: st } : { step: st }
        }),
      nextLabel: s.step === 4 ? 'Accept and pay deposit' : 'Send',
      mc: s.count,
      thread: MAIL.slice(0, s.count).map((t, i) => ({
        t,
        who: i % 2 ? 'You' : 'Client',
        side: i % 2 ? 'flex-end' : 'flex-start',
        bg: i % 2 ? '#FFC2D1' : '#FFFFFF',
      })),
      leftNote: s.count >= 28 ? 'Booked, 28 emails later' : 'Still writing',
      ddHall: s.tap >= 1 && s.tap < 3,
      ddMenu: s.tap >= 4 && s.tap < 6,
      ddBuild: s.tap >= 6 && s.tap < 10,
      hallSub: hit('l0') ? 'Round tables' : '120 guests',
      menuSub: hit('b2') ? 'Own menu' : '€48 a guest',
      rightNote: booked
        ? 'Booked. The client did it all'
        : s.tap < 1
          ? 'The client is choosing'
          : s.tap < 3
            ? 'Choosing the layout'
            : s.tap < 10
              ? 'Building their own menu'
              : 'Adding the extras',
      rBg: booked ? '#DCEE45' : '#FFFFFF',
      cTotal: eur(got.reduce((a, p) => a + (p[2] || 0), 0)),
      cCls: fl(got.filter((p) => p[2]).length),
      cPay: booked ? 'Deposit paid' : 'Pay deposit',
      cPayBg: booked ? '#DCEE45' : '#FFFFFF',
      cPayFg: '#111111',
      wCls: s.w % 2 ? 's-wa' : 's-wb',
      w: EVENTS[wi],
      shots: EVENTS.map((e, i) => ({ src: IMG(e.img), o: i === wi ? 1 : 0, z: i === wi ? 1.05 : 1 })),
      words: EVENTS.map((e, i) => {
        let d = i - wi
        if (d > n / 2) d -= n
        if (d < -n / 2 + 0.5) d += n
        const a = Math.abs(d)
        return { t: e.t, y: d * 1.24 + 'em', o: a === 0 ? 1 : a === 1 ? 0.5 : a === 2 ? 0.2 : 0 }
      }),
      gs: s.gs,
      setGs: (e: ChangeEvent<HTMLInputElement>) => this.setState({ gs: +e.target.value }),
      vboardroom: verdict(s.gs, 35),
      vvivaldi: verdict(s.gs, 120),
      vgrand: verdict(s.gs, 300),
      mTotal: eur(prices.reduce((a, p, i) => a + (s.menu[i] ? p * 64 : 0), 0)),
      mCls: fl(s.tick),
      xSum: eur(xSum),
      xTotal: eur(4924 + xSum),
      xCls: fl(s.tick),
      payIt: () => this.setState({ paid: !s.paid }),
      pyBg: s.paid ? '#DCEE45' : '#FFFFFF',
      pyLine: s.paid ? 'solid' : 'dashed',
      pyChip: s.paid ? 'Received' : 'Waiting',
      pyLabel: s.paid ? 'Start over' : 'Pay the deposit',
      pyNote: s.paid ? 'Event confirmed. Kitchen and floor have their sheets.' : 'Due today. The balance follows 14 days before.',
      approve: () => this.setState({ approved: !s.approved }),
      apLabel: s.approved ? 'Undo' : 'Approve and send version 2',
      chip: s.approved ? 'Version 2 sent' : 'Waiting for you',
      chBg: s.approved ? '#DCEE45' : '#FFFFFF',
      chLine: s.approved ? 'solid' : 'dashed',
      kg: s.kg,
      kStd: s.kg - 8,
      kTables: Math.ceil(s.kg / 8),
      kCls: fl(s.kg),
      kLess: () => this.setState({ kg: Math.max(9, s.kg - 1) }),
      kMore: () => this.setState({ kg: Math.min(80, s.kg + 1) }),
      n0: s.nums[0],
      n1: s.nums[1],
      n2: s.nums[2],
      n3: s.nums[3],
      n4: s.nums[4],
    }
  }

  override render() {
    const v = this.renderVals()
    return (
      <div className="s-fj" id="top">
        <Header v={v} />
        <main>
          <Hero v={v} />
          <Questions v={v} />
          <TwoWays v={v} />
          <Events v={v} />
          <BothSides v={v} />
          <Platform v={v} />
          <JoeAndTeam v={v} />
          <Numbers v={v} />
          <Pricing />
          <Faq v={v} />
          <LastCall v={v} />
        </main>
        <Footer v={v} />
        <Waitlist />
      </div>
    )
  }
}
