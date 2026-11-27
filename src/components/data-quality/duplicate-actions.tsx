import { useState } from "react";

type PreviewBusiness = {
  id: string;
  canonical_name: string;
  completeness: number;
  listing_count: number;
  category_count: number;
  primary_phone?: string | null;
  primary_email?: string | null;
  website_url?: string | null;
};

type Preview = {
  candidateId: string;
  matchedBy?: string;
  survivor: PreviewBusiness;
  duplicate: PreviewBusiness;
};

const notifyQualityChanged = () => window.dispatchEvent(new Event("data-quality-updated"));

export function DuplicateActions({
  row,
  refresh,
}: {
  row: Record<string, unknown>;
  refresh: () => void;
}) {
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = String(row["Status"]) === "pending";

  const review = async () => {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/match-candidates/${row["ID"]}/preview`);
    if (response.ok) setPreview((await response.json()) as Preview);
    else setError("Unable to load the live comparison.");
    setBusy(false);
  };

  const reject = async () => {
    setBusy(true);
    const response = await fetch(`/api/match-candidates/${row["ID"]}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision: "rejected" }),
    });
    setBusy(false);
    if (response.ok) {
      refresh();
      notifyQualityChanged();
    } else setError("The decision could not be saved.");
  };

  const merge = async () => {
    if (!preview) return;
    setBusy(true);
    const response = await fetch("/api/businesses/merge", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        candidateId: preview.candidateId,
        survivorId: preview.survivor.id,
        duplicateId: preview.duplicate.id,
      }),
    });
    setBusy(false);
    if (response.ok) {
      setPreview(undefined);
      refresh();
      notifyQualityChanged();
    } else setError(((await response.json()) as { error?: string }).error ?? "Merge failed.");
  };

  if (!pending) return <span className="text-xs text-muted-foreground">Reviewed</span>;
  return (
    <>
      <span className="flex gap-2">
        <button
          disabled={busy}
          onClick={() => void review()}
          className="rounded bg-brand-blue px-2 py-1 text-white disabled:opacity-50"
        >
          Review & merge
        </button>
        <button
          disabled={busy}
          onClick={() => void reject()}
          className="rounded border border-border px-2 py-1 disabled:opacity-50"
        >
          Not duplicate
        </button>
      </span>
      {error && <span className="mt-1 block text-xs text-destructive">{error}</span>}
      {preview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Duplicate merge preview"
          className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
        >
          <div className="w-full max-w-3xl rounded-xl border border-border bg-card p-5 shadow-xl">
            <h2 className="text-lg font-semibold">Enrichment-aware merge preview</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Matched by {preview.matchedBy ?? "identity"}. The richer canonical record is always
              retained.
            </p>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {([preview.survivor, preview.duplicate] as PreviewBusiness[]).map(
                (business, index) => (
                  <div
                    key={business.id}
                    className={`rounded-lg border p-4 ${index === 0 ? "border-brand-blue" : "border-border"}`}
                  >
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      {index === 0 ? "Recommended survivor" : "Duplicate to soft-merge"}
                    </p>
                    <p className="mt-1 font-semibold">{business.canonical_name}</p>
                    <dl className="mt-2 grid grid-cols-2 gap-1 text-xs">
                      <dt>Populated fields</dt>
                      <dd>{business.completeness}</dd>
                      <dt>Source listings</dt>
                      <dd>{business.listing_count}</dd>
                      <dt>Categories</dt>
                      <dd>{business.category_count}</dd>
                      <dt>Phone</dt>
                      <dd>{business.primary_phone || "Missing"}</dd>
                      <dt>Email</dt>
                      <dd>{business.primary_email || "Missing"}</dd>
                      <dt>Website</dt>
                      <dd>{business.website_url || "Missing"}</dd>
                    </dl>
                  </div>
                ),
              )}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setPreview(undefined)}
                className="rounded border border-border px-3 py-2"
              >
                Cancel
              </button>
              <button
                disabled={busy}
                onClick={() => void merge()}
                className="rounded bg-brand-blue px-3 py-2 text-white disabled:opacity-50"
              >
                Merge richer record
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
