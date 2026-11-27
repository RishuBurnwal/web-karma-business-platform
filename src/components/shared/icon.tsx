import * as Lucide from "lucide-react";
import type { LucideProps } from "lucide-react";

/** Renders a lucide icon from its string name (used by nav/data configs). */
export function Icon({ name, ...props }: { name: string } & LucideProps) {
  const Cmp =
    (Lucide as unknown as Record<string, React.ComponentType<LucideProps>>)[name] ?? Lucide.Circle;
  return <Cmp {...props} />;
}
