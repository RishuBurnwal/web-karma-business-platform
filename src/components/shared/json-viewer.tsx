import { maskSecrets } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Minimal syntax-highlighted JSON view. Secret-looking keys are masked. */
export function JsonViewer({
  value,
  mask = true,
  className,
}: {
  value: unknown;
  mask?: boolean;
  className?: string;
}) {
  const text = JSON.stringify(mask ? maskSecrets(value) : value, null, 2);
  const lines = text.split("\n");

  return (
    <pre
      className={cn(
        "scrollbar-thin max-h-[420px] overflow-auto rounded-xl border border-border bg-muted/50 p-4 font-mono text-[11px] leading-relaxed",
        className,
      )}
    >
      <code>
        {lines.map((line, i) => {
          const m = line.match(/^(\s*)"([^"]+)":\s*(.*)$/);
          if (m) {
            const [, indent, key, rest] = m;
            return (
              <div key={i}>
                {indent}
                <span className="text-brand-violet">&quot;{key}&quot;</span>
                <span className="text-muted-foreground">: </span>
                <ValueSpan raw={rest ?? ""} />
              </div>
            );
          }
          return (
            <div key={i} className="text-muted-foreground">
              {line}
            </div>
          );
        })}
      </code>
    </pre>
  );
}

function ValueSpan({ raw }: { raw: string }) {
  const trailing = raw.endsWith(",") ? "," : "";
  const body = trailing ? raw.slice(0, -1) : raw;
  const tone = body.startsWith('"')
    ? "text-brand-green"
    : body === "null"
      ? "text-brand-red"
      : body === "true" || body === "false"
        ? "text-brand-orange"
        : /^-?\d/.test(body)
          ? "text-brand-blue"
          : "text-foreground";
  return (
    <>
      <span className={tone}>{body}</span>
      <span className="text-muted-foreground">{trailing}</span>
    </>
  );
}
