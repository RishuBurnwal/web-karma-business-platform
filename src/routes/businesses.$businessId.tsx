import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { useBusiness } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

export const Route = createFileRoute("/businesses/$businessId")({ component: BusinessPage });
function BusinessPage() {
  const { businessId } = Route.useParams();
  const { data: business, isPending, error } = useBusiness(businessId);
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");
  if (isPending) return <p>Loading live business record…</p>;
  if (error || !business)
    return <p className="text-destructive">Business not found in the database.</p>;
  return (
    <div className="space-y-4">
      <Link
        to="/businesses"
        className="inline-flex items-center gap-1 text-sm hover:text-brand-blue"
      >
        <ArrowLeft className="size-4" /> Businesses
      </Link>
      <div className="card-surface flex flex-wrap items-center gap-4 p-5">
        <div className="flex-1">
          <h2 className="text-xl font-bold">{business.name}</h2>
          <p className="text-sm text-muted-foreground">
            {business.addressLine ?? "No address"} · {business.localityName}, {business.countryName}
          </p>
        </div>
        <StatusBadge status={business.status} />
        <button
          type="button"
          onClick={() => setEditing((value) => !value)}
          className="rounded-md border border-border px-3 py-2 text-sm"
        >
          {editing ? "Cancel" : "Edit record"}
        </button>
      </div>
      {editing && (
        <BusinessEditForm
          business={business}
          onSaved={async () => {
            setNotice("Saved to MySQL and added to activity logs.");
            setEditing(false);
            await queryClient.invalidateQueries({ queryKey: ["business", businessId] });
            await queryClient.invalidateQueries({ queryKey: ["businesses"] });
          }}
        />
      )}
      {notice && (
        <p role="status" className="text-sm text-green-700">
          {notice}
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Business details">
          <dl className="space-y-3 text-sm">
            {[
              ["ID", business.publicId],
              ["Business Name", business.name],
              ["Category", business.categoryNames.join(", ") || "—"],
              ["Website", business.websiteUrl],
              ["Phone", business.phone],
              ["Email", business.email],
              ["Google", business.googleRating],
              ["Yelp", business.yelpRating],
              ["Country", business.countryName],
              ["State", business.state],
              ["City", business.city],
              ["Address", business.address],
              ["Status", business.status],
              ["Created at", formatDateTime(business.createdAt)],
              ["Updated at", formatDateTime(business.updatedAt)],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 border-b border-border pb-2">
                <dt className="text-muted-foreground">{label}</dt>
                <dd>{value ?? "—"}</dd>
              </div>
            ))}
          </dl>
        </SectionCard>
        <SectionCard title="Source provenance">
          <ul className="space-y-2">
            {business.sources.map((source) => (
              <li key={source.id}>{source.name}</li>
            ))}
            <li className="text-sm text-muted-foreground">
              Categories: {business.categoryNames.join(", ") || "None"}
            </li>
          </ul>
        </SectionCard>
      </div>
    </div>
  );
}

function BusinessEditForm({
  business,
  onSaved,
}: {
  business: NonNullable<ReturnType<typeof useBusiness>["data"]>;
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState<{
    canonicalName: string;
    addressLine: string;
    primaryPhone: string;
    primaryEmail: string;
    websiteUrl: string;
    status: string;
  }>({
    canonicalName: business.name,
    addressLine: business.addressLine ?? "",
    primaryPhone: business.phone ?? "",
    primaryEmail: business.email ?? "",
    websiteUrl: business.websiteUrl ?? "",
    status: business.status,
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <SectionCard title="Edit business" subtitle="Changes are saved directly to MySQL and audited.">
      <form
        className="grid gap-3 md:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (saving) return;
          setSaving(true);
          setError("");
          try {
            const response = await fetch(`/api/businesses/${business.id}`, {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(form),
            });
            if (!response.ok) {
              const body = (await response.json()) as { error?: string };
              setError(body.error ?? "Save failed.");
              return;
            }
            await onSaved();
          } catch {
            setError("Could not reach the server. Check your connection and try again.");
          } finally {
            setSaving(false);
          }
        }}
      >
        {[
          ["Business Name", "canonicalName"],
          ["Address", "addressLine"],
          ["Phone", "primaryPhone"],
          ["Email", "primaryEmail"],
          ["Website", "websiteUrl"],
        ].map(([label, key]) => (
          <label key={key} className="grid gap-1 text-sm">
            {label}
            <input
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
        <label className="grid gap-1 text-sm">
          Status
          <select
            value={form.status}
            onChange={(event) => setForm((current) => ({ ...current, status: event.target.value }))}
            className="rounded-md border border-border bg-card p-2"
          >
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
        <div className="flex items-end gap-2">
          <button
            disabled={saving}
            className="rounded-md bg-brand-blue px-3 py-2 text-sm text-white disabled:opacity-50"
          >
            {saving ? "Saving?" : "Save changes"}
          </button>
          {error && (
            <span role="alert" className="text-sm text-destructive">
              {error}
            </span>
          )}
        </div>
      </form>
    </SectionCard>
  );
}
