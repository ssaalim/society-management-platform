'use client';

import { SecurityDesk } from '@/components/security/security-desk';
import { useAuth } from '../../providers/auth-context';

export default function SecurityDeskPage() {
  const { activeSociety } = useAuth();
  return (
    <main className="relative flex min-h-screen w-full flex-col items-center justify-start overflow-x-hidden px-3 py-4 sm:px-5 sm:py-5 lg:px-6">
      <div className="z-10 mx-auto w-full max-w-[1600px]">
        <SecurityDesk key={activeSociety?.societyId} />
      </div>
    </main>
  );
}
