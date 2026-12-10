import { useState } from "react";
import { distanceKm } from "../utils";

// Live location se "ye stay mujhse kitni door hai". Location sirf is button dabane par maangi jaati hai,
// kahin save ya server ko bheji nahi jaati (doori browser me hi nikalti hai).
export default function DistanceFromMe({ coordinates }) {
  const [km, setKm] = useState(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [lng, lat] = coordinates; // MongoDB format [lng, lat]

  const locate = () => {
    setMsg("");
    if (!navigator.geolocation) return setMsg("Your browser does not support location.");
    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setKm(distanceKm(pos.coords.latitude, pos.coords.longitude, lat, lng));
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        setMsg(err.code === 1 ? "Location permission denied. Allow it in your browser settings." : "Could not get your location. Please try again.");
      },
      { timeout: 10000, maximumAge: 60000 }
    );
  };

  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button type="button" onClick={locate} disabled={loading} className="rounded-full border border-gray-400 bg-white px-4 py-1.5 text-sm font-semibold text-gray-800 hover:border-gray-700 disabled:opacity-60">
        {loading ? "Finding you..." : km == null ? "How far is this from me?" : "Update my location"}
      </button>
      {km != null && (
        <p className="text-sm font-semibold text-brand">
          About {km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`} from your current location
        </p>
      )}
      {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
    </div>
  );
}