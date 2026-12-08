// The master's letterhead on the client estimate: who made it and how to reach them.
import { MasterProfile } from '../types';

export interface Letterhead {
  /** Company, or the master's name when there is no company */
  title: string;
  /** «Сергей Ковалёв · +7 912 …», then «Екатеринбург · mail@…» */
  lines: string[];
  logo?: string;
}

const join = (...parts: (string | undefined)[]) => parts.map(p => p?.trim()).filter(Boolean).join(' · ');

/** null when the profile is empty: the estimate then starts with its title, as before */
export function letterhead(p: MasterProfile): Letterhead | null {
  const company = p.company.trim(), name = p.name.trim();
  const title = company || name;
  if (!title && !p.phone.trim()) return null;
  const lines = [join(company ? name : '', p.phone), join(p.city, p.email)].filter(Boolean);
  return { title: title || lines.shift()!, lines, logo: p.logo || undefined };
}
