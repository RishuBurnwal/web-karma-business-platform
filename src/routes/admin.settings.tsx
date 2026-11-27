import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SectionCard } from "@/components/shared/section-card";
import { getSettings, saveSettings } from "@/lib/api";
import { SettingsPassword } from "@/components/settings-password";

export const Route = createFileRoute("/admin/settings")({ component: SettingsPage });
const fields = [
  ["timezone", "Timezone"],
  ["default_range_days", "Default date range (days)"],
  ["freshness_days", "Freshness threshold (days)"],
  ["page_size", "Default page size"],
  ["business_label", "Business label"],
  ["show_merged_by_default", "Show merged records by default (true/false)"],
] as const;
function SettingsPage() {
  const [settings, setSettings] = useState<Record<string, string> | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    getSettings()
      .then(setSettings)
      .catch((error) => setLoadError(error.message ?? "Unable to load settings."));
  }, []);
  if (!settings)
    return (
      <div className="space-y-5">
        <SettingsPassword />
        {loadError ? (
          <p role="alert" className="text-sm text-destructive">
            {loadError}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">Loading persistent settings…</p>
        )}
      </div>
    );
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await saveSettings(settings);
      toast.success("Settings saved", {
        description: "The change was persisted and audit logged.",
      });
    } catch {
      toast.error("Settings could not be saved.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="space-y-5">
      <SettingsPassword />
      <SectionCard
        title="Application Settings"
        subtitle="Persistent server-side configuration. Secrets are intentionally excluded."
      >
        <form onSubmit={submit} className="max-w-xl space-y-4">
          {fields.map(([key, label]) => (
            <label key={key} className="block text-sm font-medium">
              <span>{label}</span>
              <input
                value={settings[key] ?? ""}
                onChange={(event) =>
                  setSettings((current) => ({ ...current!, [key]: event.target.value }))
                }
                className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              />
            </label>
          ))}
          <button
            disabled={saving}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save settings"}
          </button>
        </form>
      </SectionCard>
    </div>
  );
}
