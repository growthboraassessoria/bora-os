// Módulo Road to Boston: mesmo respiro das outras telas do OS.
export default function BostonLayout({ children }: { children: React.ReactNode }) {
  return <div className="p-4 md:p-6">{children}</div>;
}
