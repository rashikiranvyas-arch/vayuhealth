import { MapPin } from "lucide-react";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { groupedCities } from "@/data/cities";
import { useVayu } from "@/context/AppContext";

export const CitySelect = ({ className = "" }) => {
  const { cityId, setCityId } = useVayu();
  const groups = groupedCities();
  return (
    <Select value={cityId} onValueChange={setCityId}>
      <SelectTrigger data-testid="city-selector" aria-label="Select location" className={`h-11 w-full rounded-xl border-emerald-200 bg-white font-medium text-emerald-950 shadow-sm sm:w-[230px] ${className}`}>
        <MapPin className="mr-1 h-4 w-4 text-emerald-600" />
        <SelectValue placeholder="Select location" />
      </SelectTrigger>
      <SelectContent className="max-h-80">
        {Object.entries(groups).map(([g, list]) => (
          <SelectGroup key={g}>
            <SelectLabel className="font-mono text-[10px] uppercase tracking-wider text-emerald-700">{g}</SelectLabel>
            {list.map((c) => (
              <SelectItem key={c.id} value={c.id} data-testid={`city-option-${c.id}`}>
                {c.name}
                <span className="ml-1.5 text-xs text-muted-foreground">{c.country === "IN" ? c.region : c.region}</span>
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
};

export const PageHeader = ({ eyebrow, title, subtitle, showCity = true, children }) => (
  <div className="vh-rise mb-6 flex flex-col gap-4 sm:mb-8 lg:flex-row lg:items-end lg:justify-between">
    <div className="min-w-0">
      {eyebrow && <p className="vh-eyebrow mb-2">{eyebrow}</p>}
      <h1 data-testid="page-title" className="font-display text-2xl font-bold tracking-tight text-emerald-950 sm:text-3xl lg:text-4xl">{title}</h1>
      {subtitle && <p className="mt-2 max-w-2xl text-sm text-slate-600 sm:text-base">{subtitle}</p>}
    </div>
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      {children}
      {showCity && <CitySelect />}
    </div>
  </div>
);
