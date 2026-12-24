/**
 * The Privacy Policy, in both languages. Same sections in the same order (checked in privacy.test.ts).
 * It describes what the app does today: when that changes (a new service, analytics, payments),
 * change it here too and update PRIVACY_DATE.
 */
export interface Section { title: string; body: (string | string[])[] }
export const PRIVACY_DATE = { en: '24 December 2026', bg: '24 декември 2026 г.' }

export const PRIVACY: Record<'en' | 'bg', Section[]> = {
  en: [
    { title: 'Who we are', body: [
      'FormJoe is an online service that helps hotels and venues plan and price events. We are based in Sofia, Bulgaria. For anything about your data, write to hello@formjoe.com.',
      'When you leave your details with us, or have a FormJoe account, we decide how that data is used and we are responsible for it. When you plan an event with a venue through FormJoe, the venue is responsible for your data and we handle it on the venue’s behalf.',
    ] },
    { title: 'What we collect, and why', body: [[
      'Launch list: your name, email and, if you give it, your phone number, plus your venue’s name, type, country and city. We use them only to contact you about FormJoe. We rely on your consent, and you can withdraw it at any time.',
      'Venue accounts: your name, email, phone, company, language and password (stored only in scrambled form), and what you add about your venue. If you sign in with Google, we receive your name and email from Google. We need this to provide the service you asked for.',
      'Event requests: your name, email, phone and company, your messages to Joe, and the details of the event, such as date, guests, menus and dietary needs. The venue uses them to prepare your offer and run your event. Please share health details, such as allergies, only if the venue needs them, and leave out guests’ names.',
      'Technical data: our hosting provider keeps logs, such as IP address, browser and time of visit, and basic visit statistics. We use them to keep the service working and safe, which is our legitimate interest.',
    ]] },
    { title: 'How Joe uses AI', body: [
      'Joe uses an AI service to understand what you write and to answer. For that, your messages and the event details are sent to an AI provider. Prices are worked out by our own software, not by AI, and the venue’s team decides whether an event is confirmed. We make no automated decisions with legal effects for you.',
    ] },
    { title: 'Who receives your data', body: [
      'We don’t sell your data. We share it only with:',
      [
        'the venue you are planning with, and its team',
        'Lovable, which hosts the website, the app and the database',
        'AI providers reached through Lovable, currently Google',
        'an email service, when the app sends you an offer or a message',
        'authorities, where the law requires it',
      ],
      'Some of these companies may process data outside the European Economic Area. Where they do, the transfer has to rely on a safeguard that EU law recognises, such as the European Commission’s standard contractual clauses.',
    ] },
    { title: 'How long we keep it', body: [[
      'Launch list: until you ask us to delete it, and at most 12 months after you left your details.',
      'Venue accounts: for as long as the account exists. After that we delete the data, unless the law requires us to keep part of it longer.',
      'Event requests: for as long as the venue needs them. You can ask the venue or us to delete them.',
    ]] },
    { title: 'Cookies and browser storage', body: [
      'We don’t use advertising or tracking cookies. The app saves a few items in your browser so it can keep you signed in and remember the request you are working on. Clearing your browser data removes them.',
    ] },
    { title: 'Your rights', body: [
      'You can ask us for a copy of your data, to correct or delete it, to limit how we use it, or to pass it to you or another service. You can object to our use of it and withdraw your consent at any time. Write to hello@formjoe.com and we’ll answer within one month. If your request concerns an event, we may pass it to the venue.',
      'You can also complain to the Bulgarian Commission for Personal Data Protection, 2 Prof. Tsvetan Lazarov Blvd, 1592 Sofia, www.cpdp.bg, or to the authority in your own country.',
    ] },
    { title: 'Changes', body: ['When we change this policy, we update the date at the top. If a change matters to you, we’ll tell you before it takes effect.'] },
  ],
  bg: [
    { title: 'Кои сме ние', body: [
      'FormJoe е онлайн услуга, която помага на хотели и зали да планират и остойностяват събития. Намираме се в София, България. За всичко, свързано с вашите данни, пишете на hello@formjoe.com.',
      'Когато ни оставите данните си или имате профил във FormJoe, ние решаваме как се използват тези данни и отговаряме за тях. Когато планирате събитие с даден обект през FormJoe, за данните ви отговаря обектът, а ние ги обработваме от негово име.',
    ] },
    { title: 'Какво събираме и защо', body: [[
      'Списък за старта: вашето име, имейл и, ако го посочите, телефон, както и името, видът, държавата и градът на вашия обект. Използваме ги само за да се свържем с вас относно FormJoe. Основанието е вашето съгласие и можете да го оттеглите по всяко време.',
      'Профили на обекти: име, имейл, телефон, фирма, език и парола (пазим я само в нечетим вид), както и това, което добавите за своя обект. Ако влезете с Google, получаваме от Google името и имейла ви. Тези данни са ни нужни, за да предоставим услугата, която сте поискали.',
      'Запитвания за събития: име, имейл, телефон и фирма, съобщенията ви до Джо и данните за събитието, например дата, брой гости, менюта и хранителни изисквания. Обектът ги използва, за да подготви офертата и да проведе събитието. Моля, споделяйте здравни данни, например алергии, само ако са нужни на обекта, и не посочвайте имена на гости.',
      'Технически данни: доставчикът на хостинг пази записи, например IP адрес, браузър и час на посещение, и обща статистика за посещенията. Използваме ги, за да работи услугата надеждно и сигурно, което е наш легитимен интерес.',
    ]] },
    { title: 'Как Джо използва изкуствен интелект', body: [
      'Джо използва услуга с изкуствен интелект, за да разбере какво пишете и да ви отговори. За тази цел съобщенията ви и данните за събитието се изпращат до доставчик на изкуствен интелект. Цените се изчисляват от нашия софтуер, а не от изкуствен интелект, и екипът на обекта решава дали събитието е потвърдено. Не вземаме автоматизирани решения с правни последици за вас.',
    ] },
    { title: 'Кой получава данните ви', body: [
      'Не продаваме вашите данни. Споделяме ги само с:',
      [
        'обекта, с който планирате, и неговия екип',
        'Lovable, където се намират сайтът, приложението и базата данни',
        'доставчици на изкуствен интелект, до които се свързваме чрез Lovable, в момента Google',
        'услуга за имейли, когато приложението ви изпраща оферта или съобщение',
        'държавни органи, когато законът го изисква',
      ],
      'Някои от тези компании може да обработват данни извън Европейското икономическо пространство. В такъв случай предаването трябва да се основава на гаранция, призната от правото на ЕС, например стандартните договорни клаузи на Европейската комисия.',
    ] },
    { title: 'Колко дълго ги пазим', body: [[
      'Списък за старта: докато поискате да ги изтрием, но най-много 12 месеца, след като сте оставили данните си.',
      'Профили на обекти: докато съществува профилът. След това изтриваме данните, освен ако законът не изисква част от тях да се пазят по-дълго.',
      'Запитвания за събития: докато са нужни на обекта. Можете да поискате от обекта или от нас да ги изтрием.',
    ]] },
    { title: 'Бисквитки и данни в браузъра', body: [
      'Не използваме рекламни или проследяващи бисквитки. Приложението пази няколко записа в браузъра ви, за да останете в профила си и да запомни запитването, по което работите. Ако изчистите данните на браузъра, те се премахват.',
    ] },
    { title: 'Вашите права', body: [
      'Можете да поискате копие от данните си, да ги коригираме или изтрием, да ограничим използването им или да ги предадем на вас или на друга услуга. Можете да възразите срещу използването им и да оттеглите съгласието си по всяко време. Пишете на hello@formjoe.com и ще отговорим в срок до един месец. Ако искането ви е за събитие, може да го предадем на обекта.',
      'Можете също да подадете жалба до Комисията за защита на личните данни, София 1592, бул. „Проф. Цветан Лазаров“ № 2, www.cpdp.bg, или до органа във вашата държава.',
    ] },
    { title: 'Промени', body: ['Когато променим тази политика, обновяваме датата в началото. Ако промяната е важна за вас, ще ви уведомим, преди да влезе в сила.'] },
  ],
}
