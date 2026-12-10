// Hand-edited profile content. Change this file and the workflow regenerates the cards.

export interface StackGroup {
  readonly label: string;
  readonly items: ReadonlyArray<string>;
}

export const STACK: ReadonlyArray<StackGroup> = [
  { label: 'Front end', items: ['Angular', 'NgRx', 'Signals', 'Nx', 'RxJS', 'Next.js', 'React', 'Tailwind CSS'] },
  { label: 'Back end', items: ['NestJS', 'Node.js', 'Fastify', '.NET', 'Prisma', 'Zod', 'REST APIs'] },
  { label: 'Mobile', items: ['Ionic', 'Capacitor', 'Expo', 'React Native'] },
  { label: 'Data', items: ['PostgreSQL', 'MySQL'] },
  { label: 'Tooling', items: ['TypeScript', 'Turborepo', 'Docker', 'GitHub Actions', 'Git'] },
];

export const OPEN_TO: ReadonlyArray<string> = [
  'Full-time roles',
  'Freelance & contract',
  'Remote',
  'Open-source collaboration',
];

/** Repositories (owned by GH_USER) that get their own clickable project card. */
export const FEATURED_REPOS: ReadonlyArray<string> = ['nestjs-nextjs-turborepo-starter-kit'];

/** How many recently active public repos to list on the languages card. */
export const RECENT_REPO_COUNT = 5;

/** Time zone for the coding-rhythm card (commit hours and weekdays are shown in it). */
export const TIME_ZONE = 'Asia/Kuala_Lumpur';
export const TIME_ZONE_LABEL = 'Malaysia time';

export interface Identity {
  readonly name: string;
  readonly role: string;
  readonly tagline: string;
  readonly about: string;
}

export const IDENTITY: Identity = {
  name: 'Bishen Patel',
  role: 'Senior Software Engineer · Front End & Full Stack',
  tagline: 'Clean architecture. Typed end to end. Built to be maintained.',
  about:
    "I'm a senior software engineer with 11+ years across web and mobile, focused on large Angular " +
    'applications (NgRx, Signals, Nx) and the TypeScript services behind them (NestJS, Node, .NET). ' +
    "I've shipped banking, investment-management, ERP and supply-chain-financing platforms, and I care " +
    'most about strict typing, clear architecture and code that a team can keep changing safely.',
};

export interface Link {
  readonly label: string;
  readonly url: string;
}

export const LINKS: ReadonlyArray<Link> = [
  { label: 'LinkedIn', url: 'https://www.linkedin.com/in/bishen-patel/' },
  { label: 'Website', url: 'https://bishenpatel.com/' },
  { label: 'GitHub', url: 'https://github.com/patelzz007' },
  { label: 'X / Twitter', url: 'https://twitter.com/BishenP' },
];

/** Where "Get in touch" buttons go. */
export const CONTACT_URL = 'https://www.linkedin.com/in/bishen-patel/';

export interface ExperienceItem {
  readonly title: string;
  readonly kicker: string;
  readonly points: ReadonlyArray<string>;
}

export const EXPERIENCE: ReadonlyArray<ExperienceItem> = [
  {
    title: 'Banking & investment management',
    kicker: 'Large Angular platforms',
    points: [
      'Built and maintained large Angular applications for banking and investment-management products',
      'State management with NgRx and Signals; monorepo structure with Nx',
      'Strict typing end to end, so changes to financial data flows are caught at compile time',
    ],
  },
  {
    title: 'ERP & supply-chain financing',
    kicker: 'Full stack',
    points: [
      'Delivered ERP and supply-chain-financing platforms across front end and back end',
      'TypeScript services in NestJS and Node, plus .NET services, backed by relational databases (MySQL, PostgreSQL)',
      'Clear module boundaries so features could ship independently',
    ],
  },
  {
    title: 'Mobile',
    kicker: 'Ionic & Capacitor',
    points: [
      'Cross-platform mobile apps with Ionic and Capacitor, sharing code with the web front ends',
      'Native integrations such as ML Kit barcode scanning',
    ],
  },
  {
    title: 'How I work',
    kicker: 'Principles',
    points: [
      'Typed end to end: schemas shared from the database to the UI',
      'Architecture first: clear boundaries, small modules and boring, predictable code',
      'Built to be maintained: code the next person can change safely',
    ],
  },
];

export const FEATURED_DETAILS: Readonly<Record<string, ReadonlyArray<string>>> = {
  'nestjs-nextjs-turborepo-starter-kit': [
    'Turborepo monorepo: a NestJS (Fastify) API, three Next.js apps (web, admin, merchant) and an Expo mobile app, plus 60+ shared packages',
    'Data: Prisma + PostgreSQL, with row-level security, multi-tenancy, an outbox, idempotency keys and backups',
    'Auth: sessions, passkeys, MFA, magic links, social sign-in, API keys and permission-first RBAC',
    'Payments & messaging: a payment-gateway abstraction (Billplz, HitPay, CHIP), email, SMS, and push (APNs, FCM)',
    'Platform: feature flags, audit logs, rate limiting, webhooks, jobs and structured logging',
  ],
};
