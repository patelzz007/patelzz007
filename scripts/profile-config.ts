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
