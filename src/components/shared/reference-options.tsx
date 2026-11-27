import { useQuery } from "@tanstack/react-query";
import { useId, type InputHTMLAttributes } from "react";
import { countryFilterOptions } from "@/lib/world-countries";

type Options = {
  categories: string[];
  countries: { name: string; iso2: string }[];
  locations: {
    country: string;
    countryCode: string;
    state: string;
    stateCode: string;
    city: string;
  }[];
  sources: string[];
};
export function useReferenceOptions(country = "", state = "") {
  const query = useQuery({
    queryKey: ["form-options"],
    queryFn: async (): Promise<Options> => {
      const response = await fetch("/api/lookups/form-options");
      if (!response.ok)
        throw new Error("Live suggestions could not load. You can still enter values manually.");
      return response.json();
    },
  });
  const matches = (input: string, ...values: string[]) =>
    !input || values.some((value) => value?.toLowerCase() === input.toLowerCase());
  const locations = (query.data?.locations ?? []).filter((location) =>
    matches(country, location.country, location.countryCode),
  );
  const options: Record<string, string[]> = {
    category: query.data?.categories ?? [],
    country: countryFilterOptions(query.data?.countries.map((country) => country.name) ?? []),
    state: [...new Set(locations.map((location) => location.state).filter(Boolean))],
    city: [
      ...new Set(
        locations
          .filter((location) => matches(state, location.state, location.stateCode))
          .map((location) => location.city),
      ),
    ],
    source: query.data?.sources ?? [],
  };
  return { options, error: query.error?.message };
}

export function ReferenceInput({
  options = [],
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { options?: string[] }) {
  const id = useId();
  return (
    <>
      <input {...props} list={options.length ? id : undefined} />
      <datalist id={id}>
        {options.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
    </>
  );
}
