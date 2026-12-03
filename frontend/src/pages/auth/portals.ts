import { FlaskConical, Gauge, ShieldCheck, Ticket } from 'lucide-react';
import type { ComponentType } from 'react';
import type { Role } from '../../types';

export interface Portal {
  slug: 'user' | 'staff' | 'qa' | 'admin';
  role: Role;
  title: string;
  tagline: string;
  blurb: string;
  icon: ComponentType<{ className?: string }>;
  hue: string; // rgb triplet
  demo: string;
}

export const PORTALS: Portal[] = [
  { slug: 'user', role: 'USER', title: 'Requester portal', tagline: 'Raise an issue and watch it move.', blurb: 'Submit tickets, follow every stage of the lifecycle and talk to the team handling your request.', icon: Ticket, hue: '99 102 241', demo: 'alex.rivera@prismflow.test' },
  { slug: 'staff', role: 'STAFF', title: 'Developer workspace', tagline: 'Your queue, your capacity, your next fix.', blurb: 'Accept assignments, update progress, hand finished work to code review and QA.', icon: Gauge, hue: '8 145 178', demo: 'sarah.jenkins@prismflow.test' },
  { slug: 'qa', role: 'TESTER', title: 'QA console', tagline: 'Verify it before it ships.', blurb: 'Run test cases, record pass or fail with evidence, and send failures back with clear feedback.', icon: FlaskConical, hue: '22 163 74', demo: 'nadia.okafor@prismflow.test' },
  { slug: 'admin', role: 'ADMIN', title: 'Admin control room', tagline: 'Route work to the right people.', blurb: 'Review intake, dispatch with skill and capacity matching, manage SLAs, people and the audit trail.', icon: ShieldCheck, hue: '139 92 246', demo: 'admin@prismflow.test' },
];

export const portalBySlug = (s?: string) => PORTALS.find((p) => p.slug === s);
