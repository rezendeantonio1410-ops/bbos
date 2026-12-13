import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';

export default function SystemLayout({ children }: { children: ReactNode }) { return <AppShell bisuEnabled={process.env.BISU_CRM_ENABLED === "true"}>{children}</AppShell>; }
