// A screen: the toolbar (title, a line under it, actions on the right) above its content.
import type { ReactNode } from 'react';

export function Page({
  title,
  subtitle,
  actions,
  wide = false,
  children,
}: {
  readonly title: string;
  readonly subtitle?: ReactNode;
  readonly actions?: ReactNode;
  // Use the window's whole width (Review, Sources) instead of a reading width.
  readonly wide?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <>
      <header className="toolbar sticky top-0 z-20 flex h-[52px] items-center gap-6 px-10 max-[1100px]:px-7">
        <div className="flex min-w-0 flex-1 flex-col justify-center">
          <h1 className="truncate font-semibold text-[15px] leading-[19px]">{title}</h1>
          {subtitle && <p className="truncate text-[11.5px] text-fg3 leading-[15px]">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </header>
      <div className={`pop-in px-10 pt-7 pb-12 max-[1100px]:px-7 ${wide ? '' : 'max-w-[1100px]'}`}>
        {children}
      </div>
    </>
  );
}
