import type { ReactNode } from "react";

/** A short message in place of the map: while it loads, when there is none yet, or when it can't be read. */
export function MapMessage({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
      <h2 className="text-sm font-medium">{title}</h2>
      {children && <div className="max-w-md text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}
