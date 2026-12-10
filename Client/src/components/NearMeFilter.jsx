// "Near me" panel: ek button (live location). ON hone par saari stays dikhti hain,
// kam km se zyada km ke order me (har card par "X km away").

function PinIcon({ className = "h-5 w-5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 1 1 14 0C19 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  );
}

function Spinner({ className = "h-5 w-5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={`${className} motion-safe:animate-spin`} aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export default function NearMeFilter({ near, onToggleNear, locating, geoMsg }) {
  const hint = locating
    ? "Finding your location..."
    : near
    ? "Showing all stays, from nearest to farthest."
    : "Allow your location to see the closest stays first.";

  return (
    <section
      aria-label="Stays near you"
      className={`rounded-2xl border p-3 transition-colors sm:p-4 ${near ? "border-rose-200 bg-rose-50" : "border-gray-200 bg-white shadow-sm"}`}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <button
          type="button"
          aria-pressed={Boolean(near)}
          onClick={onToggleNear}
          disabled={locating}
          className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold shadow-sm transition disabled:cursor-wait disabled:opacity-70 ${
            near ? "bg-brand text-white hover:opacity-90" : "border border-brand bg-white text-brand hover:bg-rose-50"
          }`}
        >
          {locating ? <Spinner className="h-4 w-4" /> : <PinIcon className="h-4 w-4" />}
          {locating ? "Finding you..." : near ? "Near me is on" : "Stays near me"}
          {near && !locating && (
            <span className="ml-1 rounded-full bg-white/25 px-2 py-0.5 text-xs font-medium">Turn off</span>
          )}
        </button>

        <p role="status" className="min-w-0 flex-1 text-sm text-gray-700">{hint}</p>
      </div>

      {geoMsg && (
        <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {geoMsg}
        </p>
      )}
    </section>
  );
}