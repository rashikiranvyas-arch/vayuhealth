import { Baby, Footprints, Stethoscope, Users, ShieldCheck } from "lucide-react";
import { getPrecautions } from "@/data/precautions";

const ICONS = { Users, Baby, Stethoscope, Footprints };

export const PrecautionsPanel = ({ aqi, profile, compact = false }) => {
  const { groups, mineGroups, personalised } = getPrecautions(aqi, profile);
  const shown = compact ? (personalised ? mineGroups : groups.slice(0, 2)) : groups;
  return (
    <div data-testid="precautions-panel">
      {personalised && (
        <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
          <ShieldCheck className="h-3.5 w-3.5" /> Personalised to your profile
        </p>
      )}
      <div className={`grid gap-3 ${compact ? "" : "sm:grid-cols-2"}`}>
        {shown.map((g) => {
          const Icon = ICONS[g.icon];
          return (
            <div key={g.id} data-testid={`precaution-group-${g.id}`} className={`rounded-xl border p-4 ${g.mine ? "border-emerald-300 bg-emerald-50/70" : "border-[#e5eee9] bg-white"}`}>
              <div className="mb-2 flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-100 text-emerald-700"><Icon className="h-4 w-4" /></span>
                <h4 className="text-sm font-semibold text-emerald-950">{g.title}</h4>
              </div>
              <ul className="space-y-1.5 text-sm text-slate-600">
                {g.items.map((t) => (
                  <li key={t} className="flex gap-2"><span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-emerald-500" />{t}</li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
};
