import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ReferenceInput, useReferenceOptions } from "@/components/shared/reference-options";

export const Route = createFileRoute("/businesses/new")({ component: NewBusinessPage });

function NewBusinessPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    canonicalName: "",
    category: "",
    country: "",
    state: "",
    city: "",
    primaryPhone: "",
    addressLine: "",
    websiteUrl: "",
    primaryEmail: "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const references = useReferenceOptions(form.country, form.state);
  return (
    <div className="card-surface max-w-3xl p-5">
      <Link to="/businesses" className="text-sm hover:text-brand-blue">
        &larr; Businesses
      </Link>
      <h2 className="mt-4 text-xl font-bold">Create business</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Create a business with its category, location and source history in MySQL.
      </p>
      <form
        className="mt-5 grid gap-4 md:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (saving) return;
          setSaving(true);
          setError("");
          try {
            const response = await fetch("/api/businesses", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(form),
            });
            const body = (await response.json()) as { id?: string; error?: string };
            if (!response.ok || !body.id) {
              setError(body.error ?? "Could not create business.");
              return;
            }
            void navigate({ to: "/businesses/$businessId", params: { businessId: body.id } });
          } catch {
            setError("Could not reach the server. Check your connection and try again.");
          } finally {
            setSaving(false);
          }
        }}
      >
        <label className="grid gap-1 text-sm">
          Business Name
          <input
            required
            value={form.canonicalName}
            onChange={(event) =>
              setForm((current) => ({ ...current, canonicalName: event.target.value }))
            }
            className="rounded-md border border-border bg-card p-2"
          />
        </label>
        {[
          ["Category", "category"],
          ["Country", "country"],
          ["State/County", "state"],
          ["City", "city"],
          ["Phone", "primaryPhone"],
          ["Address", "addressLine"],
          ["Website", "websiteUrl"],
          ["Email", "primaryEmail"],
        ].map(([label, key]) => (
          <label key={key} className="grid gap-1 text-sm">
            {label}
            <ReferenceInput
              options={references.options[key ?? ""] ?? []}
              type={key === "primaryEmail" ? "email" : key === "primaryPhone" ? "tel" : "text"}
              required={["category", "country", "city"].includes(key ?? "")}
              value={form[key as keyof typeof form]}
              onChange={(event) =>
                setForm(
                  (current) => ({ ...current, [key as string]: event.target.value }) as typeof form,
                )
              }
              className="rounded-md border border-border bg-card p-2"
            />
          </label>
        ))}
        <div className="md:col-span-2">
          <button
            disabled={saving}
            className="rounded-md bg-brand-blue px-3 py-2 text-sm text-white disabled:opacity-50"
          >
            {saving ? "Creating…" : "Create live record"}
          </button>
          {error && (
            <span role="alert" className="ml-3 text-sm text-destructive">
              {error}
            </span>
          )}
          {references.error && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {references.error}
            </p>
          )}
        </div>
      </form>
    </div>
  );
}
