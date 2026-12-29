import { createContext, type ReactNode, use } from 'react';

export type BrowserApiValue = {
  userId: string | null;
};

const defaultApi: BrowserApiValue = { userId: null };

const BrowserApiContext = createContext<BrowserApiValue>(defaultApi);

export function BrowserApiProvider({
  value,
  children,
}: {
  value: BrowserApiValue;
  children?: ReactNode;
}) {
  return <BrowserApiContext value={value}>{children}</BrowserApiContext>;
}

export function useBrowserApi(): BrowserApiValue {
  return use(BrowserApiContext);
}
