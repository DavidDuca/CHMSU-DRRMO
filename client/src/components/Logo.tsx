import { cn } from '../utils/cn';

/** Official logos are shown unaltered (no recoloring or distortion) on a white backing with clear space. */
export function ChmsuLogo({ size = 48, className }: { size?: number; className?: string }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-[3px] shadow-sm ring-1 ring-black/5', className)} style={{ width: size, height: size }}>
      <img src="/assets/chmsu-logo.png" alt="Carlos Hilado Memorial State University seal" width={size} height={size} className="h-full w-full rounded-full object-contain" />
    </span>
  );
}

export function CcsLogo({ size = 48, className }: { size?: number; className?: string }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-[3px] shadow-sm ring-1 ring-black/5', className)} style={{ width: size, height: size }}>
      <img src="/assets/ccs-logo.jpg" alt="College of Computer Studies seal" width={size} height={size} className="h-full w-full rounded-full object-contain" />
    </span>
  );
}

export function CampusBackground() {
  return (
    <>
      <div className="campus-bg" aria-hidden />
      <div className="campus-overlay" aria-hidden />
    </>
  );
}
