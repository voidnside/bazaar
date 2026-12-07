// Storefront pages read the cart cookie and per-store data at request time.
export const instant = false;

export default function StoreLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
