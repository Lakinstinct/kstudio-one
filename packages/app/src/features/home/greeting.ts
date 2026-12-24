import { festivalFor } from './festivals';

export interface Greeting {
  eyebrow: string;
  title: string;
  message: string;
}

export function getGreeting(now: Date = new Date()): Greeting {
  const festival = festivalFor(now);
  if (festival) return { eyebrow: 'Wishes', ...festival };
  const h = now.getHours();
  const title = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  return { eyebrow: 'Welcome', title, message: 'What shall we make today?' };
}
