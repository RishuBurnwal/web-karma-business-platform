import { useState } from "react";
import { SectionCard } from "@/components/shared/section-card";

export function SettingsPassword() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  return (
    <SectionCard
      title="Change login password"
      subtitle="Update the password for your admin account."
    >
      <form
        className="max-w-xl space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          setMessage("");
          setError("");
          if (data.get("newPassword") !== data.get("confirmPassword")) {
            setError("New passwords do not match.");
            return;
          }
          setBusy(true);
          try {
            const response = await fetch("/api/auth/password", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                currentPassword: data.get("currentPassword"),
                newPassword: data.get("newPassword"),
              }),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error ?? "Unable to change password.");
            form.reset();
            setMessage("Password changed successfully.");
          } catch (error) {
            setError(error instanceof Error ? error.message : "Unable to change password.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {[
          ["currentPassword", "Current password"],
          ["newPassword", "New password"],
          ["confirmPassword", "Confirm new password"],
        ].map(([name, label]) => (
          <label key={name} className="block text-sm font-medium">
            {label}
            <input
              name={name}
              type="password"
              required
              minLength={name === "currentPassword" ? 1 : 5}
              maxLength={1024}
              autoComplete={name === "currentPassword" ? "current-password" : "new-password"}
              className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
            />
          </label>
        ))}
        <button
          disabled={busy}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {busy ? "Changing…" : "Change password"}
        </button>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="text-sm text-green-700">
            {message}
          </p>
        )}
      </form>
    </SectionCard>
  );
}
