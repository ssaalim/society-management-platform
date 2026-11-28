import * as React from 'react';

/** The padded, centred page area every society page sits in (same spacing as Complaints, Flats, Payments…). */
export function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative flex min-h-screen w-full flex-col items-center justify-start overflow-x-hidden px-3 py-4 sm:px-5 sm:py-5 lg:px-6">
      <div className="z-10 mx-auto w-full max-w-[1600px]">{children}</div>
    </main>
  );
}
